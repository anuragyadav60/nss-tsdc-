import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listEventsTool from "./tools/list-events";
import registerForEventTool from "./tools/register-for-event";
import cancelRegistrationTool from "./tools/cancel-registration";
import myProfileTool from "./tools/my-profile";
import myAttendanceTool from "./tools/my-attendance";
import listNoticesTool from "./tools/list-notices";

// Use the direct Supabase host (not the .lovable.cloud proxy) so mcp-js issuer
// discovery matches the token issuer. VITE_SUPABASE_PROJECT_ID is inlined by Vite.
const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp({
  name: "nss-portal-mcp",
  title: "NSS Portal",
  version: "0.1.0",
  instructions:
    "Tools for the NSS (National Service Scheme) volunteer portal. Use list_events to see events, register_for_event / cancel_registration to manage a volunteer's participation, my_profile / my_attendance to inspect the signed-in volunteer's data, and list_notices for announcements.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    listEventsTool,
    registerForEventTool,
    cancelRegistrationTool,
    myProfileTool,
    myAttendanceTool,
    listNoticesTool,
  ],
});