import {
  type TouchList as ReactTouchList,
  type TouchEvent as ReactTouchEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LINE_BREAK, type Word } from "@/lib/captions";
import { clipsInBox } from "@/lib/clip-selection";
import type { VideoPart } from "@/lib/video-parts";
import type { Segment } from "@/lib/media/audio";

/** Extra rows drawn around the caption row (CapCut-style multi-track). */
export type TimelineLanes = {
  /** Video frame thumbnails, one every `thumbStep` seconds. */
  thumbs?: string[];
  thumbStep?: number;
  /** Audio loudness 0–1, one value every `peakStep` seconds. */
  peaks?: number[];
  peakStep?: number;
  stickers?: { id: string; label: string; start: number; end: number }[];
  /**
   * Text clips (CapCut-style purple track): caption lines on the first row,
   * free texts on rows below. When given, it replaces the word-by-word row.
   */
  texts?: { id: string; kind: "caption" | "text"; label: string; start: number; end: number }[];
  /** Template cards and labels (pink track, stacked when they overlap). */
  templates?: { id: string; label: string; start: number; end: number }[];
  /** Sound effects from the sound library (blue track, stacked when they overlap). */
  sounds?: { id: string; label: string; start: number; end: number }[];
};

export type TextClipRef = { kind: "caption" | "text"; id: string };

type Props = {
  words: Word[];
  duration: number;
  time: number;
  /** Silent ranges that are cut from the output; drawn as striped gaps. */
  cuts: Segment[];
  selected: number | null;
  onSelect: (index: number) => void;
  onSeek: (time: number) => void;
  /** Commit new timing for one word (seconds). */
  onRetime: (index: number, start: number, end: number) => void;
  /**
   * Commit a word dragged to a new place. It may pass other words; the
   * caller reorders and trims neighbors. Falls back to onRetime.
   */
  onMove?: (index: number, start: number, end: number) => void;
  compact?: boolean;
  /**
   * Phone mode: the playhead stays in the middle and dragging the timeline
   * scrubs the video, like CapCut.
   */
  centered?: boolean;
  /**
   * The playing video's time, or null when paused. Read every frame so the
   * playhead and track glide; `time` only updates now and then while playing.
   */
  clock?: () => number | null;
  /** Called when the user starts scrubbing, so playback can pause. */
  onScrubStart?: () => void;
  /** Tap on an empty part of the timeline. */
  onDeselect?: () => void;
  lanes?: TimelineLanes;
  selectedSticker?: string | null;
  onSelectSticker?: (id: string) => void;
  /** Drag a selected sticker/text block to move it, or its edges to trim it. */
  onStickerTime?: (id: string, start: number, end: number) => void;
  selectedText?: TextClipRef | null;
  onSelectText?: (ref: TextClipRef) => void;
  /** A selected text clip dragged (move) or trimmed at an edge. */
  onTextTime?: (ref: TextClipRef, start: number, end: number) => void;
  /** Several selected text clips (Shift/⌘-click, a box drawn on the lane, or multiSelect taps). */
  selectedTexts?: TextClipRef[];
  onSelectTexts?: (refs: TextClipRef[]) => void;
  /**
   * The selected text clips dragged together by `dt` seconds from where they
   * were when the drag began (`first` on the drag's first move).
   */
  onMoveTexts?: (refs: TextClipRef[], dt: number, first: boolean) => void;
  /** Phone "select several" mode: a tap adds or removes a text clip. */
  multiSelect?: boolean;
  /** Pieces of the video between the person's cuts (CapCut-style); a tap selects one. */
  videoParts?: VideoPart[];
  selectedPart?: number | null;
  onSelectPart?: (index: number) => void;
  selectedSound?: string | null;
  onSelectSound?: (id: string) => void;
  selectedTemplate?: string | null;
  onSelectTemplate?: (id: string) => void;
  /** Drag a selected template card to move it, or its edges to trim it. */
  onTemplateTime?: (id: string, start: number, end: number) => void;
  /** A selected sound dragged (move) or trimmed at an edge. */
  onSoundTime?: (id: string, start: number, end: number) => void;
  className?: string;
};

const MIN_WORD = 0.05;
/** Pixels per second limits; zoom is continuous between them. */
const MIN_PPS = 24;
const MAX_PPS = 480;
const BUTTON_STEP = 1.35;
/** Movement (px) before a press on the selected word counts as a move. */
const MOVE_SLOP = 4;

const clampPps = (value: number) => Math.min(MAX_PPS, Math.max(MIN_PPS, value));

/** Rows for clips that may overlap: each goes on the first row free at its start. */
function stackRows(items: { id: string; start: number; end: number }[]) {
  const ends: number[] = [];
  const rowOf = new Map<string, number>();
  for (const item of [...items].sort((a, b) => a.start - b.start)) {
    let row = ends.findIndex((end) => end <= item.start + 0.001);
    if (row < 0) row = ends.length;
    ends[row] = item.end;
    rowOf.set(item.id, row);
  }
  return { rowOf, count: Math.max(1, ends.length) };
}

type Drag = {
  index: number;
  edge: "start" | "end" | "move";
  originX: number;
  start: number;
  end: number;
  moved: boolean;
};

