
REVOKE ALL ON FUNCTION public.notify_all_users(text,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_notice() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_attendance() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_on_certificate() FROM PUBLIC, anon, authenticated;
