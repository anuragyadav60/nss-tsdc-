-- Restrict SELECT on certificates bucket to owner (folder = auth.uid()) or admins
DROP POLICY IF EXISTS "auth read shared buckets" ON storage.objects;

CREATE POLICY "auth read shared buckets"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = ANY (ARRAY['gallery'::text, 'event-banners'::text, 'notice-attachments'::text]));

CREATE POLICY "users read own or admin certificates"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'certificates'
  AND (
    (storage.foldername(name))[1] = (auth.uid())::text
    OR public.is_admin(auth.uid())
  )
);