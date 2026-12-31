/**
 * The cards and labels of the Edit Center templates (Podcast Cards,
 * Explainer): full-screen word cards, an opening title, a name label, topic
 * bullets, a small topic tag and an end card.
 * One canvas drawing function serves the preview and the export, so what the
 * person sees is what gets saved. Times are on the clip's own timeline, like
 * caption words. `*word*` marks an accent word.
 */

export type TemplateItemKind =
  | "card"
  | "title"
  | "name"
  | "end"
  | "bullets"
  | "bar"
  | "comment"
  | "rank"
  | "price"
  | "feature"
  | "cta"
  | "mix"
  | "chapter"
  | "head"
  | "bubble"
  | "tag"
  | "tier"
  | "screen"
  | "place"
  | "step"
  | "review";
/** The lines of a card or keyword label that can be moved on their own. */
export type LineKey = "small" | "text" | "foot";
/** How a line comes in: the template's own way, or one the person picked. */
export type LineAnim = "auto" | "none" | "fade" | "pop" | "up";
export type LineOffset = {
  dx?: number | undefined;
  dy?: number | undefined;
  scale?: number | undefined;
  /** seconds after the item starts before this line shows */
  delay?: number | undefined;
  anim?: LineAnim | undefined;
};

/** While measuring one line: draw only it, where it naturally sits. */
let onlyLine: LineKey | null = null;
let natural = false;
/** The time being drawn, for lines with their own timing; null while measuring. */
let lineTime: number | null = null;

/** True when a line has its own timing or animation (the template's is then off for it). */
export function ownLineTiming(item: TemplateItem, key: LineKey): boolean {
  const o = item.parts?.[key];
  return lineTime !== null && !!o && ((o.delay ?? 0) > 0 || (!!o.anim && o.anim !== "auto"));
}

const LINE_IN = 0.4;

/** Hides a line until its delay, then brings it in its own way. False: do not draw it. */
function lineEntrance(
  ctx: CanvasRenderingContext2D,
  item: TemplateItem,
  key: LineKey,
  cx: number,
  cy: number,
  h: number,
): boolean {
  const o = item.parts?.[key];
  if (lineTime === null || !o || !ownLineTiming(item, key)) return true;
  const local = lineTime - item.start - (o.delay ?? 0);
  if (local < 0) return false;
  // a delayed line on the template's own setting fades in
  const anim = !o.anim || o.anim === "auto" ? "fade" : o.anim;
  if (anim === "none") return true;
  const p = clamp01(local / LINE_IN);
  const t = easeOut(p);
  ctx.globalAlpha *= anim === "pop" ? clamp01(p * 2.5) : t;
  if (anim === "up") ctx.translate(0, (1 - t) * 0.045 * h);
  if (anim === "pop") {
    // overshoots a little, then settles
    const s = 0.55 + 0.45 * t + Math.sin(p * Math.PI) * 0.12;
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
  }
  return true;
}

/** Draws one line of a card, moved and scaled about its own centre if the person moved it. */
function partLine(
  ctx: CanvasRenderingContext2D,
  item: TemplateItem,
  key: LineKey,
  cx: number,
  cy: number,
  w: number,
  h: number,
  draw: () => void,
) {
  if (onlyLine && onlyLine !== key) return;
  const o = natural ? undefined : item.parts?.[key];
  ctx.save();
  if (o && (o.dx || o.dy || (o.scale ?? 1) !== 1)) {
    ctx.translate(cx + (o.dx ?? 0) * w, cy + (o.dy ?? 0) * h);
    ctx.scale(o.scale ?? 1, o.scale ?? 1);
    ctx.translate(-cx, -cy);
  }
  if (natural || lineEntrance(ctx, item, key, cx, cy, h)) draw();
  ctx.restore();
}

export type ItemColors = {
  /** main text */
  text?: string | undefined;
  /** highlighted words, price tag, button… */
  accent?: string | undefined;
  /** card, box or bubble behind the text */
  fill?: string | undefined;
};

/**
 * Full-screen cards draw their background and their words in two passes when
 * the words were moved: the background stays full screen, the words move.
 */
let cardPart: "all" | "bg" | "text" = "all";

/** Drawn as a full-screen card (its words can still be moved and resized). */
export function isFullCard(item: TemplateItem, theme: TemplateTheme): boolean {
  if (theme.variant === "editorial")
    return item.kind === "card" || item.kind === "title" || item.kind === "end";
  if (item.kind === "card") return true;
  if (item.kind === "end") return theme.variant !== "diary" && !TEXT_LOOKS.has(theme.variant ?? "");
  return false;
}

/** The colours of the item being drawn (set by drawItem). */
let paint: ItemColors = {};
const T = (fallback: string) => paint.text || fallback;
const F = (fallback: string) => paint.fill || fallback;

export type CardTone = "light" | "dark" | "accent";

export type TemplateItem = {
  id: string;
  kind: TemplateItemKind;
  start: number;
  end: number;
  /** the main text (big word on a card, the title, the name; bullets: one per line) */
  text: string;
  /** small line above (card, title) or under (name) */
  small?: string | undefined;
  /** small line under the big words (card, end) */
  foot?: string | undefined;
  tone?: CardTone | undefined;
  /** rank: the number shown big, then on the corner badge */
  num?: string | undefined;
  /** mix (Pink Pop): which side of the person, and the big word's lettering */
  pos?: "left" | "center" | "right" | undefined;
  lettering?: "bold" | "script" | undefined;
  /** tier (Tier List): the row it goes into */
  tier?: "S" | "A" | "B" | "C" | "D" | undefined;
  /** screen (Split Tutorial): the screenshot (a small data URL) and its badge */
  image?: string | undefined;
  mark?: "check" | "x" | undefined;
  /** Daily Diary title: the gold sun (Edit Center's default) or pink bows */
  deco?: "sun" | "bow" | undefined;
  /** colours picked by hand; unset = the template's own */
  colors?: ItemColors | undefined;
  /** lines of a card moved one by one (small line, big line, bottom line) */
  parts?: Partial<Record<LineKey, LineOffset>> | undefined;
  /** moved by hand on the preview: offset as a fraction of the frame, and size */
  dx?: number | undefined;
  dy?: number | undefined;
  scale?: number | undefined;
};

export type TemplateTheme = {
  accent: string;
  /** dark text on light boxes */
  ink: string;
  light: string;
  dark: string;
  font: string;
  /** where the head is (fractions of the frame): labels move off it */
  face?: { x0: number; y0: number; x1: number; y1: number } | undefined;
  /** where the captions are (fractions of the height): labels moved off the face avoid it too */
  avoid?: { y0: number; y1: number } | undefined;
  /**
   * explain: cards build word by word with a highlighter bar under accent
   * words (Explainer); podcast (default): the big words pop in boxed.
   */
  variant?:
    | "podcast"
    | "explain"
    | "diary"
    | "tierlist"
    | "tutorial"
    | "editorial"
    | "vlog"
    | "travel"
    | "kinetic"
    | "story"
    | "steps"
    | "review"
    | undefined;
};

export const ITEM_LABELS: Record<TemplateItemKind, string> = {
  card: "การ์ดคำใหญ่",
  title: "หัวคลิป",
  name: "ป้ายชื่อ",
  end: "การ์ดปิดท้าย",
  bullets: "หัวข้อย่อย",
  bar: "ป้ายหัวข้อเล็ก",
  comment: "กล่องคอมเมนต์",
  rank: "อันดับ",
  price: "ป้ายราคา",
  feature: "จุดเด่น ✓",
  cta: "ปุ่มสั่งซื้อ",
  mix: "ป้ายคำผสม",
  chapter: "การ์ดบท",
  head: "หัวข้อมีเลข",
  bubble: "กล่องคำพูด",
  tag: "ป้ายเมนู",
  tier: "ไอเทมจัดอันดับ",
  screen: "ภาพหน้าจอ",
  place: "ป้ายสถานที่",
  step: "ขั้นตอน",
  review: "ป้ายรีวิว",
};

/** How long a new item lasts, in seconds. */
export const ITEM_DURATION: Record<TemplateItemKind, number> = {
  card: 1.6,
  title: 2.8,
  name: 3,
  end: 2.5,
  bullets: 4,
  bar: 3,
  comment: 6,
  rank: 8,
  price: 4,
  feature: 4.5,
  cta: 3,
  mix: 2.4,
  chapter: 2.6,
  head: 3,
  bubble: 2.6,
  tag: 3,
  tier: 2.4,
  screen: 4,
  place: 3,
  step: 4,
  review: 4,
};

export const newItemId = () => `ti-${Math.random().toString(36).slice(2, 9)}`;

/** Items on screen at `time`, cards first so labels draw over them. */
export function itemsAt(items: TemplateItem[], time: number): TemplateItem[] {
  const order: Record<TemplateItemKind, number> = {
    card: 0,
    end: 1,
    bullets: 2,
    bar: 3,
    comment: 4,
    rank: 5,
    feature: 6,
    price: 7,
    cta: 8,
    mix: 9,
    head: 9,
    tag: 9,
    tier: 9,
    screen: 1,
    place: 9,
    step: 9,
    review: 9,
    bubble: 9,
    chapter: 9,
    title: 10,
    name: 11,
  };
  return items
    .filter((item) => time >= item.start && time < item.end)
    .sort((a, b) => order[a.kind] - order[b.kind]);
}

/** True while a full-screen card hides the picture (captions are hidden then). */
export function coverAt(items: TemplateItem[], time: number): boolean {
  return items.some(
    (item) =>
      ((item.kind === "card" || item.kind === "end") && time >= item.start && time < item.end) ||
      (item.kind === "rank" && time >= item.start && time < item.start + RANK_CARD),
  );
}

/** A rank opens with its big number card for this long, then becomes a corner badge. */
export const RANK_CARD = 1.6;
const NUMBER_FONT = "'Inter', system-ui, sans-serif";

type Run = { text: string; accent: boolean };

/** "a *b* c" → runs; an unclosed star is plain text. */
export function parseAccent(text: string): Run[] {
  const runs: Run[] = [];
  const re = /\*([^*]+)\*/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index), accent: false });
    runs.push({ text: m[1]!, accent: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), accent: false });
  return runs.filter((run) => run.text);
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);

type LineStyle = {
  size: number;
  weight: number;
  color: string;
  /** accent words: coloured text, a box behind them, or a highlighter bar under them */
  accent: { color: string } | { box: string; text: string } | { marker: string };
  maxWidth: number;
  /** 0–1: words appear one by one (1 = all shown) */
  reveal?: number | undefined;
  italic?: boolean | undefined;
};

