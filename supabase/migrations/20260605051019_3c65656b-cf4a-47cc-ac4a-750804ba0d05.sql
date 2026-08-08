
-- Read access for signed-in users (gallery, banners, notices, certificates)
CREATE POLICY "auth read shared buckets" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('gallery','event-banners','notice-attachments','certificates'));

-- Admin manage shared buckets
CREATE POLICY "admins write gallery" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('gallery','event-banners','notice-attachments','certificates') AND public.is_admin(auth.uid()));
CREATE POLICY "admins update gallery" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id IN ('gallery','event-banners','notice-attachments','certificates') AND public.is_admin(auth.uid()));
CREATE POLICY "admins delete gallery" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('gallery','event-banners','notice-attachments','certificates') AND public.is_admin(auth.uid()));

-- Profile photos: each user owns folder named after their uid
CREATE POLICY "users read own profile photos" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'profile-photos' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin(auth.uid())));
CREATE POLICY "users upload own profile photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "users update own profile photos" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "users delete own profile photos" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
