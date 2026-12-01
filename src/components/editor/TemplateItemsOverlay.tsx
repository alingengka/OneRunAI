/**
 * Template cards and labels on the preview, drawn by the same function as the
 * export (src/lib/template-items.ts) so both look the same.
 */
import { useEffect, useRef, useState } from "react";
import {
  drawStackCaption,
  drawTemplateItems,
  itemsAt,
  loadTemplateFont,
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
};

export function TemplateItemsOverlay({ items, theme, time, width, height, stack }: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [fontReady, setFontReady] = useState(0);
  const visible = itemsAt(items, time).length > 0 || !!stack?.line;

  useEffect(() => {
    let alive = true;
    void loadTemplateFont(theme).then(() => alive && setFontReady((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [theme]);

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
    drawTemplateItems(ctx, w, h, items, time, theme);
  }, [items, theme, time, width, height, fontReady, stack]);

  if (!items.length && !stack) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[45]"
      style={{ width, height, visibility: visible ? "visible" : "hidden" }}
    />
  );
}
