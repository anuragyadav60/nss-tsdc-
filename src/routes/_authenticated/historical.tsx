import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { invalidateNss } from "@/hooks/use-nss";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useMyActivity, useVolunteerActivity } from "@/hooks/use-activity";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { History, Plus, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/historical")({
  head: () => ({
    meta: [
      { title: "Historical NSS Data · NSS Portal" },
      { name: "description", content: "Import and review NSS hours, events, attendance and certificates recorded before the portal existed." },
      { property: "og:title", content: "Historical NSS Data · NSS Portal" },
      { property: "og:description", content: "Previous-session NSS records combined with current portal data." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HistoricalPage,
});

type Rec = {
  id: string;
  user_id: string;
  session_label: string | null;
  hours: number;
  events_count: number;
  attended_count: number;
  certificates_count: number;
  remarks: string | null;
  imported_by: string | null;
  imported_at: string;
};

function HistoricalPage() {
  const { data: me } = useCurrentUser();
  const canManage = !!me?.isAdmin;
  const [search, setSearch] = useState("");

  const { data: records, isLoading } = useQuery({
    queryKey: ["historical-records"],
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("historical_nss_records")
        .select("*")
        .order("imported_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Rec[];
    },
  });

  const ids = useMemo(() => {
    const set = new Set<string>();
    for (const r of records ?? []) { set.add(r.user_id); if (r.imported_by) set.add(r.imported_by); }
    return Array.from(set);
  }, [records]);

  const { data: profiles } = useQuery({
    queryKey: ["historical-profiles", ids.join("|")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, roll_number, department").in("id", ids);
      if (error) throw error;
      return data ?? [];
    },
  });
  const nameOf = (id: string | null) => (id ? (profiles ?? []).find((p: any) => p.id === id)?.full_name ?? "—" : "—");

  const { data: allActivity } = useVolunteerActivity(canManage);
  const { data: myActivity } = useMyActivity(canManage ? undefined : me?.id);

  const filtered = useMemo(() => {
    const rows = records ?? [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) =>
      [nameOf(r.user_id), r.session_label ?? "", r.remarks ?? ""].some((v) => v.toLowerCase().includes(q)),
    );
  }, [records, search, profiles]);

  const totals = useMemo(() => {
    const list = canManage ? (allActivity ?? []) : myActivity ? [myActivity] : [];
    return list.reduce(
      (a, r) => ({
        historical: a.historical + Number(r.historical_hours || 0),
        current: a.current + Number(r.current_hours || 0),
        total: a.total + Number(r.total_hours || 0),
      }),
      { historical: 0, current: 0, total: 0 },
    );
  }, [canManage, allActivity, myActivity]);

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("historical_nss_records").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Record deleted"); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  const qc = useQueryClient();
  function invalidate() {
    qc.invalidateQueries({ queryKey: ["historical-records"] });
    invalidateNss(qc);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
            <History className="h-7 w-7 text-primary" /> Historical NSS Data
          </h1>
          <p className="text-muted-foreground">Pre-portal records combined with current portal data.</p>
        </div>
        {canManage && <ImportDialog onDone={invalidate} meId={me!.id} />}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Historical hours" value={totals.historical.toFixed(1)} />
        <Stat label="Current portal hours" value={totals.current.toFixed(1)} />
        <Stat label="Total NSS record" value={totals.total.toFixed(1)} accent />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Imported records</CardTitle>
          <Input className="max-w-sm mt-3" placeholder="Search volunteer, session or remarks…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Volunteer</TableHead><TableHead>Session</TableHead><TableHead>Hours</TableHead>
                <TableHead>Events</TableHead><TableHead>Attended</TableHead><TableHead>Certificates</TableHead>
                <TableHead>Remarks</TableHead><TableHead>Imported by</TableHead><TableHead>Imported</TableHead>
                {canManage && <TableHead></TableHead>}
              </TableRow></TableHeader>
              <TableBody>
                {isLoading && <TableRow><TableCell colSpan={10}>Loading…</TableCell></TableRow>}
                {!isLoading && filtered.length === 0 && (
                  <TableRow><TableCell colSpan={10} className="text-center text-muted-foreground">No historical records yet.</TableCell></TableRow>
                )}
                {filtered.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{nameOf(r.user_id)}</TableCell>
                    <TableCell>{r.session_label || "—"}</TableCell>
                    <TableCell>{Number(r.hours).toFixed(1)}</TableCell>
                    <TableCell>{r.events_count}</TableCell>
                    <TableCell>{r.attended_count}</TableCell>
                    <TableCell>{r.certificates_count}</TableCell>
                    <TableCell className="max-w-[16rem] truncate text-xs">{r.remarks || "—"}</TableCell>
                    <TableCell className="text-xs">{nameOf(r.imported_by)}</TableCell>
                    <TableCell className="text-xs">{new Date(r.imported_at).toLocaleDateString()}</TableCell>
                    {canManage && (
                      <TableCell>
                        <Button size="sm" variant="ghost" onClick={() => del.mutate(r.id)}><Trash2 className="h-3 w-3" /></Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <Card className={accent ? "border-primary/60 border-l-4" : ""}>
      <CardContent className="p-5">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold">{value}</p>
      </CardContent>
    </Card>
  );
}

function ImportDialog({ onDone, meId }: { onDone: () => void; meId: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    user_id: "", session_label: "", hours: "", events_count: "", attended_count: "", certificates_count: "", remarks: "",
  });

  const { data: profiles } = useQuery({
    queryKey: ["historical-picker"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email, roll_number, department").order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const matches = useMemo(() => {
    const list = (profiles ?? []) as any[];
    if (!search.trim()) return list.slice(0, 25);
    const q = search.toLowerCase();
    return list.filter((p) => [p.full_name, p.email, p.roll_number, p.department].some((v: string) => v?.toLowerCase().includes(q))).slice(0, 25);
  }, [profiles, search]);

  async function save() {
    if (!form.user_id) return toast.error("Select a registered volunteer");
    setSaving(true);
    try {
      const { error } = await (supabase as any).from("historical_nss_records").insert({
        user_id: form.user_id,
        session_label: form.session_label.trim() || null,
        hours: Number(form.hours) || 0,
        events_count: Number(form.events_count) || 0,
        attended_count: Number(form.attended_count) || 0,
        certificates_count: Number(form.certificates_count) || 0,
        remarks: form.remarks.trim() || null,
        imported_by: meId,
      });
      if (error) throw error;
      toast.success("Historical record imported");
      onDone();
      setOpen(false);
      setForm({ user_id: "", session_label: "", hours: "", events_count: "", attended_count: "", certificates_count: "", remarks: "" });
    } catch (e: any) {
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  const selected = (profiles ?? []).find((p: any) => p.id === form.user_id) as any;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" />Import record</Button></DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Import previous NSS record</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Registered volunteer</Label>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, roll no…" />
            <div className="mt-2 max-h-44 overflow-y-auto rounded-md border divide-y">
              {matches.map((p: any) => (
                <button key={p.id} type="button" onClick={() => setForm({ ...form, user_id: p.id })}
                  className={`w-full text-left p-2 text-sm hover:bg-accent ${form.user_id === p.id ? "bg-accent" : ""}`}>
                  <span className="font-medium">{p.full_name || "Unnamed"}</span>{" "}
                  <span className="text-xs text-muted-foreground">{[p.roll_number, p.department].filter(Boolean).join(" · ")}</span>
                </button>
              ))}
            </div>
            {selected && <Badge className="mt-2">{selected.full_name}</Badge>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Session / year label</Label><Input value={form.session_label} onChange={(e) => setForm({ ...form, session_label: e.target.value })} placeholder="2023-24" /></div>
            <div><Label>Previous NSS hours</Label><Input type="number" step="0.25" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} /></div>
            <div><Label>Previous events</Label><Input type="number" value={form.events_count} onChange={(e) => setForm({ ...form, events_count: e.target.value })} /></div>
            <div><Label>Events attended</Label><Input type="number" value={form.attended_count} onChange={(e) => setForm({ ...form, attended_count: e.target.value })} /></div>
            <div><Label>Certificates</Label><Input type="number" value={form.certificates_count} onChange={(e) => setForm({ ...form, certificates_count: e.target.value })} /></div>
          </div>
          <div><Label>Remarks</Label><Textarea rows={3} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="Source of the data, verification notes…" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Import"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}