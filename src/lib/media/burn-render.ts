/**
 * ตัววาดเฟรม "วิดีโอ + ซับ + motion + viral text" ที่ใช้ร่วมกันระหว่าง
 * เส้นทาง export แบบ WebCodecs (หลัก) และ MediaRecorder (สำรอง)
 * โค้ดวาดทั้งหมดอยู่ที่นี่ที่เดียว เพื่อให้สองเส้นทางได้ภาพเหมือนกันเป๊ะ
 */
import type { Segment } from "./audio";
import {
  motionTransform,
  NO_MOTION,
  VIRAL_REF_HEIGHT,
  type MotionElement,
  type MotionScene,
} from "./motion";
import { viralTextWindow } from "../scenes";
import {
  drawStackCaption,
  drawTemplateItems,
  drawVideoInBox,
  hasChrome,
  videoBoxAt,
  type StackOptions,
  type TemplateItem,
  type TemplateTheme,
} from "../template-items";
import { coverRect, sourceSize, type BrollTrack } from "./broll";
import type { Sticker, StickerLayer } from "./stickers";
import {
  ACCENT_PRIMARY_HEX,
  ACCENT_SECONDARY_HEX,
  ITALIC_SKEW,

  LINE_BREAK,
  emphasizedWeight,
  needsSpace,
  balancedSplitIndex,
  captionShowsAt,
  isKeyword,
  splitEmphasis,
  shadowBlur,
  strokePxFor,
  type CaptionGroup,
  type CaptionStyle,
  type LineStyle,
  type TextEmphasis,
  withAlpha,
  subtitleLook,
  SUBTITLE_GAP,
  wrapPieces,
} from "../captions";

export type ExportResolution = "source" | "4k" | "1080" | "720";

/**
 * วาดข้อความพร้อมตัวหนา/ตัวเอียง "สังเคราะห์"
 * - เอียง: skew บนแกน x รอบเส้น baseline (สระ/วรรณยุกต์ลาวเลื่อนตามตัวอักษร ไม่หลุดตำแหน่ง)
 * - หนา: วาดซ้อนหลายรอบด้วย offset เล็ก ๆ เพราะ canvas ไม่สังเคราะห์ตัวหนาให้ฟอนต์ custom
 */
export function paintEmphasized(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  em: TextEmphasis,
  mode: "fill" | "stroke",
): void {
  const draw = (dx: number, dy: number) =>
    mode === "stroke" ? ctx.strokeText(text, dx, dy) : ctx.fillText(text, dx, dy);
  ctx.save();
  ctx.translate(x, y);
  if (em.italic) ctx.transform(1, 0, ITALIC_SKEW, 1, 0, 0);
  if (em.bold) {
    const d = Math.max(0.6, fontSize * 0.018);
    const o = d * 0.72;
    for (const [dx, dy] of [
      [0, 0],
      [d, 0],
      [-d, 0],
      [0, d],
      [0, -d],
      [o, o],
      [-o, -o],
      [o, -o],
      [-o, o],
    ] as const) {
      draw(dx, dy);
    }
  } else {
    draw(0, 0);
  }
  ctx.restore();
}

/** ความกว้างที่เพิ่มขึ้นจากการหนา/เอียงสังเคราะห์ (ใช้กัน layout ชนกัน) */
export function emphasisPad(fontSize: number, em: TextEmphasis): number {
  return (em.bold ? fontSize * 0.036 : 0) + (em.italic ? fontSize * 0.05 : 0);
}



/**
 * บังคับให้ฟอนต์ทุกตัวที่ซับใช้ (รวม override รายบรรทัด) โหลดเสร็จก่อนวาดลง canvas
 * ถ้าไม่ทำ ฟอนต์ที่ยังไม่ถูกใช้บนหน้าเว็บจะไม่ถูกดาวน์โหลด แล้ว canvas จะ fallback
 */
export async function ensureCaptionFonts(style: CaptionStyle): Promise<void> {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts) return;
  const families = new Set<string>([style.fontFamily]);
  if (style.subFontFamily) families.add(style.subFontFamily);
  for (const ls of Object.values(style.lineStyles ?? {})) {
    if (ls?.fontFamily) families.add(ls.fontFamily);
  }
  const weights = new Set<number>([style.fontWeight, 400, 700, 900]);
  for (const ls of Object.values(style.lineStyles ?? {})) {
    if (ls?.fontWeight) weights.add(ls.fontWeight);
  }
  const jobs: Promise<unknown>[] = [];
  for (const family of families) {
    for (const weight of weights) {
      for (const style_ of ["", "italic "]) {
        jobs.push(fonts.load(`${style_}${weight} 64px ${family}`, "ສະບາຍດີ ABC ก").catch(() => undefined));
      }
    }
  }
  await Promise.all(jobs);
  try { await fonts.ready; } catch { /* ignore */ }
}


