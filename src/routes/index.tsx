import { createFileRoute } from "@tanstack/react-router";
import { redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    throw redirect({ to: data.session ? "/dashboard" : "/auth" });
  },
  head: () => ({
    meta: [
      { title: "NSS Management Portal" },
      { name: "description", content: "National Service Scheme — volunteers, events, attendance, hours, certificates." },
    ],
  }),
  component: Index,
});

function Index() {
  return null;
}
