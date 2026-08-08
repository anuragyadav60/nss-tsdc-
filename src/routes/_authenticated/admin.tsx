import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useActivitySettings } from "@/hooks/use-activity";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useEffect } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Administration · NSS Portal" }] }),
  component: AdminPage,
});

function AdminPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: me, isLoading: isMeLoading } = useCurrentUser();
  const { data: users, isLoading: isUsersLoading } = useQuery({
    queryKey: ["admin-users"],
    enabled: !!me?.isSuperAdmin,
    queryFn: async () => {
      const [profiles, roles] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email, department").order("full_name"),
        supabase.from("user_roles").select("user_id, role"),
      ]);
      if (profiles.error) throw profiles.error;
      if (roles.error) throw roles.error;

      return (profiles.data ?? []).map(p => ({
        ...p,
        roles: (roles.data ?? []).filter(r=>r.user_id===p.id).map(r=>r.role),
      }));
    },
  });

  const setRole = useMutation({
    mutationFn: async ({ user_id, role, add }: { user_id: string; role: string; add: boolean }) => {
      if (add) {
        const { error } = await supabase.from("user_roles").insert({ user_id, role: role as any });
        if (error) throw error;
      } else {
        const { error } = await supabase.from("user_roles").delete().eq("user_id", user_id).eq("role", role as any);
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      toast.success("Role updated");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-users"] }),
        qc.invalidateQueries({ queryKey: ["current-user"] }),
      ]);
    },
    onError: (e:any)=>toast.error(e.message),
  });

  useEffect(() => {
    if (!isMeLoading && !me?.isSuperAdmin) {
      navigate({ to: "/dashboard", replace: true });
    }
  }, [isMeLoading, me?.isSuperAdmin, navigate]);

  if (isMeLoading) {
    return <p className="text-sm text-muted-foreground">Checking administrator access…</p>;
  }

  if (!me?.isSuperAdmin) {
    return <p className="text-sm text-muted-foreground">Redirecting to dashboard…</p>;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Administration</h1>
      <p className="text-muted-foreground text-sm">Manage user roles. Only Super Admins can grant Admin or Super Admin roles.</p>
      <ActivityThresholds />
      <Card>
        <CardHeader><CardTitle>Users & roles</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Department</TableHead><TableHead>Roles</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {isUsersLoading && <TableRow><TableCell colSpan={5}>Loading users…</TableCell></TableRow>}
              {(users ?? []).map(u => {
                const has = (r: string) => u.roles.includes(r as any);
                return (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">{u.full_name}</TableCell>
                    <TableCell className="text-xs">{u.email}</TableCell>
                    <TableCell>{u.department || "—"}</TableCell>
                    <TableCell className="space-x-1">{u.roles.map(r=><Badge key={r}>{r}</Badge>)}</TableCell>
                    <TableCell>
                      <div className="flex gap-1 flex-wrap">
                        <Button size="sm" variant={has("admin")?"secondary":"outline"} onClick={()=>setRole.mutate({ user_id: u.id, role: "admin", add: !has("admin") })}>{has("admin")?"Remove Admin":"Make Admin"}</Button>
                        <Button size="sm" variant={has("super_admin")?"secondary":"outline"} onClick={()=>setRole.mutate({ user_id: u.id, role: "super_admin", add: !has("super_admin") })}>{has("super_admin")?"Remove Super":"Make Super"}</Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function ActivityThresholds() {
  const qc = useQueryClient();
  const { data: settings } = useActivitySettings();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const val = (k: string) => draft[k] ?? String((settings as any)?.[k] ?? "");

  const save = useMutation({
    mutationFn: async () => {
      const payload: Record<string, number> = {};
      for (const k of FIELDS.map((f) => f.key)) payload[k] = Number(val(k));
      const { error } = await (supabase as any).from("activity_settings").update(payload).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Activity thresholds updated");
      qc.invalidateQueries({ queryKey: ["activity-settings"] });
      qc.invalidateQueries({ queryKey: ["volunteer-activity"] });
      qc.invalidateQueries({ queryKey: ["volunteer-activity-one"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (!settings) return null;
  return (
    <Card>
      <CardHeader><CardTitle>Volunteer activity thresholds</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Volunteers are classified from these thresholds only: Highly active when at least 3 of 4 “highly active” targets are
          met, Active at 3 of 4 “active” targets, Moderately active at 2 “moderate” targets, Needs attention when at least 2
          attention triggers fire, otherwise Inactive. Totals include historical NSS data.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {FIELDS.map((f) => (
            <div key={f.key}>
              <Label className="text-xs">{f.label}</Label>
              <Input type="number" step="any" value={val(f.key)} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Button onClick={() => save.mutate()} disabled={save.isPending}>Save thresholds</Button>
        </div>
      </CardContent>
    </Card>
  );
}

const FIELDS = [
  { key: "high_min_hours", label: "Highly active: min hours" },
  { key: "high_min_events", label: "Highly active: min events" },
  { key: "high_min_attendance", label: "Highly active: min attendance %" },
  { key: "high_min_recent", label: "Highly active: min recent events" },
  { key: "active_min_hours", label: "Active: min hours" },
  { key: "active_min_events", label: "Active: min events" },
  { key: "active_min_attendance", label: "Active: min attendance %" },
  { key: "active_min_recent", label: "Active: min recent events" },
  { key: "mod_min_hours", label: "Moderate: min hours" },
  { key: "mod_min_events", label: "Moderate: min events" },
  { key: "mod_min_attendance", label: "Moderate: min attendance %" },
  { key: "mod_min_recent", label: "Moderate: min recent events" },
  { key: "attn_min_hours", label: "Attention: hours below" },
  { key: "attn_min_attendance", label: "Attention: attendance % below" },
  { key: "attn_inactive_days", label: "Attention: days since last attendance" },
  { key: "recent_days", label: "Recent window (days)" },
] as const;