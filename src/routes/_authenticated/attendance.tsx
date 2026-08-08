import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMemo, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useSignedAvatars, resolveAvatar } from "@/hooks/use-signed-avatars";

export const Route = createFileRoute("/_authenticated/attendance")({
  head: () => ({ meta: [{ title: "Attendance · NSS Portal" }] }),
  component: AttendancePage,
});

function AttendancePage() {
  const { data: me } = useCurrentUser();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const { data } = useQuery({
    queryKey: ["attendance-list", me?.id, me?.isAdmin],
    enabled: !!me,
    queryFn: async () => {
      let q = supabase.from("attendance").select("id, status, hours, marked_at, event_id, user_id").order("marked_at", { ascending: false });
      if (!me!.isAdmin) q = q.eq("user_id", me!.id);
      const { data } = await q;
      const eventIds = [...new Set((data ?? []).map(d=>d.event_id))];
      const userIds = [...new Set((data ?? []).map(d=>d.user_id))];
      const [events, profiles] = await Promise.all([
        supabase.from("events").select("id,title,start_at").in("id", eventIds),
        supabase.from("profiles").select("id,full_name,avatar_url").in("id", userIds),
      ]);
      return (data ?? []).map(a => ({
        ...a,
        event: events.data?.find(e=>e.id===a.event_id),
        profile: (profiles as any).data?.find((p:any)=>p.id===a.user_id),
      }));
    },
  });

  const { data: avatarMap } = useSignedAvatars((data ?? []).map((a: any) => a.profile?.avatar_url));

  const filtered = useMemo(() => {
    const rows = data ?? [];
    return rows.filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const hay = `${a.event?.title ?? ""} ${a.profile?.full_name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, search, statusFilter]);

  const exportCsv = () => {
    const header = me?.isAdmin
      ? ["Event", "Volunteer", "Status", "Hours", "Date"]
      : ["Event", "Status", "Hours", "Date"];
    const rows = filtered.map((a) => {
      const date = new Date(a.marked_at).toISOString().slice(0, 10);
      const base = [a.event?.title ?? "", a.status, String(a.hours), date];
      return me?.isAdmin ? [a.event?.title ?? "", a.profile?.full_name ?? "", a.status, String(a.hours), date] : base;
    });
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalHours = filtered.reduce((s, a) => s + Number(a.hours || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold">Attendance</h1>
        <div className="text-sm text-muted-foreground">
          {filtered.length} records · {totalHours.toFixed(2)} hours
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Records</CardTitle>
          <div className="flex flex-wrap gap-2 pt-3">
            <Input
              placeholder={me?.isAdmin ? "Search event or volunteer…" : "Search event…"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-xs"
            />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="present">Present</SelectItem>
                <SelectItem value="late">Late</SelectItem>
                <SelectItem value="excused">Excused</SelectItem>
                <SelectItem value="absent">Absent</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={exportCsv} disabled={filtered.length === 0}>
              Export CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              <TableHead className="w-12"></TableHead>
              <TableHead>Event</TableHead>
              {me?.isAdmin && <TableHead>Volunteer</TableHead>}
              <TableHead>Status</TableHead><TableHead>Hours</TableHead><TableHead>Date</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {filtered.map(a => {
                const avatarSrc = resolveAvatar((a as any).profile?.avatar_url, avatarMap);
                const fallback = ((a as any).profile?.full_name || me?.profile?.full_name || "?").charAt(0).toUpperCase();
                return (
                <TableRow key={a.id}>
                  <TableCell>
                    <Avatar className="h-8 w-8">
                      {avatarSrc && <AvatarImage src={avatarSrc} alt={(a as any).profile?.full_name || "Volunteer"} />}
                      <AvatarFallback className="text-xs">{fallback}</AvatarFallback>
                    </Avatar>
                  </TableCell>
                  <TableCell><Link to="/events/$id" params={{ id: a.event_id }} className="text-primary hover:underline">{a.event?.title ?? "—"}</Link></TableCell>
                  {me?.isAdmin && <TableCell>{a.profile?.full_name ?? "—"}</TableCell>}
                  <TableCell><Badge variant={a.status==="present"?"default":a.status==="absent"?"destructive":"secondary"}>{a.status}</Badge></TableCell>
                  <TableCell>{a.hours}</TableCell>
                  <TableCell className="text-xs">{new Date(a.marked_at).toLocaleDateString()}</TableCell>
                </TableRow>
                );
              })}
              {filtered.length === 0 && <TableRow><TableCell colSpan={me?.isAdmin ? 6 : 5} className="text-center text-muted-foreground">No attendance records</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}