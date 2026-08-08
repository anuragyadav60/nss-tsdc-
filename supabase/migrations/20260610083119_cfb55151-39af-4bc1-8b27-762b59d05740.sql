-- Restore EXECUTE on RLS helper functions to authenticated.
-- These SECURITY DEFINER helpers are referenced inside RLS policies; without
-- EXECUTE for the calling role, every policy that references them silently
-- fails and queries return zero rows / hang the UI on loading.
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated;