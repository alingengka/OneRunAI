/** The editor's "✦ ให้ AI ช่วย" for template cards (src/lib/template-ai.server.ts). */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { suggestInput } from "./template-ai.server";

export const suggestTemplateCards = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => suggestInput.parse(data))
  .handler(async ({ data, context }) => {
    // templates are for monthly and yearly members (a free trial sees them locked)
    const { assertMember } = await import("./account.server");
    await assertMember(context.userId);
    const { suggestTemplateItems } = await import("./template-ai.server");
    return suggestTemplateItems(data);
  });
