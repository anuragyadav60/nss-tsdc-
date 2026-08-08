import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, MapPin, Calendar } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/events/")({
  head: () => ({ meta: [{ title: "Events · NSS Portal" }] }),
  component: EventsPage,
});

function EventsPage() {
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", event_type: "regular", location: "", start_at: "", end_at: "", hours_awarded: 0, is_camp: false });

  const { data: events } = useQuery({
    queryKey: ["events"],
    queryFn: async () => {
      const { data, error } = await supabase.from("events").select("*").order("start_at", { ascending: false });
      if (error) throw error; return data ?? [];
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("events").insert({ ...form, event_type: form.event_type as any, created_by: me?.id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Event created"); setOpen(false); qc.invalidateQueries({ queryKey: ["events"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-2xl font-bold">Events & Camps</h1><p className="text-muted-foreground text-sm">{events?.length ?? 0} events</p></div>
        {me?.isAdmin && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" />New event</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create event</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div><Label>Title</Label><Input value={form.title} onChange={(e)=>setForm({...form,title:e.target.value})} /></div>
                <div><Label>Description</Label><Textarea value={form.description} onChange={(e)=>setForm({...form,description:e.target.value})} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>Type</Label>
                    <Select value={form.event_type} onValueChange={(v)=>setForm({...form,event_type:v, is_camp: v==="camp"})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="regular">Regular</SelectItem><SelectItem value="camp">Camp</SelectItem>
                        <SelectItem value="drive">Drive</SelectItem><SelectItem value="workshop">Workshop</SelectItem>
                        <SelectItem value="awareness">Awareness</SelectItem><SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label>Hours awarded</Label><Input type="number" step="0.5" value={form.hours_awarded} onChange={(e)=>setForm({...form,hours_awarded:Number(e.target.value)})} /></div>
                </div>
                <div><Label>Location</Label><Input value={form.location} onChange={(e)=>setForm({...form,location:e.target.value})} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>Start</Label><Input type="datetime-local" value={form.start_at} onChange={(e)=>setForm({...form,start_at:e.target.value})} /></div>
                  <div><Label>End</Label><Input type="datetime-local" value={form.end_at} onChange={(e)=>setForm({...form,end_at:e.target.value})} /></div>
                </div>
              </div>
              <DialogFooter><Button onClick={()=>create.mutate()} disabled={create.isPending}>Create</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(events ?? []).map(e => (
          <Link key={e.id} to="/events/$id" params={{ id: e.id }}>
            <Card className="hover:shadow-md transition cursor-pointer h-full">
              <CardHeader><div className="flex justify-between items-start">
                <CardTitle className="text-base">{e.title}</CardTitle>
                <Badge variant={e.status==="completed"?"secondary":"default"}>{e.status === "completed" ? "Completed" : e.status}</Badge>
              </div></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="text-muted-foreground line-clamp-2">{e.description}</p>
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><Calendar className="h-3 w-3" />{new Date(e.start_at).toLocaleString()}</div>
                {e.location && <div className="flex items-center gap-2 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{e.location}</div>}
                <div className="flex justify-between items-center pt-2">
                  <Badge variant="outline">{e.event_type}</Badge>
                  <span className="text-xs font-medium">{e.hours_awarded} hrs</span>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}