import { thaiToLaoScript } from "./lao-script";
import { tokenizeWords } from "./captions";
import {
  GEMINI_TRANSCRIBE_MODEL,
  fetchWithRetry,
  geminiChat,
  geminiKey,
  openaiKey,
  openaiTranscribe,
  type GeminiReasoning,
} from "./ai-providers.server";

const HALLUCINATIONS = new Set([
  "thank you", "thanks for watching", "you", "bye", "subtitles by",
  "ขอบคุณค่ะ", "ขอบคุณครับ", "ขอบคุณที่รับชม", "ຂອບໃຈ",
]);

/** Word-level timing measured by the recogniser itself (seconds, clip-local). */
export type TimedWord = { text: string; start: number; end: number };

export type TranscriptionResult = {
  text: string;
  alternatives: string[];
  agreement: number;
  /** Real word timings from ElevenLabs Scribe, present whenever Scribe answered. */
  words?: TimedWord[];
  wordSource?: "scribe" | null;
  /** Engines that failed while others succeeded; shown to the user once. */
  warnings?: string[];
  /** The speech recogniser heard nobody speak here: no subtitles, not a failure. */
  noSpeech?: boolean;
};

function laoPrompt(context: string, glossary: string[], strict: boolean): string {
  const base = [
    "ພາສາລາວ. ຖອດສຽງແບບຄຳຕໍ່ຄຳເປັນອັກສອນລາວ.",
    "The speaker is speaking Lao, not Thai. Transcribe verbatim in Lao script exactly as spoken.",
    "Never translate, never use Thai script, never summarise, and never invent missing speech.",
    "Use standard Vientiane/Central Lao spelling. Preserve tone marks, repeated words, names, numbers and spoken particles.",
    // Lao speakers code-switch constantly; spelling English words out in Lao
    // letters loses the real wording, so keep them in Latin script.
    "Lao speakers often mix English words into a Lao sentence. Write any English word that is actually spoken in Latin letters exactly as said (e.g. appreciate, the best thing, edit, video, viral) — never transliterate it into Lao script and never drop it.",
    "Return transcript text only without labels or commentary.",
  ];
  if (strict) base.push("Apart from spoken English words, use only Lao characters (U+0E80–U+0EFF), digits, spaces and spoken punctuation.");
  if (glossary.length) base.push(`Preferred spellings when audible: ${glossary.slice(0, 40).join(", ")}`);
  if (context && !strict) base.push(`Context before this audio, for spelling continuity only: ${context.slice(-500)}`);
  if (strict) base.push("Listen independently from prior context and prefer only words clearly audible in this recording.");
  return base.join(" ");
}

