CREATE POLICY "complaint attachments insert own" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'complaint-attachments' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "complaint attachments read own or admin" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'complaint-attachments'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin(auth.uid())));

CREATE POLICY "complaint attachments delete own or admin" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'complaint-attachments'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin(auth.uid())));
