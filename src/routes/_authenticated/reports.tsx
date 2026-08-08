import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useNssTotals, viewTotals } from "@/hooks/use-nss";
import { activityMeta, ACTIVITY_ORDER } from "@/hooks/use-activity";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip, Pie, PieChart, Cell, Legend, Line, LineChart } from "recharts";
import { Download } from "lucide-react";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Reports & Analytics · NSS Portal" },
      { name: "description", content: "NSS analytics — merged current and historical hours, events, certificates, department stats and monthly trends." },
      { property: "og:title", content: "Reports & Analytics · NSS Portal" },
      { property: "og:description", content: "Merged NSS hours, events, certificates, department stats and monthly trends." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportsPage,
});

const COLORS = ["oklch(0.42 0.18 260)", "oklch(0.6 0.15 220)", "oklch(0.72 0.12 200)", "oklch(0.55 0.2 290)", "oklch(0.65 0.18 30)"];

function toCSV(rows: Record<string, any>[]): string {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
}

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function monthKey(d: string) {
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function ReportsPage() {
  const [includeHistorical, setIncludeHistorical] = useState(true);
  const { data: totals } = useNssTotals();

  const { data: raw } = useQuery({
    queryKey: ["reports"],
    queryFn: async () => {
      const [events, hours, atts] = await Promise.all([
        supabase.from("events").select("id, event_type, status, hours_awarded, title, start_at, end_at"),
        supabase.from("hours_log").select("hours, awarded_at"),
        supabase.from("attendance").select("status, marked_at"),
      ]);
      for (const r of [events, hours, atts]) if (r.error) throw r.error;
      return { events: events.data ?? [], hours: hours.data ?? [], atts: atts.data ?? [] };
    },
  });

  const view = useMemo(
    () => (totals ?? []).map((r) => ({ row: r, v: viewTotals(r, includeHistorical) })),
    [totals, includeHistorical],
  );

  const community = useMemo(() => {
    const sum = (f: (x: (typeof view)[number]) => number) => view.reduce((s, x) => s + f(x), 0);
    return {
      volunteers: view.length,
      hours: sum((x) => x.v.hours),
      events: sum((x) => x.v.events),
      certificates: sum((x) => x.v.certificates),
      attendancePct: view.length ? Math.round((sum((x) => x.v.attendancePct) / view.length) * 10) / 10 : 0,
      historicalHours: sum((x) => x.row.historical_hours),
    };
  }, [view]);

  const byDept = useMemo(() => {
    const m = new Map<string, { dept: string; volunteers: number; hours: number; events: number; certificates: number; attendance: number }>();
    for (const x of view) {
      const dept = x.row.department || "Unknown";
      const e = m.get(dept) ?? { dept, volunteers: 0, hours: 0, events: 0, certificates: 0, attendance: 0 };
      e.volunteers += 1; e.hours += x.v.hours; e.events += x.v.events;
      e.certificates += x.v.certificates; e.attendance += x.v.attendancePct;
      m.set(dept, e);
    }
    return Array.from(m.values())
      .map((e) => ({ ...e, hours: Math.round(e.hours * 10) / 10, attendance: Math.round((e.attendance / e.volunteers) * 10) / 10 }))
      .sort((a, b) => b.hours - a.hours);
  }, [view]);

  const byStatus = useMemo(
    () => ACTIVITY_ORDER.map((s) => ({ status: activityMeta(s).label, count: view.filter((x) => x.row.status === s).length })),
    [view],
  );

  const byType = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of raw?.events ?? []) m[e.event_type] = (m[e.event_type] ?? 0) + 1;
    return Object.entries(m).map(([type, count]) => ({ type, count }));
  }, [raw]);

  const monthly = useMemo(() => {
    const m = new Map<string, { month: string; hours: number; events: number; attendance: number }>();
    const touch = (k: string) => {
      const e = m.get(k) ?? { month: k, hours: 0, events: 0, attendance: 0 };
      m.set(k, e);
      return e;
    };
    for (const h of raw?.hours ?? []) touch(monthKey(h.awarded_at)).hours += Number(h.hours) || 0;
    for (const e of raw?.events ?? []) touch(monthKey(e.start_at)).events += 1;
    for (const a of raw?.atts ?? []) if (a.status === "present" || a.status === "late") touch(monthKey(a.marked_at)).attendance += 1;
    return Array.from(m.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-12)
      .map((e) => ({ ...e, hours: Math.round(e.hours * 10) / 10 }));
  }, [raw]);

  const leaderboard = useMemo(
    () => view.slice().sort((a, b) => b.v.hours - a.v.hours),
    [view],
  );

  if (!totals || !raw) return <p className="text-muted-foreground">Loading…</p>;

  const leaderboardCsv = () =>
    toCSV(leaderboard.map(({ row: r, v }) => ({
      Name: r.full_name, Roll: r.roll_number, Department: r.department, Year: r.year,
      "Community role": r.community_role, Status: activityMeta(r.status).label,
      "Attendance hours": r.attendance_hours.toFixed(1), "Manual hours": r.manual_hours.toFixed(1),
      "Historical hours": r.historical_hours.toFixed(1), "Total hours": v.hours.toFixed(1),
      "Current events": r.current_events, "Historical events": r.historical_events, "Total events": v.events,
      "Attendance %": v.attendancePct, "Total certificates": v.certificates, "Activity score": r.attention_score,
    })));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reports & Analytics</h1>
          <p className="text-sm text-muted-foreground">Every figure comes from the shared NSS calculation engine.</p>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="hist" checked={includeHistorical} onCheckedChange={setIncludeHistorical} />
          <Label htmlFor="hist">Include historical</Label>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Stat label="Volunteers" value={community.volunteers} />
        <Stat label="Total hours" value={community.hours.toFixed(1)} />
        <Stat label="Historical hours" value={community.historicalHours.toFixed(1)} />
        <Stat label="Events attended" value={community.events} />
        <Stat label="Certificates" value={community.certificates} />
        <Stat label="Avg attendance %" value={`${community.attendancePct}%`} />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Total hours by department</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer>
              <BarChart data={byDept}>
                <XAxis dataKey="dept" /><YAxis /><Tooltip />
                <Bar dataKey="hours" fill="oklch(0.42 0.18 260)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Volunteers by activity status</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={byStatus} dataKey="count" nameKey="status" outerRadius={90} label>
                  {byStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie><Legend /><Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Events by type</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer>
              <BarChart data={byType}>
                <XAxis dataKey="type" /><YAxis allowDecimals={false} /><Tooltip />
                <Bar dataKey="count" fill="oklch(0.6 0.15 220)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Monthly trend — hours, events, attendance</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer>
              <LineChart data={monthly}>
                <XAxis dataKey="month" /><YAxis /><Tooltip /><Legend />
                <Line type="monotone" dataKey="hours" stroke="oklch(0.42 0.18 260)" strokeWidth={2} />
                <Line type="monotone" dataKey="events" stroke="oklch(0.65 0.18 30)" strokeWidth={2} />
                <Line type="monotone" dataKey="attendance" stroke="oklch(0.6 0.15 220)" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
          <CardTitle>Department statistics</CardTitle>
          <Button size="sm" variant="outline" onClick={() => download("departments.csv", toCSV(byDept))}>
            <Download className="h-4 w-4 mr-1" />CSV
          </Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr><th className="p-2">Department</th><th className="p-2">Volunteers</th><th className="p-2">Hours</th>
                <th className="p-2">Events</th><th className="p-2">Certificates</th><th className="p-2">Avg attendance %</th></tr>
            </thead>
            <tbody>
              {byDept.map((d) => (
                <tr key={d.dept} className="border-t">
                  <td className="p-2">{d.dept}</td><td className="p-2">{d.volunteers}</td>
                  <td className="p-2 font-semibold">{d.hours.toFixed(1)}</td><td className="p-2">{d.events}</td>
                  <td className="p-2">{d.certificates}</td><td className="p-2">{d.attendance}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
          <CardTitle>Leaderboard — merged totals</CardTitle>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => download("leaderboard.csv", leaderboardCsv())}>
              <Download className="h-4 w-4 mr-1" />Volunteers CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => download("events.csv", toCSV(raw.events))}>
              <Download className="h-4 w-4 mr-1" />Events CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr><th className="p-2">#</th><th className="p-2">Volunteer</th><th className="p-2">Roll No</th>
                  <th className="p-2">Dept</th><th className="p-2">Hours</th><th className="p-2">Events</th>
                  <th className="p-2">Certificates</th><th className="p-2">Attendance %</th><th className="p-2">Status</th></tr>
              </thead>
              <tbody>
                {leaderboard.slice(0, 50).map(({ row: r, v }, i) => (
                  <tr key={r.user_id} className="border-t">
                    <td className="p-2 font-bold">{i + 1}</td>
                    <td className="p-2">{r.full_name}</td>
                    <td className="p-2">{r.roll_number || "—"}</td>
                    <td className="p-2">{r.department || "—"}</td>
                    <td className="p-2 font-semibold">{v.hours.toFixed(1)}</td>
                    <td className="p-2">{v.events}</td>
                    <td className="p-2">{v.certificates}</td>
                    <td className="p-2">{v.attendancePct}%</td>
                    <td className="p-2">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ${activityMeta(r.status).className}`}>{activityMeta(r.status).label}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: any }) {
  return (
    <Card><CardContent className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-bold">{value}</p>
    </CardContent></Card>
  );
}
