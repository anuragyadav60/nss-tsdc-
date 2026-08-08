import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useSignedAvatars, resolveAvatar } from "@/hooks/use-signed-avatars";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Archive, Crown, Pencil, Plus, Settings2, Trash2, Users2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({
    meta: [
      { title: "Community Team · NSS Portal" },
      { name: "description", content: "NSS community team hierarchy — leaders, heads and coordinators linked to registered volunteers." },
      { property: "og:title", content: "Community Team · NSS Portal" },
      { property: "og:description", content: "NSS community team hierarchy — leaders, heads and coordinators." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TeamPage,
});

export type CommunityRole = {
  id: string;
  name: string;
  description: string | null;
  responsibilities: string | null;
  tier: number;
  display_order: number;
  is_archived: boolean;
  is_predefined: boolean;
};

type Member = {
  id: string;
  user_id: string;
  role_id: string;
  contact: string | null;
  responsibilities: string | null;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  display_order: number;
  role?: CommunityRole | null;
};

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  roll_number: string | null;
  department: string | null;
  year: number | null;
  avatar_url: string | null;
};

const TIER_TITLES: Record<number, string> = {
  0: "Leadership",
  1: "Core Heads",
  2: "Team Heads & Coordinators",
  3: "Other Roles",
};

function useCommunityRoles(includeArchived = false) {
  return useQuery({
    queryKey: ["community-roles", includeArchived],
    queryFn: async () => {
      let q = (supabase as any).from("community_roles").select("*").order("display_order").order("name");
      if (!includeArchived) q = q.eq("is_archived", false);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as CommunityRole[];
    },
  });
}

function useAllProfiles(enabled: boolean) {
  return useQuery({
    queryKey: ["team-profile-picker"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, roll_number, department, year, avatar_url")
        .order("full_name");
      if (error) throw error;
      return (data ?? []) as Profile[];
    },
  });
}

function TeamPage() {
  const { data: me } = useCurrentUser();
  const canManage = !!me?.isAdmin;
  const [showInactive, setShowInactive] = useState(false);

  const { data: members, isLoading } = useQuery({
    queryKey: ["community-team", showInactive],
    queryFn: async () => {
      let q = (supabase as any)
        .from("community_team")
        .select("id, user_id, role_id, contact, responsibilities, start_date, end_date, is_active, display_order, role:community_roles(*)")
        .order("display_order");
      if (!showInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Member[];
    },
  });

  const memberIds = useMemo(() => Array.from(new Set((members ?? []).map((m) => m.user_id))), [members]);
  const { data: profiles } = useQuery({
    queryKey: ["community-team-profiles", memberIds.join("|")],
    enabled: memberIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, roll_number, department, year, avatar_url")
        .in("id", memberIds);
      if (error) throw error;
      return (data ?? []) as Profile[];
    },
  });

  const { data: avatarMap } = useSignedAvatars((profiles ?? []).map((p) => p.avatar_url));

  const grouped = useMemo(() => {
    const buckets: Record<number, Member[]> = { 0: [], 1: [], 2: [], 3: [] };
    for (const m of members ?? []) {
      const tier = Math.min(3, Math.max(0, m.role?.tier ?? 3));
      buckets[tier].push(m);
    }
    return buckets;
  }, [members]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
            <Users2 className="h-7 w-7 text-primary" /> Community Team
          </h1>
          <p className="text-muted-foreground">Registered volunteers holding community designations.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canManage && (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={showInactive} onCheckedChange={setShowInactive} /> Show past members
            </label>
          )}
          {canManage && <RolesManagerDialog />}
          {canManage && <MemberDialog trigger={<Button><Plus className="h-4 w-4 mr-2" />Add member</Button>} />}
        </div>
      </div>

      {canManage && (
        <p className="text-xs text-muted-foreground">
          Community designations are display-only. App permissions stay with Volunteer / Admin / Super Admin roles.
        </p>
      )}

      {isLoading && <p className="text-muted-foreground">Loading team…</p>}
      {!isLoading && (members?.length ?? 0) === 0 && (
        <Card><CardContent className="p-10 text-center text-muted-foreground">No team members yet.</CardContent></Card>
      )}

      {[0, 1, 2, 3].map((tier) =>
        grouped[tier].length === 0 ? null : (
          <section key={tier} className="space-y-3">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              {tier === 0 && <Crown className="h-5 w-5 text-primary" />}
              {TIER_TITLES[tier]}
            </h2>
            <div className={`grid gap-4 ${tier === 0 ? "sm:grid-cols-1 md:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"}`}>
              {grouped[tier].map((m) => (
                <MemberCard
                  key={m.id}
                  member={m}
                  profile={(profiles ?? []).find((p) => p.id === m.user_id)}
                  photoUrl={resolveAvatar((profiles ?? []).find((p) => p.id === m.user_id)?.avatar_url, avatarMap)}
                  canManage={canManage}
                  featured={tier === 0}
                />
              ))}
            </div>
          </section>
        ),
      )}
    </div>
  );
}

