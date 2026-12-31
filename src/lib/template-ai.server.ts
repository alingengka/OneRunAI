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
  template: z
    .enum(["podcast", "explain", "reply", "top5", "sell", "glow", "diary", "tierlist"])
    .default("podcast"),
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
  bullets: z
    .array(z.object({ at: z.number(), items: z.array(z.string()).min(2).max(6) }))
    .default([]),
  comment: z.object({ name: z.string().optional(), text: z.string() }).optional(),
  ranks: z
    .array(z.object({ at: z.number(), num: z.union([z.string(), z.number()]), name: z.string() }))
    .default([]),
  price: z
    .object({
      at: z.number(),
      price: z.string(),
      old: z.string().optional(),
      sub: z.string().optional(),
    })
    .optional(),
  features: z
    .array(z.object({ at: z.number(), items: z.array(z.string()).min(2).max(5) }))
    .default([]),
  cta: z.object({ at: z.number(), text: z.string(), sub: z.string().optional() }).optional(),
  mixes: z
    .array(
      z.object({
        at: z.number(),
        l1: z.string().optional(),
        big: z.string(),
        l3: z.string().optional(),
        pos: z.enum(["left", "center", "right"]).optional(),
        script: z.boolean().optional(),
      }),
    )
    .default([]),
  tiers: z
    .array(z.object({ at: z.number(), tier: z.enum(["S", "A", "B", "C", "D"]), name: z.string() }))
    .default([]),
  diary: z
    .array(
      z.object({
        at: z.number(),
        kind: z.enum(["chapter", "head", "bubble", "tag"]),
        small: z.string().optional(),
        text: z.string(),
        foot: z.string().optional(),
        num: z.string().optional(),
        side: z.enum(["left", "right"]).optional(),
      }),
    )
    .default([]),
});

export function suggestPrompt(input: SuggestInput): string {
  const explain = input.template === "explain";
  const reply = input.template === "reply";
  const top5 = input.template === "top5";
  const sell = input.template === "sell";
  const glow = input.template === "glow";
  const diary = input.template === "diary";
  const tierlist = input.template === "tierlist";
  return [
    explain
      ? `You edit short vertical teaching videos in ${LANGUAGE[input.language]} in the "Explainer" style: white and navy full-screen cards build the key idea word by word, and topic bullets list steps or points.`
      : `You edit short vertical talking-head videos in ${LANGUAGE[input.language]} in the "Podcast Cards" style:`,
    tierlist
      ? 'This is a tier list video: the speaker ranks things into rows S (best), A, B, C, D. Return "tiers":[{"at":seconds,"tier":"S","name":"1-3 words"}]: one per item the speaker ranks, at the caption start time when they say which row it goes in, tier = the row they give it (if they only say good/bad, map best→S … worst→D), name = the item (short, or a single emoji if it fits). In this mode return "cards":[] and no * marks in names.'
      : diary
        ? 'Style "Daily Diary": a cute Pinterest / Gen Z vlog diary. title.small is a tiny pill like "my day"; title.text is the hook with one *word* (often a short English phrase) shown in handwriting. Also return "diary":[{"at":seconds,"kind":"chapter|head|bubble|tag","small":"…","text":"…","foot":"…","num":"","side":"left"}], 3 to 7 pieces through the video, not in the first 3 s: "chapter" when a new part of the day starts (small = a pill like "chapter 1" or "", text = 1-3 words with one *word* framed, e.g. "morning *routine*", foot = one short sentence or ""); "head" for numbered items or steps (num "1","2"…, text 1-4 words); "bubble" for a thought or a funny line the speaker says (text up to 10 words, side left or right); "tag" when food or a menu is shown (small "ເມນູ" or the label, text the dish). In this mode return "cards":[]. end.text is a short goodbye like "see you" with end.foot optional.'
        : glow
          ? 'Style "Pink Pop": the captions show one word at a time, and every 3 to 5 seconds a three-line keyword label pops in beside the speaker\'s head. Also return "mixes":[{"at":seconds,"l1":"1-3 small words","big":"1-2 words","l3":"1-3 words","pos":"right","script":false}]: one label every 3-5 s through the video (not in the first 3 s), at the caption start time when the idea is said; big = the single strongest word, shown huge in pink; l1/l3 are the words before and after it ("" if none); pos alternates "right" and "left" (sometimes "center"); script true for about one in three (italic serif lettering, for feelings or emphasis). In this mode return "cards":[] and no * marks.'
          : sell
            ? 'This video sells or reviews a product. Also return, when the speaker gives them: "price":{"at":seconds,"price":"99,000 ₭","old":"","sub":""} (the price exactly as said, with its currency; old = the price before a discount or ""; sub = a short condition like "today only" or ""); "features":[{"at":seconds,"items":["2-5 words","…"]}] (one list of 2-5 selling points, when the speaker lists them); "cta":{"at":seconds,"text":"2-3 words","sub":"…"} (the order button, near the end, e.g. "order now", sub how to order or ""). Use 2-4 cards only, never at the same time as the features list. Omit price if no price is said.'
            : top5
              ? 'This is a countdown / ranking video. Also return "ranks":[{"at":seconds,"num":"5","name":"2-5 words"}]: one per ranked item, at the caption start time when the speaker announces it, num as the speaker says it, name the item. In this mode return "cards":[] (each rank already opens with a full-screen number card).'
              : reply
                ? 'This video answers a viewer\'s comment or question: the comment is shown in a speech bubble for the whole video. Also return "comment":{"name":"","text":"…"}: the question or comment being answered, as the viewer would have written it (short, casual), taken from what the speaker reads out or answers; name is "" unless the speaker says it.'
                : explain
                  ? "The speaker is full screen between cards."
                  : "the speaker is full screen, and at a few key moments a full-screen card shows the key words in big letters.",
    "From the timed captions, return JSON only, in this shape:",
    '{"title":{"small":"…","text":"…"},"cards":[{"at":12.3,"small":"…","text":"…","foot":"…","tone":"light"}],"bullets":[],"end":{"text":"…","foot":"…"}}',
    "Rules:",
    `- Write every text in ${LANGUAGE[input.language]}, in the speaker's own words where possible. Keep spelling exactly as in the captions.`,
    '- title.text: a hook of 2 to 6 words that makes people stay; title.small is optional ("" if none).',
    "- cards: 3 to 6 cards for the strongest ideas, numbers or punchlines, spread through the video, not in the first 3 seconds.",
    '  at = the caption start time (seconds) when the idea is said. text = 1 to 4 big words. small/foot are optional short lines ("" if none).',
    '  tone: mostly "light", sometimes "dark" or "accent" for variety.',
    "- Wrap exactly one key word of each text in *asterisks* to colour it.",
    "- end.text: a short call to follow or comment; end.foot optional.",
    explain
      ? '- bullets: 0 to 2 lists when the speaker lists points or steps: [{"at":seconds,"items":["2-5 words","…"]}], 2 to 5 items each, not overlapping a card. For cards, put the lead-in words in "small" and the key idea in "text", with words separated by spaces so they can appear one by one.'
      : "- bullets: always [].",
    "- No emoji, no hashtags, no quotes around the JSON.",
    `Video length: ${input.duration.toFixed(1)} s. Captions:`,
    ...input.lines.map((line) => `[${line.start.toFixed(1)}–${line.end.toFixed(1)}] ${line.text}`),
  ].join("\n");
}

