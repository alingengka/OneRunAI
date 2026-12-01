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
  | "tag";
export type ItemColors = {
  /** main text */
  text?: string | undefined;
  /** highlighted words, price tag, button… */
  accent?: string | undefined;
  /** card, box or bubble behind the text */
  fill?: string | undefined;
};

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
  /** colours picked by hand; unset = the template's own */
  colors?: ItemColors | undefined;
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
  /**
   * explain: cards build word by word with a highlighter bar under accent
   * words (Explainer); podcast (default): the big words pop in boxed.
   */
  variant?: "podcast" | "explain" | "diary" | undefined;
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
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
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
  ctx.save();
  ctx.globalAlpha = 0.35 + 0.65 * t;
  y += drawLines(ctx, theme.font, item.small ?? "", w / 2, y, small) + gapTop;
  const bigH = blockHeight(ctx, theme.font, item.text, big);
  const scale = 0.86 + 0.14 * t;
  ctx.save();
  ctx.translate(w / 2, y + bigH / 2);
  ctx.scale(scale, scale);
  drawLines(ctx, theme.font, item.text, 0, -bigH / 2, big);
  ctx.restore();
  y += bigH + gapFoot;
  drawLines(ctx, theme.font, item.foot ?? "", w / 2, y, foot);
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
  lines.forEach((line, i) => {
    const t = easeOut((time - item.start - line.delay) / 0.24);
    const lineH = heights[i]!;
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

/** Daily Diary opening title: "my day" pill, a bold line between bows, a handwriting line. */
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
  if (item.kind === "card") return false;
  if (item.kind === "end") return theme.variant === "diary";
  return true;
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
): Box | null {
  const { dx: _dx, dy: _dy, scale: _scale, ...shape } = item;
  const key = JSON.stringify([shape, w, h, theme]);
  if (boundsCache.has(key)) return boundsCache.get(key)!;
  const k = Math.min(1, 320 / h);
  const cw = Math.max(1, Math.round(w * k));
  const ch = Math.max(1, Math.round(h * k));
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas?.getContext("2d") as CanvasRenderingContext2D | null | undefined;
  if (!ctx) return null;
  ctx.scale(k, k);
  drawItemShape(ctx, w, h, shape, theme, settledTime(item));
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

/** The item's box on screen after it was moved and resized. */
export function placedBounds(
  item: TemplateItem,
  w: number,
  h: number,
  theme: TemplateTheme,
): Box | null {
  const b = itemBounds(item, w, h, theme);
  if (!b) return null;
  const s = item.scale ?? 1;
  const cx = b.x + b.w / 2 + (item.dx ?? 0) * w;
  const cy = b.y + b.h / 2 + (item.dy ?? 0) * h;
  return { x: cx - (b.w * s) / 2, y: cy - (b.h * s) / 2, w: b.w * s, h: b.h * s };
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
  const moved = (item.dx ?? 0) !== 0 || (item.dy ?? 0) !== 0 || (item.scale ?? 1) !== 1;
  const fullScreen = item.kind === "rank" && time < item.start + RANK_CARD;
  if (moved && !fullScreen && isMovable(item, theme)) {
    const b = itemBounds(item, w, h, theme);
    if (b) {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const s = item.scale ?? 1;
      ctx.translate(cx + (item.dx ?? 0) * w, cy + (item.dy ?? 0) * h);
      ctx.scale(s, s);
      ctx.translate(-cx, -cy);
    }
  }
  paint = item.colors ?? {};
  const own = item.colors?.accent ? { ...theme, accent: item.colors.accent } : theme;
  try {
    drawItemShape(ctx, w, h, item, own, time);
  } finally {
    paint = {};
  }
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
  for (const item of itemsAt(items, time)) drawItem(ctx, w, h, item, theme, time);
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
  if (diary && (item.kind === "end" || item.kind === "chapter"))
    drawChapter(ctx, w, h, item, theme, time);
  else if (diary && item.kind === "title") drawDiaryTitle(ctx, w, h, item, theme, time);
  else if (item.kind === "card" || item.kind === "end") drawCard(ctx, w, h, item, theme, time);
  else if (item.kind === "title") drawTitle(ctx, w, h, item, theme, time);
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
