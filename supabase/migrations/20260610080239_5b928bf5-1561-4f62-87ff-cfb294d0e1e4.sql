
-- Set immutable search_path on compute_event_status
CREATE OR REPLACE FUNCTION public.compute_event_status(_start timestamp with time zone, _end timestamp with time zone)
RETURNS event_status
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN now() < _start THEN 'upcoming'::event_status
    WHEN now() BETWEEN _start AND _end THEN 'ongoing'::event_status
    ELSE 'completed'::event_status
  END;
$$;

-- Revoke broad EXECUTE on SECURITY DEFINER / internal helpers
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_admin(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.events_auto_status() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.attendance_compute_hours() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.attendance_sync_hours_log() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.events_recompute_attendance() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_last_super_admin() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_on_attendance() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_on_certificate() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_all_users(text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_on_notice() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_on_event() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.compute_event_status(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon, authenticated;

-- Keep intentionally callable RPCs
REVOKE EXECUTE ON FUNCTION public.verify_certificate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate(text) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.self_check_in(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.self_check_in(uuid) TO authenticated;
