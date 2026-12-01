/**
 * A phone-shaped sample of a template: sample captions plus the template's own
 * cards and labels, drawn by the export renderer (burn-render), so the sample
 * is what the video will look like. A still frame; on hover it plays.
 */
import { useEffect, useRef, useState } from "react";
import { groupCaptions, type Word } from "@/lib/captions";
import { createBurnRenderer, ensureCaptionFonts } from "@/lib/media/burn-render";
import { loadTemplateFont, type TemplateItem } from "@/lib/template-items";
import { templateById, templates, templateTheme, type TemplateLook } from "@/lib/templates";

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
    case "vlog":
      return {
        items: [
          item("title", 0, 2.6, { small: "DAY 12", text: t.title }),
          item("place", 3, LOOP, { text: "Vientiane" }),
        ],
        still: 1.6,
      };
    case "travel":
      return {
        items: [
          item("place", 0, 2.8, { text: "Luang Prabang", small: "EP.3" }),
          item("title", 3, LOOP, { small: "EP.3", text: "Vang *Vieng*" }),
        ],
        still: 1.6,
      };
    case "kinetic":
      return {
        items: [
          item("title", 0, 3, { text: t.title }),
          item("place", 3.2, LOOP, { text: "OneRun" }),
        ],
        still: 1.6,
      };
    case "story":
      return {
        items: [
          item("title", 0, 3, { text: t.comment }),
          item("place", 3.2, LOOP, { text: "Bangkok" }),
        ],
        still: 1.6,
      };
    case "steps":
      return {
        items: [
          item("step", 0, 2.8, { num: "01", text: t.bullets.split("\n")[0]! }),
          item("step", 3, LOOP, { num: "02", text: t.bullets.split("\n")[1]! }),
        ],
        still: 1.6,
      };
    case "review":
      return {
        items: [item("review", 0, LOOP, { text: t.rank, num: "4", small: t.price })],
        still: 1.8,
      };
    default:
      return { items: [], still: 1.4 };
  }
}

/** A soft studio backdrop with a person's outline, so labels read as on a real clip. */
type Hair = "bob" | "long" | "bun" | "short" | "curly" | "cap" | "pony";
type Person = {
  room: [string, string];
  skin: string;
  hair: string;
  style: Hair;
  shirt: string;
  glasses?: boolean;
  earrings?: string;
};

/** OneRun's own cast for the samples: one per template, all different. */
const CAST: Person[] = [
  {
    room: ["#F3D9C4", "#C98F7A"],
    skin: "#F1C7A5",
    hair: "#2B1D17",
    style: "bob",
    shirt: "#B5654A",
    earrings: "#F2C14E",
  },
  {
    room: ["#CFE3F2", "#6F8FB0"],
    skin: "#D9A47F",
    hair: "#141414",
    style: "short",
    shirt: "#2F3B52",
    glasses: true,
  },
  {
    room: ["#F6E1EA", "#B9879E"],
    skin: "#F4D0B5",
    hair: "#6B3E26",
    style: "long",
    shirt: "#E86A92",
  },
  {
    room: ["#E5EDD9", "#7E9873"],
    skin: "#B97E5C",
    hair: "#1E1410",
    style: "curly",
    shirt: "#F2E6C9",
  },
  {
    room: ["#FFF0CC", "#D9A441"],
    skin: "#EDC09B",
    hair: "#3A2418",
    style: "bun",
    shirt: "#3D7BD9",
    glasses: true,
  },
  {
    room: ["#E7E1F7", "#8C7BC2"],
    skin: "#C9926D",
    hair: "#191919",
    style: "cap",
    shirt: "#111111",
  },
  {
    room: ["#8FBFB8", "#2F6B64"],
    skin: "#F0C9A8",
    hair: "#B0713F",
    style: "pony",
    shirt: "#FFD25E",
    earrings: "#FFFFFF",
  },
  {
    room: ["#F5E3D3", "#A7775A"],
    skin: "#8E5B3E",
    hair: "#0F0B09",
    style: "short",
    shirt: "#C8553D",
  },
];

