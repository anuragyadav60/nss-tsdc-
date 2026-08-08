
-- Enums
DO $$ BEGIN
  CREATE TYPE public.task_priority AS ENUM ('low','normal','high','urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_status AS ENUM ('pending','in_progress','completion_requested','completed','changes_requested');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Tasks table
CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0 AND length(title) <= 200),
  description TEXT,
  assigned_to UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date TIMESTAMPTZ,
  priority public.task_priority NOT NULL DEFAULT 'normal',
  status public.task_status NOT NULL DEFAULT 'pending',
  reference_link TEXT,
  attachments TEXT[] NOT NULL DEFAULT '{}'::text[],
  completion_note TEXT,
  completion_proof_paths TEXT[] NOT NULL DEFAULT '{}'::text[],
  completion_reference_link TEXT,
  completion_requested_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO authenticated;
GRANT ALL ON public.tasks TO service_role;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_tasks_assigned_to ON public.tasks(assigned_to);
CREATE INDEX idx_tasks_status ON public.tasks(status);
CREATE INDEX idx_tasks_due_date ON public.tasks(due_date);

-- SELECT: assignee, creator, admins
CREATE POLICY "tasks_select" ON public.tasks FOR SELECT TO authenticated
USING (assigned_to = auth.uid() OR assigned_by = auth.uid() OR public.is_admin(auth.uid()));

-- INSERT: admins only, and must set assigned_by = self
CREATE POLICY "tasks_insert_admin" ON public.tasks FOR INSERT TO authenticated
WITH CHECK (public.is_admin(auth.uid()) AND assigned_by = auth.uid());

-- UPDATE: only admins can update directly (volunteers use RPCs)
CREATE POLICY "tasks_update_admin" ON public.tasks FOR UPDATE TO authenticated
USING (public.is_admin(auth.uid()))
WITH CHECK (public.is_admin(auth.uid()));

-- DELETE: admins only
CREATE POLICY "tasks_delete_admin" ON public.tasks FOR DELETE TO authenticated
USING (public.is_admin(auth.uid()));

-- Prevent admin from putting the task directly into 'completed' via generic UPDATE
-- (approval must go through review_task_completion). Also prevent tampering with immutable fields.
CREATE OR REPLACE FUNCTION public.tasks_guard_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Immutable fields
  IF NEW.created_at <> OLD.created_at THEN NEW.created_at := OLD.created_at; END IF;
  IF NEW.assigned_by <> OLD.assigned_by THEN
    RAISE EXCEPTION 'assigned_by is immutable';
  END IF;
  -- Block admin from directly flipping to completed without going through approval RPC
  IF NEW.status = 'completed' AND OLD.status <> 'completed' AND
     current_setting('app.allow_status_transition', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Use review_task_completion() to approve completion';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER trg_tasks_guard_update
BEFORE UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.tasks_guard_update();

-- =========================================================
-- Audit table
-- =========================================================
CREATE TABLE public.task_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL, -- created|assigned|started|completion_requested|approved|changes_requested|updated|resubmitted
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  from_status public.task_status,
  to_status public.task_status,
  note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.task_events TO authenticated;
GRANT ALL ON public.task_events TO service_role;
ALTER TABLE public.task_events ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_task_events_task_id ON public.task_events(task_id, created_at);

-- SELECT: anyone who can see the task
CREATE POLICY "task_events_select" ON public.task_events FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_events.task_id
  AND (t.assigned_to = auth.uid() OR t.assigned_by = auth.uid() OR public.is_admin(auth.uid()))));

-- INSERT: only from SECURITY DEFINER RPCs (block direct inserts)
CREATE POLICY "task_events_no_direct_insert" ON public.task_events FOR INSERT TO authenticated
WITH CHECK (false);

-- =========================================================
-- Log-on-create + notification triggers
-- =========================================================
CREATE OR REPLACE FUNCTION public.tasks_on_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.task_events(task_id, event_type, actor_id, to_status, note, metadata)
  VALUES (NEW.id, 'created', NEW.assigned_by, NEW.status, NULL,
    jsonb_build_object('title', NEW.title, 'assigned_to', NEW.assigned_to, 'priority', NEW.priority, 'due_date', NEW.due_date));
  INSERT INTO public.task_events(task_id, event_type, actor_id, to_status, note)
  VALUES (NEW.id, 'assigned', NEW.assigned_by, NEW.status, NULL);
  INSERT INTO public.notifications(user_id, title, body, link, kind)
  VALUES (NEW.assigned_to, 'New task assigned: ' || NEW.title,
    COALESCE(LEFT(NEW.description, 200), ''), '/tasks/' || NEW.id::text, 'task');
  RETURN NEW;
