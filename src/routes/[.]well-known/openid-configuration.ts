/** The same metadata where clients that look for OpenID Connect first try. */
import { createFileRoute } from "@tanstack/react-router";

const oauth = () => import("@/lib/api/oauth.server");

export const Route = createFileRoute("/.well-known/openid-configuration")({
  server: {
    handlers: {
      GET: async ({ request }) => (await oauth()).authServerMetadata(request),
      OPTIONS: async () => (await oauth()).preflight(),
    },
  },
});
