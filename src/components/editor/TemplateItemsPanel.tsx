/**
 * Add and edit the cards and labels of a template (Podcast Cards): a big-word
 * card, the opening title, a name label and the end card.
 */
import { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  ImagePlus,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ColorSwatches } from "@/components/editor/ColorSwatches";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ITEM_DURATION,
  ITEM_LABELS,
  newItemId,
  type CardTone,
  type ItemColors,
  type LineAnim,
  type LineKey,
  type LineOffset,
  type TemplateItem,
  type TemplateItemKind,
} from "@/lib/template-items";
import { cn } from "@/lib/utils";

type Props = {
  items: TemplateItem[];
  onChange: (items: TemplateItem[]) => void;
  /** current playhead, seconds */
  now: () => number;
  duration: number;
  onSeek: (time: number) => void;
  /** asks the AI for a title, cards and an end card; unset when there are no captions yet */
  onSuggest?: (() => Promise<void>) | undefined;
  /** add buttons, by template */
  kinds: TemplateItemKind[];
  /** the card picked on the timeline: highlighted and scrolled into view */
  selectedId?: string | null | undefined;
  /** the lines of an item that can be timed one by one (cards: top, big, bottom) */
  lineKeysOf?: ((item: TemplateItem) => LineKey[]) | undefined;
  /** keep labels off the face: the switch and whether a face was found */
  face?:
    | {
        status: "idle" | "looking" | "found" | "none";
        on: boolean;
        onChange: (on: boolean) => void;
      }
    | undefined;
};

const LINE_LABELS: Record<LineKey, string> = {
  small: "บรรทัดบน",
  text: "คำใหญ่",
  foot: "บรรทัดล่าง",
};

const ANIMS: { value: LineAnim; label: string }[] = [
  { value: "auto", label: "ตามเทมเพลต" },
  { value: "none", label: "ไม่มี" },
  { value: "fade", label: "ค่อยๆ ขึ้น" },
  { value: "pop", label: "เด้ง" },
  { value: "up", label: "เลื่อนขึ้น" },
];

/** Seconds between lines for "one by one". */
const STAGGER = 0.5;

const TONES: { value: CardTone; label: string }[] = [
  { value: "light", label: "ขาว" },
  { value: "dark", label: "เข้ม" },
  { value: "accent", label: "สีเน้น" },
];

const POSITIONS: { value: "left" | "center" | "right"; label: string }[] = [
  { value: "left", label: "ซ้าย" },
  { value: "center", label: "กลาง" },
  { value: "right", label: "ขวา" },
];

/** Kinds drawn on a card, box or bubble (they get a background colour). */
const HAS_FILL: TemplateItemKind[] = [
  "card",
  "end",
  "bullets",
  "bar",
  "title",
  "price",
  "feature",
  "cta",
  "rank",
  "comment",
  "bubble",
  "tag",
  "tier",
  "screen",
];

const TIER_BG: Record<string, string> = {
  S: "#FF7F7F",
  A: "#FFBF7F",
  B: "#FFDF7F",
  C: "#FFFF7F",
  D: "#BFFF7F",
};

const COLOR_PARTS: { key: keyof ItemColors; label: string }[] = [
  { key: "text", label: "ตัวอักษร" },
  { key: "accent", label: "สีเน้น" },
  { key: "fill", label: "พื้นหลัง" },
];

const round = (v: number) => Math.round(v * 10) / 10;