END $$;

CREATE TRIGGER trg_tasks_on_insert
AFTER INSERT ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.tasks_on_insert();

-- Log admin direct updates (title/description/due/priority/reassign)
CREATE OR REPLACE FUNCTION public.tasks_on_admin_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE changed jsonb := '{}'::jsonb;
BEGIN
  IF NEW.title <> OLD.title THEN changed := changed || jsonb_build_object('title', jsonb_build_array(OLD.title, NEW.title)); END IF;
  IF NEW.description IS DISTINCT FROM OLD.description THEN changed := changed || jsonb_build_object('description', true); END IF;
  IF NEW.due_date IS DISTINCT FROM OLD.due_date THEN changed := changed || jsonb_build_object('due_date', jsonb_build_array(OLD.due_date, NEW.due_date)); END IF;
  IF NEW.priority <> OLD.priority THEN changed := changed || jsonb_build_object('priority', jsonb_build_array(OLD.priority, NEW.priority)); END IF;
  IF NEW.assigned_to <> OLD.assigned_to THEN
    changed := changed || jsonb_build_object('assigned_to', jsonb_build_array(OLD.assigned_to, NEW.assigned_to));
    INSERT INTO public.notifications(user_id, title, body, link, kind)
    VALUES (NEW.assigned_to, 'Task assigned to you: ' || NEW.title, NULL, '/tasks/' || NEW.id::text, 'task');
  END IF;
  IF changed <> '{}'::jsonb THEN
    INSERT INTO public.task_events(task_id, event_type, actor_id, from_status, to_status, metadata)
    VALUES (NEW.id, 'updated', auth.uid(), OLD.status, NEW.status, changed);
    -- Notify assignee that task was updated (skip if they made the change; admin != assignee generally)
    IF auth.uid() IS DISTINCT FROM NEW.assigned_to THEN
      INSERT INTO public.notifications(user_id, title, body, link, kind)
      VALUES (NEW.assigned_to, 'Task updated: ' || NEW.title, NULL, '/tasks/' || NEW.id::text, 'task');
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_tasks_on_admin_update
AFTER UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.tasks_on_admin_update();

