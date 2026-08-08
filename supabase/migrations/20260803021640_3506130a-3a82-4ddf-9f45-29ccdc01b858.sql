-- =========================================================
-- 1. TASK ASSIGNMENT SCOPES
-- =========================================================
DO $$ BEGIN
  CREATE TYPE public.task_audience AS ENUM ('individual','community','roles');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS audience public.task_audience NOT NULL DEFAULT 'individual';
ALTER TABLE public.tasks ALTER COLUMN assigned_to DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.task_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, user_id)
);
GRANT SELECT ON public.task_targets TO authenticated;
GRANT ALL ON public.task_targets TO service_role;
ALTER TABLE public.task_targets ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.task_role_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.community_roles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, role_id)
);
GRANT SELECT ON public.task_role_targets TO authenticated;
GRANT ALL ON public.task_role_targets TO service_role;
ALTER TABLE public.task_role_targets ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.task_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status public.task_status NOT NULL DEFAULT 'pending',
  started_at timestamptz,
  completion_note text,
  completion_proof_paths text[] NOT NULL DEFAULT '{}',
  completion_reference_link text,
  completion_requested_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, user_id)
);
GRANT SELECT ON public.task_assignments TO authenticated;
GRANT ALL ON public.task_assignments TO service_role;
ALTER TABLE public.task_assignments ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS task_assignments_user_idx ON public.task_assignments(user_id, status);
CREATE INDEX IF NOT EXISTS task_assignments_task_idx ON public.task_assignments(task_id);
CREATE INDEX IF NOT EXISTS task_targets_user_idx ON public.task_targets(user_id);
CREATE INDEX IF NOT EXISTS task_role_targets_role_idx ON public.task_role_targets(role_id);
CREATE INDEX IF NOT EXISTS community_team_user_role_idx ON public.community_team(user_id, role_id) WHERE is_active;

DROP TRIGGER IF EXISTS trg_task_assignments_updated ON public.task_assignments;
CREATE TRIGGER trg_task_assignments_updated BEFORE UPDATE ON public.task_assignments
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- visibility helper
CREATE OR REPLACE FUNCTION public.can_see_task(_task_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks t
    WHERE t.id = _task_id
      AND (
        public.is_admin(_user_id)
        OR t.assigned_by = _user_id
        OR t.assigned_to = _user_id
        OR t.audience = 'community'
        OR EXISTS (SELECT 1 FROM public.task_targets tt WHERE tt.task_id = t.id AND tt.user_id = _user_id)
        OR (t.audience = 'roles' AND EXISTS (
              SELECT 1 FROM public.task_role_targets trt
              JOIN public.community_team ct ON ct.role_id = trt.role_id
              WHERE trt.task_id = t.id AND ct.user_id = _user_id AND ct.is_active))
      )
  );
$$;
GRANT EXECUTE ON FUNCTION public.can_see_task(uuid, uuid) TO authenticated;

-- backfill existing individual tasks
INSERT INTO public.task_targets (task_id, user_id)
SELECT id, assigned_to FROM public.tasks WHERE assigned_to IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO public.task_assignments (
  task_id, user_id, status, started_at, completion_note, completion_proof_paths,
  completion_reference_link, completion_requested_at, reviewed_by, reviewed_at, review_note, completed_at)
SELECT id, assigned_to, status, started_at, completion_note, completion_proof_paths,
       completion_reference_link, completion_requested_at, reviewed_by, reviewed_at, review_note, completed_at
FROM public.tasks WHERE assigned_to IS NOT NULL
ON CONFLICT DO NOTHING;

-- RLS
DROP POLICY IF EXISTS tasks_select ON public.tasks;
CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated
USING (public.can_see_task(id, auth.uid()));

CREATE POLICY task_targets_select ON public.task_targets FOR SELECT TO authenticated
USING (public.is_admin(auth.uid()) OR user_id = auth.uid() OR public.can_see_task(task_id, auth.uid()));

CREATE POLICY task_role_targets_select ON public.task_role_targets FOR SELECT TO authenticated
USING (public.is_admin(auth.uid()) OR public.can_see_task(task_id, auth.uid()));