function setFont(
  ctx: CanvasRenderingContext2D,
  font: string,
  size: number,
  weight: number,
  italic = false,
) {
  ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${font}`;
}

/** Shrinks the size until every hard line fits. */
function fitSize(
  ctx: CanvasRenderingContext2D,
  font: string,
  lines: string[],
  size: number,
  weight: number,
  maxWidth: number,
): number {
  let s = size;
  for (let i = 0; i < 24; i++) {
    setFont(ctx, font, s, weight);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l.replace(/\*/g, "")).width));
    if (widest <= maxWidth) return s;
    s *= 0.92;
  }
  return s;
}

/** Draws centred (or left-aligned) lines with accent runs; returns the block height. */
function drawLines(
  ctx: CanvasRenderingContext2D,
  font: string,
  text: string,
  x: number,
  y: number,
  st: LineStyle,
  align: "center" | "left" = "center",
): number {
  const lines = text.split("\n").filter((l) => l.trim());
  if (!lines.length) return 0;
  const size = fitSize(ctx, font, lines, st.size, st.weight, st.maxWidth);
  const lineHeight = size * 1.25;
  setFont(ctx, font, size, st.weight, st.italic);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  // words (split at spaces; an accent run is one word) for the word-by-word build
  const pieces = lines.map((line) =>
    parseAccent(line).flatMap((run) =>
      run.accent
        ? [run]
        : run.text
            .split(/(\s+)/)
            .filter(Boolean)
            .map((t) => ({ text: t, accent: false })),
    ),
  );
  const words = pieces.flat().filter((p) => p.text.trim()).length;
  let seen = 0;
  const baseAlpha = ctx.globalAlpha;
  lines.forEach((_, i) => {
    const runs = pieces[i]!;
    const widths = runs.map((r) => ctx.measureText(r.text).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let cx = align === "center" ? x - total / 2 : x;
    const cy = y + lineHeight * (i + 0.5);
    runs.forEach((run, j) => {
      const w = widths[j]!;
      let shown = 1;
      if (st.reveal !== undefined && run.text.trim()) {
        shown = clamp01(st.reveal * words - seen);
        seen++;
      }
      if (shown <= 0) {
        cx += w;
        return;
      }
      ctx.globalAlpha = baseAlpha * shown;
      const rise = (1 - easeOut(shown)) * size * 0.25;
      if (run.accent && "box" in st.accent) {
        const padX = size * 0.16;
        ctx.fillStyle = st.accent.box;
        ctx.beginPath();
        ctx.roundRect(cx - padX, cy - size * 0.62 + rise, w + padX * 2, size * 1.24, size * 0.16);
        ctx.fill();
        ctx.fillStyle = st.accent.text;
      } else if (run.accent && "marker" in st.accent) {
        // highlighter: the lower half of the line, as a marker pen would
        ctx.fillStyle = st.accent.marker;
        ctx.fillRect(cx - size * 0.12, cy - size * 0.02 + rise, w + size * 0.24, size * 0.46);
        ctx.fillStyle = st.color;
      } else if (run.accent && "color" in st.accent) {
        ctx.fillStyle = st.accent.color;
      } else {
        ctx.fillStyle = st.color;
      }
      ctx.fillText(run.text, cx, cy + rise);
      cx += w;
    });
  });
  ctx.globalAlpha = baseAlpha;
  return lineHeight * lines.length;
}

function blockHeight(ctx: CanvasRenderingContext2D, font: string, text: string, st: LineStyle) {
  const lines = text.split("\n").filter((l) => l.trim());
  if (!lines.length) return 0;
  return fitSize(ctx, font, lines, st.size, st.weight, st.maxWidth) * 1.25 * lines.length;
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const tone: CardTone = item.kind === "end" ? "dark" : (item.tone ?? "light");
  const bg = F(tone === "light" ? theme.light : tone === "dark" ? theme.dark : theme.accent);
  const fg = T(tone === "dark" ? "#FFFFFF" : theme.ink);
  const explain = theme.variant === "explain";
  if (cardPart !== "text") {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  if (cardPart === "bg") return;
  const accent: LineStyle["accent"] =
    tone === "dark"
      ? { color: theme.accent }
      : explain && tone === "light"
        ? { marker: theme.accent }
        : { box: tone === "accent" ? "#FFFFFF" : theme.accent, text: theme.ink };
  const maxWidth = w * 0.85;
  // Explainer cards cut in hard and build word by word; Podcast cards pop.
  const build = explain
    ? clamp01((time - item.start) / Math.max(0.3, Math.min(0.9, (item.end - item.start) * 0.55)))
    : undefined;
  const small: LineStyle = {
    size: h * (explain ? 0.04 : 0.028),
    weight: explain ? 700 : 400,
    color: fg,
    accent,
    maxWidth,
    reveal: build,
  };
  const big: LineStyle = {
    size: h * (item.kind === "end" ? 0.06 : explain ? 0.088 : 0.083),
    weight: 700,
    color: fg,
    accent,
    maxWidth,
    reveal: build,
  };
  const foot: LineStyle = { ...small, size: h * 0.027, weight: 400 };
  const gapTop = item.small ? h * (explain ? 0.006 : 0.036) : 0;
  const gapFoot = item.foot ? h * 0.026 : 0;
  const total =
    blockHeight(ctx, theme.font, item.small ?? "", small) +
    gapTop +
    blockHeight(ctx, theme.font, item.text, big) +
    gapFoot +
    blockHeight(ctx, theme.font, item.foot ?? "", foot);
  let y = h / 2 - total / 2;
  const t = explain ? 1 : easeOut((time - item.start) / 0.35);
  // a line with its own timing comes in its own way, not the card's
  const tOf = (key: LineKey) => (ownLineTiming(item, key) ? 1 : t);
  const styleOf = (key: LineKey, style: LineStyle): LineStyle =>
    ownLineTiming(item, key) ? { ...style, reveal: undefined } : style;
  ctx.save();
  const smallH = blockHeight(ctx, theme.font, item.small ?? "", small);
  const smallY = y;
  partLine(ctx, item, "small", w / 2, smallY + smallH / 2, w, h, () => {
    ctx.globalAlpha *= 0.35 + 0.65 * tOf("small");
    drawLines(ctx, theme.font, item.small ?? "", w / 2, smallY, styleOf("small", small));
  });
  y += smallH + gapTop;
  const bigH = blockHeight(ctx, theme.font, item.text, big);
  const bigY = y;
  partLine(ctx, item, "text", w / 2, bigY + bigH / 2, w, h, () => {
    const scale = 0.86 + 0.14 * tOf("text");
    ctx.save();
    ctx.globalAlpha *= 0.35 + 0.65 * tOf("text");
    ctx.translate(w / 2, bigY + bigH / 2);
    ctx.scale(scale, scale);
    drawLines(ctx, theme.font, item.text, 0, -bigH / 2, styleOf("text", big));
    ctx.restore();
  });
  y += bigH + gapFoot;
  const footH = blockHeight(ctx, theme.font, item.foot ?? "", foot);
  const footY = y;
  partLine(ctx, item, "foot", w / 2, footY + footH / 2, w, h, () => {
    ctx.globalAlpha *= 0.35 + 0.65 * tOf("foot");
    drawLines(ctx, theme.font, item.foot ?? "", w / 2, footY, styleOf("foot", foot));
  });
  ctx.restore();
}

/** Topic bullets: navy pills with a red marker, one more every beat. */
function drawBullets(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const list = item.text
    .split(/\n|\s\/\s/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (!list.length) return;
  const outT = clamp01((item.end - time) / 0.22);
  const size = h * 0.034;
  const padX = size * 0.62;
  const marker = size * 0.9;
  const pillH = size * 1.55;
  const gap = h * 0.012;
  const maxWidth = w * 0.7;
  const top = h * 0.42 - (list.length * (pillH + gap)) / 2;
  // all appear within the first 60% of the time
  const beat = Math.max(0.25, ((item.end - item.start) * 0.6) / list.length);
  list.forEach((text, i) => {
    const appear = easeOut((time - item.start - i * beat) / 0.3);
    if (appear <= 0) return;
    const s = fitSize(ctx, theme.font, [text], size, 700, maxWidth);
    setFont(ctx, theme.font, s, 700, true);
    const textW = ctx.measureText(text.replace(/\*/g, "")).width;
    const boxW = textW + padX * 2 + marker;
    const x = w / 2 - boxW / 2 - (1 - appear) * w * 0.08;
    const y = top + i * (pillH + gap);
    ctx.save();
    ctx.globalAlpha = Math.min(appear, outT);
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = size * 0.5;
    ctx.shadowOffsetY = size * 0.15;
    ctx.fillStyle = F("#14285A");
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, pillH, size * 0.28);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#E5322D";
    ctx.beginPath();
    const mx = x + padX * 0.8;
    const my = y + pillH / 2;
    ctx.moveTo(mx, my - size * 0.3);
    ctx.lineTo(mx + size * 0.5, my);
    ctx.lineTo(mx, my + size * 0.3);
    ctx.closePath();
    ctx.fill();
    drawLines(
      ctx,
      theme.font,
      text,
      x + padX + marker,
      y + pillH / 2 - s * 0.625,
      {
        size: s,
        weight: 700,
        color: T("#FFFFFF"),
        accent: { color: theme.accent },
        maxWidth,
        italic: true,
      },
      "left",
    );
    ctx.restore();
  });
}

/** A small black topic tag at the top left. */
function drawBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const inT = easeOut((time - item.start) / 0.3);
  const outT = clamp01((item.end - time) / 0.2);
  const size = h * 0.024;
  const maxWidth = w * 0.8;
  const s = fitSize(ctx, theme.font, [item.text || " "], size, 700, maxWidth);
  setFont(ctx, theme.font, s, 700);
  const textW = ctx.measureText(item.text.replace(/\*/g, "")).width;
  const padX = s * 0.7;
  const boxH = s * 1.7;
  const x = w * 0.065;
  const y = h * 0.085 - (1 - inT) * h * 0.02;
  ctx.save();
  ctx.globalAlpha = Math.min(inT, outT);
  ctx.fillStyle = F("#111111");
  ctx.beginPath();
  ctx.roundRect(x, y, textW + padX * 2, boxH, s * 0.3);
  ctx.fill();
  drawLines(
    ctx,
    theme.font,
    item.text,
    x + padX,
    y + boxH / 2 - s * 0.625,
    { size: s, weight: 700, color: T("#FFFFFF"), accent: { color: theme.accent }, maxWidth },
    "left",
  );
  ctx.restore();
}

function drawTitle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const inT = easeOut((time - item.start) / 0.32);
  const outT = clamp01((item.end - time) / 0.22);
  const size = h * 0.033;
  const maxWidth = w * 0.78;
  const st: LineStyle = {
    size,
    weight: 700,
    color: T(theme.ink),
    accent: { box: theme.accent, text: theme.ink },
    maxWidth,
  };
  const small: LineStyle = { ...st, size: size * 0.62, weight: 400 };
  const lines = item.text.split("\n").filter((l) => l.trim());
  const s = fitSize(ctx, theme.font, lines.length ? lines : [" "], st.size, 700, maxWidth);
  setFont(ctx, theme.font, s, 700);
  const textW = Math.max(...lines.map((l) => ctx.measureText(l.replace(/\*/g, "")).width), 1);
  let smallW = 0;
  if (item.small) {
    setFont(ctx, theme.font, small.size, 400);
    smallW = ctx.measureText(item.small).width;
  }
  const smallH = item.small ? blockHeight(ctx, theme.font, item.small, small) : 0;
  const mainH = blockHeight(ctx, theme.font, item.text, st);
  const padX = size * 0.6;
  const padY = size * 0.42;
  const boxW = Math.max(textW, smallW) + padX * 2;
  const boxH = smallH + mainH + padY * 2;
  const cx = w / 2;
  const top = h * 0.12;
  ctx.save();
  ctx.globalAlpha = Math.min(inT, outT);
  const scale = 0.85 + 0.15 * inT;
  ctx.translate(cx, top + boxH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -(top + boxH / 2));
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = size * 0.6;
  ctx.shadowOffsetY = size * 0.18;
  ctx.fillStyle = F("#FFFFFF");
  ctx.beginPath();
  ctx.roundRect(cx - boxW / 2, top, boxW, boxH, size * 0.34);
  ctx.fill();
  ctx.shadowColor = "transparent";
  let y = top + padY;
  if (item.small) y += drawLines(ctx, theme.font, item.small, cx, y, small);
  drawLines(ctx, theme.font, item.text, cx, y, st);
  ctx.restore();
}

function drawName(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const inT = easeOut((time - item.start) / 0.38);
  const outT = clamp01((item.end - time) / 0.22);
  const x = w * 0.065 - (1 - inT) * w * 0.06;
  const top = h * 0.6;
  ctx.save();
  ctx.globalAlpha = Math.min(inT, outT);
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(x, top, w * 0.074, h * 0.0042, h * 0.0042);
  ctx.fill();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = h * 0.008;
  ctx.shadowOffsetY = h * 0.002;
  const maxWidth = w * 0.86;
  const nameH = drawLines(
    ctx,
    theme.font,
    item.text,
    x,
    top + h * 0.012,
    {
      size: h * 0.032,
      weight: 700,
      color: T("#FFFFFF"),
      accent: { color: theme.accent },
      maxWidth,
    },
    "left",
  );
  if (item.small) {
    drawLines(
      ctx,
      theme.font,
      item.small,
      x,
      top + h * 0.012 + nameH,
      {
        size: h * 0.022,
        weight: 400,
        color: T("#FFFFFF"),
        accent: { color: theme.accent },
        maxWidth,
      },
      "left",
    );
  }
  ctx.restore();
}

/**
 * Pink Pop: a three-line keyword stack beside the person, overlapping:
 * a thin white line, a huge accent word (heavy sans or italic serif) that
 * glows, and a bold white line; each slides in blurred, one after another.
 */
function drawMix(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const outT = clamp01((item.end - time) / 0.2);
  const boxW = w * 0.61;
  const pos = item.pos ?? "right";
  const left =
    pos === "left" ? w * 0.0185 : pos === "center" ? (w - boxW) / 2 : w - w * 0.0185 - boxW;
  const cx = left + boxW / 2;
  const script = item.lettering === "script";
  const bigText = item.text.replace(/[*_]/g, "");
  const len = Math.max(3, [...bigText].length);
  const bigPx = Math.max(84, Math.min(script ? 156 : 172, (script ? 980 : 1040) / len)) / 1536;
  const sans = `'Inter', ${theme.font}`;
  const serif = `'Playfair Display', ${theme.font}`;
  const lines: {
    text: string;
    font: string;
    size: number;
    color: string;
    delay: number;
    glow: boolean;
  }[] = [];
  if (item.small)
    lines.push({
      text: item.small,
      font: `500 ${h * 0.048}px ${sans}`,
      size: h * 0.048,
      color: T("#FFFFFF"),
      delay: 0,
      glow: false,
    });
  lines.push({
    text: bigText,
    font: script ? `italic 700 ${h * bigPx}px ${serif}` : `800 ${h * bigPx}px ${sans}`,
    size: h * bigPx,
    color: theme.accent,
    delay: 0.11,
    glow: true,
  });
  if (item.foot)
    lines.push({
      text: item.foot,
      font: `800 ${h * 0.056}px ${sans}`,
      size: h * 0.056,
      color: T("#FFFFFF"),
      delay: 0.22,
      glow: false,
    });
  // the big word overlaps the lines around it (Edit Center: -.16em / -.12em)
  const heights = lines.map((l) => l.size * (l.glow ? 0.72 : 1.05));
  const total = heights.reduce((a, b) => a + b, 0);
  let y = h * 0.28 + (h * 0.12 - total) / 2;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const keys: LineKey[] = [
    ...(item.small ? (["small"] as const) : []),
    "text",
    ...(item.foot ? (["foot"] as const) : []),
  ];
  lines.forEach((line, i) => {
    const t = easeOut((time - item.start - line.delay) / 0.24);
    const lineH = heights[i]!;
    const key = keys[i] ?? "text";
    const lineY = y;
    partLine(ctx, item, key, cx, lineY + lineH / 2, w, h, () => {
      const y = lineY;
      if (t > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(t, outT);
        ctx.font = line.font;
        let size = line.size;
        while (ctx.measureText(line.text).width > boxW && size > line.size * 0.5) {
          size *= 0.93;
          ctx.font = line.font.replace(/[\d.]+px/, `${size}px`);
        }
        ctx.translate(cx - (1 - t) * w * 0.13, y + lineH / 2);
        ctx.scale(1 + (1 - t) * 0.25, 1);
        ctx.shadowColor = line.glow ? theme.accent : "rgba(0,0,0,0.22)";
        ctx.shadowBlur = line.glow ? h * 0.018 : h * 0.008;
        ctx.shadowOffsetY = line.glow ? 0 : h * 0.002;
        ctx.fillStyle = line.color;
        ctx.fillText(line.text, 0, 0);
        ctx.restore();
      }
    });
    y += lineH;
  });
  ctx.restore();
}

/** Sell & Review: a tilted price tag at the top right (old price struck out). */
function drawPrice(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const inT = easeOut((time - item.start) / 0.34);
  const outT = clamp01((item.end - time) / 0.22);
  const big = h * 0.0625;
  const old = h * 0.023;
  const sub = h * 0.02;
  ctx.font = `800 ${big}px ${NUMBER_FONT}`;
  const priceText = item.text || "0";
  let bigSize = big;
  while (ctx.measureText(priceText).width > w * 0.5 && bigSize > big * 0.4) {
    bigSize *= 0.92;
    ctx.font = `800 ${bigSize}px ${NUMBER_FONT}`;
  }
  const priceW = ctx.measureText(priceText).width;
  setFont(ctx, theme.font, old, 400);
  const oldW = item.small ? ctx.measureText(item.small).width : 0;
  setFont(ctx, theme.font, sub, 400);
  const subW = item.foot ? ctx.measureText(item.foot.replace(/\*/g, "")).width : 0;
  const padX = h * 0.021;
  const boxW = Math.max(priceW, oldW, subW) + padX * 2;
  const boxH =
    h * 0.0094 +
    (item.small ? old * 1.3 : 0) +
    bigSize * 1.05 +
    (item.foot ? sub * 1.4 + h * 0.004 : 0) +
    h * 0.0135;
  const right = w - w * 0.065;
  const top = h * 0.135;
  const cx = right - boxW / 2;
  ctx.save();
  ctx.globalAlpha = Math.min(inT, outT);
  ctx.translate(cx, top + boxH / 2);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.scale(0.8 + 0.2 * inT, 0.8 + 0.2 * inT);
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = h * 0.017;
  ctx.shadowOffsetY = h * 0.007;
  ctx.fillStyle = F(theme.accent);
  ctx.beginPath();
  ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, h * 0.0156);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = T(theme.ink);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let y = -boxH / 2 + h * 0.0094;
  if (item.small) {
    setFont(ctx, theme.font, old, 400);
    ctx.globalAlpha *= 0.6;
    ctx.fillText(item.small, 0, y + old * 0.65);
    const sw = ctx.measureText(item.small).width;
    ctx.fillRect(-sw / 2, y + old * 0.62, sw, Math.max(1, old * 0.07));
    ctx.globalAlpha /= 0.6;
    y += old * 1.3;
  }
  ctx.font = `800 ${bigSize}px ${NUMBER_FONT}`;
  ctx.fillText(priceText, 0, y + bigSize * 0.55);
  y += bigSize * 1.05 + h * 0.004;
  if (item.foot) {
    drawLines(ctx, theme.font, item.foot, 0, y, {
      size: sub,
      weight: 400,
      color: T(theme.ink),
      accent: { color: theme.ink },
      maxWidth: w * 0.5,
    });
  }
  ctx.restore();
}

/** Sell & Review: selling points in white pills with a ✓, one more each beat. */
function drawFeatures(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const list = item.text
    .split(/\n|\s\/\s/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 5);
  if (!list.length) return;
  const outT = clamp01((item.end - time) / 0.22);
  const size = h * 0.027;
  const tick = h * 0.03;
  const padL = h * 0.0115;
  const padR = h * 0.0156;
  const pillH = Math.max(tick + h * 0.012, size * 1.9);
  const gap = h * 0.0094;
  const maxWidth = w * 0.6;
  const x0 = w * 0.065;
  const top = h * 0.125;
  const beat = Math.max(0.3, ((item.end - item.start) * 0.55) / list.length);
  list.forEach((text, i) => {
    const appear = easeOut((time - item.start - i * beat) / 0.32);
    if (appear <= 0) return;
    const s = fitSize(ctx, theme.font, [text], size, 700, maxWidth - tick - padL - padR);
    setFont(ctx, theme.font, s, 700);
    const tw = ctx.measureText(text.replace(/\*/g, "")).width;
    const boxW = padL + tick + h * 0.0083 + tw + padR;
    const y = top + i * (pillH + gap);
    const scale = 0.8 + 0.2 * appear;
    ctx.save();
    ctx.globalAlpha = Math.min(appear, outT);
    ctx.translate(x0, y + pillH / 2);
    ctx.scale(scale, scale);
    ctx.translate(-x0, -(y + pillH / 2));
    ctx.shadowColor = "rgba(0,0,0,0.22)";
    ctx.shadowBlur = h * 0.012;
    ctx.shadowOffsetY = h * 0.004;
    ctx.fillStyle = F("#FFFFFF");
    ctx.beginPath();
    ctx.roundRect(x0, y, boxW, pillH, h * 0.0115);
    ctx.fill();
    ctx.shadowColor = "transparent";
    const cx = x0 + padL + tick / 2;
    const cy = y + pillH / 2;
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, tick / 2, 0, Math.PI * 2);
    ctx.fill();
    // the tick mark, drawn so it never depends on a font having ✓
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = tick * 0.12;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(cx - tick * 0.22, cy + tick * 0.02);
    ctx.lineTo(cx - tick * 0.05, cy + tick * 0.18);
    ctx.lineTo(cx + tick * 0.24, cy - tick * 0.16);
    ctx.stroke();
    drawLines(
      ctx,
      theme.font,
      text,
      x0 + padL + tick + h * 0.0083,
      cy - s * 0.625,
      {
        size: s,
        weight: 700,
        color: T(theme.ink),
        accent: { box: theme.accent, text: theme.ink },
        maxWidth,
      },
      "left",
    );
    ctx.restore();
  });
}

/** Sell & Review: an order button in the middle, pressed by a pointing hand. */
function drawCta(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const t = time - item.start;
  const inT = easeOut(t / 0.34);
  const outT = clamp01((item.end - time) / 0.22);
  // pressed at 0.9 s for 0.3 s, as Edit Center's aPress
  const press = t > 0.9 && t < 1.2 ? Math.sin(((t - 0.9) / 0.3) * Math.PI) : 0;
  const text = item.text || "ສັ່ງເລີຍ";
  const size = h * 0.044;
  const s = fitSize(ctx, theme.font, [text], size, 700, w * 0.7);
  setFont(ctx, theme.font, s, 700);
  const tw = ctx.measureText(text.replace(/\*/g, "")).width;
  const padX = h * 0.042;
  const boxW = tw + padX * 2;
  const boxH = s * 1.75;
  const cx = w / 2;
  const top = h * 0.54;
  ctx.save();
  ctx.globalAlpha = Math.min(inT, outT);
  const scale = (0.8 + 0.2 * inT) * (1 - 0.06 * press);
  ctx.translate(cx, top + boxH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -(top + boxH / 2));
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = h * 0.019;
  ctx.shadowOffsetY = h * 0.007;
  ctx.fillStyle = F(theme.accent);
  ctx.beginPath();
  ctx.roundRect(cx - boxW / 2, top, boxW, boxH, boxH / 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  drawLines(ctx, theme.font, text, cx, top + boxH / 2 - s * 0.625, {
    size: s,
    weight: 700,
    color: T(theme.ink),
    accent: { color: theme.ink },
    maxWidth: w * 0.7,
  });
  // the hand comes in at 0.3 s and taps
  const hand = easeOut((t - 0.3) / 0.5);
  if (hand > 0) {
    ctx.save();
    ctx.globalAlpha *= hand;
    ctx.font = `${h * 0.057}px 'Apple Color Emoji', 'Noto Color Emoji', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const hx = cx + boxW / 2 - h * 0.006;
    const hy = top + boxH + h * 0.02 + (1 - hand) * h * 0.04 - press * h * 0.01;
    ctx.fillText("👆", hx, hy);
    ctx.restore();
  }
  ctx.restore();
  if (item.foot) {
    ctx.save();
    ctx.globalAlpha = Math.min(inT, outT);
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = h * 0.0063;
    drawLines(ctx, theme.font, item.foot, cx, top + boxH + h * 0.05, {
      size: h * 0.024,
      weight: 700,
      color: "#FFFFFF",
      accent: { color: theme.accent },
      maxWidth: w * 0.86,
    });
    ctx.restore();
  }
}

