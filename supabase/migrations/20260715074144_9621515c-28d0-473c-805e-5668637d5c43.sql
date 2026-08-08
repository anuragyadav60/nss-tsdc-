CREATE OR REPLACE FUNCTION public.prevent_closed_event_registration()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  evt RECORD;
BEGIN
  SELECT id, status, completed_manually, end_at
  INTO evt
  FROM public.events
  WHERE id = NEW.event_id;

  IF evt IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF evt.status = 'completed'::event_status OR COALESCE(evt.completed_manually, false) OR now() > evt.end_at THEN
    RAISE EXCEPTION 'Registration is closed for this event';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_closed_event_registration ON public.event_registrations;
CREATE TRIGGER trg_prevent_closed_event_registration
BEFORE INSERT OR UPDATE OF event_id ON public.event_registrations
FOR EACH ROW
EXECUTE FUNCTION public.prevent_closed_event_registration();