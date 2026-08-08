-- Restore EXECUTE on compute_event_status for authenticated (and anon for parity with public event reads).
-- This function is called inside the events BEFORE INSERT/UPDATE trigger (events_auto_status),
-- which runs as the invoking user (not SECURITY DEFINER), so authenticated needs EXECUTE.
GRANT EXECUTE ON FUNCTION public.compute_event_status(timestamptz, timestamptz) TO authenticated;

-- Also re-grant EXECUTE on the other in-trigger helper functions that are called via PERFORM/regular
-- function invocation from user-context triggers. Trigger functions themselves don't require runtime
-- EXECUTE, but any regular function they call does.
-- (has_role and is_admin were already restored in a prior migration.)
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated;
