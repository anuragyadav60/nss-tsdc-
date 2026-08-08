import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useMyActivity, activityMeta } from "@/hooks/use-activity";
import { useNssTotal } from "@/hooks/use-nss";
import { useSignedAvatars, resolveAvatar } from "@/hooks/use-signed-avatars";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VolunteerActions } from "@/components/volunteer-actions";
import { useManagedEvents, useEventManagerStats, useManagerTimeline } from "@/hooks/use-event-managers";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowLeft, Clock, CheckCircle2, Award, CheckSquare, Activity, Printer, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/_authenticated/volunteers/$id")({
  validateSearch: (s: Record<string, unknown>) => ({ tab: String(s.tab ?? "profile") }),
  head: () => ({
    meta: [
      { title: "Volunteer profile · NSS Portal" },
      { name: "description", content: "Complete NSS volunteer record — hours, attendance, events, certificates, tasks and activity trend." },
      { property: "og:title", content: "Volunteer profile · NSS Portal" },
      { property: "og:description", content: "Hours, attendance, events, certificates, tasks and activity trend for an NSS volunteer." },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  errorComponent: ({ error }) => <p role="alert" className="text-sm text-destructive">{error.message}</p>,
  notFoundComponent: () => <p className="text-sm text-muted-foreground">Volunteer not found.</p>,
  component: VolunteerDetail,
});

function monthKey(d: string) {
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function VolunteerDetail() {
  const { id } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: me } = useCurrentUser();
  const isAdmin = !!me?.isAdmin;
  const canView = isAdmin || me?.id === id;

  const { data: activity } = useMyActivity(canView ? id : undefined);
  // Shared NSS calculation engine — merged current + historical totals.
  const { data: nss } = useNssTotal(canView ? id : undefined);

  const { data, isLoading } = useQuery({
    queryKey: ["volunteer-detail", id],
    enabled: canView,
    queryFn: async () => {
      const [profile, attendance, hours, certs, historical, tasks, regs] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
        supabase.from("attendance").select("id, status, hours, marked_at, note, event:events(id, title, start_at, event_type)").eq("user_id", id).order("marked_at", { ascending: false }),
        supabase.from("hours_log").select("id, hours, reason, awarded_at, event_id").eq("user_id", id).order("awarded_at", { ascending: false }),
        supabase.from("certificates").select("id, title, total_hours, academic_year, verification_code, issued_at").eq("user_id", id).order("issued_at", { ascending: false }),
        supabase.from("historical_nss_records").select("id, session_label, hours, events_count, attended_count, certificates_count, remarks").eq("user_id", id),
        supabase.from("task_assignments").select("id, status, created_at, completed_at, task:tasks(id, title, priority, due_date)").eq("user_id", id).order("created_at", { ascending: false }),
        supabase.from("event_registrations").select("id, registered_at, event:events(id, title, start_at, status)").eq("user_id", id).order("registered_at", { ascending: false }),
      ]);
      for (const r of [profile, attendance, hours, certs, historical, tasks, regs]) if (r.error) throw r.error;
      return {
        profile: profile.data,
        attendance: attendance.data ?? [],
        hours: hours.data ?? [],
        certs: certs.data ?? [],
        historical: historical.data ?? [],
        tasks: (tasks.data ?? []).map((a: any) => ({
          id: a.task?.id ?? a.id,
          title: a.task?.title ?? "Task",
          priority: a.task?.priority ?? "normal",
          due_date: a.task?.due_date ?? null,
          status: a.status,
          created_at: a.created_at,
          completed_at: a.completed_at,
        })),
        regs: regs.data ?? [],
      };
    },
  });

  const { data: avatarMap } = useSignedAvatars([data?.profile?.avatar_url]);
  const { data: managed } = useManagedEvents(canView ? id : null);
  const { data: mgrStats } = useEventManagerStats(canView ? id : null, canView);
  const { data: mgrTimeline } = useManagerTimeline({ userId: canView ? id : null });
  const ms = mgrStats?.[0];

  if (!canView) return <p className="text-sm text-muted-foreground">You can only view your own record.</p>;
  if (isLoading || !data) return <p className="text-muted-foreground">Loading volunteer record…</p>;

  const p: any = data.profile;
  const meta = activityMeta(nss?.status ?? activity?.status);
  const src = resolveAvatar(p?.avatar_url, avatarMap);

  const trendMap = new Map<string, number>();
  for (const h of data.hours) {
    const k = monthKey(h.awarded_at);
    trendMap.set(k, (trendMap.get(k) ?? 0) + Number(h.hours));
  }
  const trend = Array.from(trendMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([month, hrs]) => ({ month, hours: Number(hrs.toFixed(1)) }));

  const pendingTasks = data.tasks.filter((t: any) => t.status !== "completed");
  const doneTasks = data.tasks.filter((t: any) => t.status === "completed");

  const timeline = [
    ...data.attendance.map((a: any) => ({ at: a.marked_at, kind: "Attendance", text: `${a.status} · ${a.event?.title ?? "Event"} (${Number(a.hours).toFixed(1)} hrs)` })),
    ...data.certs.map((c: any) => ({ at: c.issued_at, kind: "Certificate", text: c.title })),
    ...data.tasks.map((t: any) => ({ at: t.created_at, kind: "Task", text: `${t.title} — ${t.status.replace(/_/g, " ")}` })),
    ...data.regs.map((r: any) => ({ at: r.registered_at, kind: "Registration", text: r.event?.title ?? "Event" })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 40);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild size="sm" variant="ghost">
          <Link to="/volunteers" search={{ q: "", status: "all", dept: "all", sort: "name", dir: "asc", page: 1 }}>
            <ArrowLeft className="h-4 w-4 mr-1" />Directory
          </Link>
        </Button>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4 mr-1" />Print report</Button>
          {isAdmin && <VolunteerActions userId={id} name={p?.full_name ?? null} />}
        </div>
      </div>

      <Card>
        <CardContent className="p-5 flex flex-wrap items-center gap-4">
          <Avatar className="h-16 w-16">
            {src && <AvatarImage src={src} alt={p?.full_name || ""} />}
            <AvatarFallback>{(p?.full_name || "?").charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold truncate">{p?.full_name || "Unnamed"}</h1>
            <p className="text-sm text-muted-foreground">
              {[p?.roll_number, p?.department, p?.year ? `Year ${p.year}` : null, p?.email].filter(Boolean).join(" · ")}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded ${meta.className}`}>{meta.label}</span>
              {activity?.community_role && <Badge variant="secondary">{activity.community_role}</Badge>}
              {p?.is_alumni && <Badge variant="outline">Alumni</Badge>}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Stat icon={Clock} label="Total hours" value={(nss?.total_hours ?? 0).toFixed(1)}
          sub={`${(nss?.current_hours ?? 0).toFixed(1)} current · ${(nss?.historical_hours ?? 0).toFixed(1)} historical`} />
        <Stat icon={Clock} label="Attendance / manual hours"
          value={`${(nss?.attendance_hours ?? 0).toFixed(1)} / ${(nss?.manual_hours ?? 0).toFixed(1)}`} />
        <Stat icon={CheckCircle2} label="Events attended" value={nss?.total_events ?? 0}
          sub={`${nss?.current_events ?? 0} current · ${nss?.historical_events ?? 0} historical`} />
        <Stat icon={Activity} label="Attendance %" value={`${nss?.attendance_pct ?? 0}%`}
          sub={`${nss?.registered_events ?? 0} registered`} />
        <Stat icon={CheckSquare} label="Tasks"
          value={`${nss?.pending_tasks ?? pendingTasks.length} / ${nss?.completed_tasks ?? doneTasks.length}`}
          sub="pending / completed" />
        <Stat icon={Award} label="Certificates" value={nss?.total_certificates ?? data.certs.length}
          sub={`${nss?.current_certificates ?? 0} current · ${nss?.historical_certificates ?? 0} historical`} />
      </div>

      <Card>
        <CardHeader><CardTitle>Activity trend — hours per month</CardTitle></CardHeader>
        <CardContent className="h-64">
          {trend.length === 0 ? <p className="text-sm text-muted-foreground">No hours recorded yet.</p> : (
            <ResponsiveContainer>
              <BarChart data={trend}>
                <XAxis dataKey="month" /><YAxis allowDecimals={false} /><Tooltip />
                <Bar dataKey="hours" fill="oklch(0.42 0.18 260)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={(v) => navigate({ search: { tab: v } })}>
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="events">Events</TabsTrigger>
          <TabsTrigger value="hours">Hours</TabsTrigger>
          <TabsTrigger value="historical">Historical</TabsTrigger>
          <TabsTrigger value="certificates">Certificates</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="managed">Events managed</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card><CardContent className="p-5 grid gap-3 sm:grid-cols-2">
            {[
              ["Full name", p?.full_name], ["NSS ID / Roll no", p?.roll_number], ["Email", p?.email],
              ["Phone", p?.phone], ["Department", p?.department], ["Year", p?.year],
              ["Gender", p?.gender], ["Blood group", p?.blood_group],
              ["Community role", nss?.community_role ?? activity?.community_role], ["Joined", p?.joined_at ? new Date(p.joined_at).toLocaleDateString() : null],
              ["Last attendance", nss?.last_attendance_at ? new Date(nss.last_attendance_at).toLocaleString() : "Never"],
              ["Activity score", nss?.attention_score ?? activity?.attention_score],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="font-medium">{value === null || value === undefined || value === "" ? "—" : String(value)}</p>
              </div>
            ))}
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="timeline">
          <Card><CardContent className="p-5 space-y-2">
            {timeline.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
            {timeline.map((t, i) => (
              <div key={i} className="flex gap-3 items-start border-l-2 border-primary/40 pl-3 py-1">
                <div className="min-w-0">
                  <p className="text-sm"><span className="font-semibold">{t.kind}</span> — {t.text}</p>
                  <p className="text-xs text-muted-foreground">{new Date(t.at).toLocaleString()}</p>
                </div>
              </div>
            ))}
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="attendance">
          <ListCard
            empty="No attendance records."
            rows={data.attendance.map((a: any) => ({
              key: a.id,
              main: a.event?.title ?? "Event",
              sub: `${new Date(a.marked_at).toLocaleString()}${a.note ? ` · ${a.note}` : ""}`,
              right: <span className="capitalize">{a.status} · {Number(a.hours).toFixed(1)} hrs</span>,
            }))}
          />
        </TabsContent>

        <TabsContent value="events">
          <ListCard
            empty="No event registrations."
            rows={data.regs.map((r: any) => ({
              key: r.id,
              main: r.event?.title ?? "Event",
              sub: r.event?.start_at ? new Date(r.event.start_at).toLocaleString() : "",
              right: <Badge variant="outline" className="capitalize">{r.event?.status ?? "—"}</Badge>,
            }))}
          />
        </TabsContent>

        <TabsContent value="hours">
          <ListCard
            empty="No hours awarded yet."
            rows={data.hours.map((h: any) => ({
              key: h.id, main: h.reason, sub: new Date(h.awarded_at).toLocaleString(),
              right: <span className="font-semibold">{Number(h.hours).toFixed(1)} hrs</span>,
            }))}
          />
        </TabsContent>

        <TabsContent value="historical">
          <ListCard
            empty="No historical NSS records imported."
            rows={data.historical.map((h: any) => ({
              key: h.id, main: h.session_label || "Previous session",
              sub: `${h.attended_count}/${h.events_count} events · ${h.certificates_count} certificates${h.remarks ? ` · ${h.remarks}` : ""}`,
              right: <span className="font-semibold">{Number(h.hours).toFixed(1)} hrs</span>,
            }))}
          />
        </TabsContent>

        <TabsContent value="certificates">
          <ListCard
            empty="No certificates issued."
            rows={data.certs.map((c: any) => ({
              key: c.id, main: c.title,
              sub: `${new Date(c.issued_at).toLocaleDateString()} · ${c.academic_year ?? "—"} · code ${c.verification_code}`,
              right: <span className="font-semibold">{Number(c.total_hours).toFixed(1)} hrs</span>,
            }))}
          />
        </TabsContent>

        <TabsContent value="tasks">
          <Card>
            <CardHeader><CardTitle>{pendingTasks.length} pending · {doneTasks.length} completed</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {data.tasks.length === 0 && <p className="text-sm text-muted-foreground">No tasks assigned.</p>}
              {data.tasks.map((t: any) => (
                <Link key={t.id} to="/tasks/$id" params={{ id: t.id }}
                  className="flex flex-wrap justify-between gap-2 p-2 rounded border hover:bg-accent transition">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{t.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {t.due_date ? `Due ${new Date(t.due_date).toLocaleDateString()}` : "No due date"} · {t.priority}
                    </p>
                  </div>
                  <Badge variant={t.status === "completed" ? "default" : "outline"} className="capitalize">{t.status.replace(/_/g, " ")}</Badge>
                </Link>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="managed" className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Stat icon={ShieldCheck} label="Events managed" value={ms?.total_events ?? 0}
              sub={`${ms?.upcoming_events ?? 0} upcoming · ${ms?.ongoing_events ?? 0} ongoing · ${ms?.completed_events ?? 0} completed`} />
            <Stat icon={Activity} label="Avg attendance" value={`${ms?.avg_attendance ?? 0}%`} />
            <Stat icon={Clock} label="Hours generated" value={(ms?.hours_generated ?? 0).toFixed(1)} />
            <Stat icon={Award} label="Certificates generated" value={ms?.certificates_generated ?? 0} />
            <Stat icon={CheckCircle2} label="Feedback score" value={(ms?.feedback_score ?? 0).toFixed(2)} sub="out of 5" />
            <Stat icon={CheckSquare} label="Completion rate" value={`${ms?.completion_rate ?? 0}%`} />
          </div>

          <Card>
            <CardHeader><CardTitle>Managed events</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {(managed ?? []).length === 0 && <p className="text-sm text-muted-foreground">Not managing any events yet.</p>}
              {(managed ?? []).map((m: any) => (
                <Link key={m.id} to="/events/$id" params={{ id: m.event?.id }}
                  className="flex flex-wrap justify-between items-center gap-2 p-2 rounded border hover:bg-accent transition">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{m.event?.title ?? "Event"}</p>
                    <p className="text-xs text-muted-foreground">
                      {m.event?.start_at ? new Date(m.event.start_at).toLocaleString() : ""} · assigned {new Date(m.assigned_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant="outline" className="capitalize">{m.event?.status ?? "—"}</Badge>
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Manager timeline</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              {(mgrTimeline ?? []).length === 0 && <p className="text-sm text-muted-foreground">No manager activity yet.</p>}
              {(mgrTimeline ?? []).map((t: any) => (
                <div key={t.id} className="border-l-2 border-primary/40 pl-3 py-0.5">
                  <p className="text-sm">
                    <span className="font-semibold capitalize">{String(t.event_type).replace(/_/g, " ")}</span>
                    {t.event?.title ? ` — ${t.event.title}` : ""}
                    {t.note ? ` · ${t.note}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleString()}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ListCard({ rows, empty }: { rows: { key: string; main: string; sub: string; right: any }[]; empty: string }) {
  return (
    <Card><CardContent className="p-5 space-y-2">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
      {rows.map((r) => (
        <div key={r.key} className="flex flex-wrap justify-between items-center gap-2 p-2 rounded border">
          <div className="min-w-0">
            <p className="font-medium truncate">{r.main}</p>
            <p className="text-xs text-muted-foreground">{r.sub}</p>
          </div>
          <div className="text-sm">{r.right}</div>
        </div>
      ))}
    </CardContent></Card>
  );
}

function Stat({ icon: Icon, label, value, sub }: any) {
  return (
    <Card><CardContent className="p-4 flex items-center gap-3">
      <div className="h-10 w-10 rounded-full bg-primary/10 text-primary grid place-items-center"><Icon className="h-5 w-5" /></div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold">{value}</p>
        {sub && <p className="text-[11px] text-muted-foreground truncate">{sub}</p>}
      </div>
    </CardContent></Card>
  );
}