/**
 * Top 5: a rank opens with a full-screen card (label, huge number, name),
 * then sits as a badge in the top left corner while it is talked about.
 */
function drawRank(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const num = (item.num || "1").slice(0, 3);
  const cardEnd = Math.min(item.end, item.start + RANK_CARD);
  if (time < cardEnd) {
    const tone: CardTone = item.tone ?? "dark";
    const bg = F(tone === "light" ? theme.light : tone === "dark" ? theme.dark : theme.accent);
    const fg = T(tone === "dark" ? "#FFFFFF" : theme.ink);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const fade = easeOut((time - item.start) / 0.3);
    const slam = easeOut((time - item.start) / 0.38);
    const accent: LineStyle["accent"] =
      tone === "dark" ? { color: theme.accent } : { box: "#FFFFFF", text: theme.ink };
    const label = item.small || "ອັນດັບ";
    const labelSize = h * 0.03;
    const numSize = h * 0.22;
    const nameSize = h * 0.05;
    const maxWidth = w * 0.86;
    const nameH = item.text
      ? blockHeight(ctx, theme.font, item.text, {
          size: nameSize,
          weight: 700,
          color: fg,
          accent,
          maxWidth,
        })
      : 0;
    const labelGap = labelSize * 0.7;
    const total = labelSize * 1.25 + labelGap + numSize * 1.02 + nameH;
    let y = h / 2 - total / 2;
    ctx.save();
    ctx.globalAlpha = fade * 0.75;
    drawLines(ctx, theme.font, label, w / 2, y, {
      size: labelSize,
      weight: 400,
      color: fg,
      accent,
      maxWidth,
    });
    ctx.restore();
    y += labelSize * 1.25 + labelGap;
    ctx.save();
    // the number slams in: from big and transparent to its size
    const scale = 1.35 - 0.35 * slam;
    ctx.globalAlpha = clamp01(slam * 1.4);
    ctx.translate(w / 2, y + numSize * 0.5);
    ctx.scale(scale, scale);
    ctx.font = `800 ${numSize}px ${NUMBER_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = tone === "dark" ? theme.accent : theme.ink;
    ctx.fillText(num, 0, 0);
    ctx.restore();
    y += numSize * 1.02;
    if (item.text) {
      ctx.save();
      ctx.globalAlpha = fade;
      drawLines(ctx, theme.font, item.text, w / 2, y, {
        size: nameSize,
        weight: 700,
        color: fg,
        accent,
        maxWidth,
      });
      ctx.restore();
    }
    return;
  }
  // the corner badge
  const inT = easeOut((time - cardEnd) / 0.35);
  const outT = clamp01((item.end - time) / 0.22);
  const box = h * 0.0625;
  const x = w * 0.056 - (1 - inT) * w * 0.06;
  const top = h * 0.078;
  ctx.save();
  ctx.globalAlpha = Math.min(inT, outT);
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = h * 0.012;
  ctx.shadowOffsetY = h * 0.004;
  ctx.font = `800 ${box * 0.7}px ${NUMBER_FONT}`;
  const numW = Math.max(box, ctx.measureText(num).width + box * 0.4);
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(x, top, numW, box, box * 0.25);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(num, x + numW / 2, top + box / 2 + box * 0.03);
  if (item.text) {
    const size = h * 0.028;
    const maxWidth = w * 0.86 - numW - h * 0.0104;
    const s = fitSize(ctx, theme.font, [item.text], size, 700, maxWidth - size * 1.1);
    setFont(ctx, theme.font, s, 700);
    const tw = ctx.measureText(item.text.replace(/\*/g, "")).width;
    const tx = x + numW + h * 0.0104;
    const th = s * 1.9;
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = h * 0.012;
    ctx.shadowOffsetY = h * 0.004;
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.roundRect(tx, top + box / 2 - th / 2, tw + s * 1.1, th, h * 0.0125);
    ctx.fill();
    ctx.shadowColor = "transparent";
    drawLines(
      ctx,
      theme.font,
      item.text,
      tx + s * 0.55,
      top + box / 2 - s * 0.625,
      {
        size: s,
        weight: 700,
        color: theme.ink,
        accent: { box: theme.accent, text: theme.ink },
        maxWidth,
      },
      "left",
    );
  }
  ctx.restore();
}

/** The comment being answered: a white speech bubble that stays on screen. */
function drawComment(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const inT = easeOut((time - item.start) / 0.34);
  const outT = clamp01((item.end - time) / 0.22);
  const name = (item.small || "").replace(/^@/, "").trim();
  const thai = /[\u0E00-\u0E7F]/.test(item.text + name);
  const head = `${thai ? "ตอบกลับ" : "ຕອບກັບ"} @${name || (thai ? "ผู้ติดตาม" : "ຜູ້ຕິດຕາມ")}`;
  const size = h * 0.029;
  const headSize = h * 0.0177;
  const avatar = h * 0.028;
  const padX = h * 0.0177;
  const padTop = h * 0.0125;
  const padBottom = h * 0.0156;
  const maxText = w * 0.76 - padX * 2;
  const st: LineStyle = {
    size,
    weight: 700,
    color: T(theme.ink),
    accent: { box: theme.accent, text: theme.ink },
    maxWidth: maxText,
  };
  // wrap the comment into lines that fit the bubble
  const words = item.text.split(/(\s+)/).filter(Boolean);
  setFont(ctx, theme.font, size, 700);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current + word;
    if (current.trim() && ctx.measureText(next.replace(/\*/g, "")).width > maxText) {
      lines.push(current.trim());
      current = word.trimStart();
    } else current = next;
  }
  if (current.trim()) lines.push(current.trim());
  const text = lines.slice(0, 4).join("\n");
  const textW = Math.max(
    ...text.split("\n").map((l) => ctx.measureText(l.replace(/\*/g, "")).width),
    1,
  );
  setFont(ctx, theme.font, headSize, 400);
  const headW = avatar + h * 0.0073 + ctx.measureText(head).width;
  const textH = blockHeight(ctx, theme.font, text, st);
  const boxW = Math.min(w * 0.76, Math.max(textW, headW) + padX * 2);
  const boxH = padTop + avatar + h * 0.004 + textH + padBottom;
  const x = w * 0.065;
  const top = h * 0.12;
  ctx.save();
  ctx.globalAlpha = Math.min(inT, outT);
  // pops from the tail, at the bottom left
  const scale = 0.85 + 0.15 * inT;
  ctx.translate(x, top + boxH);
  ctx.scale(scale, scale);
  ctx.translate(-x, -(top + boxH));
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = h * 0.012;
  ctx.shadowOffsetY = h * 0.004;
  ctx.fillStyle = F("#FFFFFF");
  ctx.beginPath();
  ctx.roundRect(x, top, boxW, boxH, h * 0.0156);
  ctx.moveTo(x + h * 0.024, top + boxH - 1);
  ctx.lineTo(x + h * 0.024, top + boxH + h * 0.0135);
  ctx.lineTo(x + h * 0.046, top + boxH - 1);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  const ay = top + padTop + avatar / 2;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(x + padX + avatar / 2, ay, avatar / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  setFont(ctx, theme.font, avatar * 0.55, 700);
  ctx.fillText([...(name || "?")][0] ?? "?", x + padX + avatar / 2, ay);
  ctx.textAlign = "left";
  ctx.globalAlpha *= 0.65;
  setFont(ctx, theme.font, headSize, 400);
  ctx.fillText(head, x + padX + avatar + h * 0.0073, ay);
  ctx.globalAlpha /= 0.65;
  drawLines(ctx, theme.font, text, x + padX, top + padTop + avatar + h * 0.004, st, "left");
  ctx.restore();
}

/* ------------------------------- Daily Diary ------------------------------- */

const SCRIPT_FONT = "'Great Vibes'";
const HAND_FONT = "'Caveat'";
const SERIF_FONT = "'Instrument Serif'";
const DIARY_CREAM = "#F6EEC8";
const DIARY_PURPLE = "#6B5A8E";

/** "plain *star* words" → [plain words, star word]; long text without stars splits in two. */
export function diarySplit(text: string): [string, string] {
  const m = /^(.*?)\*([^*]+)\*(.*)$/.exec(text);
  if (m && (m[1]!.trim() || m[3]!.trim()))
    return [`${m[1]!} ${m[3]!}`.replace(/\s+/g, " ").trim(), m[2]!.trim()];
  const plain = text.replace(/\*/g, "").trim();
  const words = plain.split(/\s+/);
  if (words.length < 2) return [plain, ""];
  const total = words.join("").length;
  let k = 1;
  let best = Infinity;
  for (let i = 1; i < words.length; i++) {
    const d = Math.abs(words.slice(0, i).join("").length - total * 0.55);
    if (d < best) {
      best = d;
      k = i;
    }
  }
  return [words.slice(0, k).join(" "), words.slice(k).join(" ")];
}

/** Font string with the Lao/Thai font behind a Latin display font. */
const withFallback = (display: string, theme: TemplateTheme) => `${display}, ${theme.font}`;

/** Text shrunk to fit maxWidth; returns the size used. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: (size: number) => string,
  size: number,
  maxWidth: number,
) {
  let s = size;
  for (let i = 0; i < 20; i++) {
    ctx.font = font(s);
    if (ctx.measureText(text).width <= maxWidth) break;
    s *= 0.92;
  }
  return s;
}

/** Four-point sparkle centred on (x, y). */
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  const r = size / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.12, -r * 0.12, r, 0);
  ctx.quadraticCurveTo(r * 0.12, r * 0.12, 0, r);
  ctx.quadraticCurveTo(-r * 0.12, r * 0.12, -r, 0);
  ctx.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r);
  ctx.fill();
  ctx.restore();
}

/** A twinkling sparkle: pulses in size and turns, like Edit Center's aTw. */
function twinkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  time: number,
  delay: number,
  color = "#FFE27A",
) {
  const p = ((((time - delay) % 1.6) + 1.6) % 1.6) / 1.6;
  const k = 0.55 + 0.45 * Math.sin(Math.PI * p);
  ctx.save();
  ctx.globalAlpha *= 0.55 + 0.45 * k;
  ctx.translate(x, y);
  ctx.rotate((Math.PI / 9) * Math.sin(Math.PI * p));
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = size * 0.12;
  sparkle(ctx, 0, 0, size * k, color);
  ctx.restore();
}

/** Pink ribbon bow centred on (x, y), `size` wide. */
function bow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const k = size / 40;
  ctx.save();
  ctx.translate(x - 20 * k, y - 14 * k);
  ctx.scale(k, k);
  ctx.fillStyle = "#F6B8CB";
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 2;
  ctx.fill(
    new Path2D("M20 14C12 1 1 3 3 14 1 25 12 27 20 14ZM20 14C28 1 39 3 37 14 39 25 28 27 20 14Z"),
  );
  ctx.stroke(
    new Path2D("M20 14C12 1 1 3 3 14 1 25 12 27 20 14ZM20 14C28 1 39 3 37 14 39 25 28 27 20 14Z"),
  );
  ctx.strokeStyle = "#F6B8CB";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.stroke(new Path2D("M18 15 13 27M22 15 27 27"));
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(20, 14, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** White rounded pill with dark text, centred on x; returns its height. */
function diaryPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  top: number,
  u: number,
  theme: TemplateTheme,
  small: boolean,
  badge = false,
) {
  const fs = (small ? 26 : 34) * u;
  ctx.font = `${small ? 600 : 700} ${fs}px ${withFallback("'Inter'", theme)}`;
  const tw = ctx.measureText(text).width;
  const padX = (small ? 20 : 26) * u;
  const badgeW = badge ? 40 * u : 0;
  const pw = tw + padX * 2 + (badge ? badgeW - 4 * u : 0);
  const ph = fs + (small ? 19 : 25) * u;
  const left = x - pw / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = 18 * u;
  ctx.shadowOffsetY = 4 * u;
  ctx.fillStyle = F("#FFFFFF");
  ctx.beginPath();
  ctx.roundRect(left, top, pw, ph, ph / 2);
  ctx.fill();
  ctx.restore();
  let tx = left + padX;
  if (badge) {
    ctx.fillStyle = "#F6E7F0";
    ctx.beginPath();
    ctx.arc(left + padX - 14 * u + badgeW / 2, top + ph / 2, badgeW / 2, 0, Math.PI * 2);
    ctx.fill();
    sparkle(ctx, left + padX - 14 * u + badgeW / 2, top + ph / 2, 22 * u, "#E58BB0");
    tx += badgeW - 4 * u;
  }
  ctx.fillStyle = "#2B2430";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, tx, top + ph / 2 + 1 * u);
  return ph;
}

/** Soft pop-in: alpha plus a little scale, around (cx, cy). */
function popIn(ctx: CanvasRenderingContext2D, t: number, cx: number, cy: number) {
  const e = easeOut(t);
  ctx.globalAlpha *= clamp01(t * 2.2);
  const s = 0.8 + 0.2 * (1 - Math.pow(1 - clamp01(t), 2) * Math.cos(clamp01(t) * 4));
  ctx.translate(cx, cy);
  ctx.scale(e > 0 ? s : 0.8, e > 0 ? s : 0.8);
  ctx.translate(-cx, -cy);
}

/** Purple-edged white display text, as on Edit Center's diary titles. */
function softText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  u: number,
  color = "#FFFFFF",
  edge = DIARY_PURPLE,
) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 22 * u;
  ctx.shadowOffsetY = 3 * u;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowColor = edge;
  ctx.shadowBlur = 1 * u;
  ctx.shadowOffsetY = 2 * u;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Gold sun sticker (16 rays, radial gold), centred on (cx, cy), `size` across. */
function sun(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  const k = size / 100;
  ctx.save();
  ctx.translate(cx - 50 * k, cy - 50 * k);
  ctx.scale(k, k);
  ctx.shadowColor = "rgba(0,0,0,0.22)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  const g = ctx.createRadialGradient(45, 40, 0, 45, 40, 60);
  g.addColorStop(0, "#FFF6C2");
  g.addColorStop(0.55, "#F3C24F");
  g.addColorStop(1, "#C8891F");
  ctx.fillStyle = g;
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.translate(50, 50);
    ctx.rotate((i * 22.5 * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, (i % 2 ? 12 : 2) - 50);
    ctx.lineTo(3.5, -20);
    ctx.lineTo(-3.5, -20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(50, 50, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Daily Diary opening title, Edit Center's default: a gold sun, "my day",
 * then the hook in quotes, soft lilac with a white glow; it fades in.
 */
function drawDiarySun(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const local = time - item.start;
  const inT = easeOut(local / 0.9);
  const outT = clamp01((item.end - time) / 0.3);
  const cx = w / 2;
  const big = item.text.replace(/\*/g, "").trim();
  const fs = Math.max(64, Math.min(104, 1500 / Math.max(8, [...big].length))) * u;
  let y = 120 * u;
  ctx.save();
  ctx.globalAlpha = Math.min(inT, outT);
  ctx.translate(0, (1 - inT) * 16 * u);
  sun(ctx, cx, y + 75 * u, 150 * u);
  y += 154 * u;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const k1 = (text: string) => {
    ctx.save();
    ctx.font = `400 ${44 * u}px ${withFallback("'Inter'", theme)}`;
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 3 * u;
    ctx.shadowOffsetY = 1 * u;
    ctx.fillStyle = T("#FFFFFF");
    ctx.fillText(text, cx, y + 27.5 * u, w - 120 * u);
    ctx.restore();
    y += 55 * u;
  };
  k1((item.small || "my day").replace(/\*/g, ""));
  // the hook, wrapped if it is long (quote marks only if the user types them)
  ctx.font = `400 ${fs}px ${theme.font}`;
  const words = big.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > w - 120 * u) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const size = Math.min(
    fs,
    ...lines.map((l) => fitText(ctx, l, (s) => `400 ${s}px ${theme.font}`, fs, w - 120 * u)),
  );
  ctx.font = `400 ${size}px ${theme.font}`;
  const color = item.colors?.accent || "#F8DDF6";
  y += 4 * u;
  for (const l of lines) {
    const ly = y + (size * 1.18) / 2;
    ctx.save();
    // white glow, a lilac edge and a soft drop, as Edit Center's text-shadow
    ctx.shadowColor = "rgba(255,255,255,0.55)";
    ctx.shadowBlur = 24 * u;
    ctx.fillStyle = color;
    ctx.fillText(l, cx, ly);
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 5 * u;
    ctx.shadowOffsetY = 2 * u;
    ctx.fillText(l, cx, ly);
    ctx.shadowColor = "rgba(120,80,140,0.7)";
    ctx.shadowBlur = 2 * u;
    ctx.shadowOffsetY = 0;
    ctx.fillText(l, cx, ly);
    ctx.restore();
    y += size * 1.18;
  }
  if (item.foot) k1(item.foot.replace(/\*/g, ""));
  ctx.restore();
}

/** Daily Diary opening title, bow version: "my day" pill, a bold line between bows, a handwriting line. */
function drawDiaryTitle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const outT = clamp01((item.end - time) / 0.3);
  const local = time - item.start;
  const [a1, a2] = diarySplit(item.text);
  const cx = w / 2;
  let y = 150 * u;
  ctx.save();
  ctx.globalAlpha = outT;
  ctx.save();
  popIn(ctx, local / 0.35, cx, y + 30 * u);
  const ph = diaryPill(ctx, item.small || "my day", cx, y, u, theme, true);
  ctx.restore();
  y += ph + 18 * u;
  const fs1 = fitText(ctx, a1, (s) => `700 ${s}px ${theme.font}`, 92 * u, w * 0.62);
  const lineH1 = fs1 * 1.1;
  ctx.save();
  popIn(ctx, (local - 0.12) / 0.35, cx, y + lineH1 / 2);
  ctx.font = `700 ${fs1}px ${theme.font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const tw = ctx.measureText(a1).width;
  softText(ctx, a1, cx, y + lineH1 / 2, u, T("#FFFFFF"));
  bow(ctx, cx - tw / 2 - 49 * u, y + lineH1 / 2, 62 * u);
  bow(ctx, cx + tw / 2 + 49 * u, y + lineH1 / 2, 62 * u);
  ctx.restore();
  y += lineH1;
  if (a2) {
    const fs2 = fitText(
      ctx,
      a2,
      (s) => `700 ${s}px ${withFallback(HAND_FONT, theme)}`,
      100 * u,
      w * 0.8,
    );
    ctx.save();
    popIn(ctx, (local - 0.26) / 0.35, cx, y + fs2 * 0.55);
    ctx.font = `700 ${fs2}px ${withFallback(HAND_FONT, theme)}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    softText(ctx, a2, cx, y + fs2 * 0.55, u, theme.accent);
    ctx.restore();
    y += fs2 * 1.1;
  }
  if (item.foot) {
    ctx.globalAlpha *= clamp01((local - 0.4) / 0.4);
    ctx.font = `400 ${26 * u}px ${withFallback("'Inter'", theme)}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 8 * u;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(item.foot, cx, y + 16 * u, w * 0.6);
  }
  ctx.restore();
}

/** Chapter card: a big script word, a bold word in a frame, sparkles; the end card says "see you". */
function drawChapter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const local = time - item.start;
  const outT = clamp01((item.end - time) / 0.3);
  const text = item.text || (item.kind === "end" ? "see you" : "");
  const [a1, a2] =
    /\*/.test(text) || text.replace(/\*/g, "").length > 10 ? diarySplit(text) : [text, ""];
  const cx = w / 2;
  let y = (item.kind === "end" ? 700 : 640) * u;
  const top0 = y;
  // "luxe" entrance: fade up out of a slight blur
  const luxe = (t: number, cy: number) => {
    const e = easeOut(t);
    ctx.globalAlpha *= clamp01(t * 1.6);
    ctx.translate(0, (1 - e) * 26 * u);
    ctx.translate(cx, cy);
    ctx.scale(1.06 - 0.06 * e, 1.06 - 0.06 * e);
    ctx.translate(-cx, -cy);
  };
  ctx.save();
  ctx.globalAlpha = outT;
  const small = item.kind === "chapter" ? item.small : "";
  if (small) {
    ctx.save();
    popIn(ctx, local / 0.35, cx, y + 25 * u);
    y += diaryPill(ctx, small, cx, y, u, theme, true) + 18 * u;
    ctx.restore();
  }
  const fs1 = fitText(
    ctx,
    a1,
    (s) => `400 ${s}px ${withFallback(SCRIPT_FONT, theme)}`,
    150 * u,
    w * 0.86,
  );
  ctx.save();
  luxe(local / 0.6, y + fs1 * 0.55);
  ctx.font = `400 ${fs1}px ${withFallback(SCRIPT_FONT, theme)}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 26 * u;
  ctx.shadowOffsetY = 2 * u;
  ctx.fillStyle = T("#FFFFFF");
  ctx.fillText(a1, cx, y + fs1 * 0.55);
  ctx.restore();
  y += fs1 * 1.05 + 4 * u;
  if (a2) {
    const fs2 = fitText(
      ctx,
      a2,
      (s) => `800 ${s}px ${withFallback("'Inter'", theme)}`,
      89 * u,
      w * 0.62,
    );
    ctx.font = `800 ${fs2}px ${withFallback("'Inter'", theme)}`;
    const tw = ctx.measureText(a2).width;
    const boxW = tw + 44 * u;
    const boxH = fs2 * 1.05 + 16 * u;
    const circ = fs2 * 0.62 * 1.35;
    const gap = 20 * u;
    const rowW = circ + gap + boxW;
    const left = cx - rowW / 2;
    ctx.save();
    luxe((local - 0.22) / 0.6, y + boxH / 2);
    ctx.fillStyle = "#E9DCF2";
    ctx.beginPath();
    ctx.arc(left + circ / 2, y + boxH / 2, circ / 2, 0, Math.PI * 2);
    ctx.fill();
    sparkle(ctx, left + circ / 2, y + boxH / 2, circ * 0.45, DIARY_PURPLE);
    const bx = left + circ + gap;
    ctx.fillStyle = "rgba(40,36,52,0.38)";
    ctx.fillRect(bx, y, boxW, boxH);
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2 * u;
    ctx.strokeRect(bx, y, boxW, boxH);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 14 * u;
    ctx.fillStyle = T("#FFFFFF");
    ctx.fillText(a2, bx + boxW / 2, y + boxH / 2);
    ctx.restore();
    y += boxH;
  }
  if (item.foot) {
    ctx.save();
    ctx.globalAlpha *= clamp01((local - 0.42) / 0.4);
    ctx.font = `400 ${24 * u}px ${withFallback("'Inter'", theme)}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 8 * u;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillText(item.foot, cx, y + 22 * u, 640 * u);
    ctx.restore();
  }
  // sparkles around, as on a 1080-wide frame
  const ox = cx - 540 * u;
  ctx.globalAlpha *= clamp01(local / 0.4);
  for (const [x, yy, s, d] of [
    [150, 40, 30, 0],
    [880, 120, 40, 0.3],
    [110, 330, 26, 0.6],
    [900, 380, 30, 0.9],
  ] as const) {
    twinkle(ctx, ox + x * u, top0 + yy * u, s * u, local, d);
  }
  ctx.restore();
}

