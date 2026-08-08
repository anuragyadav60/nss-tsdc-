CREATE OR REPLACE FUNCTION public.admin_notify_user(
  _user_id uuid,
  _title text,
  _body text DEFAULT NULL,
  _link text DEFAULT NULL,
  _kind text DEFAULT 'reminder'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF _title IS NULL OR btrim(_title) = '' THEN RAISE EXCEPTION 'Title is required'; END IF;
  INSERT INTO public.notifications (user_id, title, body, link, kind)
  VALUES (_user_id, _title, _body, _link, COALESCE(_kind, 'reminder'));
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_notify_user(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_notify_user(uuid, text, text, text, text) TO authenticated;