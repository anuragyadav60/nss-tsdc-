import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Award, ExternalLink, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/certificates")({
  head: () => ({ meta: [{ title: "Certificates · NSS Portal" }] }),
  component: CertsPage,
});

function CertsPage() {
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ user_id: "", title: "Certificate of NSS Service", total_hours: 0, academic_year: "" });

  const { data: rows } = useQuery({
    queryKey: ["certs", me?.id, me?.isAdmin],
    enabled: !!me,
    queryFn: async () => {
      let q = supabase.from("certificates").select("*").order("issued_at",{ascending:false});
      if (!me!.isAdmin) q = q.eq("user_id", me!.id);
      const { data } = await q;
      const ids = [...new Set((data ?? []).map(d=>d.user_id))];
      const profiles = me!.isAdmin ? (await supabase.from("profiles").select("id,full_name").in("id", ids)).data : [];
      return (data ?? []).map(c => ({ ...c, name: profiles?.find(p=>p.id===c.user_id)?.full_name }));
    },
  });

  const { data: volunteers } = useQuery({
    queryKey: ["vols-list"],
    enabled: !!me?.isAdmin,
    queryFn: async () => (await supabase.from("profiles").select("id,full_name").order("full_name")).data ?? [],
  });

  const issue = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("certificates").insert({ ...form, issued_by: me!.id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Certificate issued"); setOpen(false); qc.invalidateQueries({ queryKey: ["certs"] }); },
    onError: (e:any)=>toast.error(e.message),
  });

  const copyLink = (code: string) => {
    const url = `${window.location.origin}/verify/${code}`;
    navigator.clipboard.writeText(url);
    toast.success("Verification link copied");
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div><h1 className="text-2xl font-bold flex items-center gap-2"><Award className="h-6 w-6" />Certificates</h1></div>
        {me?.isAdmin && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" />Issue certificate</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Issue certificate</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div><Label>Volunteer</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background" value={form.user_id} onChange={(e)=>setForm({...form,user_id:e.target.value})}>
                    <option value="">Select…</option>{(volunteers ?? []).map(v=><option key={v.id} value={v.id}>{v.full_name}</option>)}
                  </select></div>
                <div><Label>Title</Label><Input value={form.title} onChange={(e)=>setForm({...form,title:e.target.value})} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>Total hours</Label><Input type="number" step="0.5" value={form.total_hours} onChange={(e)=>setForm({...form,total_hours:Number(e.target.value)})} /></div>
                  <div><Label>Academic year</Label><Input placeholder="2025-26" value={form.academic_year} onChange={(e)=>setForm({...form,academic_year:e.target.value})} /></div>
                </div>
              </div>
              <DialogFooter><Button onClick={()=>issue.mutate()} disabled={issue.isPending}>Issue</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
      <Card><CardHeader><CardTitle>Issued certificates</CardTitle></CardHeader><CardContent>
        <Table>
          <TableHeader><TableRow>
            {me?.isAdmin && <TableHead>Volunteer</TableHead>}
            <TableHead>Title</TableHead><TableHead>Hours</TableHead><TableHead>Year</TableHead><TableHead>Code</TableHead><TableHead>Actions</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {(rows ?? []).map(c => (
              <TableRow key={c.id}>
                {me?.isAdmin && <TableCell>{c.name}</TableCell>}
                <TableCell>{c.title}</TableCell>
                <TableCell>{c.total_hours}</TableCell>
                <TableCell>{c.academic_year || "—"}</TableCell>
                <TableCell className="font-mono text-xs">{c.verification_code}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={()=>copyLink(c.verification_code)}><Copy className="h-3 w-3" /></Button>
                    <a href={`/verify/${c.verification_code}`} target="_blank" rel="noreferrer"><Button variant="ghost" size="sm"><ExternalLink className="h-3 w-3" /></Button></a>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {(rows ?? []).length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">No certificates yet</TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent></Card>
    </div>
  );
}