-- =========================================================
-- 1. COMMUNITY ROLES (predefined + unlimited custom)
-- =========================================================
CREATE TABLE public.community_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  responsibilities text,
  tier integer NOT NULL DEFAULT 2,
  display_order integer NOT NULL DEFAULT 100,
  is_archived boolean NOT NULL DEFAULT false,
  is_predefined boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX community_roles_name_lower_key ON public.community_roles (lower(name));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_roles TO authenticated;
GRANT ALL ON public.community_roles TO service_role;
ALTER TABLE public.community_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "community_roles_read" ON public.community_roles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "community_roles_admin_manage" ON public.community_roles
  FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

CREATE TRIGGER trg_community_roles_updated_at
  BEFORE UPDATE ON public.community_roles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.community_roles (name, tier, display_order, is_predefined) VALUES
  ('NSS Leader', 0, 10, true),
  ('Digital Head', 1, 20, true),
  ('Event Head', 1, 30, true),
  ('Volunteer Coordinator', 1, 40, true),
  ('Social Media Head', 2, 50, true),
  ('Design Head', 2, 60, true),
  ('Documentation Head', 2, 70, true),
  ('Event Coordinator', 2, 80, true),
  ('Technical Head', 2, 90, true),
  ('Photography Head', 2, 100, true),
  ('Discipline Coordinator', 2, 110, true),
  ('Team Member', 3, 200, true);

-- =========================================================
-- 2. COMMUNITY TEAM -> linked to registered users + role_id
-- =========================================================
ALTER TABLE public.community_team
  ADD COLUMN role_id uuid REFERENCES public.community_roles(id) ON DELETE RESTRICT;

-- backfill predefined enum roles
UPDATE public.community_team ct
SET role_id = cr.id
FROM public.community_roles cr
WHERE ct.role_id IS NULL
  AND lower(cr.name) = lower(CASE ct.role::text
    WHEN 'nss_leader' THEN 'NSS Leader'
    WHEN 'digital_head' THEN 'Digital Head'
    WHEN 'event_head' THEN 'Event Head'
    WHEN 'volunteer_coordinator' THEN 'Volunteer Coordinator'
    WHEN 'social_media_head' THEN 'Social Media Head'
    WHEN 'design_head' THEN 'Design Head'
    WHEN 'documentation_head' THEN 'Documentation Head'
    ELSE '__none__'
  END);

-- promote existing free-text custom roles into the roles table
INSERT INTO public.community_roles (name, tier, display_order)
SELECT DISTINCT trim(ct.custom_role), 3, 200
FROM public.community_team ct
WHERE ct.role_id IS NULL
  AND COALESCE(trim(ct.custom_role), '') <> ''
  AND NOT EXISTS (
    SELECT 1 FROM public.community_roles cr WHERE lower(cr.name) = lower(trim(ct.custom_role))
  );

UPDATE public.community_team ct
SET role_id = cr.id
FROM public.community_roles cr
WHERE ct.role_id IS NULL
  AND COALESCE(trim(ct.custom_role), '') <> ''
  AND lower(cr.name) = lower(trim(ct.custom_role));

UPDATE public.community_team ct
SET role_id = (SELECT id FROM public.community_roles WHERE name = 'Team Member')
WHERE ct.role_id IS NULL;

-- team members must be linked to a registered account (no duplicate identities)
DELETE FROM public.community_team WHERE user_id IS NULL;

ALTER TABLE public.community_team ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.community_team ALTER COLUMN role_id SET NOT NULL;
ALTER TABLE public.community_team ALTER COLUMN name DROP NOT NULL;
ALTER TABLE public.community_team ALTER COLUMN role DROP NOT NULL;

-- keep only one row per (volunteer, role)
DELETE FROM public.community_team a
USING public.community_team b
WHERE a.user_id = b.user_id AND a.role_id = b.role_id AND a.ctid > b.ctid;

ALTER TABLE public.community_team
  ADD CONSTRAINT community_team_user_role_key UNIQUE (user_id, role_id);

