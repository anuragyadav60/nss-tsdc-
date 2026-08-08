import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useDesignations } from "@/hooks/use-designations";
import { useCommunityRoleOptions } from "@/hooks/use-community-roles";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { CheckSquare, Plus, Clock3, AlertTriangle, Users, UsersRound, UserRound } from "lucide-react";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({
    meta: [
      { title: "Tasks · NSS Portal" },
      { name: "description", content: "NSS tasks assigned to the whole community, to community roles or to selected volunteers, with completion approvals." },
      { property: "og:title", content: "Tasks · NSS Portal" },
      { property: "og:description", content: "Assignments, progress and completion approvals for NSS volunteers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TasksLayout,
});

function TasksLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (path !== "/tasks") return <Outlet />;
  return <TasksIndex />;
}

export type TaskStatus = "pending" | "in_progress" | "completion_requested" | "completed" | "changes_requested";

export type Task = {
  id: string;
  title: string;
  description: string | null;
  assigned_to: string | null;
  assigned_by: string;
  due_date: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  status: TaskStatus;
  audience: "individual" | "community" | "roles";
  created_at: string;
  creator?: { full_name: string } | null;
  /** viewer-specific status (from task_assignments) */
  myStatus?: TaskStatus;
};

export function isOverdue(t: { status: TaskStatus; due_date: string | null }) {
  return t.status !== "completed" && t.status !== "completion_requested" && !!t.due_date && new Date(t.due_date) < new Date();
}

export const AUDIENCE_LABEL: Record<string, string> = {
  individual: "Selected volunteers",
  community: "Entire community",
  roles: "Community roles",
};

/** Tasks visible to the signed-in user, each carrying that user's own progress. */
export function useVisibleTasks() {
  const { data: me } = useCurrentUser();
  return useQuery({
    queryKey: ["tasks", me?.id],
    enabled: !!me?.id,
    staleTime: 15_000,
    queryFn: async () => {
      const [tasksRes, mineRes, roleTargetsRes, myRolesRes] = await Promise.all([
        supabase.from("tasks")
          .select("*, creator:profiles!tasks_assigned_by_fkey(full_name)")
          .order("created_at", { ascending: false }),
        (supabase as any).from("task_assignments").select("*").eq("user_id", me!.id),
        (supabase as any).from("task_role_targets").select("task_id, role_id"),
        (supabase as any).from("community_team").select("role_id").eq("user_id", me!.id).eq("is_active", true),
      ]);
      if (tasksRes.error) throw tasksRes.error;
      if (mineRes.error) throw mineRes.error;

      const myAssignments = new Map<string, any>();
      for (const a of (mineRes.data ?? []) as any[]) myAssignments.set(a.task_id, a);
      const myRoleIds = new Set(((myRolesRes.data ?? []) as any[]).map((r) => r.role_id));
      const roleTargets = new Map<string, string[]>();
      for (const rt of (roleTargetsRes.data ?? []) as any[]) {
        roleTargets.set(rt.task_id, [...(roleTargets.get(rt.task_id) ?? []), rt.role_id]);
      }

      const all = ((tasksRes.data ?? []) as any[]).map((t) => ({
        ...t,
        myStatus: (myAssignments.get(t.id)?.status ?? "pending") as TaskStatus,
      })) as Task[];

      const mine = all.filter((t) =>
        myAssignments.has(t.id) ||
        t.audience === "community" ||
        (t.audience === "roles" && (roleTargets.get(t.id) ?? []).some((r) => myRoleIds.has(r))),
      );

      return { all, mine, assignments: myAssignments };
    },
  });
}

function TasksIndex() {
  const { data: me } = useCurrentUser();
  const canManage = !!me?.isAdmin;
  const { data, isLoading } = useVisibleTasks();
  const all = data?.all ?? [];
  const mine = data?.mine ?? [];

  const { data: reviewQueue } = useQuery({
    queryKey: ["task-review-queue", me?.id],
    enabled: canManage,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("task_assignments")
        .select("id, status, completion_requested_at, user_id, task:tasks(id, title, priority, due_date, audience), volunteer:profiles!task_assignments_user_id_fkey(full_name)")
        .eq("status", "completion_requested")
        .order("completion_requested_at", { ascending: true });
      if (error) throw error;
      return ((data ?? []) as any[]).filter((r) => r.user_id !== me?.id);
    },
  });

  const myBuckets = useMemo(() => {
    const withMy = mine.map((t) => ({ ...t, status: t.myStatus ?? t.status }));
    return {
      active: withMy.filter((t) => ["pending", "in_progress", "changes_requested"].includes(t.status) && !isOverdue(t)),
      overdue: withMy.filter(isOverdue),
      awaiting: withMy.filter((t) => t.status === "completion_requested"),
      completed: withMy.filter((t) => t.status === "completed"),
    };
  }, [mine]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
            <CheckSquare className="h-7 w-7 text-primary" /> Tasks
          </h1>
          <p className="text-muted-foreground">Assignments, progress, and approvals.</p>
        </div>
        {canManage && <NewTaskDialog />}
      </div>

      {isLoading && <p className="text-muted-foreground">Loading tasks…</p>}

      {canManage && (
        <Card className={(reviewQueue ?? []).length > 0 ? "border-primary/60 border-2" : ""}>
          <CardContent className="p-4">
            <h2 className="font-semibold flex items-center gap-2 mb-3">
              <AlertTriangle className="h-5 w-5 text-primary" /> Pending completion requests
              {(reviewQueue ?? []).length > 0 && <Badge>{(reviewQueue ?? []).length}</Badge>}
            </h2>
            {(reviewQueue ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing awaiting review.</p>
            ) : (
              <div className="grid gap-2">
                {(reviewQueue ?? []).map((r: any) => (
                  <Link key={r.id} to="/tasks/$id" params={{ id: r.task?.id }}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 hover:bg-muted/40 transition">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{r.task?.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.volunteer?.full_name ?? "Volunteer"} · submitted{" "}
                        {r.completion_requested_at ? new Date(r.completion_requested_at).toLocaleString() : "—"}
                      </p>
                    </div>
                    <Badge>Awaiting review</Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="active">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="active">Active ({myBuckets.active.length})</TabsTrigger>
          <TabsTrigger value="awaiting">Awaiting review ({myBuckets.awaiting.length})</TabsTrigger>
          <TabsTrigger value="overdue">Overdue ({myBuckets.overdue.length})</TabsTrigger>
          <TabsTrigger value="completed">Completed ({myBuckets.completed.length})</TabsTrigger>
          {canManage && <TabsTrigger value="all">All tasks ({all.length})</TabsTrigger>}
        </TabsList>
        <TabsContent value="active"><TaskList tasks={myBuckets.active} empty="No active tasks." /></TabsContent>
        <TabsContent value="awaiting"><TaskList tasks={myBuckets.awaiting} empty="Nothing awaiting review." /></TabsContent>
        <TabsContent value="overdue"><TaskList tasks={myBuckets.overdue} empty="Nothing overdue." /></TabsContent>
        <TabsContent value="completed"><TaskList tasks={myBuckets.completed} empty="No completed tasks yet." /></TabsContent>
        {canManage && <TabsContent value="all"><TaskList tasks={all} empty="No tasks." /></TabsContent>}
      </Tabs>
    </div>
  );
}

export function priorityBadge(p: Task["priority"]) {
  const map: Record<string, string> = {
    urgent: "bg-destructive text-destructive-foreground",
    high: "bg-orange-500 text-white",
    normal: "bg-secondary text-secondary-foreground",
    low: "bg-muted text-muted-foreground",
  };
  return <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${map[p]}`}>{p.toUpperCase()}</span>;
}

export function statusBadge(t: { status: TaskStatus; due_date: string | null }) {
  if (isOverdue(t)) return <Badge variant="destructive">Overdue</Badge>;
  const map: Record<TaskStatus, { label: string; variant?: any }> = {
    pending: { label: "Pending", variant: "secondary" },
    in_progress: { label: "In Progress", variant: "default" },
    completion_requested: { label: "Awaiting Review", variant: "default" },
    completed: { label: "Completed", variant: "outline" },
    changes_requested: { label: "Changes Requested", variant: "destructive" },
  };
  const s = map[t.status];
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export function audienceBadge(t: Pick<Task, "audience">) {
  const Icon = t.audience === "community" ? Users : t.audience === "roles" ? UsersRound : UserRound;
  return (
    <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      <Icon className="h-3 w-3" />{AUDIENCE_LABEL[t.audience]}
    </span>
  );
}

function TaskList({ tasks, empty }: { tasks: Task[]; empty?: string }) {
  const { data: designations } = useDesignations();
  if (tasks.length === 0) return <p className="text-sm text-muted-foreground p-4">{empty ?? "Nothing here."}</p>;
  return (
    <div className="grid gap-3 mt-3">
      {tasks.map((t) => (
        <Link key={t.id} to="/tasks/$id" params={{ id: t.id }}
          className="block rounded-lg border p-4 hover:bg-muted/40 transition">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold truncate">{t.title}</p>
              {priorityBadge(t.priority)}
              {statusBadge({ status: (t.myStatus ?? t.status) as TaskStatus, due_date: t.due_date })}
              {audienceBadge(t)}
            </div>
            {t.description && <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{t.description}</p>}
            <div className="text-xs text-muted-foreground mt-2 flex flex-wrap gap-x-3 gap-y-1">
              {t.audience === "individual" && t.assigned_to && designations?.[t.assigned_to]?.length ? (
                <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
                  {designations[t.assigned_to].join(", ")}
                </span>
              ) : null}
              <span>By: {t.creator?.full_name ?? "—"}</span>
              {t.due_date && <span className="flex items-center gap-1"><Clock3 className="h-3 w-3" />Due {new Date(t.due_date).toLocaleString()}</span>}
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

function NewTaskDialog() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [audience, setAudience] = useState<Task["audience"]>("individual");
  const [userIds, setUserIds] = useState<string[]>([]);
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    title: "", description: "", due_date: "",
    priority: "normal" as Task["priority"], reference_link: "",
  });
  const [saving, setSaving] = useState(false);

  const { data: volunteers } = useQuery({
    queryKey: ["all-profiles-min"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email, department").order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: roles } = useCommunityRoleOptions(open);

  const filteredVolunteers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = volunteers ?? [];
    if (!q) return list;
    return list.filter((v: any) => [v.full_name, v.email, v.department].some((x: string | null) => (x ?? "").toLowerCase().includes(q)));
  }, [volunteers, search]);

  function reset() {
    setForm({ title: "", description: "", due_date: "", priority: "normal", reference_link: "" });
    setAudience("individual"); setUserIds([]); setRoleIds([]); setSearch("");
  }

  async function submit() {
    if (!form.title.trim()) return toast.error("Title required");
    if (audience === "individual" && userIds.length === 0) return toast.error("Select at least one volunteer");
    if (audience === "roles" && roleIds.length === 0) return toast.error("Select at least one community role");
    setSaving(true);
    try {
      const { error } = await (supabase as any).rpc("create_task", {
        _title: form.title.trim(),
        _description: form.description.trim() || null,
        _priority: form.priority,
        _due_date: form.due_date ? new Date(form.due_date).toISOString() : null,
        _reference_link: form.reference_link.trim() || null,
        _audience: audience,
        _user_ids: audience === "individual" ? userIds : [],
        _role_ids: audience === "roles" ? roleIds : [],
      });
      if (error) throw error;
      toast.success("Task assigned");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-review-queue"] });
      setOpen(false);
      reset();
    } catch (e: any) {
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" />New task</Button></DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Assign a task</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Title</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><Label>Description</Label><Textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>

          <div>
            <Label>Assign to</Label>
            <Select value={audience} onValueChange={(v) => setAudience(v as Task["audience"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="community">Entire community</SelectItem>
                <SelectItem value="roles">Community role(s)</SelectItem>
                <SelectItem value="individual">Selected volunteers</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {audience === "community" && (
            <p className="text-xs text-muted-foreground rounded border p-2">
              Every registered volunteer will see this task and can complete it.
            </p>
          )}

          {audience === "roles" && (
            <div className="rounded border p-2 max-h-56 overflow-y-auto space-y-2">
              {(roles ?? []).length === 0 && <p className="text-xs text-muted-foreground">No community roles yet.</p>}
              {(roles ?? []).map((r) => (
                <label key={r.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={roleIds.includes(r.id)}
                    onCheckedChange={(c) => setRoleIds((prev) => (c ? [...prev, r.id] : prev.filter((x) => x !== r.id)))} />
                  <span className="flex-1">{r.name}</span>
                  <span className="text-xs text-muted-foreground">{r.members} member{r.members === 1 ? "" : "s"}</span>
                </label>
              ))}
              <p className="text-[11px] text-muted-foreground pt-1">
                Volunteers added to these roles later automatically receive this task.
              </p>
            </div>
          )}

          {audience === "individual" && (
            <div className="space-y-2">
              <Input placeholder="Search volunteers…" value={search} onChange={(e) => setSearch(e.target.value)} />
              <div className="rounded border p-2 max-h-56 overflow-y-auto space-y-2">
                {filteredVolunteers.length === 0 && <p className="text-xs text-muted-foreground">No volunteers found.</p>}
                {filteredVolunteers.map((v: any) => (
                  <label key={v.id} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={userIds.includes(v.id)}
                      onCheckedChange={(c) => setUserIds((prev) => (c ? [...prev, v.id] : prev.filter((x) => x !== v.id)))} />
                    <span className="flex-1 truncate">{v.full_name}</span>
                    <span className="text-xs text-muted-foreground truncate">{v.department ?? ""}</span>
                  </label>
                ))}
              </div>
              {userIds.length > 0 && <p className="text-xs text-muted-foreground">{userIds.length} selected</p>}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Priority</Label>
              <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v as Task["priority"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>Due date</Label><Input type="datetime-local" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></div>
          </div>
          <div><Label>Reference link (optional)</Label><Input value={form.reference_link} onChange={(e) => setForm({ ...form, reference_link: e.target.value })} placeholder="https://…" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Assign"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
