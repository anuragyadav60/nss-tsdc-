REVOKE ALL ON FUNCTION public.volunteer_activity(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.volunteer_directory(text, text, text, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.volunteer_departments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.volunteer_activity(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.volunteer_directory(text, text, text, text, text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.volunteer_departments() TO authenticated;