function MemberCard({ member, profile, photoUrl, canManage, featured }: {
  member: Member; profile?: Profile; photoUrl: string | null; canManage: boolean; featured?: boolean;
}) {
  const name = profile?.full_name || "Unnamed volunteer";
  const initials = name.split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase();
  const responsibilities = member.responsibilities || member.role?.responsibilities;
  return (
    <Card className={featured ? "border-primary/60 border-2" : ""}>
      <CardContent className="p-5 flex flex-col items-center text-center gap-3">
        <Avatar className={featured ? "h-24 w-24" : "h-20 w-20"}>
          {photoUrl && <AvatarImage src={photoUrl} alt={name} />}
          <AvatarFallback className="text-lg">{initials || "?"}</AvatarFallback>
        </Avatar>
        <div>
          <p className="font-semibold text-base">{name}</p>
          <Badge variant={featured ? "default" : "secondary"} className="mt-1">{member.role?.name ?? "Team Member"}</Badge>
          {!member.is_active && <Badge variant="outline" className="ml-1">Past</Badge>}
        </div>
        <p className="text-xs text-muted-foreground">
          {[profile?.department, profile?.year ? `Year ${profile.year}` : null, profile?.roll_number].filter(Boolean).join(" · ") || "—"}
        </p>
        {responsibilities && <p className="text-sm text-muted-foreground line-clamp-3">{responsibilities}</p>}
        {member.contact && <p className="text-xs">{member.contact}</p>}
        {canManage && (
          <div className="flex gap-2 pt-2">
            <MemberDialog member={member} trigger={<Button variant="outline" size="sm"><Pencil className="h-3 w-3 mr-1" />Edit</Button>} />
            <DeleteMember id={member.id} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DeleteMember({ id }: { id: string }) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("community_team").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Member removed");
      qc.invalidateQueries({ queryKey: ["community-team"] });
      qc.invalidateQueries({ queryKey: ["community-designations"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button variant="destructive" size="sm"><Trash2 className="h-3 w-3" /></Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove from community team?</AlertDialogTitle>
          <AlertDialogDescription>The volunteer account stays intact — only the community designation is removed.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => mut.mutate()}>Remove</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function MemberDialog({ member, trigger }: { member?: Member; trigger: React.ReactNode }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(() => ({
    user_id: member?.user_id ?? "",
    role_id: member?.role_id ?? "",
    contact: member?.contact ?? "",
    responsibilities: member?.responsibilities ?? "",
    start_date: member?.start_date ?? new Date().toISOString().slice(0, 10),
    end_date: member?.end_date ?? "",
    is_active: member?.is_active ?? true,
    display_order: member?.display_order ?? 100,
  }));
  const [saving, setSaving] = useState(false);

  const { data: roles } = useCommunityRoles(false);
  const { data: profiles } = useAllProfiles(open);

  const matches = useMemo(() => {
    const list = profiles ?? [];
    if (!search.trim()) return list.slice(0, 25);
    const q = search.toLowerCase();
    return list
      .filter((p) => [p.full_name, p.email, p.roll_number, p.department].some((v) => v?.toLowerCase().includes(q)))
      .slice(0, 25);
  }, [profiles, search]);

  const selected = (profiles ?? []).find((p) => p.id === form.user_id);

  async function save() {
    if (!form.user_id) return toast.error("Select a registered volunteer");
    if (!form.role_id) return toast.error("Assign a community role");
    setSaving(true);
    try {
      const payload = {
        user_id: form.user_id,
        role_id: form.role_id,
        contact: form.contact.trim() || null,
        responsibilities: form.responsibilities.trim() || null,
        start_date: form.start_date,
        end_date: form.end_date || null,
        is_active: form.is_active,
        display_order: Number(form.display_order) || 100,
      };
      if (member) {
        const { error } = await (supabase as any).from("community_team").update(payload).eq("id", member.id);
        if (error) throw error;
      } else {
        const { error } = await (supabase as any).from("community_team").insert(payload);
        if (error) throw error;
      }
      toast.success(member ? "Member updated" : "Member added");
      qc.invalidateQueries({ queryKey: ["community-team"] });
      qc.invalidateQueries({ queryKey: ["community-designations"] });
      setOpen(false);
    } catch (e: any) {
      toast.error(e.message?.includes("community_team_user_role_key") ? "This volunteer already holds that role" : e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{member ? "Edit team member" : "Add team member"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          {!member && (
            <div>
              <Label>Search registered volunteer</Label>
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email, roll no or department…" />
              <div className="mt-2 max-h-52 overflow-y-auto rounded-md border divide-y">
                {matches.length === 0 && <p className="p-3 text-sm text-muted-foreground">No matching volunteer.</p>}
                {matches.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setForm({ ...form, user_id: p.id })}
                    className={`w-full text-left p-2 text-sm hover:bg-accent ${form.user_id === p.id ? "bg-accent" : ""}`}
                  >
                    <span className="font-medium">{p.full_name || "Unnamed"}</span>
                    <span className="text-xs text-muted-foreground">
                      {" "}{[p.roll_number, p.department, p.year ? `Year ${p.year}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {selected && (
            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">{selected.full_name}</p>
              <p className="text-xs text-muted-foreground">
                {[selected.department, selected.year ? `Year ${selected.year}` : null, selected.roll_number, selected.email].filter(Boolean).join(" · ")}
              </p>
              <p className="text-xs text-muted-foreground mt-1">Name, photo, department and year come from this profile.</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Community role</Label>
              <Select value={form.role_id} onValueChange={(v) => setForm({ ...form, role_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select role" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  {(roles ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Display order</Label><Input type="number" value={form.display_order} onChange={(e) => setForm({ ...form, display_order: Number(e.target.value) })} /></div>
          </div>
          <RoleQuickCreate onCreated={(id) => setForm({ ...form, role_id: id })} />

          <div><Label>Contact (optional)</Label><Input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="Email or phone" /></div>
          <div><Label>Responsibilities (optional override)</Label><Textarea rows={3} value={form.responsibilities} onChange={(e) => setForm({ ...form, responsibilities: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Start date</Label><Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
            <div><Label>End date (optional)</Label><Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /> Active member
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RoleQuickCreate({ onCreated }: { onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    if (!name.trim()) return toast.error("Enter a role name");
    setBusy(true);
    try {
      const { data, error } = await (supabase as any)
        .from("community_roles")
        .insert({ name: name.trim(), tier: 2, display_order: 150 })
        .select("id")
        .single();
      if (error) throw error;
      toast.success("Custom role created");
      qc.invalidateQueries({ queryKey: ["community-roles"] });
      onCreated(data.id);
      setName("");
    } catch (e: any) {
      toast.error(e.message?.includes("community_roles_name_lower_key") ? "A role with that name already exists" : e.message);
    } finally { setBusy(false); }
  };
  return (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Label className="text-xs">+ Create custom role</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Photography Head" />
      </div>
      <Button type="button" variant="outline" onClick={create} disabled={busy}>Create</Button>
    </div>
  );
}

function RolesManagerDialog() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(true);
  const { data: roles } = useCommunityRoles(true);
  const [editing, setEditing] = useState<CommunityRole | null>(null);

  const list = useMemo(() => {
    let l = roles ?? [];
    if (!showArchived) l = l.filter((r) => !r.is_archived);
    if (search.trim()) {
      const q = search.toLowerCase();
      l = l.filter((r) => r.name.toLowerCase().includes(q));
    }
    return l;
  }, [roles, search, showArchived]);

  const save = useMutation({
    mutationFn: async (r: CommunityRole) => {
      const { error } = await (supabase as any).from("community_roles").update({
        name: r.name.trim(),
        description: r.description || null,
        responsibilities: r.responsibilities || null,
        tier: Number(r.tier),
        display_order: Number(r.display_order),
        is_archived: r.is_archived,
      }).eq("id", r.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Role saved");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["community-roles"] });
      qc.invalidateQueries({ queryKey: ["community-team"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const toggleArchive = useMutation({
    mutationFn: async (r: CommunityRole) => {
      const { error } = await (supabase as any).from("community_roles").update({ is_archived: !r.is_archived }).eq("id", r.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Updated"); qc.invalidateQueries({ queryKey: ["community-roles"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); setEditing(null); }}>
      <DialogTrigger asChild><Button variant="outline"><Settings2 className="h-4 w-4 mr-2" />Manage roles</Button></DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Community roles</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 items-center">
            <Input className="max-w-xs" placeholder="Search roles…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={showArchived} onCheckedChange={setShowArchived} /> Include archived
            </label>
          </div>
          <RoleQuickCreate onCreated={() => undefined} />

          <div className="rounded-md border divide-y">
            {list.length === 0 && <p className="p-3 text-sm text-muted-foreground">No roles found.</p>}
            {list.map((r) => (
              <div key={r.id} className="p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.name}</span>
                  <Badge variant="outline">Tier {r.tier}</Badge>
                  <Badge variant="secondary">#{r.display_order}</Badge>
                  {r.is_archived && <Badge variant="destructive">Archived</Badge>}
                  <div className="ml-auto flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditing(editing?.id === r.id ? null : { ...r })}>
                      <Pencil className="h-3 w-3 mr-1" />Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => toggleArchive.mutate(r)}>
                      <Archive className="h-3 w-3 mr-1" />{r.is_archived ? "Restore" : "Archive"}
                    </Button>
                  </div>
                </div>
                {r.responsibilities && <p className="text-xs text-muted-foreground">{r.responsibilities}</p>}
                {editing?.id === r.id && (
                  <div className="grid gap-2 sm:grid-cols-2 pt-2">
                    <div><Label className="text-xs">Name</Label><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><Label className="text-xs">Tier (0 = top)</Label><Input type="number" min={0} max={3} value={editing.tier} onChange={(e) => setEditing({ ...editing, tier: Number(e.target.value) })} /></div>
                      <div><Label className="text-xs">Order</Label><Input type="number" value={editing.display_order} onChange={(e) => setEditing({ ...editing, display_order: Number(e.target.value) })} /></div>
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-xs">Responsibilities</Label>
                      <Textarea rows={2} value={editing.responsibilities ?? ""} onChange={(e) => setEditing({ ...editing, responsibilities: e.target.value })} />
                    </div>
                    <div className="sm:col-span-2 flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
                      <Button size="sm" onClick={() => save.mutate(editing)} disabled={save.isPending}>Save role</Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CommunityRolesCard() {
  const { data: roles } = useCommunityRoles(false);
  return (
    <Card>
      <CardHeader><CardTitle>Community roles</CardTitle></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {(roles ?? []).map((r) => <Badge key={r.id} variant="outline">{r.name}</Badge>)}
      </CardContent>
    </Card>
  );
}