/** Numbered heading: "[2]" in a thin serif over the heading, cream. */
function drawHead(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const local = time - item.start;
  const outT = clamp01((item.end - time) / 0.3);
  const cx = w / 2;
  const top = 170 * u;
  ctx.save();
  ctx.globalAlpha = outT;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 6 * u;
  ctx.shadowOffsetY = 1 * u;
  ctx.fillStyle = T(DIARY_CREAM);
  ctx.save();
  ctx.globalAlpha *= clamp01(local / 0.4);
  ctx.font = `400 ${50 * u}px ${withFallback(SERIF_FONT, theme)}`;
  ctx.fillText(`[${item.num || "1"}]`, cx, top);
  ctx.restore();
  ctx.globalAlpha *= clamp01((local - 0.12) / 0.4);
  const lines = item.text
    .replace(/\*/g, "")
    .split("\n")
    .filter((l) => l.trim());
  const fs = Math.min(
    ...lines.map((l) => fitText(ctx, l, (s) => `400 ${s}px ${theme.font}`, 84 * u, w * 0.86)),
    84 * u,
  );
  ctx.font = `400 ${fs}px ${theme.font}`;
  lines.forEach((line, i) => ctx.fillText(line, cx, top + 66 * u + i * fs * 1.15));
  ctx.restore();
}

