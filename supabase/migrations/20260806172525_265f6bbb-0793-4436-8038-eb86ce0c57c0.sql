-- =========================================================
-- SECURITY FIX: notice notification fan-out respects audience
-- =========================================================
CREATE OR REPLACE FUNCTION public.notify_on_notice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, body, link, kind)
  SELECT p.id,
         'New notice: ' || NEW.title,
         LEFT(COALESCE(NEW.body,''), 200),
         '/notices/' || NEW.id::text,
         CASE WHEN NEW.priority = 'urgent' THEN 'urgent' ELSE 'notice' END
    FROM public.profiles p
   WHERE NEW.audience <> 'admins'::notice_audience
      OR public.is_admin(p.id);
  RETURN NEW;
END;
$$;

-- =========================================================
-- B5: EVENT MANAGERS
-- =========================================================
CREATE TABLE IF NOT EXISTS public.event_managers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  removed_by uuid REFERENCES public.profiles(id),
  removed_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS event_managers_active_uniq
  ON public.event_managers(event_id, user_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS event_managers_user_idx ON public.event_managers(user_id);
CREATE INDEX IF NOT EXISTS event_managers_event_idx ON public.event_managers(event_id);

GRANT SELECT ON public.event_managers TO authenticated;
GRANT ALL ON public.event_managers TO service_role;
ALTER TABLE public.event_managers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users can view event managers"
  ON public.event_managers FOR SELECT TO authenticated USING (true);

CREATE TRIGGER trg_event_managers_updated
  BEFORE UPDATE ON public.event_managers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Timeline (append-only)
CREATE TABLE IF NOT EXISTS public.event_manager_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  actor_id uuid REFERENCES public.profiles(id),
  note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_manager_events_user_idx ON public.event_manager_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS event_manager_events_event_idx ON public.event_manager_events(event_id, created_at DESC);

GRANT SELECT ON public.event_manager_events TO authenticated;
GRANT ALL ON public.event_manager_events TO service_role;
ALTER TABLE public.event_manager_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users can view manager timeline"
  ON public.event_manager_events FOR SELECT TO authenticated USING (true);

-- =========================================================
-- RPCs
-- =========================================================
CREATE OR REPLACE FUNCTION public.assign_event_managers(_event_id uuid, _user_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE uid uuid := auth.uid(); evt RECORD; u uuid; added integer := 0;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(uid) THEN RAISE EXCEPTION 'Only admins can assign event managers'; END IF;
  SELECT * INTO evt FROM public.events WHERE id = _event_id;
  IF evt IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF COALESCE(array_length(_user_ids,1),0) = 0 THEN RAISE EXCEPTION 'Select at least one volunteer'; END IF;

  FOREACH u IN ARRAY _user_ids LOOP
    IF NOT EXISTS (SELECT 1 FROM public.event_registrations r WHERE r.event_id = _event_id AND r.user_id = u) THEN
      RAISE EXCEPTION 'Managers must be registered for this event';
    END IF;
    IF EXISTS (SELECT 1 FROM public.event_managers m WHERE m.event_id = _event_id AND m.user_id = u AND m.is_active) THEN
      CONTINUE;
    END IF;
    INSERT INTO public.event_managers (event_id, user_id, assigned_by) VALUES (_event_id, u, uid);
    INSERT INTO public.event_manager_events (event_id, user_id, event_type, actor_id, note)
    VALUES (_event_id, u, 'assigned', uid, 'Assigned as event manager');
    INSERT INTO public.notifications (user_id, title, body, link, kind)
    VALUES (u, 'You are now managing: ' || evt.title,
            'Assigned by ' || COALESCE((SELECT full_name FROM public.profiles WHERE id = uid), 'an admin'),
            '/events/' || _event_id::text, 'event');
    added := added + 1;
  END LOOP;
  RETURN added;
END $$;

CREATE OR REPLACE FUNCTION public.remove_event_manager(_event_id uuid, _user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE uid uuid := auth.uid(); evt_title text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(uid) THEN RAISE EXCEPTION 'Only admins can remove event managers'; END IF;
  SELECT title INTO evt_title FROM public.events WHERE id = _event_id;
  UPDATE public.event_managers
     SET is_active = false, removed_by = uid, removed_at = now()
   WHERE event_id = _event_id AND user_id = _user_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Manager assignment not found'; END IF;
  INSERT INTO public.event_manager_events (event_id, user_id, event_type, actor_id, note)
  VALUES (_event_id, _user_id, 'removed', uid, 'Removed as event manager');
  INSERT INTO public.notifications (user_id, title, body, link, kind)
  VALUES (_user_id, 'Removed from managing: ' || COALESCE(evt_title,'event'), NULL,
          '/events/' || _event_id::text, 'event');
END $$;

-- Manager performance metrics
CREATE OR REPLACE FUNCTION public.event_manager_stats(_user_id uuid DEFAULT NULL::uuid)
RETURNS TABLE(
  user_id uuid, full_name text, avatar_url text, community_role text,
  total_events integer, upcoming_events integer, ongoing_events integer, completed_events integer,
  avg_attendance numeric, hours_generated numeric, certificates_generated integer,
  feedback_score numeric, completion_rate numeric, last_assigned_at timestamptz
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH mgr AS (
    SELECT m.user_id AS uid, m.event_id, m.assigned_at, e.status, e.start_at
      FROM public.event_managers m
      JOIN public.events e ON e.id = m.event_id
     WHERE m.is_active
       AND (_user_id IS NULL OR m.user_id = _user_id)
  ), att AS (
    SELECT m.uid, m.event_id,
           COUNT(*) FILTER (WHERE a.status IN ('present','late'))::numeric AS present_n,
           COUNT(a.id)::numeric AS marked_n,
           COALESCE(SUM(a.hours),0)::numeric AS hrs
      FROM mgr m LEFT JOIN public.attendance a ON a.event_id = m.event_id
     GROUP BY m.uid, m.event_id
  ), reg AS (
    SELECT m.uid, m.event_id, COUNT(r.id)::numeric AS reg_n
      FROM mgr m LEFT JOIN public.event_registrations r ON r.event_id = m.event_id
     GROUP BY m.uid, m.event_id
  ), fb AS (
    SELECT m.uid, AVG(f.rating)::numeric AS score
      FROM mgr m JOIN public.feedback f ON f.event_id = m.event_id
     GROUP BY m.uid
  ), cert AS (
    SELECT m.uid, COUNT(c.id)::integer AS n
      FROM mgr m JOIN public.certificates c ON c.issued_at >= m.assigned_at
     GROUP BY m.uid
  )
  SELECT
    g.uid,
    p.full_name,
    p.avatar_url,
    (SELECT string_agg(cr.name, ', ' ORDER BY cr.display_order)
       FROM public.community_team ct JOIN public.community_roles cr ON cr.id = ct.role_id
      WHERE ct.user_id = g.uid AND ct.is_active),
    g.total_events,
    g.upcoming_events,
    g.ongoing_events,
    g.completed_events,
    ROUND(COALESCE(g.avg_att, 0), 1),
    ROUND(COALESCE(g.hrs, 0), 2),
    COALESCE(cert.n, 0),
    ROUND(COALESCE(fb.score, 0), 2),
    CASE WHEN g.total_events > 0
         THEN ROUND((g.completed_events::numeric / g.total_events::numeric) * 100, 1)
         ELSE 0::numeric END,
    g.last_assigned_at
  FROM (
    SELECT m.uid,
      COUNT(*)::integer AS total_events,
      COUNT(*) FILTER (WHERE m.status = 'upcoming')::integer AS upcoming_events,
      COUNT(*) FILTER (WHERE m.status = 'ongoing')::integer AS ongoing_events,
      COUNT(*) FILTER (WHERE m.status = 'completed')::integer AS completed_events,
      AVG(CASE WHEN COALESCE(r.reg_n,0) > 0 THEN (a.present_n / r.reg_n) * 100 ELSE NULL END) AS avg_att,
      SUM(COALESCE(a.hrs,0)) AS hrs,
      MAX(m.assigned_at) AS last_assigned_at
    FROM mgr m
    LEFT JOIN att a ON a.uid = m.uid AND a.event_id = m.event_id
    LEFT JOIN reg r ON r.uid = m.uid AND r.event_id = m.event_id
    GROUP BY m.uid
  ) g
  LEFT JOIN public.profiles p ON p.id = g.uid
  LEFT JOIN fb ON fb.uid = g.uid
  LEFT JOIN cert ON cert.uid = g.uid
  ORDER BY g.total_events DESC, p.full_name;
$$;

-- =========================================================
-- Completion + attendance-approval timeline & notifications
-- =========================================================
CREATE OR REPLACE FUNCTION public.event_managers_on_complete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status = 'completed'::event_status AND OLD.status IS DISTINCT FROM 'completed'::event_status THEN
    INSERT INTO public.event_manager_events (event_id, user_id, event_type, actor_id, note)
    SELECT NEW.id, m.user_id, 'event_completed', auth.uid(), 'Managed event completed'
      FROM public.event_managers m WHERE m.event_id = NEW.id AND m.is_active;

    INSERT INTO public.notifications (user_id, title, body, link, kind)
    SELECT m.user_id, 'Managed event completed: ' || NEW.title, NULL,
           '/events/' || NEW.id::text, 'event'
      FROM public.event_managers m WHERE m.event_id = NEW.id AND m.is_active;

    IF EXISTS (SELECT 1 FROM public.event_managers m WHERE m.event_id = NEW.id AND m.is_active) THEN
      INSERT INTO public.notifications (user_id, title, body, link, kind)
      SELECT ur.user_id, 'Managed event completed: ' || NEW.title,
             'Managed by ' || COALESCE((
                SELECT string_agg(p.full_name, ', ')
                  FROM public.event_managers m2 JOIN public.profiles p ON p.id = m2.user_id
                 WHERE m2.event_id = NEW.id AND m2.is_active), 'assigned managers'),
             '/events/' || NEW.id::text, 'event'
        FROM public.user_roles ur WHERE ur.role IN ('admin','super_admin');
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_event_managers_on_complete
  AFTER UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.event_managers_on_complete();

CREATE OR REPLACE FUNCTION public.event_managers_on_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.event_manager_events (event_id, user_id, event_type, actor_id, note, metadata)
  SELECT NEW.event_id, m.user_id, 'attendance_approved', NEW.marked_by,
         'Attendance marked ' || NEW.status::text,
         jsonb_build_object('volunteer_id', NEW.user_id, 'hours', NEW.hours)
    FROM public.event_managers m
   WHERE m.event_id = NEW.event_id AND m.is_active;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_event_managers_on_attendance
  AFTER INSERT ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.event_managers_on_attendance();

GRANT EXECUTE ON FUNCTION public.assign_event_managers(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_event_manager(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.event_manager_stats(uuid) TO authenticated;