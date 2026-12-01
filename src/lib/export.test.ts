import { buildSrt, ts } from "./export";
import type { CaptionGroup } from "./captions";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const word = (text: string, start: number) => ({ text, start, end: start + 0.4 });
const groups: CaptionGroup[] = [
  {
    id: "a",
    start: 1,
    end: 2,
    words: [word("ສະບາຍ", 1), word("ດີ", 1.5)],
    sub: "Hello\n  everyone ",
  },
  { id: "b", start: 3, end: 4, words: [word("ຂອບໃຈ", 3)] },
];
const srt = buildSrt(groups);

// A translated cue carries the translation as its second line, on one line.
assert(
  srt.startsWith("1\n00:00:01,000 --> 00:00:02,000\nສະບາຍດີ\nHello everyone\n"),
  `translation line missing: ${JSON.stringify(srt)}`,
);
// A cue without a translation stays a single line.
assert(
  srt.includes("2\n00:00:03,000 --> 00:00:04,000\nຂອບໃຈ\n"),
  `plain cue changed: ${JSON.stringify(srt)}`,
);

// a time just under a whole second must not become ",1000" (a real SRT had
// "00:00:20,1000 --> ...", which CapCut and players reject)
for (const [value, want] of [
  [20.9996, "00:00:21,000"],
  [59.9999, "00:01:00,000"],
  [3599.9996, "01:00:00,000"],
  [0.59, "00:00:00,590"],
] as const) {
  assert(ts(value) === want, `ts(${value}) = ${ts(value)}, want ${want}`);
}
const late = buildSrt([
  { id: "x", start: 20.44, end: 20.9996, words: [word("ຄືກັນ", 20.44)] },
  { id: "y", start: 20.9996, end: 21.76, words: [word("ທີ່ຢ້ານ", 21)] },
] as CaptionGroup[]);
assert(!/,1000/.test(late), `no ",1000" in SRT: ${late}`);

console.log("export tests passed");
