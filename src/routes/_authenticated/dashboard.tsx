import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useVolunteerActivity, useMyActivity, activityMeta, ACTIVITY_ORDER } from "@/hooks/use-activity";
import { useNssTotals, useNssTotal } from "@/hooks/use-nss";
import { useAllManagedEvents } from "@/hooks/use-event-managers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { VolunteerActions } from "@/components/volunteer-actions";
import {
  CalendarDays, Clock, Award, CheckCircle2, UserRound, Radio, Megaphone, AlertTriangle,
  Pin, Activity, CheckSquare, ClipboardCheck, History, TrendingUp, CalendarCheck, ShieldCheck,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard · NSS Portal" },
      { name: "description", content: "NSS portal dashboard — hours, events, notices, pending approvals and volunteer activity at a glance." },
      { property: "og:title", content: "Dashboard · NSS Portal" },
      { property: "og:description", content: "Hours, events, notices, pending approvals and volunteer activity at a glance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

const DIR_SEARCH = { q: "", status: "all", dept: "all", sort: "name", dir: "asc", page: 1 };

function Dashboard() {
  const { data: me } = useCurrentUser();
  const isAdmin = !!me?.isAdmin;
  const { data: activity } = useVolunteerActivity(isAdmin);
  const { data: myActivity } = useMyActivity(isAdmin ? undefined : me?.id);
  // Shared NSS calculation engine — no local hour/event/certificate maths on this page.
  const { data: nssAll } = useNssTotals(isAdmin);
  const { data: nssMe } = useNssTotal(isAdmin ? null : me?.id);
  const { data: managedAll } = useAllManagedEvents(isAdmin);

  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats", me?.id, isAdmin],
    enabled: !!me,
    queryFn: async () => {
      const now = new Date();
      const nowIso = now.toISOString();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const eventCols = "id, title, start_at, end_at, status, completed_manually";

      const [ongoing, upcoming, completed, notices, todayAtt, monthHours, monthEvents, pendingTasks] = await Promise.all([
        supabase.from("events").select(eventCols).eq("status", "ongoing").eq("completed_manually", false).order("end_at").limit(5),
        supabase.from("events").select(eventCols).eq("status", "upcoming").eq("completed_manually", false).gte("start_at", nowIso).order("start_at").limit(5),
        supabase.from("events").select(eventCols).eq("status", "completed").order("end_at", { ascending: false }).limit(5),
        supabase.from("notices").select("id, title, created_at, is_pinned, priority").limit(30),
        isAdmin
          ? supabase.from("attendance").select("id", { count: "exact", head: true }).gte("marked_at", startOfToday)
          : supabase.from("attendance").select("id", { count: "exact", head: true }).eq("user_id", me!.id).gte("marked_at", startOfToday),
        isAdmin
          ? supabase.from("hours_log").select("hours").gte("awarded_at", startOfMonth)
          : supabase.from("hours_log").select("hours").eq("user_id", me!.id).gte("awarded_at", startOfMonth),
        supabase.from("events").select("id", { count: "exact", head: true }).gte("start_at", startOfMonth),
        isAdmin
          ? supabase.from("tasks").select("id, title, assigned_to, completion_requested_at").eq("status", "completion_requested").order("completion_requested_at", { ascending: true }).limit(5)
          : supabase.from("tasks").select("id, title, assigned_to, completion_requested_at").eq("assigned_to", me!.id).in("status", ["pending", "in_progress", "changes_requested"]).limit(5),
      ]);

      const sortedNotices = (notices.data ?? []).slice().sort((a: any, b: any) => {
        const rank: Record<string, number> = { urgent: 0, important: 1, normal: 2 };
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        const pa = rank[a.priority] ?? 3, pb = rank[b.priority] ?? 3;
        if (pa !== pb) return pa - pb;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });

      return {
        ongoing: ongoing.data ?? [],
        upcoming: upcoming.data ?? [],
        completed: completed.data ?? [],
        notices: sortedNotices.slice(0, 5),
        urgent: sortedNotices.filter((n: any) => n.priority === "urgent").slice(0, 5),
        todayAttendance: todayAtt.count ?? 0,
        monthHours: (monthHours.data ?? []).reduce((s: number, r: any) => s + Number(r.hours), 0),
        monthEvents: monthEvents.count ?? 0,
        pendingTasks: pendingTasks.data ?? [],
      };
    },
  });

  if (!stats) return <p className="text-muted-foreground">Loading…</p>;

  const merged = isAdmin
    ? {
        totalHours: (nssAll ?? []).reduce((s, r) => s + r.total_hours, 0),
        attended: (nssAll ?? []).reduce((s, r) => s + r.total_events, 0),
        certs: (nssAll ?? []).reduce((s, r) => s + r.total_certificates, 0),
      }
    : {
        totalHours: nssMe?.total_hours ?? 0,
        attended: nssMe?.total_events ?? 0,
        certs: nssMe?.total_certificates ?? 0,
      };
  const admin = isAdmin;

  const counts = Object.fromEntries(
    ACTIVITY_ORDER.map((s) => [s, (activity ?? []).filter((a) => a.status === s).length]),
  ) as Record<string, number>;

  const attention = (activity ?? [])
    .filter((a) => a.status === "needs_attention" || a.status === "inactive")
    .slice()
    .sort((a, b) => b.attention_score - a.attention_score)
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">Hello, {me?.profile?.full_name?.split(" ")[0] ?? "Volunteer"}</h1>
        <p className="text-muted-foreground">Welcome to the NSS Management Portal.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <Stat icon={Clock} label="Total NSS Hours" value={merged.totalHours.toFixed(admin ? 0 : 1)} to="/hours" />
        <Stat icon={CheckCircle2} label="Events Attended" value={merged.attended} to="/attendance" />
        <Stat icon={Radio} label="Ongoing Events" value={stats.ongoing.length} accent={stats.ongoing.length > 0} to="/events" />
        <Stat icon={CalendarDays} label="Upcoming Events" value={stats.upcoming.length} to="/events" />
        <Stat icon={Award} label="Certificates Earned" value={merged.certs} to="/certificates" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={CalendarCheck} label="Today's Attendance" value={stats.todayAttendance} to="/attendance" />
        <Stat icon={TrendingUp} label="Hours This Month" value={stats.monthHours.toFixed(1)} to="/hours" />
        <Stat icon={CalendarDays} label="Events This Month" value={stats.monthEvents} to="/events" />
        <Stat icon={CheckSquare} label={admin ? "Pending Task Requests" : "My Open Tasks"}
          value={stats.pendingTasks.length} accent={stats.pendingTasks.length > 0} to="/tasks" />
      </div>

      {isAdmin ? (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Activity className="h-5 w-5 text-primary" />Volunteer activity</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {ACTIVITY_ORDER.map((s) => {
              const meta = activityMeta(s);
              return (
                <Link key={s} to="/volunteers" search={{ ...DIR_SEARCH, status: s }}
                  className="rounded-lg border p-4 hover:bg-accent transition block">
                  <p className="text-2xl font-bold">{counts[s] ?? 0}</p>
                  <span className={`mt-1 inline-block text-xs font-semibold px-2 py-0.5 rounded ${meta.className}`}>{meta.label}</span>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      ) : myActivity ? (
        <Card>
          <CardContent className="p-5 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-primary/10 text-primary grid place-items-center"><Activity className="h-6 w-6" /></div>
              <div>
                <p className="text-xs text-muted-foreground">My activity status</p>
                <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded ${activityMeta(myActivity.status).className}`}>
                  {activityMeta(myActivity.status).label}
                </span>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              {myActivity.total_hours.toFixed(1)} total hours (incl. {myActivity.historical_hours.toFixed(1)} historical) ·
              {" "}{myActivity.total_events} events · {myActivity.attendance_pct}% attendance ·
              {" "}{myActivity.pending_tasks} pending task{myActivity.pending_tasks === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <EventsCard title="Live ongoing events" icon={Radio} accent items={stats.ongoing} emptyText="Nothing running right now." kind="ongoing" />
        <EventsCard title="Upcoming events" icon={CalendarDays} items={stats.upcoming} emptyText="No upcoming events." kind="upcoming" />
        <EventsCard title="Recently completed" icon={History} items={stats.completed} emptyText="No completed events yet." kind="completed" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><CheckSquare className="h-5 w-5 text-primary" />
              {admin ? "Pending task approvals" : "My open tasks"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {stats.pendingTasks.length === 0 && <p className="text-sm text-muted-foreground">Nothing waiting.</p>}
            {stats.pendingTasks.map((t: any) => (
              <Link key={t.id} to="/tasks/$id" params={{ id: t.id }}
                className="flex justify-between items-center gap-3 p-2 rounded hover:bg-accent transition">
                <span className="truncate">{t.title}</span>
                <span className="text-xs text-muted-foreground shrink-0">
                  {t.completion_requested_at ? new Date(t.completion_requested_at).toLocaleDateString() : "open"}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className={stats.urgent.length > 0 ? "border-destructive/60 border-l-4" : ""}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-destructive" />Urgent notices
              {stats.urgent.length > 0 && <Badge variant="destructive">{stats.urgent.length}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {stats.urgent.length === 0 && <p className="text-sm text-muted-foreground">No urgent notices.</p>}
            {stats.urgent.map((n: any) => (
              <Link key={n.id} to="/notices/$id" params={{ id: n.id }}
                className="flex justify-between items-center gap-3 p-2 rounded hover:bg-accent transition">
                <span className="truncate">{n.title}</span>
                <span className="text-xs text-muted-foreground shrink-0">{new Date(n.created_at).toLocaleDateString()}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      {isAdmin && (
        <Card className={attention.length > 0 ? "border-destructive/60 border-l-4" : ""}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />Volunteers needing attention
              {attention.length > 0 && <Badge variant="destructive">{attention.length}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {attention.length === 0 && <p className="text-sm text-muted-foreground">Everyone is participating well.</p>}
            {attention.map((a) => (
              <div key={a.user_id} className="flex flex-wrap justify-between items-center gap-2 p-2 rounded border">
                <Link to="/volunteers/$id" params={{ id: a.user_id }} search={{ tab: "profile" }} className="min-w-0 hover:underline">
                  <p className="font-medium truncate">{a.full_name || "Unnamed"}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {[a.roll_number, a.department, a.community_role].filter(Boolean).join(" · ") || "—"}
                  </p>
                </Link>
                <div className="flex items-center gap-2">
                  <div className="text-xs text-right">
                    <span className={`inline-block font-semibold px-2 py-0.5 rounded ${activityMeta(a.status).className}`}>
                      {activityMeta(a.status).label}
                    </span>
                    <p className="text-muted-foreground mt-1">
                      {a.total_hours.toFixed(1)} hrs · {a.total_events} events · {a.attendance_pct}% · {a.recent_events} recent ·
                      {" "}{a.last_attendance_at ? new Date(a.last_attendance_at).toLocaleDateString() : "never attended"}
                    </p>
                  </div>
                  <VolunteerActions userId={a.user_id} name={a.full_name} />
                </div>
              </div>
            ))}
            {attention.length > 0 && (
              <Link to="/volunteers" search={{ ...DIR_SEARCH, status: "needs_attention" }}
                className="inline-block text-sm text-primary hover:underline pt-2">View all in directory →</Link>
            )}
          </CardContent>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Managed events</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3">
            {([["upcoming", "Upcoming"], ["ongoing", "Ongoing"], ["completed", "Completed"]] as const).map(([key, label]) => {
              const items = (managedAll ?? []).filter((m: any) => m.event?.status === key);
              return (
                <div key={key} className="space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground">{label} · {items.length}</p>
                  {items.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
                  {items.slice(0, 5).map((m: any) => (
                    <Link key={m.id} to="/events/$id" params={{ id: m.event?.id }}
                      className="block p-2 rounded border hover:bg-accent transition">
                      <p className="text-sm font-medium truncate">{m.event?.title ?? "Event"}</p>
                      <p className="text-xs text-muted-foreground">
                        {m.event?.start_at ? new Date(m.event.start_at).toLocaleDateString() : ""}
                      </p>
                    </Link>
                  ))}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Megaphone className="h-5 w-5 text-primary" />Latest notices</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {stats.notices.length === 0 && <p className="text-muted-foreground text-sm">No notices yet.</p>}
          {stats.notices.map((n: any) => (
            <Link key={n.id} to="/notices/$id" params={{ id: n.id }}
              className={"flex justify-between items-center gap-3 p-2 rounded hover:bg-accent transition " +
                (n.priority === "urgent" ? "border-l-4 border-destructive pl-3" : n.priority === "important" ? "border-l-4 border-primary/60 pl-3" : "")}>
              <span className="truncate flex items-center gap-2 min-w-0">
                {n.is_pinned && <Pin className="h-3 w-3 text-primary shrink-0" />}
                {n.priority === "urgent" && <AlertTriangle className="h-3 w-3 text-destructive shrink-0" />}
                <span className="truncate">{n.title}</span>
              </span>
              <span className="text-xs text-muted-foreground shrink-0">{new Date(n.created_at).toLocaleDateString()}</span>
            </Link>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Quick actions</CardTitle></CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <QuickAction to="/events" icon={CalendarDays} label="Browse events" />
          <QuickAction to="/attendance" icon={ClipboardCheck} label="View attendance" />
          <QuickAction to="/certificates" icon={Award} label="Certificates" />
          {isAdmin
            ? <QuickAction to="/reports" icon={Activity} label="Analytics" />
            : <QuickAction to="/profile" icon={UserRound} label="Update profile" />}
        </CardContent>
      </Card>
    </div>
  );
}

function EventsCard({ title, icon: Icon, items, emptyText, accent, kind }: any) {
  return (
    <Card className={accent && items.length > 0 ? "border-primary/60 border-l-4" : ""}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Icon className="h-5 w-5 text-primary" />{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {items.length === 0 && <p className="text-muted-foreground text-sm">{emptyText}</p>}
        {items.map((e: any) => {
          const d = new Date(e.start_at);
          return (
            <Link key={e.id} to="/events/$id" params={{ id: e.id }}
              className="flex justify-between items-center gap-3 p-2 rounded hover:bg-accent transition">
              <div className="min-w-0">
                <p className="font-medium truncate">{e.title}</p>
                <p className="text-xs text-muted-foreground">{d.toLocaleDateString()} · {d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
              </div>
              <Badge variant={kind === "ongoing" ? "default" : "outline"} className="shrink-0 capitalize">{kind}</Badge>
            </Link>
          );
        })}
      </CardContent>
    </Card>
  );
}

function QuickAction({ to, icon: Icon, label }: any) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-md border p-3 text-sm font-medium hover:bg-accent transition">
      <Icon className="h-4 w-4 text-primary" />{label}
    </Link>
  );
}

function Stat({ icon: Icon, label, value, accent, to }: any) {
  const inner = (
    <CardContent className="p-5 flex items-center gap-4">
      <div className="h-12 w-12 rounded-full bg-primary/10 text-primary grid place-items-center"><Icon className="h-6 w-6" /></div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold">{value}</p>
      </div>
    </CardContent>
  );
  const cls = `${accent ? "border-primary/60 border-l-4 " : ""}${to ? "hover:bg-accent transition" : ""}`;
  if (!to) return <Card className={cls}>{inner}</Card>;
  return <Link to={to} className="block"><Card className={cls}>{inner}</Card></Link>;
}
