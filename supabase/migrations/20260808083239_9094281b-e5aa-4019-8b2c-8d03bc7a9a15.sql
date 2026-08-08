DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure::text AS sig, p.proname,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_ok,
           (p.proacl::text LIKE '%authenticated=X%') AS auth_explicit
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prosecdef
       AND p.proname <> 'verify_certificate'
       AND p.proacl::text LIKE '%=X/%'
  LOOP
    -- only drop the blanket PUBLIC grant; never remove an explicit role grant
    IF r.auth_explicit OR NOT r.auth_ok THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', r.sig);
    ELSE
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', r.sig);
    END IF;
  END LOOP;
END $$;