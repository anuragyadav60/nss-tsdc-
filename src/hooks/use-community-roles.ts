import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface CommunityRoleOption {
  id: string;
  name: string;
  tier: number;
  display_order: number;
  members: number;
}

/** Active community roles with live member counts (used for role-based task assignment). */
export function useCommunityRoleOptions(enabled = true) {
  return useQuery({
    queryKey: ["community-role-options"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const [rolesRes, teamRes] = await Promise.all([
        (supabase as any).from("community_roles").select("id, name, tier, display_order, is_archived").order("display_order"),
        (supabase as any).from("community_team").select("role_id, is_active").eq("is_active", true),
      ]);
      if (rolesRes.error) throw rolesRes.error;
      if (teamRes.error) throw teamRes.error;
      const counts = new Map<string, number>();
      for (const t of (teamRes.data ?? []) as any[]) counts.set(t.role_id, (counts.get(t.role_id) ?? 0) + 1);
      return ((rolesRes.data ?? []) as any[])
        .filter((r) => !r.is_archived)
        .map((r) => ({ id: r.id, name: r.name, tier: r.tier, display_order: r.display_order, members: counts.get(r.id) ?? 0 })) as CommunityRoleOption[];
    },
  });
}
