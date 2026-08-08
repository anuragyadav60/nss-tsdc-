import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Plus, Pin, Trash2, Pencil, AlertTriangle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/notices")({
  head: () => ({ meta: [{ title: "Notices · NSS Portal" }] }),
  component: NoticesPage,
});

type NoticeForm = { title: string; body: string; audience: string; is_pinned: boolean; priority: string };
const emptyForm: NoticeForm = { title: "", body: "", audience: "all", is_pinned: false, priority: "normal" };
const priorityRank: Record<string, number> = { urgent: 0, important: 1, normal: 2 };

function NoticesPage() {
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<NoticeForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: notices } = useQuery({
    queryKey: ["notices"],
    queryFn: async () => {
      const { data } = await supabase.from("notices").select("*");
      const rows = data ?? [];
      return rows.slice().sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        const pa = priorityRank[a.priority] ?? 3;
        const pb = priorityRank[b.priority] ?? 3;
        if (pa !== pb) return pa - pb;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      if (editingId) {
        const { error } = await supabase.from("notices").update({
          title: form.title, body: form.body, audience: form.audience as any,
          priority: form.priority as any, is_pinned: form.is_pinned,
        }).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("notices").insert({ ...form, audience: form.audience as any, priority: form.priority as any, created_by: me!.id });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Notice updated" : "Notice posted");
      setOpen(false); setEditingId(null); setForm(emptyForm);
      qc.invalidateQueries({ queryKey: ["notices"] });
    },
    onError: (e:any)=>toast.error(e.message),
  });

  const openNew = () => { setEditingId(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (n: any) => {
    setEditingId(n.id);
    setForm({ title: n.title, body: n.body, audience: n.audience, is_pinned: n.is_pinned, priority: n.priority });
    setOpen(true);
  };

  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("notices").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Deleted"); qc.invalidateQueries({ queryKey: ["notices"] }); },
  });

  const togglePin = useMutation({
    mutationFn: async ({ id, is_pinned }: { id: string; is_pinned: boolean }) => {
      const { error } = await supabase.from("notices").update({ is_pinned: !is_pinned }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notices"] }),
    onError: (e:any)=>toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <h1 className="text-2xl font-bold">Notices</h1>
        {me?.isAdmin && (
          <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setEditingId(null); setForm(emptyForm); } }}>
            <DialogTrigger asChild><Button onClick={openNew}><Plus className="h-4 w-4 mr-2" />New notice</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>{editingId ? "Edit notice" : "Post notice"}</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div><Label>Title</Label><Input value={form.title} onChange={(e)=>setForm({...form,title:e.target.value})} /></div>
                <div><Label>Body</Label><Textarea rows={5} value={form.body} onChange={(e)=>setForm({...form,body:e.target.value})} /></div>
                <div><Label>Audience</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background" value={form.audience} onChange={(e)=>setForm({...form,audience:e.target.value})}>
                    <option value="all">Everyone</option><option value="volunteers">Volunteers only</option><option value="admins">Admins only</option>
                  </select></div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_pinned} onChange={(e)=>setForm({...form,is_pinned:e.target.checked})} />Pin to top</label>
                <div><Label>Priority</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background" value={form.priority} onChange={(e)=>setForm({...form,priority:e.target.value})}>
                    <option value="normal">Regular</option><option value="important">Important</option><option value="urgent">Urgent</option>
                  </select></div>
              </div>
              <DialogFooter><Button onClick={()=>save.mutate()} disabled={save.isPending}>{editingId ? "Save changes" : "Post"}</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
      <div className="space-y-3">
        {(notices ?? []).map(n => (
          <Card key={n.id} className={
            n.priority === "urgent" ? "border-destructive border-2 bg-destructive/5"
            : n.priority === "important" ? "border-primary/60 border-l-4"
            : ""
          }>
            <CardHeader><div className="flex justify-between items-start gap-3">
              <Link to="/notices/$id" params={{ id: n.id }} className="min-w-0 flex-1 rounded-sm hover:text-primary transition">
                <CardTitle className="text-lg flex items-center gap-2 flex-wrap">
                  {n.is_pinned && <Pin className="h-4 w-4 text-primary" />}{n.title}
                  {n.priority === "urgent" && <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" />Urgent</Badge>}
                  {n.priority === "important" && <Badge>Important</Badge>}
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  {new Date(n.created_at).toLocaleString()} · <Badge variant="outline">{n.audience}</Badge>
                  {n.updated_at && new Date(n.updated_at).getTime() > new Date(n.created_at).getTime() + 1000 && (
                    <> · <span className="italic">edited {new Date(n.updated_at).toLocaleDateString()}</span></>
                  )}
                </p>
              </Link>
              {me?.isAdmin && (
                <div className="flex gap-1 shrink-0">
                  <Button size="sm" variant="ghost" onClick={()=>togglePin.mutate({ id: n.id, is_pinned: n.is_pinned })} title={n.is_pinned ? "Unpin" : "Pin"}><Pin className={"h-4 w-4 " + (n.is_pinned ? "text-primary" : "")} /></Button>
                  <Button size="sm" variant="ghost" onClick={()=>openEdit(n)} title="Edit"><Pencil className="h-4 w-4" /></Button>
                  <Button size="sm" variant="ghost" onClick={()=>{ if (confirm("Delete this notice?")) del.mutate(n.id); }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </div></CardHeader>
            <CardContent>
              <Link to="/notices/$id" params={{ id: n.id }} className="block rounded-sm hover:text-primary transition">
                <p className="whitespace-pre-line text-sm line-clamp-4">{n.body}</p>
              </Link>
            </CardContent>
          </Card>
        ))}
        {(notices ?? []).length === 0 && <p className="text-muted-foreground">No notices yet.</p>}
      </div>
    </div>
  );
}