CREATE POLICY task_assignments_select ON public.task_assignments FOR SELECT TO authenticated
USING (public.is_admin(auth.uid()) OR user_id = auth.uid());

DROP POLICY IF EXISTS task_events_select ON public.task_events;
CREATE POLICY task_events_select ON public.task_events FOR SELECT TO authenticated
USING (public.can_see_task(task_id, auth.uid()));

-- triggers must tolerate NULL assigned_to
CREATE OR REPLACE FUNCTION public.tasks_on_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.task_events(task_id, event_type, actor_id, to_status, note, metadata)
  VALUES (NEW.id, 'created', NEW.assigned_by, NEW.status, NULL,
    jsonb_build_object('title', NEW.title, 'audience', NEW.audience, 'priority', NEW.priority, 'due_date', NEW.due_date));
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tasks_on_admin_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE changed jsonb := '{}'::jsonb;
BEGIN
  IF NEW.title <> OLD.title THEN changed := changed || jsonb_build_object('title', jsonb_build_array(OLD.title, NEW.title)); END IF;
  IF NEW.description IS DISTINCT FROM OLD.description THEN changed := changed || jsonb_build_object('description', true); END IF;
  IF NEW.due_date IS DISTINCT FROM OLD.due_date THEN changed := changed || jsonb_build_object('due_date', jsonb_build_array(OLD.due_date, NEW.due_date)); END IF;
  IF NEW.priority <> OLD.priority THEN changed := changed || jsonb_build_object('priority', jsonb_build_array(OLD.priority, NEW.priority)); END IF;
  IF changed <> '{}'::jsonb THEN
    INSERT INTO public.task_events(task_id, event_type, actor_id, from_status, to_status, metadata)
    VALUES (NEW.id, 'updated', auth.uid(), OLD.status, NEW.status, changed);
    INSERT INTO public.notifications(user_id, title, body, link, kind)
    SELECT ta.user_id, 'Task updated: ' || NEW.title, NULL, '/tasks/' || NEW.id::text, 'task'
      FROM public.task_assignments ta WHERE ta.task_id = NEW.id AND ta.user_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
END $$;

-- create task with audience
CREATE OR REPLACE FUNCTION public.create_task(
  _title text, _description text DEFAULT NULL, _priority public.task_priority DEFAULT 'normal',
  _due_date timestamptz DEFAULT NULL, _reference_link text DEFAULT NULL,
  _audience public.task_audience DEFAULT 'individual',
  _user_ids uuid[] DEFAULT '{}', _role_ids uuid[] DEFAULT '{}')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); new_id uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(uid) THEN RAISE EXCEPTION 'Only admins can assign tasks'; END IF;
  IF _title IS NULL OR btrim(_title) = '' THEN RAISE EXCEPTION 'Title is required'; END IF;
  IF _audience = 'individual' AND COALESCE(array_length(_user_ids,1),0) = 0 THEN
    RAISE EXCEPTION 'Select at least one volunteer';
  END IF;
  IF _audience = 'roles' AND COALESCE(array_length(_role_ids,1),0) = 0 THEN
    RAISE EXCEPTION 'Select at least one community role';
  END IF;

  INSERT INTO public.tasks (title, description, assigned_by, assigned_to, due_date, priority, reference_link, audience)
  VALUES (btrim(_title), NULLIF(btrim(COALESCE(_description,'')),''), uid,
          CASE WHEN _audience = 'individual' AND array_length(_user_ids,1) = 1 THEN _user_ids[1] ELSE NULL END,
          _due_date, _priority, NULLIF(btrim(COALESCE(_reference_link,'')),''), _audience)
  RETURNING id INTO new_id;

  IF _audience = 'individual' THEN
    INSERT INTO public.task_targets (task_id, user_id)
    SELECT new_id, u FROM unnest(_user_ids) u ON CONFLICT DO NOTHING;
  ELSIF _audience = 'roles' THEN
    INSERT INTO public.task_role_targets (task_id, role_id)
    SELECT new_id, r FROM unnest(_role_ids) r ON CONFLICT DO NOTHING;
  END IF;

  -- materialise assignment rows for currently-eligible volunteers (role members are also resolved live)
  INSERT INTO public.task_assignments (task_id, user_id)
  SELECT new_id, p.id FROM public.profiles p
  WHERE CASE _audience
          WHEN 'community' THEN true
          WHEN 'individual' THEN p.id = ANY(_user_ids)
          ELSE EXISTS (SELECT 1 FROM public.community_team ct
                        WHERE ct.user_id = p.id AND ct.is_active AND ct.role_id = ANY(_role_ids))
        END
  ON CONFLICT DO NOTHING;

  INSERT INTO public.task_events(task_id, event_type, actor_id, to_status, metadata)
  VALUES (new_id, 'assigned', uid, 'pending', jsonb_build_object('audience', _audience));

  INSERT INTO public.notifications(user_id, title, body, link, kind)
  SELECT ta.user_id, 'New task assigned: ' || btrim(_title), COALESCE(LEFT(_description, 200), ''),
         '/tasks/' || new_id::text, 'task'
    FROM public.task_assignments ta WHERE ta.task_id = new_id;

  RETURN new_id;
