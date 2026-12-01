/**
 * The cards and labels of the Edit Center templates (first: Podcast Cards):
 * full-screen word cards, an opening title, a name label and an end card.
 * One canvas drawing function serves the preview and the export, so what the
 * person sees is what gets saved. Times are on the clip's own timeline, like
 * caption words. `*word*` marks an accent word.
 */

export type TemplateItemKind = "card" | "title" | "name" | "end";
export type CardTone = "light" | "dark" | "accent";

export type TemplateItem = {
  id: string;
  kind: TemplateItemKind;
  start: number;
  end: number;
  /** the main text (big word on a card, the title, the name) */
  text: string;
  /** small line above (card, title) or under (name) */
  small?: string | undefined;
  /** small line under the big words (card, end) */
  foot?: string | undefined;
  tone?: CardTone | undefined;
};

export type TemplateTheme = {
  accent: string;
  /** dark text on light boxes */
  ink: string;
  light: string;
  dark: string;
  font: string;
};

export const ITEM_LABELS: Record<TemplateItemKind, string> = {
  card: "การ์ดคำใหญ่",
  title: "หัวคลิป",
  name: "ป้ายชื่อ",
  end: "การ์ดปิดท้าย",
};

/** How long a new item lasts, in seconds. */
export const ITEM_DURATION: Record<TemplateItemKind, number> = {
  card: 1.6,
  title: 2.8,
  name: 3,
  end: 2.5,
};

export const newItemId = () => `ti-${Math.random().toString(36).slice(2, 9)}`;

/** Items on screen at `time`, cards first so labels draw over them. */
export function itemsAt(items: TemplateItem[], time: number): TemplateItem[] {
  const order: Record<TemplateItemKind, number> = { card: 0, end: 1, title: 2, name: 3 };
  return items
    .filter((item) => time >= item.start && time < item.end)
    .sort((a, b) => order[a.kind] - order[b.kind]);
}

/** True while a full-screen card hides the picture (captions are hidden then). */
export function coverAt(items: TemplateItem[], time: number): boolean {
  return items.some(
    (item) =>
      (item.kind === "card" || item.kind === "end") && time >= item.start && time < item.end,
  );
}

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
  /** accent words: coloured text, or a box behind them */
  accent: { color: string } | { box: string; text: string };
  maxWidth: number;
};

function setFont(ctx: CanvasRenderingContext2D, font: string, size: number, weight: number) {
  ctx.font = `${weight} ${size}px ${font}`;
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
  setFont(ctx, font, size, st.weight);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  lines.forEach((line, i) => {
    const runs = parseAccent(line);
    const widths = runs.map((r) => ctx.measureText(r.text).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let cx = align === "center" ? x - total / 2 : x;
    const cy = y + lineHeight * (i + 0.5);
    runs.forEach((run, j) => {
      const w = widths[j]!;
      if (run.accent && "box" in st.accent) {
        const padX = size * 0.16;
        ctx.fillStyle = st.accent.box;
        ctx.beginPath();
        ctx.roundRect(cx - padX, cy - size * 0.62, w + padX * 2, size * 1.24, size * 0.16);
        ctx.fill();
        ctx.fillStyle = st.accent.text;
      } else if (run.accent && "color" in st.accent) {
        ctx.fillStyle = st.accent.color;
      } else {
        ctx.fillStyle = st.color;
      }
      ctx.fillText(run.text, cx, cy);
      cx += w;
    });
  });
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
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const accent: LineStyle["accent"] =
    tone === "dark"
      ? { color: theme.accent }
      : { box: tone === "accent" ? "#FFFFFF" : theme.accent, text: theme.ink };
  const maxWidth = w * 0.85;
  const small: LineStyle = { size: h * 0.028, weight: 400, color: fg, accent, maxWidth };
  const big: LineStyle = {
    size: h * (item.kind === "end" ? 0.06 : 0.083),
    weight: 700,
    color: fg,
    accent,
    maxWidth,
  };
  const foot: LineStyle = { ...small, size: h * 0.027 };
  const gapTop = item.small ? h * 0.036 : 0;
  const gapFoot = item.foot ? h * 0.026 : 0;
  const total =
    blockHeight(ctx, theme.font, item.small ?? "", small) +
    gapTop +
    blockHeight(ctx, theme.font, item.text, big) +
    gapFoot +
    blockHeight(ctx, theme.font, item.foot ?? "", foot);
  let y = h / 2 - total / 2;
  // the big words land with a short pop, as in Edit Center
  const t = easeOut((time - item.start) / 0.35);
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
  ]).catch(() => undefined);
}
