import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Batch-resolve signed URLs for a list of profile-photos storage paths. */
export function useSignedAvatars(paths: (string | null | undefined)[]) {
  const clean = Array.from(new Set(paths.filter((p): p is string => !!p && !p.startsWith("http"))));
  const key = clean.slice().sort().join("|");
  return useQuery({
    queryKey: ["signed-avatars", key],
    enabled: clean.length > 0,
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const map: Record<string, string> = {};
      await Promise.all(
        clean.map(async (p) => {
          const { data } = await supabase.storage.from("profile-photos").createSignedUrl(p, 60 * 60);
          if (data?.signedUrl) map[p] = data.signedUrl;
        }),
      );
      return map;
    },
  });
}

export function resolveAvatar(path: string | null | undefined, map?: Record<string, string>) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return map?.[path] ?? null;
}