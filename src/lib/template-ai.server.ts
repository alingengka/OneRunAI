/**
 * "✦ ให้ AI ช่วย" for template cards: Gemini reads the captions (text and
 * times only, never the video) and suggests the opening title, big-word cards
 * at the moments they are said, and an end card.
 */
import { z } from "zod";
import { GEMINI_TRANSCRIBE_MODEL, geminiChat } from "./ai-providers.server";
import { ITEM_DURATION, type TemplateItem } from "./template-items";

export const suggestInput = z.object({
  language: z.enum(["lo", "th", "en"]).default("lo"),
  duration: z
    .number()
    .min(1)
    .max(4 * 60 * 60),
  lines: z
    .array(
      z.object({
        start: z.number().min(0),
        end: z.number().min(0),
        text: z.string().max(400),
      }),
    )
    .min(1)
    .max(600),
});
export type SuggestInput = z.infer<typeof suggestInput>;

const LANGUAGE: Record<SuggestInput["language"], string> = {
  lo: "Lao",
  th: "Thai",
  en: "English",
};

const reply = z.object({
  title: z.object({ small: z.string().optional(), text: z.string() }).optional(),
  cards: z
    .array(
      z.object({
        at: z.number(),
        small: z.string().optional(),
        text: z.string(),
        foot: z.string().optional(),
        tone: z.enum(["light", "dark", "accent"]).optional(),
      }),
    )
    .default([]),
  end: z.object({ text: z.string(), foot: z.string().optional() }).optional(),
});

export function suggestPrompt(input: SuggestInput): string {
  return [
    `You edit short vertical talking-head videos in ${LANGUAGE[input.language]} in the "Podcast Cards" style:`,
    "the speaker is full screen, and at a few key moments a full-screen card shows the key words in big letters.",
    "From the timed captions, return JSON only, in this shape:",
    '{"title":{"small":"…","text":"…"},"cards":[{"at":12.3,"small":"…","text":"…","foot":"…","tone":"light"}],"end":{"text":"…","foot":"…"}}',
    "Rules:",
    `- Write every text in ${LANGUAGE[input.language]}, in the speaker's own words where possible. Keep spelling exactly as in the captions.`,
    '- title.text: a hook of 2 to 6 words that makes people stay; title.small is optional ("" if none).',
    "- cards: 3 to 6 cards for the strongest ideas, numbers or punchlines, spread through the video, not in the first 3 seconds.",
    '  at = the caption start time (seconds) when the idea is said. text = 1 to 4 big words. small/foot are optional short lines ("" if none).',
    '  tone: mostly "light", sometimes "dark" or "accent" for variety.',
    "- Wrap exactly one key word of each text in *asterisks* to colour it.",
    "- end.text: a short call to follow or comment; end.foot optional.",
    "- No emoji, no hashtags, no quotes around the JSON.",
    `Video length: ${input.duration.toFixed(1)} s. Captions:`,
    ...input.lines.map((line) => `[${line.start.toFixed(1)}–${line.end.toFixed(1)}] ${line.text}`),
  ].join("\n");
}

const clean = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
const round = (v: number) => Math.round(v * 10) / 10;

/** Reads Gemini's answer into items that fit the video and never overlap. */
export function itemsFromReply(raw: string, duration: number): TemplateItem[] {
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  const parsed = reply.safeParse(JSON.parse(json || "{}"));
  if (!parsed.success) throw new Error("AI ตอบกลับในรูปแบบที่อ่านไม่ได้ ลองใหม่อีกครั้ง");
  const answer = parsed.data;
  const items: TemplateItem[] = [];
  const titleEnd = Math.min(ITEM_DURATION.title, duration);
  if (answer.title && clean(answer.title.text)) {
    items.push({
      id: "ti-title",
      kind: "title",
      start: 0,
      end: round(titleEnd),
      text: clean(answer.title.text),
      ...(clean(answer.title.small) ? { small: clean(answer.title.small) } : {}),
    });
  }
  const endLength = ITEM_DURATION.end;
  const endStart = Math.max(titleEnd, duration - endLength);
  let last = titleEnd;
  const cards = [...answer.cards].sort((a, b) => a.at - b.at);
  for (const [i, card] of cards.entries()) {
    const text = clean(card.text);
    if (!text) continue;
    const start = Math.max(card.at, last + 0.4);
    const end = Math.min(start + ITEM_DURATION.card, endStart);
    if (end - start < 0.8) continue;
    items.push({
      id: `ti-ai-${i}`,
      kind: "card",
      start: round(start),
      end: round(end),
      text,
      tone: card.tone ?? "light",
      ...(clean(card.small) ? { small: clean(card.small) } : {}),
      ...(clean(card.foot) ? { foot: clean(card.foot) } : {}),
    });
    last = end;
    if (items.filter((item) => item.kind === "card").length >= 8) break;
  }
  if (answer.end && clean(answer.end.text) && duration - endStart >= 1) {
    items.push({
      id: "ti-end",
      kind: "end",
      start: round(endStart),
      end: round(duration),
      text: clean(answer.end.text),
      ...(clean(answer.end.foot) ? { foot: clean(answer.end.foot) } : {}),
    });
  }
  return items;
}

export async function suggestTemplateItems(input: SuggestInput): Promise<TemplateItem[]> {
  // the newer flash model: it writes Lao well, and older ones are retired for new keys
  const content = await geminiChat(
    GEMINI_TRANSCRIBE_MODEL,
    [{ role: "user", content: suggestPrompt(input) }],
    "Template suggestions",
    { temperature: 0.6, timeoutMs: 45_000 },
  );
  return itemsFromReply(content, input.duration);
}