-- =========================================================
-- 3. ACTIVITY THRESHOLD SETTINGS (single row)
-- =========================================================
CREATE TABLE public.activity_settings (
  id boolean PRIMARY KEY DEFAULT true,
  active_min_hours numeric NOT NULL DEFAULT 20,
  active_min_events integer NOT NULL DEFAULT 5,
  active_min_attendance numeric NOT NULL DEFAULT 70,
  active_min_recent integer NOT NULL DEFAULT 1,
  mod_min_hours numeric NOT NULL DEFAULT 8,
  mod_min_events integer NOT NULL DEFAULT 2,
  mod_min_attendance numeric NOT NULL DEFAULT 40,
  mod_min_recent integer NOT NULL DEFAULT 1,
  recent_days integer NOT NULL DEFAULT 60,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id),
  CONSTRAINT activity_settings_singleton CHECK (id)
);

GRANT SELECT, INSERT, UPDATE ON public.activity_settings TO authenticated;
GRANT ALL ON public.activity_settings TO service_role;
ALTER TABLE public.activity_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "activity_settings_read" ON public.activity_settings
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "activity_settings_admin_update" ON public.activity_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE POLICY "activity_settings_admin_insert" ON public.activity_settings
  FOR INSERT TO authenticated WITH CHECK (public.is_admin(auth.uid()));

CREATE TRIGGER trg_activity_settings_updated_at
  BEFORE UPDATE ON public.activity_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.activity_settings (id) VALUES (true);

-- =========================================================
-- 4. HISTORICAL NSS RECORDS (pre-portal data)
-- =========================================================
CREATE TABLE public.historical_nss_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_label text,
  hours numeric NOT NULL DEFAULT 0,
  events_count integer NOT NULL DEFAULT 0,
  attended_count integer NOT NULL DEFAULT 0,
  certificates_count integer NOT NULL DEFAULT 0,
  remarks text,
  imported_by uuid REFERENCES auth.users(id),
  imported_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX historical_nss_records_user_idx ON public.historical_nss_records (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.historical_nss_records TO authenticated;
GRANT ALL ON public.historical_nss_records TO service_role;
ALTER TABLE public.historical_nss_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "historical_read_own_or_admin" ON public.historical_nss_records
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
CREATE POLICY "historical_admin_insert" ON public.historical_nss_records
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()) AND imported_by = auth.uid());
CREATE POLICY "historical_admin_update" ON public.historical_nss_records
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE POLICY "historical_admin_delete" ON public.historical_nss_records
  FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE TRIGGER trg_historical_updated_at
  BEFORE UPDATE ON public.historical_nss_records
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =========================================================
-- 5. EVENTS: actual completion time + event manager
-- =========================================================
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS actual_completion_at timestamptz,
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.events SET manager_id = created_by WHERE manager_id IS NULL;
UPDATE public.events SET actual_completion_at = end_at WHERE actual_completion_at IS NULL AND status = 'completed';

