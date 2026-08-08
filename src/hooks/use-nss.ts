import { useQuery, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ActivityStatus } from "@/hooks/use-activity";

/**
 * UNIFIED NSS CALCULATION ENGINE (client side of public.nss_totals).
 * Every page must read totals from here — never recompute hours/events/
 * certificates/attendance locally.
 */
export interface NssTotals {
  user_id: string;
  full_name: string | null;
  roll_number: string | null;
  department: string | null;
  year: number | null;
  avatar_url: string | null;
  community_role: string | null;
  status: ActivityStatus;
  attention_score: number;
  attendance_hours: number;
  manual_hours: number;
  current_hours: number;
  historical_hours: number;
  total_hours: number;
  current_events: number;
  historical_events: number;
  total_events: number;
  registered_events: number;
  attendance_pct: number;
  current_certificates: number;
  historical_certificates: number;
  total_certificates: number;
  recent_events: number;
  last_attendance_at: string | null;
  pending_tasks: number;
  completed_tasks: number;
  joined_at: string | null;
}

const num = (v: any) => Number(v) || 0;

function normalize(r: any): NssTotals {
  return {
    ...r,
    attention_score: num(r.attention_score),
    attendance_hours: num(r.attendance_hours),
    manual_hours: num(r.manual_hours),
    current_hours: num(r.current_hours),
    historical_hours: num(r.historical_hours),
    total_hours: num(r.total_hours),
    current_events: num(r.current_events),
    historical_events: num(r.historical_events),
    total_events: num(r.total_events),
    registered_events: num(r.registered_events),
    attendance_pct: num(r.attendance_pct),
    current_certificates: num(r.current_certificates),
    historical_certificates: num(r.historical_certificates),
    total_certificates: num(r.total_certificates),
    recent_events: num(r.recent_events),
    pending_tasks: num(r.pending_tasks),
    completed_tasks: num(r.completed_tasks),
  } as NssTotals;
}

async function fetchTotals(userId: string | null) {
  const { data, error } = await (supabase as any).rpc("nss_totals", { _user_id: userId });
  if (error) throw error;
  return ((data ?? []) as any[]).map(normalize);
}

/** Merged NSS totals for everyone (non-admins are scoped to themselves by the DB). */
export function useNssTotals(enabled = true) {
  return useQuery({
    queryKey: ["nss-totals", "all"],
    enabled,
    staleTime: 30_000,
    queryFn: () => fetchTotals(null),
  });
}

/** Merged NSS totals for a single volunteer. */
export function useNssTotal(userId?: string | null) {
  return useQuery({
    queryKey: ["nss-totals", userId],
    enabled: !!userId,
    staleTime: 30_000,
    queryFn: async () => (await fetchTotals(userId!))[0] ?? null,
  });
}

/** Call after anything that changes hours / attendance / historical data / certificates. */
export function invalidateNss(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ["nss-totals"] });
  qc.invalidateQueries({ queryKey: ["volunteer-activity"] });
  qc.invalidateQueries({ queryKey: ["volunteer-activity-one"] });
  qc.invalidateQueries({ queryKey: ["volunteer-directory"] });
  qc.invalidateQueries({ queryKey: ["leaderboard"] });
  qc.invalidateQueries({ queryKey: ["reports"] });
  qc.invalidateQueries({ queryKey: ["hours"] });
  qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
}

/** Present a row with or without historical data merged in. */
export function viewTotals(r: NssTotals, includeHistorical: boolean) {
  if (includeHistorical) {
    return {
      hours: r.total_hours,
      events: r.total_events,
      certificates: r.total_certificates,
      attendancePct: r.attendance_pct,
    };
  }
  const reg = Math.max(0, r.registered_events - r.historical_events);
  return {
    hours: r.current_hours,
    events: r.current_events,
    certificates: r.current_certificates,
    attendancePct: reg > 0 ? Math.round((r.current_events / reg) * 1000) / 10 : 0,
  };
}
