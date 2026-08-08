import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useNssTotals, viewTotals, invalidateNss } from "@/hooks/use-nss";
import { activityMeta, ACTIVITY_ORDER, useDepartments } from "@/hooks/use-activity";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Clock, Download, History, Users, ClipboardCheck } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/hours")({
  head: () => ({
    meta: [
      { title: "NSS Hours · NSS Portal" },
      { name: "description", content: "NSS hours per volunteer — attendance, manual and historical hours from the shared calculation engine." },
      { property: "og:title", content: "NSS Hours · NSS Portal" },
      { property: "og:description", content: "Attendance, manual and historical NSS hours per volunteer." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HoursPage,
});

const num = (v: any) => Number(v) || 0;

function HoursPage() {
  const { data: me } = useCurrentUser();
  const isAdmin = !!me?.isAdmin;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ user_id: "", hours: 1, reason: "" });

  const [q, setQ] = useState("");
  const [dept, setDept] = useState("all");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("hours");
  const [includeHistorical, setIncludeHistorical] = useState(true);

  const { data: totals, isLoading } = useNssTotals(!!me);
  const { data: departments } = useDepartments(isAdmin);

  const roles = useMemo(
    () => Array.from(new Set((totals ?? []).map((r) => r.community_role).filter(Boolean) as string[])).sort(),
    [totals],
  );

  const rows = useMemo(() => {
    const list = (totals ?? [])
      .filter((r) => {
        if (status !== "all" && r.status !== status) return false;
        if (dept !== "all" && (r.department ?? "") !== dept) return false;
        if (role !== "all" && (r.community_role ?? "") !== role) return false;
        if (q.trim()) {
          const hay = [r.full_name, r.roll_number, r.department, r.community_role].join(" ").toLowerCase();
          if (!hay.includes(q.trim().toLowerCase())) return false;
        }
        return true;
      })
      .map((r) => ({ row: r, v: viewTotals(r, includeHistorical) }));

    return list.sort((a, b) => {
      if (sort === "events") return b.v.events - a.v.events;
      if (sort === "attendance") return b.v.attendancePct - a.v.attendancePct;
      if (sort === "historical") return b.row.historical_hours - a.row.historical_hours;
      if (sort === "name") return (a.row.full_name ?? "").localeCompare(b.row.full_name ?? "");
      return b.v.hours - a.v.hours;
    });
  }, [totals, q, dept, role, status, sort, includeHistorical]);

  const summary = useMemo(() => {
    const src = rows.map((r) => r.row);
    return {
      totalHours: src.reduce((s, r) => s + (includeHistorical ? r.total_hours : r.current_hours), 0),
      attendanceHours: src.reduce((s, r) => s + r.attendance_hours, 0),
      historicalHours: src.reduce((s, r) => s + r.historical_hours, 0),
      manualHours: src.reduce((s, r) => s + r.manual_hours, 0),
      volunteers: src.length,
    };
  }, [rows, includeHistorical]);

  const { data: log } = useQuery({
    queryKey: ["hours", "log", me?.id, isAdmin],
    enabled: !!me,
    queryFn: async () => {
      let query = supabase.from("hours_log").select("*").order("awarded_at", { ascending: false }).limit(200);
      if (!isAdmin) query = query.eq("user_id", me!.id);
      const { data, error } = await query;
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((r) => r.user_id))];
      const profiles = isAdmin && ids.length
        ? (await supabase.from("profiles").select("id,full_name").in("id", ids)).data ?? []
        : [];
      return (data ?? []).map((r) => ({ ...r, name: profiles.find((p) => p.id === r.user_id)?.full_name }));
    },
  });

  const { data: volunteers } = useQuery({
    queryKey: ["all-volunteers"],
    enabled: isAdmin,
    queryFn: async () => (await supabase.from("profiles").select("id, full_name").order("full_name")).data ?? [],
  });

  const award = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("hours_log").insert({ ...form, awarded_by: me!.id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Hours awarded");
      setOpen(false);
      setForm({ user_id: "", hours: 1, reason: "" });
      invalidateNss(qc);
    },
    onError: (e: any) => toast.error(e.message),
  });

  function exportCsv() {
    const header = [
      "Name", "Roll No", "Department", "Community role", "Status",
      "Attendance hours", "Manual hours", "Historical hours", "Total hours",
      "Current events", "Historical events", "Total events", "Attendance %", "Total certificates", "Activity score",
    ];
    const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = rows.map(({ row: r, v }) => [
      r.full_name, r.roll_number, r.department, r.community_role, activityMeta(r.status).label,
      r.attendance_hours.toFixed(1), r.manual_hours.toFixed(1), r.historical_hours.toFixed(1), v.hours.toFixed(1),
      r.current_events, r.historical_events, v.events, v.attendancePct, v.certificates, r.attention_score,
    ].map(esc).join(","));
    const blob = new Blob([[header.join(","), ...body].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "nss-hours.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold">NSS Hours</h1>
          <p className="text-muted-foreground text-sm flex items-center gap-2">
            <Clock className="h-4 w-4" />All figures come from the shared NSS calculation engine
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={exportCsv}><Download className="h-4 w-4 mr-1" />CSV</Button>
          {isAdmin && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button size="sm"><Plus className="h-4 w-4 mr-2" />Award hours</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Award NSS hours</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label>Volunteer</Label>
                    <select className="w-full border rounded px-3 py-2 bg-background" value={form.user_id}
                      onChange={(e) => setForm({ ...form, user_id: e.target.value })}>
                      <option value="">Select…</option>
                      {(volunteers ?? []).map((v) => <option key={v.id} value={v.id}>{v.full_name}</option>)}
                    </select>
                  </div>
                  <div><Label>Hours</Label><Input type="number" step="0.5" value={form.hours}
                    onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })} /></div>
                  <div><Label>Reason</Label><Input value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
                </div>
                <DialogFooter>
                  <Button onClick={() => award.mutate()} disabled={award.isPending || !form.user_id || !form.reason.trim()}>Award</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat icon={Clock} label="Total hours" value={summary.totalHours.toFixed(1)} />
        <Stat icon={ClipboardCheck} label="Attendance hours" value={summary.attendanceHours.toFixed(1)} />
        <Stat icon={History} label="Historical hours" value={summary.historicalHours.toFixed(1)} />
        <Stat icon={Plus} label="Manual hours" value={summary.manualHours.toFixed(1)} />
        <Stat icon={Users} label="Volunteers" value={summary.volunteers} />
      </div>

      <Card>
        <CardContent className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 items-end">
          <div className="sm:col-span-2">
            <Label htmlFor="q">Search</Label>
            <Input id="q" placeholder="Name, roll no, department…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="dept">Department</Label>
            <select id="dept" className="w-full border rounded px-3 py-2 bg-background text-sm" value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="all">All departments</option>
              {(departments ?? []).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="role">Community role</Label>
            <select id="role" className="w-full border rounded px-3 py-2 bg-background text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="all">All roles</option>
              {roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="status">Volunteer status</Label>
            <select id="status" className="w-full border rounded px-3 py-2 bg-background text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              {ACTIVITY_ORDER.map((s) => <option key={s} value={s}>{activityMeta(s).label}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="sortby">Sort</Label>
            <select id="sortby" className="w-full border rounded px-3 py-2 bg-background text-sm" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="hours">Total hours</option>
              <option value="historical">Historical hours</option>
              <option value="events">Events</option>
              <option value="attendance">Attendance %</option>
              <option value="name">Name</option>
            </select>
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Switch id="hist" checked={includeHistorical} onCheckedChange={setIncludeHistorical} />
            <Label htmlFor="hist">Include historical</Label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Volunteer hours ({rows.length})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Volunteer</TableHead>
              <TableHead>Attendance</TableHead>
              <TableHead>Manual</TableHead>
              <TableHead>Historical</TableHead>
              <TableHead>Total</TableHead>
              <TableHead>Events</TableHead>
              <TableHead>Attendance %</TableHead>
              <TableHead>Status</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground">Loading…</TableCell></TableRow>}
              {!isLoading && rows.length === 0 && (
                <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground">No volunteers match these filters.</TableCell></TableRow>
              )}
              {rows.map(({ row: r, v }) => (
                <TableRow key={r.user_id} className="cursor-pointer hover:bg-accent">
                  <TableCell>
                    <Link to="/volunteers/$id" params={{ id: r.user_id }} search={{ tab: "profile" }} className="block hover:underline">
                      <span className="font-medium">{r.full_name || "Unnamed"}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[r.roll_number, r.department, r.community_role].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell>{r.attendance_hours.toFixed(1)}</TableCell>
                  <TableCell>{r.manual_hours.toFixed(1)}</TableCell>
                  <TableCell>{r.historical_hours.toFixed(1)}</TableCell>
                  <TableCell className="font-semibold">{v.hours.toFixed(1)}</TableCell>
                  <TableCell>{v.events}</TableCell>
                  <TableCell>{v.attendancePct}%</TableCell>
                  <TableCell>
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded ${activityMeta(r.status).className}`}>{activityMeta(r.status).label}</span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Manual & attendance hours log</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              {isAdmin && <TableHead>Volunteer</TableHead>}
              <TableHead>Hours</TableHead><TableHead>Reason</TableHead><TableHead>Date</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(log ?? []).map((r: any) => (
                <TableRow key={r.id}>
                  {isAdmin && <TableCell>{r.name}</TableCell>}
                  <TableCell className="font-semibold">{num(r.hours).toFixed(1)}</TableCell>
                  <TableCell className="capitalize">{r.reason}</TableCell>
                  <TableCell className="text-xs">{new Date(r.awarded_at).toLocaleDateString()}</TableCell>
                </TableRow>
              ))}
              {(log ?? []).length === 0 && (
                <TableRow><TableCell colSpan={isAdmin ? 4 : 3} className="text-center text-muted-foreground">No hours logged</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: any) {
  return (
    <Card><CardContent className="p-4 flex items-center gap-3">
      <div className="h-10 w-10 rounded-full bg-primary/10 text-primary grid place-items-center"><Icon className="h-5 w-5" /></div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold">{value}</p>
      </div>
    </CardContent></Card>
  );
}
