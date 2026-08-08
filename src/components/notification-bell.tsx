import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { Bell } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { useState, type ReactNode } from "react";

type Notification = {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  kind: string;
  read_at: string | null;
  created_at: string;
};

export function NotificationBell() {
  const { data: me } = useCurrentUser();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: notifs } = useQuery({
    queryKey: ["notifications", me?.id],
    enabled: !!me?.id,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("notifications")
        .select("id,title,body,link,kind,read_at,created_at")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as Notification[];
    },
  });

  const unread = (notifs ?? []).filter(n => !n.read_at).length;

  const markAllRead = useMutation({
    mutationFn: async () => {
      const ids = (notifs ?? []).filter(n => !n.read_at).map(n => n.id);
      if (!ids.length) return;
      await (supabase as any).from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  if (!me) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold grid place-items-center">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between p-3 border-b">
          <p className="font-semibold text-sm">Notifications</p>
          {unread > 0 && (
            <button className="text-xs text-primary hover:underline" onClick={() => markAllRead.mutate()}>
              Mark all read
            </button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {(notifs ?? []).length === 0 && (
            <p className="p-6 text-sm text-muted-foreground text-center">No notifications</p>
          )}
          {(notifs ?? []).map(n => (
            <NotifItem key={n.id} n={n} onClick={() => setOpen(false)} />
          ))}
        </div>
        <div className="border-t p-2">
          <Link to="/notifications" onClick={() => setOpen(false)}
            className="block text-center text-sm text-primary hover:underline py-1">
            View all
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function NotifItem({ n, onClick }: { n: Notification; onClick: () => void }) {
  const qc = useQueryClient();
  const markRead = async () => {
    if (!n.read_at) {
      await (supabase as any).from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
      qc.invalidateQueries({ queryKey: ["notifications"] });
    }
    onClick();
  };
  const content = (
    <div className={`p-3 border-b hover:bg-muted/50 transition ${!n.read_at ? "bg-primary/5" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{n.title}</p>
        {!n.read_at && <Badge variant="secondary" className="text-[10px] shrink-0">new</Badge>}
      </div>
      {n.body && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.body}</p>}
      <p className="text-[10px] text-muted-foreground mt-1">{new Date(n.created_at).toLocaleString()}</p>
    </div>
  );
  if (n.link) return <NotificationLink link={n.link} onClick={markRead}>{content}</NotificationLink>;
  return <button type="button" onClick={markRead} className="block w-full text-left cursor-pointer">{content}</button>;
}

function NotificationLink({ link, onClick, children }: { link: string; onClick: () => void; children: ReactNode }) {
  const eventMatch = link.match(/^\/events\/([^/]+)$/);
  if (eventMatch) return <Link to="/events/$id" params={{ id: eventMatch[1] }} onClick={onClick} className="block cursor-pointer">{children}</Link>;
  const noticeMatch = link.match(/^\/notices\/([^/]+)$/);
  if (noticeMatch) return <Link to="/notices/$id" params={{ id: noticeMatch[1] }} onClick={onClick} className="block cursor-pointer">{children}</Link>;
  if (link === "/attendance") return <Link to="/attendance" onClick={onClick} className="block cursor-pointer">{children}</Link>;
  if (link === "/certificates") return <Link to="/certificates" onClick={onClick} className="block cursor-pointer">{children}</Link>;
  if (link === "/notices") return <Link to="/notices" onClick={onClick} className="block cursor-pointer">{children}</Link>;
  const taskMatch = link.match(/^\/tasks\/([^/]+)$/);
  if (taskMatch) return <Link to="/tasks/$id" params={{ id: taskMatch[1] }} onClick={onClick} className="block cursor-pointer">{children}</Link>;
  if (link === "/tasks") return <Link to="/tasks" onClick={onClick} className="block cursor-pointer">{children}</Link>;
  return <Link to={link as any} onClick={onClick} className="block cursor-pointer">{children}</Link>;
}