/** White speech bubble beside the person, its tail toward them. */
function drawBubble(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const local = time - item.start;
  const outT = clamp01((item.end - time) / 0.25);
  const right = item.pos === "right";
  const fs = 36 * u;
  const maxW = Math.min(600 * u, w * 0.8) - 56 * u;
  const font = (weight: number) => `${weight} ${fs}px ${withFallback("'Inter'", theme)}`;
  // wrap at spaces (Lao without spaces stays one line and shrinks)
  ctx.font = font(600);
  const words = item.text.replace(/\n/g, " ").split(/(\s+)/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line + word;
    if (line.trim() && ctx.measureText(next.replace(/\*/g, "")).width > maxW) {
      lines.push(line.trim());
      line = word.trimStart();
    } else line = next;
  }
  if (line.trim()) lines.push(line.trim());
  const size = Math.min(
    ...lines.map((l) =>
      fitText(
        ctx,
        l.replace(/\*/g, ""),
        (s) => `600 ${s}px ${withFallback("'Inter'", theme)}`,
        fs,
        maxW,
      ),
    ),
    fs,
  );
  const lh = size * 1.25;
  ctx.font = `600 ${size}px ${withFallback("'Inter'", theme)}`;
  const textW = Math.max(...lines.map((l) => ctx.measureText(l.replace(/\*/g, "")).width), 10 * u);
  const bw = textW + 56 * u;
  const bh = lh * lines.length + 34 * u;
  const top = 700 * u;
  const left = right ? w - 110 * u - bw : 110 * u;
  ctx.save();
  ctx.globalAlpha = outT;
  popIn(ctx, local / 0.32, right ? left + bw - 60 * u : left + 60 * u, top + bh);
  ctx.shadowColor = "rgba(0,0,0,0.2)";
  ctx.shadowBlur = 22 * u;
  ctx.shadowOffsetY = 6 * u;
  ctx.fillStyle = F("#FFFFFF");
  ctx.beginPath();
  ctx.roundRect(left, top, bw, bh, 30 * u);
  ctx.fill();
  // tail
  const tx = right ? left + bw - 42 * u : left + 42 * u;
  const dir = right ? -1 : 1;
  ctx.beginPath();
  ctx.moveTo(tx, top + bh - 6 * u);
  ctx.lineTo(tx + dir * 34 * u, top + bh - 6 * u);
  ctx.quadraticCurveTo(tx + dir * 6 * u, top + bh + 4 * u, tx - dir * 4 * u, top + bh + 18 * u);
  ctx.quadraticCurveTo(tx + dir * 2 * u, top + bh + 4 * u, tx, top + bh - 6 * u);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  lines.forEach((l, i) => {
    let x = left + 28 * u;
    const y = top + 17 * u + lh * (i + 0.5);
    for (const run of parseAccent(l)) {
      ctx.font = `${run.accent ? 800 : 600} ${size}px ${withFallback("'Inter'", theme)}`;
      ctx.fillStyle = T("#1D1B20");
      ctx.fillText(run.text, x, y);
      x += ctx.measureText(run.text).width;
    }
  });
  ctx.restore();
}

