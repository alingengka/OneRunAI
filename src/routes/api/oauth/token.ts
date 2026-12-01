/** Token endpoint for the Claude connector's sign-in (src/lib/api/oauth.server.ts). */
import { createFileRoute } from "@tanstack/react-router";

const oauth = () => import("@/lib/api/oauth.server");

export const Route = createFileRoute("/api/oauth/token")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleToken, supabaseStore } = await oauth();
        return handleToken(request, await supabaseStore());
      },
      OPTIONS: async () => (await oauth()).preflight(),
    },
  },
});
