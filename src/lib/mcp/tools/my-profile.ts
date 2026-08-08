import { createClient } from "@supabase/supabase-js";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";

function sb(ctx: ToolContext) {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default defineTool({
  name: "my_profile",
  title: "My NSS profile",
  description: "Return the signed-in volunteer's profile, roles, and total NSS hours.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const client = sb(ctx);
    const uid = ctx.getUserId()!;
    const [profile, roles, hours] = await Promise.all([
      client.from("profiles").select("id, full_name, email, phone, department, year, roll_number").eq("id", uid).maybeSingle(),
      client.from("user_roles").select("role").eq("user_id", uid),
      client.from("hours_log").select("hours").eq("user_id", uid),
    ]);
    if (profile.error) return { content: [{ type: "text", text: profile.error.message }], isError: true };
    const total = (hours.data ?? []).reduce((a: number, r: { hours: number }) => a + Number(r.hours || 0), 0);
    const payload = {
      profile: profile.data,
      roles: (roles.data ?? []).map((r: { role: string }) => r.role),
      total_hours: total,
    };
    return { content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: payload };
  },
});