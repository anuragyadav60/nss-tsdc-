
-- Auto-compute hours on attendance based on status + event.hours_awarded
CREATE OR REPLACE FUNCTION public.attendance_compute_hours()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  full_hours numeric(5,2);
BEGIN
  SELECT hours_awarded INTO full_hours FROM public.events WHERE id = NEW.event_id;
  full_hours := COALESCE(full_hours, 0);

  IF NEW.status = 'present' THEN
    NEW.hours := full_hours;
  ELSIF NEW.status = 'late' THEN
    NEW.hours := ROUND(full_hours * 0.75, 2);
  ELSIF NEW.status = 'absent' THEN
    NEW.hours := 0;
  ELSIF NEW.status = 'excused' THEN
    -- keep admin-provided value, default 0
    NEW.hours := COALESCE(NEW.hours, 0);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_compute_hours ON public.attendance;
CREATE TRIGGER trg_attendance_compute_hours
BEFORE INSERT OR UPDATE ON public.attendance
FOR EACH ROW EXECUTE FUNCTION public.attendance_compute_hours();

-- Sync hours_log with attendance
CREATE OR REPLACE FUNCTION public.attendance_sync_hours_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.hours_log
      WHERE event_id = OLD.event_id AND user_id = OLD.user_id AND reason = 'attendance';
    RETURN OLD;
  END IF;

  -- Upsert hours_log row tied to (event_id,user_id,reason='attendance')
  DELETE FROM public.hours_log
    WHERE event_id = NEW.event_id AND user_id = NEW.user_id AND reason = 'attendance';

  IF NEW.hours > 0 THEN
    INSERT INTO public.hours_log (user_id, event_id, hours, reason, awarded_by)
    VALUES (NEW.user_id, NEW.event_id, NEW.hours, 'attendance', NEW.marked_by);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_sync_hours_log ON public.attendance;
CREATE TRIGGER trg_attendance_sync_hours_log
AFTER INSERT OR UPDATE OR DELETE ON public.attendance
FOR EACH ROW EXECUTE FUNCTION public.attendance_sync_hours_log();

-- If an event's hours_awarded changes, recompute attendance hours for that event
CREATE OR REPLACE FUNCTION public.events_recompute_attendance()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.hours_awarded IS DISTINCT FROM OLD.hours_awarded THEN
    UPDATE public.attendance
       SET marked_at = marked_at  -- noop touch fires BEFORE trigger to recompute
     WHERE event_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_events_recompute_attendance ON public.events;
CREATE TRIGGER trg_events_recompute_attendance
AFTER UPDATE ON public.events
FOR EACH ROW EXECUTE FUNCTION public.events_recompute_attendance();

-- Backfill existing data
UPDATE public.attendance a
   SET hours = CASE a.status
                 WHEN 'present' THEN COALESCE(e.hours_awarded, 0)
                 WHEN 'late'    THEN ROUND(COALESCE(e.hours_awarded, 0) * 0.75, 2)
                 WHEN 'absent'  THEN 0
                 ELSE a.hours
               END
  FROM public.events e
 WHERE a.event_id = e.id;

DELETE FROM public.hours_log WHERE reason = 'attendance';
INSERT INTO public.hours_log (user_id, event_id, hours, reason, awarded_by)
SELECT user_id, event_id, hours, 'attendance', marked_by
  FROM public.attendance WHERE hours > 0;