/** ความสูงของด้านสั้น (แนวตั้ง 9:16 → 1080 = 1080x1920) */
const SHORT_SIDE: Record<Exclude<ExportResolution, "source">, number> = {
  "4k": 2160,
  "1080": 1080,
  "720": 720,
};

/** คำนวณขนาด canvas เป้าหมายโดยรักษาสัดส่วนภาพเดิม (ปัดเป็นเลขคู่) */
export function targetSize(
  sourceWidth: number,
  sourceHeight: number,
  resolution: ExportResolution = "source",
): { width: number; height: number; upscaled: boolean } {
  if (resolution === "source" || !sourceWidth || !sourceHeight) {
    return { width: sourceWidth, height: sourceHeight, upscaled: false };
  }
  const short = Math.min(sourceWidth, sourceHeight);
  const scale = SHORT_SIDE[resolution] / short;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return {
    width: even(sourceWidth * scale),
    height: even(sourceHeight * scale),
    upscaled: scale > 1,
  };
}

type StaticWord = { text: string; start: number; end: number; keyword: boolean; color?: string | undefined };
type StaticLine = { words: StaticWord[] };

/**
 * แบ่งบรรทัดของกลุ่มซับ "ครั้งเดียวต่อกลุ่ม" (ไม่ขึ้นกับเวลา)
 * สถานะ active คำนวณตอนวาดจาก start/end ที่เก็บไว้ ทำให้ไม่ต้อง layout ใหม่ทุกเฟรม
 */
function layoutGroupStatic(group: CaptionGroup, style: CaptionStyle): StaticLine[] {
  const lines: StaticLine[] = [{ words: [] }];
  const perLine = Math.max(0, Math.round(style.wordsPerLine ?? 0));
  for (const word of group.words) {
    if (word.text === LINE_BREAK) {
      lines.push({ words: [] });
      continue;
    }
    const current = lines[lines.length - 1]!;
    if (perLine > 0 && current.words.length >= perLine) lines.push({ words: [] });
    const target = lines[lines.length - 1]!;
    target.words.push({
      text: style.uppercase ? word.text.toUpperCase() : word.text,
      start: word.start,
      end: word.end,
      keyword: isKeyword(word.text),
      color: word.color,
    });
  }
  const filled = lines.filter((line) => line.words.length);
  const only = filled[0];
  if (style.splitLines === 2 && perLine === 0 && filled.length === 1 && only && only.words.length > 1) {
    const at = balancedSplitIndex(only.words.map((w) => w.text));
    return [{ words: only.words.slice(0, at) }, { words: only.words.slice(at) }];
  }
  return filled;
}

function lineStyleAt(style: CaptionStyle, index: number): LineStyle {
  return style.lineStyles?.[index] ?? {};
}

/** ความยาวช่วงที่มากที่สุดในลิสต์ (cache ต่อลิสต์ เพื่อไม่ต้องวนใหม่ทุกเฟรม) */
const maxSpanCache = new WeakMap<object, number>();

function maxSpanOf(list: { start: number; end: number }[]): number {
  const cached = maxSpanCache.get(list);
  if (cached !== undefined) return cached;
  let max = 0;
  for (const item of list) max = Math.max(max, item.end - item.start);
  maxSpanCache.set(list, max);
  return max;
}

/**
 * ค้นหาช่วงเวลาแบบ binary search (ลิสต์เรียงตาม start)
 *
 * สำคัญ: เวลาคำจากการถอดเสียงจริงทำให้ "กลุ่มซับซ้อนเวลากันได้" (คำจาก chunk ที่
 * overlap กัน) การ binary search แบบเดิมที่สมมติว่าช่วงไม่ซ้อนกันจะคืน null
 * ทั้งที่มีกลุ่มครอบเวลานั้นอยู่ → ซับหายทั้งกลุ่ม จึงหา index สุดท้ายที่
 * start <= time แล้วไล่ย้อนหลังเท่าความยาวช่วงที่มากที่สุด
 */
