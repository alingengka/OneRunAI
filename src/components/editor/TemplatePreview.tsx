/**
 * A phone-shaped sample of a template: sample captions plus the template's own
 * cards and labels, drawn by the export renderer (burn-render), so the sample
 * is what the video will look like. A still frame; on hover it plays.
 */
import { useEffect, useRef, useState } from "react";
import { groupCaptions, type Word } from "@/lib/captions";
import { createBurnRenderer, ensureCaptionFonts } from "@/lib/media/burn-render";
import { loadTemplateFont, type TemplateItem } from "@/lib/template-items";
import { templateById, templateTheme, type TemplateLook } from "@/lib/templates";

type Lang = "lo" | "th" | "en";

const WORDS: Record<Lang, string[]> = {
  lo: ["ມື້ນີ້", "ຈະມາ", "ບອກ", "ເຄັດລັບ", "ຕັດຕໍ່", "ໃຫ້", "ປັງ", "ຂຶ້ນ", "ແບບ", "ງ່າຍໆ"],
  th: ["วันนี้", "จะมา", "บอก", "เคล็ดลับ", "ตัดต่อ", "ให้", "ปัง", "ขึ้น", "แบบ", "ง่ายๆ"],
  en: ["Today", "I", "share", "three", "editing", "tips", "that", "really", "work", "fast"],
};

type SampleKey =
  | "title"
  | "card"
  | "name"
  | "nameSmall"
  | "bar"
  | "bullets"
  | "comment"
  | "rank"
  | "rankSmall"
  | "price"
  | "old"
  | "cta"
  | "mixSmall"
  | "mixBig"
  | "mixFoot"
  | "diary"
  | "bubble";

const TEXT: Record<Lang, Record<SampleKey, string>> = {
  lo: {
    title: "3 ເຄັດລັບ *ຕັດຕໍ່*",
    card: "ເລີ່ມ *ໄວ*",
    name: "OneRun",
    nameSmall: "AI Video Editor",
    bar: "ເຄັດລັບ *ຕັດຕໍ່*",
    bullets: "ຕັດຊ່ວງງຽບ\nໃສ່ຊັບ\nໃສ່ເພງ",
    comment: "ຕັດຕໍ່ໃນມືຖືໄດ້ *ບໍ່*?",
    rank: "ໃສ່ຊັບອັດຕະໂນມັດ",
    rankSmall: "ອັນດັບ",
    price: "99,000 ₭",
    old: "150,000 ₭",
    cta: "ສັ່ງເລີຍ",
    mixSmall: "ເຮັດແບບນີ້",
    mixBig: "ງ່າຍ",
    mixFoot: "ຫຼາຍໆ",
    diary: "ມື້ພັກ *weekend*",
    bubble: "ມື້ນີ້ *ອາກາດດີ* ຫຼາຍ",
  },
  th: {
    title: "3 เคล็ดลับ *ตัดต่อ*",
    card: "เริ่ม *เร็ว*",
    name: "OneRun",
    nameSmall: "AI Video Editor",
    bar: "เคล็ดลับ *ตัดต่อ*",
    bullets: "ตัดช่วงเงียบ\nใส่ซับ\nใส่เพลง",
    comment: "ตัดต่อในมือถือได้ *ไหม*?",
    rank: "ใส่ซับอัตโนมัติ",
    rankSmall: "อันดับ",
    price: "฿299",
    old: "฿490",
    cta: "สั่งเลย",
    mixSmall: "ทำแบบนี้",
    mixBig: "ง่าย",
    mixFoot: "มากๆ",
    diary: "วันพัก *weekend*",
    bubble: "วันนี้ *อากาศดี* มาก",
  },
  en: {
    title: "3 *editing* tips",
    card: "Start *fast*",
    name: "OneRun",
    nameSmall: "AI Video Editor",
    bar: "Editing *tips*",
    bullets: "Cut the silence\nAdd captions\nAdd music",
    comment: "Can I edit on my *phone*?",
    rank: "Auto captions",
    rankSmall: "No.",
    price: "$9.99",
    old: "$19",
    cta: "Order now",
    mixSmall: "do it",
    mixBig: "Easy",
    mixFoot: "every time",
    diary: "my *weekend*",
    bubble: "Such a *nice* day",
  },
};

/** The sample loops over this many seconds. */
const LOOP = 6;