function fresh(
  kind: TemplateItemKind,
  now: number,
  duration: number,
  items: TemplateItem[] = [],
): TemplateItem {
  const length = ITEM_DURATION[kind];
  const start =
    kind === "title" ? 0 : kind === "end" ? Math.max(0, duration - length) : Math.max(0, now);
  const base = { id: newItemId(), kind, start: round(start), end: round(start + length) };
  switch (kind) {
    case "card":
      return { ...base, text: "*คำสำคัญ*", tone: "light" };
    case "title":
      return { ...base, text: "หัวข้อคลิป *สั้นๆ*", small: "" };
    case "name":
      return { ...base, text: "ชื่อคนพูด", small: "ตำแหน่ง / เพจ" };
    case "end":
      return { ...base, text: "ติดตามได้ที่ *OneRun*", foot: "กดติดตามเพื่อไม่พลาดคลิปใหม่" };
    case "bullets":
      return { ...base, text: "ข้อแรก\nข้อสอง\nข้อสาม" };
    case "bar":
      return { ...base, text: "หัวข้อ *สั้นๆ*" };
    case "rank":
      return {
        ...base,
        num: nextRank(items),
        small: "ອັນດັບ",
        text: "ชื่ออันดับนี้",
        tone: "dark",
      };
    case "price":
      return { ...base, text: "99,000 ₭", small: "150,000 ₭", foot: "วันนี้เท่านั้น" };
    case "feature":
      return { ...base, text: "จุดเด่นข้อแรก\nจุดเด่นข้อสอง\nจุดเด่นข้อสาม" };
    case "cta":
      return { ...base, text: "ສັ່ງເລີຍ", foot: "ทักแชทได้เลย" };
    case "mix":
      return {
        ...base,
        small: "ทำแบบนี้",
        text: "ง่ายมาก",
        foot: "ลองดูเลย",
        pos: "right",
        lettering: "bold",
      };
    case "chapter":
      return { ...base, small: "chapter 1", text: "morning *routine*", foot: "" };
    case "head":
      return {
        ...base,
        num: String(items.filter((i) => i.kind === "head").length + 1),
        text: "หัวข้อ",
      };
    case "bubble":
      return { ...base, text: "พิมพ์คำพูดตรงนี้", pos: "left" };
    case "tag":
      return { ...base, small: "ເມນູ", text: "ชื่อเมนู" };
    case "tier":
      return { ...base, text: "ชื่อไอเทม", tier: nextTier(items) };
    case "place":
      return { ...base, text: "ชื่อสถานที่", small: "" };
    case "step":
      return {
        ...base,
        num: String(items.filter((i) => i.kind === "step").length + 1).padStart(2, "0"),
        text: "ทำขั้นนี้ก่อน",
      };
    case "review":
      return { ...base, text: "ชื่อร้าน / เมนู", num: "5", small: "฿99", foot: "" };
    case "screen":
      return { ...base, text: "ทำแบบนี้", mark: "check", foot: "" };
    case "comment":
      // the whole clip: the comment stays while the person answers
      return {
        ...base,
        start: 0,
        end: round(Math.max(length, duration)),
        text: "พิมพ์คอมเมนต์ที่จะตอบ *ตรงนี้*",
        small: "ชื่อคนคอมเมนต์",
      };
  }
}

/** Tier for a new item: the same as the last one added, S to start. */
function nextTier(items: TemplateItem[]): TemplateItem["tier"] {
  const last = [...items].reverse().find((i) => i.kind === "tier");
  return last?.tier ?? "S";
}