-- =========================================================
-- RPCs (state transitions)
-- =========================================================
CREATE OR REPLACE FUNCTION public.start_task(_task_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t RECORD; uid UUID := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO t FROM public.tasks WHERE id = _task_id;
  IF t IS NULL THEN RAISE EXCEPTION 'Task not found'; END IF;
  IF t.assigned_to <> uid THEN RAISE EXCEPTION 'Only the assignee can start this task'; END IF;
  IF t.status NOT IN ('pending','changes_requested') THEN
    RAISE EXCEPTION 'Task cannot be started in status %', t.status;
  END IF;
  UPDATE public.tasks SET status='in_progress', started_at=COALESCE(started_at, now()) WHERE id=_task_id;
  INSERT INTO public.task_events(task_id, event_type, actor_id, from_status, to_status)
  VALUES (_task_id, 'started', uid, t.status, 'in_progress');
END $$;

CREATE OR REPLACE FUNCTION public.request_task_completion(
  _task_id UUID, _note TEXT DEFAULT NULL,
  _proof_paths TEXT[] DEFAULT '{}'::text[], _link TEXT DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t RECORD; uid UUID := auth.uid(); is_resubmit BOOLEAN := false;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO t FROM public.tasks WHERE id = _task_id;
  IF t IS NULL THEN RAISE EXCEPTION 'Task not found'; END IF;
  IF t.assigned_to <> uid THEN RAISE EXCEPTION 'Only the assignee can request completion'; END IF;
  IF t.status NOT IN ('pending','in_progress','changes_requested') THEN
    RAISE EXCEPTION 'Cannot request completion in status %', t.status;
  END IF;
  is_resubmit := (t.status = 'changes_requested');
  UPDATE public.tasks
     SET status='completion_requested',
         completion_note=_note,
         completion_proof_paths=COALESCE(_proof_paths, '{}'::text[]),
         completion_reference_link=_link,
         completion_requested_at=now(),
         started_at=COALESCE(started_at, now())
   WHERE id=_task_id;
  INSERT INTO public.task_events(task_id, event_type, actor_id, from_status, to_status, note, metadata)
  VALUES (_task_id,
    CASE WHEN is_resubmit THEN 'resubmitted' ELSE 'completion_requested' END,
    uid, t.status, 'completion_requested', _note,
    jsonb_build_object('proof_count', COALESCE(array_length(_proof_paths,1),0), 'link', _link));
  -- Notify all admins/super_admins
  INSERT INTO public.notifications(user_id, title, body, link, kind)
  SELECT ur.user_id,
         'Completion request: ' || t.title,
         'Requested by ' || COALESCE((SELECT full_name FROM public.profiles WHERE id=uid), 'a volunteer'),
         '/tasks/' || _task_id::text, 'task'
    FROM public.user_roles ur
   WHERE ur.role IN ('admin','super_admin')
     AND ur.user_id <> uid;
END $$;

CREATE OR REPLACE FUNCTION public.review_task_completion(
  _task_id UUID, _approve BOOLEAN, _note TEXT DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t RECORD; uid UUID := auth.uid(); new_status public.task_status;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(uid) THEN RAISE EXCEPTION 'Only admins can review tasks'; END IF;
  SELECT * INTO t FROM public.tasks WHERE id = _task_id;
  IF t IS NULL THEN RAISE EXCEPTION 'Task not found'; END IF;
  IF t.assigned_to = uid THEN RAISE EXCEPTION 'You cannot approve your own task'; END IF;
  IF t.status <> 'completion_requested' THEN
    RAISE EXCEPTION 'Task is not awaiting review';
  END IF;
  new_status := CASE WHEN _approve THEN 'completed'::public.task_status ELSE 'changes_requested'::public.task_status END;

  IF _approve THEN
    PERFORM set_config('app.allow_status_transition', 'true', true);
  END IF;
  UPDATE public.tasks
     SET status = new_status,
         reviewed_by = uid,
         reviewed_at = now(),
         review_note = _note,
         completed_at = CASE WHEN _approve THEN now() ELSE completed_at END
   WHERE id = _task_id;
  IF _approve THEN
    PERFORM set_config('app.allow_status_transition', 'false', true);
  END IF;

  INSERT INTO public.task_events(task_id, event_type, actor_id, from_status, to_status, note)
  VALUES (_task_id, CASE WHEN _approve THEN 'approved' ELSE 'changes_requested' END,
          uid, t.status, new_status, _note);

  INSERT INTO public.notifications(user_id, title, body, link, kind)
  VALUES (t.assigned_to,
    CASE WHEN _approve THEN 'Task approved: ' || t.title ELSE 'Changes requested: ' || t.title END,
    _note, '/tasks/' || _task_id::text, 'task');
END $$;

REVOKE ALL ON FUNCTION public.start_task(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_task_completion(UUID,TEXT,TEXT[],TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.review_task_completion(UUID,BOOLEAN,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_task(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_task_completion(UUID,TEXT,TEXT[],TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_task_completion(UUID,BOOLEAN,TEXT) TO authenticated;

-- =========================================================
-- Storage policies for task-attachments bucket
-- =========================================================
-- Path convention: {task_id}/{filename}
CREATE POLICY "task_attach_select" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'task-attachments' AND (
  public.is_admin(auth.uid())
  OR EXISTS (SELECT 1 FROM public.tasks t
    WHERE t.id::text = split_part(name, '/', 1)
      AND (t.assigned_to = auth.uid() OR t.assigned_by = auth.uid()))
));

CREATE POLICY "task_attach_insert" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'task-attachments' AND (
  public.is_admin(auth.uid())
  OR EXISTS (SELECT 1 FROM public.tasks t
    WHERE t.id::text = split_part(name, '/', 1)
      AND t.assigned_to = auth.uid())
));

CREATE POLICY "task_attach_delete" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'task-attachments' AND (
  public.is_admin(auth.uid())
  OR EXISTS (SELECT 1 FROM public.tasks t
    WHERE t.id::text = split_part(name, '/', 1)
      AND t.assigned_to = auth.uid())
));
