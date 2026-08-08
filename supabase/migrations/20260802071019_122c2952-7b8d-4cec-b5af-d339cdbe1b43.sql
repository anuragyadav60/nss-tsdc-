ALTER TABLE public.activity_settings
  ADD COLUMN IF NOT EXISTS high_min_hours numeric NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS high_min_events integer NOT NULL DEFAULT 12,
  ADD COLUMN IF NOT EXISTS high_min_attendance numeric NOT NULL DEFAULT 85,
  ADD COLUMN IF NOT EXISTS high_min_recent integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS attn_min_hours numeric NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS attn_min_attendance numeric NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS attn_inactive_days integer NOT NULL DEFAULT 60;

DROP FUNCTION IF EXISTS public.volunteer_activity(uuid);

CREATE OR REPLACE FUNCTION public.volunteer_activity(_user_id uuid DEFAULT NULL::uuid)
RETURNS TABLE(
  user_id uuid, full_name text, roll_number text, department text, year integer, avatar_url text,
  current_hours numeric, historical_hours numeric, total_hours numeric,
  current_events integer, historical_events integer, total_events integer,
  registered_events integer, attendance_pct numeric, recent_events integer,
  last_attendance_at timestamp with time zone,
  pending_tasks integer, completed_tasks integer, community_role text,
  status text, attention_score numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  caller uuid := auth.uid();
  s public.activity_settings;
  target uuid := _user_id;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(caller) THEN
    target := caller;
  END IF;
  SELECT * INTO s FROM public.activity_settings LIMIT 1;

  RETURN QUERY
  WITH cur AS (
    SELECT hl.user_id AS uid, COALESCE(SUM(hl.hours), 0)::numeric AS h
    FROM public.hours_log hl GROUP BY hl.user_id
  ), hist AS (
    SELECT hr.user_id AS uid,
           COALESCE(SUM(hr.hours), 0)::numeric AS h,
           COALESCE(SUM(hr.attended_count), 0)::integer AS ev
    FROM public.historical_nss_records hr GROUP BY hr.user_id
  ), att AS (
    SELECT a.user_id AS uid,
           COUNT(*) FILTER (WHERE a.status IN ('present','late'))::integer AS attended,
           COUNT(*)::integer AS marked,
           COUNT(*) FILTER (
             WHERE a.status IN ('present','late')
               AND a.marked_at > now() - make_interval(days => s.recent_days)
           )::integer AS recent,
           MAX(a.marked_at) FILTER (WHERE a.status IN ('present','late')) AS last_at
    FROM public.attendance a GROUP BY a.user_id
  ), reg AS (
    SELECT r.user_id AS uid, COUNT(*)::integer AS c
    FROM public.event_registrations r GROUP BY r.user_id
  ), tk AS (
    SELECT t.assigned_to AS uid,
           COUNT(*) FILTER (WHERE t.status IN ('pending','in_progress','changes_requested','completion_requested'))::integer AS pending,
           COUNT(*) FILTER (WHERE t.status = 'completed')::integer AS done
    FROM public.tasks t GROUP BY t.assigned_to
  ), role AS (
    SELECT ct.user_id AS uid, string_agg(cr.name, ', ' ORDER BY cr.display_order) AS name
    FROM public.community_team ct
    JOIN public.community_roles cr ON cr.id = ct.role_id
    WHERE ct.is_active GROUP BY ct.user_id
  ), base AS (
    SELECT
      p.id AS uid, p.full_name, p.roll_number, p.department, p.year, p.avatar_url,
      COALESCE(cur.h, 0)::numeric AS cur_h,
      COALESCE(hist.h, 0)::numeric AS hist_h,
      COALESCE(att.attended, 0)::integer AS cur_ev,
      COALESCE(hist.ev, 0)::integer AS hist_ev,
      GREATEST(COALESCE(reg.c, 0), COALESCE(att.marked, 0))::integer AS reg_c,
      COALESCE(att.recent, 0)::integer AS recent_ev,
      att.last_at,
      COALESCE(tk.pending, 0)::integer AS pend_t,
      COALESCE(tk.done, 0)::integer AS done_t,
      role.name AS role_name
    FROM public.profiles p
    LEFT JOIN cur ON cur.uid = p.id
    LEFT JOIN hist ON hist.uid = p.id
    LEFT JOIN att ON att.uid = p.id
    LEFT JOIN reg ON reg.uid = p.id
    LEFT JOIN tk ON tk.uid = p.id
    LEFT JOIN role ON role.uid = p.id
    WHERE target IS NULL OR p.id = target
  ), calc AS (
    SELECT b.*, (b.cur_h + b.hist_h) AS tot_h, (b.cur_ev + b.hist_ev) AS tot_ev,
      CASE WHEN b.reg_c > 0 THEN ROUND((b.cur_ev::numeric / b.reg_c::numeric) * 100, 1) ELSE 0::numeric END AS pct
    FROM base b
  ), scored AS (
    SELECT c.*,
      (CASE WHEN c.tot_h >= s.high_min_hours THEN 1 ELSE 0 END
       + CASE WHEN c.tot_ev >= s.high_min_events THEN 1 ELSE 0 END
       + CASE WHEN c.pct >= s.high_min_attendance THEN 1 ELSE 0 END
       + CASE WHEN c.recent_ev >= s.high_min_recent THEN 1 ELSE 0 END) AS high_hits,
      (CASE WHEN c.tot_h >= s.active_min_hours THEN 1 ELSE 0 END
       + CASE WHEN c.tot_ev >= s.active_min_events THEN 1 ELSE 0 END
       + CASE WHEN c.pct >= s.active_min_attendance THEN 1 ELSE 0 END
       + CASE WHEN c.recent_ev >= s.active_min_recent THEN 1 ELSE 0 END) AS active_hits,
      (CASE WHEN c.tot_h >= s.mod_min_hours THEN 1 ELSE 0 END
       + CASE WHEN c.tot_ev >= s.mod_min_events THEN 1 ELSE 0 END
       + CASE WHEN c.pct >= s.mod_min_attendance THEN 1 ELSE 0 END
       + CASE WHEN c.recent_ev >= s.mod_min_recent THEN 1 ELSE 0 END) AS mod_hits,
      (CASE WHEN c.tot_h < s.attn_min_hours THEN 1 ELSE 0 END
       + CASE WHEN c.pct < s.attn_min_attendance THEN 1 ELSE 0 END
       + CASE WHEN c.recent_ev = 0 THEN 1 ELSE 0 END
       + CASE WHEN c.last_at IS NULL OR c.last_at < now() - make_interval(days => s.attn_inactive_days) THEN 1 ELSE 0 END
       + CASE WHEN c.pend_t > 0 THEN 1 ELSE 0 END) AS attn_hits
    FROM calc c
  )
  SELECT
    sc.uid, sc.full_name, sc.roll_number, sc.department, sc.year, sc.avatar_url,
    sc.cur_h, sc.hist_h, sc.tot_h,
    sc.cur_ev, sc.hist_ev, sc.tot_ev,
    sc.reg_c, sc.pct, sc.recent_ev,
    sc.last_at, sc.pend_t, sc.done_t, sc.role_name,
    CASE
      WHEN sc.high_hits >= 3 THEN 'highly_active'
      WHEN sc.active_hits >= 3 THEN 'active'
      WHEN sc.mod_hits >= 2 THEN 'moderate'
      WHEN sc.tot_h = 0 AND sc.tot_ev = 0 AND sc.recent_ev = 0 THEN 'inactive'
      WHEN sc.attn_hits >= 2 THEN 'needs_attention'
      ELSE 'inactive'
    END::text,
    ROUND(
      GREATEST(0, s.active_min_hours - sc.tot_h)
      + GREATEST(0, s.active_min_events - sc.tot_ev) * 3
      + GREATEST(0, s.active_min_attendance - sc.pct) / 2
      + CASE WHEN sc.recent_ev = 0 THEN 15 ELSE 0 END
      + sc.pend_t * 2
    , 2)
  FROM scored sc
  ORDER BY sc.full_name;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.volunteer_activity(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.volunteer_directory(
  _search text DEFAULT NULL,
  _status text DEFAULT NULL,
  _department text DEFAULT NULL,
  _sort text DEFAULT 'name',
  _dir text DEFAULT 'asc',
  _limit integer DEFAULT 25,
  _offset integer DEFAULT 0
)
RETURNS TABLE(rows jsonb, total bigint)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Admins only'; END IF;

  RETURN QUERY
  WITH base AS (
    SELECT * FROM public.volunteer_activity(NULL)
  ), filt AS (
    SELECT b.* FROM base b
    WHERE (_status IS NULL OR _status = 'all' OR b.status = _status)
      AND (_department IS NULL OR _department = 'all' OR COALESCE(b.department,'') = _department)
      AND (_search IS NULL OR _search = ''
           OR COALESCE(b.full_name,'') ILIKE '%' || _search || '%'
           OR COALESCE(b.roll_number,'') ILIKE '%' || _search || '%'
           OR COALESCE(b.department,'') ILIKE '%' || _search || '%'
           OR COALESCE(b.community_role,'') ILIKE '%' || _search || '%')
  ), keyed AS (
    SELECT f.*,
      CASE _sort
        WHEN 'hours' THEN f.total_hours
        WHEN 'events' THEN f.total_events::numeric
        WHEN 'attendance' THEN f.attendance_pct
        WHEN 'score' THEN f.attention_score
        WHEN 'recent' THEN f.recent_events::numeric
        ELSE NULL
      END AS nkey,
      lower(COALESCE(f.full_name,'')) AS tkey
    FROM filt f
  ), paged AS (
    SELECT * FROM keyed
    ORDER BY
      (CASE WHEN nkey IS NULL THEN NULL WHEN _dir = 'desc' THEN -nkey ELSE nkey END) NULLS LAST,
      (CASE WHEN nkey IS NULL AND _dir = 'desc' THEN tkey END) DESC NULLS LAST,
      tkey ASC
    LIMIT GREATEST(1, LEAST(COALESCE(_limit, 25), 200))
    OFFSET GREATEST(0, COALESCE(_offset, 0))
  )
  SELECT
    COALESCE((SELECT jsonb_agg(to_jsonb(p) - 'nkey' - 'tkey') FROM paged p), '[]'::jsonb),
    (SELECT count(*) FROM filt);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.volunteer_directory(text, text, text, text, text, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.volunteer_departments()
RETURNS TABLE(department text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT DISTINCT p.department FROM public.profiles p
  WHERE p.department IS NOT NULL AND p.department <> ''
  ORDER BY 1;
$function$;

GRANT EXECUTE ON FUNCTION public.volunteer_departments() TO authenticated;