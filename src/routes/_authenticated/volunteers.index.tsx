import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useSignedAvatars, resolveAvatar } from "@/hooks/use-signed-avatars";
import {
  useVolunteerDirectory, useDepartments, activityMeta, ACTIVITY_ORDER, type ActivityRow,
} from "@/hooks/use-activity";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { VolunteerActions } from "@/components/volunteer-actions";
import { Download, Search, Users } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/volunteers/")({
  validateSearch: (s: Record<string, unknown>) => ({
    q: String(s.q ?? ""),
    status: String(s.status ?? "all"),
    dept: String(s.dept ?? "all"),
    sort: String(s.sort ?? "name"),
    dir: String(s.dir ?? "asc"),
    page: Number(s.page ?? 1) || 1,
  }),
  head: () => ({
    meta: [
      { title: "Volunteer Directory · NSS Portal" },
      { name: "description", content: "Searchable NSS volunteer directory with hours, attendance, activity status and quick actions." },
      { property: "og:title", content: "Volunteer Directory · NSS Portal" },
      { property: "og:description", content: "Hours, attendance, activity status and quick actions for every NSS volunteer." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VolunteerDirectory,
});

const PAGE_SIZE = 25;

const SORTS = [
  { value: "name", label: "Name" },
  { value: "hours", label: "Total hours" },
  { value: "events", label: "Events attended" },
  { value: "attendance", label: "Attendance %" },
  { value: "recent", label: "Recent events" },
  { value: "score", label: "Activity score" },
];

function csv(rows: Record<string, any>[]) {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
}

function download(name: string, content: string) {
  const blob = new Blob([content], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

function VolunteerDirectory() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { data: me } = useCurrentUser();
  const isAdmin = !!me?.isAdmin;

  const { data, isLoading, isError, error } = useVolunteerDirectory(
    { search: search.q, status: search.status, department: search.dept, sort: search.sort, dir: search.dir, page: search.page, pageSize: PAGE_SIZE },
    isAdmin,
  );
  const { data: depts } = useDepartments(isAdmin);
  const { data: avatarMap } = useSignedAvatars((data?.rows ?? []).map((r) => r.avatar_url));

  const set = (patch: Record<string, unknown>) =>
    navigate({ to: "/volunteers", search: (prev: any) => ({ ...prev, page: 1, ...patch }) });

  const exportCsv = async () => {
    try {
      const all: ActivityRow[] = [];
      for (let page = 0; page < 20; page++) {
        const { data: res, error: e } = await (supabase as any).rpc("volunteer_directory", {
          _search: search.q || null, _status: search.status, _department: search.dept,
          _sort: search.sort, _dir: search.dir, _limit: 200, _offset: page * 200,
        });
        if (e) throw e;
        const row = Array.isArray(res) ? res[0] : res;
        const chunk = (row?.rows ?? []) as ActivityRow[];
        all.push(...chunk);
        if (chunk.length < 200) break;
      }
      download(
        `volunteers-${search.status}.csv`,
        csv(all.map((r) => ({
          Name: r.full_name, "NSS ID": r.roll_number, Department: r.department, Year: r.year,
          "Community role": r.community_role, "Total hours": r.total_hours, "Current hours": r.current_hours,
          "Historical hours": r.historical_hours, "Events attended": r.total_events,
          "Attendance %": r.attendance_pct, "Recent events": r.recent_events,
          "Last attendance": r.last_attendance_at ? new Date(r.last_attendance_at).toLocaleDateString() : "",
          "Pending tasks": r.pending_tasks, "Completed tasks": r.completed_tasks,
          "Activity score": r.attention_score, Status: activityMeta(r.status).label,
        }))),
      );
    } catch (e: any) {
      toast.error(e.message ?? "Export failed");
    }
  };

  if (!isAdmin) {
    return <p className="text-sm text-muted-foreground">The volunteer directory is available to admins only.</p>;
  }

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="h-6 w-6 text-primary" />Volunteer Directory</h1>
          <p className="text-muted-foreground text-sm">
            {total} volunteer{total === 1 ? "" : "s"}
            {search.status !== "all" ? ` · ${activityMeta(search.status).label}` : ""}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={exportCsv}><Download className="h-4 w-4 mr-1" />Export CSV</Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={search.status === "all" ? "default" : "outline"} onClick={() => set({ status: "all" })}>All</Button>
        {ACTIVITY_ORDER.map((s) => (
          <Button key={s} size="sm" variant={search.status === s ? "default" : "outline"} onClick={() => set({ status: s })}>
            {activityMeta(s).label}
          </Button>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle>Volunteers</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="h-4 w-4 absolute left-2 top-2.5 text-muted-foreground" />
              <Input className="pl-8" placeholder="Search name, NSS ID, department, role…" defaultValue={search.q}
                onChange={(e) => set({ q: e.target.value })} />
            </div>
            <Select value={search.dept} onValueChange={(v) => set({ dept: v })}>
              <SelectTrigger><SelectValue placeholder="Department" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All departments</SelectItem>
                {(depts ?? []).map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={search.sort} onValueChange={(v) => set({ sort: v })}>
              <SelectTrigger><SelectValue placeholder="Sort by" /></SelectTrigger>
              <SelectContent>{SORTS.map((s) => <SelectItem key={s.value} value={s.value}>Sort: {s.label}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={search.dir} onValueChange={(v) => set({ dir: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="asc">Ascending</SelectItem>
                <SelectItem value="desc">Descending</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {isError && <p className="text-sm text-destructive">{(error as any)?.message ?? "Failed to load volunteers."}</p>}

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12"></TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>NSS ID</TableHead>
                  <TableHead>Dept / Year</TableHead>
                  <TableHead>Community role</TableHead>
                  <TableHead className="text-right">Hours</TableHead>
                  <TableHead className="text-right">Events</TableHead>
                  <TableHead className="text-right">Attendance</TableHead>
                  <TableHead>Last attended</TableHead>
                  <TableHead className="text-right">Score</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && <TableRow><TableCell colSpan={12}>Loading volunteers…</TableCell></TableRow>}
                {!isLoading && (data?.rows ?? []).length === 0 && (
                  <TableRow><TableCell colSpan={12} className="text-muted-foreground">No volunteers match these filters.</TableCell></TableRow>
                )}
                {(data?.rows ?? []).map((r) => {
                  const meta = activityMeta(r.status);
                  const src = resolveAvatar(r.avatar_url, avatarMap);
                  return (
                    <TableRow key={r.user_id}>
                      <TableCell>
                        <Avatar className="h-8 w-8">
                          {src && <AvatarImage src={src} alt={r.full_name || ""} />}
                          <AvatarFallback className="text-xs">{(r.full_name || "?").charAt(0).toUpperCase()}</AvatarFallback>
                        </Avatar>
                      </TableCell>
                      <TableCell className="font-medium">
                        <Link to="/volunteers/$id" search={{ tab: "profile" }} params={{ id: r.user_id }} className="hover:underline">
                          {r.full_name || "Unnamed"}
                        </Link>
                      </TableCell>
                      <TableCell>{r.roll_number || "—"}</TableCell>
                      <TableCell className="text-xs">{[r.department, r.year ? `Year ${r.year}` : null].filter(Boolean).join(" · ") || "—"}</TableCell>
                      <TableCell className="text-xs">{r.community_role || "—"}</TableCell>
                      <TableCell className="text-right font-semibold">{r.total_hours.toFixed(1)}</TableCell>
                      <TableCell className="text-right">{r.total_events}</TableCell>
                      <TableCell className="text-right">{r.attendance_pct}%</TableCell>
                      <TableCell className="text-xs">{r.last_attendance_at ? new Date(r.last_attendance_at).toLocaleDateString() : "Never"}</TableCell>
                      <TableCell className="text-right">{r.attention_score}</TableCell>
                      <TableCell>
                        <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded ${meta.className}`}>{meta.label}</span>
                        {r.pending_tasks > 0 && <Badge variant="outline" className="ml-1 text-xs">{r.pending_tasks} task{r.pending_tasks === 1 ? "" : "s"}</Badge>}
                      </TableCell>
                      <TableCell><VolunteerActions userId={r.user_id} name={r.full_name} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Page {search.page} of {pages}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={search.page <= 1}
                onClick={() => navigate({ to: "/volunteers", search: (p: any) => ({ ...p, page: Math.max(1, p.page - 1) }) })}>Previous</Button>
              <Button size="sm" variant="outline" disabled={search.page >= pages}
                onClick={() => navigate({ to: "/volunteers", search: (p: any) => ({ ...p, page: p.page + 1 }) })}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
