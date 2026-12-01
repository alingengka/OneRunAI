/**
 * Reading the AI's card suggestions: they fit the video, never overlap, keep
 * clear of the title and the end card, and odd answers are refused.
 *   bun src/lib/template-ai.test.ts
 */
import { itemsFromReply } from "./template-ai.server";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const items = itemsFromReply(
  'Sure: {"title":{"small":"","text":"เงิน *ใหม่*"},"cards":[{"at":1,"text":"*a*"},{"at":5,"text":"b","tone":"dark"},{"at":5.2,"text":"c","small":"s"},{"at":19,"text":"late"},{"at":8,"text":"  "}],"end":{"text":"ติดตาม","foot":""}} ok',
  20,
);
const kinds = items.map((i) => i.kind).join(",");
assert(kinds === "title,card,card,card,end", `kinds: ${kinds}`);
const title = items[0]!;
assert(
  title.start === 0 && title.end === 2.8 && !("small" in title),
  "title from 0, empty small dropped",
);
const cards = items.filter((i) => i.kind === "card");
assert(cards[0]!.start >= 2.8, "first card after the title");
for (let i = 1; i < cards.length; i++)
  assert(cards[i]!.start >= cards[i - 1]!.end, "cards do not overlap");
assert(cards[1]!.tone === "dark" && cards[2]!.small === "s", "tone and small kept");
assert(!cards.some((c) => c.text === "late"), "a card inside the end card is dropped");
const end = items[items.length - 1]!;
assert(end.start === 17.5 && end.end === 20, `end card at the end: ${end.start}-${end.end}`);
assert(
  cards.every((c) => c.end <= end.start),
  "cards stop before the end card",
);

let threw = false;
try {
  itemsFromReply('{"cards":"nope"}', 10);
} catch {
  threw = true;
}
assert(threw, "a malformed answer is refused");
assert(itemsFromReply("{}", 10).length === 0, "an empty answer gives nothing");

console.log("template AI tests passed");

// Pink Pop: labels never overlap, skip the title, and alternate sides
{
  const items = itemsFromReply(
    JSON.stringify({
      title: { text: "หัวข้อ" },
      cards: [],
      mixes: [
        { at: 1, l1: "ทำ", big: "ง่าย", l3: "มาก" },
        { at: 4, big: "*เร็ว*", script: true },
        { at: 4.5, big: "ชนกัน" },
        { at: 9, big: "สุดท้าย", pos: "center" },
      ],
      end: { text: "ติดตาม" },
    }),
    20,
  );
  const mixes = items.filter((i) => i.kind === "mix");
  assert(mixes.length === 4, "all labels kept, pushed later when they clash");
  assert(mixes[0]!.start >= 2.8, "after the title");
  mixes.slice(1).forEach((m, i) => assert(m.start >= mixes[i]!.end, "no overlap"));
  assert(
    mixes[1]!.text === "เร็ว" && mixes[1]!.lettering === "script",
    "stars stripped, script kept",
  );
  assert(mixes[0]!.pos === "right" && mixes[1]!.pos === "left", "sides alternate");
  assert(
    mixes.every((m) => m.end <= 17.5),
    "before the end card",
  );
}

// Daily Diary: pieces keep their kind, never overlap, and fill in heading numbers and bubble sides
{
  const items = itemsFromReply(
    JSON.stringify({
      title: { small: "my day", text: "ມື້ພັກ *weekend*" },
      cards: [],
      diary: [
        { at: 4, kind: "chapter", small: "chapter 1", text: "morning *routine*" },
        { at: 5, kind: "head", text: "ກາເຟ" },
        { at: 10, kind: "bubble", text: "ອາກາດດີ" },
        { at: 14, kind: "tag", small: "ເມນູ", text: "ເຂົ້າຈີ່" },
      ],
      end: { text: "see you" },
    }),
    25,
  );
  const pieces = items.filter((i) => ["chapter", "head", "bubble", "tag"].includes(i.kind));
  assert(pieces.length === 4, "all diary pieces kept");
  pieces
    .slice(1)
    .forEach((p, i) => assert(p.start >= pieces[i]!.end, "diary pieces never overlap"));
  assert(pieces[1]!.kind === "head" && pieces[1]!.num === "1", "heading gets a number");
  assert(pieces[2]!.pos === "left", "bubble gets a side");
}

// Tier List: items keep their rows and never overlap
{
  const items = itemsFromReply(
    JSON.stringify({
      title: { text: "จัดอันดับ *ของกิน*" },
      cards: [],
      tiers: [
        { at: 4, tier: "S", name: "ข้าวเหนียว" },
        { at: 5, tier: "B", name: "🍜" },
        { at: 9, tier: "D", name: "*ผัก*" },
      ],
      end: { text: "ติดตาม" },
    }),
    20,
  );
  const tiers = items.filter((i) => i.kind === "tier");
  assert(tiers.length === 3, "all tier items kept");
  assert(tiers[1]!.tier === "B" && tiers[2]!.text === "ผัก", "rows kept, stars dropped");
  tiers.slice(1).forEach((t, i) => assert(t.start >= tiers[i]!.end, "tier items never overlap"));
}