/** Menu tag: a pill with a sparkle badge ("ເມນູ :") and the dish under it. */
function drawTag(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const local = time - item.start;
  const outT = clamp01((item.end - time) / 0.3);
  const cx = w / 2;
  const top = 240 * u;
  ctx.save();
  ctx.globalAlpha = outT;
  ctx.save();
  popIn(ctx, local / 0.35, cx, top + 30 * u);
  const ph = diaryPill(
    ctx,
    `${(item.small || "ເມນູ").replace(/\*/g, "")} :`,
    cx,
    top,
    u,
    theme,
    false,
    true,
  );
  ctx.restore();
  if (item.text) {
    ctx.globalAlpha *= clamp01((local - 0.18) / 0.4);
    const text = item.text.replace(/\*/g, "");
    const fs = fitText(ctx, text, (s) => `400 ${s}px ${theme.font}`, 72 * u, w * 0.86);
    ctx.font = `400 ${fs}px ${theme.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 6 * u;
    ctx.shadowOffsetY = 1 * u;
    ctx.fillStyle = T("#FFFFFF");
    ctx.fillText(text, cx, top + ph + 16 * u);
  }
  ctx.restore();
}

export type Box = { x: number; y: number; w: number; h: number };

/** Can be dragged and resized: everything but the full-screen cards. */
export function isMovable(item: TemplateItem, theme: TemplateTheme): boolean {
  // full-screen cards: their words move, the card stays (see drawItem)
  return item.kind !== "tier" && item.kind !== "screen";
}

const boundsCache = new Map<string, Box | null>();

/** When the item has finished coming in (its bounds are measured there). */
function settledTime(item: TemplateItem): number {
  const t = item.start + (item.kind === "rank" ? RANK_CARD + 0.6 : 1.2);
  return Math.max(item.start, Math.min(t, item.end - 0.35));
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

/**
 * Where the item sits before it is moved, once it has come in: drawn alone
 * at a small size and measured from its pixels. Cached per item and frame size.
 */
export function itemBounds(
  item: TemplateItem,
  w: number,
  h: number,
  theme: TemplateTheme,
  line?: LineKey,
): Box | null {
  const { dx: _dx, dy: _dy, scale: _scale, ...rest } = item;
  // one line: where it naturally sits, whatever was moved
  const { parts: _parts, ...withoutParts } = rest;
  const shape = line ? withoutParts : rest;
  const { face: _face, avoid: _avoid, ...look } = theme;
  const key = JSON.stringify([shape, w, h, look, line ?? ""]);
  if (boundsCache.has(key)) return boundsCache.get(key)!;
  const k = Math.min(1, 320 / h);
  const cw = Math.max(1, Math.round(w * k));
  const ch = Math.max(1, Math.round(h * k));
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas?.getContext("2d") as CanvasRenderingContext2D | null | undefined;
  if (!ctx) return null;
  ctx.scale(k, k);
  cardPart = isFullCard(item, theme) ? "text" : "all";
  onlyLine = line ?? null;
  natural = !!line;
  try {
    drawItemShape(ctx, w, h, shape, theme, settledTime(item));
  } finally {
    cardPart = "all";
    onlyLine = null;
    natural = false;
  }
  const data = ctx.getImageData(0, 0, cw, ch).data;
  let x0 = cw;
  let y0 = ch;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      if (data[(y * cw + x) * 4 + 3]! > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const box = x1 < 0 ? null : { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k };
  if (boundsCache.size > 300) boundsCache.clear();
  boundsCache.set(key, box);
  return box;
}

/** The lines of an item that can be picked one by one (cards and keyword labels). */
export function lineKeys(item: TemplateItem, theme: TemplateTheme): LineKey[] {
  const multi =
    item.kind === "mix" ||
    (isFullCard(item, theme) &&
      (item.kind === "card" || item.kind === "end" || theme.variant === "editorial"));
  if (!multi) return [];
  return [
    ...(item.small?.trim() ? (["small"] as const) : []),
    "text",
    ...(item.foot?.trim() ? (["foot"] as const) : []),
  ];
}

/** One line's box on screen: its own move and size, then the item's move. */
export function placedLineBounds(
  item: TemplateItem,
  line: LineKey,
  w: number,
  h: number,
  theme: TemplateTheme,
): Box | null {
  const b = itemBounds(item, w, h, theme, line);
  if (!b) return null;
  const o = item.parts?.[line] ?? {};
  const s = o.scale ?? 1;
  const whole = itemOffset(item, w, h, theme);
  const cx = b.x + b.w / 2 + (o.dx ?? 0) * w + whole.dx * w;
  const cy = b.y + b.h / 2 + (o.dy ?? 0) * h + whole.dy * h;
  return { x: cx - (b.w * s) / 2, y: cy - (b.h * s) / 2, w: b.w * s, h: b.h * s };
}

/** The item's box on screen after it was moved and resized. */
export function placedBounds(
  item: TemplateItem,
  w: number,
  h: number,
  theme: TemplateTheme,
): Box | null {
  const b = itemBounds(item, w, h, theme);
  if (!b) return null;
  const off = itemOffset(item, w, h, theme);
  const s = off.scale;
  const cx = b.x + b.w / 2 + off.dx * w;
  const cy = b.y + b.h / 2 + off.dy * h;
  return { x: cx - (b.w * s) / 2, y: cy - (b.h * s) / 2, w: b.w * s, h: b.h * s };
}

/**
 * Where an item sits: where the person put it, or (never moved by hand) its
 * own place, shifted up or down off the face when it would cover it.
 */
export function itemOffset(
  item: TemplateItem,
  w: number,
  h: number,
  theme: TemplateTheme,
): { dx: number; dy: number; scale: number } {
  const scale = item.scale ?? 1;
  if (item.dx !== undefined || item.dy !== undefined)
    return { dx: item.dx ?? 0, dy: item.dy ?? 0, scale };
  const face = theme.face;
  if (!face || !isMovable(item, theme) || isFullCard(item, theme)) return { dx: 0, dy: 0, scale };
  const b = itemBounds(item, w, h, theme);
  if (!b) return { dx: 0, dy: 0, scale };
  const m = 0.02 * h;
  const fx0 = face.x0 * w - m;
  const fx1 = face.x1 * w + m;
  const fy0 = face.y0 * h - m;
  const fy1 = face.y1 * h + m;
  // try at its own size, then a little smaller: up, down, left or right of the face
  for (const s of [scale, scale * 0.8, scale * 0.65]) {
    const bw = b.w * s;
    const bh = b.h * s;
    const bx = b.x + b.w / 2 - bw / 2;
    const by = b.y + b.h / 2 - bh / 2;
    const ix = Math.max(0, Math.min(bx + bw, fx1) - Math.max(bx, fx0));
    const iy = Math.max(0, Math.min(by + bh, fy1) - Math.max(by, fy0));
    if (ix * iy < 0.1 * bw * bh) return { dx: 0, dy: 0, scale: s };
    const inY = (y: number) => {
      if (y < 0.03 * h || y + bh > 0.97 * h) return false;
      const cap = theme.avoid;
      return !cap || y + bh <= cap.y0 * h || y >= cap.y1 * h;
    };
    const inX = (x: number) => x >= 0.02 * w && x + bw <= 0.98 * w;
    const band = theme.avoid;
    // off the face vertically: above or below it, or just above / below the captions
    const offFace = (y: number) => y + bh <= fy0 || y >= fy1 || ix === 0;
    const ys = [fy0 - bh, fy1, ...(band ? [band.y0 * h - bh, band.y1 * h] : [])];
    const moves = [
      ...ys.filter((y) => inY(y) && offFace(y)).map((y) => ({ dx: 0, dy: y - by })),
      ...[fx0 - bw, fx1].filter(inX).map((x) => ({ dx: x - bx, dy: 0 })),
    ];
    if (moves.length) {
      const best = moves.sort((a, c) => Math.hypot(a.dx, a.dy) - Math.hypot(c.dx, c.dy))[0]!;
      return { dx: best.dx / w, dy: best.dy / h, scale: s };
    }
  }
  return { dx: 0, dy: 0, scale };
}

function drawItem(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  ctx.save();
  const off = itemOffset(item, w, h, theme);
  const moved = off.dx !== 0 || off.dy !== 0 || off.scale !== 1;
  const fullScreen = item.kind === "rank" && time < item.start + RANK_CARD;
  const card = moved && isFullCard(item, theme);
  if (card) {
    // the card itself, where it always is; then its words, moved
    paint = item.colors ?? {};
    cardPart = "bg";
    try {
      drawItemShape(
        ctx,
        w,
        h,
        item,
        item.colors?.accent ? { ...theme, accent: item.colors.accent } : theme,
        time,
      );
    } finally {
      paint = {};
      cardPart = "all";
    }
    cardPart = "text";
  }
  if (moved && !fullScreen && isMovable(item, theme)) {
    const b = itemBounds(item, w, h, theme);
    if (b) {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const s = off.scale;
      ctx.translate(cx + off.dx * w, cy + off.dy * h);
      ctx.scale(s, s);
      ctx.translate(-cx, -cy);
    }
  }
  paint = item.colors ?? {};
  const own = item.colors?.accent ? { ...theme, accent: item.colors.accent } : theme;
  lineTime = time;
  try {
    drawItemShape(ctx, w, h, item, own, time);
  } finally {
    paint = {};
    cardPart = "all";
    lineTime = null;
  }
  ctx.restore();
}

/* ------------------------ Video layout and chrome ------------------------- */

/** Where the video sits when a template does not show it full screen (fractions of the frame). */
export type VideoBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 = keep the top of the picture, 0.5 = the middle */
  focusY: number;
  /** corner radius, fraction of the frame height */
  radius: number;
  /** colour around the box */
  bg: string;
};

const TIER_TOP = 840 / 1920;
const EDITORIAL_FRAME = { x: 60 / 1080, y: 470 / 1920, w: 960 / 1080, h: 900 / 1920 };

/** The video's place at `time`, or null for full screen. */
export function videoBoxAt(
  theme: TemplateTheme,
  items: TemplateItem[],
  time: number,
): VideoBox | null {
  const box = layoutBox(theme, items, time);
  if (!box || !theme.face) return box;
  // keep the face in the middle of the box (as far as the picture allows)
  const dh = Math.max(box.w, box.h);
  if (dh - box.h < 0.001) return box;
  const faceCy = (theme.face.y0 + theme.face.y1) / 2;
  const focusY = (box.h / 2 - faceCy * dh) / (box.h - dh);
  return { ...box, focusY: Math.max(0, Math.min(1, focusY)) };
}

function layoutBox(theme: TemplateTheme, items: TemplateItem[], time: number): VideoBox | null {
  if (theme.variant === "tierlist")
    return { x: 0, y: 0, w: 1, h: TIER_TOP, focusY: 0.35, radius: 0, bg: "#0F0F10" };
  if (theme.variant === "editorial")
    return { ...EDITORIAL_FRAME, focusY: 0.4, radius: 34 / 1920, bg: "#0B0B0C" };
  if (
    theme.variant === "tutorial" &&
    items.some((i) => i.kind === "screen" && time >= i.start && time < i.end)
  )
    return { x: 0, y: 0.5, w: 1, h: 0.5, focusY: 0.35, radius: 0, bg: "#F1F0EC" };
  return null;
}

/** Draws `image` (sized like the frame) cover-cropped into the box, clipped to its corners. */
export function drawVideoInBox(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  w: number,
  h: number,
  box: VideoBox,
) {
  const bx = box.x * w;
  const by = box.y * h;
  const bw = box.w * w;
  const bh = box.h * h;
  const scale = Math.max(bw / w, bh / h);
  const dw = w * scale;
  const dh = h * scale;
  ctx.save();
  ctx.fillStyle = box.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, box.radius * h);
  ctx.clip();
  ctx.drawImage(image, bx + (bw - dw) / 2, by + (bh - dh) * box.focusY, dw, dh);
  ctx.restore();
}

/** Same placement for a video element on the preview: CSS transform + clip-path. */
export function videoBoxCss(box: VideoBox | null, w: number, h: number) {
  if (!box || !w || !h) return null;
  const bx = box.x * w;
  const by = box.y * h;
  const bw = box.w * w;
  const bh = box.h * h;
  const s = Math.max(bw / w, bh / h);
  const dx = bx + (bw - w * s) / 2;
  const dy = by + (bh - h * s) * box.focusY;
  const px = (v: number) => `${Math.round(v * 100) / 100}px`;
  return {
    transform: `translate(${px(dx)}, ${px(dy)}) scale(${s})`,
    transformOrigin: "0 0",
    clipPath: `inset(${px((by - dy) / s)} ${px(w - (bx + bw - dx) / s)} ${px(h - (by + bh - dy) / s)} ${px((bx - dx) / s)} round ${px((box.radius * h) / s)})`,
  };
}

/** Templates that draw around the video even with no cards yet. */
export function hasChrome(theme: TemplateTheme): boolean {
  return theme.variant === "tierlist" || theme.variant === "editorial";
}

/** What a template draws around the video: the tier board, the camera frame. */
function drawChrome(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  items: TemplateItem[],
  time: number,
  theme: TemplateTheme,
) {
  if (theme.variant === "tierlist") drawTierBoard(ctx, w, h, items, time, theme);
  else if (theme.variant === "editorial") drawViewfinder(ctx, w, h);
}

/** Editorial Blue: dark surround, rounded window, camera HUD in its corners. */
function drawViewfinder(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const u = h / 1920;
  const x = EDITORIAL_FRAME.x * w;
  const y = EDITORIAL_FRAME.y * h;
  const fw = EDITORIAL_FRAME.w * w;
  const fh = EDITORIAL_FRAME.h * h;
  ctx.save();
  ctx.fillStyle = "#0B0B0C";
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.roundRect(x, y, fw, fh, 34 * u);
  ctx.fill("evenodd");
  ctx.font = `500 ${26 * u}px 'Inter', system-ui, sans-serif`;
  ctx.fillStyle = "#FFFFFF";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 4 * u;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillText("24 FPS", x + 26 * u, y + 22 * u);
  ctx.fillText("F/2.8", x + 26 * u, y + fh - 48 * u);
  ctx.textAlign = "right";
  ctx.fillText("1/50", x + fw - 26 * u, y + 22 * u);
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.roundRect(
      x + fw - 26 * u - (5 - i) * 13 * u + 4 * u,
      y + fh - 50 * u,
      9 * u,
      22 * u,
      2 * u,
    );
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------- Tier List -------------------------------- */

export const TIERS = ["S", "A", "B", "C", "D"] as const;
const TIER_COLORS: Record<string, string> = {
  S: "#FF7F7F",
  A: "#FFBF7F",
  B: "#FFDF7F",
  C: "#FFFF7F",
  D: "#BFFF7F",
};
const TB = { top: 840, row: 216, x0: 254, sq: 168, gap: 16, big: 340 };
const FLY = 0.45;
const tierHold = (item: TemplateItem) =>
  Math.min(1.4, Math.max(0.45, (item.end - item.start) * 0.55));

/** Text inside a square, wrapped at spaces and shrunk to fit. */
function squareText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  side: number,
  size: number,
  font: string,
  color: string,
) {
  const plain = text.replace(/\*/g, "").trim() || "?";
  const emoji = /^\p{Extended_Pictographic}/u.test(plain) && [...plain].length <= 4;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (emoji) {
    ctx.font = `${side * 0.5}px system-ui, sans-serif`;
    ctx.fillText(plain, cx, cy);
    return;
  }
  const words = plain.split(/\s+/);
  let s = size;
  let lines: string[] = [plain];
  for (let k = 0; k < 14; k++) {
    ctx.font = `700 ${s}px ${font}`;
    lines = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > side * 0.86) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    const fits =
      lines.every((l) => ctx.measureText(l).width <= side * 0.86) &&
      lines.length * s * 1.15 <= side * 0.86;
    if (fits) break;
    s *= 0.9;
  }
  lines.forEach((l, i) => ctx.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * s * 1.15));
}

function drawTierBoard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  items: TemplateItem[],
  time: number,
  theme: TemplateTheme,
) {
  const u = h / 1920;
  const ox = w / 2 - 540 * u;
  const top = TB.top * u;
  ctx.save();
  ctx.fillStyle = paintBoard();
  ctx.fillRect(0, top, w, h - top);
  TIERS.forEach((k, i) => {
    const y = top + i * TB.row * u;
    ctx.fillStyle = TIER_COLORS[k]!;
    ctx.fillRect(0, y, ox + 230 * u, TB.row * u);
    ctx.fillStyle = "#1D1B18";
    ctx.font = `800 ${58 * u}px 'Inter', system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(k, (ox + 230 * u) / 2 + ox / 2, y + (TB.row * u) / 2);
    if (i) {
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.fillRect(ox + 230 * u, y, w, 1.5 * u);
    }
  });
  const placed = items
    .filter((i) => i.kind === "tier" && time >= i.start)
    .sort((a, b) => a.start - b.start);
  const slot = (item: TemplateItem) => {
    const k = item.tier ?? "S";
    const same = placed.filter((x) => (x.tier ?? "S") === k);
    const i = same.indexOf(item);
    const r = TIERS.indexOf(k);
    return {
      x: ox + (TB.x0 + i * (TB.sq + TB.gap)) * u,
      y: top + (r * TB.row + (TB.row - TB.sq) / 2) * u,
    };
  };
  const bigCx = ox + (540 + 110) * u;
  const bigCy = top + (30 + TB.big / 2) * u;
  const flying: TemplateItem[] = [];
  for (const item of placed) {
    const local = time - item.start;
    const hold = tierHold(item);
    if (local < hold + FLY) {
      flying.push(item);
      continue;
    }
    const p = slot(item);
    tierSquare(
      ctx,
      item,
      p.x + (TB.sq * u) / 2,
      p.y + (TB.sq * u) / 2,
      TB.sq * u,
      26 * u,
      28 * u,
      theme,
    );
  }
  // newest on top
  for (const fly of flying) {
    const local = time - fly.start;
    const hold = tierHold(fly);
    const p = slot(fly);
    const to = { x: p.x + (TB.sq * u) / 2, y: p.y + (TB.sq * u) / 2 };
    const f = easeOut((local - hold) / FLY);
    const pop = local < 0.3 ? 0.6 + 0.4 * easeOut(local / 0.3) : 1;
    const side = (TB.big + (TB.sq - TB.big) * f) * u * pop;
    tierSquare(
      ctx,
      fly,
      bigCx + (to.x - bigCx) * f,
      bigCy + (to.y - bigCy) * f,
      side,
      (52 + (26 - 52) * f) * u,
      (56 + (28 - 56) * f) * u,
      theme,
    );
  }
  ctx.restore();
}

const paintBoard = () => F("#0F0F10");

function tierSquare(
  ctx: CanvasRenderingContext2D,
  item: TemplateItem,
  cx: number,
  cy: number,
  side: number,
  radius: number,
  size: number,
  theme: TemplateTheme,
) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = side * 0.12;
  ctx.shadowOffsetY = side * 0.04;
  ctx.fillStyle = item.colors?.fill || "#FFFFFF";
  ctx.beginPath();
  ctx.roundRect(cx - side / 2, cy - side / 2, side, side, radius);
  ctx.fill();
  ctx.restore();
  const img = item.image ? templateImage(item.image) : null;
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - side / 2, cy - side / 2, side, side, radius);
    ctx.clip();
    const s = Math.max(side / img.naturalWidth, side / img.naturalHeight);
    ctx.drawImage(
      img,
      cx - (img.naturalWidth * s) / 2,
      cy - (img.naturalHeight * s) / 2,
      img.naturalWidth * s,
      img.naturalHeight * s,
    );
    ctx.restore();
    return;
  }
  squareText(ctx, item.text, cx, cy, side, size, theme.font, item.colors?.text || "#1D1B18");
}

/* ----------------------------- Split Tutorial ----------------------------- */

const images = new Map<string, HTMLImageElement>();

/** A decoded picture for a data URL, or null while it loads. */
function templateImage(src: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    images.set(src, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

/** Decodes every picture the items use, so the first frames have them. */
export async function loadTemplateImages(items: TemplateItem[]): Promise<void> {
  if (typeof Image === "undefined") return;
  await Promise.all(
    items
      .filter((i) => i.image)
      .map(async (i) => {
        templateImage(i.image!);
        await images
          .get(i.image!)
          ?.decode()
          .catch(() => undefined);
      }),
  );
}

/** The screenshot panel over the top half (the video moves to the bottom half). */
function drawScreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const local = time - item.start;
  const half = h / 2;
  ctx.save();
  ctx.fillStyle = F("#F1F0EC");
  ctx.fillRect(0, 0, w, half);
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, half - 3 * u, w, 6 * u);
  const t = easeOut(local / 0.32);
  ctx.globalAlpha = clamp01(local / 0.2);
  ctx.translate(w / 2, half / 2);
  ctx.scale(0.9 + 0.1 * t, 0.9 + 0.1 * t);
  ctx.translate(-w / 2, -half / 2);
  const img = item.image ? templateImage(item.image) : null;
  let box = { x: w / 2 - 430 * u, y: half / 2 - 320 * u, w: 860 * u, h: 640 * u };
  if (img) {
    const s = Math.min((900 * u) / img.naturalWidth, (760 * u) / img.naturalHeight);
    const iw = img.naturalWidth * s;
    const ih = img.naturalHeight * s;
    box = { x: w / 2 - iw / 2, y: half / 2 - ih / 2, w: iw, h: ih };
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.22)";
    ctx.shadowBlur = 50 * u;
    ctx.shadowOffsetY = 18 * u;
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 28 * u);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 28 * u);
    ctx.clip();
    ctx.drawImage(img, box.x, box.y, box.w, box.h);
    ctx.restore();
  } else if (item.small) {
    // no picture: the panel shows a big line instead
    drawLines(ctx, theme.font, item.small, w / 2, half / 2 - 60 * u, {
      size: 96 * u,
      weight: 700,
      color: T("#1D1B18"),
      accent: { box: theme.accent, text: theme.ink },
      maxWidth: 900 * u,
    });
  } else {
    ctx.fillStyle = "#DCDAD4";
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 28 * u);
    ctx.fill();
    ctx.fillStyle = "#8A877F";
    ctx.font = `400 ${46 * u}px ${theme.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ภาพหน้าจอ", w / 2, half / 2);
  }
  // badge: green ✓ / red ✕ with the note, over the bottom edge of the picture
  const note = item.text.replace(/\*/g, "").trim();
  if (note) {
    const mark = item.mark === "check" ? "✓ " : item.mark === "x" ? "✕ " : "";
    const label = `${mark}${note}`;
    const fs = 40 * u;
    ctx.font = `800 ${fs}px 'Inter', ${theme.font}`;
    const tw = Math.min(ctx.measureText(label).width, 860 * u);
    const pw = tw + 48 * u;
    const ph = fs + 30 * u;
    const bx = w / 2 - pw / 2;
    const by = Math.min(half - ph - 24 * u, box.y + box.h - ph / 2);
    const pop = easeOut((local - 0.18) / 0.28);
    ctx.save();
    ctx.globalAlpha *= clamp01((local - 0.18) / 0.15);
    ctx.translate(w / 2, by + ph / 2);
    ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
    ctx.translate(-w / 2, -(by + ph / 2));
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 16 * u;
    ctx.fillStyle =
      item.mark === "check" ? "#16A34A" : item.mark === "x" ? "#E5322D" : theme.accent;
    ctx.beginPath();
    ctx.roundRect(bx, by, pw, ph, ph / 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = item.mark ? "#FFFFFF" : theme.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, by + ph / 2 + 2 * u, 860 * u);
    ctx.restore();
  }
  // red hand-written note, tilted at the top right of the picture
  if (item.foot) {
    ctx.save();
    ctx.globalAlpha *= clamp01((local - 0.35) / 0.25);
    ctx.translate(Math.min(w - 60 * u, box.x + box.w - 40 * u), Math.max(70 * u, box.y - 10 * u));
    ctx.rotate(-0.08);
    ctx.font = `700 ${64 * u}px 'Caveat', ${theme.font}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 10 * u;
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineJoin = "round";
    ctx.strokeText(item.foot, 0, 0, 700 * u);
    ctx.fillStyle = "#E5322D";
    ctx.fillText(item.foot, 0, 0, 700 * u);
    ctx.restore();
  }
  ctx.restore();
}

