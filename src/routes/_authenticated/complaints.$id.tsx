import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowLeft, Clock3, Paperclip, Lock } from "lucide-react";
import { COMPLAINT_STATUSES, complaintStatusBadge, priorityChip, statusLabel, isComplaintOverdue } from "./complaints";

export const Route = createFileRoute("/_authenticated/complaints/$id")({
  head: () => ({
    meta: [
      { title: "Complaint · NSS Portal" },
      { name: "description", content: "Complaint detail with status history, internal notes, attachments and resolution." },
      { property: "og:title", content: "Complaint · NSS Portal" },
      { property: "og:description", content: "Complaint detail with status history, notes and resolution." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ComplaintDetail,
});

function ComplaintDetail() {
  const { id } = Route.useParams();
  const { data: me } = useCurrentUser();
  const isAdmin = !!me?.isAdmin;
  const qc = useQueryClient();

  const { data: c, isLoading } = useQuery({
    queryKey: ["complaint", id],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("complaints")
        .select("*, reporter:profiles!complaints_user_id_fkey(full_name, email), resolver:profiles!complaints_resolved_by_fkey(full_name), event:events(id, title)")
        .eq("id", id).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  const { data: timeline } = useQuery({
    queryKey: ["complaint-events", id],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("complaint_events")
        .select("*, actor:profiles(full_name)").eq("complaint_id", id).order("created_at");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const paths: string[] = c?.attachment_paths ?? [];
  const { data: urls } = useQuery({
    queryKey: ["complaint-files", id, paths.join("|")],
    enabled: paths.length > 0,
    queryFn: async () => {
      const map: Record<string, string> = {};
      await Promise.all(paths.map(async (p) => {
        const { data } = await supabase.storage.from("complaint-attachments").createSignedUrl(p, 3600);
        if (data?.signedUrl) map[p] = data.signedUrl;
      }));
      return map;
    },
  });

  const [status, setStatus] = useState<string>("");
  const [note, setNote] = useState("");
  const [resolution, setResolution] = useState("");
  const [comment, setComment] = useState("");
  const [internal, setInternal] = useState(false);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["complaint", id] });
    qc.invalidateQueries({ queryKey: ["complaint-events", id] });
    qc.invalidateQueries({ queryKey: ["complaints"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
  };

  const updateStatus = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc("update_complaint_status", {
        _id: id, _status: status, _note: note || null, _resolution: resolution || null,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Status updated"); setNote(""); setResolution(""); setStatus(""); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  const addNote = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc("add_complaint_note", { _id: id, _note: comment, _internal: internal });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Note added"); setComment(""); setInternal(false); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  if (isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (!c) return (
    <div className="space-y-4">
      <Link to="/complaints" className="text-sm text-primary flex items-center gap-1"><ArrowLeft className="h-4 w-4" />All complaints</Link>
      <p className="text-muted-foreground">Complaint not found or you don't have access.</p>
    </div>
  );

  return (
    <div className="space-y-6 max-w-4xl">
      <Link to="/complaints" className="text-sm text-primary flex items-center gap-1"><ArrowLeft className="h-4 w-4" />All complaints</Link>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-xl md:text-2xl">{c.subject}</CardTitle>
            {priorityChip(c.priority)}
            {complaintStatusBadge(c.status)}
            {isComplaintOverdue(c) && <Badge variant="destructive">Overdue</Badge>}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            {c.is_anonymous ? "Anonymous report" : `Raised by ${c.reporter?.full_name ?? "—"}`} ·{" "}
            {new Date(c.created_at).toLocaleString()} · SLA {new Date(c.sla_due_at).toLocaleDateString()}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="whitespace-pre-wrap">{c.description}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div><span className="text-muted-foreground">Category:</span> <b className="capitalize">{c.category}</b></div>
            <div>
              <span className="text-muted-foreground">Related event:</span>{" "}
              {c.event?.id ? <Link to="/events/$id" params={{ id: c.event.id }} className="text-primary hover:underline">{c.event.title}</Link> : "—"}
            </div>
            {c.resolved_at && (
              <div className="sm:col-span-2">
                <span className="text-muted-foreground">Closed by:</span> <b>{c.resolver?.full_name ?? "—"}</b> ·{" "}
                {new Date(c.resolved_at).toLocaleString()}
              </div>
            )}
          </div>
          {paths.length > 0 && (
            <div>
              <p className="font-medium mb-1">Attachments</p>
              <ul className="space-y-1">
                {paths.map((p) => (
                  <li key={p}>
                    <a href={urls?.[p]} target="_blank" rel="noreferrer" className="text-primary hover:underline flex items-center gap-2">
                      <Paperclip className="h-3 w-3" />{p.split("/").pop()}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {c.resolution && (
            <div className="rounded border-l-4 border-emerald-600 bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Resolution</p>
              <p className="whitespace-pre-wrap">{c.resolution}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {isAdmin && (
        <Card>
          <CardHeader><CardTitle className="text-base">Update status</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>New status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger><SelectValue placeholder="Choose status" /></SelectTrigger>
                  <SelectContent>
                    {COMPLAINT_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Note to volunteer (optional)</Label>
                <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <div>
              <Label>Resolution (saved when resolving / closing)</Label>
              <Textarea rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} />
            </div>
            <Button onClick={() => updateStatus.mutate()} disabled={!status || updateStatus.isPending}>
              {updateStatus.isPending ? "Saving…" : "Update status"}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Clock3 className="h-4 w-4" />Status history & notes</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ol className="relative border-l border-border ml-2 space-y-4">
            {(timeline ?? []).map((e) => (
              <li key={e.id} className="ml-4">
                <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full bg-primary" />
                <p className="text-sm font-medium flex items-center gap-2">
                  {e.event_type === "status_changed"
                    ? `Status → ${statusLabel(e.to_status ?? "")}`
                    : e.event_type === "internal_note" ? "Internal note"
                    : e.event_type === "created" ? "Complaint created" : "Comment"}
                  {e.is_internal && <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground"><Lock className="h-3 w-3" />admin only</span>}
                </p>
                <p className="text-xs text-muted-foreground">{e.actor?.full_name ?? "System"} · {new Date(e.created_at).toLocaleString()}</p>
                {e.note && <p className="text-sm mt-1 whitespace-pre-wrap">{e.note}</p>}
              </li>
            ))}
            {(timeline ?? []).length === 0 && <p className="text-sm text-muted-foreground">No history yet.</p>}
          </ol>

          <div className="space-y-2 border-t pt-4">
            <Label>{isAdmin ? "Add note" : "Add a comment"}</Label>
            <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
            {isAdmin && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={internal} onCheckedChange={(v) => setInternal(!!v)} />
                Internal note (hidden from the volunteer)
              </label>
            )}
            <Button size="sm" onClick={() => addNote.mutate()} disabled={!comment.trim() || addNote.isPending}>
              {addNote.isPending ? "Saving…" : "Post"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
