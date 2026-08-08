
CREATE TYPE public.community_role AS ENUM (
  'nss_leader','digital_head','event_head','volunteer_coordinator',
  'social_media_head','design_head','documentation_head','custom'
);

CREATE TABLE public.community_team (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  role public.community_role NOT NULL,
  custom_role text,
  department text,
  contact text,
  responsibilities text,
  photo_path text,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date,
  is_active boolean NOT NULL DEFAULT true,
  display_order int NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_team TO authenticated;
GRANT ALL ON public.community_team TO service_role;

ALTER TABLE public.community_team ENABLE ROW LEVEL SECURITY;

CREATE POLICY "team readable by authenticated"
  ON public.community_team FOR SELECT TO authenticated USING (true);

CREATE POLICY "team managed by admins"
  ON public.community_team FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

CREATE TRIGGER community_team_updated
  BEFORE UPDATE ON public.community_team
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX community_team_active_idx ON public.community_team(is_active, display_order);