/* ----------------------------- Editorial Blue ----------------------------- */

const SERIF = "'Instrument Serif'";

/**
 * Full-screen editorial card: a contrast panel wipes across, the card follows;
 * a small bold caps line, then big serif words that blur in one by one.
 */
function drawEditorialCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const local = time - item.start;
  const tone: CardTone =
    item.tone ?? (item.kind === "end" ? "accent" : item.kind === "title" ? "light" : "accent");
  const bg = F(tone === "light" ? theme.light : tone === "dark" ? theme.dark : theme.accent);
  const fg = T(tone === "light" ? theme.accent : "#FFFFFF");
  const lead = tone === "light" ? theme.accent : theme.light;
  // wipe: lead panel, then the card, both from the left
  const wipe = (t: number) => easeOut(t) * w;
  ctx.save();
  if (cardPart !== "text") {
    ctx.fillStyle = lead;
    ctx.fillRect(0, 0, wipe(local / 0.32), h);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, wipe((local - 0.11) / 0.32), h);
  }
  if (cardPart === "bg") {
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.rect(0, 0, wipe((local - 0.11) / 0.32), h);
  // the words show once the card has wiped in (a moved text is revealed with it)
  if (cardPart === "all") ctx.clip();
  else if (local < 0.43) ctx.globalAlpha *= clamp01((local - 0.11) / 0.32);
  const maxW = 920 * u;
  const words = parseAccent(item.text).flatMap((run) =>
    run.text
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => ({ text: t, accent: run.accent })),
  );
  // the big line: words on lines that fit
  let size = 230 * u;
  let lines: { text: string; accent: boolean }[][] = [];
  for (let k = 0; k < 16; k++) {
    lines = [];
    let line: { text: string; accent: boolean }[] = [];
    let lw = 0;
    for (const word of words) {
      ctx.font = `${word.accent ? "italic " : ""}400 ${size}px ${SERIF}, ${theme.font}`;
      const ww = ctx.measureText(word.text).width;
      const space = line.length ? size * 0.25 : 0;
      if (line.length && lw + space + ww > maxW) {
        lines.push(line);
        line = [word];
        lw = ww;
      } else {
        line.push(word);
        lw += space + ww;
      }
    }
    if (line.length) lines.push(line);
    const widest = Math.max(
      ...lines.map((l) =>
        l.reduce((sum, wd, i) => {
          ctx.font = `${wd.accent ? "italic " : ""}400 ${size}px ${SERIF}, ${theme.font}`;
          return sum + ctx.measureText(wd.text).width + (i ? size * 0.25 : 0);
        }, 0),
      ),
      0,
    );
    if (widest <= maxW && lines.length <= 3) break;
    size *= 0.9;
  }
  const lineH = size * 0.98;
  const smallH = item.small ? 46 * u * 1.15 + 14 * u : 0;
  const footH = item.foot ? 40 * u + 64 * u * 1.1 : 0;
  let y = h / 2 - (smallH + lines.length * lineH + footH) / 2;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const start = 0.3;
  if (item.small) {
    const sy = y;
    partLine(ctx, item, "small", w / 2, sy + 23 * u, w, h, () => {
      ctx.save();
      ctx.globalAlpha *= clamp01((local - start) / 0.3);
      ctx.font = `800 ${46 * u}px 'Inter', ${theme.font}`;
      ctx.fillStyle = fg;
      ctx.fillText(item.small!.replace(/\*/g, "").toUpperCase(), w / 2, sy + 23 * u, maxW);
      ctx.restore();
    });
    y += smallH;
  }
  let n = 0;
  const bigTop = y;
  const drawBig = () => {
    let y = bigTop;
    for (const line of lines) {
      const widths = line.map((wd) => {
        ctx.font = `${wd.accent ? "italic " : ""}400 ${size}px ${SERIF}, ${theme.font}`;
        return ctx.measureText(wd.text).width;
      });
      const total = widths.reduce((a, b) => a + b, 0) + (line.length - 1) * size * 0.25;
      let x = w / 2 - total / 2;
      line.forEach((wd, i) => {
        const t = clamp01((local - start - 0.08 - n * 0.12) / 0.38);
        n++;
        ctx.font = `${wd.accent ? "italic " : ""}400 ${size}px ${SERIF}, ${theme.font}`;
        ctx.textAlign = "left";
        ctx.globalAlpha = 0.12 + 0.88 * t;
        if (t < 1) {
          // soft blur: a few offset copies while it comes in
          ctx.globalAlpha = 0.12 + 0.5 * t;
          for (const off of [-1, 1]) {
            ctx.fillStyle = fg;
            ctx.fillText(wd.text, x + off * (1 - t) * 10 * u, y + lineH / 2 + (1 - t) * size * 0.3);
          }
          ctx.globalAlpha = t;
        }
        ctx.fillStyle = fg;
        ctx.fillText(wd.text, x, y + lineH / 2 + (1 - easeOut(t)) * size * 0.3);
        // a hairline stroke thickens the thin serif, as in Edit Center
        ctx.lineWidth = size * 0.018;
        ctx.strokeStyle = fg;
        ctx.strokeText(wd.text, x, y + lineH / 2 + (1 - easeOut(t)) * size * 0.3);
        x += widths[i]! + size * 0.25;
      });
      y += lineH;
    }
  };
  ctx.save();
  partLine(ctx, item, "text", w / 2, bigTop + (lines.length * lineH) / 2, w, h, drawBig);
  ctx.restore();
  n = words.length;
  y = bigTop + lines.length * lineH;
  if (item.foot) {
    const fy = y + 40 * u + 32 * u;
    partLine(ctx, item, "foot", w / 2, fy, w, h, () => {
      ctx.globalAlpha = clamp01((local - start - 0.1 - n * 0.12) / 0.3);
      ctx.textAlign = "center";
      ctx.font = `800 ${64 * u}px 'Inter', ${theme.font}`;
      ctx.fillStyle = fg;
      ctx.fillText(item.foot!.replace(/\*/g, "").toUpperCase(), w / 2, fy, maxW);
    });
  }
  ctx.restore();
}

/* ------------------- Vlog, Travel, Kinetic, Story, Steps, Review ------------------- */

/** Templates whose title and end are text on the video, not a card. */
const TEXT_LOOKS = new Set(["vlog", "travel", "kinetic", "story", "steps", "review"]);
const BOXED = (theme: TemplateTheme) => theme.variant === "kinetic" || theme.variant === "story";

/** Text with Edit Center's soft three-step shadow (.sh). */
function shadowText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  u: number,
  maxWidth?: number,
) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 18 * u;
  ctx.shadowOffsetY = 4 * u;
  ctx.fillText(text, x, y, maxWidth);
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 4 * u;
  ctx.shadowOffsetY = 2 * u;
  ctx.fillText(text, x, y, maxWidth);
  ctx.restore();
}

/** A line with *accent* words, centred (or from x when left), with the soft shadow. */
function accentLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  weight: number,
  color: string,
  accent: string,
  font: string,
  u: number,
  maxWidth: number,
  align: "center" | "left" = "center",
) {
  let s = size;
  const plain = text.replace(/\*/g, "");
  for (let i = 0; i < 16; i++) {
    ctx.font = `${weight} ${s}px ${font}`;
    if (ctx.measureText(plain).width <= maxWidth) break;
    s *= 0.92;
  }
  const runs = parseAccent(text);
  const widths = runs.map((r) => ctx.measureText(r.text).width);
  let cx = align === "center" ? x - widths.reduce((a, b) => a + b, 0) / 2 : x;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  runs.forEach((run, i) => {
    ctx.fillStyle = run.accent ? accent : color;
    shadowText(ctx, run.text, cx, y, u);
    cx += widths[i]!;
  });
  return s;
}

/** Fade-in, slide-in and pop helpers for the text templates. */
function enter(
  ctx: CanvasRenderingContext2D,
  item: TemplateItem,
  time: number,
  kind: "fade" | "slide" | "pop",
  cx: number,
  cy: number,
  w: number,
) {
  const local = time - item.start;
  const t = easeOut(local / 0.4);
  ctx.globalAlpha *= Math.min(clamp01(local / 0.25), clamp01((item.end - time) / 0.25));
  if (kind === "slide") ctx.translate(-(1 - t) * w * 0.08, 0);
  if (kind === "pop" || kind === "fade") {
    const s = kind === "pop" ? 0.85 + 0.15 * t : 0.97 + 0.03 * t;
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
  }
}

/**
 * Title and end of the text templates: Travel = a pill + big white line;
 * Kinetic / Story = a white hook box; Vlog / Steps / Review = small white
 * lines around a big accent line.
 */
function drawTextTitle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const cx = w / 2;
  const end = item.kind === "end";
  const maxW = 940 * u;
  ctx.save();
  if (BOXED(theme)) {
    const top = (end ? 330 : 240) * u;
    const size = (end ? 72 : theme.variant === "story" ? 70 : 84) * u;
    enter(ctx, item, time, "pop", cx, top + size, w);
    let y = top;
    if (item.small) {
      ctx.fillStyle = T("#FFFFFF");
      accentLine(
        ctx,
        item.small,
        cx,
        y + 26 * u,
        44 * u,
        700,
        T("#FFFFFF"),
        theme.accent,
        theme.font,
        u,
        maxW,
      );
      y += 68 * u;
    }
    // the white hook box with a highlighted word
    ctx.font = `700 ${size}px ${theme.font}`;
    const plain = item.text.replace(/\*/g, "");
    let s = size;
    while (ctx.measureText(plain).width > 900 * u - 68 * u && s > size * 0.5) {
      s *= 0.92;
      ctx.font = `700 ${s}px ${theme.font}`;
    }
    const tw = ctx.measureText(plain).width;
    const bw = tw + 68 * u;
    const bh = s * 1.2 + 36 * u;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 30 * u;
    ctx.shadowOffsetY = 10 * u;
    ctx.fillStyle = F("#FFFFFF");
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, y, bw, bh, 22 * u);
    ctx.fill();
    ctx.restore();
    drawLines(ctx, theme.font, item.text, cx, y + 18 * u, {
      size: s,
      weight: 700,
      color: T(theme.ink),
      accent: { box: theme.accent, text: theme.ink },
      maxWidth: 900 * u,
    });
    y += bh + 16 * u;
    if (item.foot)
      accentLine(
        ctx,
        item.foot,
        cx,
        y + 26 * u,
        44 * u,
        700,
        T("#FFFFFF"),
        theme.accent,
        theme.font,
        u,
        maxW,
      );
  } else if (theme.variant === "travel") {
    const top = (end ? 320 : 250) * u;
    enter(ctx, item, time, "fade", cx, top + 100 * u, w);
    let y = top;
    const pill = end ? item.foot || "Next stop" : item.small;
    if (pill) {
      ctx.font = `700 ${40 * u}px ${theme.font}`;
      const pw = ctx.measureText(pill.replace(/\*/g, "")).width + 52 * u;
      ctx.fillStyle = theme.accent;
      ctx.beginPath();
      ctx.roundRect(cx - pw / 2, y, pw, 58 * u, 29 * u);
      ctx.fill();
      ctx.fillStyle = "#2A2418";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pill.replace(/\*/g, ""), cx, y + 30 * u);
      y += 80 * u;
    }
    accentLine(
      ctx,
      item.text,
      cx,
      y + 60 * u,
      120 * u,
      700,
      T("#FFFFFF"),
      theme.accent,
      theme.font,
      u,
      maxW,
    );
    y += 130 * u;
    if (item.foot && !end)
      accentLine(
        ctx,
        item.foot,
        cx,
        y + 28 * u,
        48 * u,
        400,
        T("#FFFFFF"),
        theme.accent,
        theme.font,
        u,
        maxW,
      );
  } else {
    const top = (end ? 330 : 300) * u;
    enter(ctx, item, time, "fade", cx, top + 100 * u, w);
    let y = top;
    if (item.small && !end) {
      accentLine(
        ctx,
        item.small,
        cx,
        y + 32 * u,
        54 * u,
        400,
        T("#FFFFFF"),
        theme.accent,
        theme.font,
        u,
        maxW,
      );
      y += 68 * u;
    }
    const big = (end ? 104 : 120) * u;
    accentLine(
      ctx,
      item.text.replace(/\*/g, ""),
      cx,
      y + big * 0.55,
      big,
      700,
      item.colors?.accent || theme.accent,
      theme.accent,
      theme.font,
      u,
      maxW,
    );
    y += big * 1.1;
    if (item.foot)
      accentLine(
        ctx,
        item.foot,
        cx,
        y + 30 * u,
        50 * u,
        400,
        T("#FFFFFF"),
        theme.accent,
        theme.font,
        u,
        maxW,
      );
  }
  ctx.restore();
}

