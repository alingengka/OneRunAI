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
