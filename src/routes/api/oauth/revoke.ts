/** Token revocation (RFC 7009) for the Claude connector's sign-in (src/lib/api/oauth.server.ts). */
import { createFileRoute } from "@tanstack/react-router";

const oauth = () => import("@/lib/api/oauth.server");

export const Route = createFileRoute("/api/oauth/revoke")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleRevoke, supabaseStore } = await oauth();
        return handleRevoke(request, await supabaseStore());
      },
      OPTIONS: async () => (await oauth()).preflight(),
    },
  },
});