CREATE OR REPLACE FUNCTION public.events_auto_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.completed_manually THEN
    NEW.status := 'completed'::event_status;
  ELSE
    NEW.status := public.compute_event_status(NEW.start_at, NEW.end_at);
  END IF;
  IF NEW.status = 'completed'::event_status AND NEW.actual_completion_at IS NULL THEN
    NEW.actual_completion_at := CASE WHEN NEW.completed_manually THEN now() ELSE NEW.end_at END;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_event_completed(_event_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Only admins can mark events completed';
  END IF;
  UPDATE public.events
    SET completed_manually = true,
        status = 'completed'::event_status,
        actual_completion_at = COALESCE(actual_completion_at, now()),
        updated_at = now()
  WHERE id = _event_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.mark_event_completed(uuid) TO authenticated;

-- =========================================================
-- 6. SMART VOLUNTEER ACTIVITY REPORT
-- =========================================================
CREATE OR REPLACE FUNCTION public.volunteer_activity(_user_id uuid DEFAULT NULL)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  roll_number text,
  department text,
  year integer,
  avatar_url text,
  current_hours numeric,
  historical_hours numeric,
  total_hours numeric,
  current_events integer,
  historical_events integer,
  total_events integer,
  registered_events integer,
  attendance_pct numeric,
  recent_events integer,
  status text,
  attention_score numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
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
           )::integer AS recent
    FROM public.attendance a GROUP BY a.user_id
  ), reg AS (
    SELECT r.user_id AS uid, COUNT(*)::integer AS c
    FROM public.event_registrations r GROUP BY r.user_id
  ), base AS (
    SELECT
      p.id AS uid,
      p.full_name,
      p.roll_number,
      p.department,
      p.year,
      p.avatar_url,
      COALESCE(cur.h, 0)::numeric AS cur_h,
      COALESCE(hist.h, 0)::numeric AS hist_h,
      COALESCE(att.attended, 0)::integer AS cur_ev,
      COALESCE(hist.ev, 0)::integer AS hist_ev,
      GREATEST(COALESCE(reg.c, 0), COALESCE(att.marked, 0))::integer AS reg_c,
      COALESCE(att.recent, 0)::integer AS recent_ev
    FROM public.profiles p
    LEFT JOIN cur ON cur.uid = p.id
    LEFT JOIN hist ON hist.uid = p.id
    LEFT JOIN att ON att.uid = p.id
    LEFT JOIN reg ON reg.uid = p.id
    WHERE target IS NULL OR p.id = target
  ), calc AS (
    SELECT
      b.*,
      (b.cur_h + b.hist_h) AS tot_h,
      (b.cur_ev + b.hist_ev) AS tot_ev,
      CASE WHEN b.reg_c > 0
        THEN ROUND((b.cur_ev::numeric / b.reg_c::numeric) * 100, 1)
        ELSE 0::numeric END AS pct
    FROM base b
  ), scored AS (
    SELECT c.*,
      (CASE WHEN c.tot_h >= s.active_min_hours THEN 1 ELSE 0 END
       + CASE WHEN c.tot_ev >= s.active_min_events THEN 1 ELSE 0 END
       + CASE WHEN c.pct >= s.active_min_attendance THEN 1 ELSE 0 END
       + CASE WHEN c.recent_ev >= s.active_min_recent THEN 1 ELSE 0 END) AS active_hits,
      (CASE WHEN c.tot_h >= s.mod_min_hours THEN 1 ELSE 0 END
       + CASE WHEN c.tot_ev >= s.mod_min_events THEN 1 ELSE 0 END
       + CASE WHEN c.pct >= s.mod_min_attendance THEN 1 ELSE 0 END
       + CASE WHEN c.recent_ev >= s.mod_min_recent THEN 1 ELSE 0 END) AS mod_hits
    FROM calc c
  )
  SELECT
    sc.uid,
    sc.full_name,
    sc.roll_number,
    sc.department,
    sc.year,
    sc.avatar_url,
    sc.cur_h,
    sc.hist_h,
    sc.tot_h,
    sc.cur_ev,
    sc.hist_ev,
    sc.tot_ev,
    sc.reg_c,
    sc.pct,
    sc.recent_ev,
    CASE
      WHEN sc.active_hits >= 3 THEN 'active'
      WHEN sc.mod_hits >= 2 THEN 'moderate'
      ELSE 'inactive'
    END::text,
    ROUND(
      GREATEST(0, s.active_min_hours - sc.tot_h)
      + GREATEST(0, s.active_min_events - sc.tot_ev) * 3
      + GREATEST(0, s.active_min_attendance - sc.pct) / 2
      + CASE WHEN sc.recent_ev = 0 THEN 15 ELSE 0 END
    , 2)
  FROM scored sc
  ORDER BY sc.full_name;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.volunteer_activity(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.compute_event_status(timestamptz, timestamptz) TO authenticated;