import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { MessageSquareWarning, Plus, ShieldAlert, Clock3, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/complaints")({
  head: () => ({
    meta: [
      { title: "Complaints · NSS Portal" },
      { name: "description", content: "Raise and track NSS grievances — categories, priority, attachments, anonymous reporting and resolution status." },
      { property: "og:title", content: "Complaints · NSS Portal" },
      { property: "og:description", content: "Raise and track NSS grievances with full status history and resolutions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ComplaintsLayout,
});

function ComplaintsLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (path !== "/complaints") return <Outlet />;
  return <ComplaintsIndex />;
}

export const COMPLAINT_STATUSES = ["open", "under_review", "in_progress", "resolved", "rejected", "closed"] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];
export const COMPLAINT_CATEGORIES = ["general", "event", "attendance", "hours", "certificate", "behaviour", "safety", "other"];
export const OPEN_STATUSES: ComplaintStatus[] = ["open", "under_review", "in_progress"];

export function statusLabel(s: string) {
  return s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function complaintStatusBadge(s: string) {
  const map: Record<string, string> = {
    open: "bg-secondary text-secondary-foreground",
    under_review: "bg-amber-500 text-white",
    in_progress: "bg-primary text-primary-foreground",
    resolved: "bg-emerald-600 text-white",
    rejected: "bg-destructive text-destructive-foreground",
    closed: "bg-muted text-muted-foreground",
  };
  return <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${map[s] ?? map.open}`}>{statusLabel(s).toUpperCase()}</span>;
}

export function priorityChip(p: string) {
  const map: Record<string, string> = {
    urgent: "bg-destructive text-destructive-foreground",
    high: "bg-orange-500 text-white",
    normal: "bg-secondary text-secondary-foreground",
    low: "bg-muted text-muted-foreground",
  };
  return <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${map[p] ?? map.normal}`}>{p.toUpperCase()}</span>;
}

export function isComplaintOverdue(c: { status: string; sla_due_at: string }) {
  return OPEN_STATUSES.includes(c.status as ComplaintStatus) && new Date(c.sla_due_at) < new Date();
}

export function useComplaints() {
  const { data: me } = useCurrentUser();
  return useQuery({
    queryKey: ["complaints", me?.id],
    enabled: !!me?.id,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("complaints")
        .select("*, reporter:profiles!complaints_user_id_fkey(full_name), event:events(id, title)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
}

function ComplaintsIndex() {
  const { data: me } = useCurrentUser();
  const isAdmin = !!me?.isAdmin;
  const { data: complaints, isLoading } = useComplaints();
  const [status, setStatus] = useState<string>("all");
  const [priority, setPriority] = useState<string>("all");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const list = complaints ?? [];
    const needle = q.trim().toLowerCase();
    return list.filter((c) =>
      (status === "all" || c.status === status) &&
      (priority === "all" || c.priority === priority) &&
      (!needle || [c.subject, c.description, c.category].some((v: string) => (v ?? "").toLowerCase().includes(needle))),
    );
  }, [complaints, status, priority, q]);

  const all = complaints ?? [];
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const summary = {
    pending: all.filter((c) => OPEN_STATUSES.includes(c.status)).length,
    high: all.filter((c) => ["high", "urgent"].includes(c.priority) && OPEN_STATUSES.includes(c.status)).length,
    overdue: all.filter(isComplaintOverdue).length,
    resolvedToday: all.filter((c) => c.resolved_at && new Date(c.resolved_at) >= todayStart).length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
            <MessageSquareWarning className="h-7 w-7 text-primary" />Complaints
          </h1>
          <p className="text-muted-foreground">
            {isAdmin ? "All volunteer grievances with status tracking." : "Raise a grievance and follow its progress."}
          </p>
        </div>
        <NewComplaintDialog />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Mini icon={Clock3} label="Pending" value={summary.pending} />
        <Mini icon={ShieldAlert} label="High priority" value={summary.high} accent={summary.high > 0} />
        <Mini icon={ShieldAlert} label="Overdue" value={summary.overdue} accent={summary.overdue > 0} />
        <Mini icon={CheckCircle2} label="Resolved today" value={summary.resolvedToday} />
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Filters</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <Input placeholder="Search subject or description…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {COMPLAINT_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={priority} onValueChange={setPriority}>
            <SelectTrigger><SelectValue placeholder="Priority" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priorities</SelectItem>
              {["low", "normal", "high", "urgent"].map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {isLoading && <p className="text-muted-foreground">Loading complaints…</p>}

      <div className="grid gap-3">
        {!isLoading && rows.length === 0 && <p className="text-sm text-muted-foreground">No complaints found.</p>}
        {rows.map((c) => (
          <Link key={c.id} to="/complaints/$id" params={{ id: c.id }}
            className="block rounded-lg border p-4 hover:bg-muted/40 transition">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold truncate">{c.subject}</p>
              {priorityChip(c.priority)}
              {complaintStatusBadge(c.status)}
              {isComplaintOverdue(c) && <Badge variant="destructive">Overdue</Badge>}
            </div>
            <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{c.description}</p>
            <div className="text-xs text-muted-foreground mt-2 flex flex-wrap gap-x-3 gap-y-1">
              <span className="capitalize">Category: {c.category}</span>
              {isAdmin && <span>By: {c.is_anonymous ? "Anonymous" : c.reporter?.full_name ?? "—"}</span>}
              {c.event?.title && <span>Event: {c.event.title}</span>}
              <span>{new Date(c.created_at).toLocaleString()}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Mini({ icon: Icon, label, value, accent }: any) {
  return (
    <Card className={accent ? "border-destructive/60 border-l-4" : ""}>
      <CardContent className="p-4 flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-primary/10 text-primary grid place-items-center"><Icon className="h-5 w-5" /></div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-xl font-bold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function NewComplaintDialog() {
  const qc = useQueryClient();
  const { data: me } = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    category: "general", priority: "normal", subject: "", description: "",
    event_id: "none", is_anonymous: false,
  });
  const [files, setFiles] = useState<File[]>([]);

  const { data: events } = useQuery({
    queryKey: ["complaint-events-list"],
    enabled: open,
    queryFn: async () => (await supabase.from("events").select("id, title, start_at").order("start_at", { ascending: false }).limit(50)).data ?? [],
  });

  async function submit() {
    if (!form.subject.trim()) return toast.error("Subject is required");
    if (!form.description.trim()) return toast.error("Description is required");
    setSaving(true);
    try {
      const paths: string[] = [];
      for (const f of files) {
        if (f.size > 10 * 1024 * 1024) throw new Error(`${f.name}: max 10 MB`);
        const ext = (f.name.split(".").pop() || "bin").toLowerCase();
        const path = `${me!.id}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("complaint-attachments").upload(path, f, { contentType: f.type, upsert: false });
        if (up.error) throw up.error;
        paths.push(path);
      }
      const { error } = await (supabase as any).from("complaints").insert({
        user_id: me!.id,
        category: form.category,
        priority: form.priority,
        subject: form.subject.trim(),
        description: form.description.trim(),
        event_id: form.event_id === "none" ? null : form.event_id,
        is_anonymous: form.is_anonymous,
        attachment_paths: paths,
      });
      if (error) throw error;
      toast.success("Complaint submitted");
      qc.invalidateQueries({ queryKey: ["complaints"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setOpen(false);
      setForm({ category: "general", priority: "normal", subject: "", description: "", event_id: "none", is_anonymous: false });
      setFiles([]);
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" />New complaint</Button></DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Raise a complaint</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Category</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {COMPLAINT_CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Priority</Label>
              <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["low", "normal", "high", "urgent"].map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div><Label>Subject</Label><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></div>
          <div><Label>Description</Label><Textarea rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div>
            <Label>Related event (optional)</Label>
            <Select value={form.event_id} onValueChange={(v) => setForm({ ...form, event_id: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="none">Not event related</SelectItem>
                {(events ?? []).map((e: any) => <SelectItem key={e.id} value={e.id}>{e.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Attachments (optional)</Label>
            <Input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
            {files.length > 0 && <p className="text-xs text-muted-foreground mt-1">{files.length} file(s) selected</p>}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.is_anonymous} onCheckedChange={(c) => setForm({ ...form, is_anonymous: !!c })} />
            Submit anonymously (your name is hidden from admins in listings)
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? "Submitting…" : "Submit"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
