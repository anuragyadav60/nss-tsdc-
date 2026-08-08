import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useNssTotals, viewTotals } from "@/hooks/use-nss";
import { activityMeta } from "@/hooks/use-activity";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Trophy, Medal, Award } from "lucide-react";

export const Route = createFileRoute("/_authenticated/leaderboard")({
  head: () => ({
    meta: [
      { title: "Leaderboard · NSS Portal" },
      { name: "description", content: "NSS volunteer leaderboard ranked by merged current and historical hours, events and certificates." },
      { property: "og:title", content: "Leaderboard · NSS Portal" },
      { property: "og:description", content: "Volunteers ranked by merged current + historical NSS hours." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LeaderboardPage,
});

type SortKey = "hours" | "events" | "certificates" | "attendance" | "score";

function LeaderboardPage() {
  const { data: rows, isLoading } = useNssTotals();
  const [includeHistorical, setIncludeHistorical] = useState(true);
  const [sort, setSort] = useState<SortKey>("hours");

  const list = (rows ?? [])
    .map((r) => ({ row: r, v: viewTotals(r, includeHistorical) }))
    .sort((a, b) => {
      if (sort === "events") return b.v.events - a.v.events;
      if (sort === "certificates") return b.v.certificates - a.v.certificates;
      if (sort === "attendance") return b.v.attendancePct - a.v.attendancePct;
      if (sort === "score") return b.row.attention_score - a.row.attention_score;
      return b.v.hours - a.v.hours;
    })
    .slice(0, 50);

  const icon = (rank: number) =>
    rank === 0 ? <Trophy className="h-5 w-5 text-yellow-500" />
    : rank === 1 ? <Medal className="h-5 w-5 text-slate-400" />
    : rank === 2 ? <Award className="h-5 w-5 text-amber-600" />
    : <span className="text-sm font-semibold text-muted-foreground w-5 text-center">{rank + 1}</span>;

  return (
    <div className="space-y-4 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold">Volunteer Leaderboard</h1>
        <p className="text-sm text-muted-foreground">
          Ranked from the shared NSS calculation engine — merged current + historical records.
        </p>
      </div>

      <Card>
        <CardContent className="p-4 flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch id="hist" checked={includeHistorical} onCheckedChange={setIncludeHistorical} />
            <Label htmlFor="hist">Include historical records</Label>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="sort">Rank by</Label>
            <select id="sort" className="border rounded px-2 py-1.5 bg-background text-sm"
              value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="hours">Total hours</option>
              <option value="events">Events attended</option>
              <option value="certificates">Certificates</option>
              <option value="attendance">Attendance %</option>
              <option value="score">Activity score</option>
            </select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Top volunteers</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {!isLoading && list.length === 0 && <p className="text-sm text-muted-foreground">No data yet.</p>}
          {list.map(({ row: r, v }, i) => {
            const meta = activityMeta(r.status);
            return (
              <Link key={r.user_id} to="/volunteers/$id" params={{ id: r.user_id }} search={{ tab: "profile" }}
                className="flex items-center gap-3 p-3 rounded-md border bg-card hover:bg-accent transition">
                <div className="w-8 grid place-items-center">{icon(i)}</div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{r.full_name || "Unnamed"}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {[r.roll_number, r.department, r.community_role].filter(Boolean).join(" · ") || "—"}
                  </p>
                  <span className={`mt-1 inline-block text-xs font-semibold px-2 py-0.5 rounded ${meta.className}`}>{meta.label}</span>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold">{v.hours.toFixed(1)} <span className="text-xs font-normal text-muted-foreground">hrs</span></p>
                  <p className="text-xs text-muted-foreground">{v.events} events · {v.attendancePct}%</p>
                  <p className="text-xs text-muted-foreground">
                    {v.certificates} cert{v.certificates === 1 ? "" : "s"}
                    {includeHistorical && r.historical_hours > 0 ? ` · ${r.historical_hours.toFixed(1)} historical` : ""}
                  </p>
                  {sort === "score" && <Badge variant="outline" className="mt-1">score {r.attention_score}</Badge>}
                </div>
              </Link>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
