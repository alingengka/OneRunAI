/**
 * Template cards and labels on the preview, drawn by the same function as the
 * export (src/lib/template-items.ts) so both look the same.
 *
 * While paused, a label can be tapped to select it, dragged anywhere, and
 * resized from its corner handle; the move is saved on the item (dx, dy,
 * scale) so the export draws it in the same place.
 */
import { useEffect, useRef, useState } from "react";
import {
  drawStackCaption,
  drawTemplateItems,
  hasChrome,
  isMovable,
  itemOffset,
  lineKeys,
  placedLineBounds,
  type LineKey,
  loadTemplateImages,
  itemsAt,
  loadTemplateFont,
  placedBounds,
  type StackLine,
  type StackOptions,
  type TemplateItem,
  type TemplateTheme,
} from "@/lib/template-items";

type Props = {
  items: TemplateItem[];
  theme: TemplateTheme;
  time: number;
  width: number;
  height: number;
  /** Podcast Stack: the caption line on screen, drawn here instead of the usual captions */
  stack?: { line: StackLine | null; options: StackOptions } | undefined;
  /** saves a moved or resized label; unset = view only */
  onChange?: ((items: TemplateItem[]) => void) | undefined;
  /** labels can be picked up (the clip is paused) */
  interactive?: boolean | undefined;
  /** the label picked here or elsewhere (timeline, panel) */
  selectedId?: string | null | undefined;
  /** a label was tapped (its settings open), or null when tapping away */
  onSelect?: ((id: string | null) => void) | undefined;
};

type Patch = { dx: number; dy: number; scale: number };
type Drag = {
  id: string;
  mode: "move" | "scale";
  x: number;
  y: number;
  /** box centre on the canvas when the drag started */
  cx: number;
  cy: number;
  orig: Patch;
  patch: Patch;
  /** one line of a card (moved on its own), or the whole label */
  line?: LineKey | undefined;
};

/** Corner handle size and tap slop, CSS pixels. */
const HANDLE = 14;
const SLOP = 10;
const FRAME_PAD = 6;

