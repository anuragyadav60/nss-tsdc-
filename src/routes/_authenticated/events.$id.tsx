import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useState, useEffect, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useSignedAvatars, resolveAvatar } from "@/hooks/use-signed-avatars";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { CheckCircle2 } from "lucide-react";
import { Download } from "lucide-react";
import { EventManagersCard } from "@/components/event-managers-card";

export const Route = createFileRoute("/_authenticated/events/$id")({
  head: () => ({ meta: [{ title: "Event · NSS Portal" }] }),
  component: EventDetail,
});

function EventDetail() {
  const { id } = Route.useParams();
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();

  const { data: event } = useQuery({
    queryKey: ["event", id],
    queryFn: async () => (await supabase.from("events").select("*").eq("id", id).single()).data,
  });

  const { data: regs } = useQuery({
    queryKey: ["event-regs", id, me?.isAdmin],
    enabled: !!me,
    queryFn: async () => {
      const q = supabase.from("event_registrations").select("id, user_id, registered_at").eq("event_id", id);
      const { data } = await q;
      return data ?? [];
    },
  });

  const { data: attendance } = useQuery({
    queryKey: ["event-attendance", id],
    queryFn: async () => (await supabase.from("attendance").select("*").eq("event_id", id)).data ?? [],
  });

  const { data: profiles } = useQuery({
    queryKey: ["event-profiles", id, regs?.length],
    enabled: !!me?.isAdmin && (regs?.length ?? 0) > 0,
    queryFn: async () => {
      const ids = (regs ?? []).map(r=>r.user_id);
      const { data } = await supabase.from("profiles").select("id, full_name, roll_number, avatar_url").in("id", ids);
      return data ?? [];
    },
  });

  const { data: avatarMap } = useSignedAvatars((profiles ?? []).map(p => (p as any).avatar_url));

  const { data: manager } = useQuery({
    queryKey: ["event-manager", (event as any)?.manager_id ?? event?.created_by],
    enabled: !!((event as any)?.manager_id ?? event?.created_by),
    queryFn: async () => {
      const mid = (event as any)?.manager_id ?? event?.created_by;
      const { data } = await supabase.from("profiles").select("id, full_name").eq("id", mid).maybeSingle();
      return data;
    },
  });

  const exportEventCsv = () => {
    if (!event) return;
    const e: any = event;
    const durationMs = new Date(e.end_at).getTime() - new Date(e.start_at).getTime();
    const durationH = (durationMs / 3600000).toFixed(2);
    const header = [
      "Event Name", "Event Date", "Start Time", "End Time", "Actual Completion Time",
      "Total Duration (hours)", "Event Manager", "Volunteer Name", "Attendance Status", "Hours Earned",
    ];
    const rows = (regs ?? []).map((r) => {
      const p: any = profiles?.find((x: any) => x.id === r.user_id);
      const a = attendance?.find((x) => x.user_id === r.user_id);
      return [
        e.title,
        new Date(e.start_at).toLocaleDateString(),
        new Date(e.start_at).toLocaleTimeString(),
        new Date(e.end_at).toLocaleTimeString(),
        e.actual_completion_at ? new Date(e.actual_completion_at).toLocaleString() : "Not completed",
        durationH,
        (manager as any)?.full_name ?? "—",
        p?.full_name ?? "—",
        a?.status ?? "not marked",
        String(a?.hours ?? 0),
      ];
    });
    const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `event-${e.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const isRegistered = !!regs?.find(r=>r.user_id===me?.id);
  const isCompleted = event?.status === "completed" || !!event?.completed_manually;

  const register = useMutation({
    mutationFn: async () => {
      if (isCompleted) throw new Error("Registration is closed for completed events");
      const { error } = await supabase.from("event_registrations").insert({ event_id: id, user_id: me!.id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Registered!"); qc.invalidateQueries({ queryKey: ["event-regs", id] }); },
    onError: (e:any)=>toast.error(e.message),
  });

  const unregister = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("event_registrations").delete().eq("event_id", id).eq("user_id", me!.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Registration cancelled"); qc.invalidateQueries({ queryKey: ["event-regs", id] }); },
    onError: (e:any)=>toast.error(e.message),
  });

  const mark = useMutation({
    mutationFn: async ({ user_id, status, hours }: { user_id: string; status: string; hours?: number }) => {
      const payload: any = {
        event_id: id, user_id, status: status as any, marked_by: me!.id,
      };
      if (status === "excused" && typeof hours === "number") payload.hours = hours;
      const { error } = await supabase.from("attendance").upsert(payload, { onConflict: "event_id,user_id" });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["event-attendance", id] }); toast.success("Marked"); },
    onError: (e:any)=>toast.error(e.message),
  });

  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const sendFb = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("feedback").upsert({
        event_id: id, user_id: me!.id, rating: Number(rating), comment,
      }, { onConflict: "event_id,user_id" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Feedback submitted"); setComment(""); },
    onError: (e:any)=>toast.error(e.message),
  });

  const checkIn = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).rpc("self_check_in", { _event_id: id });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (status) => {
      if (status === "already_checked_in") toast.info("Already checked in");
      else toast.success(`Checked in as ${status}`);
      qc.invalidateQueries({ queryKey: ["event-attendance", id] });
      qc.invalidateQueries({ queryKey: ["event-regs", id] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const markCompleted = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc("mark_event_completed", { _event_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Event marked completed");
      qc.invalidateQueries({ queryKey: ["event", id] });
      qc.invalidateQueries({ queryKey: ["events"] });
      qc.invalidateQueries({ queryKey: ["event-manager-stats"] });
      qc.invalidateQueries({ queryKey: ["manager-timeline"] });
      qc.invalidateQueries({ queryKey: ["managed-events"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const checkInUrl = typeof window !== "undefined"
    ? `${window.location.origin}/events/${id}?checkin=1`
    : "";
  const myAttendance = attendance?.find(a => a.user_id === me?.id);
  const inWindow = event && !isCompleted ? (Date.now() >= new Date(event.start_at).getTime() && Date.now() <= new Date(event.end_at).getTime() + 30*60*1000) : false;

  const autoCheckedRef = useRef(false);
  useEffect(() => {
    if (autoCheckedRef.current || !me || me.isAdmin || !event) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkin") !== "1") return;
    if (!inWindow) return;
    if (myAttendance?.status === "present" || myAttendance?.status === "late") return;
    autoCheckedRef.current = true;
    checkIn.mutate();
    // strip the param
    window.history.replaceState({}, "", window.location.pathname);
  }, [me?.id, event?.id, inWindow, myAttendance?.status]);

  if (!event) return <p className="text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{event.title}</h1>
        <p className="text-muted-foreground">{new Date(event.start_at).toLocaleString()} → {new Date(event.end_at).toLocaleString()}</p>
      </div>
      <Card>
        <CardContent className="p-5 space-y-2">
          <div className="flex gap-2 flex-wrap"><Badge>{event.status}</Badge><Badge variant="outline">{event.event_type}</Badge><Badge variant="secondary">{event.hours_awarded} hours</Badge></div>
          {event.location && <p className="text-sm"><b>Location:</b> {event.location}</p>}
          <p className="text-sm whitespace-pre-line">{event.description}</p>
          <p className="text-sm text-muted-foreground">{regs?.length ?? 0} registered</p>
          {me && (
            <div className="flex gap-2 flex-wrap">
              {isCompleted ? (
                <Button disabled variant="secondary">Registration closed</Button>
              ) : isRegistered ? (
                <>
                  <Button disabled variant="secondary">Joined ✓</Button>
                  <Button variant="outline" onClick={()=>unregister.mutate()} disabled={unregister.isPending}>
                    Cancel registration
                  </Button>
                </>
              ) : (
                <Button onClick={()=>register.mutate()} disabled={register.isPending}>
                  {register.isPending ? "Joining…" : "Join event"}
                </Button>
              )}
              {inWindow && isRegistered && (
                <Button variant="secondary" onClick={()=>checkIn.mutate()} disabled={checkIn.isPending || myAttendance?.status === "present" || myAttendance?.status === "late"}>
                  {myAttendance?.status === "present" || myAttendance?.status === "late" ? `Checked in (${myAttendance?.status})` : "Check in now"}
                </Button>
              )}
              {me.isAdmin && event.status !== "completed" && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="default" className="ml-auto">
                      <CheckCircle2 className="h-4 w-4 mr-2" /> Mark as completed
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Mark event as completed?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This closes registration and check-in for “{event.title}”. Attendance already marked will award hours normally, and volunteers can submit feedback. This cannot be undone from the UI.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => markCompleted.mutate()}>Confirm</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <EventManagersCard
        eventId={id}
        isAdmin={!!me?.isAdmin}
        registered={(profiles ?? []).map((p: any) => ({ id: p.id, full_name: p.full_name, roll_number: p.roll_number }))}
      />

      {me?.isAdmin && (
        <Card>
          <CardHeader><CardTitle>Check-in QR code</CardTitle></CardHeader>
          <CardContent className="flex flex-col md:flex-row gap-4 items-center">
            <div className="bg-white p-4 rounded-md">
              <QRCodeSVG value={checkInUrl} size={180} />
            </div>
            <div className="text-sm space-y-1 flex-1">
              <p>Display this QR at the event. Registered volunteers can scan it to mark themselves present.</p>
              <p className="text-muted-foreground break-all text-xs">{checkInUrl}</p>
              <p className="text-xs text-muted-foreground">Valid from event start until 30 minutes after end. Anyone scanning after start + 15 minutes is marked Late.</p>
            </div>
          </CardContent>
        </Card>
      )}

      {me?.isAdmin && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Attendance ({regs?.length ?? 0} registered)</CardTitle>
            <Button variant="outline" size="sm" onClick={exportEventCsv} disabled={(regs?.length ?? 0) === 0}>
              <Download className="h-4 w-4 mr-2" />Export CSV
            </Button>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead className="w-12"></TableHead><TableHead>Name</TableHead><TableHead>Roll no</TableHead><TableHead>Status</TableHead><TableHead>Hours</TableHead></TableRow></TableHeader>
              <TableBody>
                {(regs ?? []).map(r => {
                  const p = profiles?.find(p=>p.id===r.user_id) as any;
                  const a = attendance?.find(a=>a.user_id===r.user_id);
                  const avatarSrc = resolveAvatar(p?.avatar_url, avatarMap);
                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <Avatar className="h-8 w-8">
                          {avatarSrc && <AvatarImage src={avatarSrc} alt={p?.full_name || ""} />}
                          <AvatarFallback className="text-xs">{(p?.full_name || "?").charAt(0).toUpperCase()}</AvatarFallback>
                        </Avatar>
                      </TableCell>
                      <TableCell>{p?.full_name || "—"}</TableCell>
                      <TableCell>{p?.roll_number || "—"}</TableCell>
                      <TableCell>
                        <Select value={a?.status ?? ""} onValueChange={(v)=>mark.mutate({ user_id: r.user_id, status: v })}>
                          <SelectTrigger className="w-36"><SelectValue placeholder="Mark" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="present">Present</SelectItem><SelectItem value="absent">Absent</SelectItem>
                            <SelectItem value="late">Late</SelectItem><SelectItem value="excused">Excused</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        {a?.status === "excused" ? (
                          <input
                            type="number" min={0} step={0.25}
                            defaultValue={a?.hours ?? 0}
                            className="w-20 border rounded px-2 py-1 text-sm"
                            onBlur={(e)=>{
                              const h = Number(e.target.value);
                              if (!Number.isNaN(h) && h !== Number(a?.hours)) {
                                mark.mutate({ user_id: r.user_id, status: "excused", hours: h });
                              }
                            }}
                          />
                        ) : (
                          <span className="text-sm text-muted-foreground">{a?.hours ?? "—"}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {!me?.isAdmin && isRegistered && (
        <Card>
          <CardHeader><CardTitle>Submit feedback</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Select value={rating} onValueChange={setRating}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>{[1,2,3,4,5].map(n=><SelectItem key={n} value={String(n)}>{n} ★</SelectItem>)}</SelectContent>
            </Select>
            <Textarea placeholder="Your feedback…" value={comment} onChange={(e)=>setComment(e.target.value)} />
            <Button onClick={()=>sendFb.mutate()} disabled={sendFb.isPending}>Submit feedback</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}