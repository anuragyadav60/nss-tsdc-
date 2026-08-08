
DROP POLICY IF EXISTS "users upload own profile photos" ON storage.objects;
DROP POLICY IF EXISTS "users update own profile photos" ON storage.objects;

CREATE POLICY "users upload own profile photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'profile-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND lower(storage.extension(name)) IN ('jpg','jpeg','png','webp','gif')
    AND (
      metadata IS NULL
      OR metadata->>'mimetype' IS NULL
      OR metadata->>'mimetype' LIKE 'image/%'
    )
  );

CREATE POLICY "users update own profile photos" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (
    bucket_id = 'profile-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND lower(storage.extension(name)) IN ('jpg','jpeg','png','webp','gif')
    AND (
      metadata IS NULL
      OR metadata->>'mimetype' IS NULL
      OR metadata->>'mimetype' LIKE 'image/%'
    )
  );
