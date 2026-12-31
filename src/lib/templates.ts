/**
 * Templates from Alinggg's Edit Center (the local editing app), as OneRun
 * caption styles: each template is a caption look, and each colour set
 * ("look") recolours its accent. They use only CaptionStyle fields, so the
 * preview and the export draw them the same way as every other style.
 *
 * Edit Center sizes are pixels on a 1080x1920 frame; OneRun sizes are % of
 * the video height (px / 19.2).
 */
import { baseStyle, type CaptionStyle } from "./captions";
import type { TemplateItemKind, TemplateTheme } from "./template-items";

export type TemplateLook = {
  id: string;
  name: string;
  /** keyword / highlight colour */
  accent: string;
  /** caption text colour */
  text: string;
  /** dark text on light boxes */
  ink: string;
};

/** The six colour sets; Butter v7 is the approved one. */
export const templateLooks: TemplateLook[] = [
  { id: "butter", name: "Butter v7", accent: "#FFE27A", text: "#FFFFFF", ink: "#1D1B18" },
  { id: "peach", name: "Soft Peach", accent: "#FFC9A8", text: "#FFFFFF", ink: "#1D1B18" },
  { id: "sky", name: "Sky", accent: "#B5E2FF", text: "#FFFFFF", ink: "#1D1B18" },
  { id: "cream", name: "Cream", accent: "#FFF6DC", text: "#FFF9EE", ink: "#1D1B18" },
  { id: "matcha", name: "Matcha", accent: "#CDEBB0", text: "#FFFFFF", ink: "#1D1B18" },
  { id: "navy-pink", name: "Navy Pink", accent: "#FF3D8B", text: "#FFFFFF", ink: "#0F1B3D" },
];

const PB = "'PB Champasak', 'Noto Sans Lao', sans-serif";

/** Edit Center's caption base: PB Champasak bold, soft shadow, three words. */
const ecBase: CaptionStyle = {
  ...baseStyle,
  fontFamily: PB,
  fontWeight: 700,
  size: 3.6,
  color: "#FFFFFF",
  stroke: "none",
  shadow: "small",
  shadowColor: "#000000",
  highlight: "none",
  posX: 50,
  posY: 73,
  captionMode: "fixed",
  wordsPerGroup: 3,
  wordsPerLine: 0,
  textAlign: "center",
  animation: "fade",
  animationSpeed: 1,
  plate: false,
  lineGap: 0.08,
  lineStyles: {},
};

export type Template = {
  id: string;
  name: string;
  /** what it suits, shown under the name */
  use: string;
  build: (look: TemplateLook) => CaptionStyle;
  /** has cards and labels (src/lib/template-items.ts), not only a caption look */
  cards?: boolean;
  /** captions drawn word by word in a big/small stack (drawStackCaption) */
  stack?: boolean;
};

const style =
  (id: string, name: string, patch: (look: TemplateLook) => Partial<CaptionStyle>) =>
  (look: TemplateLook): CaptionStyle => ({
    ...ecBase,
    id: `tpl-${id}-${look.id}`,
    name: `${name} · ${look.name}`,
    color: look.text,
    ...patch(look),
  });

