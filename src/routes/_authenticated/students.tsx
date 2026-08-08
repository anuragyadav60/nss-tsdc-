import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useSignedAvatars, resolveAvatar } from "@/hooks/use-signed-avatars";

export const Route = createFileRoute("/_authenticated/students")({
  head: () => ({ meta: [{ title: "Students · NSS Portal" }] }),
  component: StudentsPage,
});

function StudentsPage() {
  const [q, setQ] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["students"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone, department, year, roll_number, is_alumni, joined_at, avatar_url")
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: avatarMap } = useSignedAvatars((data ?? []).map(s => (s as any).avatar_url));

  const filtered = (data ?? []).filter(s =>
    !q || [s.full_name, s.email, s.roll_number, s.department].some(v => v?.toLowerCase().includes(q.toLowerCase()))
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Students / Volunteers</h1>
        <p className="text-muted-foreground text-sm">{filtered.length} of {data?.length ?? 0} volunteers</p>
      </div>
      <Card>
        <CardHeader><CardTitle>Directory</CardTitle></CardHeader>
        <CardContent>
          <Input placeholder="Search by name, email, roll no, department…" value={q} onChange={(e)=>setQ(e.target.value)} className="mb-4 max-w-md" />
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead className="w-12"></TableHead><TableHead>Name</TableHead><TableHead>Roll No</TableHead><TableHead>Department</TableHead>
                <TableHead>Year</TableHead><TableHead>Email</TableHead><TableHead>Status</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {isLoading && <TableRow><TableCell colSpan={7}>Loading…</TableCell></TableRow>}
                {filtered.map(s => {
                  const avatarSrc = resolveAvatar((s as any).avatar_url, avatarMap);
                  return (
                  <TableRow key={s.id}>
                    <TableCell>
                      <Avatar className="h-8 w-8">
                        {avatarSrc && <AvatarImage src={avatarSrc} alt={s.full_name || ""} />}
                        <AvatarFallback className="text-xs">{(s.full_name || "?").charAt(0).toUpperCase()}</AvatarFallback>
                      </Avatar>
                    </TableCell>
                    <TableCell className="font-medium">{s.full_name || "—"}</TableCell>
                    <TableCell>{s.roll_number || "—"}</TableCell>
                    <TableCell>{s.department || "—"}</TableCell>
                    <TableCell>{s.year || "—"}</TableCell>
                    <TableCell className="text-xs">{s.email || "—"}</TableCell>
                    <TableCell>{s.is_alumni ? <Badge variant="secondary">Alumni</Badge> : <Badge>Active</Badge>}</TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}