/** Sample items for each template, and the still frame that shows it best. */
function sample(templateId: string, lang: Lang): { items: TemplateItem[]; still: number } {
  const t = TEXT[lang];
  const item = (
    kind: TemplateItem["kind"],
    start: number,
    end: number,
    rest: Partial<TemplateItem>,
  ) => ({ id: `${kind}-${start}`, kind, start, end, text: "", ...rest }) as TemplateItem;
  switch (templateId) {
    case "podcast":
      return {
        items: [
          item("title", 0, 2.6, { text: t.title }),
          item("card", 3, 4.4, { text: t.card, tone: "light" }),
          item("name", 4.6, LOOP, { text: t.name, small: t.nameSmall }),
        ],
        still: 1.4,
      };
    case "explain":
      return {
        items: [
          item("card", 0, 1.8, { text: t.card, tone: "light" }),
          item("bar", 2, LOOP, { text: t.bar }),
          item("bullets", 2, LOOP, { text: t.bullets }),
        ],
        still: 5,
      };
    case "stack":
      return { items: [item("title", 0, 2.2, { text: t.title })], still: 3.4 };
    case "reply":
      return {
        items: [item("comment", 0, LOOP, { text: t.comment, small: "Noy" })],
        still: 2.4,
      };
    case "top5":
      return {
        items: [
          item("rank", 0, LOOP, { num: "3", small: t.rankSmall, text: t.rank, tone: "dark" }),
        ],
        still: 1,
      };
    case "sell":
      return {
        items: [
          item("price", 0, LOOP, { text: t.price, small: t.old }),
          item("cta", 3, LOOP, { text: t.cta }),
        ],
        still: 4.5,
      };
    case "glow":
      return {
        items: [
          item("mix", 0.3, 2.8, {
            small: t.mixSmall,
            text: t.mixBig,
            foot: t.mixFoot,
            pos: "right",
          }),
          item("mix", 3.2, 5.8, { text: t.mixBig, pos: "left", lettering: "script" }),
        ],
        still: 1.8,
      };
    case "diary":
      return {
        items: [
          item("title", 0, 3, { small: "my day", text: t.diary }),
          item("bubble", 3.3, LOOP, { text: t.bubble, pos: "left" }),
        ],
        still: 1.6,
      };
    case "tierlist":
      return {
        items: [
          item("tier", 0, 0.1, { text: "🍜", tier: "S" }),
          item("tier", 0.1, 0.2, { text: t.rank, tier: "A" }),
          item("tier", 0.2, 0.3, { text: "🍕", tier: "B" }),
          item("tier", 0.3, 0.4, { text: t.mixBig, tier: "C" }),
          item("tier", 1.2, 3.6, { text: "🍣", tier: "S" }),
          item("tier", 3.8, LOOP, { text: t.cta, tier: "D" }),
        ],
        still: 2,
      };
    case "tutorial":
      return {
        items: [
          item("screen", 0, LOOP, { small: t.title, text: t.cta, mark: "check", foot: "!!" }),
        ],
        still: 1.6,
      };
    case "editorial":
      return {
        items: [
          item("card", 0, 2.6, { small: "anyone can be", text: t.mixBig, tone: "accent" }),
          item("card", 4.2, LOOP, { text: t.card, tone: "light" }),
        ],
        still: 1.8,
      };
    default:
      return { items: [], still: 1.4 };
  }
}

/** A soft studio backdrop with a person's outline, so labels read as on a real clip. */
function backdrop(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#6B6F86");
  bg.addColorStop(1, "#2E3142");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * 0.75, h * 0.15, 0, w * 0.75, h * 0.15, w * 0.8);
  glow.addColorStop(0, "rgba(255,220,180,0.35)");
  glow.addColorStop(1, "rgba(255,220,180,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#1C1E2A";
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.4, w * 0.13, h * 0.085, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.82, w * 0.42, h * 0.3, 0, Math.PI, 0);
  ctx.lineTo(w * 0.92, h);
  ctx.lineTo(w * 0.08, h);
  ctx.fill();
  return c;
}

type Props = {
  templateId: string;
  look: TemplateLook;
  language?: string | undefined;
};

export function TemplatePreview({ templateId, look, language }: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const lang: Lang = language === "lo" || language === "en" ? language : "th";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(90, Math.round(rect.width * dpr));
    const h = Math.round((w * 16) / 9);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const template = templateById(templateId);
    if (!template) return;
    const style = template.build(look);
    const theme = templateTheme(look, templateId);
    const { items, still } = sample(templateId, lang);
    const words: Word[] = WORDS[lang].map((text, i) => ({
      text,
      start: 0.2 + i * 0.55,
      end: 0.7 + i * 0.55,
    }));
    const groups = groupCaptions(words, style);
    const renderer = createBurnRenderer(ctx, w, h, groups, style, {
      smoothCuts: false,
      ...(template.cards ? { templateItems: items, templateTheme: theme } : {}),
      ...(template.stack
        ? {
            stackCaption: {
              posY: style.posY,
              size: style.size,
              color: style.color,
              font: theme.font,
            },
          }
        : {}),
    });
    const source = backdrop(w, h);
    const seg = { start: 0, end: 99 };
    let alive = true;
    let raf = 0;
    const paint = (time: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      renderer.paint(source, time, seg);
    };
    paint(still);
    void Promise.all([ensureCaptionFonts(style), loadTemplateFont(theme)]).then(() => {
      if (alive && !playing) paint(still);
    });
    if (playing) {
      const t0 = performance.now();
      const tick = (now: number) => {
        if (!alive) return;
        paint(((now - t0) / 1000) % LOOP);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [templateId, look, lang, playing]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="block aspect-[9/16] w-full"
      onPointerEnter={(e) => e.pointerType === "mouse" && setPlaying(true)}
      onPointerLeave={() => setPlaying(false)}
    />
  );
}