const LATIN_WORD = /[A-Za-z][A-Za-z'’-]*/g;

/** Latin-script words in a candidate — spoken English kept as English. */
function latinWords(text: string): string[] {
  return (text.match(LATIN_WORD) ?? []).map((word) => word.toLowerCase());
}

function cleanup(text: string, language?: string): string {
  const out = text
    .trim()
    .replace(/^```[^\n]*\n?|```$/g, "")
    .trim()
    // Lao AM written as NIGGAHITA + AA looks the same as the single sign
    // U+0EB3 but is a different string: edits, search and the glossary missed it.
    .replace(/\u0ecd\u0eb2/g, "\u0eb3");
  const normalized = out.toLowerCase().replace(/[.!?。！？\s]+$/g, "").trim();
  if (HALLUCINATIONS.has(normalized)) return "";
  if (language === "lo" && out) {
    const lao = (out.match(/[\u0e80-\u0eff]/g) ?? []).length;
    const thai = (out.match(/[\u0e00-\u0e7f]/g) ?? []).length;
    // Code-switched speech can be entirely English in a short chunk, so Latin
    // text counts as valid output; only Thai script means a wrong rendering.
    if ((!lao && !latinWords(out).length) || thai > Math.max(1, lao * 0.08)) return "";
  }
  return out;
}


function chars(text: string): string[] {
  return [...text.normalize("NFC").replace(/[\s.,!?]/g, "")];
}

function similarity(a: string, b: string): number {
  const x = chars(a);
  const y = chars(b);
  if (!x.length || !y.length) return 0;
  const row = Array.from({ length: y.length + 1 }, (_, index) => index);
  for (let i = 1; i <= x.length; i++) {
    let diagonal = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const above = row[j] ?? 0;
      row[j] = Math.min((row[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, diagonal + (x[i - 1] === y[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return Math.max(0, 1 - (row[y.length] ?? Math.max(x.length, y.length)) / Math.max(x.length, y.length));
}

/** Shorter text length over longer text length, by characters. */
function lengthRatio(a: string, b: string): number {
  const x = chars(a).length;
  const y = chars(b).length;
  return Math.min(x, y) / Math.max(1, x, y);
}

/**
 * Whether a transcript could have been spoken in `seconds` of audio. Gemini
 * given a short stretch of noise or breath sometimes answers with the context
 * it was given: a whole earlier sentence over 1.2 s of room noise, verified.
 */
function plausible(text: string, seconds: number, context: string): boolean {
  const length = chars(text).length;
  // brisk Lao runs about 12 characters a second; 22 leaves room for padding
  if (length / Math.max(seconds, 0.5) > 22) return false;
  if (seconds < 4 && length >= 6) {
    const earlier = chars(context).join("");
    if (earlier.includes(chars(text).join(""))) return false;
  }
  return true;
}

/** Scribe and the main Gemini pass agreeing this closely skip the extra Lao passes. */
export const EXTRAS_SKIP_AGREEMENT = 0.8;
const GEMINI_TIE_BONUS = Number(process.env["GEMINI_TIE_BONUS"] ?? 0.02);

function scoreCandidate(candidate: string, others: string[], language?: string, bestLatin = 0): number {
  const agreement = others.length ? others.reduce((sum, value) => sum + similarity(candidate, value), 0) / others.length : 0.72;
  if (language !== "lo") return agreement;
  // Latin letters are legitimate code-switched English, so they are neither
  // rewarded nor punished: purity only measures Lao vs. other non-Latin script.
  const symbols = [...candidate].filter((char) => !/\s/.test(char) && !/[A-Za-z0-9'’\-.,!?]/.test(char));
  const lao = symbols.filter((char) => /[\u0e80-\u0eff]/.test(char)).length;
  const scriptPurity = symbols.length ? lao / symbols.length : 1;
  // Prefer the candidate that kept the spoken English words instead of
  // transliterating or dropping them.
  const codeSwitch = bestLatin ? Math.min(1, latinWords(candidate).length / bestLatin) : 1;
  return agreement * 0.62 + scriptPurity * 0.24 + codeSwitch * 0.14;
}


/**
 * ElevenLabs Scribe recognises Lao speech far better than the OpenAI model, but
 * verified live responses come back rendered in Thai script even with
 * language_code=lao, so the text is transliterated back into Lao script.
 */
async function transcribeWithScribe(
  binary: Uint8Array<ArrayBuffer>,
  glossary: string[],
  language: "th" | "lo" | "en" | undefined = "lo",
): Promise<{ text: string; transliterated: boolean; timing: TimedWord[] }> {
  const apiKey = process.env["ELEVENLABS_API_KEY"];
  if (!apiKey) throw new Error("ElevenLabs is not connected to this project");
  const form = new FormData();
  form.append("file", new Blob([binary], { type: "audio/wav" }), "recording.wav");
  form.append("model_id", "scribe_v2");
  const code = { lo: "lao", th: "tha", en: "eng" } as const;
  if (language) form.append("language_code", code[language]);
  form.append("diarize", "false");
  form.append("tag_audio_events", "false");
  if (glossary.length) form.append("biased_keywords", JSON.stringify(glossary.slice(0, 40)));

  const response = await fetchWithRetry(
    "https://api.elevenlabs.io/v1/speech-to-text",
    { method: "POST", headers: { "xi-api-key": apiKey }, body: form },
    2,
    60_000,
  );
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`ElevenLabs transcription failed [${response.status}]: ${body.slice(0, 300)}`);
  }
  const payload = (await response.json()) as {
    text?: string;
    words?: { text?: string; start?: number; end?: number; type?: string }[];
  };
  const raw = (payload.text ?? "").trim();
  if (!raw) return { text: "", transliterated: false, timing: [] };
  const lao = (raw.match(/[\u0e80-\u0eff]/g) ?? []).length;
  const thai = (raw.match(/[\u0e00-\u0e7f]/g) ?? []).length;
  const transliterated = language === "lo" && lao < thai;
  return {
    text: transliterated ? thaiToLaoScript(raw) : raw,
    transliterated,
    timing: buildScribeTiming(payload.words ?? [], transliterated),
  };
}

/**
 * Scribe returns character/syllable level tokens. Rebuild the recognised string
 * with a char -> token map, cut it into words with the same tokenizer the rest
 * of the app uses, then take each word's start from its first token and end
 * from its last one. Transliteration happens per word (never per character) so
 * Thai->Lao syllable rules still apply.
 */
export function buildScribeTiming(
  tokens: { text?: string; start?: number; end?: number; type?: string }[],
  transliterated: boolean,
): TimedWord[] {
  const owners: { start: number; end: number }[] = [];
  let text = "";
  for (const token of tokens) {
    if (token.type === "audio_event") continue;
    const value = token.text ?? "";
    if (!value) continue;
    const start = Number.isFinite(token.start) ? Number(token.start) : owners[owners.length - 1]?.end ?? 0;
    const end = Number.isFinite(token.end) ? Number(token.end) : start;
    for (const _character of value) owners.push({ start, end });
    text += value;
  }
  if (!text.trim()) return [];

  const words: TimedWord[] = [];
  let cursor = 0;
  for (const word of tokenizeWords(text)) {
    const index = text.indexOf(word, cursor);
    if (index < 0) continue;
    cursor = index + word.length;
    const first = owners[index];
    const last = owners[cursor - 1];
    if (!first || !last) continue;
    // same Lao AM form as cleanup(), so timing words still match the text
    const value = (transliterated ? thaiToLaoScript(word) : word).replace(/\u0ecd\u0eb2/g, "\u0eb3");
    if (!value.trim()) continue;
    words.push({ text: value, start: first.start, end: Math.max(last.end, first.start + 0.03) });
  }
  return words;
}

/**
 * Gemini is multimodal on /chat/completions and, verified live, emits Lao
 * script directly, so it needs no Thai->Lao transliteration pass.
 */
async function transcribeWithGemini(
  audioBase64: string,
  language: "th" | "lo" | "en" | undefined,
  context: string,
  glossary: string[],
  /**
   * "independent" listens without prior context and only keeps clearly
   * audible words, so it disagrees with the main pass where the main pass
   * guessed — the same role the strict OpenAI pass plays.
   */
  variant: "main" | "independent" = "main",
  options: {
    temperature?: number;
    retries?: number;
    fallback?: boolean;
    timeoutMs?: number;
    /** "extra": the second-opinion passes, set apart from the main one */
    pass?: "main" | "extra";
  } = {},
): Promise<string> {
  // Thinking is billed as output, several times the price of the audio (about
  // 85% of a pass with the model's default thinking, measured): each pass's
  // level is set on its own (GEMINI_TRANSCRIBE_REASONING, GEMINI_EXTRAS_REASONING).
  const { pass = "main", ...rest } = options;
  const reasoning = transcribeReasoning(pass);
  const label = pass === "extra" ? "Gemini transcription (extra)" : "Gemini transcription";
  const instructions = language === "lo"
    ? [
      "This recording is spoken Lao (Vientiane / Central Lao), not Thai.",
      "Transcribe it verbatim in Lao script (U+0E80–U+0EFF) exactly as spoken.",
      "Never translate, never use Thai script, never summarise, never invent speech that is not audible.",
      "Preserve tone marks, repeated words, names, numbers and spoken particles.",
      "Lao speakers mix English words into Lao sentences: write any spoken English word in Latin letters exactly as said — never transliterate it into Lao script and never drop it.",
      "Return the transcript text only, with no labels, quotes or commentary.",
    ]
    : [
      `Transcribe this recording verbatim${language === "th" ? " in Thai script" : language === "en" ? " in English" : ""} exactly as spoken.`,
      "Never translate, never summarise, never invent speech that is not audible.",
      "Return the transcript text only, with no labels, quotes or commentary.",
    ];
  if (glossary.length) instructions.push(`Preferred spellings when audible: ${glossary.slice(0, 40).join(", ")}`);
  if (variant === "independent") {
    instructions.push("Listen to this recording on its own and write only words that are clearly audible in it.");
  } else if (context) {
    instructions.push(`Context before this audio, for spelling continuity only: ${context.slice(-500)}`);
  }

  return geminiChat(GEMINI_TRANSCRIBE_MODEL, [{
    role: "user",
    content: [
      { type: "text", text: instructions.join(" ") },
      { type: "input_audio", input_audio: { data: audioBase64, format: "wav" } },
    ],
  }], label, { ...rest, reasoning });
}

/**
 * A pass's thinking level; "default" = the model's own. The main pass keeps
 * the model's default: Lao came out worse with less (Thai spellings, names).
 * The second-opinion passes think "low": on real clips that changed the result
 * no more than two default runs differ from each other, and cut Gemini's cost
 * for transcription by about 60% (measured on gemini-3.7-flash, Dec 2026).
 */
function transcribeReasoning(pass: "main" | "extra"): GeminiReasoning | undefined {
  const value = (
    process.env[pass === "extra" ? "GEMINI_EXTRAS_REASONING" : "GEMINI_TRANSCRIBE_REASONING"] ||
    (pass === "extra" ? "low" : "default")
  )
    .trim()
    .toLowerCase();
  return value === "none" || value === "low" || value === "medium" || value === "high"
    ? value
    : undefined;
}

export async function transcribeAudioServer(input: {
  audioBase64: string;
  language?: "th" | "lo" | "en";
  context?: string;
  glossary?: string[];
}): Promise<TranscriptionResult> {
  // Read lazily: every engine is optional as long as at least one is configured.
  const hasGemini = !!geminiKey();
  const hasOpenAI = !!openaiKey();
  if (!hasGemini && !hasOpenAI && !process.env["ELEVENLABS_API_KEY"]) {
    throw new Error("ยังไม่ได้ตั้งค่า API key สำหรับถอดเสียง (GEMINI_API_KEY)");
  }

  const binary = Uint8Array.from(atob(input.audioBase64), (character) => character.charCodeAt(0));
  // 16 kHz mono 16-bit WAV, as the editor sends
  const seconds = Math.max(0, (binary.length - 44) / 32_000);
  const usable = (text: string) => !!text && plausible(text, seconds, input.context ?? "");
  const attempts = input.language === "lo" ? [0, 0] : [0];
  const alternatives: string[] = [];
  const transliterated = new Set<string>();
  let geminiMain: string | null = null;
  let scribeTiming: TimedWord[] = [];
  let lastError: Error | null = null;
  const warnings: string[] = [];
  const warn = (engine: string, error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[transcribe] ${engine} failed:`, message);
    // Short, readable messages for people; the raw error stays in the logs.
    const code = /\[(\d{3})\]/.exec(message)?.[1];
    warnings.push(
      code === "429" || code === "404"
        ? `${engine} ใช้งานไม่ได้ชั่วคราว ระบบใช้ตัวถอดเสียงอื่นแทน ซับอาจแม่นน้อยลง`
        : code === "401" || code === "403"
          ? `${engine} ปฏิเสธ API key (รหัส ${code}) — ตรวจสอบคีย์ใน Vercel`
          : `${engine} ใช้งานไม่ได้${code ? ` (รหัส ${code})` : ""} ซับอาจไม่ครบหรือไม่แม่น`,
    );
  };

  // Thai and English: Scribe alone gives accurate text plus measured word
  // times in one fast call, so try it first and only fall back to the other
  // engines when it fails.
  if (input.language !== "lo" && process.env["ELEVENLABS_API_KEY"]) {
    try {
      const scribe = await transcribeWithScribe(binary, input.glossary ?? [], input.language);
      const text = cleanup(scribe.text, input.language);
      if (text) {
        return {
          text,
          alternatives: [text],
          agreement: 0.85,
          words: scribe.timing,
          wordSource: scribe.timing.length ? "scribe" : null,
          warnings,
        };
      }
    } catch (error) {
      warn("ElevenLabs", error);
    }
  }

  /** One gpt-4o-transcribe pass; resolves to cleaned text ("" if nothing usable). */
  const openaiPass = async (index: number): Promise<string> => {
    const form = new FormData();
    form.append("file", new Blob([binary], { type: "audio/wav" }), "recording.wav");
    form.append("temperature", String(attempts[index]));
    if (input.language === "lo") form.append("prompt", laoPrompt(input.context ?? "", input.glossary ?? [], index > 0));
    else if (input.language) {
      form.append("language", input.language);
      if (input.context) form.append("prompt", `Continue without repeating: ${input.context.slice(-500)}`);
    }
    const response = await openaiTranscribe(form);
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`Transcription failed [${response.status}]: ${body.slice(0, 300)}`);
    }
    const payload = (await response.json()) as { text?: string };
    return cleanup(payload.text ?? "", input.language);
  };

  // Every engine runs at the same time; total latency is the slowest one,
  // not the sum of all of them.
  // allSettled is attached immediately so an early OpenAI failure is never an
  // unhandled rejection while the other engines are still running.
  const openaiSettled = Promise.allSettled(
    hasOpenAI ? attempts.map((_, index) => openaiPass(index)) : [],
  );

  // Without OpenAI, Lao can get two extra Gemini passes so ranking has more
  // independent candidates. They only run when Scribe and the main Gemini
  // pass disagree (see below), which keeps the cost of a typical chunk at
  // two engine calls. They are best-effort: no retries and no user-facing
  // warning, and they never use the fallback models, whose quota is kept for
  // the main pass.
  const runGeminiExtras = () => Promise.allSettled(
    !hasOpenAI && hasGemini && input.language === "lo"
      ? [
          transcribeWithGemini(input.audioBase64, "lo", "", input.glossary ?? [], "independent", {
            temperature: 0,
            retries: 0,
            fallback: false,
            // best-effort extra opinion: never worth a long wait
            timeoutMs: 30_000,
            pass: "extra",
          }),
          transcribeWithGemini(input.audioBase64, "lo", input.context ?? "", input.glossary ?? [], "main", {
            temperature: 0.4,
            retries: 0,
            fallback: false,
            // best-effort extra opinion: never worth a long wait
            timeoutMs: 30_000,
            pass: "extra",
          }),
        ]
      : [],
  );

  if (input.language === "lo") {
    const [scribeResult, geminiResult] = await Promise.allSettled([
      transcribeWithScribe(binary, input.glossary ?? []),
      hasGemini
        ? transcribeWithGemini(input.audioBase64, "lo", input.context ?? "", input.glossary ?? [])
        : Promise.reject(new Error("Missing GEMINI_API_KEY")),
    ]);

    // Scribe answered and heard nobody: Gemini over noise or breath invents
    // words ("ສະບາຍດີທຸກຄົນ" over 2.6 s of room noise, verified), so this
    // stretch gets no subtitles instead.
    if (
      scribeResult.status === "fulfilled" &&
      !scribeResult.value.timing.length &&
      !cleanup(scribeResult.value.text, "lo")
    ) {
      return { text: "", alternatives: [], agreement: 0, words: [], wordSource: null, warnings, noSpeech: true };
    }

    if (scribeResult.status === "fulfilled") {
      // Keep Scribe's measured timeline even when another engine wins the text.
      scribeTiming = scribeResult.value.timing;
      const text = cleanup(scribeResult.value.text, "lo");
      if (text) {
        alternatives.push(text);
        if (scribeResult.value.transliterated) transliterated.add(text);
      }
    } else {
      lastError = scribeResult.reason instanceof Error ? scribeResult.reason : new Error("ElevenLabs transcription failed");
      warn("ElevenLabs", lastError);
    }

    if (geminiResult.status === "fulfilled") {
      const text = cleanup(geminiResult.value, "lo");
      if (usable(text)) geminiMain = text;
      if (usable(text) && !alternatives.includes(text)) alternatives.push(text);
    } else if (hasGemini) {
      lastError = geminiResult.reason instanceof Error ? geminiResult.reason : new Error("Gemini transcription failed");
      warn("Gemini", lastError);
    }
  }

  // Without OpenAI, Thai/English fall back to a single Gemini pass.
  if (!hasOpenAI && input.language !== "lo" && hasGemini) {
    const text = cleanup(
      await transcribeWithGemini(input.audioBase64, input.language, input.context ?? "", input.glossary ?? []),
      input.language,
    );
    if (text) alternatives.push(text);
  }

  // Two engines that already agree closely settle the chunk on their own.
  const [first, second] = alternatives;
  // They must also be about as long: one engine dropping the end of the
  // audio can still look "similar" over the part it kept.
  const settled =
    alternatives.length >= 2 &&
    !!first &&
    !!second &&
    similarity(first, second) >= EXTRAS_SKIP_AGREEMENT &&
    lengthRatio(first, second) >= 0.9;
  for (const result of settled ? [] : await runGeminiExtras()) {
    if (result.status === "fulfilled") {
      const text = cleanup(result.value, "lo");
      if (usable(text) && !alternatives.includes(text)) alternatives.push(text);
    } else {
      console.warn("[transcribe] extra Gemini pass skipped:", String(result.reason).slice(0, 200));
    }
  }

  const openaiResults = await openaiSettled;
  let openaiFailed = false;
  for (const result of openaiResults) {
    if (result.status === "fulfilled") {
      if (result.value && !alternatives.includes(result.value)) alternatives.push(result.value);
    } else {
      lastError = result.reason instanceof Error ? result.reason : new Error("Transcription failed");
      openaiFailed = true;
    }
  }
  if (openaiFailed && alternatives.length) warn("OpenAI", lastError);

  if (!alternatives.length) {
    if (lastError) throw lastError;
    return { text: "", alternatives: [], agreement: 0, words: scribeTiming, wordSource: scribeTiming.length ? "scribe" : null, warnings };
  }
  const bestLatin = Math.max(0, ...alternatives.map((text) => latinWords(text).length));
  const longest = Math.max(...alternatives.map((text) => chars(text).length));
  const ranked = alternatives
    .map((text) => ({
      text,
      // Thai->Lao transliteration (Scribe) is lossy, so such a candidate only
      // wins when it is clearly better than a natively Lao-script candidate.
      // A candidate much shorter than the longest one has probably dropped
      // part of the speech (often the end), so it loses points for that.
      score: scoreCandidate(text, alternatives.filter((value) => value !== text), input.language, bestLatin)
        // Two close candidates score about the same; Gemini writes Lao more
        // accurately than Scribe (it heard ຫາໃໝ່ໄດ້ where Scribe wrote
        // ຫາມາໄດ້, verified on a customer clip), so it wins a near tie.
        + (text === geminiMain ? GEMINI_TIE_BONUS : 0)
        - (transliterated.has(text) ? 0.03 : 0)
        - Math.max(0, 0.9 - chars(text).length / Math.max(1, longest)) * 0.8,
    }))
    .sort((a, b) => b.score - a.score);


  return {
    text: ranked[0]?.text ?? "",
    alternatives,
    agreement: ranked[0]?.score ?? 0,
    words: scribeTiming,
    wordSource: scribeTiming.length ? "scribe" : null,
    warnings,
  };
}
