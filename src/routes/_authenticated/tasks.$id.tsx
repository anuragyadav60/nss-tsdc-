import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Clock3, Link as LinkIcon, Paperclip, PlayCircle, ThumbsDown, ThumbsUp, Trash2, Upload, Users } from "lucide-react";
import { priorityBadge, statusBadge, isOverdue, audienceBadge, type TaskStatus } from "./tasks";

export const Route = createFileRoute("/_authenticated/tasks/$id")({
  head: () => ({
    meta: [
      { title: "Task · NSS Portal" },
      { name: "description", content: "NSS task detail — description, assignment scope, per-volunteer progress, proof of work and approval timeline." },
      { property: "og:title", content: "Task · NSS Portal" },
      { property: "og:description", content: "Task detail with progress, proof of work and approval timeline." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TaskDetail,
});

function TaskDetail() {
  const { id } = Route.useParams();
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data: task, isLoading, error } = useQuery({
    queryKey: ["task", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks")
        .select("*, creator:profiles!tasks_assigned_by_fkey(full_name)")
        .eq("id", id).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  const { data: assignments } = useQuery({
    queryKey: ["task-assignments", id],
    enabled: !!task,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("task_assignments")
        .select("*, volunteer:profiles!task_assignments_user_id_fkey(full_name, email), reviewer:profiles!task_assignments_reviewed_by_fkey(full_name)")
        .eq("task_id", id);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const { data: roleTargets } = useQuery({
    queryKey: ["task-role-targets", id],
    enabled: task?.audience === "roles",
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("task_role_targets")
        .select("role_id, role:community_roles(name)").eq("task_id", id);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const mine = (assignments ?? []).find((a) => a.user_id === me?.id) ?? null;
  const myStatus: TaskStatus = (mine?.status ?? "pending") as TaskStatus;
  const proofPaths: string[] = mine?.completion_proof_paths ?? [];

  const { data: proofUrls } = useQuery({
    queryKey: ["task-proofs", id, proofPaths.join("|")],
    enabled: proofPaths.length > 0,
    queryFn: async () => {
      const map: Record<string, string> = {};
      await Promise.all(proofPaths.map(async (p) => {
        const { data } = await supabase.storage.from("task-attachments").createSignedUrl(p, 3600);
        if (data?.signedUrl) map[p] = data.signedUrl;
      }));
      return map;
    },
  });

  const { data: events } = useQuery({
    queryKey: ["task-events", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("task_events")
        .select("*, actor:profiles(full_name)").eq("task_id", id).order("created_at");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const overdue = task ? isOverdue({ status: myStatus, due_date: task.due_date }) : false;

  const startMut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("start_task", { _task_id: id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Marked in progress"); qc.invalidateQueries(); },
    onError: (e: any) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Task deleted"); qc.invalidateQueries({ queryKey: ["tasks"] }); navigate({ to: "/tasks" }); },
    onError: (e: any) => toast.error(e.message),
  });

  if (isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (error || !task) return (
    <div className="space-y-4">
      <Link to="/tasks" className="text-sm text-primary flex items-center gap-1"><ArrowLeft className="h-4 w-4" />All tasks</Link>
      <p className="text-muted-foreground">Task not found or you don't have access.</p>
    </div>
  );

  const canParticipate = task.audience !== "individual" || !!mine || task.assigned_to === me?.id;
  const submissions = (assignments ?? []).filter((a) => a.completion_requested_at);
  const done = (assignments ?? []).filter((a) => a.status === "completed").length;

  return (
    <div className="space-y-6 max-w-4xl">
      <Link to="/tasks" className="text-sm text-primary flex items-center gap-1"><ArrowLeft className="h-4 w-4" />All tasks</Link>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-xl md:text-2xl">{task.title}</CardTitle>
              {priorityBadge(task.priority)}
              {statusBadge({ status: myStatus, due_date: task.due_date })}
              {audienceBadge(task)}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Created by <b>{task.creator?.full_name ?? "—"}</b> · {new Date(task.created_at).toLocaleString()}
            </p>
          </div>
          {me?.isAdmin && (
            <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="outline" size="sm"><Trash2 className="h-4 w-4" /></Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader><AlertDialogTitle>Delete this task?</AlertDialogTitle>
                  <AlertDialogDescription>This permanently removes the task and its history.</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => delMut.mutate()}>Delete</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {task.description && <p className="whitespace-pre-wrap text-sm">{task.description}</p>}
          <div className="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <span className="text-muted-foreground">Scope:</span>{" "}
              <b>
                {task.audience === "community" ? "Entire community"
                  : task.audience === "roles" ? ((roleTargets ?? []).map((r: any) => r.role?.name).filter(Boolean).join(", ") || "Community roles")
                  : `${(assignments ?? []).length} volunteer${(assignments ?? []).length === 1 ? "" : "s"}`}
              </b>
            </div>
            <div>
              <span className="text-muted-foreground">Due:</span>{" "}
              {task.due_date ? <span className={overdue ? "text-destructive font-medium" : ""}>{new Date(task.due_date).toLocaleString()}</span> : "—"}
            </div>
            {task.reference_link && (
              <div className="sm:col-span-2 flex items-center gap-2">
                <LinkIcon className="h-4 w-4 text-muted-foreground" />
                <a href={task.reference_link} target="_blank" rel="noreferrer" className="text-primary hover:underline break-all">{task.reference_link}</a>
              </div>
            )}
          </div>

          {canParticipate && ["pending", "changes_requested"].includes(myStatus) && (
            <div className="flex flex-wrap gap-2 pt-2">
              <Button onClick={() => startMut.mutate()} variant="outline"><PlayCircle className="h-4 w-4 mr-2" />Start work</Button>
              <RequestCompletionDialog taskId={id} />
            </div>
          )}
          {canParticipate && myStatus === "in_progress" && (
            <div className="pt-2"><RequestCompletionDialog taskId={id} /></div>
          )}
          {myStatus === "completion_requested" && (
            <p className="text-sm text-muted-foreground">Your completion request is awaiting review.</p>
          )}
          {myStatus === "completed" && (
            <p className="text-sm text-muted-foreground">You have completed this task.</p>
          )}

          {mine?.review_note && (
            <div className="border-l-4 border-destructive pl-3 py-1">
              <p className="text-xs text-muted-foreground">Reviewer note {mine.reviewed_at && `· ${new Date(mine.reviewed_at).toLocaleString()}`}</p>
              <p className="text-sm">{mine.review_note}</p>
            </div>
          )}

          {proofPaths.length > 0 && (
            <div className="text-sm">
              <p className="font-medium mb-1">My proof attachments</p>
              <ul className="space-y-1">
                {proofPaths.map((p) => (
                  <li key={p}>
                    <a href={proofUrls?.[p]} target="_blank" rel="noreferrer" className="text-primary hover:underline flex items-center gap-2">
                      <Paperclip className="h-3 w-3" />{p.split("/").pop()}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {me?.isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4" />Progress · {done}/{(assignments ?? []).length} completed
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(assignments ?? []).length === 0 && <p className="text-sm text-muted-foreground">No volunteers have picked this up yet.</p>}
            {(assignments ?? []).map((a) => (
              <div key={a.id} className="rounded border p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{a.volunteer?.full_name ?? "Volunteer"}</p>
                    {a.completion_requested_at && (
                      <p className="text-xs text-muted-foreground">Submitted {new Date(a.completion_requested_at).toLocaleString()}</p>
                    )}
                  </div>
                  {statusBadge({ status: a.status as TaskStatus, due_date: task.due_date })}
                </div>
                {a.completion_note && <p className="text-sm whitespace-pre-wrap">{a.completion_note}</p>}
                {a.completion_reference_link && (
                  <a href={a.completion_reference_link} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline break-all flex items-center gap-2">
                    <LinkIcon className="h-3 w-3" />{a.completion_reference_link}
                  </a>
                )}
                {(a.completion_proof_paths ?? []).length > 0 && (
                  <ProofLinks paths={a.completion_proof_paths} />
                )}
                {a.review_note && <p className="text-xs text-muted-foreground">Review note: {a.review_note}</p>}
                {a.status === "completion_requested" && a.user_id !== me?.id && (
                  <div className="flex flex-wrap gap-2">
                    <ReviewDialog taskId={id} userId={a.user_id} approve />
                    <ReviewDialog taskId={id} userId={a.user_id} approve={false} />
                  </div>
                )}
              </div>
            ))}
            {submissions.length === 0 && (assignments ?? []).length > 0 && (
              <p className="text-xs text-muted-foreground">No completion submissions yet.</p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Clock3 className="h-4 w-4" />Activity timeline</CardTitle></CardHeader>
        <CardContent>
          <ol className="relative border-l border-border ml-2 space-y-4">
            {(events ?? []).map((e) => (
              <li key={e.id} className="ml-4">
                <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full bg-primary" />
                <p className="text-sm font-medium">{EVENT_LABELS[e.event_type] ?? e.event_type}</p>
                <p className="text-xs text-muted-foreground">
                  {e.actor?.full_name ?? "System"} · {new Date(e.created_at).toLocaleString()}
                </p>
                {e.note && <p className="text-sm mt-1 whitespace-pre-wrap">{e.note}</p>}
              </li>
            ))}
            {(events ?? []).length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

function ProofLinks({ paths }: { paths: string[] }) {
  const { data: urls } = useQuery({
    queryKey: ["proof-urls", paths.join("|")],
    queryFn: async () => {
      const map: Record<string, string> = {};
      await Promise.all(paths.map(async (p) => {
        const { data } = await supabase.storage.from("task-attachments").createSignedUrl(p, 3600);
        if (data?.signedUrl) map[p] = data.signedUrl;
      }));
      return map;
    },
  });
  return (
    <ul className="space-y-1">
      {paths.map((p) => (
        <li key={p}>
          <a href={urls?.[p]} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline flex items-center gap-2">
            <Paperclip className="h-3 w-3" />{p.split("/").pop()}
          </a>
        </li>
      ))}
    </ul>
  );
}

const EVENT_LABELS: Record<string, string> = {
  created: "Task created",
  assigned: "Task assigned",
  started: "Work started",
  completion_requested: "Completion requested",
  resubmitted: "Resubmitted for review",
  approved: "Completion approved",
  changes_requested: "Changes requested",
  updated: "Task updated",
};

function RequestCompletionDialog({ taskId }: { taskId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function submit() {
    setSubmitting(true);
    try {
      const paths: string[] = [];
      for (const f of files) {
        if (f.size > 10 * 1024 * 1024) throw new Error(`${f.name}: max 10 MB`);
        const ext = (f.name.split(".").pop() || "bin").toLowerCase();
        const path = `${taskId}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("task-attachments").upload(path, f, { contentType: f.type, upsert: false });
        if (up.error) throw up.error;
        paths.push(path);
      }
      const { error } = await supabase.rpc("request_task_completion", {
        _task_id: taskId, _note: note || undefined, _proof_paths: paths, _link: link || undefined,
      });
      if (error) throw error;
      toast.success("Completion request submitted");
      qc.invalidateQueries();
      setOpen(false);
      setNote(""); setLink(""); setFiles([]);
    } catch (e: any) { toast.error(e.message); }
    finally { setSubmitting(false); }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><CheckCircle2 className="h-4 w-4 mr-2" />Request completion</Button></DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Request completion</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Completion note</Label><Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Describe what you did…" /></div>
          <div><Label>Reference link (optional)</Label><Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" /></div>
          <div>
            <Label>Proof attachments (optional)</Label>
            <Input ref={fileRef} type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
            {files.length > 0 && <p className="text-xs text-muted-foreground mt-1">{files.length} file(s) selected</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}><Upload className="h-4 w-4 mr-2" />{submitting ? "Submitting…" : "Submit"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReviewDialog({ taskId, userId, approve }: { taskId: string; userId: string; approve: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit() {
    setSaving(true);
    try {
      const { error } = await (supabase as any).rpc("review_task_completion", {
        _task_id: taskId, _approve: approve, _note: note || undefined, _user_id: userId,
      });
      if (error) throw error;
      toast.success(approve ? "Task approved" : "Changes requested");
      qc.invalidateQueries();
      setOpen(false); setNote("");
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={approve ? "default" : "outline"}>
          {approve ? <><ThumbsUp className="h-4 w-4 mr-2" />Approve</> : <><ThumbsDown className="h-4 w-4 mr-2" />Request changes</>}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{approve ? "Approve completion" : "Request changes"}</DialogTitle></DialogHeader>
        <div><Label>Note {approve ? "(optional)" : "(required)"}</Label>
          <Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving || (!approve && !note.trim())}>{saving ? "Saving…" : approve ? "Approve" : "Send"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
