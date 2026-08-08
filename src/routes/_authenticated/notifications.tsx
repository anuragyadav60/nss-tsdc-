import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Link } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";

export const Route = createFileRoute("/_authenticated/notifications")({
  head: () => ({ meta: [{ title: "Notifications · NSS Portal" }] }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();

  const { data: notifs } = useQuery({
    queryKey: ["notifications-all", me?.id],
    enabled: !!me?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("notifications").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const markAll = useMutation({
    mutationFn: async () => {
      await (supabase as any).from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["notifications"] }); qc.invalidateQueries({ queryKey: ["notifications-all"] }); },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => { await (supabase as any).from("notifications").delete().eq("id", id); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["notifications-all"] }); qc.invalidateQueries({ queryKey: ["notifications"] }); },
  });

  const markRead = async (id: string) => {
    await (supabase as any).from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
    qc.invalidateQueries({ queryKey: ["notifications-all"] });
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  const unread = (notifs ?? []).filter((n: any) => !n.read_at).length;

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="text-sm text-muted-foreground">{unread} unread · {notifs?.length ?? 0} total</p>
        </div>
        {unread > 0 && <Button variant="outline" onClick={() => markAll.mutate()}>Mark all read</Button>}
      </div>
      <div className="space-y-2">
        {(notifs ?? []).length === 0 && (
          <Card><CardContent className="p-8 text-center text-muted-foreground">No notifications yet</CardContent></Card>
        )}
        {(notifs ?? []).map((n: any) => (
          <Card key={n.id} className={!n.read_at ? "border-primary/40 bg-primary/5" : ""}>
            <CardContent className="p-0 flex items-stretch">
              {n.link ? (
                <NotificationLink link={n.link} onClick={() => markRead(n.id)}>
                  <NotifBody n={n} />
                </NotificationLink>
              ) : (
                <button type="button" onClick={() => markRead(n.id)} className="flex-1 min-w-0 cursor-pointer p-4 text-left hover:bg-accent/60 transition rounded-l-lg">
                  <NotifBody n={n} />
                </button>
              )}
              <Button variant="ghost" size="icon" className="m-3 shrink-0" onClick={() => remove.mutate(n.id)} aria-label="Delete">
                <Trash2 className="h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function NotificationLink({ link, onClick, children }: { link: string; onClick: () => void; children: ReactNode }) {
  const className = "flex-1 min-w-0 cursor-pointer p-4 hover:bg-accent/60 transition rounded-l-lg";
  const eventMatch = link.match(/^\/events\/([^/]+)$/);
  if (eventMatch) return <Link to="/events/$id" params={{ id: eventMatch[1] }} onClick={onClick} className={className}>{children}</Link>;
  const noticeMatch = link.match(/^\/notices\/([^/]+)$/);
  if (noticeMatch) return <Link to="/notices/$id" params={{ id: noticeMatch[1] }} onClick={onClick} className={className}>{children}</Link>;
  if (link === "/attendance") return <Link to="/attendance" onClick={onClick} className={className}>{children}</Link>;
  if (link === "/certificates") return <Link to="/certificates" onClick={onClick} className={className}>{children}</Link>;
  if (link === "/notices") return <Link to="/notices" onClick={onClick} className={className}>{children}</Link>;
  return <Link to={link as any} onClick={onClick} className={className}>{children}</Link>;
}

function NotifBody({ n }: { n: any }) {
  return (
    <>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium">{n.title}</p>
                  <Badge variant="outline" className="text-[10px]">{n.kind}</Badge>
                  {!n.read_at && <Badge variant="secondary" className="text-[10px]">new</Badge>}
                </div>
                {n.body && <p className="text-sm text-muted-foreground mt-1">{n.body}</p>}
                <div className="flex items-center gap-3 mt-2">
                  <p className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</p>
                  {n.link && <span className="text-xs text-primary">Open →</span>}
                </div>
    </>
  );
}