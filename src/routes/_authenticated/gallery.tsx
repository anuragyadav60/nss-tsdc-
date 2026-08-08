import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Plus } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/gallery")({
  head: () => ({ meta: [{ title: "Gallery · NSS Portal" }] }),
  component: GalleryPage,
});

function GalleryPage() {
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [caption, setCaption] = useState("");
  const [eventId, setEventId] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const { data: items } = useQuery({
    queryKey: ["gallery"],
    queryFn: async () => (await supabase.from("gallery").select("*").order("created_at",{ascending:false})).data ?? [],
  });

  const { data: events } = useQuery({
    queryKey: ["gallery-events"],
    enabled: !!me?.isAdmin,
    queryFn: async () => (await supabase.from("events").select("id,title").order("start_at",{ascending:false})).data ?? [],
  });

  const [signed, setSigned] = useState<Record<string,string>>({});
  useEffect(() => {
    if (!items?.length) return;
    (async () => {
      const paths = items.map(i => i.image_url);
      const { data } = await supabase.storage.from("gallery").createSignedUrls(paths, 3600);
      const map: Record<string,string> = {};
      (data ?? []).forEach(d => { if (d.path && d.signedUrl) map[d.path] = d.signedUrl; });
      setSigned(map);
    })();
  }, [items]);

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a file");
      const path = `${Date.now()}-${file.name}`;
      const { error: upErr } = await supabase.storage.from("gallery").upload(path, file);
      if (upErr) throw upErr;
      const { error } = await supabase.from("gallery").insert({
        image_url: path, caption, event_id: eventId || null, uploaded_by: me!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Uploaded"); setOpen(false); setFile(null); setCaption(""); qc.invalidateQueries({ queryKey: ["gallery"] }); },
    onError: (e:any)=>toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <h1 className="text-2xl font-bold">Gallery</h1>
        {me?.isAdmin && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-2" />Upload</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Upload photo</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div><Label>Photo</Label><Input type="file" accept="image/*" onChange={(e)=>setFile(e.target.files?.[0] ?? null)} /></div>
                <div><Label>Caption</Label><Input value={caption} onChange={(e)=>setCaption(e.target.value)} /></div>
                <div><Label>Event (optional)</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background" value={eventId} onChange={(e)=>setEventId(e.target.value)}>
                    <option value="">—</option>
                    {(events ?? []).map(e=><option key={e.id} value={e.id}>{e.title}</option>)}
                  </select>
                </div>
              </div>
              <DialogFooter><Button onClick={()=>upload.mutate()} disabled={upload.isPending}>Upload</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
      <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {(items ?? []).map(i => (
          <Card key={i.id} className="overflow-hidden">
            <div className="aspect-square bg-muted">
              {signed[i.image_url] && <img src={signed[i.image_url]} alt={i.caption ?? ""} className="w-full h-full object-cover" />}
            </div>
            {i.caption && <CardContent className="p-2 text-xs">{i.caption}</CardContent>}
          </Card>
        ))}
        {(items ?? []).length === 0 && <p className="text-muted-foreground col-span-full">No photos yet.</p>}
      </div>
    </div>
  );
}