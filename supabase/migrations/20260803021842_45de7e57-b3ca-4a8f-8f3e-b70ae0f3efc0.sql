CREATE OR REPLACE FUNCTION public.volunteer_activity(_user_id uuid DEFAULT NULL)
 RETURNS TABLE(user_id uuid, full_name text, roll_number text, department text, year integer,
   avatar_url text, current_hours numeric, historical_hours numeric, total_hours numeric,
   current_events integer, historical_events integer, total_events integer, registered_events integer,
   attendance_pct numeric, recent_events integer, last_attendance_at timestamptz,
   pending_tasks integer, completed_tasks integer, community_role text, status text, attention_score numeric)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  caller uuid := auth.uid();
  s public.activity_settings;
  target uuid := _user_id;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(caller) THEN target := caller; END IF;
  SELECT * INTO s FROM public.activity_settings LIMIT 1;

  RETURN QUERY
  WITH cur AS (
    SELECT hl.user_id AS uid, COALESCE(SUM(hl.hours), 0)::numeric AS h
    FROM public.hours_log hl GROUP BY hl.user_id
  ), hist AS (
    SELECT hr.user_id AS uid,
           COALESCE(SUM(hr.hours), 0)::numeric AS h,
           COALESCE(SUM(hr.attended_count), 0)::integer AS ev,
           COALESCE(SUM(hr.events_count), 0)::integer AS reg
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
    SELECT ta.user_id AS uid,
           COUNT(*) FILTER (WHERE ta.status IN ('pending','in_progress','changes_requested','completion_requested'))::integer AS pending,
           COUNT(*) FILTER (WHERE ta.status = 'completed')::integer AS done
    FROM public.task_assignments ta GROUP BY ta.user_id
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
      (GREATEST(COALESCE(reg.c, 0), COALESCE(att.marked, 0)) + COALESCE(hist.reg, 0))::integer AS reg_c,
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
      CASE WHEN b.reg_c > 0 THEN ROUND(((b.cur_ev + b.hist_ev)::numeric / b.reg_c::numeric) * 100, 1) ELSE 0::numeric END AS pct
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

-- Single shared totals service: activity + full hours/events/certificate breakdown
CREATE OR REPLACE FUNCTION public.nss_totals(_user_id uuid DEFAULT NULL)
RETURNS TABLE(
  user_id uuid, full_name text, roll_number text, department text, year integer, avatar_url text,
  community_role text, status text, attention_score numeric,
  attendance_hours numeric, manual_hours numeric, current_hours numeric, historical_hours numeric, total_hours numeric,
  current_events integer, historical_events integer, total_events integer,
  registered_events integer, attendance_pct numeric,
  current_certificates integer, historical_certificates integer, total_certificates integer,
  recent_events integer, last_attendance_at timestamptz,
  pending_tasks integer, completed_tasks integer, joined_at date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH act AS (SELECT * FROM public.volunteer_activity(_user_id)),
  hb AS (
    SELECT hl.user_id AS uid,
      COALESCE(SUM(hl.hours) FILTER (WHERE hl.reason = 'attendance'), 0)::numeric AS att_h,
      COALESCE(SUM(hl.hours) FILTER (WHERE hl.reason <> 'attendance'), 0)::numeric AS man_h
    FROM public.hours_log hl GROUP BY hl.user_id
  ), cc AS (
    SELECT c.user_id AS uid, COUNT(*)::integer AS n FROM public.certificates c GROUP BY c.user_id
  ), hc AS (
    SELECT hr.user_id AS uid, COALESCE(SUM(hr.certificates_count),0)::integer AS n
    FROM public.historical_nss_records hr GROUP BY hr.user_id
  )
  SELECT a.user_id, a.full_name, a.roll_number, a.department, a.year, a.avatar_url,
    a.community_role, a.status, a.attention_score,
    COALESCE(hb.att_h,0), COALESCE(hb.man_h,0), a.current_hours, a.historical_hours, a.total_hours,
    a.current_events, a.historical_events, a.total_events,
    a.registered_events, a.attendance_pct,
    COALESCE(cc.n,0), COALESCE(hc.n,0), (COALESCE(cc.n,0) + COALESCE(hc.n,0))::integer,
    a.recent_events, a.last_attendance_at, a.pending_tasks, a.completed_tasks, p.joined_at
  FROM act a
  LEFT JOIN public.profiles p ON p.id = a.user_id
  LEFT JOIN hb ON hb.uid = a.user_id
  LEFT JOIN cc ON cc.uid = a.user_id
  LEFT JOIN hc ON hc.uid = a.user_id
  ORDER BY a.full_name;
$$;
GRANT EXECUTE ON FUNCTION public.nss_totals(uuid) TO authenticated;

-- =========================================================
-- 3. COMPLAINTS / GRIEVANCES
-- =========================================================
DO $$ BEGIN
  CREATE TYPE public.complaint_status AS ENUM ('open','under_review','in_progress','resolved','rejected','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE public.complaint_priority AS ENUM ('low','normal','high','urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_anonymous boolean NOT NULL DEFAULT false,
  category text NOT NULL DEFAULT 'general',
  priority public.complaint_priority NOT NULL DEFAULT 'normal',
  subject text NOT NULL,
  description text NOT NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  attachment_paths text[] NOT NULL DEFAULT '{}',
  status public.complaint_status NOT NULL DEFAULT 'open',
  sla_due_at timestamptz NOT NULL DEFAULT now() + interval '3 days',
  resolution text,
  resolved_by uuid REFERENCES public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.complaints TO authenticated;
GRANT UPDATE, DELETE ON public.complaints TO authenticated;
GRANT ALL ON public.complaints TO service_role;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;

CREATE POLICY complaints_select ON public.complaints FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY complaints_insert_own ON public.complaints FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());
CREATE POLICY complaints_update_admin ON public.complaints FOR UPDATE TO authenticated
USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE POLICY complaints_delete_super ON public.complaints FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'));

CREATE INDEX IF NOT EXISTS complaints_user_idx ON public.complaints(user_id);
CREATE INDEX IF NOT EXISTS complaints_status_idx ON public.complaints(status, priority, created_at DESC);

DROP TRIGGER IF EXISTS trg_complaints_updated ON public.complaints;
CREATE TRIGGER trg_complaints_updated BEFORE UPDATE ON public.complaints
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.complaint_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  actor_id uuid REFERENCES public.profiles(id),
  from_status public.complaint_status,
  to_status public.complaint_status,
  note text,
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.complaint_events TO authenticated;
GRANT ALL ON public.complaint_events TO service_role;
ALTER TABLE public.complaint_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY complaint_events_select ON public.complaint_events FOR SELECT TO authenticated
USING (
  public.is_admin(auth.uid())
  OR (NOT is_internal AND EXISTS (
        SELECT 1 FROM public.complaints c WHERE c.id = complaint_id AND c.user_id = auth.uid()))
);
CREATE POLICY complaint_events_no_direct_insert ON public.complaint_events FOR INSERT TO authenticated
WITH CHECK (false);

CREATE INDEX IF NOT EXISTS complaint_events_complaint_idx ON public.complaint_events(complaint_id, created_at);

CREATE OR REPLACE FUNCTION public.complaints_on_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.complaint_events(complaint_id, event_type, actor_id, to_status, note)
  VALUES (NEW.id, 'created', NEW.user_id, NEW.status, NULL);
  INSERT INTO public.notifications(user_id, title, body, link, kind)
  SELECT ur.user_id, 'New complaint: ' || NEW.subject,
         LEFT(NEW.description, 200), '/complaints/' || NEW.id::text, 'complaint'
    FROM public.user_roles ur WHERE ur.role IN ('admin','super_admin');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_complaints_on_insert ON public.complaints;
CREATE TRIGGER trg_complaints_on_insert AFTER INSERT ON public.complaints
FOR EACH ROW EXECUTE FUNCTION public.complaints_on_insert();

CREATE OR REPLACE FUNCTION public.update_complaint_status(
  _id uuid, _status public.complaint_status, _note text DEFAULT NULL, _resolution text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); c RECORD;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(uid) THEN RAISE EXCEPTION 'Admins only'; END IF;
  SELECT * INTO c FROM public.complaints WHERE id = _id;
  IF c IS NULL THEN RAISE EXCEPTION 'Complaint not found'; END IF;

  UPDATE public.complaints
     SET status = _status,
         resolution = COALESCE(NULLIF(btrim(COALESCE(_resolution,'')),''), resolution),
         resolved_by = CASE WHEN _status IN ('resolved','rejected','closed') THEN uid ELSE resolved_by END,
         resolved_at = CASE WHEN _status IN ('resolved','rejected','closed') THEN now() ELSE resolved_at END
   WHERE id = _id;

  INSERT INTO public.complaint_events(complaint_id, event_type, actor_id, from_status, to_status, note)
  VALUES (_id, 'status_changed', uid, c.status, _status, _note);

  INSERT INTO public.notifications(user_id, title, body, link, kind)
  VALUES (c.user_id, 'Complaint ' || replace(_status::text, '_', ' ') || ': ' || c.subject,
          _note, '/complaints/' || _id::text, 'complaint');
END $$;
GRANT EXECUTE ON FUNCTION public.update_complaint_status(uuid, public.complaint_status, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.add_complaint_note(_id uuid, _note text, _internal boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); c RECORD; admin_caller boolean;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _note IS NULL OR btrim(_note) = '' THEN RAISE EXCEPTION 'Note is required'; END IF;
  SELECT * INTO c FROM public.complaints WHERE id = _id;
  IF c IS NULL THEN RAISE EXCEPTION 'Complaint not found'; END IF;
  admin_caller := public.is_admin(uid);
  IF NOT admin_caller AND c.user_id <> uid THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _internal AND NOT admin_caller THEN RAISE EXCEPTION 'Internal notes are admin-only'; END IF;

  INSERT INTO public.complaint_events(complaint_id, event_type, actor_id, note, is_internal)
  VALUES (_id, CASE WHEN _internal THEN 'internal_note' ELSE 'comment' END, uid, btrim(_note), _internal);

  IF NOT _internal THEN
    IF admin_caller THEN
      INSERT INTO public.notifications(user_id, title, body, link, kind)
      VALUES (c.user_id, 'Update on complaint: ' || c.subject, LEFT(btrim(_note), 200),
              '/complaints/' || _id::text, 'complaint');
    ELSE
      INSERT INTO public.notifications(user_id, title, body, link, kind)
      SELECT ur.user_id, 'Complaint reply: ' || c.subject, LEFT(btrim(_note), 200),
             '/complaints/' || _id::text, 'complaint'
        FROM public.user_roles ur WHERE ur.role IN ('admin','super_admin');
    END IF;
  END IF;
END $$;
GRANT EXECUTE ON FUNCTION public.add_complaint_note(uuid, text, boolean) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.can_see_task(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.nss_totals(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.create_task(text, text, public.task_priority, timestamptz, text, public.task_audience, uuid[], uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION public.ensure_task_assignment(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.update_complaint_status(uuid, public.complaint_status, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.add_complaint_note(uuid, text, boolean) FROM anon;