/** A flat illustrated person in a soft room, filling a 9:16 canvas. */
function drawPerson(ctx: CanvasRenderingContext2D, w: number, h: number, p: Person) {
  const cx = w / 2;
  const bg = ctx.createLinearGradient(0, 0, w * 0.3, h);
  bg.addColorStop(0, p.room[0]);
  bg.addColorStop(1, p.room[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // a window light and a shelf line, softly
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.roundRect(w * 0.62, h * 0.08, w * 0.3, h * 0.22, w * 0.03);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.06)";
  ctx.fillRect(0, h * 0.36, w * 0.3, h * 0.008);
  const headY = h * 0.42;
  const rx = w * 0.135;
  const ry = h * 0.098;
  // hair behind the head
  ctx.fillStyle = p.hair;
  if (p.style === "long") {
    ctx.beginPath();
    ctx.roundRect(cx - rx * 1.25, headY - ry * 0.9, rx * 2.5, ry * 2.6, rx);
    ctx.fill();
  } else if (p.style === "bob") {
    ctx.beginPath();
    ctx.roundRect(cx - rx * 1.22, headY - ry * 1.05, rx * 2.44, ry * 1.95, [
      rx,
      rx,
      rx * 0.35,
      rx * 0.35,
    ]);
    ctx.fill();
  } else if (p.style === "pony") {
    ctx.beginPath();
    ctx.ellipse(cx + rx * 1.15, headY + ry * 0.2, rx * 0.35, ry * 0.9, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // body
  ctx.fillStyle = p.skin;
  ctx.fillRect(cx - rx * 0.42, headY + ry * 0.6, rx * 0.84, ry * 0.9);
  ctx.fillStyle = p.shirt;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.44, h);
  ctx.bezierCurveTo(cx - w * 0.44, h * 0.66, cx - w * 0.3, h * 0.6, cx - rx * 0.5, h * 0.6);
  ctx.lineTo(cx + rx * 0.5, h * 0.6);
  ctx.bezierCurveTo(cx + w * 0.3, h * 0.6, cx + w * 0.44, h * 0.66, cx + w * 0.44, h);
  ctx.closePath();
  ctx.fill();
  // collar
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.5, h * 0.6);
  ctx.lineTo(cx, h * 0.645);
  ctx.lineTo(cx + rx * 0.5, h * 0.6);
  ctx.fill();
  // head
  ctx.beginPath();
  ctx.ellipse(cx, headY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  // face: eyes, blush, smile
  ctx.fillStyle = "#2A1E1A";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + s * rx * 0.38, headY + ry * 0.05, rx * 0.07, ry * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(240,120,120,0.28)";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + s * rx * 0.55, headY + ry * 0.32, rx * 0.15, ry * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#2A1E1A";
  ctx.lineWidth = w * 0.007;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, headY + ry * 0.3, rx * 0.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  if (p.glasses) {
    ctx.lineWidth = w * 0.008;
    ctx.strokeStyle = "#1B1B1B";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * rx * 0.38, headY + ry * 0.05, rx * 0.24, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.14, headY + ry * 0.03);
    ctx.lineTo(cx + rx * 0.14, headY + ry * 0.03);
    ctx.stroke();
  }
  if (p.earrings) {
    ctx.fillStyle = p.earrings;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * rx * 0.98, headY + ry * 0.45, rx * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // hair on top
  ctx.fillStyle = p.hair;
  if (p.style === "curly") {
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (1.05 + (i / 10) * 0.9);
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(a) * rx * 1.02,
        headY - ry * 0.2 + Math.sin(a) * ry * 0.95,
        rx * 0.32,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  } else if (p.style === "cap") {
    ctx.beginPath();
    ctx.ellipse(cx, headY - ry * 0.45, rx * 1.08, ry * 0.72, 0, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + rx * 0.55, headY - ry * 0.45, rx * 0.85, ry * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(cx, headY - ry * 0.75, rx * 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, headY - ry * 0.42, rx * 1.06, ry * 0.68, 0, Math.PI, 0);
    ctx.fill();
    // a side-swept fringe
    ctx.beginPath();
    ctx.moveTo(cx - rx * 1.02, headY - ry * 0.35);
    ctx.quadraticCurveTo(cx - rx * 0.2, headY - ry * 0.05, cx + rx * 0.9, headY - ry * 0.5);
    ctx.lineTo(cx + rx * 1.02, headY - ry * 0.42);
    ctx.lineTo(cx - rx * 1.02, headY - ry * 0.42);
    ctx.fill();
    if (p.style === "bun") {
      ctx.beginPath();
      ctx.arc(cx, headY - ry * 1.2, rx * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * The picture behind the sample: a frame of the person's own clip, cover-cropped
 * to 9:16; without a clip, one of OneRun's illustrated people.
 */
function backdrop(
  w: number,
  h: number,
  frame: CanvasImageSource | null | undefined,
  cast: number,
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  if (frame && "width" in frame && Number(frame.width) > 0) {
    const fw = Number(frame.width);
    const fh = Number(frame.height);
    const s = Math.max(w / fw, h / fh);
    ctx.drawImage(frame, (w - fw * s) / 2, (h - fh * s) / 2, fw * s, fh * s);
    return c;
  }
  drawPerson(ctx, w, h, CAST[cast % CAST.length]!);
  return c;
}

type Props = {
  templateId: string;
  look: TemplateLook;
  language?: string | undefined;
  /** a frame of the clip being edited, shown behind the sample */
  frame?: CanvasImageSource | null | undefined;
};

export function TemplatePreview({ templateId, look, language, frame }: Props) {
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
    const order = templates.findIndex((t) => t.id === templateId);
    const source = backdrop(w, h, frame, Math.max(0, order));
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
  }, [templateId, look, lang, playing, frame]);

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
