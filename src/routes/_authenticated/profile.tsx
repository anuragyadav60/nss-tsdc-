import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useNssTotal } from "@/hooks/use-nss";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useMyActivity, ACTIVITY_META } from "@/hooks/use-activity";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "@tanstack/react-query";
import { Award, Upload, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [{ title: "My Profile · NSS Portal" }] }),
  component: ProfilePage,
});

function ProfilePage() {
  const { data: me, isLoading, error } = useCurrentUser();
  const { data: activity } = useMyActivity(me?.id);
  const qc = useQueryClient();
  const [form, setForm] = useState({ full_name:"", phone:"", department:"", year:"", roll_number:"", blood_group:"", address:"" });
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const { data: avatarUrl } = useQuery({
    queryKey: ["avatar-signed", me?.profile?.avatar_url],
    enabled: !!me?.profile?.avatar_url,
    queryFn: async () => {
      const path = me!.profile!.avatar_url!;
      if (path.startsWith("http")) return path;
      const { data } = await supabase.storage.from("profile-photos").createSignedUrl(path, 60 * 60);
      return data?.signedUrl ?? null;
    },
  });

  async function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !me) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Max 5 MB"); return; }
    const ALLOWED = ["image/jpeg","image/png","image/webp","image/gif"];
    if (!ALLOWED.includes(file.type)) { toast.error("Only JPG, PNG, WEBP or GIF images are allowed"); return; }
    const extOk = /\.(jpe?g|png|webp|gif)$/i.test(file.name);
    if (!extOk) { toast.error("Invalid file extension"); return; }
    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const path = `${me.id}/avatar-${Date.now()}.${ext}`;
      const up = await supabase.storage.from("profile-photos").upload(path, file, { upsert: true, contentType: file.type });
      if (up.error) throw up.error;
      const { error: uerr } = await supabase.from("profiles").update({ avatar_url: path }).eq("id", me.id);
      if (uerr) throw uerr;
      toast.success("Photo updated");
      qc.invalidateQueries({ queryKey: ["current-user"] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto() {
    if (!me?.profile?.avatar_url) return;
    const path = me.profile.avatar_url;
    if (!path.startsWith("http")) {
      await supabase.storage.from("profile-photos").remove([path]);
    }
    const { error: uerr } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", me.id);
    if (uerr) return toast.error(uerr.message);
    toast.success("Photo removed");
    qc.invalidateQueries({ queryKey: ["current-user"] });
  }

  // Shared NSS calculation engine — merged current + historical totals.
  const { data: nss } = useNssTotal(me?.id);
  const totals = { hours: nss?.total_hours ?? 0, events: nss?.total_events ?? 0 };

  const BADGES = [
    { h: 10, label: "Rising Volunteer" },
    { h: 25, label: "Active Volunteer" },
    { h: 50, label: "Dedicated Volunteer" },
    { h: 100, label: "NSS Champion" },
  ];
  const earned = BADGES.filter(b => (totals?.hours ?? 0) >= b.h);

  useEffect(() => {
    if (me?.profile) setForm({
      full_name: me.profile.full_name ?? "", phone: me.profile.phone ?? "",
      department: me.profile.department ?? "", year: me.profile.year ? String(me.profile.year) : "",
      roll_number: me.profile.roll_number ?? "", blood_group: "", address: "",
    });
  }, [me?.profile?.id]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("profiles").update({
        full_name: form.full_name, phone: form.phone, department: form.department,
        year: form.year ? Number(form.year) : null, roll_number: form.roll_number || null,
        blood_group: form.blood_group || null, address: form.address || null,
      }).eq("id", me!.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["current-user"] }); },
    onError: (e:any)=>toast.error(e.message),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading profile…</p>;
  if (error) return <p className="text-sm text-destructive">Failed to load profile: {(error as Error).message}</p>;
  if (!me) return null;
  const roleLabel = me.isSuperAdmin ? "Super Admin" : me.isAdmin ? "Admin" : "Volunteer";
  return (
    <div className="space-y-4 max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">My Profile</h1>
        <Badge variant={me.isSuperAdmin ? "default" : me.isAdmin ? "secondary" : "outline"}>{roleLabel}</Badge>
      </div>
      <Card>
        <CardHeader><CardTitle>Profile photo</CardTitle></CardHeader>
        <CardContent className="flex items-center gap-4 flex-wrap">
          <div className="h-20 w-20 rounded-full bg-muted overflow-hidden grid place-items-center text-xl font-semibold text-muted-foreground">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Avatar" className="h-full w-full object-cover" />
            ) : (
              (me.profile?.full_name || me.email || "?").slice(0, 1).toUpperCase()
            )}
          </div>
          <div className="flex gap-2 flex-wrap">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />
            <Button variant="outline" onClick={()=>fileRef.current?.click()} disabled={uploading}>
              <Upload className="h-4 w-4 mr-2" />{uploading ? "Uploading…" : "Upload photo"}
            </Button>
            {me.profile?.avatar_url && (
              <Button variant="ghost" onClick={removePhoto} disabled={uploading}>
                <Trash2 className="h-4 w-4 mr-2" />Remove
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>My NSS activity</CardTitle></CardHeader>
        <CardContent>
          {activity && (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <span className={`text-xs font-semibold px-2 py-1 rounded ${ACTIVITY_META[activity.status].className}`}>
                {ACTIVITY_META[activity.status].label}
              </span>
              <span className="text-xs text-muted-foreground">
                {activity.total_hours.toFixed(1)} total hrs ({activity.historical_hours.toFixed(1)} historical +{" "}
                {activity.current_hours.toFixed(1)} portal) · {activity.total_events} events · {activity.attendance_pct}% attendance ·{" "}
                {activity.recent_events} recent
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="p-4 rounded-md bg-primary/5 border">
              <p className="text-xs text-muted-foreground">Total hours</p>
              <p className="text-2xl font-bold">{(activity?.total_hours ?? totals?.hours ?? 0).toFixed(1)}</p>
            </div>
            <div className="p-4 rounded-md bg-primary/5 border">
              <p className="text-xs text-muted-foreground">Events attended</p>
              <p className="text-2xl font-bold">{activity?.total_events ?? totals?.events ?? 0}</p>
            </div>
          </div>
          <p className="text-sm font-medium mb-2">Achievements</p>
          <div className="flex flex-wrap gap-2">
            {BADGES.map(b => {
              const got = earned.includes(b);
              return (
                <Badge key={b.h} variant={got ? "default" : "outline"} className="gap-1">
                  <Award className="h-3 w-3" />{b.label} · {b.h}h
                </Badge>
              );
            })}
          </div>
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Personal information</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid md:grid-cols-2 gap-3">
            <div><Label>Full name</Label><Input value={form.full_name} onChange={(e)=>setForm({...form,full_name:e.target.value})} /></div>
            <div><Label>Phone</Label><Input value={form.phone} onChange={(e)=>setForm({...form,phone:e.target.value})} /></div>
            <div><Label>Roll number</Label><Input value={form.roll_number} onChange={(e)=>setForm({...form,roll_number:e.target.value})} /></div>
            <div><Label>Department</Label><Input value={form.department} onChange={(e)=>setForm({...form,department:e.target.value})} /></div>
            <div><Label>Year</Label><Input type="number" min={1} max={6} value={form.year} onChange={(e)=>setForm({...form,year:e.target.value})} /></div>
            <div><Label>Blood group</Label><Input value={form.blood_group} onChange={(e)=>setForm({...form,blood_group:e.target.value})} /></div>
          </div>
          <div><Label>Address</Label><Input value={form.address} onChange={(e)=>setForm({...form,address:e.target.value})} /></div>
          <div className="flex justify-end"><Button onClick={()=>save.mutate()} disabled={save.isPending}>Save</Button></div>
        </CardContent>
      </Card>
    </div>
  );
}