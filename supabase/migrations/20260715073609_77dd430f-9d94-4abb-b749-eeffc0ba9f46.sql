DROP POLICY IF EXISTS "self register" ON public.event_registrations;
DROP POLICY IF EXISTS "self register open events only" ON public.event_registrations;

CREATE POLICY "self register open events only"
ON public.event_registrations
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.events e
    WHERE e.id = event_id
      AND e.status <> 'completed'::event_status
      AND COALESCE(e.completed_manually, false) = false
      AND now() <= e.end_at
  )
);

CREATE OR REPLACE FUNCTION public.self_check_in(_event_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
  IF evt.status = 'completed'::event_status OR COALESCE(evt.completed_manually, false) THEN
    RAISE EXCEPTION 'Event is completed';
  END IF;
  IF now() < evt.start_at THEN RAISE EXCEPTION 'Check-in not yet open'; END IF;
  IF now() > evt.end_at + interval '30 minutes' THEN RAISE EXCEPTION 'Check-in window has closed'; END IF;

  SELECT EXISTS(SELECT 1 FROM public.event_registrations WHERE event_id=_event_id AND user_id=uid) INTO is_reg;
  IF NOT is_reg THEN
    INSERT INTO public.event_registrations(event_id,user_id) VALUES (_event_id, uid) ON CONFLICT DO NOTHING;
  END IF;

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
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE evt_title text;
BEGIN
  SELECT title INTO evt_title FROM public.events WHERE id = NEW.event_id;
  INSERT INTO public.notifications (user_id, title, body, link, kind)
  VALUES (NEW.user_id,
    'Attendance: ' || NEW.status,
    COALESCE(evt_title,'Event') || ' — ' || NEW.hours || ' hours',
    '/attendance',
    'attendance');
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_notice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.notify_all_users(
    'New notice: ' || NEW.title,
    LEFT(COALESCE(NEW.body,''), 200),
    '/notices/' || NEW.id::text,
    CASE WHEN NEW.priority = 'urgent' THEN 'urgent' ELSE 'notice' END
  );
  RETURN NEW;
END;
$function$;

UPDATE public.notifications
SET link = '/attendance'
WHERE kind = 'attendance';

UPDATE public.notifications
SET link = '/certificates'
WHERE kind = 'certificate';

UPDATE public.notifications n
SET link = '/notices/' || no.id::text
FROM public.notices no
WHERE n.kind IN ('notice', 'urgent')
  AND n.title = 'New notice: ' || no.title
  AND (n.link IS NULL OR n.link = '/notices');