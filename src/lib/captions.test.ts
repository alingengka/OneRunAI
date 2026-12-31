import {
  tokenizeWords,
  assignClipIds,
  balancedSplitIndex,
  CAPTION_PAUSE,
  captionShowsAt,
  stylePresets,
  captionModeOf,
  groupCaptions,
  groupSentences,
  joinCaptionWords,
  needsSpace,
  type Word,
} from "./captions";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const w = (text: string, start: number, end = start + 0.3): Word => ({ text, start, end });
const texts = (words: Word[]) =>
  groupSentences(words).map((g) => g.words.map((x) => x.text).join(" "));

// a phrase stays together and splits at a pause
const phrase = texts([w("ມື້ນີ້", 0), w("ຂ້ອຍ", 0.3), w("ຈະ", 0.6), w("ໄປ", 2), w("ກິນ", 2.3)]);
assert(
  phrase.length === 2 && phrase[0] === "ມື້ນີ້ ຂ້ອຍ ຈະ" && phrase[1] === "ໄປ ກິນ",
  "split at pause",
);

// punctuation ends a caption
assert(texts([w("Hello.", 0), w("a", 0.3), w("b", 0.6)]).length === 2, "split after punctuation");

// long runs are capped
const many = Array.from({ length: 10 }, (_, i) => w("x", i * 0.3));
const sizes = groupSentences(many, { maxWords: 4 })
  .map((g) => g.words.length)
  .join(",");
assert(sizes === "4,4,2", `word limit, got ${sizes}`);

// styles saved before the option existed get a sensible mode
assert(captionModeOf({ wordsPerGroup: 1 }) === "word", "legacy single word");
assert(captionModeOf({ wordsPerGroup: 3 }) === "sentence", "legacy default is sentence");
assert(captionModeOf({ wordsPerGroup: 3, captionMode: "fixed" }) === "fixed", "explicit mode wins");
assert(
  groupCaptions([w("a", 0), w("b", 0.3), w("c", 0.6)], { wordsPerGroup: 3, captionMode: "word" })
    .length === 3,
  "word mode",
);

// Thai and Lao words join; Latin words keep their spaces
assert(
  joinCaptionWords([w("ใคร", 0), w("ใคร", 0.3), w("ทุก", 0.6), w("วันนี้", 0.9)]) ===
    "ใครใครทุกวันนี้",
  "thai joined",
);
assert(
  joinCaptionWords([w("ສະບາຍດີ", 0), w("OneRun", 0.3), w("AI", 0.6)]) === "ສະບາຍດີ OneRun AI",
  "mixed spacing",
);
assert(joinCaptionWords([w("ใคร", 0), w("ทุก", 0.3)], false) === "ใคร ทุก", "spaced when asked");
assert(!needsSpace("ກິນ", "ກາເຟ") && needsSpace("ກິນ", "coffee"), "needsSpace");

// podcast split: short lead-in first, never longer than the key line
assert(balancedSplitIndex(["ขอ", "แค่", "ทำ", "เงิน"]) === 2, "even split");
assert(balancedSplitIndex(["Microsoft", "Success"]) === 1, "two words");
assert(balancedSplitIndex(["a", "bb", "ccccccccc"]) === 2, "lead-in before a long key word");

// Caption clips: assigned once, then grouping follows the clips.
{
  const ws: Word[] = [
    { text: "a", start: 0, end: 0.3 },
    { text: "b", start: 0.35, end: 0.6 },
    { text: "c", start: 0.65, end: 0.9 },
    { text: "d", start: 0.95, end: 1.2 },
  ];
  const clipped = assignClipIds(ws, { captionMode: "fixed", wordsPerGroup: 2 });
  assert(
    clipped.every((w) => w.clip),
    "every word gets a clip",
  );
  assert(
    clipped[0]!.clip === clipped[1]!.clip && clipped[1]!.clip !== clipped[2]!.clip,
    "two per clip",
  );
  // changing the mode later does not regroup clipped words
  const groups = groupCaptions(clipped, { captionMode: "word", wordsPerGroup: 1 });
  assert(groups.length === 2 && groups[0]!.id === clipped[0]!.clip, "grouped by clip");
  // a new word without a clip joins the line before it
  const withNew = [
    ...clipped.slice(0, 2),
    { text: "x", start: 0.62, end: 0.64 },
    ...clipped.slice(2),
  ];
  const g2 = groupCaptions(withNew, { captionMode: "word", wordsPerGroup: 1 });
  assert(g2.length === 2 && g2[0]!.words.length === 3, "unclipped word joins previous line");
  assert(
    assignClipIds(clipped, { captionMode: "word", wordsPerGroup: 1 }) === clipped,
    "no-op when all clipped",
  );
}

