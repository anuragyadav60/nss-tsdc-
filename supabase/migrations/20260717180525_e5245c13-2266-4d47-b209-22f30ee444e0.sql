
CREATE POLICY "auth read team photos" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'team-photos');
CREATE POLICY "admins write team photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'team-photos' AND public.is_admin(auth.uid()));
CREATE POLICY "admins update team photos" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'team-photos' AND public.is_admin(auth.uid()));
CREATE POLICY "admins delete team photos" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'team-photos' AND public.is_admin(auth.uid()));