export function TemplateItemsOverlay({
  items,
  theme,
  time,
  width,
  height,
  stack,
  onChange,
  interactive,
  selectedId,
  onSelect,
}: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [fontReady, setFontReady] = useState(0);
  const [ownSelected, setOwnSelected] = useState<string | null>(null);
  const selected = selectedId !== undefined ? selectedId : ownSelected;
  const select = useRef<(id: string | null) => void>(() => {});
  select.current = (id) => {
    setOwnSelected(id);
    onSelect?.(id);
  };
  const [drag, setDrag] = useState<Drag | null>(null);
  /** the line of the selected card that is picked (null = the whole label) */
  const [selLine, setSelLine] = useState<LineKey | null>(null);
  const editable = !!onChange && !!interactive;
  const shown = drag
    ? items.map((item) =>
        item.id !== drag.id
          ? item
          : drag.line
            ? { ...item, parts: { ...item.parts, [drag.line]: drag.patch } }
            : { ...item, ...drag.patch },
      )
    : items;
  const chrome = hasChrome(theme);
  const visible = chrome || itemsAt(shown, time).length > 0 || !!stack?.line;

  // the window listeners read the latest values through this
  const live = useRef({ shown, items, time, theme, selected, drag, onChange, selLine });
  live.current = { shown, items, time, theme, selected, drag, onChange, selLine };

  useEffect(() => {
    let alive = true;
    void loadTemplateFont(theme).then(() => alive && setFontReady((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [theme]);
  // screenshots and tier pictures: redraw once they are decoded
  const pictures = items
    .map((item) => item.image)
    .filter(Boolean)
    .join("|");
  useEffect(() => {
    if (!pictures) return;
    let alive = true;
    void loadTemplateImages(live.current.items).then(() => alive && setFontReady((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [pictures]);

  useEffect(() => {
    if (!editable) setOwnSelected(null);
  }, [editable]);

  // Pointer handling on window (capture phase), so taps that miss every label
  // still reach the captions and the video under this canvas.
  useEffect(() => {
    if (!editable) return;
    let swallowClick = false;
    const toCanvas = (e: PointerEvent) => {
      const canvas = ref.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      const k = canvas.width / rect.width;
      return { x: (e.clientX - rect.left) * k, y: (e.clientY - rect.top) * k, k, inside, canvas };
    };
    const down = (e: PointerEvent) => {
      const p = toCanvas(e);
      if (!p?.inside) return;
      const { shown, time, theme, selected } = live.current;
      const { width: w, height: h } = p.canvas;
      const onScreen = itemsAt(shown, time).filter((item) => isMovable(item, theme));
      const boxOf = (item: TemplateItem, line: LineKey | null | undefined) =>
        line ? placedLineBounds(item, line, w, h, theme) : placedBounds(item, w, h, theme);
      const start = (item: TemplateItem, mode: Drag["mode"], line?: LineKey) => {
        const box = boxOf(item, line);
        if (!box) return false;
        // from where it is now, also when it was moved off the face by itself
        const part = line ? item.parts?.[line] : undefined;
        const orig = line
          ? { dx: part?.dx ?? 0, dy: part?.dy ?? 0, scale: part?.scale ?? 1 }
          : itemOffset(item, w, h, theme);
        if (item.id !== live.current.selected) select.current(item.id);
        setSelLine(line ?? null);
        setDrag({
          line,
          id: item.id,
          mode,
          x: p.x,
          y: p.y,
          cx: box.x + box.w / 2,
          cy: box.y + box.h / 2,
          orig,
          patch: orig,
        });
        e.preventDefault();
        e.stopPropagation();
        swallowClick = true;
        return true;
      };
      // the corner handle of the selected label
      const current = onScreen.find((item) => item.id === selected);
      if (current) {
        const line = live.current.selLine ?? undefined;
        const box = boxOf(current, line);
        const pad = FRAME_PAD * p.k;
        if (
          box &&
          Math.hypot(p.x - (box.x + box.w + pad), p.y - (box.y + box.h + pad)) <= HANDLE * p.k &&
          start(current, "scale", line)
        )
          return;
      }
      // the top-most label under the finger (drawn last = on top)
      const pad = SLOP * p.k;
      const hit = (box: { x: number; y: number; w: number; h: number } | null) =>
        !!box &&
        p.x >= box.x - pad &&
        p.x <= box.x + box.w + pad &&
        p.y >= box.y - pad &&
        p.y <= box.y + box.h + pad;
      for (const item of [...onScreen].reverse()) {
        // a card's lines are picked one by one
        const lines = lineKeys(item, theme);
        if (lines.length) {
          const line = [...lines]
            .reverse()
            .find((key) => hit(placedLineBounds(item, key, w, h, theme)));
          if (line && start(item, "move", line)) return;
          continue;
        }
        const box = placedBounds(item, w, h, theme);
        if (
          box &&
          p.x >= box.x - pad &&
          p.x <= box.x + box.w + pad &&
          p.y >= box.y - pad &&
          p.y <= box.y + box.h + pad &&
          start(item, "move")
        )
          return;
      }
      if (live.current.selected) select.current(null);
      setSelLine(null);
    };
    const move = (e: PointerEvent) => {
      const d = live.current.drag;
      if (!d) return;
      const p = toCanvas(e);
      if (!p) return;
      e.preventDefault();
      const { width: w, height: h } = p.canvas;
      if (d.mode === "move") {
        setDrag({
          ...d,
          patch: { ...d.orig, dx: d.orig.dx + (p.x - d.x) / w, dy: d.orig.dy + (p.y - d.y) / h },
        });
      } else {
        const from = Math.max(1, Math.hypot(d.x - d.cx, d.y - d.cy));
        const to = Math.hypot(p.x - d.cx, p.y - d.cy);
        const scale = Math.max(0.3, Math.min(3, d.orig.scale * (to / from)));
        setDrag({ ...d, patch: { ...d.orig, scale } });
      }
    };
    const up = () => {
      const { drag: d, items, onChange } = live.current;
      if (!d) return;
      const round = (v: number) => Math.round(v * 1000) / 1000;
      const { dx, dy, scale } = d.patch;
      if (dx !== d.orig.dx || dy !== d.orig.dy || scale !== d.orig.scale) {
        const done = { dx: round(dx), dy: round(dy), scale: round(scale) };
        onChange?.(
          items.map((item) =>
            item.id !== d.id
              ? item
              : d.line
                ? { ...item, parts: { ...item.parts, [d.line]: done } }
                : { ...item, ...done },
          ),
        );
      }
      setDrag(null);
    };
    const click = (e: MouseEvent) => {
      // the tap that picked up a label must not also play/pause the video
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, { capture: true, passive: false });
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("click", click, true);
    };
  }, [editable]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // drawn at the canvas's own pixel size, like an export frame; the
    // captions first, so full-screen cards cover them as in the export
    if (stack?.line) drawStackCaption(ctx, w, h, stack.line, time, theme.font, stack.options);
    drawTemplateItems(ctx, w, h, shown, time, theme);
    // the selected label: a dashed frame and the resize handle
    const picked = editable ? itemsAt(shown, time).find((item) => item.id === selected) : null;
    const line = picked && selLine && lineKeys(picked, theme).includes(selLine) ? selLine : null;
    const box =
      picked && isMovable(picked, theme)
        ? line
          ? placedLineBounds(picked, line, w, h, theme)
          : placedBounds(picked, w, h, theme)
        : null;
    if (box) {
      const pad = FRAME_PAD * dpr;
      ctx.save();
      // a dark line under the white dashes, so the frame shows on white cards too
      ctx.strokeStyle = "rgba(17,17,17,0.7)";
      ctx.lineWidth = 2.5 * dpr;
      ctx.strokeRect(box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2);
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.5 * dpr;
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 3 * dpr;
      ctx.strokeRect(box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2);
      ctx.setLineDash([]);
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(box.x + box.w + pad, box.y + box.h + pad, (HANDLE / 2) * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7C3AED";
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
      ctx.restore();
    }
  }, [shown, theme, time, width, height, fontReady, stack, editable, selected, selLine]);

  if (!items.length && !stack && !chrome) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[45]"
      style={{ width, height, visibility: visible ? "visible" : "hidden" }}
    />
  );
}