/** Horizontal word timeline: every word is a block on a time ruler. */
export function WordTrack({
  words,
  duration,
  time,
  cuts,
  selected,
  onSelect,
  onSeek,
  onRetime,
  onMove,
  compact = false,
  centered = false,
  clock,
  onScrubStart,
  onDeselect,
  lanes,
  selectedSticker = null,
  onSelectSticker,
  selectedTemplate = null,
  onSelectTemplate,
  onTemplateTime,
  onStickerTime,
  selectedText = null,
  onSelectText,
  onTextTime,
  selectedTexts,
  onSelectTexts,
  onMoveTexts,
  multiSelect = false,
  videoParts = [],
  selectedPart = null,
  onSelectPart,
  selectedSound = null,
  onSelectSound,
  onSoundTime,
  className,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pps, setPps] = useState(centered ? 90 : compact ? 60 : 110);
  const [drag, setDrag] = useState<Drag | null>(null);
  // In centered mode the track is padded by half the visible width on both
  // sides, so time 0 and the end can both reach the middle playhead.
  const [half, setHalf] = useState(0);
  const origin = centered ? half : 0;
  const width = Math.max(1, duration) * pps;
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const pinchRef = useRef<{ distance: number; pps: number } | null>(null);
  /** scrollLeft we set ourselves; scroll events matching it are not the user's. */
  const expectedScrollRef = useRef(-1);
  const userScrollAtRef = useRef(0);
  /**
   * Scroll events only scrub the video while the user is touching or
   * dragging the track, or during the momentum glide after release. iOS
   * Safari reports programmatic scrolls back with slightly different
   * positions, and treating those as scrubbing kept seeking the playing
   * video back to where it was, so playback looked frozen.
   */
  const touchingRef = useRef(false);
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const gestureUntilRef = useRef(0);
  const seekFrameRef = useRef(0);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !centered) return;
    const measure = () => setHalf(Math.round(el.clientWidth / 2));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [centered]);

  const setScroll = (value: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollLeft = Math.max(0, value);
    expectedScrollRef.current = el.scrollLeft;
  };

  /** Zooms around a point of the visible track so the time under it stays put. */
  const zoomAt = (nextPps: number, anchorX?: number) => {
    const el = scrollRef.current;
    const current = ppsRef.current;
    const target = clampPps(nextPps);
    if (!el || target === current) return;
    // Centered: the time under the middle playhead stays there.
    const x = centered ? 0 : (anchorX ?? el.clientWidth / 2);
    const anchorTime = (el.scrollLeft + x) / current;
    ppsRef.current = target;
    setPps(target);
    requestAnimationFrame(() => setScroll(anchorTime * target - x));
  };

  // Trackpad pinch (Mac and Windows send it as ctrl+wheel) and the mouse
  // wheel zoom; sideways swipes and shift+wheel still scroll the track.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      const pinch = event.ctrlKey || event.metaKey;
      const vertical = Math.abs(event.deltaY) > Math.abs(event.deltaX) && !event.shiftKey;
      if (!pinch && !vertical) {
        gestureUntilRef.current = performance.now() + 400; // sideways swipe scrubs
        return;
      }
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      const delta = event.deltaY * unit;
      const factor = Math.exp(-delta * (pinch ? 0.01 : 0.0025));
      zoomAt(ppsRef.current * factor, event.clientX - el.getBoundingClientRect().left);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // zoomAt only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Two-finger pinch on touch screens.
  const touchDistance = (touches: ReactTouchList) => {
    const a = touches[0];
    const b = touches[1];
    return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
  };
  const onTouchStart = (event: ReactTouchEvent) => {
    touchingRef.current = true;
    if (event.touches.length === 2) {
      pinchRef.current = { distance: touchDistance(event.touches), pps: ppsRef.current };
    } else if (centered) {
      onScrubStart?.();
    }
  };
  const onTouchMove = (event: ReactTouchEvent) => {
    const pinch = pinchRef.current;
    const el = scrollRef.current;
    if (!pinch || event.touches.length !== 2 || !el || !pinch.distance) return;
    const a = event.touches[0]!;
    const b = event.touches[1]!;
    const midX = (a.clientX + b.clientX) / 2 - el.getBoundingClientRect().left;
    zoomAt((pinch.pps * touchDistance(event.touches)) / pinch.distance, midX);
  };
  const onTouchEnd = (event: ReactTouchEvent) => {
    if (event.touches.length < 2) pinchRef.current = null;
    if (event.touches.length === 0) {
      touchingRef.current = false;
      gestureUntilRef.current = performance.now() + 1500; // momentum glide
    }
  };

  // Centered: dragging the track (including momentum) scrubs the video.
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el || !centered || pinchRef.current) return;
    if (!touchingRef.current && performance.now() > gestureUntilRef.current) return;
    if (Math.abs(el.scrollLeft - expectedScrollRef.current) <= 1) return;
    // Touching the track pauses playback first, so a scroll while the video
    // plays is the track following it, never the user scrubbing. On iPhones
    // treating it as a scrub seeked the playing video backwards (stutter).
    if (clockRef.current?.() != null) return;
    userScrollAtRef.current = performance.now();
    cancelAnimationFrame(seekFrameRef.current);
    seekFrameRef.current = requestAnimationFrame(() => {
      const now = scrollRef.current;
      // play may have been pressed in between: a late scrub seek would make
      // the starting video seek away (iPhones then stall or jump)
      if (!now || clockRef.current?.() != null) return;
      onSeek(Math.max(0, Math.min(duration, now.scrollLeft / ppsRef.current)));
    });
  };
  useEffect(() => () => cancelAnimationFrame(seekFrameRef.current), []);

  const tickStep = pps >= 110 ? 1 : pps >= 60 ? 2 : 5;
  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let t = 0; t <= duration + 0.001; t += tickStep) out.push(t);
    return out;
  }, [duration, tickStep]);

  // Keep the playhead in view while the video plays or is scrubbed.
  // Zooming alone does not re-center, so the zoom anchor stays where it is.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || drag) return;
    if (centered) {
      // Follow the video unless the user is dragging the track right now.
      if (touchingRef.current || performance.now() - userScrollAtRef.current < 250) return;
      // While playing, the per-frame follow loop owns the scroll position;
      // `time` lags behind then and would pull the track back.
      if (clockRef.current?.() != null) return;
      if (Math.abs(el.scrollLeft - time * pps) > 0.5) setScroll(time * pps);
      return;
    }
    const x = time * ppsRef.current;
    if (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 64) {
      setScroll(x - el.clientWidth * 0.35);
    }
    // setScroll only touches refs and the element.
  }, [time, drag, centered, pps, half]);

  const playheadRef = useRef<HTMLDivElement>(null);
  const laneDragRef = useRef<{
    key: string;
    mode: "move" | "start" | "end";
    x: number;
    start: number;
    end: number;
    moved: boolean;
    /** moving every selected text clip together */
    group?: TextClipRef[];
  } | null>(null);
  /** the click that ends a drag must not change the selection */
  const draggedRef = useRef(false);
  /** a box being drawn on the text lane to select the clips under it */
  const [marquee, setMarquee] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    additive: boolean;
  } | null>(null);
  const marqueeDoneRef = useRef(false);
  const textSelection = selectedTexts ?? (selectedText ? [selectedText] : []);
  const isTextSelected = (kind: TextClipRef["kind"], id: string) =>
    textSelection.some((ref) => ref.kind === kind && ref.id === id);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  useEffect(() => {
    let raf = 0;
    const follow = () => {
      const el = scrollRef.current;
      const t = clockRef.current?.();
      if (el && t != null) {
        const x = t * ppsRef.current;
        if (centered) {
          if (!touchingRef.current && performance.now() - userScrollAtRef.current >= 250) {
            if (Math.abs(el.scrollLeft - x) > 0.5) setScroll(x);
          }
        } else {
          if (playheadRef.current) playheadRef.current.style.left = `${x}px`;
          if (
            !dragRef.current &&
            (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 64)
          ) {
            setScroll(x - el.clientWidth * 0.35);
          }
        }
      }
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(raf);
  }, [centered]);

  // Bring a newly selected word into view (e.g. picked from the caption list).
  useEffect(() => {
    const el = scrollRef.current;
    const word = selected != null ? words[selected] : undefined;
    if (!el || !word || centered) return;
    const left = word.start * ppsRef.current;
    const right = word.end * ppsRef.current;
    if (left < el.scrollLeft || right > el.scrollLeft + el.clientWidth) {
      setScroll(left - el.clientWidth * 0.35);
    }
    // Only when the selection changes, not on every edit of the words.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const bounds = (index: number) => {
    let prevEnd = 0;
    for (let i = index - 1; i >= 0; i--) {
      if (words[i]?.text !== LINE_BREAK) {
        prevEnd = words[i]!.end;
        break;
      }
    }
    let nextStart = duration;
    for (let i = index + 1; i < words.length; i++) {
      if (words[i]?.text !== LINE_BREAK) {
        nextStart = words[i]!.start;
        break;
      }
    }
    return { prevEnd, nextStart };
  };

  const beginDrag = (event: ReactPointerEvent, index: number, edge: Drag["edge"]) => {
    const word = words[index];
    if (!word) return;
    event.stopPropagation();
    // A press on the word body may still be a plain tap; only edges grab at once.
    if (edge !== "move") event.preventDefault();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    setDrag({
      index,
      edge,
      originX: event.clientX,
      start: word.start,
      end: word.end,
      moved: edge !== "move",
    });
  };

  const moveDrag = (event: ReactPointerEvent) => {
    if (!drag) return;
    const word = words[drag.index];
    if (!word) return;
    const dx = event.clientX - drag.originX;
    if (!drag.moved && Math.abs(dx) < MOVE_SLOP) return;
    const delta = dx / pps;
    const { prevEnd, nextStart } = bounds(drag.index);
    if (drag.edge === "start") {
      const start = Math.min(Math.max(prevEnd, word.start + delta), word.end - MIN_WORD);
      setDrag({ ...drag, start, moved: true });
    } else if (drag.edge === "end") {
      const end = Math.max(Math.min(nextStart, word.end + delta), word.start + MIN_WORD);
      setDrag({ ...drag, end, moved: true });
    } else {
      // Moving is free: the word can be dropped anywhere in the clip, even
      // past other words (the editor reorders them on drop).
      const length = word.end - word.start;
      const start = Math.min(Math.max(0, word.start + delta), Math.max(0, duration - length));
      setDrag({ ...drag, start, end: start + length, moved: true });
    }
  };

  const endDrag = () => {
    if (!drag) return;
    const word = words[drag.index];
    if (
      word &&
      drag.moved &&
      (Math.abs(drag.start - word.start) > 0.005 || Math.abs(drag.end - word.end) > 0.005)
    ) {
      if (drag.edge === "move" && onMove) onMove(drag.index, drag.start, drag.end);
      else onRetime(drag.index, drag.start, drag.end);
    }
    // Let the click that follows a move see that it was a move, then clear.
    requestAnimationFrame(() => setDrag(null));
  };

  const seekFromEvent = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (centered) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const t = (event.clientX - rect.left) / pps;
    onSeek(Math.max(0, Math.min(duration, t)));
  };

  const blockHeight = centered ? 36 : compact ? 34 : 40;

  const wordBlocks = useMemo(
    () =>
      words.map((word, index) => {
        if (word.text === LINE_BREAK) return null;
        const isSelected = selected === index;
        const dragging = drag?.index === index;
        const start = dragging ? drag.start : word.start;
        const end = dragging ? drag.end : word.end;
        const w = Math.max(6, (end - start) * pps - 2);
        return (
          <div
            key={`${index}-${word.start}`}
            className="absolute top-0 h-full"
            style={{ left: start * pps, width: w }}
          >
            <button
              type="button"
              onPointerDown={(event) => {
                // Mouse: grab any word straight away. Touch: only the selected
                // word, so a swipe over other words still scrolls the track.
                if (isSelected || event.pointerType === "mouse") {
                  if (!isSelected) onSelect(index);
                  beginDrag(event, index, "move");
                } else event.stopPropagation();
              }}
              onClick={() => {
                if (drag?.moved) return;
                onSelect(index);
                if (!centered) onSeek(word.start);
              }}
              title={
                typeof word.confidence === "number"
                  ? `${word.text} · ความมั่นใจ ${Math.round(word.confidence * 100)}%`
                  : word.text
              }
              className={cn(
                "h-full w-full cursor-grab overflow-hidden whitespace-nowrap rounded-md border px-1.5 text-left text-xs transition-colors active:cursor-grabbing",
                dragging && drag?.moved && "z-20 shadow-lg ring-2 ring-primary",
                isSelected
                  ? "touch-none border-2 border-amber-400 bg-amber-400/15 text-amber-800 dark:text-amber-100"
                  : "border-border bg-secondary text-foreground hover:border-primary/60",
                !isSelected &&
                  word.confidenceLabel === "low" &&
                  "border-amber-500/70 text-amber-700 dark:text-amber-200",
              )}
            >
              {word.text}
            </button>
            {dragging && drag?.moved && (
              <span className="pointer-events-none absolute -top-6 left-0 z-30 whitespace-nowrap rounded bg-primary px-1.5 py-0.5 font-mono text-[10px] text-primary-foreground shadow">
                {start.toFixed(2)}s – {end.toFixed(2)}s
              </span>
            )}
            {isSelected && (
              <>
                <span
                  aria-hidden="true"
                  title="ลากเพื่อปรับเวลาเริ่มของคำ"
                  onPointerDown={(event) => beginDrag(event, index, "start")}
                  className={cn(
                    "absolute top-0 h-full cursor-ew-resize touch-none",
                    centered ? "-left-3 w-5" : "-left-1.5 w-3",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-1/2 -translate-y-1/2 rounded-full bg-amber-400",
                      centered ? "left-2 h-7 w-1.5" : "left-1 h-5 w-1",
                    )}
                  />
                </span>
                <span
                  aria-hidden="true"
                  title="ลากเพื่อปรับเวลาจบของคำ"
                  onPointerDown={(event) => beginDrag(event, index, "end")}
                  className={cn(
                    "absolute top-0 h-full cursor-ew-resize touch-none",
                    centered ? "-right-3 w-5" : "-right-1.5 w-3",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-1/2 -translate-y-1/2 rounded-full bg-amber-400",
                      centered ? "right-2 h-7 w-1.5" : "right-1 h-5 w-1",
                    )}
                  />
                </span>
              </>
            )}
          </div>
        );
      }),
    // Word blocks only change with the words, selection, drag or zoom — not with
    // the playhead, which moves every frame while the video plays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [words, selected, drag, pps, blockHeight, centered],
  );

  // ---- extra lanes ----
  const thumbs = lanes?.thumbs ?? [];
  const thumbStep = lanes?.thumbStep ?? 1;
  const peaks = useMemo(() => lanes?.peaks ?? [], [lanes?.peaks]);
  const peakStep = lanes?.peakStep ?? 0.05;
  const stickerItems = lanes?.stickers ?? [];
  // Overlapping stickers/texts go on separate rows, like CapCut's stacked tracks.
  const stickerRows = useMemo(() => stackRows(stickerItems), [stickerItems]);
  const templateItems = lanes?.templates ?? [];
  const templateRows = useMemo(() => stackRows(templateItems), [templateItems]);
  const soundItems = lanes?.sounds ?? [];
  const soundRows = useMemo(() => stackRows(soundItems), [soundItems]);
  const showRuler = !compact || centered;
  const RULER = centered ? 18 : 24;
  // Phones get slimmer lanes so the tool panel under the timeline has room.
  const GAP = centered ? 4 : 6;
  const videoH = thumbs.length ? (centered ? 30 : 40) : 0;
  const textItems = lanes?.texts ?? [];
  const textMode = lanes?.texts !== undefined;
  // Caption lines share the first row (they never overlap); free texts stack below.
  const textRows = useMemo(() => {
    const hasCaptions = textItems.some((item) => item.kind === "caption");
    const ends: number[] = [];
    const rowOf = new Map<string, number>();
    for (const item of textItems) if (item.kind === "caption") rowOf.set(`caption:${item.id}`, 0);
    const first = hasCaptions ? 1 : 0;
    for (const item of [...textItems]
      .filter((i) => i.kind === "text")
      .sort((a, b) => a.start - b.start)) {
      let row = ends.findIndex((end) => end <= item.start + 0.001);
      if (row < 0) row = ends.length;
      ends[row] = item.end;
      rowOf.set(`text:${item.id}`, first + row);
    }
    return { rowOf, count: Math.max(1, first + ends.length) };
  }, [textItems]);
  const textRowH = centered ? 30 : 34;
  const textH = textMode ? textRows.count * (textRowH + 2) - 2 : 0;
  const stickerRowH = centered ? 22 : 26;
  const stickerH = stickerItems.length ? stickerRows.count * (stickerRowH + 2) - 2 : 0;
  const soundH = soundItems.length ? soundRows.count * (stickerRowH + 2) - 2 : 0;
  const templateH = templateItems.length ? templateRows.count * (stickerRowH + 2) - 2 : 0;
  const audioH = peaks.length ? (centered ? 16 : 24) : 0;
  let cursor = showRuler ? RULER + 4 : compact ? 9 : 30;
  const videoTop = cursor;
  if (videoH) cursor += videoH + GAP;
  const captionTop = cursor;
  if (!textMode) cursor += blockHeight + GAP;
  const textTop = cursor;
  if (textH) cursor += textH + GAP;
  const templateTop = cursor;
  if (templateH) cursor += templateH + GAP;
  const stickerTop = cursor;
  if (stickerH) cursor += stickerH + GAP;
  const soundTop = cursor;
  if (soundH) cursor += soundH + GAP;
  const audioTop = cursor;
  if (audioH) cursor += audioH + GAP;
  const contentHeight = Math.max(compact && !centered ? 52 : 92, cursor + 2);

  /** A clip on a lane: tap selects; once selected, drag moves it and the edges trim it. */
  const laneBlock = (item: {
    key: string;
    label: string;
    start: number;
    end: number;
    top: number;
    height: number;
    selected: boolean;
    palette: "purple" | "amber" | "sky" | "pink";
    onSelect: (event: ReactMouseEvent<HTMLElement>) => void;
    onTime?: ((start: number, end: number) => void) | undefined;
    /** dragging moves these clips together (several selected) */
    group?: TextClipRef[] | undefined;
  }) => {
    const begin = (event: ReactPointerEvent<HTMLElement>, mode: "move" | "start" | "end") => {
      event.stopPropagation();
      if (!item.selected || !item.onTime) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      laneDragRef.current = {
        key: item.key,
        mode,
        x: event.clientX,
        start: item.start,
        end: item.end,
        moved: false,
        ...(mode === "move" && item.group ? { group: item.group } : {}),
      };
    };
    const move = (event: ReactPointerEvent<HTMLElement>) => {
      const d = laneDragRef.current;
      if (!d || d.key !== item.key || !item.onTime) return;
      event.stopPropagation();
      const dt = (event.clientX - d.x) / ppsRef.current;
      const first = !d.moved;
      if (Math.abs(event.clientX - d.x) > 3) d.moved = true;
      else if (first) return;
      const len = d.end - d.start;
      if (d.group && onMoveTexts) {
        onMoveTexts(d.group, dt, first);
      } else if (d.mode === "move") {
        const start = Math.max(0, Math.min(duration - len, d.start + dt));
        item.onTime(start, start + len);
      } else if (d.mode === "start") {
        item.onTime(Math.max(0, Math.min(d.end - 0.2, d.start + dt)), d.end);
      } else {
        item.onTime(d.start, Math.min(duration, Math.max(d.start + 0.2, d.end + dt)));
      }
    };
    const end = (event: ReactPointerEvent<HTMLElement>) => {
      event.stopPropagation();
      draggedRef.current = !!laneDragRef.current?.moved;
      laneDragRef.current = null;
    };
    const purple = item.palette === "purple";
    const sky = item.palette === "sky";
    const pink = item.palette === "pink";
    return (
      <div
        key={item.key}
        role="button"
        tabIndex={0}
        aria-label={`${item.label}${item.selected ? " — ลากเพื่อเลื่อนเวลา" : ""}`}
        aria-pressed={item.selected}
        onPointerDown={(event) => begin(event, "move")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onClick={(event) => {
          event.stopPropagation();
          if (draggedRef.current) {
            draggedRef.current = false;
            return;
          }
          item.onSelect(event);
        }}
        className={cn(
          "absolute overflow-hidden whitespace-nowrap rounded-md border px-2 text-left font-medium",
          centered ? "text-[11px]" : "text-xs",
          item.selected
            ? purple
              ? "cursor-grab touch-none border-2 border-white bg-violet-500 text-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
              : sky
                ? "cursor-grab touch-none border-2 border-white bg-sky-500 text-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
                : pink
                  ? "cursor-grab touch-none border-2 border-white bg-pink-500 text-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
                  : "cursor-grab touch-none border-2 border-amber-400 bg-amber-500/25"
            : purple
              ? "border-violet-400/40 bg-violet-600/85 text-white"
              : sky
                ? "border-sky-400/40 bg-sky-700/80 text-white"
                : pink
                  ? "border-pink-400/40 bg-pink-700/80 text-white"
                  : "border-amber-700/60 bg-amber-900/40 text-amber-100",
        )}
        style={{
          left: item.start * pps,
          width: Math.max(18, (item.end - item.start) * pps - 2),
          top: item.top,
          height: item.height,
          lineHeight: `${item.height - 4}px`,
        }}
      >
        {item.label}
        {item.selected && item.onTime && !item.group && (
          <>
            <span
              aria-hidden="true"
              onPointerDown={(event) => begin(event, "start")}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              className={cn(
                "absolute inset-y-0 left-0 w-3 cursor-ew-resize touch-none",
                purple || sky || pink ? "bg-white" : "bg-amber-400/80",
              )}
            />
            <span
              aria-hidden="true"
              onPointerDown={(event) => begin(event, "end")}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              className={cn(
                "absolute inset-y-0 right-0 w-3 cursor-ew-resize touch-none",
                purple || sky || pink ? "bg-white" : "bg-amber-400/80",
              )}
            />
          </>
        )}
      </div>
    );
  };

  const peakPath = useMemo(() => {
    if (!peaks.length) return "";
    // Mirrored bars in a 0..duration × 0..1 box; scaled with the SVG.
    let d = "";
    peaks.forEach((v, i) => {
      const h = Math.max(0.04, Math.min(1, v));
      const x = i * peakStep;
      d += `M${x.toFixed(3)} ${(0.5 - h / 2).toFixed(3)}v${h.toFixed(3)}`;
    });
    return d;
  }, [peaks, peakStep]);

  return (
    <div data-word-track="" className={cn("relative flex min-w-0 flex-col", className)}>
      {!compact && !centered && (
        <div className="flex h-10 shrink-0 items-center gap-3 border-b border-border px-3">
          <span className="shrink-0 whitespace-nowrap text-sm font-semibold">
            {textMode ? "ไทม์ไลน์" : "ไทม์ไลน์คำ"}
          </span>
          <span className="hidden truncate text-xs text-muted-foreground md:inline">
            {textMode
              ? "คลิกแถบม่วงเพื่อเลือกข้อความ · ลากเพื่อเลื่อนเวลา · ลากขอบเพื่อยืด/หด · บีบนิ้วหรือ Ctrl+ลูกกลิ้งเพื่อซูม"
              : "ลากคำไปวางตรงไหนก็ได้ · ลากขอบคำเพื่อยืด/หด · เลื่อนลูกกลิ้ง/บีบนิ้วบนแทร็กแพดเพื่อซูม · ลายทาง = ซีนที่ปิดไว้"}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label="ซูมออก"
              disabled={pps <= MIN_PPS}
              onClick={() => zoomAt(pps / BUTTON_STEP)}
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label="ซูมเข้า"
              disabled={pps >= MAX_PPS}
              onClick={() => zoomAt(pps * BUTTON_STEP)}
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
      <div
        ref={scrollRef}
        className={cn(
          "relative min-w-0 touch-pan-x overflow-x-auto overflow-y-hidden overscroll-x-contain",
          centered && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        )}
        onScroll={onScroll}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onPointerDown={(event) => {
          if (centered && event.pointerType === "mouse") {
            gestureUntilRef.current = Number.POSITIVE_INFINITY;
            onScrubStart?.();
          }
        }}
        onPointerUpCapture={(event) => {
          if (event.pointerType === "mouse") gestureUntilRef.current = performance.now() + 300;
        }}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          className="relative"
          style={{ width: width + origin * 2, height: contentHeight }}
          onClick={(event) => {
            // Tapping empty space (not a word, sticker or handle) clears the selection.
            if (centered && event.target === event.currentTarget) onDeselect?.();
          }}
        >
          {showRuler && (
            <div
              className="absolute top-0"
              style={{ left: origin, width, height: RULER }}
              onPointerDown={seekFromEvent}
            >
              {ticks.map((t) => (
                <div key={t} className="absolute top-1 flex items-start" style={{ left: t * pps }}>
                  <div className="h-2 w-px bg-border" />
                  <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                    {Math.floor(t / 60)}:{String(Math.floor(t % 60)).padStart(2, "0")}
                  </span>
                </div>
              ))}
            </div>
          )}

          {videoH > 0 && (
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute overflow-hidden rounded-md bg-black/40",
                // with pieces, each piece draws its own frame
                videoParts.length > 1 || onSelectPart ? "" : "border-2 border-white/80",
              )}
              style={{ left: origin, width, top: videoTop, height: videoH }}
            >
              {thumbs.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt=""
                  draggable={false}
                  className="absolute top-0 h-full object-cover"
                  style={{ left: i * thumbStep * pps, width: Math.ceil(thumbStep * pps) + 1 }}
                />
              ))}
            </div>
          )}
          {videoH > 0 &&
            onSelectPart &&
            videoParts.map((part, i) => (
              <button
                key={`part-${part.start}`}
                type="button"
                aria-label={`ช่วงวิดีโอ ${i + 1}${part.removed ? " (ลบแล้ว)" : ""}`}
                aria-pressed={selectedPart === i}
                // a tap selects; a drag still scrubs the timeline underneath
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectPart(i);
                }}
                className={cn(
                  "absolute rounded-md border-2",
                  selectedPart === i
                    ? "z-[1] border-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                    : "border-white/50",
                )}
                style={{
                  left: origin + part.start * pps + 1,
                  width: Math.max(4, (part.end - part.start) * pps - 2),
                  top: videoTop,
                  height: videoH,
                  background: part.removed
                    ? "repeating-linear-gradient(135deg, rgba(0,0,0,0.72) 0 6px, rgba(0,0,0,0.5) 6px 12px)"
                    : undefined,
                }}
              >
                {part.removed && (
                  <span className="pointer-events-none text-[10px] font-semibold text-white/80">
                    ลบแล้ว
                  </span>
                )}
              </button>
            ))}

          {!textMode && (
            <div
              className="absolute"
              style={{ left: origin, width, top: captionTop, height: blockHeight }}
              onPointerDown={seekFromEvent}
              onClick={(event) => {
                if (centered && event.target === event.currentTarget) onDeselect?.();
              }}
            >
              {cuts.map((cut, i) => (
                <div
                  key={`cut-${i}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 h-full rounded-md border border-dashed border-border"
                  style={{
                    left: cut.start * pps,
                    width: Math.max(2, (cut.end - cut.start) * pps),
                    background:
                      "repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in oklab, var(--muted-foreground) 18%, transparent) 6px 12px)",
                  }}
                />
              ))}
              {wordBlocks}
            </div>
          )}

          {textH > 0 && (
            <div
              className="absolute"
              style={{ left: origin, width, top: textTop, height: textH }}
              onPointerDown={(event) => {
                // desktop: a press on empty lane space starts a selection box
                if (!centered && onSelectTexts && event.target === event.currentTarget) {
                  event.preventDefault();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const rect = event.currentTarget.getBoundingClientRect();
                  const x = event.clientX - rect.left;
                  const y = event.clientY - rect.top;
                  setMarquee({
                    x0: x,
                    y0: y,
                    x1: x,
                    y1: y,
                    additive: event.shiftKey || event.metaKey || event.ctrlKey,
                  });
                  return;
                }
                seekFromEvent(event);
              }}
              onPointerMove={(event) => {
                if (!marquee) return;
                const rect = event.currentTarget.getBoundingClientRect();
                setMarquee({
                  ...marquee,
                  x1: event.clientX - rect.left,
                  y1: event.clientY - rect.top,
                });
              }}
              onPointerUp={(event) => {
                if (!marquee) return;
                const box = marquee;
                setMarquee(null);
                if (Math.abs(box.x1 - box.x0) < 4 && Math.abs(box.y1 - box.y0) < 4) {
                  // a plain click: move the playhead there, as before
                  seekFromEvent(event);
                  return;
                }
                marqueeDoneRef.current = true;
                const row = (y: number) => Math.floor(y / (textRowH + 2));
                const picked = clipsInBox(
                  textItems.map((item) => ({
                    ...item,
                    row: textRows.rowOf.get(`${item.kind}:${item.id}`) ?? 0,
                  })),
                  box.x0 / pps,
                  box.x1 / pps,
                  row(box.y0),
                  row(box.y1),
                ).map((item) => ({ kind: item.kind, id: item.id }));
                const next = box.additive
                  ? [...textSelection, ...picked.filter((ref) => !isTextSelected(ref.kind, ref.id))]
                  : picked;
                onSelectTexts?.(next);
              }}
              onPointerCancel={() => setMarquee(null)}
              onClick={(event) => {
                if (marqueeDoneRef.current) {
                  marqueeDoneRef.current = false;
                  return;
                }
                if (event.target === event.currentTarget) onDeselect?.();
              }}
            >
              {cuts.map((cut, i) => (
                <div
                  key={`tcut-${i}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 h-full rounded-md border border-dashed border-border"
                  style={{
                    left: cut.start * pps,
                    width: Math.max(2, (cut.end - cut.start) * pps),
                    background:
                      "repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in oklab, var(--muted-foreground) 18%, transparent) 6px 12px)",
                  }}
                />
              ))}
              {textItems.map((item) => {
                const ref = { kind: item.kind, id: item.id };
                const selected = isTextSelected(item.kind, item.id);
                return laneBlock({
                  key: `${item.kind}:${item.id}`,
                  label: item.label,
                  start: item.start,
                  end: item.end,
                  top: (textRows.rowOf.get(`${item.kind}:${item.id}`) ?? 0) * (textRowH + 2),
                  height: textRowH,
                  selected,
                  palette: "purple",
                  onSelect: (event) => {
                    // Shift/⌘/Ctrl-click (or the phone's select mode) adds or removes one
                    const toggle = multiSelect || event.shiftKey || event.metaKey || event.ctrlKey;
                    if (toggle && onSelectTexts) {
                      onSelectTexts(
                        selected
                          ? textSelection.filter((r) => !(r.kind === ref.kind && r.id === ref.id))
                          : [...textSelection, ref],
                      );
                      return;
                    }
                    onSelectText?.(ref);
                  },
                  onTime: onTextTime ? (start, end) => onTextTime(ref, start, end) : undefined,
                  group:
                    selected && textSelection.length > 1 && onMoveTexts ? textSelection : undefined,
                });
              })}
              {marquee && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute z-10 rounded-sm border border-white/80 bg-white/15"
                  style={{
                    left: Math.min(marquee.x0, marquee.x1),
                    top: Math.min(marquee.y0, marquee.y1),
                    width: Math.abs(marquee.x1 - marquee.x0),
                    height: Math.abs(marquee.y1 - marquee.y0),
                  }}
                />
              )}
            </div>
          )}

          {templateH > 0 && (
            <div
              className="absolute"
              style={{ left: origin, width, top: templateTop, height: templateH }}
            >
              {templateItems.map((item) =>
                laneBlock({
                  key: `template:${item.id}`,
                  label: item.label,
                  start: item.start,
                  end: item.end,
                  top: (templateRows.rowOf.get(item.id) ?? 0) * (stickerRowH + 2),
                  height: stickerRowH,
                  selected: selectedTemplate === item.id,
                  palette: "pink",
                  onSelect: () => onSelectTemplate?.(item.id),
                  onTime: onTemplateTime
                    ? (start, end) => onTemplateTime(item.id, start, end)
                    : undefined,
                }),
              )}
            </div>
          )}

          {stickerH > 0 && (
            <div
              className="absolute"
              style={{ left: origin, width, top: stickerTop, height: stickerH }}
            >
              {stickerItems.map((item) =>
                laneBlock({
                  key: `sticker:${item.id}`,
                  label: item.label,
                  start: item.start,
                  end: item.end,
                  top: (stickerRows.rowOf.get(item.id) ?? 0) * (stickerRowH + 2),
                  height: stickerRowH,
                  selected: selectedSticker === item.id,
                  palette: "amber",
                  onSelect: () => onSelectSticker?.(item.id),
                  onTime: onStickerTime
                    ? (start, end) => onStickerTime(item.id, start, end)
                    : undefined,
                }),
              )}
            </div>
          )}

          {soundH > 0 && (
            <div
              className="absolute"
              style={{ left: origin, width, top: soundTop, height: soundH }}
            >
              {soundItems.map((item) =>
                laneBlock({
                  key: `sound:${item.id}`,
                  label: `♪ ${item.label}`,
                  start: item.start,
                  end: item.end,
                  top: (soundRows.rowOf.get(item.id) ?? 0) * (stickerRowH + 2),
                  height: stickerRowH,
                  selected: selectedSound === item.id,
                  palette: "sky",
                  onSelect: () => onSelectSound?.(item.id),
                  onTime: onSoundTime
                    ? (start, end) => onSoundTime(item.id, start, end)
                    : undefined,
                }),
              )}
            </div>
          )}

          {audioH > 0 && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute rounded-md bg-teal-950/60 text-teal-400"
              style={{ left: origin, width, top: audioTop, height: audioH }}
              viewBox={`0 0 ${Math.max(0.001, duration)} 1`}
              preserveAspectRatio="none"
            >
              <path
                d={peakPath}
                stroke="currentColor"
                strokeWidth={Math.max(0.004, peakStep * 0.55)}
                fill="none"
              />
            </svg>
          )}

          {!centered && (
            <div
              ref={playheadRef}
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-foreground"
              style={{ left: time * pps }}
            />
          )}
        </div>
      </div>

      {centered && (
        /* Fixed playhead in the middle; the track moves under it. */
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 -translate-x-1/2 bg-foreground"
          style={{ left: "50%" }}
        >
          <span className="absolute -left-[5px] top-0 h-3 w-3 rounded-full bg-foreground" />
        </div>
      )}

      {!words.length && !compact && !centered && (
        <p className="px-3 pb-3 text-xs text-muted-foreground">
          ยังไม่มีซับ — กด “สร้างซับด้วย AI” ในเมนูเครื่องมือ AI แล้วคำจะขึ้นที่นี่
        </p>
      )}
    </div>
  );
}
