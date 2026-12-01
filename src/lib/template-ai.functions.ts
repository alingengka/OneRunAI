/** The editor's "✦ ให้ AI ช่วย" for template cards (src/lib/template-ai.server.ts). */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { suggestInput } from "./template-ai.server";

export const suggestTemplateCards = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => suggestInput.parse(data))
  .handler(async ({ data, context }) => {
    const { assertAccess } = await import("./account.server");
    await assertAccess(context.userId);
    const { suggestTemplateItems } = await import("./template-ai.server");
    return suggestTemplateItems(data);
  });
