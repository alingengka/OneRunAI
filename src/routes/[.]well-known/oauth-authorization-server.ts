/** OAuth server metadata for the Claude connector's sign-in (RFC 8414). */
import { createFileRoute } from "@tanstack/react-router";

const oauth = () => import("@/lib/api/oauth.server");

export const Route = createFileRoute("/.well-known/oauth-authorization-server")({
  server: {
    handlers: {
      GET: async ({ request }) => (await oauth()).authServerMetadata(request),
      OPTIONS: async () => (await oauth()).preflight(),
    },
  },
});
