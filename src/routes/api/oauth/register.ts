/** Dynamic client registration (RFC 7591) for the Claude connector's sign-in (src/lib/api/oauth.server.ts). */
import { createFileRoute } from "@tanstack/react-router";

const oauth = () => import("@/lib/api/oauth.server");

export const Route = createFileRoute("/api/oauth/register")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleRegister, supabaseStore } = await oauth();
        return handleRegister(request, await supabaseStore());
      },
      OPTIONS: async () => (await oauth()).preflight(),
    },
  },
});
