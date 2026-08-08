
-- 1. Add updated_by to notices
ALTER TABLE public.notices ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- 2. Trigger to update updated_at and updated_by on notice edits + snapshot history
CREATE TABLE IF NOT EXISTS public.notice_edit_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notice_id uuid NOT NULL REFERENCES public.notices(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  priority public.notice_priority NOT NULL,
  audience public.notice_audience NOT NULL,
  is_pinned boolean NOT NULL,
  edited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  edited_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.notice_edit_history TO authenticated;
GRANT ALL ON public.notice_edit_history TO service_role;

ALTER TABLE public.notice_edit_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admins view notice history" ON public.notice_edit_history
  FOR SELECT USING (public.is_admin(auth.uid()));

CREATE POLICY "admins insert notice history" ON public.notice_edit_history
  FOR INSERT WITH CHECK (public.is_admin(auth.uid()));

-- 3. Trigger: on UPDATE of notices, snapshot OLD into history and stamp updated_by
CREATE OR REPLACE FUNCTION public.notices_track_edits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only log if content-relevant fields changed
  IF (NEW.title IS DISTINCT FROM OLD.title
      OR NEW.body IS DISTINCT FROM OLD.body
      OR NEW.priority IS DISTINCT FROM OLD.priority
      OR NEW.audience IS DISTINCT FROM OLD.audience
      OR NEW.is_pinned IS DISTINCT FROM OLD.is_pinned) THEN
    INSERT INTO public.notice_edit_history (notice_id, title, body, priority, audience, is_pinned, edited_by)
    VALUES (OLD.id, OLD.title, OLD.body, OLD.priority, OLD.audience, OLD.is_pinned, auth.uid());
    NEW.updated_at := now();
    NEW.updated_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notices_track_edits ON public.notices;
CREATE TRIGGER trg_notices_track_edits
  BEFORE UPDATE ON public.notices
  FOR EACH ROW EXECUTE FUNCTION public.notices_track_edits();