export const templates: Template[] = [
  {
    id: "podcast",
    name: "Podcast Cards",
    use: "คุยหน้ากล้อง + การ์ดคำใหญ่เต็มจอ",
    cards: true,
    build: style("podcast", "Podcast Cards", (look) => ({
      size: 4,
      posY: 75,
      animation: "pop",
      highlight: "color",
      highlightColor: look.accent,
    })),
  },
  {
    id: "stack",
    name: "Podcast Stack",
    use: "พอดแคสต์ ซับคำใหญ่สลับเล็ก ขึ้นทีละคำ",
    cards: true,
    stack: true,
    build: style("stack", "Podcast Stack", () => ({
      // the look of the stack itself is drawn by drawStackCaption; these
      // fields place it and size its small words
      size: 3.4,
      posY: 56,
      animation: "none",
      textAlign: "left",
    })),
  },
  {
    id: "reply",
    name: "Reply Comment",
    use: "ตอบคอมเมนต์ กล่องคอมเมนต์ค้างบนจอ + การ์ดคำเน้น",
    cards: true,
    build: style("reply", "Reply Comment", (look) => ({
      size: 3.9,
      posY: 75,
      animation: "pop",
      highlight: "color",
      highlightColor: look.accent,
    })),
  },
  {
    id: "top5",
    name: "Top 5",
    use: "นับถอยหลังอันดับ การ์ดเลขใหญ่ + ป้ายอันดับมุมจอ",
    cards: true,
    build: style("top5", "Top 5", (look) => ({
      size: 3.9,
      posY: 75,
      animation: "pop",
      highlight: "color",
      highlightColor: look.accent,
    })),
  },
  {
    id: "sell",
    name: "Sell & Review",
    use: "ขายของ/รีวิว ป้ายราคา จุดเด่น ✓ ปุ่มสั่งซื้อ",
    cards: true,
    build: style("sell", "Sell & Review", (look) => ({
      size: 3.9,
      posY: 77,
      animation: "pop",
      highlight: "color",
      highlightColor: look.accent,
    })),
  },
  {
    id: "glow",
    name: "Pink Pop",
    use: "พูดหน้ากล้อง ซับทีละคำ + คำใหญ่สีชมพูข้างตัว",
    cards: true,
    build: style("glow", "Pink Pop", () => ({
      // one white word at a time, at chest height
      size: 4.7,
      posY: 57,
      shadow: "medium",
      captionMode: "word",
      wordsPerGroup: 1,
      animation: "pop",
    })),
  },
  {
    id: "diary",
    name: "Daily Diary",
    use: "vlog ไดอารี่ สาย Pinterest ซับบางสีครีม ตัวเขียนน่ารัก",
    cards: true,
    build: style("diary", "Daily Diary", () => ({
      // thin cream captions in the top third
      fontWeight: 400,
      size: 2.7,
      posY: 27,
      color: "#F6EEC8",
      shadow: "small",
      animation: "fade",
    })),
  },
  {
    id: "tierlist",
    name: "Tier List",
    use: "จัดอันดับ S–D คนพูดด้านบน กระดานจัดอันดับด้านล่าง",
    cards: true,
    build: style("tierlist", "Tier List", (look) => ({
      // captions sit at the bottom of the video, above the board
      size: 3,
      posY: 38,
      animation: "pop",
      highlight: "color",
      highlightColor: look.accent,
    })),
  },
  {
    id: "tutorial",
    name: "Split Tutorial",
    use: "สอน/ทิปส์ ภาพหน้าจอครึ่งบน คนพูดครึ่งล่าง ✓ / ✕",
    cards: true,
    build: style("tutorial", "Split Tutorial", (look) => ({
      size: 3.3,
      posY: 77,
      animation: "pop",
      highlight: "color",
      highlightColor: look.accent,
    })),
  },
  {
    id: "editorial",
    name: "Editorial Blue",
    use: "วิดีโอในกรอบกล้อง การ์ดตัวหนังสือฟ้า/ขาว ขึ้นทีละคำ",
    cards: true,
    build: style("editorial", "Editorial Blue", () => ({
      // at the bottom of the camera frame
      size: 2.7,
      posY: 67,
      shadow: "medium",
      animation: "fade",
    })),
  },
  {
    id: "vlog",
    name: "Vlog Minimal",
    use: "วล็อก ภาพเต็มจอ (สไตล์ v7)",
    cards: true,
    build: style("vlog", "Vlog Minimal", () => ({ posY: 73, animation: "fade" })),
  },
  {
    id: "travel",
    name: "Travel Diary",
    use: "เที่ยว / ซีรีส์ EP",
    cards: true,
    build: style("travel", "Travel Diary", (look) => ({
      posY: 77,
      animation: "pop",
      // the word being said takes the accent colour, as Edit Center's karaoke word
      highlight: "color",
      highlightColor: look.accent,
    })),
  },
  {
    id: "kinetic",
    name: "Talk Kinetic",
    use: "พูดหน้ากล้อง / คลิปสอน",
    cards: true,
    build: style("kinetic", "Talk Kinetic", (look) => ({
      size: 4,
      posY: 66,
      // only the word being said takes the accent colour and lifts
      // (karaoke styles would keep every word already said coloured)
      animation: "bounce",
      highlight: "color",
      highlightColor: look.accent,
    })),
  },
  {
    id: "story",
    name: "Story Box",
    use: "เล่าเรื่อง / ชิลๆ คุยกัน",
    cards: true,
    build: style("story", "Story Box", (look) => ({
      posY: 70,
      color: look.ink,
      shadow: "none",
      plate: true,
      plateColor: "#FFFFFF",
      plateOpacity: 1,
      plateRadius: 0.3,
      highlight: "box",
      highlightColor: look.accent,
      highlightTextColor: look.ink,
      animation: "pop",
    })),
  },
  {
    id: "steps",
    name: "Steps",
    use: "How-to / ทำทีละขั้น",
    cards: true,
    build: style("steps", "Steps", (look) => ({
      size: 3.3,
      posY: 77,
      textAlign: "left",
      highlight: "color",
      highlightColor: look.accent,
      animation: "slideUp",
    })),
  },
  {
    id: "review",
    name: "Food Review",
    use: "รีวิวร้าน / ของกิน",
    cards: true,
    build: style("review", "Food Review", (look) => ({
      posY: 74,
      highlight: "box",
      highlightColor: look.accent,
      highlightTextColor: "#2A2418",
      animation: "pop",
    })),
  },
  {
    id: "explain",
    name: "Explainer",
    use: "สอน / อธิบาย การ์ดขาว/กรม + หัวข้อย่อย",
    cards: true,
    build: style("explain", "Explainer", (look) => {
      // Explainer keeps its own yellow unless another colour set is picked.
      const accent = look.id === "butter" ? "#F2F542" : look.accent;
      return {
        size: 3.4,
        posY: 58,
        shadow: "medium",
        splitLines: 2,
        captionMode: "fixed",
        wordsPerGroup: 4,
        lineGap: 0,
        animation: "pop",
        lineStyles: {
          0: { scale: 0.75, italic: true },
          1: { color: accent, scale: 1.55, bold: true },
        },
      };
    }),
  },
];

