import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "super_admin" | "admin" | "volunteer";

export interface CurrentUser {
  id: string;
  email: string | null;
  profile: {
    id: string;
    full_name: string;
    email: string | null;
    avatar_url: string | null;
    phone: string | null;
    department: string | null;
    year: number | null;
    roll_number: string | null;
  } | null;
  roles: AppRole[];
  isAdmin: boolean;
  isSuperAdmin: boolean;
}

export function useCurrentUser() {
  return useQuery({
    queryKey: ["current-user"],
    queryFn: async (): Promise<CurrentUser | null> => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) return null;

      const [profileRes, rolesRes] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email, avatar_url, phone, department, year, roll_number").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id),
      ]);

      if (profileRes.error) throw profileRes.error;
      if (rolesRes.error) throw rolesRes.error;

      const roles = (rolesRes.data ?? []).map((r) => r.role as AppRole);
      return {
        id: user.id,
        email: user.email ?? null,
        profile: profileRes.data ?? null,
        roles,
        isAdmin: roles.includes("admin") || roles.includes("super_admin"),
        isSuperAdmin: roles.includes("super_admin"),
      };
    },
    staleTime: 30_000,
    retry: 1,
  });
}