/** Place label: Travel = accent line + name on the left; Kinetic / Story = "📍 name" box; others = centred accent name. */
function drawPlace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const cx = w / 2;
  const name = item.text.replace(/\*/g, "");
  ctx.save();
  if (theme.variant === "travel") {
    const x = w / 2 - 470 * u;
    const top = 300 * u;
    enter(ctx, item, time, "slide", cx, top, w);
    ctx.fillStyle = theme.accent;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 8 * u;
    ctx.beginPath();
    ctx.roundRect(x, top, 90 * u, 7 * u, 4 * u);
    ctx.fill();
    ctx.restore();
    accentLine(
      ctx,
      item.text,
      x,
      top + 23 * u + 36 * u,
      66 * u,
      700,
      T("#FFFFFF"),
      theme.accent,
      theme.font,
      u,
      940 * u,
      "left",
    );
    if (item.small)
      accentLine(
        ctx,
        item.small,
        x,
        top + 23 * u + 72 * u + 30 * u,
        44 * u,
        400,
        T("#FFFFFF"),
        theme.accent,
        theme.font,
        u,
        940 * u,
        "left",
      );
  } else if (BOXED(theme)) {
    const top = 330 * u;
    enter(ctx, item, time, "pop", cx, top + 40 * u, w);
    const label = `📍 ${name}`;
    ctx.font = `700 ${52 * u}px ${theme.font}`;
    const bw = Math.min(ctx.measureText(label).width, 900 * u) + 68 * u;
    const bh = 52 * u * 1.2 + 36 * u;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 30 * u;
    ctx.shadowOffsetY = 10 * u;
    ctx.fillStyle = F("#FFFFFF");
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, top, bw, bh, 22 * u);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = T(theme.ink);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, cx, top + bh / 2, 900 * u);
    if (item.small)
      accentLine(
        ctx,
        item.small,
        cx,
        top + bh + 36 * u,
        42 * u,
        700,
        T("#FFFFFF"),
        theme.accent,
        theme.font,
        u,
        940 * u,
      );
  } else {
    const top = 470 * u;
    enter(ctx, item, time, "fade", cx, top + 30 * u, w);
    ctx.fillStyle = theme.accent;
    accentLine(
      ctx,
      `📍 ${name}`,
      cx,
      top + 36 * u,
      (item.small ? 60 : 52) * u,
      700,
      item.colors?.accent || theme.accent,
      theme.accent,
      theme.font,
      u,
      940 * u,
    );
    if (item.small)
      accentLine(
        ctx,
        item.small,
        cx,
        top + 36 * u + 66 * u,
        42 * u,
        400,
        T("#FFFFFF"),
        theme.accent,
        theme.font,
        u,
        940 * u,
      );
  }
  ctx.restore();
}

/** Steps: a big accent number with the step under it, sliding in on the left. */
function drawStep(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const x = w / 2 - 470 * u;
  const top = 230 * u;
  ctx.save();
  enter(ctx, item, time, "slide", w / 2, top, w);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `800 ${150 * u}px 'Inter', ${theme.font}`;
  ctx.fillStyle = item.colors?.accent || theme.accent;
  shadowText(ctx, (item.num || "01").padStart(2, "0"), x, top, u);
  accentLine(
    ctx,
    item.text,
    x,
    top + 150 * u * 0.95 + 46 * u,
    62 * u,
    700,
    T("#FFFFFF"),
    theme.accent,
    theme.font,
    u,
    940 * u,
    "left",
  );
  if (item.small)
    accentLine(
      ctx,
      item.small,
      x,
      top + 150 * u * 0.95 + 46 * u + 74 * u,
      44 * u,
      400,
      T("#FFFFFF"),
      theme.accent,
      theme.font,
      u,
      940 * u,
      "left",
    );
  ctx.restore();
}

/** Review: the place or dish name, stars, a white price pill and a short line. */
function drawReview(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const u = h / 1920;
  const cx = w / 2;
  const top = 230 * u;
  const accent = item.colors?.accent || theme.accent;
  ctx.save();
  enter(ctx, item, time, "pop", cx, top + 120 * u, w);
  let y = top;
  accentLine(
    ctx,
    item.text.replace(/\*/g, ""),
    cx,
    y + 40 * u,
    72 * u,
    700,
    accent,
    accent,
    theme.font,
    u,
    940 * u,
  );
  y += 86 * u;
  // stars: filled in the accent, the rest faint white; they light up one by one
  const stars = Math.max(0, Math.min(5, Number(item.num) || 5));
  const local = time - item.start;
  ctx.font = `700 ${54 * u}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const gap = 62 * u;
  for (let i = 0; i < 5; i++) {
    const on = i < stars && local > 0.25 + i * 0.12;
    ctx.fillStyle = on ? accent : "rgba(255,255,255,0.35)";
    shadowText(ctx, "★", cx + (i - 2) * gap, y + 34 * u, u);
  }
  y += 80 * u;
  if (item.small) {
    ctx.font = `700 ${44 * u}px ${theme.font}`;
    const label = item.small.replace(/\*/g, "");
    const pw = ctx.measureText(label).width + 48 * u;
    ctx.fillStyle = F("#FFFFFF");
    ctx.beginPath();
    ctx.roundRect(cx - pw / 2, y + 14 * u, pw, 62 * u, 31 * u);
    ctx.fill();
    ctx.fillStyle = T(theme.ink);
    ctx.fillText(label, cx, y + 14 * u + 33 * u);
    y += 90 * u;
  }
  if (item.foot)
    accentLine(
      ctx,
      item.foot,
      cx,
      y + 30 * u,
      44 * u,
      400,
      "#FFFFFF",
      accent,
      theme.font,
      u,
      940 * u,
    );
  ctx.restore();
}

/** Draws every item on screen at `time` onto a w×h canvas. */
export function drawTemplateItems(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  items: TemplateItem[],
  time: number,
  theme: TemplateTheme,
) {
  drawChrome(ctx, w, h, items, time, theme);
  for (const item of itemsAt(items, time)) {
    // tier items live on the board (drawChrome)
    if (item.kind !== "tier") drawItem(ctx, w, h, item, theme, time);
  }
}

function drawItemShape(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  item: TemplateItem,
  theme: TemplateTheme,
  time: number,
) {
  const diary = theme.variant === "diary";
  if (item.kind === "screen") drawScreen(ctx, w, h, item, theme, time);
  else if (
    theme.variant === "editorial" &&
    (item.kind === "card" || item.kind === "title" || item.kind === "end")
  )
    drawEditorialCard(ctx, w, h, item, theme, time);
  else if (diary && (item.kind === "end" || item.kind === "chapter"))
    drawChapter(ctx, w, h, item, theme, time);
  else if (diary && item.kind === "title") {
    if (item.deco === "bow") drawDiaryTitle(ctx, w, h, item, theme, time);
    else drawDiarySun(ctx, w, h, item, theme, time);
  } else if (TEXT_LOOKS.has(theme.variant ?? "") && (item.kind === "title" || item.kind === "end"))
    drawTextTitle(ctx, w, h, item, theme, time);
  else if (item.kind === "card" || item.kind === "end") drawCard(ctx, w, h, item, theme, time);
  else if (item.kind === "title") drawTitle(ctx, w, h, item, theme, time);
  else if (item.kind === "place") drawPlace(ctx, w, h, item, theme, time);
  else if (item.kind === "step") drawStep(ctx, w, h, item, theme, time);
  else if (item.kind === "review") drawReview(ctx, w, h, item, theme, time);
  else if (item.kind === "chapter") drawChapter(ctx, w, h, item, theme, time);
  else if (item.kind === "head") drawHead(ctx, w, h, item, theme, time);
  else if (item.kind === "bubble") drawBubble(ctx, w, h, item, theme, time);
  else if (item.kind === "tag") drawTag(ctx, w, h, item, theme, time);
  else if (item.kind === "bullets") drawBullets(ctx, w, h, item, theme, time);
  else if (item.kind === "bar") drawBar(ctx, w, h, item, theme, time);
  else if (item.kind === "comment") drawComment(ctx, w, h, item, theme, time);
  else if (item.kind === "rank") drawRank(ctx, w, h, item, theme, time);
  else if (item.kind === "price") drawPrice(ctx, w, h, item, theme, time);
  else if (item.kind === "feature") drawFeatures(ctx, w, h, item, theme, time);
  else if (item.kind === "cta") drawCta(ctx, w, h, item, theme, time);
  else if (item.kind === "mix") drawMix(ctx, w, h, item, theme, time);
  else drawName(ctx, w, h, item, theme, time);
}

/** Loads the theme font so the first frames are not drawn in a fallback font. */
export async function loadTemplateFont(theme: TemplateTheme): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all([
    document.fonts.load(`700 40px ${theme.font}`, "ກຂ abc"),
    document.fonts.load(`400 40px ${theme.font}`, "ກຂ abc"),
    document.fonts.load(`italic 700 40px ${theme.font}`, "ກຂ abc"),
    document.fonts.load(`800 40px ${NUMBER_FONT}`, "0123456789"),
    document.fonts.load(`500 40px ${NUMBER_FONT}`, "abc"),
    document.fonts.load(`italic 700 40px 'Playfair Display'`, "abc"),
    ...(theme.variant === "diary"
      ? [
          document.fonts.load(`400 40px ${SCRIPT_FONT}`, "abc"),
          document.fonts.load(`700 40px ${HAND_FONT}`, "abc"),
          document.fonts.load(`400 40px ${SERIF_FONT}`, "[1]"),
          document.fonts.load(`600 40px 'Inter'`, "abc"),
        ]
      : []),
  ]).catch(() => undefined);
  // measured before the font arrived
  boundsCache.clear();
}

/* ------------------------------ Podcast Stack ------------------------------ */

export type StackWord = { text: string; start: number; end: number; color?: string | undefined };
export type StackLine = { start: number; end: number; words: StackWord[] };
export type StackOptions = {
  /** vertical centre of the block, % of the height */
  posY: number;
  /** small-word size, % of the height (big words are 2.27×) */
  size: number;
  color: string;
};

/** Edit Center caps a Podcast Stack caption at five words. */
const STACK_MAX = 5;
const letters = (word: string) => [...word].filter((c) => /\p{L}|\p{N}/u.test(c)).length;

/**
 * Which words are big: short words on every other beat, and coloured
 * (keyword) words; never two plain big words side by side; at least one.
 */
export function stackBig(words: StackWord[]): boolean[] {
  const big = words.map((w, i) => !!w.color || (i % 2 === 0 && letters(w.text) <= 4));
  for (let i = 1; i < big.length; i++) {
    if (big[i] && big[i - 1] && !words[i]!.color) big[i] = false;
  }
  if (words.length && !big.some(Boolean)) {
    let k = 0;
    words.forEach((w, i) => {
      if (letters(w.text) < letters(words[k]!.text)) k = i;
    });
    big[k] = true;
  }
  return big;
}

/** The five-word piece of a caption line being said at `time`. */
export function stackPiece(line: StackLine, time: number): StackWord[] {
  const words = line.words.filter((w) => w.text.trim() && w.text !== " ");
  if (words.length <= STACK_MAX) return words;
  let said = 0;
  words.forEach((w, i) => {
    if (time >= w.start) said = i;
  });
  const from = Math.floor(said / STACK_MAX) * STACK_MAX;
  return words.slice(from, from + STACK_MAX);
}

/**
 * Podcast Stack captions: words come in one by one with the voice, short
 * ones big and longer ones small, in a loose left-aligned block. Words not
 * said yet keep their place, so nothing jumps as the line fills in.
 */
export function drawStackCaption(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  line: StackLine,
  time: number,
  font: string,
  opts: StackOptions,
) {
  const words = stackPiece(line, time);
  if (!words.length) return;
  const big = stackBig(words);
  const small = (h * opts.size) / 100;
  const maxWidth = w * 0.61;
  const sizes = big.map((b) => (b ? small * 2.27 : small));
  const widths = words.map((word, i) => {
    setFont(ctx, font, sizes[i]!, 700);
    return ctx.measureText(word.text).width;
  });
  const gap = small * 0.18;
  // wrap into rows
  const rows: number[][] = [[]];
  let rowW = 0;
  words.forEach((_, i) => {
    const add = widths[i]! + (rows[rows.length - 1]!.length ? gap : 0);
    if (rowW + add > maxWidth && rows[rows.length - 1]!.length) {
      rows.push([i]);
      rowW = widths[i]!;
    } else {
      rows[rows.length - 1]!.push(i);
      rowW += add;
    }
  });
  const rowHeights = rows.map((row) => Math.max(...row.map((i) => sizes[i]!)) * 0.98);
  const rowWidths = rows.map((row) =>
    row.reduce((sum, i, k) => sum + widths[i]! + (k ? gap : 0), 0),
  );
  const blockW = Math.max(...rowWidths);
  const blockH = rowHeights.reduce((a, b) => a + b, 0);
  const left = w / 2 - blockW / 2;
  let top = (h * opts.posY) / 100 - blockH / 2;
  let last = -1;
  words.forEach((word, i) => {
    if (time >= word.start) last = i;
  });
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  rows.forEach((row, r) => {
    let x = left;
    const baseline = top + rowHeights[r]! * 0.8;
    row.forEach((i) => {
      const word = words[i]!;
      if (i > last) {
        x += widths[i]! + gap;
        return;
      }
      // the newest word rises in, as Edit Center's aSin
      const t = i === last ? easeOut((time - word.start) / 0.26) : 1;
      const size = sizes[i]!;
      ctx.save();
      ctx.globalAlpha = t;
      ctx.translate(x, baseline + (1 - t) * size * 0.12);
      const scale = 1 + (1 - t) * 0.04;
      ctx.scale(scale, scale);
      setFont(ctx, font, size, 700);
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = h * 0.009;
      ctx.shadowOffsetY = h * 0.0016;
      ctx.fillStyle = word.color ?? opts.color;
      ctx.fillText(word.text, 0, 0);
      if (big[i]) {
        // a hairline outline in the fill colour makes the big words heavier
        ctx.shadowColor = "transparent";
        ctx.lineWidth = size * 0.018 * 2;
        ctx.lineJoin = "round";
        ctx.strokeStyle = word.color ?? opts.color;
        ctx.strokeText(word.text, 0, 0);
      }
      ctx.restore();
      x += widths[i]! + gap;
    });
    top += rowHeights[r]!;
  });
  ctx.restore();
}
