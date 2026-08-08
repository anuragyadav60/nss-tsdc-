import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const sb = supabase as any;

export interface EventManagerRow {
  id: string;
  event_id: string;
  user_id: string;
  assigned_at: string;
  assigned_by: string | null;
  removed_at: string | null;
  is_active: boolean;
  full_name: string | null;
  avatar_url: string | null;
  community_role: string | null;
  assigned_by_name: string | null;
}

export interface EventManagerStats {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  community_role: string | null;
  total_events: number;
  upcoming_events: number;
  ongoing_events: number;
  completed_events: number;
  avg_attendance: number;
  hours_generated: number;
  certificates_generated: number;
  feedback_score: number;
  completion_rate: number;
  last_assigned_at: string | null;
}

async function decorate(rows: any[]): Promise<EventManagerRow[]> {
  if (!rows.length) return [];
  const ids = Array.from(new Set(rows.flatMap((r) => [r.user_id, r.assigned_by].filter(Boolean))));
  const [profRes, teamRes] = await Promise.all([
    sb.from("profiles").select("id, full_name, avatar_url").in("id", ids),
    sb.from("community_team").select("user_id, is_active, community_roles(name)").in("user_id", ids).eq("is_active", true),
  ]);
  const prof = new Map<string, any>((profRes.data ?? []).map((p: any) => [p.id, p]));
  const roles = new Map<string, string>();
  for (const t of (teamRes.data ?? []) as any[]) {
    const name = t.community_roles?.name;
    if (!name) continue;
    roles.set(t.user_id, roles.has(t.user_id) ? `${roles.get(t.user_id)}, ${name}` : name);
  }
  return rows.map((r) => ({
    ...r,
    full_name: prof.get(r.user_id)?.full_name ?? null,
    avatar_url: prof.get(r.user_id)?.avatar_url ?? null,
    community_role: roles.get(r.user_id) ?? null,
    assigned_by_name: r.assigned_by ? (prof.get(r.assigned_by)?.full_name ?? null) : null,
  }));
}

/** Active managers of one event, with profile + community role resolved. */
export function useEventManagers(eventId?: string) {
  return useQuery({
    queryKey: ["event-managers", eventId],
    enabled: !!eventId,
    queryFn: async () => {
      const { data, error } = await sb
        .from("event_managers")
        .select("id, event_id, user_id, assigned_at, assigned_by, removed_at, is_active")
        .eq("event_id", eventId)
        .eq("is_active", true)
        .order("assigned_at");
      if (error) throw error;
      return decorate(data ?? []);
    },
  });
}

/** Events a volunteer manages (active assignments) with event status. */
export function useManagedEvents(userId?: string | null) {
  return useQuery({
    queryKey: ["managed-events", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await sb
        .from("event_managers")
        .select("id, assigned_at, event:events(id, title, start_at, end_at, status)")
        .eq("user_id", userId)
        .eq("is_active", true)
        .order("assigned_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
}

/** All active managed events (admin dashboard buckets). */
export function useAllManagedEvents(enabled = true) {
  return useQuery({
    queryKey: ["managed-events", "all"],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await sb
        .from("event_managers")
        .select("id, user_id, assigned_at, event:events(id, title, start_at, end_at, status)")
        .eq("is_active", true);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
}

/** Manager performance metrics (all managers, or one). */
export function useEventManagerStats(userId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ["event-manager-stats", userId ?? "all"],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("event_manager_stats", { _user_id: userId ?? null });
      if (error) throw error;
      const num = (v: any) => Number(v) || 0;
      return ((data ?? []) as any[]).map((r) => ({
        ...r,
        total_events: num(r.total_events),
        upcoming_events: num(r.upcoming_events),
        ongoing_events: num(r.ongoing_events),
        completed_events: num(r.completed_events),
        avg_attendance: num(r.avg_attendance),
        hours_generated: num(r.hours_generated),
        certificates_generated: num(r.certificates_generated),
        feedback_score: num(r.feedback_score),
        completion_rate: num(r.completion_rate),
      })) as EventManagerStats[];
    },
  });
}

/** Assignment / removal / completion / attendance-approval timeline. */
export function useManagerTimeline(opts: { userId?: string | null; eventId?: string | null }) {
  const { userId, eventId } = opts;
  return useQuery({
    queryKey: ["manager-timeline", userId ?? null, eventId ?? null],
    enabled: !!(userId || eventId),
    queryFn: async () => {
      let q = sb
        .from("event_manager_events")
        .select("id, event_id, user_id, event_type, actor_id, note, metadata, created_at, event:events(title)")
        .order("created_at", { ascending: false })
        .limit(100);
      if (userId) q = q.eq("user_id", userId);
      if (eventId) q = q.eq("event_id", eventId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
}

function invalidate(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["event-managers"] });
  qc.invalidateQueries({ queryKey: ["managed-events"] });
  qc.invalidateQueries({ queryKey: ["event-manager-stats"] });
  qc.invalidateQueries({ queryKey: ["manager-timeline"] });
  qc.invalidateQueries({ queryKey: ["notifications"] });
}

export function useAssignEventManagers(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userIds: string[]) => {
      const { data, error } = await sb.rpc("assign_event_managers", { _event_id: eventId, _user_ids: userIds });
      if (error) throw error;
      return Number(data) || 0;
    },
    onSuccess: () => invalidate(qc),
  });
}

export function useRemoveEventManager(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await sb.rpc("remove_event_manager", { _event_id: eventId, _user_id: userId });
      if (error) throw error;
    },
    onSuccess: () => invalidate(qc),
  });
}