export function findWindow<T extends { start: number; end: number }>(list: T[], time: number, pad = 0): T | null {
  if (!list.length) return null;
  let lo = 0;
  let hi = list.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]!.start - pad <= time) {
      idx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const span = maxSpanOf(list);
  for (let i = idx; i >= 0; i--) {
    const item = list[i]!;
    if (time - item.start > span + pad) break;
    if (time >= item.start - pad && time <= item.end + pad) return item;
  }
  return null;
}

export type BurnRenderOptions = {
  captions?: boolean | undefined;
  smoothCuts?: boolean | undefined;
  scenes?: MotionScene[] | undefined;
  sceneElements?: MotionElement[] | undefined;
  /** สื่อ B-roll ที่โหลดไว้แล้ว ใช้วาดแทนเฟรมต้นฉบับ */
  brollTrack?: BrollTrack | undefined;
  /** emoji and motion-graphic stickers, with a layer already prepared for them */
  stickers?: Sticker[] | undefined;
  stickerLayer?: StickerLayer | undefined;
  /** How the video opens, cuts and closes (DEFAULT_TRANSITIONS when unset). */
  transitions?: VideoTransitions | undefined;
  /** The kept parts in order, so the first and last can be told apart from cuts. */
  segments?: Segment[] | undefined;
  /** Template cards and labels (Podcast Cards…), drawn over everything. */
  templateItems?: TemplateItem[] | undefined;
  /** stretches with no speech in the sound: no caption line there */
  quiet?: Segment[] | undefined;
  templateTheme?: TemplateTheme | undefined;
  /** Podcast Stack: caption lines drawn word by word, big and small */
  stackCaption?: (StackOptions & { font: string }) | undefined;
};

export type VideoTransitions = {
  /** fade up from black over the first half second */
  fadeIn: boolean;
  /** fade down to black over the last half second */
  fadeOut: boolean;
};

export const DEFAULT_TRANSITIONS: VideoTransitions = {
  fadeIn: false,
  fadeOut: false,
};

const OPEN_CLOSE_FADE = 0.5;

export type BurnRenderer = {
  /** วาดหนึ่งเฟรม ณ เวลาต้นฉบับ time ภายใต้ segment seg */
  paint: (source: CanvasImageSource, time: number, seg: Segment) => void;
};