const clean = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
const round = (v: number) => Math.round(v * 10) / 10;

/** Reads Gemini's answer into items that fit the video and never overlap. */
export function itemsFromReply(
  raw: string,
  duration: number,
  input: Pick<SuggestInput, "language"> = { language: "lo" },
): TemplateItem[] {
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
  // Top 5: each rank lasts until the next one (or the end card)
  const ranks = [...answer.ranks]
    .map((r) => ({
      ...r,
      num: String(r.num)
        .replace(/[^\p{N}]/gu, "")
        .slice(0, 3),
    }))
    .filter((r) => r.num && clean(r.name))
    .sort((a, b) => a.at - b.at);
  if (ranks.length) {
    // ranks replace the cards: a rank already opens with a full-screen card
    for (let i = items.length - 1; i >= 0; i--) if (items[i]!.kind === "card") items.splice(i, 1);
    ranks.forEach((rank, i) => {
      const start = Math.max(rank.at, titleEnd);
      const next = ranks[i + 1] ? Math.max(ranks[i + 1]!.at, titleEnd) : endStart;
      const end = Math.min(next, endStart);
      if (end - start < 2) return;
      items.push({
        id: `ti-ai-r${i}`,
        kind: "rank",
        start: round(start),
        end: round(end),
        num: rank.num,
        small: input.language === "th" ? "อันดับ" : input.language === "en" ? "No." : "ອັນດັບ",
        text: clean(rank.name),
        tone: "dark",
      });
    });
  }
  // Sell & Review: price tag, selling points and the order button
  const taken = () => items.filter((item) => item.kind === "card");
  const clash = (a: number, b: number) => taken().some((c) => a < c.end && b > c.start);
  if (answer.price && clean(answer.price.price)) {
    const start = Math.max(answer.price.at, titleEnd);
    const end = Math.min(start + ITEM_DURATION.price, endStart);
    if (end - start >= 1.5 && !clash(start, end)) {
      items.push({
        id: "ti-ai-price",
        kind: "price",
        start: round(start),
        end: round(end),
        text: clean(answer.price.price).slice(0, 24),
        ...(clean(answer.price.old) ? { small: clean(answer.price.old).slice(0, 24) } : {}),
        ...(clean(answer.price.sub) ? { foot: clean(answer.price.sub) } : {}),
      });
    }
  }
  const features = answer.features[0];
  if (features) {
    const lines = features.items.map(clean).filter(Boolean).slice(0, 5);
    const start = Math.max(features.at, titleEnd);
    const end = Math.min(start + ITEM_DURATION.feature, endStart);
    if (lines.length >= 2 && end - start >= 1.5 && !clash(start, end)) {
      items.push({
        id: "ti-ai-features",
        kind: "feature",
        start: round(start),
        end: round(end),
        text: lines.join("\n"),
      });
    }
  }
  if (answer.cta && clean(answer.cta.text)) {
    const end = endStart;
    const start = Math.max(titleEnd, Math.min(answer.cta.at, end - ITEM_DURATION.cta));
    if (end - start >= 1.2 && !clash(start, end)) {
      items.push({
        id: "ti-ai-cta",
        kind: "cta",
        start: round(start),
        end: round(end),
        text: clean(answer.cta.text).slice(0, 30),
        ...(clean(answer.cta.sub) ? { foot: clean(answer.cta.sub) } : {}),
      });
    }
  }
  // Tier List: each item pops in big, then flies into its row
  let tierEnd = titleEnd;
  [...answer.tiers]
    .sort((a, b) => a.at - b.at)
    .forEach((entry, i) => {
      const name = clean(entry.name).replace(/\*/g, "");
      const start = Math.max(entry.at, tierEnd + 0.2);
      const end = Math.min(start + ITEM_DURATION.tier, endStart);
      if (!name || end - start < 1 || i >= 25) return;
      tierEnd = end;
      items.push({
        id: `ti-ai-tier-${i}`,
        kind: "tier",
        start: round(start),
        end: round(end),
        text: name.slice(0, 30),
        tier: entry.tier,
      });
    });
  // Daily Diary: chapters, numbered headings, bubbles and menu tags, one at a time
  let diaryEnd = titleEnd;
  [...answer.diary]
    .sort((a, b) => a.at - b.at)
    .forEach((piece, i) => {
      const text = clean(piece.text);
      const start = Math.max(piece.at, diaryEnd + 0.3);
      const end = Math.min(start + ITEM_DURATION[piece.kind], endStart);
      if (!text || end - start < 1.2 || i >= 12) return;
      diaryEnd = end;
      items.push({
        id: `ti-ai-diary-${i}`,
        kind: piece.kind,
        start: round(start),
        end: round(end),
        text: text.slice(0, piece.kind === "bubble" ? 90 : 40),
        ...(clean(piece.small) ? { small: clean(piece.small).slice(0, 24) } : {}),
        ...(clean(piece.foot) ? { foot: clean(piece.foot).slice(0, 80) } : {}),
        ...(piece.kind === "head" ? { num: clean(piece.num).slice(0, 3) || "1" } : {}),
        ...(piece.kind === "bubble" ? { pos: piece.side ?? (i % 2 ? "right" : "left") } : {}),
      });
    });
  // Pink Pop: keyword labels beside the head, every few seconds, never overlapping
  let mixEnd = titleEnd;
  [...answer.mixes]
    .sort((a, b) => a.at - b.at)
    .forEach((mix, i) => {
      const big = clean(mix.big).replace(/\*/g, "");
      const start = Math.max(mix.at, mixEnd + 0.3);
      const end = Math.min(start + ITEM_DURATION.mix, endStart);
      if (!big || end - start < 1.2 || i >= 16) return;
      mixEnd = end;
      items.push({
        id: `ti-ai-mix-${i}`,
        kind: "mix",
        start: round(start),
        end: round(end),
        text: big.slice(0, 24),
        ...(clean(mix.l1) ? { small: clean(mix.l1).slice(0, 40) } : {}),
        ...(clean(mix.l3) ? { foot: clean(mix.l3).slice(0, 40) } : {}),
        pos: mix.pos ?? (i % 2 ? "left" : "right"),
        lettering: mix.script ? "script" : "bold",
      });
    });
  if (answer.comment && clean(answer.comment.text)) {
    // the bubble stays the whole clip, under the cards; it takes the
    // title's place at the top
    const title = items.findIndex((item) => item.kind === "title");
    if (title >= 0) items.splice(title, 1);
    items.unshift({
      id: "ti-comment",
      kind: "comment",
      start: 0,
      end: round(duration),
      text: clean(answer.comment.text),
      ...(clean(answer.comment.name) ? { small: clean(answer.comment.name) } : {}),
    });
  }
  const busy = items.filter((item) => item.kind === "card");
  for (const [i, list] of [...answer.bullets].sort((a, b) => a.at - b.at).entries()) {
    const lines = list.items.map(clean).filter(Boolean).slice(0, 5);
    if (lines.length < 2) continue;
    const start = Math.max(list.at, titleEnd);
    const end = Math.min(start + ITEM_DURATION.bullets, endStart);
    // bullets sit over the speaker, never under a full-screen card
    if (end - start < 1.5 || busy.some((c) => start < c.end && end > c.start)) continue;
    items.push({
      id: `ti-ai-b${i}`,
      kind: "bullets",
      start: round(start),
      end: round(end),
      text: lines.join("\n"),
    });
    busy.push(items[items.length - 1]!);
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
  return itemsFromReply(content, input.duration, input);
}
