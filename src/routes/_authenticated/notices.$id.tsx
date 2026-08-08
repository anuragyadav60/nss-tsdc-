import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Pin, AlertTriangle, History } from "lucide-react";
import { useCurrentUser } from "@/hooks/use-current-user";

export const Route = createFileRoute("/_authenticated/notices/$id")({
  head: () => ({ meta: [{ title: "Notice · NSS Portal" }] }),
  component: NoticeDetail,
});

function NoticeDetail() {
  const { id } = Route.useParams();
  const { data: me } = useCurrentUser();
  const { data: notice, isLoading, error } = useQuery({
    queryKey: ["notice", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("notices").select("*").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });
  const { data: updater } = useQuery({
    queryKey: ["notice-updater", notice?.updated_by],
    enabled: !!notice?.updated_by,
    queryFn: async () => (await supabase.from("profiles").select("full_name").eq("id", notice!.updated_by!).maybeSingle()).data,
  });
  const { data: history } = useQuery({
    queryKey: ["notice-history", id],
    enabled: !!me?.isAdmin,
    queryFn: async () => {
      const { data } = await supabase.from("notice_edit_history")
        .select("*")
        .eq("notice_id", id).order("edited_at", { ascending: false });
      const rows = data ?? [];
      const editorIds = Array.from(new Set(rows.map((r: any) => r.edited_by).filter(Boolean)));
      let names: Record<string, string> = {};
      if (editorIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", editorIds as string[]);
        names = Object.fromEntries((profs ?? []).map((p) => [p.id, p.full_name]));
      }
      return rows.map((r: any) => ({ ...r, editor_name: r.edited_by ? names[r.edited_by] ?? null : null }));
    },
  });

  if (isLoading) return <p className="text-muted-foreground">Loading notice…</p>;
  if (error) return <p className="text-destructive">Notice could not be loaded.</p>;
  if (!notice) return null;

  const edited = notice.updated_at && new Date(notice.updated_at).getTime() > new Date(notice.created_at).getTime() + 1000;

  return (
    <article className="max-w-3xl space-y-4">
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          {notice.is_pinned && <Pin className="h-4 w-4 text-primary" />}
          <Badge variant="outline">{notice.audience}</Badge>
          {notice.priority === "urgent" && <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" />Urgent</Badge>}
          {notice.priority === "important" && <Badge>Important</Badge>}
        </div>
        <h1 className="text-2xl md:text-3xl font-bold">{notice.title}</h1>
        <p className="text-sm text-muted-foreground">
          Posted {new Date(notice.created_at).toLocaleString()}
          {edited && (
            <> · <span className="italic">Last updated {new Date(notice.updated_at).toLocaleString()}{updater?.full_name ? ` by ${updater.full_name}` : ""}</span></>
          )}
        </p>
      </div>
      <Card className={notice.priority === "urgent" ? "border-destructive border-2 bg-destructive/5" : ""}>
        <CardContent className="p-5">
          <p className="whitespace-pre-line text-sm leading-6">{notice.body}</p>
        </CardContent>
      </Card>

      {me?.isAdmin && (history?.length ?? 0) > 0 && (
        <Card>
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <History className="h-4 w-4" /> Edit history ({history!.length})
            </div>
            <ul className="space-y-3">
              {history!.map((h: any) => (
                <li key={h.id} className="text-sm border-l-2 border-muted pl-3">
                  <p className="text-xs text-muted-foreground">
                    {new Date(h.edited_at).toLocaleString()}
                    {h.editor_name ? ` · ${h.editor_name}` : ""}
                    {" · "}<Badge variant="outline" className="text-[10px]">{h.priority}</Badge>
                    {h.is_pinned && <> · pinned</>}
                  </p>
                  <p className="font-medium mt-1">{h.title}</p>
                  <p className="text-muted-foreground line-clamp-3 whitespace-pre-line">{h.body}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </article>
  );
}