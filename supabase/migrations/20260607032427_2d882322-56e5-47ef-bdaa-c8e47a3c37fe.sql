
-- Notice priority
DO $$ BEGIN
  CREATE TYPE notice_priority AS ENUM ('normal','important','urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.notices
  ADD COLUMN IF NOT EXISTS priority notice_priority NOT NULL DEFAULT 'normal';

CREATE INDEX IF NOT EXISTS idx_notices_pinned_created
  ON public.notices (is_pinned DESC, created_at DESC);

-- Prevent removing the last super_admin
CREATE OR REPLACE FUNCTION public.protect_last_super_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  remaining int;
BEGIN
  IF (TG_OP = 'DELETE' AND OLD.role = 'super_admin')
     OR (TG_OP = 'UPDATE' AND OLD.role = 'super_admin' AND NEW.role <> 'super_admin') THEN
    SELECT count(*) INTO remaining FROM public.user_roles WHERE role = 'super_admin' AND user_id <> OLD.user_id;
    IF remaining = 0 THEN
      RAISE EXCEPTION 'Cannot remove the last Super Admin';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.protect_last_super_admin() FROM PUBLIC, authenticated, anon;

DROP TRIGGER IF EXISTS trg_protect_last_super_admin ON public.user_roles;
CREATE TRIGGER trg_protect_last_super_admin
BEFORE DELETE OR UPDATE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.protect_last_super_admin();

-- Auto-update event status based on dates (callable manually & via trigger on read-time)
CREATE OR REPLACE FUNCTION public.compute_event_status(_start timestamptz, _end timestamptz)
RETURNS event_status
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN now() < _start THEN 'upcoming'::event_status
    WHEN now() BETWEEN _start AND _end THEN 'ongoing'::event_status
    ELSE 'completed'::event_status
  END;
$$;

CREATE OR REPLACE FUNCTION public.events_auto_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.status := public.compute_event_status(NEW.start_at, NEW.end_at);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.events_auto_status() FROM PUBLIC, authenticated, anon;

DROP TRIGGER IF EXISTS trg_events_auto_status ON public.events;
CREATE TRIGGER trg_events_auto_status
BEFORE INSERT OR UPDATE OF start_at, end_at ON public.events
FOR EACH ROW EXECUTE FUNCTION public.events_auto_status();

-- Backfill statuses now
UPDATE public.events
   SET status = public.compute_event_status(start_at, end_at);

-- Helpful indexes
CREATE INDEX IF NOT EXISTS idx_profiles_full_name ON public.profiles (lower(full_name));
CREATE INDEX IF NOT EXISTS idx_certs_user ON public.certificates (user_id, issued_at DESC);
