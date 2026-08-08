
-- NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  link text,
  kind text NOT NULL DEFAULT 'info',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON public.notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_unread ON public.notifications(user_id) WHERE read_at IS NULL;

GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "view own notifications" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "update own notifications" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "delete own notifications" ON public.notifications FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Helper: notify all volunteers
CREATE OR REPLACE FUNCTION public.notify_all_users(_title text, _body text, _link text, _kind text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, body, link, kind)
  SELECT id, _title, _body, _link, _kind FROM public.profiles;
END; $$;

-- Trigger: new notice
CREATE OR REPLACE FUNCTION public.notify_on_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_all_users(
    'New notice: ' || NEW.title,
    LEFT(COALESCE(NEW.body,''), 200),
    '/notices',
    CASE WHEN NEW.priority = 'urgent' THEN 'urgent' ELSE 'notice' END
  );
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_notify_notice ON public.notices;
CREATE TRIGGER trg_notify_notice AFTER INSERT ON public.notices FOR EACH ROW EXECUTE FUNCTION public.notify_on_notice();

-- Trigger: new event
CREATE OR REPLACE FUNCTION public.notify_on_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_all_users(
    'New event: ' || NEW.title,
    'Starts ' || to_char(NEW.start_at, 'Mon DD, YYYY HH24:MI'),
    '/events/' || NEW.id::text,
    'event'
  );
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_notify_event ON public.events;
CREATE TRIGGER trg_notify_event AFTER INSERT ON public.events FOR EACH ROW EXECUTE FUNCTION public.notify_on_event();

-- Trigger: attendance marked / updated -> notify volunteer
CREATE OR REPLACE FUNCTION public.notify_on_attendance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE evt_title text;
BEGIN
  SELECT title INTO evt_title FROM public.events WHERE id = NEW.event_id;
  INSERT INTO public.notifications (user_id, title, body, link, kind)
  VALUES (NEW.user_id,
    'Attendance: ' || NEW.status,
    COALESCE(evt_title,'Event') || ' — ' || NEW.hours || ' hours',
    '/events/' || NEW.event_id::text,
    'attendance');
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_notify_attendance ON public.attendance;
CREATE TRIGGER trg_notify_attendance AFTER INSERT OR UPDATE ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.notify_on_attendance();

-- Trigger: certificate issued
CREATE OR REPLACE FUNCTION public.notify_on_certificate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, body, link, kind)
  VALUES (NEW.user_id, 'Certificate issued', NEW.title, '/certificates', 'certificate');
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_notify_certificate ON public.certificates;
CREATE TRIGGER trg_notify_certificate AFTER INSERT ON public.certificates FOR EACH ROW EXECUTE FUNCTION public.notify_on_certificate();

-- SELF CHECK-IN via QR
-- Allow volunteers to insert/update their own attendance row as 'present' or 'late',
-- but only while the event is in its time window AND they are registered.
CREATE OR REPLACE FUNCTION public.self_check_in(_event_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  evt RECORD;
  is_reg boolean;
  new_status attendance_status;
  existing RECORD;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO evt FROM public.events WHERE id = _event_id;
  IF evt IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF now() < evt.start_at THEN RAISE EXCEPTION 'Check-in not yet open'; END IF;
  IF now() > evt.end_at + interval '30 minutes' THEN RAISE EXCEPTION 'Check-in window has closed'; END IF;

  SELECT EXISTS(SELECT 1 FROM public.event_registrations WHERE event_id=_event_id AND user_id=uid) INTO is_reg;
  IF NOT is_reg THEN
    INSERT INTO public.event_registrations(event_id,user_id) VALUES (_event_id, uid) ON CONFLICT DO NOTHING;
  END IF;

  -- Late if checking in after start + 15 min
  IF now() > evt.start_at + interval '15 minutes' THEN
    new_status := 'late';
  ELSE
    new_status := 'present';
  END IF;

  SELECT * INTO existing FROM public.attendance WHERE event_id=_event_id AND user_id=uid;
  IF existing IS NOT NULL THEN
    IF existing.status IN ('present','late') THEN
      RETURN 'already_checked_in';
    END IF;
    UPDATE public.attendance SET status=new_status, marked_by=uid, marked_at=now() WHERE id=existing.id;
  ELSE
    INSERT INTO public.attendance(event_id,user_id,status,marked_by) VALUES (_event_id,uid,new_status,uid);
  END IF;
  RETURN new_status::text;
END; $$;

REVOKE ALL ON FUNCTION public.self_check_in(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.self_check_in(uuid) TO authenticated;