export const templateById = (id: string) => templates.find((t) => t.id === id);
export const lookById = (id: string) => templateLooks.find((l) => l.id === id) ?? templateLooks[0]!;

/** Which template and colour set a style came from (null when it is not a template). */
export function templateOf(
  style: Pick<CaptionStyle, "id">,
): { template: string; look: string } | null {
  const match = /^tpl-([a-z]+)-([a-z-]+)$/.exec(style.id);
  if (!match || !templateById(match[1]!)) return null;
  return { template: match[1]!, look: match[2]! };
}

/** Colours and font of the cards and labels, from a colour set and template. */
export function templateTheme(look: TemplateLook, templateId = "podcast"): TemplateTheme {
  if (templateId === "editorial") {
    // its own blue unless another colour set is picked
    const accent = look.id === "butter" ? "#2A8CEB" : look.id === "cream" ? "#1D1B18" : look.accent;
    return {
      accent,
      ink: accent,
      light: "#F8F8F7",
      dark: "#0B0B0C",
      font: PB,
      variant: "editorial",
    };
  }
  if (
    templateId === "vlog" ||
    templateId === "travel" ||
    templateId === "kinetic" ||
    templateId === "story" ||
    templateId === "steps" ||
    templateId === "review"
  ) {
    return {
      accent: look.accent,
      ink: look.ink,
      light: "#ECEBE7",
      dark: "#121212",
      font: PB,
      variant: templateId,
    };
  }
  if (templateId === "tierlist" || templateId === "tutorial") {
    return {
      accent: look.accent,
      ink: look.ink,
      light: "#ECEBE7",
      dark: "#121212",
      font: PB,
      variant: templateId,
    };
  }
  if (templateId === "diary") {
    return {
      accent: look.accent,
      ink: look.ink,
      light: "#ECEBE7",
      dark: "#121212",
      font: PB,
      variant: "diary",
    };
  }
  if (templateId === "glow") {
    // Pink Pop keeps its pink unless another colour set is picked
    return {
      accent: look.id === "butter" ? "#F43FD3" : look.accent,
      ink: look.ink,
      light: "#ECEBE7",
      dark: "#121212",
      font: PB,
    };
  }
  if (templateId === "explain") {
    // white and navy cards; its own yellow unless another colour set is picked
    return {
      accent: look.id === "butter" ? "#F2F542" : look.accent,
      ink: "#0E1B3D",
      light: "#FFFFFF",
      dark: "#0E1B3D",
      font: PB,
      variant: "explain",
    };
  }
  return {
    accent: look.accent,
    ink: look.ink,
    light: "#ECEBE7",
    dark: look.id === "navy-pink" ? "#0F1B3D" : "#121212",
    font: PB,
  };
}

/** The cards and labels each template offers, in the order of its add buttons. */
export const TEMPLATE_KINDS: Record<string, TemplateItemKind[]> = {
  podcast: ["card", "title", "name", "end"],
  explain: ["card", "bullets", "bar", "title", "end"],
  stack: ["card", "title", "name", "end"],
  reply: ["comment", "card", "title", "end"],
  top5: ["rank", "card", "title", "end"],
  sell: ["price", "feature", "cta", "card", "title", "end"],
  glow: ["mix", "card", "title", "end"],
  diary: ["chapter", "head", "bubble", "tag", "title", "end"],
  tierlist: ["tier", "title", "end"],
  tutorial: ["screen", "card", "title", "end"],
  editorial: ["card", "title", "end"],
  vlog: ["title", "place", "end"],
  travel: ["place", "title", "end"],
  kinetic: ["title", "place", "end"],
  story: ["title", "place", "end"],
  steps: ["step", "title", "end"],
  review: ["review", "place", "title", "end"],
};
