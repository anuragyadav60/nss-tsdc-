import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Map of user_id -> community designation labels (e.g. "Digital Head").
 * Community designations are display-only and never grant app permissions.
 */
export function useDesignations() {
  return useQuery({
    queryKey: ["community-designations"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("community_team")
        .select("user_id, is_active, role:community_roles(name, display_order)")
        .eq("is_active", true);
      if (error) throw error;
      const map: Record<string, string[]> = {};
      for (const row of (data ?? []) as any[]) {
        const name = row.role?.name;
        if (!name) continue;
        map[row.user_id] = [...(map[row.user_id] ?? []), name];
      }
      return map;
    },
  });
}