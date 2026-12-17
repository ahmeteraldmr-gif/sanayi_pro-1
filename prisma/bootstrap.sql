-- Run ONCE as the database administrator in a NEW Supabase project (safe & idempotent).
-- No passwords here. Set distinct login passwords outside source control.
-- Does not alter/drop existing application tables or Supabase Auth objects.
BEGIN;
DO $$
DECLARE
  role_name text;
  caller_role text := current_user;
BEGIN
  PERFORM set_config('sanayipro.bootstrap_caller', caller_role, true);
  FOREACH role_name IN ARRAY ARRAY['sanayipro_migrator', 'sanayipro_runtime', 'sanayipro_onboarding'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('CREATE ROLE %I LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION', role_name);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit)) THEN
      RAISE EXCEPTION 'Unsafe existing role: %; inspect manually before proceeding', role_name;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = role_name) THEN
      RAISE EXCEPTION 'Role % must not inherit or SET ROLE into other roles', role_name;
    END IF;
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), role_name);
  END LOOP;
  EXECUTE format('GRANT sanayipro_migrator TO %I', caller_role);
END $$;

CREATE SCHEMA IF NOT EXISTS sanayipro AUTHORIZATION sanayipro_migrator;
DO $$ BEGIN
  IF (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'sanayipro') <> 'sanayipro_migrator' THEN
    RAISE EXCEPTION 'Existing sanayipro schema has a different owner; inspect manually';
  END IF;
END $$;

SET LOCAL ROLE sanayipro_migrator;
REVOKE ALL ON SCHEMA sanayipro FROM PUBLIC;
GRANT USAGE ON SCHEMA sanayipro TO sanayipro_runtime, sanayipro_onboarding;

-- SECURITY INVOKER JWT subject helper inside sanayipro so RLS never depends on
-- GRANT USAGE ON SCHEMA auth (unavailable to postgres on hosted Supabase).
CREATE OR REPLACE FUNCTION sanayipro.current_user_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')
  )::uuid
$$;
REVOKE ALL ON FUNCTION sanayipro.current_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sanayipro.current_user_id() TO sanayipro_migrator, sanayipro_runtime, sanayipro_onboarding;

DO $$ BEGIN
  EXECUTE format('GRANT USAGE, CREATE ON SCHEMA sanayipro TO %I', current_setting('sanayipro.bootstrap_caller'));
  EXECUTE format('SET LOCAL ROLE %I', current_setting('sanayipro.bootstrap_caller'));
END $$;

-- Create user_profiles with the auth.users(id) FK as the bootstrap administrator
-- because hosted Supabase grants auth.users REFERENCES to postgres without GRANT OPTION.
CREATE TABLE IF NOT EXISTS sanayipro.user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  display_name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz(3) NOT NULL DEFAULT now()
);
ALTER TABLE sanayipro.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE sanayipro.user_profiles FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'sanayipro' AND tablename = 'user_profiles' AND policyname = 'maintenance') THEN
    CREATE POLICY maintenance ON sanayipro.user_profiles FOR ALL TO sanayipro_migrator USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'sanayipro' AND tablename = 'user_profiles' AND policyname = 'profile_self') THEN
    CREATE POLICY profile_self ON sanayipro.user_profiles FOR SELECT TO sanayipro_runtime USING (id = sanayipro.current_user_id() AND active);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'sanayipro' AND tablename = 'user_profiles' AND policyname = 'onboarding_profile_insert') THEN
    CREATE POLICY onboarding_profile_insert ON sanayipro.user_profiles FOR INSERT TO sanayipro_onboarding WITH CHECK (id = sanayipro.current_user_id());
  END IF;
END $$;
REVOKE ALL ON sanayipro.user_profiles FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES ON sanayipro.user_profiles TO sanayipro_migrator;
GRANT SELECT ON sanayipro.user_profiles TO sanayipro_runtime;
GRANT INSERT ON sanayipro.user_profiles TO sanayipro_onboarding;

SET LOCAL ROLE sanayipro_migrator;
-- This private schema is intentionally NOT exposed through the Data API.
DO $$ DECLARE role_name text; BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA sanayipro FROM %I', role_name);
    END IF;
  END LOOP;
  EXECUTE format('REVOKE CREATE, USAGE ON SCHEMA sanayipro FROM %I', current_setting('sanayipro.bootstrap_caller'));
  EXECUTE format('SET LOCAL ROLE %I', current_setting('sanayipro.bootstrap_caller'));
  EXECUTE format('REVOKE sanayipro_migrator FROM %I', current_setting('sanayipro.bootstrap_caller'));
END $$;

DO $$ BEGIN
  GRANT USAGE ON SCHEMA auth TO sanayipro_migrator, sanayipro_runtime, sanayipro_onboarding;
  GRANT REFERENCES (id) ON auth.users TO sanayipro_migrator;
  GRANT EXECUTE ON FUNCTION auth.uid() TO sanayipro_migrator, sanayipro_runtime, sanayipro_onboarding;
EXCEPTION WHEN insufficient_privilege OR undefined_object OR invalid_schema_name THEN
  NULL;
END $$;
COMMIT;
