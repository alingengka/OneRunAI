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
  | "mix";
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
  variant?: "podcast" | "explain" | undefined;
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
  const bg = tone === "light" ? theme.light : tone === "dark" ? theme.dark : theme.accent;
  const fg = tone === "dark" ? "#FFFFFF" : theme.ink;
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
    ctx.fillStyle = "#14285A";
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
        color: "#FFFFFF",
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
  ctx.fillStyle = "#111111";
  ctx.beginPath();
  ctx.roundRect(x, y, textW + padX * 2, boxH, s * 0.3);
  ctx.fill();
  drawLines(
    ctx,
    theme.font,
    item.text,
    x + padX,
    y + boxH / 2 - s * 0.625,
    { size: s, weight: 700, color: "#FFFFFF", accent: { color: theme.accent }, maxWidth },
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
    color: theme.ink,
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
  ctx.fillStyle = "#FFFFFF";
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
    { size: h * 0.032, weight: 700, color: "#FFFFFF", accent: { color: theme.accent }, maxWidth },
    "left",
  );
  if (item.small) {
    drawLines(
      ctx,
      theme.font,
      item.small,
      x,
      top + h * 0.012 + nameH,
      { size: h * 0.022, weight: 400, color: "#FFFFFF", accent: { color: theme.accent }, maxWidth },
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
      color: "#FFFFFF",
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
      color: "#FFFFFF",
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
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, h * 0.0156);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = theme.ink;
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
      color: theme.ink,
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
    ctx.fillStyle = "#FFFFFF";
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
        color: theme.ink,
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
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(cx - boxW / 2, top, boxW, boxH, boxH / 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  drawLines(ctx, theme.font, text, cx, top + boxH / 2 - s * 0.625, {
    size: s,
    weight: 700,
    color: theme.ink,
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
    const bg = tone === "light" ? theme.light : tone === "dark" ? theme.dark : theme.accent;
    const fg = tone === "dark" ? "#FFFFFF" : theme.ink;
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
    color: theme.ink,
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
  ctx.fillStyle = "#FFFFFF";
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

/** Draws every item on screen at `time` onto a w×h canvas. */
export function drawTemplateItems(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  items: TemplateItem[],
  time: number,
  theme: TemplateTheme,
) {
  for (const item of itemsAt(items, time)) {
    ctx.save();
    if (item.kind === "card" || item.kind === "end") drawCard(ctx, w, h, item, theme, time);
    else if (item.kind === "title") drawTitle(ctx, w, h, item, theme, time);
    else if (item.kind === "bullets") drawBullets(ctx, w, h, item, theme, time);
    else if (item.kind === "bar") drawBar(ctx, w, h, item, theme, time);
    else if (item.kind === "comment") drawComment(ctx, w, h, item, theme, time);
    else if (item.kind === "rank") drawRank(ctx, w, h, item, theme, time);
    else if (item.kind === "price") drawPrice(ctx, w, h, item, theme, time);
    else if (item.kind === "feature") drawFeatures(ctx, w, h, item, theme, time);
    else if (item.kind === "cta") drawCta(ctx, w, h, item, theme, time);
    else if (item.kind === "mix") drawMix(ctx, w, h, item, theme, time);
    else drawName(ctx, w, h, item, theme, time);
    ctx.restore();
  }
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
  ]).catch(() => undefined);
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