export function createBurnRenderer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  groups: CaptionGroup[],
  style: CaptionStyle,
  options: BurnRenderOptions = {},
): BurnRenderer {
  const sortedGroups = [...groups].sort((a, b) => a.start - b.start);
  /**
   * Caption painter for one look. Every caption clip may carry its own style
   * on top of the shared one, so painters are made per look and reused.
   */
  const makePainter = (style: CaptionStyle) => {
    type LineMetric = {
      widths: number[];
      /** gap before each word of the line (0 between joined Thai/Lao words) */
      gaps: number[];
      /** size of this line relative to the caption size */
      scale: number;
      space: number;
      total: number;
      weight: number | string;
      family: string;
      ls: LineStyle;
      gap: number;
      /** ส่วนที่ต้องวาดสังเคราะห์ (เฉพาะฟอนต์ที่ไม่มีไฟล์จริง) */
      em: TextEmphasis;
      /** font string สำหรับ canvas (รวม italic จริงถ้ามีไฟล์) */
      font: string;
    };
    type GroupLayout = {
      lines: StaticLine[];
      metrics: LineMetric[];
      blockHeight: number;
      /** translation line(s) under the caption, already wrapped */
      sub: { text: string; width: number }[];
    };
    const layoutCache = new Map<CaptionGroup, GroupLayout>();
    const fontSize = (style.size / 100) * height;
    const baseGap = (style.lineGap ?? 0.08) * fontSize;
    const lineHeight = fontSize * 1.18;
    /** Canvas letterSpacing (Chrome, Edge, Safari 17+); ignored where unsupported. */
    const letterSpacing = style.letterSpacing ? `${style.letterSpacing * fontSize}px` : "0px";
    const setSpacing = () => {
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = letterSpacing;
    };
    const baseAlpha = Math.max(0.05, Math.min(1, style.opacity ?? 1));
    const subLook = subtitleLook(style);
    const subFontSize = (subLook.size / 100) * height;
    const subLineHeight = subFontSize * 1.18;
    const subFont = `${emphasizedWeight(style.fontWeight, false)} ${subFontSize}px ${subLook.fontFamily}`;

    /** ความกว้างสูงสุดของข้อความ (ให้ตรงกับพรีวิวที่กว้าง 88% ของเฟรม) */
    const maxTextWidth = width * 0.88;

    const layoutFor = (group: CaptionGroup): GroupLayout => {
      const cached = layoutCache.get(group);
      if (cached) return cached;
      const sourceLines = layoutGroupStatic(group, style);
      const lines: StaticLine[] = [];
      const metrics: LineMetric[] = [];

      sourceLines.forEach((line, i) => {
        const ls = lineStyleAt(style, i);
        const wanted: TextEmphasis = { bold: ls.bold ?? style.bold, italic: ls.italic ?? style.italic };
        const family = ls.fontFamily ?? style.fontFamily;
        const { native, synthetic } = splitEmphasis(family, wanted);
        const weight = emphasizedWeight(ls.fontWeight ?? style.fontWeight, native.bold);
        const font = `${native.italic ? "italic " : ""}${weight} ${fontSize}px ${family}`;
        ctx.font = font;
        setSpacing();
        const space = ctx.measureText(" ").width;
        const pad = emphasisPad(fontSize, synthetic);
        const gap = (ls.gap ?? 0) * fontSize;
        const scale = ls.scale ?? 1;
        // widths are measured at the base size; a scaled line wraps sooner
        const lineMax = maxTextWidth / scale;
        const wordWidths = line.words.map((w) => ctx.measureText(w.text).width + pad);

        // ตัดบรรทัดตามความกว้างจริง เพื่อไม่ให้คำล้นออกนอกเฟรม (คำหายจากภาพ)
        let chunk: StaticWord[] = [];
        let chunkWidths: number[] = [];
        let chunkGaps: number[] = [];
        let chunkTotal = 0;
        const flush = () => {
          if (!chunk.length) return;
          lines.push({ words: chunk });
          metrics.push({ widths: chunkWidths, gaps: chunkGaps, scale, space, total: chunkTotal, weight, family, ls, gap, em: synthetic, font });
          chunk = [];
          chunkWidths = [];
          chunkGaps = [];
          chunkTotal = 0;
        };
        line.words.forEach((word, wi) => {
          const w = wordWidths[wi]!;
          const before = (prev: StaticWord | undefined) =>
            prev && needsSpace(prev.text, word.text, style.joinWords) ? space : 0;
          const next = chunkTotal + before(chunk[chunk.length - 1]) + w;
          if (chunk.length && next > lineMax) flush();
          const g = before(chunk[chunk.length - 1]);
          chunkTotal += g + w;
          chunk.push(word);
          chunkWidths.push(w);
          chunkGaps.push(g);
        });
        flush();
      });

      let blockHeight = metrics.reduce(
        (n, m, i) => n + lineHeight * m.scale + (i ? baseGap + m.gap : 0),
        0,
      );
      // The translation wraps on its own within the same width, as in the preview.
      const sub: GroupLayout["sub"] = [];
      if (group.sub?.trim()) {
        ctx.font = subFont;
        (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
        let text = "";
        for (const piece of wrapPieces(group.sub.trim())) {
          const next = text + piece;
          if (text && ctx.measureText(next.trimEnd()).width > maxTextWidth) {
            sub.push({ text: text.trimEnd(), width: ctx.measureText(text.trimEnd()).width });
            text = piece.trimStart();
          } else {
            text = next;
          }
        }
        if (text.trim()) sub.push({ text: text.trimEnd(), width: ctx.measureText(text.trimEnd()).width });
        if (sub.length) blockHeight += SUBTITLE_GAP * fontSize + sub.length * subLineHeight;
      }
      const layout: GroupLayout = { lines, metrics, blockHeight, sub };
      // Measuring set the caption spacing; other overlays draw without it.
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
      layoutCache.set(group, layout);
      return layout;
    };


    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

    const drawGroup = (group: CaptionGroup, time: number) => {
      const { lines, metrics, blockHeight, sub } = layoutFor(group);
      if (!lines.length) return;

      const anim = style.animation;
      const speed = Math.max(0.25, style.animationSpeed ?? 1);
      // ความคืบหน้าของการ "เข้า" กลุ่มซับ (ตรงกับพรีวิว)
      const p = clamp01((time - group.start) / (0.18 / speed));
      const ease = 1 - Math.pow(1 - p, 3);
      const glowPulse = 0.5 + 0.5 * Math.sin((time - group.start) * Math.PI * 3);

      ctx.textBaseline = "middle";
      const centerX = (style.posX / 100) * width;
      const centerY = (style.posY / 100) * height;
      let top = centerY - blockHeight / 2;

      // Group entrance, exactly as CaptionOverlay draws it in the preview
      // (pop, fade, slide, zoom, bounce, shake, slide 2).
      let enterAlpha = 1;
      let enterScale = 1;
      let enterX = 0;
      let enterY = 0;
      if (anim === "pop") {
        enterScale = 0.9 + p * 0.1;
        enterAlpha = 0.3 + p * 0.7;
      } else if (anim === "fade") {
        enterAlpha = clamp01((time - group.start) / (0.3 / speed));
      } else if (anim === "slideUp") {
        enterY = (1 - p) * fontSize * 0.7;
        enterAlpha = p;
      } else if (anim === "zoom") {
        enterScale = 0.6 + p * 0.4;
        enterAlpha = p;
      } else if (anim === "bounce") {
        enterScale = p < 1 ? 1 + Math.sin(p * Math.PI) * 0.18 : 1;
      } else if (anim === "shake") {
        enterX = p < 1 ? Math.sin(p * Math.PI * 6) * fontSize * 0.06 : 0;
      } else if (anim === "slideUp2") {
        enterX = (1 - ease) * -fontSize * 1.6;
        enterScale = 0.96 + ease * 0.04;
        enterAlpha = ease;
      }
      const alpha = baseAlpha * enterAlpha;
      if (alpha <= 0.001) return;

      // The group's words in order, so "the word being said" matches the preview
      // (between words it stays on the last word of the line).
      const activeIndex = group.words.findIndex(
        (w) => w.text !== LINE_BREAK && time >= w.start && time < w.end,
      );
      const shownWord = group.words[activeIndex === -1 ? group.words.length - 1 : activeIndex];

      ctx.save();
      setSpacing();
      ctx.globalAlpha = alpha;
      ctx.translate(centerX, centerY);
      if (style.rotation) ctx.rotate((style.rotation * Math.PI) / 180);
      if (enterScale !== 1) ctx.scale(enterScale, enterScale);
      ctx.translate(enterX, enterY);
      ctx.translate(-centerX, -centerY);

      lines.forEach((line, i) => {
        const m = metrics[i]!;
        if (i) top += baseGap + m.gap;
        const y = top + (lineHeight * m.scale) / 2;

        // Scaled lines grow from their alignment edge (or center).
        const anchorX =
          style.textAlign === "left"
            ? centerX - maxTextWidth / 2
            : style.textAlign === "right"
              ? centerX + maxTextWidth / 2
              : centerX;
        ctx.save();
        if (m.scale !== 1) {
          ctx.translate(anchorX, y);
          ctx.scale(m.scale, m.scale);
          ctx.translate(-anchorX, -y);
        }
        const left =
          style.textAlign === "left"
            ? anchorX
            : style.textAlign === "right"
              ? anchorX - m.total
              : anchorX - m.total / 2;

        if (style.plate) {
          ctx.fillStyle = withAlpha(style.plateColor, style.plateOpacity ?? 0.9);
          ctx.beginPath();
          ctx.roundRect(
            left - fontSize * 0.28,
            y - lineHeight * 0.6,
            m.total + fontSize * 0.56,
            lineHeight * 1.2,
            fontSize * (style.plateRadius ?? 0.22),
          );
          ctx.fill();
        }

        // ไฮไลต์: แถบสีม่วงธีมเลื่อนขึ้นมาจากด้านล่างของบรรทัด
        if (anim === "highlight" && ease > 0) {
          const bh = lineHeight * 1.12 * ease;
          const bottom = y + lineHeight * 0.56;
          ctx.fillStyle = ACCENT_PRIMARY_HEX;
          ctx.globalAlpha = 0.85 * alpha;
          ctx.beginPath();
          ctx.roundRect(left - fontSize * 0.24, bottom - bh, m.total + fontSize * 0.48, bh, fontSize * 0.18);
          ctx.fill();
          ctx.globalAlpha = alpha;
        }

        let x = left;
        ctx.font = m.font;
        line.words.forEach((word, wi) => {
          const w = m.widths[wi]!;
          // Layout holds copies of the words, so match the said word by its timing.
          const active = !!shownWord && word.start === shownWord.start && word.end === shownWord.end;
          const spoken = time >= word.start;
          const wordProgress = clamp01((time - word.start) / (0.14 / speed));
          // Typewriter: words not reached yet keep their place but stay hidden.
          if (anim === "typewriter" && !spoken) {
            x += w + (m.gaps[wi + 1] ?? 0);
            return;
          }
          const karaokeLike = anim === "karaoke" || anim === "karaokePlus" || anim === "karaoke2";
          const emphasize = karaokeLike
            ? spoken && style.highlight !== "none"
            : active && style.highlight !== "none";
          const boxed = emphasize && style.highlight === "box";
          if (boxed) {
            ctx.fillStyle = style.highlightColor;
            ctx.globalAlpha = alpha;
            const r = fontSize * 0.16;
            const bx = x - fontSize * 0.12;
            const by = y - lineHeight * 0.56;
            const bw = w + fontSize * 0.24;
            const bh = lineHeight * 1.12;
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, bh, r);
            ctx.fill();
          }

          // Per-word motion of the word being said, as in the preview.
          let wordScaleX = 1;
          let wordScaleY = 1;
          let wordShiftY = 0;
          if (active && anim === "flip") {
            wordScaleY = Math.max(0.02, Math.cos(((1 - wordProgress) * 80 * Math.PI) / 180));
          } else if (active && anim === "karaoke") {
            wordScaleX = wordScaleY = 1 + wordProgress * 0.08;
          } else if (active && anim === "karaokePlus") {
            wordScaleX = wordScaleY = 1 + wordProgress * 0.22;
            wordShiftY = -wordProgress * 0.04 * lineHeight;
          } else if (active && (anim === "pop" || anim === "bounce")) {
            wordShiftY = -0.03 * lineHeight;
          }
          const moved = wordScaleX !== 1 || wordScaleY !== 1 || wordShiftY !== 0;
          if (moved) {
            ctx.save();
            ctx.translate(x + w / 2, y + wordShiftY);
            ctx.scale(wordScaleX, wordScaleY);
            ctx.translate(-(x + w / 2), -y);
          }

          const blur = shadowBlur[style.shadow] * (fontSize / 64);
          if (anim === "glow") {
            // เรืองแสง: ใช้สี accent ของธีมกระพริบเบา ๆ
            ctx.shadowBlur = fontSize * (0.26 + 0.2 * glowPulse);
            ctx.shadowColor = ACCENT_SECONDARY_HEX;
            ctx.shadowOffsetY = 0;
          } else if (style.glowColor) {
            ctx.shadowBlur = fontSize * 0.45;
            ctx.shadowColor = style.glowColor;
            ctx.shadowOffsetY = 0;
          } else {
            ctx.shadowBlur = blur;
            ctx.shadowColor = blur ? style.shadowColor : "transparent";
            ctx.shadowOffsetY = blur ? blur * 0.25 : 0;
          }

          const strokePx = strokePxFor(style, fontSize, m.ls.stroke);
          if (strokePx > 0) {
            // round joins keep the outline smooth around the letters; the
            // shadow is cast by the outline, so the fill goes on clean
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            ctx.lineWidth = strokePx * 2 + (m.em.bold ? fontSize * 0.02 : 0);
            ctx.strokeStyle = m.ls.strokeColor ?? style.strokeColor;
            paintEmphasized(ctx, word.text, x, y, fontSize, m.em, "stroke");
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
            ctx.shadowColor = "transparent";
          }

          const baseColor = word.color ?? m.ls.color ?? style.color;
          const karaokeColor = style.highlight === "none" ? ACCENT_SECONDARY_HEX : style.highlightColor;
          ctx.fillStyle = boxed
            ? style.highlightTextColor
            : emphasize && (anim === "karaoke2" || style.highlight === "color")
              ? style.highlightColor
              : baseColor;

          if (anim === "karaoke2" && active) {
            // คาราโอเกะ2: สีไล่จากบนลงล่างภายในคำที่กำลังถูกพูด
            const top = y - lineHeight * 0.6;
            const fillH = lineHeight * 1.2 * wordProgress;
            ctx.fillStyle = baseColor;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x - fontSize * 0.3, top + fillH, w + fontSize * 0.6, lineHeight * 1.2 - fillH);
            ctx.clip();
            paintEmphasized(ctx, word.text, x, y, fontSize, m.em, "fill");
            ctx.restore();
            ctx.fillStyle = karaokeColor;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x - fontSize * 0.3, top, w + fontSize * 0.6, fillH);
            ctx.clip();
            paintEmphasized(ctx, word.text, x, y, fontSize, m.em, "fill");
            ctx.restore();
          } else {
            paintEmphasized(ctx, word.text, x, y, fontSize, m.em, "fill");
          }
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.shadowColor = "transparent";
          if (moved) ctx.restore();
          x += w + (m.gaps[wi + 1] ?? 0);
        });


        ctx.restore();
        top += lineHeight * m.scale;
      });

      // Translation line(s): same outline and shadow as the caption, smaller,
      // no per-word highlight (word order differs between languages).
      if (sub.length) {
        top += SUBTITLE_GAP * fontSize;
        ctx.font = subFont;
        (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
        const blur = shadowBlur[style.shadow] * (subFontSize / 64);
        const strokePx = strokePxFor(style, subFontSize);
        for (const row of sub) {
          const y = top + subLineHeight / 2;
          const x =
            style.textAlign === "left"
              ? centerX - maxTextWidth / 2
              : style.textAlign === "right"
                ? centerX + maxTextWidth / 2 - row.width
                : centerX - row.width / 2;
          if (style.glowColor) {
            ctx.shadowBlur = subFontSize * 0.45;
            ctx.shadowColor = style.glowColor;
            ctx.shadowOffsetY = 0;
          } else {
            ctx.shadowBlur = blur;
            ctx.shadowColor = blur ? style.shadowColor : "transparent";
            ctx.shadowOffsetY = blur ? blur * 0.25 : 0;
          }
          if (strokePx > 0) {
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            ctx.lineWidth = strokePx * 2;
            ctx.strokeStyle = style.strokeColor;
            ctx.strokeText(row.text, x, y);
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
            ctx.shadowColor = "transparent";
          }
          ctx.fillStyle = subLook.color;
          ctx.fillText(row.text, x, y);
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.shadowColor = "transparent";
          top += subLineHeight;
        }
      }

      ctx.restore();
    };
    return drawGroup;
  };
  const painters = new WeakMap<object, (group: CaptionGroup, time: number) => void>();
  const basePainter = makePainter(style);
  const painterFor = (group: CaptionGroup) => {
    if (!group.style) return basePainter;
    let painter = painters.get(group.style);
    if (!painter) {
      painter = makePainter({ ...style, ...group.style });
      painters.set(group.style, painter);
    }
    return painter;
  };
  // Clips may overlap in time (free texts over captions): draw each visible one.
  const drawCaption = (time: number) => {
    if (options.captions === false || !sortedGroups.length) return;
    // Caption lines never overlap: show the latest one that has started, as
    // the preview does. Free text clips may overlap anything: show them all.
    let line: CaptionGroup | null = null;
    const free: CaptionGroup[] = [];
    for (const group of sortedGroups) {
      if (group.start - 0.02 > time) break;
      if (time > group.end + 0.02) continue;
      if (group.free) free.push(group);
      // a pause inside the line hides it, as in the preview
      else line = captionShowsAt(group, time, 0.02, options.quiet) ? group : null;
    }
    if (line && options.stackCaption) {
      drawStackCaption(ctx, width, height, line, time, options.stackCaption.font, options.stackCaption);
    } else if (line) painterFor(line)(line, time);
    for (const group of free) painterFor(group)(group, time);
  };

  // ตารางค้นหาที่คำนวณล่วงหน้า: ไม่ต้องวน scenes/elements ทุกเฟรมอีก
  const motionWindows = (options.scenes ?? [])
    .map((scene) => {
      const element = (options.sceneElements ?? []).find(
        (e) => e.sceneId === scene.id && e.kind === "motion" && e.enabled,
      );
      return element
        ? {
            start: scene.start,
            end: scene.end,
            scene,
            intensity: element.intensity,
            motionKind: element.motionKind,
          }
        : null;
    })
    .filter((w): w is NonNullable<typeof w> => !!w)
    .sort((a, b) => a.start - b.start);

  const viralWindows = (options.scenes ?? [])
    .map((scene) => {
      const element = (options.sceneElements ?? []).find(
        (e) => e.sceneId === scene.id && e.kind === "viralText" && e.enabled,
      );
      if (!element?.text?.trim()) return null;
      const win = viralTextWindow(scene, element);
      return {
        start: win.start,
        end: win.end,
        text: element.text.trim().toUpperCase(),
        position: element.position ?? "top",
        em: { bold: element.bold, italic: element.italic } as TextEmphasis,
        offsetX: element.offsetX ?? 0,
        offsetY: element.offsetY ?? 0,
        scalePercent: element.scalePercent ?? 100,
      };
    })
    .filter((w): w is NonNullable<typeof w> => !!w)
    .sort((a, b) => a.start - b.start);

  const viralFontSize = height * 0.075;

  const drawViralText = (time: number) => {
    if (!viralWindows.length) return;
    const hit = findWindow(viralWindows, time, 0.001);
    if (!hit) return;
    const span = Math.max(0.001, hit.end - hit.start);
    const progress = Math.max(0, Math.min(1, (time - hit.start) / span));
    const fade = Math.min(0.3, span / 3);
    const inRatio = Math.min(1, (progress * span) / fade);
    const outRatio = Math.min(1, ((1 - progress) * span) / fade);
    const alpha = Math.max(0, Math.min(inRatio, outRatio));
    if (alpha <= 0) return;
    const pop = inRatio < 1 ? 0.7 + 0.3 * (1 - Math.pow(1 - inRatio, 3)) : 1;
    const y = hit.position === "middle" ? height * 0.47 : height * 0.13;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const vsplit = splitEmphasis(style.fontFamily, hit.em);
    ctx.font = `${vsplit.native.italic ? "italic " : ""}900 ${viralFontSize}px ${style.fontFamily}`;
    const userScale = Math.max(0.2, hit.scalePercent / 100);
    const px = height / VIRAL_REF_HEIGHT;
    ctx.translate(width / 2 + hit.offsetX * px, y + hit.offsetY * px);
    ctx.scale(pop * userScale, pop * userScale);
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(4, viralFontSize * 0.14) + (hit.em.bold ? viralFontSize * 0.02 : 0);
    ctx.strokeStyle = "#000000";
    paintEmphasized(ctx, hit.text, 0, 0, viralFontSize, vsplit.synthetic, "stroke");
    ctx.fillStyle = "#ffffff";
    paintEmphasized(ctx, hit.text, 0, 0, viralFontSize, vsplit.synthetic, "fill");

    ctx.restore();
    ctx.textAlign = "left";
  };

  const transitions = options.transitions ?? DEFAULT_TRANSITIONS;
  const paint = (source: CanvasImageSource, time: number, seg: Segment) => {
    // B-roll (cutaway): ถ้าซีนนี้มีสื่อ ให้วาดสื่อแทนภาพต้นฉบับทั้งเฟรม
    const broll = options.brollTrack?.sourceAt(time) ?? null;
    const image = broll ?? source;
    const fit = broll
      ? (() => {
          const size = sourceSize(broll);
          return coverRect(size.width, size.height, width, height);
        })()
      : { x: 0, y: 0, w: width, h: height };
    // Motion (Ken Burns) applies to the image only — captions stay still.
    const mw = motionWindows.length ? findWindow(motionWindows, time, 0.001) : null;
    const motion = mw ? motionTransform(mw.scene, time, mw.intensity, mw.motionKind) : NO_MOTION;
    // Tier List / Split Tutorial / Editorial Blue: the video in part of the frame
    const box =
      !broll && options.templateTheme
        ? videoBoxAt(options.templateTheme, options.templateItems ?? [], time)
        : null;
    if (box) {
      drawVideoInBox(ctx, image, width, height, box);
    } else if (motion.scale !== 1 || motion.translateX || motion.translateY) {
      ctx.save();
      ctx.translate(width / 2 + motion.translateX * width, height / 2 + motion.translateY * height);
      ctx.scale(motion.scale, motion.scale);
      ctx.drawImage(image, fit.x - width / 2, fit.y - height / 2, fit.w, fit.h);
      ctx.restore();
    } else {
      ctx.drawImage(image, fit.x, fit.y, fit.w, fit.h);
    }
    // Only the chosen fade-in / fade-out darken the picture; cuts stay clean
    // (a short dip to black at each cut looked like a glitch on phones).
    const first = options.segments?.[0];
    const last = options.segments?.[options.segments.length - 1];
    const opens = first ? seg.start < first.end : false;
    const closes = last ? seg.end > last.start : false;
    const into = time - seg.start;
    const left = seg.end - time;
    let dark = 0;
    const openClose = Math.min(OPEN_CLOSE_FADE, (seg.end - seg.start) / 2);
    if (opens && transitions.fadeIn) dark = Math.max(dark, 1 - into / openClose);
    if (closes && transitions.fadeOut) dark = Math.max(dark, 1 - left / openClose);
    if (dark > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, dark);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    // Stickers go under the text, as in the preview, so they never hide a caption.
    if (options.stickers?.length) options.stickerLayer?.draw(ctx, options.stickers, time, width, height);
    drawCaption(time);
    drawViralText(time);
    // full-screen cards cover the picture and the captions, as in the preview
    if (options.templateTheme && (options.templateItems?.length || hasChrome(options.templateTheme))) {
      drawTemplateItems(ctx, width, height, options.templateItems ?? [], time, options.templateTheme);
    }
  };

  return { paint };
}