// Punctuation never becomes a caption word of its own (", ຢ່າ" on screen).
{
  const lao = tokenizeWords("ໂຕເອງ, ຢ່າລືມທີ່ຈະ");
  assert(lao[0] === "ໂຕເອງ," && !lao.includes(","), `lao comma: ${JSON.stringify(lao)}`);
  const lead = tokenizeWords(", ຢ່າ");
  assert(lead.length === 1 && lead[0] === ",ຢ່າ", `leading comma: ${JSON.stringify(lead)}`);
  const quoted = tokenizeWords('"ສະບາຍດີ"');
  assert(quoted.length === 1, `quotes stay on the word: ${JSON.stringify(quoted)}`);
  assert(tokenizeWords("hello, world").join("|") === "hello,|world", "english unchanged");
}

// No caption on screen while nobody speaks — in every style and template.
// (This came back three times; keep it guarded.)
{
  const { templates, templateLooks } = await import("./templates");
  // "a b", 1.5 s of silence, then "c d e f": the pause falls inside a
  // 3- or 4-word line, the case that showed captions over silence
  const talk = [
    w("a", 0, 0.3),
    w("b", 0.35, 0.6),
    w("c", 2.1, 2.4),
    w("d", 2.45, 2.7),
    w("e", 2.75, 3),
    w("f", 3.05, 3.3),
  ];
  const silent = [0.9, 1.3, 1.8];
  const looks = [...stylePresets, ...templates.map((t) => t.build(templateLooks[0]!))];
  for (const look of looks) {
    for (const words of [talk, assignClipIds(talk, look)]) {
      const groups = groupCaptions(words, look);
      for (const at of silent) {
        const on = groups.filter((g) => captionShowsAt(g, at));
        assert(
          !on.length,
          `${look.name}: caption "${on.map((g) => g.words.map((x) => x.text).join(" ")).join("|")}" shows at ${at}s in silence`,
        );
      }
      for (const at of [0.1, 0.5, 2.2, 2.9]) {
        assert(
          groups.some((g) => captionShowsAt(g, at)),
          `${look.name}: no caption at ${at}s while speaking`,
        );
      }
    }
  }
  // a line already made across a pause (older projects): hidden in the pause only
  const across = { start: 0, end: 3.3, words: talk };
  assert(captionShowsAt(across, 0.5), "shows while speaking");
  assert(!captionShowsAt(across, 1.5), "hidden in a long pause inside the line");
  assert(captionShowsAt(across, 2.5), "back when speech resumes");
  const short = { start: 0, end: 1, words: [w("a", 0, 0.3), w("b", 0.3 + CAPTION_PAUSE - 0.1, 1)] };
  assert(captionShowsAt(short, 0.5), "a short pause keeps the line (no flicker)");
  // a word stretched over the silence after it (the transcript's end time is
  // late): the sound says nobody speaks from 0.7 s to 2.0 s, so the line hides
  const stretched = { start: 0, end: 2.0, words: [w("a", 0, 0.3), w("b", 0.35, 2.0)] };
  const quiet = [{ start: 0.7, end: 2.05 }];
  assert(captionShowsAt(stretched, 0.5, 0.02, quiet), "shows while speaking");
  assert(!captionShowsAt(stretched, 1.3, 0.02, quiet), "hidden where the sound is silent");
  // but a word that starts inside a quiet stretch (soft speech) keeps it
  const soft = { start: 0, end: 2.0, words: [w("a", 0, 0.3), w("b", 1.2, 1.6)] };
  assert(captionShowsAt(soft, 1.3, 0.02, quiet), "soft speech the sound check missed still shows");
}

console.log("caption grouping tests passed");
