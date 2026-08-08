import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  useEventManagers, useAssignEventManagers, useRemoveEventManager, useManagerTimeline,
} from "@/hooks/use-event-managers";
import { useSignedAvatars, resolveAvatar } from "@/hooks/use-signed-avatars";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { ShieldCheck, UserPlus, X } from "lucide-react";

export interface RegisteredVolunteer { id: string; full_name: string | null; roll_number?: string | null }

const LABEL: Record<string, string> = {
  assigned: "Assigned as manager",
  removed: "Removed as manager",
  event_completed: "Managed event completed",
  attendance_approved: "Attendance approved",
};

export function EventManagersCard({
  eventId, isAdmin, registered,
}: { eventId: string; isAdmin: boolean; registered: RegisteredVolunteer[] }) {
  const { data: managers, isLoading } = useEventManagers(eventId);
  const { data: avatarMap } = useSignedAvatars((managers ?? []).map((m) => m.avatar_url));
  const assign = useAssignEventManagers(eventId);
  const remove = useRemoveEventManager(eventId);
  const { data: timeline } = useManagerTimeline({ eventId: isAdmin ? eventId : null });
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  const assigned = new Set((managers ?? []).map((m) => m.user_id));
  const options = registered.filter((r) => !assigned.has(r.id));

  const submit = async () => {
    try {
      const n = await assign.mutateAsync(picked);
      toast.success(n === 1 ? "Event manager assigned" : `${n} event managers assigned`);
      setPicked([]);
      setOpen(false);
    } catch (e: any) {
      toast.error(e.message ?? "Could not assign managers");
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Managed By</CardTitle>
        {isAdmin && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline"><UserPlus className="h-4 w-4 mr-1" />Assign manager</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Assign event managers</DialogTitle>
                <DialogDescription>Only volunteers registered for this event can be assigned.</DialogDescription>
              </DialogHeader>
              <div className="max-h-72 overflow-y-auto space-y-2">
                {options.length === 0 && <p className="text-sm text-muted-foreground">No eligible registered volunteers.</p>}
                {options.map((o) => (
                  <label key={o.id} className="flex items-center gap-2 p-2 rounded border cursor-pointer">
                    <Checkbox
                      checked={picked.includes(o.id)}
                      onCheckedChange={(c) => setPicked((p) => (c ? [...p, o.id] : p.filter((x) => x !== o.id)))}
                    />
                    <span className="text-sm">{o.full_name || "Unnamed"}{o.roll_number ? ` · ${o.roll_number}` : ""}</span>
                  </label>
                ))}
              </div>
              <DialogFooter>
                <Button disabled={picked.length === 0 || assign.isPending} onClick={submit}>Assign</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Loading managers…</p>}
        {!isLoading && (managers ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground">No event manager assigned yet.</p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {(managers ?? []).map((m) => {
            const src = resolveAvatar(m.avatar_url, avatarMap);
            return (
              <div key={m.id} className="flex items-start gap-3 p-3 rounded-md border bg-card">
                <Avatar className="h-10 w-10">
                  {src && <AvatarImage src={src} alt={m.full_name || ""} />}
                  <AvatarFallback>{(m.full_name || "?").charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <Link to="/volunteers/$id" params={{ id: m.user_id }} search={{ tab: "managed" }} className="font-medium hover:underline truncate block">
                    {m.full_name || "Unnamed"}
                  </Link>
                  {m.community_role && <Badge variant="secondary" className="mt-1">{m.community_role}</Badge>}
                  <p className="text-xs text-muted-foreground mt-1">
                    Assigned {new Date(m.assigned_at).toLocaleString()}
                    {m.assigned_by_name ? ` · by ${m.assigned_by_name}` : ""}
                  </p>
                </div>
                {isAdmin && (
                  <Button size="icon" variant="ghost" aria-label="Remove manager" disabled={remove.isPending}
                    onClick={async () => {
                      try { await remove.mutateAsync(m.user_id); toast.success("Manager removed"); }
                      catch (e: any) { toast.error(e.message ?? "Could not remove manager"); }
                    }}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            );
          })}
        </div>

        {isAdmin && (timeline ?? []).length > 0 && (
          <div className="pt-2">
            <p className="text-xs font-semibold text-muted-foreground mb-1">Manager timeline</p>
            <div className="space-y-1 max-h-56 overflow-y-auto">
              {(timeline ?? []).map((t: any) => (
                <div key={t.id} className="border-l-2 border-primary/40 pl-3 py-0.5">
                  <p className="text-sm">{LABEL[t.event_type] ?? t.event_type}{t.note ? ` — ${t.note}` : ""}</p>
                  <p className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
