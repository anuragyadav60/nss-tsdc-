import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { useCurrentUser } from "@/hooks/use-current-user";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  LayoutDashboard, Users, CalendarDays, ClipboardCheck, Clock, Award,
  ImageIcon, Megaphone, BarChart3, Shield, LogOut, Menu, UserRound, Trophy, Bell, UsersRound, CheckSquare, History,
  MessageSquareWarning,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { NotificationBell } from "@/components/notification-bell";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, all: true },
  { to: "/students", label: "Students", icon: Users, adminOnly: true },
  { to: "/volunteers", label: "Volunteer Directory", icon: UsersRound, adminOnly: true },
  { to: "/events", label: "Events", icon: CalendarDays, all: true },
  { to: "/attendance", label: "Attendance", icon: ClipboardCheck, all: true },
  { to: "/tasks", label: "Tasks", icon: CheckSquare, all: true },
  { to: "/hours", label: "NSS Hours", icon: Clock, all: true },
  { to: "/historical", label: "Historical Data", icon: History, all: true },
  { to: "/certificates", label: "Certificates", icon: Award, all: true },
  { to: "/leaderboard", label: "Leaderboard", icon: Trophy, all: true },
  { to: "/team", label: "Community Team", icon: UsersRound, all: true },
  { to: "/gallery", label: "Gallery", icon: ImageIcon, all: true },
  { to: "/notices", label: "Notices", icon: Megaphone, all: true },
  { to: "/complaints", label: "Complaints", icon: MessageSquareWarning, all: true },
  { to: "/notifications", label: "Notifications", icon: Bell, all: true },
  { to: "/reports", label: "Reports", icon: BarChart3, adminOnly: true },
  { to: "/admin", label: "Administration", icon: Shield, superOnly: true },
  { to: "/profile", label: "My Profile", icon: UserRound, all: true },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { data: me, isLoading: isUserLoading } = useCurrentUser();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);

  const items = NAV.filter((n) => {
    if ("superOnly" in n && n.superOnly) return me?.isSuperAdmin;
    if ("adminOnly" in n && n.adminOnly) return me?.isAdmin;
    return true;
  });

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", search: { next: undefined }, replace: true });
  };

  const initials = (me?.profile?.full_name || me?.email || "U").split(" ").map(s=>s[0]).slice(0,2).join("").toUpperCase();
  const roleLabel = me?.isSuperAdmin ? "Super Admin" : me?.isAdmin ? "Admin" : "Volunteer";

  return (
    <div className="min-h-screen flex bg-background">
      <aside className={cn(
        "fixed inset-y-0 left-0 w-64 bg-sidebar text-sidebar-foreground z-40 transform transition-transform md:translate-x-0 md:static md:flex md:flex-col",
        open ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="p-5 border-b border-sidebar-border">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-sidebar-primary grid place-items-center font-bold">NSS</div>
            <div>
              <p className="font-semibold">NSS Portal</p>
              <p className="text-xs opacity-70">Not Me, But You</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {isUserLoading && (
            <p className="px-3 py-2 text-xs text-sidebar-foreground/70">Loading navigation…</p>
          )}
          {items.map((n) => {
            const active = path === n.to || path.startsWith(n.to + "/");
            const Icon = n.icon;
            return (
              <Link key={n.to} to={n.to} onClick={()=>setOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition",
                  active ? "bg-sidebar-primary text-sidebar-primary-foreground" : "hover:bg-sidebar-accent"
                )}>
                <Icon className="h-4 w-4" />{n.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 border-t border-sidebar-border">
          <div className="flex items-center gap-3 mb-2">
            <Avatar className="h-9 w-9"><AvatarFallback>{initials}</AvatarFallback></Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{isUserLoading ? "Loading user…" : me?.profile?.full_name || me?.email}</p>
              <p className="text-xs opacity-70">{roleLabel}</p>
            </div>
          </div>
          <Button variant="secondary" size="sm" className="w-full" onClick={signOut}>
            <LogOut className="h-4 w-4 mr-2" />Sign out
          </Button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center gap-3 p-3 border-b bg-card md:justify-end">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={()=>setOpen(v=>!v)}><Menu className="h-5 w-5" /></Button>
          <p className="font-semibold md:hidden flex-1">NSS Portal</p>
          <NotificationBell />
        </header>
        <main className="flex-1 p-4 md:p-8 overflow-x-hidden">{children}</main>
      </div>
      {open && <div className="fixed inset-0 bg-black/40 z-30 md:hidden" onClick={()=>setOpen(false)} />}
    </div>
  );
}