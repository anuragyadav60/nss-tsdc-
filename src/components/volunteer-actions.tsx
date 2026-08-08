import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  MoreHorizontal, UserRound, CheckSquare, ClipboardCheck, Clock, Award,
  History, Megaphone, Printer, BellRing, CalendarClock,
} from "lucide-react";

type Mode = null | "task" | "reminder" | "meeting" | "notice";

export function VolunteerActions({ userId, name }: { userId: string; name: string | null }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: me } = useCurrentUser();
  const [mode, setMode] = useState<Mode>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState("normal");

  const close = () => { setMode(null); setTitle(""); setBody(""); setDue(""); setPriority("normal"); };
  const goDetail = (tab?: string) => navigate({ to: "/volunteers/$id", params: { id: userId }, search: { tab: tab ?? "profile" } });

  const notify = useMutation({
    mutationFn: async ({ kind, t, b }: { kind: string; t: string; b: string }) => {
      const { error } = await (supabase as any).rpc("admin_notify_user", {
        _user_id: userId, _title: t, _body: b || null, _link: "/notifications", _kind: kind,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Sent"); close(); },
    onError: (e: any) => toast.error(e.message),
  });

  const assignTask = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("Task title is required");
      const { error } = await supabase.from("tasks").insert({
        title: title.trim(),
        description: body.trim() || null,
        assigned_to: userId,
        assigned_by: me!.id,
        due_date: due ? new Date(due).toISOString() : null,
        priority: priority as any,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Task assigned");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["volunteer-directory"] });
      close();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const submit = () => {
    if (mode === "task") return assignTask.mutate();
    if (mode === "reminder") return notify.mutate({ kind: "reminder", t: title || "NSS participation reminder", b: body });
    if (mode === "meeting")
      return notify.mutate({
        kind: "meeting",
        t: title || "Meeting scheduled",
        b: [due ? `When: ${new Date(due).toLocaleString()}` : null, body].filter(Boolean).join(" — "),
      });
    if (mode === "notice") return notify.mutate({ kind: "notice", t: title || "Notice", b: body });
  };

  const pending = notify.isPending || assignTask.isPending;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" aria-label={`Actions for ${name ?? "volunteer"}`}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="truncate">{name || "Volunteer"}</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => goDetail()}><UserRound className="h-4 w-4 mr-2" />View profile</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setMode("task")}><CheckSquare className="h-4 w-4 mr-2" />Assign task</DropdownMenuItem>
          <DropdownMenuItem onClick={() => goDetail("attendance")}><ClipboardCheck className="h-4 w-4 mr-2" />View attendance</DropdownMenuItem>
          <DropdownMenuItem onClick={() => goDetail("hours")}><Clock className="h-4 w-4 mr-2" />View hours</DropdownMenuItem>
          <DropdownMenuItem onClick={() => goDetail("certificates")}><Award className="h-4 w-4 mr-2" />View certificates</DropdownMenuItem>
          <DropdownMenuItem onClick={() => goDetail("historical")}><History className="h-4 w-4 mr-2" />View historical data</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setMode("reminder")}><BellRing className="h-4 w-4 mr-2" />Send reminder</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setMode("meeting")}><CalendarClock className="h-4 w-4 mr-2" />Schedule meeting</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setMode("notice")}><Megaphone className="h-4 w-4 mr-2" />Send notice</DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.print()}><Printer className="h-4 w-4 mr-2" />Print report</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={mode !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {mode === "task" ? "Assign task" : mode === "reminder" ? "Send reminder"
                : mode === "meeting" ? "Schedule meeting" : "Send notice"} · {name || "Volunteer"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder={mode === "task" ? "Task title" : "Subject"} />
            </div>
            <div>
              <Label className="text-xs">{mode === "task" ? "Description" : "Message"}</Label>
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
            </div>
            {(mode === "task" || mode === "meeting") && (
              <div>
                <Label className="text-xs">{mode === "task" ? "Due date" : "Meeting date & time"}</Label>
                <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
              </div>
            )}
            {mode === "task" && (
              <div>
                <Label className="text-xs">Priority</Label>
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["low", "normal", "high", "urgent"].map((p) => (
                      <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button onClick={submit} disabled={pending}>{pending ? "Sending…" : "Confirm"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
