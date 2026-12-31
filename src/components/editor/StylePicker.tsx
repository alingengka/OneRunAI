import { useState } from "react";
import { Save, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  animationModes,
  captionModeOf,
  animationOptions,
  sampleTextForLanguage,
  stylePresets,
  type CaptionAnimation,
  type CaptionStyle,
} from "@/lib/captions";
import { loadCustomStyles, removeCustomStyle, saveCustomStyle } from "@/lib/style-library";
import { lookById, templateLooks, templateOf, templates } from "@/lib/templates";
import { TemplatePreview } from "./TemplatePreview";
import { cn } from "@/lib/utils";

type Mode = "templates" | "fixed" | "animation" | "mine";
type WordMode = "word" | "sentence";

type Props = {
  activeId: string;
  activeStyle: CaptionStyle;
  onSelect: (style: CaptionStyle) => void;
  onChange: (patch: Partial<CaptionStyle>) => void;
  language?: string;
  /** the Template menu: only the templates, no style tabs */
  templatesOnly?: boolean;
  /** a frame of the clip, behind the template samples */
  sampleFrame?: CanvasImageSource | null | undefined;
};

const strokeWidth = { none: 0, small: 1, medium: 2, large: 3 } as const;

/** Two-line sample for podcast-style presets: a short lead-in, then the key words. */
const TWO_LINE_SAMPLE: Record<string, [string, string]> = {
  lo: ["ຂໍແຄ່", "ຫາເງິນ"],
  th: ["ขอแค่", "ทำเงิน"],
  en: ["Microsoft", "Success"],
};

function PresetPreview({
  preset,
  text,
  language,
}: {
  preset: CaptionStyle;
  text: string;
  language?: string | undefined;
}) {
  const shadow = strokeWidth[preset.shadow];

  if (preset.splitLines === 2) {
    const [lead, key] = TWO_LINE_SAMPLE[language ?? "th"] ?? TWO_LINE_SAMPLE["th"]!;
    const second = preset.lineStyles?.[1];
    return (
      <span
        className="flex w-full flex-col items-start px-4 text-left font-bold leading-tight"
        style={{
          fontFamily: preset.fontFamily,
          textShadow: "0 2px 6px rgba(0,0,0,0.85)",
        }}
      >
        <span className="text-lg text-white">{lead}</span>
        <span
          style={{
            color: second?.color ?? preset.color,
            fontSize: `${1.125 * (second?.scale ?? 1)}rem`,
            fontWeight: 900,
          }}
        >
          {key}
        </span>
      </span>
    );
  }

  if (preset.plate) {
    return (
      <span
        className="w-4/5 truncate rounded-sm px-2 py-0.5 text-left text-lg font-bold"
        style={{
          background: preset.plateColor,
          color: preset.color,
          fontFamily: preset.fontFamily,
        }}
      >
        {text}
      </span>
    );
  }

  return (
    <span
      className="max-w-full truncate px-2 text-xl"
      style={{
        fontFamily: preset.fontFamily,
        fontWeight: preset.fontWeight,
        color: "var(--preview-foreground)",
        background: preset.highlight === "box" ? preset.highlightColor : undefined,
        borderRadius: preset.highlight === "box" ? 4 : undefined,
        textTransform: preset.uppercase ? "uppercase" : "none",
        textShadow: shadow
          ? `0 ${Math.min(shadow, 1)}px ${Math.min(shadow * 2, 2)}px ${preset.shadowColor}`
          : undefined,
        transform: preset.italic ? "skewX(-12deg)" : undefined,
      }}
    >
      {text}
    </span>
  );
}

/** การ์ดอนิเมชัน: เล่นตัวอย่างจริงวนอัตโนมัติด้วยข้อความตามภาษาที่เลือก */
function AnimationCard({
  value,
  label,
  text,
  active,
  fontFamily,
  onSelect,
}: {
  value: CaptionAnimation;
  label: string;
  text: string;
  active: boolean;
  fontFamily: string;
  onSelect: () => void;
}) {
  return (
    <article className="min-w-0">
      <button
        type="button"
        onClick={onSelect}
        aria-label={`ใช้อนิเมชัน ${label}`}
        aria-pressed={active}
        className={cn(
          "flex aspect-[1.75/1] w-full min-h-24 items-center justify-center overflow-hidden rounded-md border bg-preview px-2 text-preview-foreground transition-colors",
          active
            ? "border-primary ring-2 ring-primary/30"
            : "border-border hover:border-primary/50",
        )}
      >
        <span
          className={cn(
            "cap-demo max-w-full truncate text-xl font-bold text-preview-foreground",
            `cap-demo-${value}`,
          )}
          style={{ fontFamily }}
        >
          {text}
        </span>
      </button>
      <p className="mt-2 truncate text-sm font-semibold text-foreground">{label}</p>
    </article>
  );
}