END $$;
GRANT EXECUTE ON FUNCTION public.create_task(text, text, public.task_priority, timestamptz, text, public.task_audience, uuid[], uuid[]) TO authenticated;

-- ensure an assignment row exists for a visible task (handles volunteers added to a role later)
CREATE OR REPLACE FUNCTION public.ensure_task_assignment(_task_id uuid)
RETURNS public.task_assignments LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); a public.task_assignments;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.can_see_task(_task_id, uid) THEN RAISE EXCEPTION 'Task not found'; END IF;
  SELECT * INTO a FROM public.task_assignments WHERE task_id = _task_id AND user_id = uid;
  IF a.id IS NULL THEN
    INSERT INTO public.task_assignments (task_id, user_id) VALUES (_task_id, uid)
    ON CONFLICT (task_id, user_id) DO UPDATE SET updated_at = now()
    RETURNING * INTO a;
  END IF;
  RETURN a;
END $$;
GRANT EXECUTE ON FUNCTION public.ensure_task_assignment(uuid) TO authenticated;

-- sync tasks.status for single-assignee tasks so legacy reads stay correct
CREATE OR REPLACE FUNCTION public.sync_task_status(_task_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE aud public.task_audience; st public.task_status;
BEGIN
  SELECT audience INTO aud FROM public.tasks WHERE id = _task_id;
  IF aud <> 'individual' THEN RETURN; END IF;
  SELECT status INTO st FROM public.task_assignments WHERE task_id = _task_id ORDER BY created_at LIMIT 1;
  IF st IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.allow_status_transition', 'true', true);
  UPDATE public.tasks SET status = st, completed_at = CASE WHEN st = 'completed' THEN now() ELSE completed_at END
   WHERE id = _task_id AND status IS DISTINCT FROM st;
  PERFORM set_config('app.allow_status_transition', 'false', true);
END $$;

CREATE OR REPLACE FUNCTION public.start_task(_task_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); a public.task_assignments;
BEGIN
  a := public.ensure_task_assignment(_task_id);
  IF a.status NOT IN ('pending','changes_requested') THEN
    RAISE EXCEPTION 'Task cannot be started in status %', a.status;
  END IF;
  UPDATE public.task_assignments SET status = 'in_progress', started_at = COALESCE(started_at, now())
   WHERE id = a.id;
  INSERT INTO public.task_events(task_id, event_type, actor_id, from_status, to_status)
  VALUES (_task_id, 'started', uid, a.status, 'in_progress');
  PERFORM public.sync_task_status(_task_id);
END $$;

CREATE OR REPLACE FUNCTION public.request_task_completion(
  _task_id uuid, _note text DEFAULT NULL, _proof_paths text[] DEFAULT '{}', _link text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); a public.task_assignments; t RECORD; is_resubmit boolean;
BEGIN
  a := public.ensure_task_assignment(_task_id);
  SELECT * INTO t FROM public.tasks WHERE id = _task_id;
  IF a.status NOT IN ('pending','in_progress','changes_requested') THEN
    RAISE EXCEPTION 'Cannot request completion in status %', a.status;
  END IF;
  is_resubmit := (a.status = 'changes_requested');
  UPDATE public.task_assignments
     SET status = 'completion_requested', completion_note = _note,
         completion_proof_paths = COALESCE(_proof_paths, '{}'::text[]),
         completion_reference_link = _link, completion_requested_at = now(),
         started_at = COALESCE(started_at, now())
   WHERE id = a.id;
  INSERT INTO public.task_events(task_id, event_type, actor_id, from_status, to_status, note, metadata)
  VALUES (_task_id, CASE WHEN is_resubmit THEN 'resubmitted' ELSE 'completion_requested' END,
          uid, a.status, 'completion_requested', _note,
          jsonb_build_object('proof_count', COALESCE(array_length(_proof_paths,1),0), 'link', _link));
  INSERT INTO public.notifications(user_id, title, body, link, kind)
  SELECT ur.user_id, 'Completion request: ' || t.title,
         'Requested by ' || COALESCE((SELECT full_name FROM public.profiles WHERE id = uid), 'a volunteer'),
         '/tasks/' || _task_id::text, 'task'
    FROM public.user_roles ur
   WHERE ur.role IN ('admin','super_admin') AND ur.user_id <> uid;
  PERFORM public.sync_task_status(_task_id);
END $$;

DROP FUNCTION IF EXISTS public.review_task_completion(uuid, boolean, text);
CREATE OR REPLACE FUNCTION public.review_task_completion(
  _task_id uuid, _approve boolean, _note text DEFAULT NULL, _user_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); a public.task_assignments; t RECORD; new_status public.task_status;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(uid) THEN RAISE EXCEPTION 'Only admins can review tasks'; END IF;
  SELECT * INTO t FROM public.tasks WHERE id = _task_id;
  IF t IS NULL THEN RAISE EXCEPTION 'Task not found'; END IF;
  SELECT * INTO a FROM public.task_assignments
   WHERE task_id = _task_id
     AND (_user_id IS NULL OR user_id = _user_id)
     AND (_user_id IS NOT NULL OR status = 'completion_requested')
   ORDER BY completion_requested_at NULLS LAST LIMIT 1;
  IF a.id IS NULL THEN RAISE EXCEPTION 'No submission to review'; END IF;
  IF a.user_id = uid THEN RAISE EXCEPTION 'You cannot approve your own task'; END IF;
  IF a.status <> 'completion_requested' THEN RAISE EXCEPTION 'Task is not awaiting review'; END IF;
  new_status := CASE WHEN _approve THEN 'completed'::public.task_status ELSE 'changes_requested'::public.task_status END;

  UPDATE public.task_assignments
     SET status = new_status, reviewed_by = uid, reviewed_at = now(), review_note = _note,
         completed_at = CASE WHEN _approve THEN now() ELSE completed_at END
   WHERE id = a.id;

  INSERT INTO public.task_events(task_id, event_type, actor_id, from_status, to_status, note, metadata)
  VALUES (_task_id, CASE WHEN _approve THEN 'approved' ELSE 'changes_requested' END,
          uid, a.status, new_status, _note, jsonb_build_object('user_id', a.user_id));

  INSERT INTO public.notifications(user_id, title, body, link, kind)
  VALUES (a.user_id,
    CASE WHEN _approve THEN 'Task approved: ' || t.title ELSE 'Changes requested: ' || t.title END,
    _note, '/tasks/' || _task_id::text, 'task');

  PERFORM public.sync_task_status(_task_id);
END $$;
GRANT EXECUTE ON FUNCTION public.review_task_completion(uuid, boolean, text, uuid) TO authenticated;

-- =========================================================
-- 2. UNIFIED NSS CALCULATION ENGINE
-- =========================================================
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
    FROM calc_placeholder b
  )
  SELECT NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::int, NULL::text, NULL::numeric, NULL::numeric,
         NULL::numeric, NULL::int, NULL::int, NULL::int, NULL::int, NULL::numeric, NULL::int,
         NULL::timestamptz, NULL::int, NULL::int, NULL::text, NULL::text, NULL::numeric WHERE false;
END;
$function$;
