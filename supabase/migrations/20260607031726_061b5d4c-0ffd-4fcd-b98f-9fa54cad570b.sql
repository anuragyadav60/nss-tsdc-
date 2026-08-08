
REVOKE EXECUTE ON FUNCTION public.attendance_compute_hours() FROM PUBLIC, authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.attendance_sync_hours_log() FROM PUBLIC, authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.events_recompute_attendance() FROM PUBLIC, authenticated, anon;