export function StylePicker({
  activeId,
  activeStyle,
  onSelect,
  onChange,
  language,
  templatesOnly,
  sampleFrame,
}: Props) {
  const fromTemplate = templateOf(activeStyle);
  const [pickedMode, setMode] = useState<Mode>("fixed");
  // templates have their own menu; the Style menu keeps the plain styles
  const mode: Mode = templatesOnly ? "templates" : pickedMode;
  const [lookId, setLookId] = useState(fromTemplate?.look ?? templateLooks[0]!.id);
  const look = lookById(lookId);
  const pickLook = (id: string) => {
    setLookId(id);
    // recolour the template in use, keeping where and how big the person put it
    const template = fromTemplate && templates.find((t) => t.id === fromTemplate.template);
    if (template) {
      onSelect({ ...template.build(lookById(id)), posY: activeStyle.posY, size: activeStyle.size });
    }
  };
  const [wordMode, setWordMode] = useState<WordMode>(
    captionModeOf(activeStyle) === "word" ? "word" : "sentence",
  );
  const sampleText = sampleTextForLanguage(language);
  const [customStyles, setCustomStyles] = useState<CaptionStyle[]>(() =>
    typeof window === "undefined" ? [] : loadCustomStyles(),
  );
  const presets = mode === "fixed" ? stylePresets : customStyles;
  const animations = animationOptions.filter(
    (option) => option.value !== "none" && animationModes[option.value].includes(wordMode),
  );

  return (
    <div className="space-y-5 pb-3">
      {!templatesOnly && (
        <div
          className="grid grid-cols-3 border-b border-border"
          role="tablist"
          aria-label="หมวดสไตล์"
        >
          {(
            [
              ["fixed", "สไตล์คงที่"],
              ["animation", "อนิเมชัน"],
              ["mine", "ของฉัน"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              variant="ghost"
              onClick={() => setMode(key)}
              className={cn(
                "relative h-11 rounded-none px-2 text-xs text-muted-foreground shadow-none sm:text-sm",
                mode === key &&
                  "text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-primary",
              )}
            >
              {label}
            </Button>
          ))}
        </div>
      )}

      {mode === "animation" && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-secondary/50 p-2.5">
          <p className="text-xs text-muted-foreground">รูปแบบการขึ้นคำ</p>
          <div
            className="flex rounded-md bg-background p-0.5"
            role="tablist"
            aria-label="รูปแบบการขึ้นคำ"
          >
            <Button
              type="button"
              role="tab"
              size="sm"
              aria-selected={wordMode === "word"}
              variant={wordMode === "word" ? "secondary" : "ghost"}
              onClick={() => {
                setWordMode("word");
                onChange({ captionMode: "word" });
              }}
              className="h-7"
            >
              ทีละคำ
            </Button>
            <Button
              type="button"
              role="tab"
              size="sm"
              aria-selected={wordMode === "sentence"}
              variant={wordMode === "sentence" ? "secondary" : "ghost"}
              onClick={() => {
                setWordMode("sentence");
                onChange({ captionMode: "sentence" });
              }}
              className="h-7"
            >
              ทั้งประโยค
            </Button>
          </div>
        </div>
      )}

      {mode === "animation" && (
        <div className="grid grid-cols-2 gap-3">
          {animations.map((option) => (
            <AnimationCard
              key={option.value}
              value={option.value}
              label={option.label}
              text={sampleText}
              fontFamily={activeStyle.fontFamily}
              active={activeStyle.animation === option.value}
              onSelect={() => onChange({ animation: option.value })}
            />
          ))}
        </div>
      )}

      {mode === "templates" && (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs text-muted-foreground">ชุดสี</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="ชุดสีเทมเพลต">
              {templateLooks.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={lookId === option.id}
                  onClick={() => pickLook(option.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                    lookId === option.id
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border text-muted-foreground hover:border-primary/50",
                  )}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20"
                    style={{ background: option.accent }}
                  />
                  {option.name}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {templates.map((template) => {
              const active = fromTemplate?.template === template.id;
              return (
                <article key={template.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelect(template.build(look))}
                    aria-label={`ใช้เทมเพลต ${template.name}`}
                    aria-pressed={active}
                    title={template.use}
                    className={cn(
                      "block w-full overflow-hidden rounded-lg border bg-preview transition-colors",
                      active
                        ? "border-primary ring-2 ring-primary/40"
                        : "border-border hover:border-primary/50",
                    )}
                  >
                    <TemplatePreview
                      templateId={template.id}
                      look={look}
                      language={language}
                      frame={sampleFrame}
                    />
                  </button>
                  <p className="mt-1.5 truncate text-xs font-semibold text-foreground sm:text-sm">
                    {template.name}
                  </p>
                  <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                    {template.use}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {mode === "mine" && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-secondary/40 p-3">
          <span className="text-xs text-muted-foreground">บันทึกสไตล์ที่กำลังใช้อยู่</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setCustomStyles(saveCustomStyle(activeStyle))}
          >
            <Save /> บันทึก
          </Button>
        </div>
      )}

      {mode === "mine" && !presets.length ? (
        <p className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          ยังไม่มีสไตล์ที่บันทึก
        </p>
      ) : mode === "animation" || mode === "templates" ? null : (
        <div className="grid grid-cols-2 gap-3">
          {presets.map((preset) => (
            <article key={preset.id} className="min-w-0">
              <div
                className={cn(
                  "group relative flex aspect-[1.75/1] min-h-24 items-center justify-center overflow-hidden rounded-md border bg-preview text-preview-foreground transition-colors",
                  activeId === preset.id
                    ? "border-primary ring-2 ring-primary/30"
                    : "border-border hover:border-primary/50",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(preset)}
                  className="absolute inset-0 z-10 cursor-pointer"
                  aria-label={`ใช้สไตล์ ${preset.name}`}
                />
                <PresetPreview preset={preset} text={sampleText} language={language} />
                {null}

                {mode === "mine" && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="absolute right-1 top-1 z-20 h-7 w-7 bg-background/70"
                    onClick={() => setCustomStyles(removeCustomStyle(preset.id))}
                    aria-label={`ลบสไตล์ ${preset.name}`}
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
              <p className="mt-2 truncate text-sm font-semibold text-foreground">{preset.name}</p>
            </article>
          ))}
        </div>
      )}

      {/* opaque and stretched over the panel padding so scrolled cards never show around it */}
      <div className="sticky -bottom-3 -mx-3 -mb-3 grid grid-cols-2 gap-4 border-t border-border bg-card px-3 pb-3 pt-4 shadow-[0_-10px_16px_-12px_rgba(0,0,0,0.55)] sm:-bottom-5 sm:-mx-5 sm:-mb-5 sm:px-5 sm:pb-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium">ตำแหน่ง</span>
            <Input
              type="number"
              value={Math.round(activeStyle.posY)}
              min={5}
              max={95}
              onChange={(event) => onChange({ posY: Number(event.target.value) })}
              className="h-8 w-16 text-right"
              aria-label="ตำแหน่งแนวตั้งเปอร์เซ็นต์"
            />
          </div>
          <Slider
            value={[activeStyle.posY]}
            min={5}
            max={95}
            step={1}
            onValueChange={([value]) => onChange({ posY: value ?? 68 })}
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium">ขนาด</span>
            <Input
              type="number"
              value={activeStyle.size.toFixed(1)}
              min={3}
              max={12}
              step={0.1}
              onChange={(event) => onChange({ size: Number(event.target.value) })}
              className="h-8 w-16 text-right"
              aria-label="ขนาดคำบรรยายเปอร์เซ็นต์"
            />
          </div>
          <Slider
            value={[activeStyle.size]}
            min={3}
            max={12}
            step={0.1}
            onValueChange={([value]) => onChange({ size: value ?? 6 })}
          />
        </div>
      </div>
    </div>
  );
}
