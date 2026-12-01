/**
 * What the consent page and the account page ask OneRun's OAuth server
 * (src/lib/api/oauth.server.ts). This file ships to the browser; the server
 * code is loaded inside the handlers.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const oauth = () => import("./oauth.server");

const authorizeParams = z.object({
  response_type: z.string().max(40).optional(),
  client_id: z.string().max(100).optional(),
  redirect_uri: z.string().max(2000).optional(),
  code_challenge: z.string().max(200).optional(),
  code_challenge_method: z.string().max(20).optional(),
  state: z.string().max(2000).optional(),
  scope: z.string().max(500).optional(),
  resource: z.string().max(2000).optional(),
});

const issuer = async () => {
  const { getRequest } = await import("@tanstack/react-start/server");
  return (await oauth()).originOf(getRequest());
};

/** Who is asking, before the person decides (no sign-in needed to read it). */
export const describeAuthorization = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => authorizeParams.parse(data))
  .handler(async ({ data }) => {
    const { checkAuthorize, supabaseStore } = await oauth();
    const checked = await checkAuthorize(data, await supabaseStore(), await issuer());
    return checked.ok
      ? { ok: true as const, clientName: checked.client.name, trust: checked.trust }
      : { ok: false as const, message: checked.message, redirect: checked.redirect ?? null };
  });

/** The signed-in person allows or refuses; returns where to send the browser. */
export const decideAuthorization = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ approve: z.boolean(), params: authorizeParams }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { approveAuthorize, denyAuthorize, supabaseStore } = await oauth();
    const store = await supabaseStore();
    return data.approve
      ? approveAuthorize(data.params, context.userId, store, await issuer())
      : denyAuthorize(data.params, store, await issuer());
  });

export const listConnectedApps = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { connectedApps, supabaseStore } = await oauth();
    return connectedApps(context.userId, await supabaseStore());
  });

export const disconnectConnectedApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ clientId: z.string().max(100) }).parse(data))
  .handler(async ({ data, context }) => {
    const { disconnectApp, supabaseStore } = await oauth();
    await disconnectApp(context.userId, data.clientId, await supabaseStore());
    return { ok: true };
  });
