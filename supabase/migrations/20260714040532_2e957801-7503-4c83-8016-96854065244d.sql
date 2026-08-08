ALTER TABLE public.events ADD COLUMN IF NOT EXISTS completed_manually boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.events_auto_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.completed_manually THEN
    NEW.status := 'completed'::event_status;
  ELSE
    NEW.status := public.compute_event_status(NEW.start_at, NEW.end_at);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_event_completed(_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Only admins can mark events completed';
  END IF;
  UPDATE public.events
    SET completed_manually = true,
        status = 'completed'::event_status,
        updated_at = now()
  WHERE id = _event_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_event_completed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_event_completed(uuid) TO authenticated;