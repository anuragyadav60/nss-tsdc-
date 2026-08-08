import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ActivityStatus = "highly_active" | "active" | "moderate" | "needs_attention" | "inactive";

export interface ActivityRow {
  user_id: string;
  full_name: string | null;
  roll_number: string | null;
  department: string | null;
  year: number | null;
  avatar_url: string | null;
  current_hours: number;
  historical_hours: number;
  total_hours: number;
  current_events: number;
  historical_events: number;
  total_events: number;
  registered_events: number;
  attendance_pct: number;
  recent_events: number;
  last_attendance_at: string | null;
  pending_tasks: number;
  completed_tasks: number;
  community_role: string | null;
  status: ActivityStatus;
  attention_score: number;
}

export const ACTIVITY_ORDER: ActivityStatus[] = [
  "highly_active",
  "active",
  "moderate",
  "needs_attention",
  "inactive",
];

export const ACTIVITY_META: Record<ActivityStatus, { label: string; className: string }> = {
  highly_active: { label: "Highly active", className: "bg-primary text-primary-foreground" },
  active: { label: "Active", className: "bg-primary/70 text-primary-foreground" },
  moderate: { label: "Moderately active", className: "bg-amber-500 text-white" },
  needs_attention: { label: "Needs attention", className: "bg-orange-600 text-white" },
  inactive: { label: "Inactive", className: "bg-destructive text-destructive-foreground" },
};

export function activityMeta(status: string | null | undefined) {
  return ACTIVITY_META[(status as ActivityStatus) ?? "inactive"] ?? ACTIVITY_META.inactive;
}

function normalize(r: any): ActivityRow {
  return {
    ...r,
    current_hours: Number(r.current_hours) || 0,
    historical_hours: Number(r.historical_hours) || 0,
    total_hours: Number(r.total_hours) || 0,
    current_events: Number(r.current_events) || 0,
    historical_events: Number(r.historical_events) || 0,
    total_events: Number(r.total_events) || 0,
    registered_events: Number(r.registered_events) || 0,
    attendance_pct: Number(r.attendance_pct) || 0,
    recent_events: Number(r.recent_events) || 0,
    pending_tasks: Number(r.pending_tasks) || 0,
    completed_tasks: Number(r.completed_tasks) || 0,
    attention_score: Number(r.attention_score) || 0,
  } as ActivityRow;
}

async function fetchActivity(userId: string | null) {
  const { data, error } = await (supabase as any).rpc("volunteer_activity", { _user_id: userId });
  if (error) throw error;
  return ((data ?? []) as any[]).map(normalize);
}

/** All volunteers (admins only — the DB scopes non-admins to themselves). */
export function useVolunteerActivity(enabled = true) {
  return useQuery({
    queryKey: ["volunteer-activity"],
    enabled,
    staleTime: 60_000,
    queryFn: () => fetchActivity(null),
  });
}

/** Activity summary for one volunteer (self, or anyone when admin). */
export function useMyActivity(userId?: string) {
  return useQuery({
    queryKey: ["volunteer-activity-one", userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => (await fetchActivity(userId!))[0] ?? null,
  });
}

export interface DirectoryParams {
  search?: string;
  status?: string;
  department?: string;
  sort?: string;
  dir?: string;
  page?: number;
  pageSize?: number;
}

/** Server-side paginated / filtered / sorted volunteer directory (admins only). */
export function useVolunteerDirectory(p: DirectoryParams, enabled = true) {
  const pageSize = p.pageSize ?? 25;
  const page = Math.max(1, p.page ?? 1);
  return useQuery({
    queryKey: ["volunteer-directory", p.search, p.status, p.department, p.sort, p.dir, page, pageSize],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("volunteer_directory", {
        _search: p.search || null,
        _status: p.status || "all",
        _department: p.department || "all",
        _sort: p.sort || "name",
        _dir: p.dir || "asc",
        _limit: pageSize,
        _offset: (page - 1) * pageSize,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return {
        rows: (((row?.rows ?? []) as any[]) || []).map(normalize),
        total: Number(row?.total ?? 0),
      };
    },
  });
}

export function useDepartments(enabled = true) {
  return useQuery({
    queryKey: ["volunteer-departments"],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("volunteer_departments");
      if (error) throw error;
      return ((data ?? []) as any[]).map((d) => d.department as string).filter(Boolean);
    },
  });
}

export interface ActivitySettings {
  active_min_hours: number;
  active_min_events: number;
  active_min_attendance: number;
  active_min_recent: number;
  mod_min_hours: number;
  mod_min_events: number;
  mod_min_attendance: number;
  mod_min_recent: number;
  high_min_hours: number;
  high_min_events: number;
  high_min_attendance: number;
  high_min_recent: number;
  attn_min_hours: number;
  attn_min_attendance: number;
  attn_inactive_days: number;
  recent_days: number;
}

export function useActivitySettings() {
  return useQuery({
    queryKey: ["activity-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("activity_settings").select("*").maybeSingle();
      if (error) throw error;
      return data as (ActivitySettings & { id: boolean }) | null;
    },
  });
}