/** A screenshot shrunk to at most 1080px, as a WebP (or PNG) data URL. */
async function screenshotFromFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("เปิดรูปนี้ไม่ได้"));
      el.src = url;
    });
    const scale = Math.min(1, 1080 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL("image/webp", 0.82);
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Next rank down from the ones already added (5, 4, 3…), as a countdown. */
function nextRank(items: TemplateItem[]): string {
  const nums = items.filter((i) => i.kind === "rank").map((i) => Number(i.num) || 0);
  if (!nums.length) return "5";
  return String(Math.max(1, Math.min(...nums) - 1));
}

export function TemplateItemsPanel({
  items,
  onChange,
  now,
  duration,
  onSeek,
  onSuggest,
  kinds,
  selectedId,
  face,
  lineKeysOf,
}: Props) {
  const [thinking, setThinking] = useState(false);
  const picked = useRef<HTMLElement | null>(null);
  /** the item whose colour pickers are open */
  const [colorsOf, setColorsOf] = useState<string | null>(null);
  useEffect(() => {
    if (!selectedId) return;
    // picked on the video or the timeline: open its colours, ready to change
    setColorsOf(selectedId);
    requestAnimationFrame(() =>
      picked.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  }, [selectedId]);
  const setColor = (item: TemplateItem, key: keyof ItemColors, color: string | undefined) => {
    const colors: ItemColors = { ...item.colors, [key]: color };
    if (!color) delete colors[key];
    update(item.id, { colors: Object.keys(colors).length ? colors : undefined });
  };
  const update = (id: string, patch: Partial<TemplateItem>) =>
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  /** the item whose line timing is open */
  const [timingOf, setTimingOf] = useState<string | null>(null);
  /** Changes the timing of some lines, dropping what is back to the template's own. */
  const setLines = (item: TemplateItem, patches: Partial<Record<LineKey, Partial<LineOffset>>>) => {
    const parts: Partial<Record<LineKey, LineOffset>> = { ...item.parts };
    for (const [key, patch] of Object.entries(patches) as [LineKey, Partial<LineOffset>][]) {
      const next: LineOffset = { ...parts[key], ...patch };
      if (!next.delay) delete next.delay;
      if (!next.anim || next.anim === "auto") delete next.anim;
      if (Object.values(next).some((v) => v !== undefined)) parts[key] = next;
      else delete parts[key];
    }
    update(item.id, { parts: Object.keys(parts).length ? parts : undefined });
  };
  const sorted = [...items].sort((a, b) => a.start - b.start);

  return (
    <section className="space-y-3 rounded-md border border-border bg-secondary/30 p-3">
      <div>
        <p className="text-sm font-semibold">การ์ดและป้าย</p>
        <p className="text-xs text-muted-foreground">
          การ์ดคำใหญ่จะเพิ่มตรงเวลาที่หยุดคลิปไว้ · ใส่ *คำ* เพื่อให้เป็นสีเน้น ·
          หยุดคลิปแล้วลากป้ายบนจอเพื่อย้าย ลากมุมกรอบเพื่อย่อขยาย
        </p>
      </div>
      <Button
        type="button"
        className="w-full"
        disabled={!onSuggest || thinking}
        onClick={() => {
          if (!onSuggest) return;
          setThinking(true);
          void onSuggest().finally(() => setThinking(false));
        }}
      >
        {thinking ? <Loader2 className="animate-spin" /> : <Sparkles />}
        {thinking ? "AI กำลังคิดการ์ด…" : "ให้ AI ช่วยคิดหัวคลิปและการ์ด"}
      </Button>
      {!onSuggest && (
        <p className="text-xs text-muted-foreground">
          สร้างซับก่อน แล้ว AI จะเลือกคำสำคัญมาทำการ์ดให้
        </p>
      )}
      {face && (
        <label className="flex items-start gap-2 rounded-md border border-border bg-card p-2.5 text-xs">
          <input
            type="checkbox"
            checked={face.on}
            onChange={(e) => face.onChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          <span className="space-y-0.5">
            <span className="block font-semibold">หลบหน้าอัตโนมัติ</span>
            <span className="block text-muted-foreground">
              {!face.on
                ? "ปิดอยู่ ป้ายจะอยู่ตำแหน่งเดิมของเทมเพลต"
                : face.status === "looking"
                  ? "กำลังหาใบหน้าในคลิป…"
                  : face.status === "found"
                    ? "เจอใบหน้าแล้ว ป้ายและซับที่บังหน้าจะย้ายหลบเอง ชิ้นที่ลากเองจะอยู่ที่เดิม"
                    : face.status === "none"
                      ? "ไม่เจอใบหน้าในคลิปนี้ ป้ายอยู่ตำแหน่งเดิม"
                      : "จะหาใบหน้าเมื่อมีคลิป"}
            </span>
          </span>
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        {kinds.map((kind) => (
          <Button
            key={kind}
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onChange([...items, fresh(kind, now(), duration, items)])}
          >
            <Plus /> {ITEM_LABELS[kind]}
          </Button>
        ))}
      </div>

      {sorted.map((item) => (
        <article
          key={item.id}
          ref={item.id === selectedId ? picked : undefined}
          className={cn(
            "space-y-2 rounded-md border bg-card p-2.5",
            item.id === selectedId ? "border-pink-500 ring-2 ring-pink-500/30" : "border-border",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">{ITEM_LABELS[item.kind]}</span>
            <div className="flex gap-1">
              <Button
                type="button"
                size="icon"
                variant={colorsOf === item.id ? "secondary" : "ghost"}
                className="h-7 w-7"
                aria-label="เปลี่ยนสี"
                aria-expanded={colorsOf === item.id}
                title="เปลี่ยนสี"
                onClick={() => setColorsOf(colorsOf === item.id ? null : item.id)}
              >
                <Palette
                  style={
                    item.colors ? { color: item.colors.accent ?? item.colors.text } : undefined
                  }
                />
              </Button>
              {(lineKeysOf?.(item).length ?? 0) > 1 && (
                <Button
                  type="button"
                  size="icon"
                  variant={timingOf === item.id ? "secondary" : "ghost"}
                  className="h-7 w-7"
                  aria-label="จังหวะขึ้นของแต่ละบรรทัด"
                  aria-expanded={timingOf === item.id}
                  title="จังหวะขึ้นของแต่ละบรรทัด"
                  onClick={() => setTimingOf(timingOf === item.id ? null : item.id)}
                >
                  <Timer />
                </Button>
              )}
              {(item.dx !== undefined ||
                item.dy !== undefined ||
                (item.scale ?? 1) !== 1 ||
                !!item.parts) && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  aria-label="คืนตำแหน่งและขนาดเดิม (หลบหน้าอัตโนมัติ)"
                  title="คืนตำแหน่งและขนาดเดิม (หลบหน้าอัตโนมัติ)"
                  onClick={() =>
                    update(item.id, { dx: undefined, dy: undefined, scale: undefined })
                  }
                >
                  <RotateCcw />
                </Button>
              )}
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                aria-label="ไปที่เวลานี้"
                onClick={() => onSeek(item.start + 0.05)}
              >
                <Crosshair />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                aria-label={`ลบ${ITEM_LABELS[item.kind]}`}
                onClick={() => onChange(items.filter((i) => i.id !== item.id))}
              >
                <Trash2 />
              </Button>
            </div>
          </div>

          {item.kind === "rank" && (
            <div className="grid grid-cols-[4.5rem_1fr] gap-2">
              <Input
                value={item.num ?? ""}
                placeholder="เลข"
                aria-label="เลขอันดับ"
                onChange={(e) => update(item.id, { num: e.target.value.slice(0, 3) })}
                className="h-9 text-center text-base font-bold"
              />
              <Input
                value={item.small ?? ""}
                placeholder="คำบนเลข เช่น ອັນດັບ"
                onChange={(e) => update(item.id, { small: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          )}
          {(item.kind === "card" ||
            item.kind === "title" ||
            item.kind === "price" ||
            item.kind === "mix" ||
            item.kind === "chapter" ||
            item.kind === "tag" ||
            item.kind === "place" ||
            item.kind === "step" ||
            item.kind === "review" ||
            (item.kind === "screen" && !item.image)) && (
            <Input
              value={item.small ?? ""}
              placeholder={
                item.kind === "price"
                  ? "ราคาเดิม (ขีดฆ่า, ไม่ใส่ก็ได้)"
                  : item.kind === "review"
                    ? "ราคา เช่น ฿99 (ไม่ใส่ก็ได้)"
                    : item.kind === "place" || item.kind === "step"
                      ? "บรรทัดเล็กใต้ชื่อ (ไม่ใส่ก็ได้)"
                      : item.kind === "screen"
                        ? "ข้อความใหญ่แทนภาพ (ถ้ายังไม่มีรูป)"
                        : item.kind === "tag"
                          ? "คำบนป้าย เช่น ເມນູ"
                          : item.kind === "chapter"
                            ? "ป้ายเล็กด้านบน เช่น chapter 1 (ไม่ใส่ก็ได้)"
                            : "บรรทัดเล็กด้านบน (ไม่ใส่ก็ได้)"
              }
              onChange={(e) => update(item.id, { small: e.target.value })}
              className="h-8 text-xs"
            />
          )}
          {item.kind === "bullets" || item.kind === "feature" ? (
            <textarea
              value={item.text}
              rows={3}
              placeholder="หนึ่งบรรทัดต่อหนึ่งข้อ"
              onChange={(e) => update(item.id, { text: e.target.value })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-semibold"
            />
          ) : (
            <Input
              value={item.text}
              placeholder={
                item.kind === "name"
                  ? "ชื่อ"
                  : item.kind === "comment"
                    ? "คอมเมนต์"
                    : item.kind === "price"
                      ? "ราคา เช่น 99,000 ₭"
                      : item.kind === "cta"
                        ? "ข้อความบนปุ่ม"
                        : item.kind === "tier"
                          ? "ชื่อไอเทม หรืออีโมจิ"
                          : item.kind === "place"
                            ? "ชื่อสถานที่"
                            : item.kind === "review"
                              ? "ชื่อร้าน / เมนู"
                              : item.kind === "screen"
                                ? "ป้ายใต้ภาพ เช่น ทำแบบนี้"
                                : "ข้อความหลัก"
              }
              onChange={(e) => update(item.id, { text: e.target.value })}
              className="h-9 text-sm font-semibold"
            />
          )}
          {(item.kind === "name" || item.kind === "comment") && (
            <Input
              value={item.small ?? ""}
              placeholder={
                item.kind === "comment" ? "ชื่อคนคอมเมนต์" : "บรรทัดใต้ชื่อ (ไม่ใส่ก็ได้)"
              }
              onChange={(e) => update(item.id, { small: e.target.value })}
              className="h-8 text-xs"
            />
          )}
          {(item.kind === "card" ||
            item.kind === "end" ||
            item.kind === "price" ||
            item.kind === "cta" ||
            item.kind === "mix" ||
            item.kind === "chapter" ||
            item.kind === "review") && (
            <Input
              value={item.foot ?? ""}
              placeholder="บรรทัดเล็กด้านล่าง (ไม่ใส่ก็ได้)"
              onChange={(e) => update(item.id, { foot: e.target.value })}
              className="h-8 text-xs"
            />
          )}

          {item.kind === "head" && (
            <Input
              value={item.num ?? ""}
              placeholder="เลข"
              aria-label="เลขหัวข้อ"
              onChange={(e) => update(item.id, { num: e.target.value.slice(0, 3) })}
              className="h-8 w-20 text-center text-sm font-bold"
            />
          )}
          {item.kind === "bubble" && (
            <div className="flex gap-1">
              {POSITIONS.filter((p) => p.value !== "center").map((p) => (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={(item.pos ?? "left") === p.value}
                  onClick={() => update(item.id, { pos: p.value })}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs",
                    (item.pos ?? "left") === p.value
                      ? "border-primary bg-primary/10"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          {item.kind === "mix" && (
            <div className="flex flex-wrap gap-1">
              {POSITIONS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={(item.pos ?? "right") === p.value}
                  onClick={() => update(item.id, { pos: p.value })}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs",
                    (item.pos ?? "right") === p.value
                      ? "border-primary bg-primary/10"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {p.label}
                </button>
              ))}
              {(["bold", "script"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={(item.lettering ?? "bold") === l}
                  onClick={() => update(item.id, { lettering: l })}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs",
                    (item.lettering ?? "bold") === l
                      ? "border-primary bg-primary/10"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {l === "bold" ? "ตัวหนา" : "ตัวเอียง"}
                </button>
              ))}
            </div>
          )}
          {(item.kind === "card" || item.kind === "rank") && (
            <div className="flex gap-1" role="radiogroup" aria-label="สีพื้นการ์ด">
              {TONES.map((tone) => (
                <button
                  key={tone.value}
                  type="button"
                  role="radio"
                  aria-checked={
                    (item.tone ?? (item.kind === "rank" ? "dark" : "light")) === tone.value
                  }
                  onClick={() => update(item.id, { tone: tone.value })}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs",
                    (item.tone ?? (item.kind === "rank" ? "dark" : "light")) === tone.value
                      ? "border-primary bg-primary/10"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {tone.label}
                </button>
              ))}
            </div>
          )}

          {item.kind === "title" && kinds.includes("chapter") && (
            <div className="flex gap-1" role="radiogroup" aria-label="แบบหัวคลิป">
              {(
                [
                  ["sun", "☀️ พระอาทิตย์"],
                  ["bow", "🎀 โบว์"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={(item.deco ?? "sun") === value}
                  onClick={() => update(item.id, { deco: value })}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs",
                    (item.deco ?? "sun") === value
                      ? "border-primary bg-primary/10"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {item.kind === "review" && (
            <div className="flex gap-0.5" role="radiogroup" aria-label="จำนวนดาว">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={(Number(item.num) || 5) === n}
                  aria-label={`${n} ดาว`}
                  onClick={() => update(item.id, { num: String(n) })}
                  className={cn(
                    "text-xl leading-none",
                    n <= (Number(item.num) || 5) ? "text-amber-400" : "text-muted-foreground/40",
                  )}
                >
                  ★
                </button>
              ))}
            </div>
          )}
          {item.kind === "step" && (
            <Input
              value={item.num ?? ""}
              placeholder="เลขขั้น"
              aria-label="เลขขั้น"
              onChange={(e) => update(item.id, { num: e.target.value.slice(0, 3) })}
              className="h-8 w-20 text-center text-sm font-bold"
            />
          )}
          {item.kind === "tier" && (
            <div className="flex gap-1" role="radiogroup" aria-label="แถวอันดับ">
              {(["S", "A", "B", "C", "D"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={(item.tier ?? "S") === k}
                  onClick={() => update(item.id, { tier: k })}
                  className={cn(
                    "h-8 w-9 rounded-md border text-sm font-bold text-[#1D1B18]",
                    (item.tier ?? "S") === k ? "ring-2 ring-primary" : "opacity-60",
                  )}
                  style={{ background: TIER_BG[k] }}
                >
                  {k}
                </button>
              ))}
            </div>
          )}
          {item.kind === "screen" && (
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-border p-2 text-xs text-muted-foreground hover:border-primary/60">
                {item.image ? (
                  <img src={item.image} alt="" className="h-12 w-16 rounded object-cover" />
                ) : (
                  <ImagePlus className="h-5 w-5" />
                )}
                <span>{item.image ? "เปลี่ยนภาพหน้าจอ" : "เลือกภาพหน้าจอ (ขึ้นครึ่งบนของจอ)"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    void screenshotFromFile(file).then(
                      (image) => update(item.id, { image }),
                      (error: unknown) =>
                        toast.error(error instanceof Error ? error.message : "ใส่รูปไม่สำเร็จ"),
                    );
                  }}
                />
              </label>
              <div className="flex gap-1" role="radiogroup" aria-label="เครื่องหมาย">
                {(
                  [
                    [undefined, "ไม่มี"],
                    ["check", "✓ ถูก"],
                    ["x", "✕ ผิด"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={item.mark === value}
                    onClick={() => update(item.id, { mark: value })}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs",
                      item.mark === value
                        ? "border-primary bg-primary/10"
                        : "border-border text-muted-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Input
                value={item.foot ?? ""}
                placeholder="โน้ตลายมือสีแดง (ไม่ใส่ก็ได้)"
                onChange={(e) => update(item.id, { foot: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
          )}
          {colorsOf === item.id && (
            <div className="space-y-2.5 rounded-md border border-border bg-secondary/40 p-2">
              {COLOR_PARTS.filter(
                (part) => part.key !== "fill" || HAS_FILL.includes(item.kind),
              ).map((part) => (
                <div key={part.key} className="space-y-1">
                  <p className="text-[11px] text-muted-foreground">{part.label}</p>
                  <ColorSwatches
                    label={`สี${part.label}`}
                    value={item.colors?.[part.key]}
                    resetLabel="ตามเทมเพลต"
                    onChange={(color) => setColor(item, part.key, color)}
                  />
                </div>
              ))}
            </div>
          )}

          {timingOf === item.id && (lineKeysOf?.(item).length ?? 0) > 1 && (
            <LineTiming item={item} keys={lineKeysOf!(item)} onChange={setLines} />
          )}

          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-muted-foreground">เริ่ม (วินาที)</span>
              <Input
                type="number"
                step={0.1}
                min={0}
                value={item.start}
                onChange={(e) => {
                  const start = Math.max(0, Number(e.target.value) || 0);
                  update(item.id, { start, end: round(start + (item.end - item.start)) });
                }}
                className="h-8"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">ยาว (วินาที)</span>
              <Input
                type="number"
                step={0.1}
                min={0.3}
                value={round(item.end - item.start)}
                onChange={(e) =>
                  update(item.id, {
                    end: round(item.start + Math.max(0.3, Number(e.target.value) || 0.3)),
                  })
                }
                className="h-8"
              />
            </label>
          </div>
        </article>
      ))}
    </section>
  );
}

/** When each line of a card comes in, and how. */
function LineTiming({
  item,
  keys,
  onChange,
}: {
  item: TemplateItem;
  keys: LineKey[];
  onChange: (item: TemplateItem, patches: Partial<Record<LineKey, Partial<LineOffset>>>) => void;
}) {
  const longest = Math.max(0, round(item.end - item.start - 0.3));
  const all = (delayOf: (i: number) => number) =>
    onChange(
      item,
      Object.fromEntries(
        keys.map((key, i) => [key, { delay: Math.min(longest, round(delayOf(i))) }]),
      ),
    );
  return (
    <div className="space-y-2.5 rounded-md border border-border bg-secondary/40 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-muted-foreground">จังหวะข้อความ</span>
        <button
          type="button"
          onClick={() => all(() => 0)}
          className="rounded-full border border-border px-2.5 py-0.5 text-xs"
        >
          ขึ้นพร้อมกัน
        </button>
        <button
          type="button"
          onClick={() => all((i) => i * STAGGER)}
          className="rounded-full border border-border px-2.5 py-0.5 text-xs"
        >
          ทีละบรรทัด
        </button>
      </div>
      {keys.map((key) => {
        const part = item.parts?.[key];
        const delay = part?.delay ?? 0;
        const anim = part?.anim ?? "auto";
        return (
          <div key={key} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium">{LINE_LABELS[key]}</span>
              <span className="tabular-nums text-muted-foreground">
                ขึ้นหลังเริ่ม {delay.toFixed(1)} วิ
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={longest}
              step={0.1}
              value={Math.min(delay, longest)}
              aria-label={`${LINE_LABELS[key]}: ขึ้นหลังเริ่มกี่วินาที`}
              onChange={(e) => onChange(item, { [key]: { delay: Number(e.target.value) } })}
              className="w-full accent-primary"
            />
            <div className="flex flex-wrap gap-1">
              {ANIMS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={anim === value}
                  onClick={() => onChange(item, { [key]: { anim: value } })}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[11px]",
                    anim === value
                      ? "border-primary bg-primary/10"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
