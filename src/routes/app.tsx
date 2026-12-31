import { createFileRoute } from "@tanstack/react-router";
import { useAccount } from "@/lib/auth";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Captions,
  Download,
  FileDown,
  Loader2,
  Pause,
  Play,
  Sparkles,
  Upload,
  Wand2,
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
  Lock,
  Maximize2,
  X,
  Save,
  Volume2,
  VolumeX,
  Moon,
  Sun,
  AudioLines,
  Clapperboard,
  Type,
  Undo2,
  Redo2,
  Zap,
  SlidersHorizontal,
  Palette,
  LayoutTemplate,
  Music2,
  Pencil,
  Scissors,
  Copy,
  ListChecks,
  Trash2,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import { CaptionOverlay } from "@/components/editor/CaptionOverlay";
import { WordTimelineEditor } from "@/components/editor/WordTimelineEditor";
import { WordTrack, type TimelineLanes } from "@/components/editor/WordTrack";
import { MobileWordBar } from "@/components/editor/MobileWordBar";
import { moveWordTo } from "@/lib/word-actions";
import { Inspector, type ClipEditing } from "@/components/editor/Inspector";
import { SoundLibrary } from "@/components/editor/SoundLibrary";
import type { SoundEditing } from "@/components/editor/SoundClipControls";
import { useSoundPlayback } from "@/hooks/use-sound-playback";
import {
  makeSoundClip,
  previewSound,
  retimeSoundClip,
  soundName,
  restoreAudioSession,
  splitSoundClip,
  unlockAudio,
  type SoundClip,
} from "@/lib/sounds";
import { computePeaks, makeThumbnails } from "@/lib/media/timeline-assets";
import { CaptionList } from "@/components/editor/CaptionList";
import { StyleControls, SubtitleControls } from "@/components/editor/StyleControls";
import { StylePicker } from "@/components/editor/StylePicker";
import {
  alignWordsToSegments,
  baseStyle,
  assignClipIds,
  groupCaptions,
  captionShowsAt,
  joinCaptionWords,
  newClipId,
  type CaptionGroup,
  captionModeOf,
  LINE_BREAK,
  type CaptionStyle,
  type Word,
} from "@/lib/captions";
import {
  blobToBase64,
  addChunkOverlap,
  buildAsrChunks,
  decodeAudioFromFile,
  defaultSilenceOptions,
  detectQuiet,
  detectSpeechSegments,
  encodeSegmentsWav16k,
  encodeWav16k,
  invertSegments,
  reconcileSegmentsWithWords,
  splitSegmentsAtWordGaps,
  uncoveredSpeech,
  refineSpeechSegments,
  smoothSpeechSegments,
  type Segment,
} from "@/lib/media/audio";
import {
  alignTextToTiming,
  alignTextToTimingOnTimeline,
  closeSpeechGaps,
  forcedAlignWords,
  mapConcatTimeToTimeline,
  mergeAlignedChunks,
} from "@/lib/media/forced-align";
import type { TimedWord } from "@/lib/media/forced-align";
import { exportTrimmedWebm } from "@/lib/media/export-video";
import { exportBurnedVideo, targetSize, type ExportResolution } from "@/lib/media/export-burned";
import { DEFAULT_TRANSITIONS, type VideoTransitions } from "@/lib/media/burn-render";
import {
  SourceFileUnreadableError,
  exportWebCodecsVideo,
  supportsWebCodecsExport,
} from "@/lib/media/export-webcodecs";

import {
  buildCutListJson,
  buildEdl,
  buildFcpxml,
  buildSrt,
  download,
  keptDuration,
  mapToTrimmed,
} from "@/lib/export";
import { transcribeAudio } from "@/lib/transcribe.functions";
import { translateLines } from "@/lib/translate.functions";
import { clearProject, loadProject, saveProject } from "@/lib/project-store";
import {
  wordsToTranscript,
  buildRowWords,
  normalizeWordTimes,
  type SyncIssue,
} from "@/lib/caption-editing";
import { buildCapCutPackage } from "@/lib/capcut-package";
import { motionAt, type MotionKind } from "@/lib/media/motion";
import { Clocked, createPlaybackClock, nextBoundaryAfter } from "@/lib/playback-clock";
import { PlaybackDebug } from "@/components/editor/PlaybackDebug";
import { isPriming, markUserPlay, primeFirstFrame } from "@/lib/media/first-frame";
import { probeVideo } from "@/lib/media/frame-reader";
import { makePreviewProxy, needsPreviewProxy } from "@/lib/media/preview-proxy";
import { createSeeker } from "@/lib/media/seeker";
import {
  addSceneElement,
  buildScenes,
  reassignElementsAfterSplit,
  splitSceneAt,
  updateSceneElementFormat,
  updateSceneElementLayout,
  updateSceneElementAsset,
  type SceneAssetPatch,
  updateSceneElementMotionKind,
  updateSceneElementText,
  updateSceneElementTiming,
  type Scene,
  type SceneElement,
  type SceneElementKind,
} from "@/lib/scenes";
import { ScenesPanel } from "@/components/editor/ScenesPanel";
import { ViralTextOverlay } from "@/components/editor/ViralTextOverlay";
import { BrollOverlay } from "@/components/editor/BrollOverlay";

import { AccuracyPanel } from "@/components/editor/AccuracyPanel";
import { GlossaryManager } from "@/components/editor/GlossaryManager";
import { applyRulesToWords, parseGlossaryTerms, type LexRule } from "@/lib/lao-glossary";
import { buildAccuracyReport } from "@/lib/accuracy-report";
import { OneRunLogo } from "@/components/brand/OneRunLogo";
import { isAccountError } from "@/lib/account-shared";
import { runInOrderPool } from "@/lib/pool";
import { AccessGate } from "@/components/account/AccessGate";
import {
  CaptionColorControls,
  CaptionLayoutControls,
} from "@/components/editor/CaptionLayoutControls";
import {
  ExportMenu,
  loadExportPreset,
  TransitionSwitches,
  type ExportType,
} from "@/components/editor/ExportMenu";
import { StickerOverlay } from "@/components/editor/StickerOverlay";
import { StickerPanel } from "@/components/editor/StickerPanel";
import {
  DEFAULT_TEXT_FONT,
  EMOJIS,
  newStickerId,
  suggestEmojiStickers,
  type Sticker,
} from "@/lib/media/stickers";
import { MobileTextSheet } from "@/components/editor/MobileTextSheet";
import { mergedStyle, retimeWords, textClipGroup, textClipStyle } from "@/lib/text-clips";
import { groupMoveLimits } from "@/lib/clip-selection";
import {
  emptyVideoEdit,
  mergeRanges,
  partAt,
  removePart,
  restorePart,
  splitVideo,
  videoParts as cutVideoParts,
  type VideoEdit,
} from "@/lib/video-parts";
import { AccountMenu } from "@/components/account/AccountMenu";
import { TemplateItemsOverlay } from "@/components/editor/TemplateItemsOverlay";
import { TemplateItemsPanel } from "@/components/editor/TemplateItemsPanel";
import {
  ITEM_LABELS,
  lineKeys,
  videoBoxAt,
  videoBoxCss,
  type TemplateItem,
  type VideoBox,
} from "@/lib/template-items";
import { suggestTemplateCards } from "@/lib/template-ai.functions";
import { lookById, TEMPLATE_KINDS, templateById, templateOf, templateTheme } from "@/lib/templates";
import { safeLocalStorage } from "@/lib/safe-storage";
import { findFaceZone, type FaceZone } from "@/lib/face-zone";

export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: "OneRunAI — AI Short Video Editor" },
      {
        name: "description",
        content: "สร้างซับไตเติลอัตโนมัติแบบทีละคำ ใส่สไตล์ และส่งออกวิดีโอพร้อมโพสต์ด้วย OneRunAI",
      },
      { property: "og:title", content: "OneRunAI — AI Short Video Editor" },
      {
        property: "og:description",
        content: "ซับอัตโนมัติ ตัด dead-air และส่งออกไฟล์เข้า CapCut ในเครื่องมือเดียว",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GatedStudio,
});

function GatedStudio() {
  return (
    <AccessGate>
      <Studio />
    </AccessGate>
  );
}

type Tab =
  | "tools"
  | "templates"
  | "styles"
  | "customize"
  | "text"
  | "accuracy"
  | "scenes"
  | "stickers"
  | "audio"
  | "export";

/** Editor menu: each section opens its default tab; some sections hold sub-tabs. */
type Section = "ai" | "captions" | "templates" | "style" | "scenes" | "audio" | "export";

const SECTIONS: { id: Section; label: string; short: string; tab: Tab; icon: LucideIcon }[] = [
  { id: "ai", label: "เครื่องมือ AI", short: "AI", tab: "tools", icon: Sparkles },
  { id: "captions", label: "ซับไตเติล", short: "ซับ", tab: "text", icon: Captions },
  { id: "templates", label: "เทมเพลต", short: "เทมเพลต", tab: "templates", icon: LayoutTemplate },
  { id: "style", label: "สไตล์", short: "สไตล์", tab: "styles", icon: Palette },
  { id: "scenes", label: "ซีน & สติกเกอร์", short: "ซีน", tab: "scenes", icon: Clapperboard },
  { id: "audio", label: "เสียง", short: "เสียง", tab: "audio", icon: Music2 },
  { id: "export", label: "ส่งออก", short: "ส่งออก", tab: "export", icon: Download },
];

/**
 * Tabs that are all settings. On a phone the word timeline hides while one is
 * open: the panel had a sixth of the screen (166 px of 664 on an iPhone) and
 * templates and colours could not be seen at all.
 */
const SETTINGS_TABS: Tab[] = [
  "templates",
  "styles",
  "customize",
  "scenes",
  "stickers",
  "audio",
  "export",
];

function sectionOf(tab: Tab): Section {
  if (tab === "tools") return "ai";
  if (tab === "text" || tab === "accuracy") return "captions";
  if (tab === "styles" || tab === "customize") return "style";
  if (tab === "stickers") return "scenes";
  return tab;
}

type LangCode = "th" | "lo" | "en";

const LANGUAGES: { code: LangCode; label: string; font: string }[] = [
  { code: "th", label: "ไทย", font: "'Kanit', 'Noto Sans Thai', sans-serif" },
  { code: "lo", label: "ລາວ", font: "'Noto Sans Lao Looped', 'Noto Sans Lao', sans-serif" },
  { code: "en", label: "English", font: "'Inter', system-ui, sans-serif" },
];

/** How many subtitle chunks are transcribed at the same time. */
const TRANSCRIBE_CONCURRENCY = 3;
/** Longest wait for one chunk's transcription before asking again. */
const TRANSCRIBE_TIMEOUT_MS = 170_000;

/** Rejects when the promise has not settled within `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("ระบบถอดเสียงตอบช้าผิดปกติ")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function fmt(t: number) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t % 1) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/** Matches Tailwind's lg breakpoint, where the desktop layout starts. */
function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia("(min-width: 1024px)");
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

/** Templates the AI can fill with cards ("ทำให้เลย" picks among these). */
const AI_CARD_TEMPLATES = [
  "podcast",
  "explain",
  "reply",
  "top5",
  "sell",
  "glow",
  "diary",
  "tierlist",
] as const;
type AiCardTemplate = (typeof AI_CARD_TEMPLATES)[number];

type AutoStep = {
  key: "cut" | "captions" | "style" | "cards";
  label: string;
  state: "wait" | "run" | "done" | "skip" | "fail";
  note?: string | undefined;
};

function Studio() {
  const transcribeFn = useServerFn(transcribeAudio);
  // Surface engine failures (e.g. a bad API key) once instead of silently
  // returning lower-quality subtitles.
  const warnedRef = useRef(new Set<string>());
  const transcribe = useCallback(
    async (args: Parameters<typeof transcribeFn>[0]) => {
      const res = await transcribeFn(args);
      for (const warning of res.warnings ?? []) {
        if (warnedRef.current.has(warning)) continue;
        warnedRef.current.add(warning);
        toast.warning(warning, { duration: 6000 });
      }
      return res;
    },
    [transcribeFn],
  );
  const translate = useServerFn(translateLines);
  const suggestCardsFn = useServerFn(suggestTemplateCards);
  const videoRef = useRef<HTMLVideoElement>(null);
  /** The tool panel; a new tab starts at its top, not where the last one was scrolled. */
  const panelRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  /** เวลาคำที่ผู้ถอดเสียงวัดมาจริง (Scribe) บนไทม์ไลน์ต้นฉบับ */
  const measuredTimingRef = useRef<TimedWord[]>([]);
  /** ช่วงพูดดิบจาก energy analysis — ใช้เป็น input ของการถอดเสียงเสมอ
   *  (แยกจาก state `segments` ที่ถูก reconcile ด้วยเวลาคำแล้วสำหรับการตัดจริง)
   *  ถ้าปนกัน การกด "สร้างซับด้วย AI" ซ้ำจะสร้าง chunk จากช่วงที่ถูกขยาย/รวมไปแล้ว
   *  ทำให้บริบทที่ส่งเข้าโมเดลเพี้ยนและความแม่นยำตก */
  const analysisSegmentsRef = useRef<Segment[]>([]);
  /** where nobody speaks in the sound (no caption there), measured from the audio */
  const [quiet, setQuiet] = useState<Segment[]>([]);
  /** งานวิเคราะห์เสียงที่กำลังทำอยู่ของไฟล์ล่าสุด — ปุ่มถอดเสียงต้องรอให้เสร็จก่อน */
  const analysisPromiseRef = useRef<Promise<unknown> | null>(null);
  /** ระดับเสียงรบกวนพื้นหลังของคลิป ใช้เป็น threshold ของ noise gate ตอน export */

  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>("");
  /**
   * The light 720p copy a heavy clip (4K, Cinematic) plays from in the editor.
   * "checking" / "making" while it is decided or built; exports always read
   * the original file.
   */
  const [preview, setPreview] = useState<
    | { state: "checking" | "none" }
    | { state: "making"; ratio: number }
    | { state: "ready"; url: string; blob: Blob }
  >({ state: "none" });
  // Nothing plays while the copy is being made: on an iPhone a loaded 4K
  // <video> holds one of its few hardware decoders, which the copy needs.
  /**
   * Preview copies are tried out before everyone gets them: on with
   * `/app?proxy=1` (remembered on this device), off again with `?proxy=0`.
   */
  const [proxyEnabled] = useState(() => {
    if (typeof window === "undefined") return false;
    const asked = new URLSearchParams(window.location.search).get("proxy");
    const storage = safeLocalStorage();
    if (asked === "1") storage.setItem("onerun-preview-proxy", "1");
    if (asked === "0") storage.removeItem("onerun-preview-proxy");
    return storage.getItem("onerun-preview-proxy") === "1";
  });
  /**
   * iPhone converts a clip picked from Photos before handing it over
   * ("กำลังรับคลิปจากเครื่อง…"), slow for 4K. Developers report that a picker
   * allowing several files hands over the original instead. Tried out first:
   * on with `/app?fastpick=1` (remembered on this device), off with `?fastpick=0`.
   */
  const [fastPick] = useState(() => {
    if (typeof window === "undefined") return false;
    const asked = new URLSearchParams(window.location.search).get("fastpick");
    const storage = safeLocalStorage();
    if (asked === "1") storage.setItem("onerun-fast-pick", "1");
    if (asked === "0") storage.removeItem("onerun-fast-pick");
    return storage.getItem("onerun-fast-pick") === "1";
  });
  /** The person chose to play the original instead of waiting for the copy. */
  const previewSkipRef = useRef(false);
  const skipPreviewCopy = () => {
    previewSkipRef.current = true;
    setPreview({ state: "none" });
  };
  const previewSrc =
    preview.state === "ready" ? preview.url : preview.state === "none" ? videoUrl : undefined;
  const [duration, setDuration] = useState(0);
  /**
   * `clock` ticks with the video; `time` (React state) follows it only when
   * paused or when something on screen outside the preview changes (a word,
   * caption group, sticker or scene starts or ends), so playback does not
   * re-render the whole editor every frame.
   */
  const clock = useMemo(() => createPlaybackClock(), []);
  // ?debug=1 shows playback numbers on the preview (for phone stutter reports).
  const [debugPlayback, setDebugPlayback] = useState(false);
  useEffect(() => {
    setDebugPlayback(new URLSearchParams(window.location.search).get("debug") === "1");
  }, []);
  const [time, setCoarseTime] = useState(0);
  const setTime = useCallback(
    (t: number) => {
      clock.set(t);
      setCoarseTime(t);
    },
    [clock],
  );
  const [playing, setPlaying] = useState(false);
  /**
   * The person asked to play (set the moment they tap, before the video
   * really starts). iPhones take a moment to start playback; the timeline
   * must not treat its own scrolling in that moment as scrubbing.
   */
  const playIntentRef = useRef(false);
  playIntentRef.current = playing;
  const [frameHeight, setFrameHeight] = useState(0);
  const [frameWidth, setFrameWidth] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const previewSlotRef = useRef<HTMLDivElement>(null);
  const [previewSlot, setPreviewSlot] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [selectedSticker, setSelectedSticker] = useState<string | null>(null);
  /** several text clips selected at once (moved or deleted together) */
  const [multiClips, setMultiClips] = useState<{ kind: "caption" | "text"; id: string }[]>([]);
  /** phone: taps add or remove clips instead of opening one */
  const [multiMode, setMultiMode] = useState(false);
  /** Phone: the text clip (free text or caption line) open in the bottom edit sheet. */
  const [textSheet, setTextSheet] = useState<string | null>(null);
  /** Caption lines' own looks, by clip id, on top of the shared caption style. */
  const [clipStyles, setClipStyles] = useState<Record<string, Partial<CaptionStyle>>>({});
  /**
   * Bilingual subtitles: one translation line per caption clip, shown under
   * it with the same timing. `source` is the caption text it was made from,
   * so lines whose caption changed since can be translated again.
   */
  const [subtitles, setSubtitles] = useState<{
    lang: LangCode;
    lines: Record<string, { text: string; source: string }>;
  } | null>(null);
  /** The selected caption line (clip id). */
  const [selectedCaption, setSelectedCaption] = useState<string | null>(null);
  // sound effects from the sound library, and the one selected on the timeline
  const [sounds, setSounds] = useState<SoundClip[]>([]);
  /** cards and labels of a template (Podcast Cards…) */
  const [templateItems, setTemplateItems] = useState<TemplateItem[]>([]);
  /** the template card picked on the timeline (shown in the Template menu) */
  const [selectedTemplateItem, setSelectedTemplateItem] = useState<string | null>(null);
  const [selectedSound, setSelectedSound] = useState<string | null>(null);

  const [segments, setSegments] = useState<Segment[]>([]);
  const [transcript, setTranscript] = useState("");
  const [glossary, setGlossary] = useState("");
  const [lexRules, setLexRules] = useState<LexRule[]>([]);
  const [words, setWords] = useState<Word[]>([]);
  const [style, setStyle] = useState<CaptionStyle>(baseStyle);
  /**
   * Templates and "ทำให้เลย" are for paying members (monthly or yearly) and
   * admins; a free trial sees them locked. Until the account has loaded they
   * stay open (the server refuses the AI cards on its own).
   */
  const account = useAccount(true).data;
  const templatesUnlocked = !account || account.status === "paid" || account.isAdmin;
  const showMembersOnly = () =>
    toast.message('Template และปุ่ม "ทำให้เลย" สำหรับสมาชิกรายเดือนและรายปี', {
      description: "สมัครแพ็กเกจเพื่อใช้ template, การ์ดจาก AI และทำคลิปในคลิกเดียว",
      duration: 8000,
      action: { label: "ดูแพ็กเกจ", onClick: () => window.location.assign("/billing") },
    });
  const activeTemplate = templateOf(style);
  const cardsTemplate = activeTemplate ? !!templateById(activeTemplate.template)?.cards : false;
  const templateLookId = activeTemplate?.look ?? "butter";
  const templateId = cardsTemplate ? activeTemplate!.template : "podcast";
  /** where the head is in this clip (found on the device), for labels to keep off it */
  const [faceZone, setFaceZone] = useState<FaceZone | null>(null);
  const [faceStatus, setFaceStatus] = useState<"idle" | "looking" | "found" | "none">("idle");
  const [avoidFace, setAvoidFace] = useState(() => {
    try {
      return safeLocalStorage().getItem("onerun-avoid-face") !== "off";
    } catch {
      return true;
    }
  });
  const toggleAvoidFace = (on: boolean) => {
    setAvoidFace(on);
    try {
      safeLocalStorage().setItem("onerun-avoid-face", on ? "on" : "off");
    } catch {
      /* the choice just lasts this visit */
    }
  };
  const captionBand = useMemo(
    () => ({
      y0: Math.max(0, (style.posY - style.size * 1.4) / 100),
      y1: Math.min(1, (style.posY + style.size * 1.4) / 100),
    }),
    [style.posY, style.size],
  );
  const itemsTheme = useMemo(
    () => ({
      ...templateTheme(lookById(templateLookId), templateId),
      ...(avoidFace && faceZone ? { face: faceZone, avoid: captionBand } : {}),
    }),
    [templateLookId, templateId, avoidFace, faceZone, captionBand],
  );
  const stackOn = cardsTemplate && !!templateById(templateId)?.stack;
  const stackOptions = useMemo(
    () => ({ posY: style.posY, size: style.size, color: style.color }),
    [style.posY, style.size, style.color],
  );
  const [tab, setTab] = useState<Tab>("tools");
  /** phone: the timeline shown again in a settings tab (back to hidden on the next tab) */
  const [phoneTimeline, setPhoneTimeline] = useState(false);
  useEffect(() => setPhoneTimeline(false), [tab]);
  const phoneTimelineHidden = SETTINGS_TABS.includes(tab) && !phoneTimeline;
  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0 });
  }, [tab]);
  const [selectedWord, setSelectedWord] = useState<number | null>(null);
  // picking anything else on the timeline lets go of the sound
  useEffect(() => {
    if (selectedWord != null || selectedCaption || selectedSticker) setSelectedSound(null);
  }, [selectedWord, selectedCaption, selectedSticker]);
  const isDesktop = useIsDesktop();
  const [timelineThumbs, setTimelineThumbs] = useState<{ thumbs: string[]; step: number } | null>(
    null,
  );
  const [peaks, setPeaks] = useState<number[]>([]);
  const [languages, setLanguages] = useState<LangCode[]>(["th"]);

  const [captionsOn, setCaptionsOn] = useState(true);
  const [resolution, setResolution] = useState<ExportResolution>("1080");
  const [exportFps, setExportFps] = useState(30);
  const [exportType, setExportType] = useState<ExportType>("captions");
  const [transitions, setTransitions] = useState<VideoTransitions>(DEFAULT_TRANSITIONS);
  useEffect(() => {
    const preset = loadExportPreset();
    if (!preset) return;
    setResolution(preset.resolution);
    setExportFps(preset.fps);
    setExportType(preset.type);
    setTransitions(preset.transitions);
  }, []);
  useEffect(() => {
    const el = previewSlotRef.current;
    if (!el) return;
    const measure = () => setPreviewSlot({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** Tallest 9:16 (or TikTok-frame) player that fits the right column. */
  const desktopFrameHeight =
    isDesktop && !expanded && previewSlot.height > 0
      ? Math.floor(Math.min(previewSlot.height, previewSlot.width * (16 / 9)))
      : 0;
  const [autoResync, setAutoResync] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [retryingSync, setRetryingSync] = useState(false);
  const [savedInfo, setSavedInfo] = useState<{ savedAt: number; fileName: string } | null>(null);
  const [projectName, setProjectName] = useState("Untitled short");
  const [sceneElements, setSceneElements] = useState<SceneElement[]>([]);
  const [muted, setMuted] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  const restoredProjectRef = useRef(false);

  useEffect(() => {
    const storedTheme = safeLocalStorage().getItem("onerunai-theme");
    const useDark = storedTheme !== "light";
    setDarkMode(useDark);
    document.documentElement.classList.toggle("dark", useDark);
  }, []);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    safeLocalStorage().setItem("onerunai-theme", next ? "dark" : "light");
  };

  const [dropped, setDropped] = useState<string[]>([]);
  const [job, setJob] = useState<{
    label: string;
    ratio: number | null;
    note?: string | null;
  } | null>(null);
  const jobAbort = useRef<AbortController | null>(null);
  const [threshold, setThreshold] = useState(defaultSilenceOptions.thresholdDb);
  const [minSilence, setMinSilence] = useState(defaultSilenceOptions.minSilence);

  const [splitPoints, setSplitPoints] = useState<number[]>([]);
  /** CapCut-style cuts of the video and the pieces deleted from it */
  const [videoEdit, setVideoEdit] = useState<VideoEdit>(emptyVideoEdit);
  const [selectedPart, setSelectedPart] = useState<number | null>(null);
  const scenes = useMemo(
    () =>
      [...splitPoints]
        .sort((a, b) => a - b)
        .reduce((acc, t) => splitSceneAt(acc, t), buildScenes(segments, words)),
    [segments, words, splitPoints],
  );
  // turned-off scenes and deleted video pieces both stay out of preview and export
  const droppedRanges = useMemo(
    () =>
      mergeRanges([
        ...scenes
          .filter((s) => dropped.includes(s.id))
          .map((s) => ({ start: s.start, end: s.end })),
        ...videoEdit.removed,
      ]),
    [scenes, dropped, videoEdit.removed],
  );
  const isDropped = useCallback(
    (t: number) => droppedRanges.some((r) => t >= r.start - 0.001 && t <= r.end + 0.001),
    [droppedRanges],
  );
  /**
   * What goes into the export: the whole clip minus scenes the user turned
   * off. Silence cutting was removed (users trim in CapCut first); speech
   * segments are still detected, but only to split audio for transcription.
   */
  const outputSegments = useMemo(() => {
    if (!duration) return [];
    const ranges = [...droppedRanges].sort((a, b) => a.start - b.start);
    return invertSegments(ranges, duration);
  }, [droppedRanges, duration]);
  const visibleWords = useMemo(() => words.filter((w) => !isDropped(w.start)), [words, isDropped]);

  /** Parts left out of the export (turned-off scenes), skipped in the preview. */
  const silences = useMemo(
    () => (duration ? invertSegments(outputSegments, duration) : []),
    [outputSegments, duration],
  );

  const groups = useMemo(
    () =>
      groupCaptions(visibleWords, {
        captionMode: style.captionMode,
        wordsPerGroup: style.wordsPerGroup,
      }).map((g) => {
        const sub = g.id ? subtitles?.lines[g.id]?.text : undefined;
        const look = g.id ? clipStyles[g.id] : undefined;
        return look || sub
          ? { ...g, ...(look ? { style: look } : {}), ...(sub ? { sub } : {}) }
          : g;
      }),
    [visibleWords, style.captionMode, style.wordsPerGroup, clipStyles, subtitles],
  );
  /** the latest caption lines, for steps that run after a state update ("ทำให้เลย") */
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  /** Free text clips, drawn by the caption engine like captions. */
  const textGroups = useMemo(
    () => stickers.filter((s) => s.kind === "text").map(textClipGroup),
    [stickers],
  );
  const activeGroup = useMemo(
    () => groups.find((g) => time >= g.start && time <= g.end) ?? null,
    [groups, time],
  );
  const selectedWordValid =
    selectedWord != null && selectedWord < words.length ? selectedWord : null;
  /** Desktop: a word, text or sticker is selected, so its settings column shows. */
  const desktopInspector =
    isDesktop &&
    (selectedWordValid != null ||
      selectedCaption != null ||
      selectedSound != null ||
      stickers.some((sticker) => sticker.id === selectedSticker));
  /** The caption line around the selected word (for "re-transcribe this line"). */
  const selectedLineRange = useMemo(() => {
    const word = selectedWordValid != null ? words[selectedWordValid] : undefined;
    const group = word ? groups.find((g) => g.words.includes(word)) : undefined;
    return group
      ? { start: group.start, end: group.end }
      : { start: word?.start ?? 0, end: word?.end ?? 0 };
  }, [selectedWordValid, words, groups]);
  const timelineLanes = useMemo<TimelineLanes>(
    () => ({
      ...(timelineThumbs ? { thumbs: timelineThumbs.thumbs, thumbStep: timelineThumbs.step } : {}),
      ...(peaks.length ? { peaks, peakStep: 0.05 } : {}),
      // text clips: caption lines and free texts (purple track)
      texts: [
        // (lines get their clip ids right after loading; until then keep keys unique)
        ...groups.map((g, i) => ({
          id: g.id ?? `line-${i}`,
          kind: "caption" as const,
          label: joinCaptionWords(g.words, style.joinWords),
          start: g.start,
          end: g.end,
        })),
        ...textGroups.map((g, i) => ({
          id: g.id ?? `text-${i}`,
          kind: "text" as const,
          label: joinCaptionWords(g.words, true).replace(/\s+/g, " "),
          start: g.start,
          end: g.end,
        })),
      ],
      stickers: stickers
        .filter((sticker) => sticker.kind !== "text")
        .map((sticker) => ({
          id: sticker.id,
          start: sticker.start,
          end: sticker.end,
          label:
            sticker.kind === "emoji"
              ? (EMOJIS.find((emoji) => emoji.code === sticker.asset)?.char ?? "😀")
              : sticker.kind === "text"
                ? `T ${sticker.asset.replace(/\s+/g, " ").slice(0, 24)}`
                : "สติกเกอร์",
        })),
      sounds: sounds.map((clip) => ({
        id: clip.id,
        label: soundName(clip.sound),
        start: clip.start,
        end: clip.start + clip.duration,
      })),
      templates: templateItems.map((item) => {
        const text = (item.num ? `${item.num} ` : "") + item.text.replace(/[*\n]+/g, " ").trim();
        return {
          id: item.id,
          label: text ? `${ITEM_LABELS[item.kind]} · ${text}` : ITEM_LABELS[item.kind],
          start: item.start,
          end: item.end,
        };
      }),
    }),
    [timelineThumbs, peaks, stickers, groups, textGroups, style.joinWords, sounds, templateItems],
  );

  // Video thumbnails for the timeline, made in the background after a clip loads.
  // A heavy clip waits for its preview copy, which decodes many times faster.
  const thumbSource =
    preview.state === "ready" ? preview.blob : preview.state === "none" ? file : null;
  useEffect(() => {
    setTimelineThumbs(null);
    if (!thumbSource || !(duration > 0)) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      // Phones decode thumbnails with the same hardware as the preview, so
      // make fewer and hold off while the clip plays (it stuttered).
      const phone = window.matchMedia("(pointer: coarse)").matches;
      void makeThumbnails(thumbSource, duration, {
        max: phone ? 36 : 80,
        hold: () => alive && !!videoRef.current && !videoRef.current.paused,
        cancelled: () => !alive,
      }).then((result) => {
        if (alive && result) setTimelineThumbs(result);
      });
    }, 600);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [thumbSource, duration]);

  // Build the preview copy of a heavy clip in the background. Meanwhile the
  // person can already make subtitles; playing waits for it.
  useEffect(() => {
    setPreview({ state: file && proxyEnabled ? "checking" : "none" });
    previewSkipRef.current = false;
    if (!file || !proxyEnabled) return;
    let alive = true;
    let url = "";
    void (async () => {
      if (!(await needsPreviewProxy(file))) {
        if (alive) setPreview({ state: "none" });
        return;
      }
      if (!alive) return;
      setPreview({ state: "making", ratio: 0 });
      let shown = 0;
      const blob = await makePreviewProxy(file, {
        cancelled: () => !alive || previewSkipRef.current,
        onProgress: (ratio) => {
          // whole percents only: every update re-renders the editor
          if (!alive || previewSkipRef.current || Math.floor(ratio * 100) === shown) return;
          shown = Math.floor(ratio * 100);
          setPreview({ state: "making", ratio });
        },
      });
      if (!alive || previewSkipRef.current) return;
      if (!blob) {
        setPreview({ state: "none" }); // keep playing the original
        return;
      }
      const v = videoRef.current;
      if (v && v.currentTime > 0.05) restoreAtRef.current = v.currentTime;
      v?.pause();
      url = URL.createObjectURL(blob);
      setPreview({ state: "ready", url, blob });
    })();
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, proxyEnabled]);
  const activeGroupIndex = useMemo(
    () => groups.findIndex((g) => time >= g.start && time <= g.end),
    [groups, time],
  );
  const previewLineCount = useMemo(() => {
    if (!activeGroup) return 3;
    const manual = activeGroup.words.filter((w) => w.text === LINE_BREAK).length;
    if (manual) return manual + 1;
    const per = Math.max(0, Math.round(style.wordsPerLine ?? 0));
    const visible = activeGroup.words.filter((w) => w.text !== LINE_BREAK).length;
    return per > 0 ? Math.max(1, Math.ceil(visible / per)) : 1;
  }, [activeGroup, style.wordsPerLine]);

  // สถานะจริงของหน้าตัดต่อ ให้ชุดทดสอบ regression (guard:lao) อ่านผ่านเบราว์เซอร์ได้
  useEffect(() => {
    (window as unknown as { __shortcutState?: unknown }).__shortcutState = {
      words: visibleWords,
      groups,
      textGroups,
      style,
      duration,
      transcribing,
      analyzing,
      segmentCount: segments.length,
      segments,
      speechSegments: analysisSegmentsRef.current,
      quiet,
      outputSegments,
      stickers,
    };
  }, [
    quiet,
    visibleWords,
    groups,
    textGroups,
    style,
    duration,
    transcribing,
    analyzing,
    segments,
    outputSegments,
    stickers,
  ]);

  // measure preview frame for font scaling
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setFrameHeight(el.clientHeight);
      setFrameWidth(el.clientWidth);
      setFrameWidth(el.clientWidth);
    });
    ro.observe(el);
    setFrameHeight(el.clientHeight);
    return () => ro.disconnect();
  }, [videoUrl]);

  // playback clock + silence skipping
  const lastClockRef = useRef(0);
  const transformRef = useRef("");
  useEffect(() => {
    transformRef.current = ""; // a new <video> element starts untransformed
    clipRef.current = "";
  }, [videoUrl]);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const sceneElementsRef = useRef(sceneElements);
  sceneElementsRef.current = sceneElements;
  /** Tier List / Split Tutorial / Editorial Blue: where the video sits at a time */
  const videoBoxRef = useRef<(t: number) => VideoBox | null>(() => null);
  videoBoxRef.current = (t) => videoBoxAt(itemsTheme, templateItems, t);
  const clipRef = useRef("");
  /**
   * Times where something outside the preview changes during playback: the
   * caption list's current line, sound effects, the sticker and scene panels.
   * Word-by-word highlighting lives in the preview, which follows the clock.
   */
  const boundaries = useMemo(() => {
    const out: number[] = [];
    for (const g of groups) out.push(g.start, g.end);
    for (const st of stickers) out.push(st.start, st.end);
    for (const sc of scenes) out.push(sc.start, sc.end);
    return out.sort((a, b) => a - b);
  }, [groups, stickers, scenes]);
  const boundariesRef = useRef(boundaries);
  boundariesRef.current = boundaries;
  const coarseTimeRef = useRef({ time: -1, next: 0 });
  useEffect(() => {
    coarseTimeRef.current.next = -Infinity; // re-evaluate against the new list
  }, [boundaries]);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  /** Jumping over a cut right now: the last picture is held on top meanwhile. */
  const jumpingRef = useRef(false);
  const holdRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let raf = 0;
    /**
     * A hard cut over a deleted part, like CapCut. Fast-forwarding through it
     * showed the deleted frames flashing past; a bare seek flashed black or
     * froze on phones. So the last picture is drawn on a canvas over the
     * video, the video jumps, and the canvas goes once the new picture is up.
     */
    const jumpTo = (v: HTMLVideoElement, target: number) => {
      jumpingRef.current = true;
      const hold = holdRef.current;
      if (hold && v.videoWidth) {
        const w = v.clientWidth;
        const h = v.clientHeight;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        hold.width = Math.round(w * dpr);
        hold.height = Math.round(h * dpr);
        const ctx = hold.getContext("2d");
        if (ctx) {
          // object-fit: cover, like the video
          const scale = Math.max(hold.width / v.videoWidth, hold.height / v.videoHeight);
          const dw = v.videoWidth * scale;
          const dh = v.videoHeight * scale;
          try {
            ctx.drawImage(v, (hold.width - dw) / 2, (hold.height - dh) / 2, dw, dh);
            hold.style.transform = v.style.transform;
            hold.style.transformOrigin = v.style.transformOrigin;
            hold.style.clipPath = v.style.clipPath;
            hold.style.visibility = "visible";
          } catch {
            /* not drawable yet: just jump */
          }
        }
      }
      let done = false;
      const release = () => {
        if (done) return;
        done = true;
        jumpingRef.current = false;
        if (holdRef.current) holdRef.current.style.visibility = "hidden";
      };
      const onSeeked = () => {
        const withFrame = (
          v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }
        ).requestVideoFrameCallback;
        if (withFrame && !v.paused) withFrame.call(v, release);
        else window.setTimeout(release, 30);
      };
      v.addEventListener("seeked", onSeeked, { once: true });
      // never leave the picture frozen if the seek gets lost
      window.setTimeout(release, 1500);
      v.currentTime = target;
    };
    const tick = () => {
      const v = videoRef.current;
      if (v) {
        const t = v.currentTime;
        // Only while playing: scrubbing a paused video through a cut must not jump.
        const gap =
          silences.length && !v.paused
            ? silences.find((g) => t >= g.start && t < g.end - 0.03)
            : undefined;
        if (gap && !jumpingRef.current) {
          const next = outputSegments.find((s) => s.start >= gap.end - 0.001);
          jumpTo(v, next ? next.start : v.duration);
        }
        // ~30 updates a second is smooth for captions; phones run requestAnimationFrame
        // at 120Hz, and re-rendering that often made playback stutter.
        const now = v.currentTime;
        if (v.paused || Math.abs(now - lastClockRef.current) >= 1 / 30) {
          lastClockRef.current = now;
          clock.set(now);
        }
        // Scene motion on the preview, same formula as the export. Set on the
        // element directly so it does not need a React render.
        const motion = motionAt(now, scenesRef.current, sceneElementsRef.current);
        // a template that puts the video in a box (same placement as the export)
        const boxed = videoBoxCss(videoBoxRef.current(now), v.clientWidth, v.clientHeight);
        const transform = boxed
          ? boxed.transform
          : `scale(${motion.scale}) translate(${motion.translateX * 100}%, ${motion.translateY * 100}%)`;
        // Compare with what we last wrote: the browser normalises the style
        // string, and re-setting it every frame recomposited the video.
        if (transformRef.current !== transform) {
          transformRef.current = transform;
          v.style.transform = transform;
          v.style.transformOrigin = boxed ? boxed.transformOrigin : "";
        }
        const clip = boxed?.clipPath ?? "";
        if (clipRef.current !== clip) {
          clipRef.current = clip;
          v.style.clipPath = clip;
        }
        const coarse = coarseTimeRef.current;
        if (
          v.paused
            ? now !== coarse.time
            : now >= coarse.next || now < coarse.time || now - coarse.time >= 2
        ) {
          coarse.time = now;
          coarse.next = nextBoundaryAfter(boundariesRef.current, now);
          setCoarseTime(now);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [outputSegments, silences, clock]);

  /** Where the sound has speech, without changing the cuts (a reopened project). */
  const measureSpeech = useCallback(
    async (target: File) => {
      try {
        let buffer = audioBufferRef.current;
        if (!buffer) {
          buffer = await decodeAudioFromFile(target);
          audioBufferRef.current = buffer;
          setPeaks(computePeaks(buffer));
        }
        setQuiet(detectQuiet(buffer));
      } catch {
        /* no sound to read: captions follow the words only */
      }
    },
    [],
  );

  const analyze = useCallback(async (target: File, thresholdDb: number, minSil: number) => {
    setAnalyzing(true);
    try {
      let buffer = audioBufferRef.current;
      if (!buffer) {
        buffer = await decodeAudioFromFile(target);
        audioBufferRef.current = buffer;
        setPeaks(computePeaks(buffer));
      }
      const detected = detectSpeechSegments(buffer, {
        ...defaultSilenceOptions,
        thresholdDb,
        minSilence: minSil,
      });
      const segs = smoothSpeechSegments(detected, buffer.duration);
      if (!segs.length) throw new Error("ไม่พบช่วงเสียงพูด ลองลดค่าความไวเสียง");
      analysisSegmentsRef.current = segs;
      setQuiet(detectQuiet(buffer));
      setSegments(segs);
      setDuration((d) => d || buffer!.duration);
      return { buffer, segs };
    } catch (e) {
      const noSpeech = e instanceof Error && e.message.startsWith("ไม่พบช่วงเสียงพูด");
      toast.error(noSpeech ? e.message : "อ่านเสียงจากไฟล์นี้ไม่ได้ ลองไฟล์ MP4/WebM ที่มีเสียง");
      throw e;
    } finally {
      setAnalyzing(false);
    }
  }, []);

  /**
   * iPhones copy (and often convert) a video picked from Photos before the
   * page gets it, which can take many seconds for a long 4K clip. Show that
   * something is happening from the moment the picker closes.
   */
  const [receivingFile, setReceivingFile] = useState(false);
  const pickerOpenRef = useRef(false);
  const openFilePicker = () => {
    pickerOpenRef.current = true;
    fileInputRef.current?.click();
  };
  useEffect(() => {
    const input = fileInputRef.current;
    const onBack = () => {
      if (!pickerOpenRef.current || document.visibilityState !== "visible") return;
      // Give a quick pick a moment to arrive before showing the overlay.
      window.setTimeout(() => {
        if (pickerOpenRef.current) setReceivingFile(true);
      }, 400);
    };
    const onCancel = () => {
      pickerOpenRef.current = false;
      setReceivingFile(false);
    };
    window.addEventListener("focus", onBack);
    document.addEventListener("visibilitychange", onBack);
    input?.addEventListener("cancel", onCancel);
    return () => {
      window.removeEventListener("focus", onBack);
      document.removeEventListener("visibilitychange", onBack);
      input?.removeEventListener("cancel", onCancel);
    };
  }, []);
  useEffect(() => {
    if (!receivingFile) return;
    const timer = window.setTimeout(() => {
      pickerOpenRef.current = false;
      setReceivingFile(false);
      toast.error("ยังไม่ได้รับคลิปจากเครื่อง ลองเลือกใหม่ หรือเลือกผ่าน “Choose File”");
    }, 120_000);
    return () => window.clearTimeout(timer);
  }, [receivingFile]);
  // Set on the element, not in JSX: the server renders without it.
  useEffect(() => {
    if (fileInputRef.current) fileInputRef.current.multiple = fastPick;
  }, [fastPick]);
  const takePickedFile = (input: HTMLInputElement) => {
    const f = input.files?.[0];
    if (!f) return;
    if ((input.files?.length ?? 0) > 1) toast.message("เลือกมาหลายคลิป ระบบใช้คลิปแรก");
    pickerOpenRef.current = false;
    setReceivingFile(false);
    // Clear the input so choosing the same file again still fires onChange.
    input.value = "";
    void onPickFile(f);
  };

  /** Pick the same clip again after the browser lost access to it, keeping the work. */
  const relinkSourceFile = () => {
    restoredProjectRef.current = true;
    openFilePicker();
  };

  const onPickFile = async (picked: File) => {
    // On a computer the browser reads the picked file from disk again at
    // export time, which fails ("Failed to fetch") once it is moved, re-saved
    // or is a cloud-drive placeholder. A copy in memory cannot go missing.
    // Phones already hand the page its own copy, and need the memory; a
    // clip over 1 GB would not fit in it either.
    const f =
      window.matchMedia("(pointer: fine)").matches && picked.size <= 1024 * 1024 * 1024
        ? await picked
            .arrayBuffer()
            .then(
              (data) =>
                new File([data], picked.name, {
                  type: picked.type,
                  lastModified: picked.lastModified,
                }),
            )
            .catch(() => picked)
        : picked;
    audioBufferRef.current = null;
    lastClockRef.current = 0; // a new clip must not be "restored" to the old one's spot
    setPeaks([]);
    // ไฟล์ใหม่ต้องไม่ใช้ผลวิเคราะห์ของไฟล์เก่า ไม่งั้นการกดถอดเสียงทันที
    // จะได้ช่วงพูดของคลิปก่อนหน้า → ซับออกมาไม่ครบ
    analysisSegmentsRef.current = [];
    setQuiet([]);
    measuredTimingRef.current = [];
    setFile(f);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(f);
    });
    // Without a preview copy a 4K phone clip is heavy for the browser: the
    // preview can stutter and an iPhone may close the page while exporting.
    if (!proxyEnabled) {
      void probeVideo(f).then((probe) => {
        if (probe && Math.min(probe.width, probe.height) >= 2000) {
          toast.warning(
            "คลิปนี้เป็น 4K ไฟล์หนักมาก พรีวิวอาจกระตุก และ iPhone อาจปิดหน้าเว็บตอนส่งออก — แนะนำตั้งกล้องเป็น 1080p 30fps (ตั้งค่า › กล้อง › บันทึกวิดีโอ) หรือส่งออกที่ 1080",
            { duration: 12_000 },
          );
        }
      });
    }
    const preserveRestored = restoredProjectRef.current;
    restoredProjectRef.current = false;
    if (!preserveRestored) {
      setWords([]);
      setTranscript("");
      setSegments([]);
      setDropped([]);
      setSceneElements([]);
      setStickers([]);
      setSplitPoints([]);
      setVideoEdit(emptyVideoEdit());
      setSelectedPart(null);
      setProjectName(f.name.replace(/\.[^.]+$/, ""));
    }
    setTime(0);
    if (preserveRestored) {
      analysisPromiseRef.current = null;
      // the saved cuts stay; only learn where the sound has speech, so
      // captions hide where nobody speaks in a reopened project too
      void measureSpeech(f);
      return;
    }
    const pending = analyze(f, threshold, minSilence).catch(() => undefined);
    analysisPromiseRef.current = pending;
    await pending;
    if (analysisPromiseRef.current === pending) analysisPromiseRef.current = null;
  };

  // ── บันทึกงานอัตโนมัติ (ช่วงที่ตัด + ซับที่แก้แล้ว) ก่อนปิดหน้า ──────────
  useEffect(() => {
    setSavedInfo(loadProject());
  }, []);

  const snapshot = useCallback(
    () => ({
      fileName: file?.name ?? "clip",
      duration,
      segments,
      words,
      transcript,
      glossary,
      lexRules,
      style,
      languages,
      threshold,
      minSilence,
      dropped,
      sceneElements,
      stickers,
      splitPoints,
      videoEdit,
      projectName,
      sounds,
      clipStyles,
      subtitles,
      templateItems,
    }),
    [
      file,
      duration,
      segments,
      words,
      transcript,
      glossary,
      lexRules,
      style,
      languages,
      threshold,
      minSilence,
      dropped,
      sceneElements,
      stickers,
      splitPoints,
      videoEdit,
      projectName,
      sounds,
      clipStyles,
      subtitles,
      templateItems,
    ],
  );

  useEffect(() => {
    if (!segments.length && !words.length) return;
    const t = setTimeout(() => saveProject(snapshot()), 800);
    return () => clearTimeout(t);
  }, [snapshot, segments.length, words.length]);

  useEffect(() => {
    const onLeave = () => {
      if (segments.length || words.length) saveProject(snapshot());
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [snapshot, segments.length, words.length]);

  const restoreProject = () => {
    const p = loadProject();
    if (!p) {
      toast.error("ไม่มีงานที่บันทึกไว้");
      return;
    }
    setSegments(p.segments);
    setWords(p.words);
    setTranscript(p.transcript);
    setGlossary(p.glossary ?? "");
    setLexRules(p.lexRules ?? []);
    setStyle(p.style);
    setLanguages((p.languages as LangCode[]).length ? (p.languages as LangCode[]) : ["th"]);
    setThreshold(p.threshold);
    setMinSilence(p.minSilence);
    setDropped(p.dropped ?? []);
    setSceneElements(p.sceneElements ?? []);
    setStickers(p.stickers ?? []);
    setSplitPoints(p.splitPoints ?? []);
    setVideoEdit(p.videoEdit ?? emptyVideoEdit());
    setSelectedPart(null);
    setProjectName(p.projectName ?? p.fileName.replace(/\.[^.]+$/, ""));
    restoredProjectRef.current = true;
    setSounds(p.sounds ?? []);
    setClipStyles(p.clipStyles ?? {});
    setTemplateItems(p.templateItems ?? []);
    setSubtitles(
      p.subtitles && LANGUAGES.some((l) => l.code === p.subtitles?.lang)
        ? { lang: p.subtitles.lang as LangCode, lines: p.subtitles.lines ?? {} }
        : null,
    );
    setDuration((d) => d || p.duration);
    setCaptionsOn(true);
    toast.success(`โหลดงานที่บันทึกไว้ (${p.fileName}) แล้ว — อัปโหลดคลิปเดิมเพื่อดูพรีวิว`);
  };

  // ── ซับแปล: เพิ่มบรรทัดคำแปลใต้ซับเดิม (จังหวะเดียวกับซับต้นฉบับ) ──────
  /** The caption text a translation is made from (and checked against). */
  const subtitleSource = (group: CaptionGroup) =>
    joinCaptionWords(group.words, true).replace(/\n/g, " ");
  const translateCaptions = async (target: LangCode, { quiet = false } = {}) => {
    const captionGroups = groups.filter((g) => !g.free && g.id);
    if (!captionGroups.length) {
      if (!quiet) toast.error("ยังไม่มีซับให้แปล");
      return;
    }
    // Same language again: only lines that are new or whose caption changed.
    // A line split differently (words per line changed) gets a new id, so a
    // line with the same words reuses the translation made for it before.
    const keep = { ...(subtitles?.lang === target ? subtitles.lines : {}) };
    const bySource = new Map(Object.values(keep).map((line) => [line.source, line]));
    for (const g of captionGroups) {
      const line =
        keep[g.id!]?.source === subtitleSource(g) ? null : bySource.get(subtitleSource(g));
      if (line) keep[g.id!] = line;
    }
    const todo = captionGroups.filter((g) => keep[g.id!]?.source !== subtitleSource(g));
    const lang = LANGUAGES.find((l) => l.code === target);
    if (!todo.length) {
      if (quiet) setSubtitles({ lang: target, lines: keep });
      else toast.info(`ซับแปลภาษา${lang?.label ?? target} ครบทุกบรรทัดแล้ว`);
      return;
    }
    setTranslating(true);
    const id = toast.loading(quiet ? "กำลังแปลซับให้ตรงกับบรรทัดใหม่…" : "กำลังแปลซับ…");
    try {
      const sources = todo.map(subtitleSource);
      const translated: string[] = [];
      const size = 40;
      for (let i = 0; i < sources.length; i += size) {
        const res = await translate({ data: { lines: sources.slice(i, i + size), target } });
        translated.push(...res.lines);
      }
      const lines = { ...keep };
      todo.forEach((g, i) => {
        lines[g.id!] = { text: (translated[i] ?? "").trim(), source: sources[i]! };
      });
      setSubtitles({ lang: target, lines });
      // the translation line uses its language's font unless one was chosen
      setStyle((s) => ({
        ...s,
        subFontFamily: subtitles?.lang === target && s.subFontFamily ? s.subFontFamily : lang?.font,
      }));
      toast.success(
        quiet ? "แปลซับตามบรรทัดใหม่แล้ว" : `เพิ่มซับแปลภาษา${lang?.label ?? target}แล้ว`,
        { id },
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "แปลไม่สำเร็จ", { id });
    } finally {
      setTranslating(false);
    }
  };
  const resubtitleRef = useRef(false);
  const translateCaptionsRef = useRef(translateCaptions);
  translateCaptionsRef.current = translateCaptions;
  useEffect(() => {
    if (!resubtitleRef.current || !subtitles) return;
    resubtitleRef.current = false;
    void translateCaptionsRef.current(subtitles.lang, { quiet: true });
  }, [groups, subtitles]);
  const editSubtitle = (groupId: string, text: string) =>
    setSubtitles((current) => {
      if (!current) return current;
      const group = groups.find((g) => g.id === groupId);
      return {
        ...current,
        lines: {
          ...current.lines,
          [groupId]: {
            text,
            source: group ? subtitleSource(group) : (current.lines[groupId]?.source ?? ""),
          },
        },
      };
    });

  const runTranscribe = async (): Promise<boolean> => {
    if (!file) {
      toast.error("อัปโหลดคลิปก่อน");
      return false;
    }
    setTranscribing(true);
    try {
      // ถ้าไฟล์ยังวิเคราะห์ไม่เสร็จ ต้องรอให้เสร็จก่อน ไม่งั้นจะถอดเสียงจาก
      // ช่วงพูดที่ยังไม่ครบ (หรือของไฟล์ก่อนหน้า) แล้วซับออกมาไม่ครบ
      if (analysisPromiseRef.current) await analysisPromiseRef.current.catch(() => undefined);
      let buffer = audioBufferRef.current;
      // ใช้ช่วงพูดดิบเสมอ ไม่ใช่ช่วงที่ reconcile แล้ว เพื่อไม่ให้การถอดเสียงรอบถัดไปเพี้ยน
      let segs = analysisSegmentsRef.current.length ? analysisSegmentsRef.current : [];
      if (!buffer || !segs.length) {
        const r = await analyze(file, threshold, minSilence);
        buffer = r.buffer;
        segs = r.segs;
      }
      const lang = languages[0] ?? "th";
      // ถอดเสียงทีละวลี (รวมช่วงพูดที่ต่อเนื่องกัน) เพื่อให้โมเดลมีบริบทพอ
      // และคำยังยึดกับช่วงเวลาที่พูดจริง
      const transcriptionSegments = refineSpeechSegments(buffer, segs, lang === "lo" ? 12 : 8);
      // Longer chunks mean far fewer AI calls (and rate limits): Thai/English
      // go to Scribe, which handles long audio and returns word times; Lao
      // runs several engines per chunk, so it stays a little shorter.
      const baseChunks = buildAsrChunks(transcriptionSegments, buffer.duration, {
        // Lao: long audio makes the models drop the end of what was said.
        min: lang === "lo" ? 5 : 20,
        max: lang === "lo" ? 14 : 45,
        gap: lang === "lo" ? 0.8 : 0.55,
        pad: lang === "lo" ? 0.25 : 0.12,
      });
      const chunks =
        lang === "lo" ? addChunkOverlap(baseChunks, buffer.duration, 0.38) : baseChunks;
      const allWords: Word[] = [];
      const texts: string[] = [];
      // เก็บเวลาคำที่วัดได้จริง (Scribe) บนไทม์ไลน์ต้นฉบับ ไว้ใช้ตอนแก้ข้อความ
      const measured: TimedWord[] = [];

      /** ถอดเสียงหนึ่ง chunk พร้อมลองซ้ำอัตโนมัติ (ห้ามปล่อยให้ช่วงไหนหายเงียบ ๆ) */
      const transcribeChunk = async (chunkSegs: Segment[], attempts: number) => {
        const wav = encodeSegmentsWav16k(buffer!, chunkSegs, false);
        if (wav.size < 4096) return { skipped: true as const };
        const b64 = await blobToBase64(wav);
        const terms = parseGlossaryTerms(glossary);
        let lastError: unknown = null;
        for (let attempt = 0; attempt < attempts; attempt++) {
          try {
            // The server gives up on a slow AI provider well before this; a
            // request still open now is lost, so try again instead of waiting.
            const res = await withTimeout(
              transcribe({
                data: {
                  audioBase64: b64,
                  language: lang,
                  context: texts.join(" ").slice(-600),
                  glossary: terms,
                },
              }),
              TRANSCRIBE_TIMEOUT_MS,
            );
            // nobody speaks here (breath, noise): no subtitles, and no retry
            if (res.noSpeech) return { skipped: true as const };
            const text = (res.text ?? "").trim();
            if (!text) {
              lastError = new Error("empty");
              continue;
            }
            const chunkDur = chunkSegs.reduce((n, s) => n + (s.end - s.start), 0);
            for (const word of res.words ?? []) {
              const start = mapConcatTimeToTimeline(word.start, chunkSegs);
              measured.push({
                text: word.text,
                start,
                end: Math.max(start + 0.06, mapConcatTimeToTimeline(word.end, chunkSegs)),
              });
            }
            const timed = alignTextToTimingOnTimeline(text, res.words ?? [], chunkSegs);
            const aligned = (timed ?? forcedAlignWords(buffer!, chunkSegs, text, chunkDur)).map(
              (word) => {
                const acoustic = word.confidence ?? 0.5;
                const confidence = Math.max(
                  0.15,
                  Math.min(0.99, acoustic * 0.62 + res.agreement * 0.38),
                );
                return {
                  ...word,
                  confidence,
                  confidenceLabel:
                    confidence >= 0.78
                      ? ("high" as const)
                      : confidence >= 0.52
                        ? ("review" as const)
                        : ("low" as const),
                };
              },
            );
            return { skipped: false as const, text, aligned };
          } catch (error) {
            // No access / no quota: retrying the other chunks cannot help.
            if (isAccountError(error)) throw error;
            lastError = error;
          }
        }
        return { failed: true as const, error: lastError };
      };

      if (chunks.length) {
        const missing: Segment[][] = [];
        const progressId = toast.loading(`กำลังถอดเสียง 0/${chunks.length} ช่วง…`);
        let done = 0;
        try {
          // Chunks run in parallel; each one gets whatever earlier text has
          // already been committed as spelling context.
          await runInOrderPool(
            chunks.length,
            TRANSCRIBE_CONCURRENCY,
            async (i) => {
              const out = await transcribeChunk(chunks[i]!, 2);
              done++;
              toast.loading(`กำลังถอดเสียง ${done}/${chunks.length} ช่วง…`, { id: progressId });
              return out;
            },
            (i, out) => {
              if ("skipped" in out && out.skipped) return;
              if ("failed" in out) {
                missing.push(chunks[i]!);
                return;
              }
              texts.push(out.text);
              const merged = mergeAlignedChunks(allWords, out.aligned);
              allWords.splice(0, allWords.length, ...merged);
              setTranscript(texts.join(" "));
              setWords([...allWords]);
            },
          );
        } finally {
          toast.dismiss(progressId);
        }

        // ด่านสุดท้าย: ช่วงไหนยังไม่มีคำ ให้ลองใหม่อีกครั้งก่อนแสดงผล
        const stillMissing: Segment[][] = [];
        await runInOrderPool(
          missing.length,
          TRANSCRIBE_CONCURRENCY,
          (i) => transcribeChunk(missing[i]!, 1),
          (i, out) => {
            if ("skipped" in out && out.skipped) return;
            if ("failed" in out) {
              stillMissing.push(missing[i]!);
              return;
            }
            texts.push(out.text);
            allWords.push(...out.aligned);
            allWords.sort((a, b) => a.start - b.start);
            setWords([...allWords]);
          },
        );
        // Safety net: speech the engines skipped (often the end of a chunk).
        // The analysis heard voice there but no word landed in it, so send
        // just that part again.
        const skipped = uncoveredSpeech(segs, allWords).slice(0, 8);
        if (skipped.length) {
          const pad = 0.2;
          await runInOrderPool(
            skipped.length,
            TRANSCRIBE_CONCURRENCY,
            (i) =>
              transcribeChunk(
                [
                  {
                    start: Math.max(0, skipped[i]!.start - pad),
                    end: Math.min(buffer!.duration, skipped[i]!.end + pad),
                  },
                ],
                1,
              ),
            (_i, out) => {
              if (!("aligned" in out) || !out.aligned?.length) return;
              // The gap sits between existing words: add only words that do
              // not overlap them, then keep time order.
              const fill = out.aligned.filter(
                (word) =>
                  !allWords.some(
                    (other) => word.start < other.end - 0.02 && word.end > other.start + 0.02,
                  ),
              );
              if (!fill.length) return;
              texts.push(fill.map((word) => word.text).join(" "));
              allWords.push(...fill);
              allWords.sort((a, b) => a.start - b.start);
              setWords([...allWords]);
            },
          );
        }

        if (stillMissing.length) {
          const ranges = stillMissing
            .map(
              (segs2) =>
                `${(segs2[0]?.start ?? 0).toFixed(1)}–${(segs2[segs2.length - 1]?.end ?? 0).toFixed(1)} วิ`,
            )
            .join(", ");
          toast.error(
            `ถอดเสียงไม่สำเร็จ ${stillMissing.length} ช่วง (${ranges}) — กด "สร้างซับด้วย AI" อีกครั้งเพื่อลองช่วงที่ขาด`,
          );
        }
      } else {
        const wav = encodeWav16k(buffer);
        if (wav.size < 4096) throw new Error("ไฟล์เสียงสั้นเกินไป");
        const b64 = await blobToBase64(wav);
        const res = await transcribe({
          data: { audioBase64: b64, language: lang, glossary: parseGlossaryTerms(glossary) },
        });
        const text = (res.text ?? "").trim();
        if (text) {
          texts.push(text);
          for (const word of res.words ?? []) {
            const start = mapConcatTimeToTimeline(word.start, segs);
            measured.push({
              text: word.text,
              start,
              end: Math.max(start + 0.06, mapConcatTimeToTimeline(word.end, segs)),
            });
          }
          allWords.push(
            ...(alignTextToTimingOnTimeline(text, res.words ?? [], segs) ??
              forcedAlignWords(buffer!, segs, text, buffer!.duration)),
          );
        }
      }

      measuredTimingRef.current = measured.sort((a, b) => a.start - b.start);
      if (!allWords.length) throw new Error("ไม่พบคำพูดในคลิป");
      // ปิดช่องว่างที่ยังมีเสียงพูดจริง (เกิดที่รอยต่อ chunk: คำครบแต่เวลาหดเข้าใน)
      // Only where Scribe heard words: noise and music pass the energy check.
      allWords.splice(
        0,
        allWords.length,
        ...closeSpeechGaps(allWords, segs, measured.length ? { heard: measured } : {}),
      );
      // งาน A: ใช้เวลาคำจริงขยายขอบช่วงพูด ไม่ให้ energy gate ตัดพยางค์ต้น/ท้ายขาด

      // Measured word times (Scribe) show every pause, even in a noisy place,
      // so cuts come from the words; estimated times only nudge the edges.
      const reconciled = measured.length
        ? splitSegmentsAtWordGaps(segs, measured, {
            minGap: Math.max(0.25, minSilence),
            duration: buffer.duration,
          })
        : reconcileSegmentsWithWords(segs, allWords, { duration: buffer.duration });
      if (reconciled.length) setSegments(reconciled);
      const ruled = applyRulesToWords(allWords, lexRules);
      if (ruled.changed) setLexRules(ruled.rules);
      setTranscript(wordsToTranscript(ruled.words));
      setWords(ruled.words);
      setCaptionsOn(true);
      toast.success("สร้างซับไตเติลเรียบร้อย");
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ถอดเสียงไม่สำเร็จ");
      return false;
    } finally {
      setTranscribing(false);
    }
  };

  const previewRange = (start: number, end: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, start - 0.18);
    markUserPlay(video);
    if (sounds.length) unlockAudio();
    void video.play();
    setPlaying(true);
    window.setTimeout(
      () => {
        if (video.currentTime <= end + 0.5) {
          video.pause();
          setPlaying(false);
        }
      },
      Math.max(650, (end - start + 0.7) * 1000),
    );
  };

  const retrySyncIssues = async (issues: SyncIssue[]) => {
    if (!file || !audioBufferRef.current) {
      toast.error("อัปโหลดคลิปก่อนตรวจซิงก์");
      return;
    }
    const lowConfidence = words.flatMap((word, index) =>
      word.confidenceLabel === "low"
        ? [{ index, start: word.start, end: word.end, reason: "ความมั่นใจต่ำ" }]
        : [],
    );
    if (!issues.length && !lowConfidence.length) {
      toast.success("เวลาซับเรียงต่อเนื่องดี ไม่พบจุดผิดปกติ");
      return;
    }
    setRetryingSync(true);
    const id = toast.loading(
      `กำลังลองใหม่ ${new Set([...issues, ...lowConfidence].map((issue) => issue.index)).size} ช่วง…`,
    );
    try {
      let next = [...words];
      const queue = [...issues, ...lowConfidence].filter(
        (issue, index, all) =>
          all.findIndex((candidate) => candidate.index === issue.index) === index,
      );
      for (const issue of queue.slice(0, 12)) {
        const old = next[issue.index];
        if (!old) continue;
        const region = {
          start: Math.max(0, old.start - 0.45),
          end: Math.min(duration, old.end + 0.45),
        };
        const wav = encodeSegmentsWav16k(audioBufferRef.current, [region]);
        if (wav.size < 2048) continue;
        const localContext = next
          .slice(Math.max(0, issue.index - 5), issue.index)
          .map((word) => word.text)
          .join(" ");
        const terms = parseGlossaryTerms(glossary);
        const res = await transcribe({
          data: {
            audioBase64: await blobToBase64(wav),
            language: languages[0] ?? "th",
            context: localContext,
            glossary: terms,
            fresh: true,
          },
        });
        const replacementText = res.text ?? old.text;
        const replacements =
          alignTextToTimingOnTimeline(replacementText, res.words ?? [], [region]) ??
          forcedAlignWords(
            audioBufferRef.current,
            [region],
            replacementText,
            region.end - region.start,
          );
        if (replacements.length)
          next = [...next.slice(0, issue.index), ...replacements, ...next.slice(issue.index + 1)];
      }
      next.sort((a, b) => a.start - b.start);
      setWords(next);
      setTranscript(wordsToTranscript(next));
      toast.success(`ตรวจและซิงก์ใหม่ ${Math.min(queue.length, 12)} ช่วงแล้ว`, { id });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ตรวจซิงก์ไม่สำเร็จ", { id });
    } finally {
      setRetryingSync(false);
    }
  };

  /** ถอดเสียงใหม่เฉพาะช่วงเวลาที่เลือก แทนการถอดใหม่ทั้งไฟล์ */
  const retranscribeRange = async (start: number, end: number) => {
    const buffer = audioBufferRef.current;
    if (!buffer) {
      toast.error("อัปโหลดคลิปก่อนถอดเสียงใหม่");
      return;
    }
    const region = {
      start: Math.max(0, start - 0.2),
      end: Math.min(duration || buffer.duration, end + 0.2),
    };
    if (region.end - region.start < 0.25) {
      toast.error("ช่วงสั้นเกินไป");
      return;
    }
    setRetryingSync(true);
    const id = toast.loading(
      `กำลังถอดเสียงใหม่ ${region.start.toFixed(1)}s – ${region.end.toFixed(1)}s…`,
    );
    try {
      const wav = encodeSegmentsWav16k(buffer, [region], false);
      if (wav.size < 2048) throw new Error("เสียงในช่วงนี้น้อยเกินไป");
      const before = words.filter((word) => word.end <= region.start);
      const after = words.filter((word) => word.start >= region.end);
      const context = before
        .slice(-8)
        .map((word) => word.text)
        .join(" ");
      const res = await transcribe({
        data: {
          audioBase64: await blobToBase64(wav),
          language: languages[0] ?? "th",
          context,
          glossary: parseGlossaryTerms(glossary),
          fresh: true,
        },
      });
      const text = (res.text ?? "").trim();
      if (!text) throw new Error("ไม่พบคำพูดในช่วงนี้");
      const timed = alignTextToTimingOnTimeline(text, res.words ?? [], [region]);
      const aligned = (
        timed ?? forcedAlignWords(buffer, [region], text, region.end - region.start)
      ).map((word) => {
        const acoustic = word.confidence ?? 0.5;
        const confidence = Math.max(0.15, Math.min(0.99, acoustic * 0.62 + res.agreement * 0.38));
        return {
          ...word,
          confidence,
          confidenceLabel:
            confidence >= 0.78
              ? ("high" as const)
              : confidence >= 0.52
                ? ("review" as const)
                : ("low" as const),
        };
      });
      const ruled = applyRulesToWords(
        [...before, ...aligned, ...after].sort((a, b) => a.start - b.start),
        lexRules,
      );
      if (ruled.changed) setLexRules(ruled.rules);
      setWords(ruled.words);
      setTranscript(wordsToTranscript(ruled.words));
      toast.success(`ถอดเสียงใหม่ ${aligned.length} คำในช่วงนี้แล้ว`, { id });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ถอดเสียงใหม่ไม่สำเร็จ", { id });
    } finally {
      setRetryingSync(false);
    }
  };

  /** ถอดใหม่ทุกช่วงที่ความมั่นใจต่ำหรือ alignment เพี้ยน */
  const retranscribeWeakSpots = async () => {
    const report = buildAccuracyReport(words, segments, duration, languages[0] ?? "th");
    const weak = report.spans.filter((span) => span.low > 0 || span.review > 1).slice(0, 8);
    if (!weak.length) {
      toast.success("ไม่พบช่วงที่ต้องถอดใหม่");
      return;
    }
    for (const span of weak) await retranscribeRange(span.start, span.end);
    toast.success(`ถอดใหม่ ${weak.length} ช่วงที่อ่อนแล้ว`);
  };

  /** ตัวช่วยจัดการงานเรนเดอร์: มีสถานะ % และปุ่มยกเลิกจริง */
  const runJob = async (
    label: string,
    work: (signal: AbortSignal, onProgress: (r: number) => void) => Promise<void>,
  ) => {
    const controller = new AbortController();
    jobAbort.current = controller;
    // the preview would compete with the job for the phone's video hardware
    videoRef.current?.pause();
    playIntentRef.current = false;
    setPlaying(false);
    setRendering(true);
    setJob({ label, ratio: 0 });
    try {
      // At most ~4 updates a second: each one re-renders the whole editor,
      // which takes time away from the render itself.
      let shown = -1;
      let shownAt = 0;
      await work(controller.signal, (r) => {
        const ratio = Math.max(0, Math.min(1, r));
        const now = performance.now();
        if (ratio < 1 && now - shownAt < 250 && Math.abs(ratio - shown) < 0.05) return;
        shown = ratio;
        shownAt = now;
        setJob((current) => ({ label, ratio, note: current?.note ?? null }));
      });
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        toast.message("ยกเลิกงานแล้ว");
      } else if (error instanceof SourceFileUnreadableError) {
        toast.error(error.message, {
          duration: 20_000,
          action: { label: "เลือกไฟล์เดิม", onClick: relinkSourceFile },
        });
      } else {
        toast.error(error instanceof Error ? error.message : "ทำงานไม่สำเร็จ");
      }
    } finally {
      jobAbort.current = null;
      setJob(null);
      setRendering(false);
      // Hand the sound back to the preview, finished or cancelled: the render
      // may have left the page's audio in record mode on iPhone. The session
      // still reads "playback" then, so it must be switched away and back.
      restoreAudioSession({ force: true });
      const v = videoRef.current;
      if (v) {
        v.playbackRate = 1;
        v.muted = mutedRef.current;
      }
    }
  };

  const cancelJob = () => {
    jobAbort.current?.abort();
  };

  const saveBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // iPhone Safari asks "Download?" first and reads the file only after the
    // tap; freed after 5 s, a slow tap failed the download.
    window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  };

  /**
   * Phones keep downloads in the Files app, where people do not look for a
   * video; offer the share sheet too, which has "Save Video" (to Photos).
   */
  const offerSaveToPhotos = (blob: Blob, name: string) => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const video = new File([blob], name, { type: blob.type || "video/mp4" });
    if (!navigator.canShare?.({ files: [video] })) return;
    toast.message("บันทึกลงคลังรูปได้เลย", {
      description: "ไฟล์ที่ดาวน์โหลดอยู่ในแอป Files › Downloads",
      duration: 60_000,
      action: {
        label: "บันทึกลงคลังรูป",
        onClick: () => void navigator.share({ files: [video] }).catch(() => undefined),
      },
    });
  };
  const fileStem = () => (file?.name ?? "clip").replace(/\.[^.]+$/, "");
  /** Downloads are named after the project; renaming it renames them. */
  const baseName = () =>
    projectName
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || fileStem();
  /** The finished video: the name itself once renamed, "-final" while it is the clip's. */
  const videoName = (ext: string) =>
    baseName() === fileStem() ? `${baseName()}-final.${ext}` : `${baseName()}.${ext}`;

  const exportTrimmedVideo = () => {
    if (!videoUrl || !outputSegments.length) {
      toast.error("อัปโหลดคลิปและวิเคราะห์เสียงก่อน");
      return;
    }
    void runJob("เรนเดอร์วิดีโอ", async (signal, onProgress) => {
      const blob = await exportTrimmedWebm(videoUrl, [...outputSegments], onProgress, {
        smoothCuts: true,
        signal,
      });
      if (signal.aborted) return;
      saveBlob(blob, `${baseName()}-onerun.webm`);
      toast.success("ได้วิดีโอ .webm แล้ว");
    });
  };

  /** ส่งออกวิดีโอสำเร็จรูป: ฝังซับลงในภาพ ใช้โพสต์ได้เลย */
  const updateSticker = (id: string, patch: Partial<Sticker>) =>
    setStickers((current) => current.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const removeSticker = (id: string) => {
    setStickers((current) => current.filter((s) => s.id !== id));
    setSelectedSticker((current) => (current === id ? null : current));
    setTextSheet((current) => (current === id ? null : current));
  };
  // ── Text clips (CapCut-style). Two kinds share one editor and one track:
  // caption lines from the AI (their words keep real timings) and free texts
  // the user adds or pastes (they may overlap anything).
  type ClipRef = { kind: "caption" | "text"; id: string };
  const selectedClip: ClipRef | null = selectedCaption
    ? { kind: "caption", id: selectedCaption }
    : selectedSticker && stickers.some((s) => s.id === selectedSticker && s.kind === "text")
      ? { kind: "text", id: selectedSticker }
      : null;
  const selectClip = (ref: ClipRef | null) => {
    setSelectedWord(null);
    setSelectedCaption(ref?.kind === "caption" ? ref.id : null);
    setSelectedSticker(ref?.kind === "text" ? ref.id : null);
    setMultiClips([]);
    setSelectedPart(null);
  };
  // clips deleted or regrouped since they were picked drop out
  const liveMulti = multiClips.filter((ref) =>
    ref.kind === "caption"
      ? groups.some((g) => g.id === ref.id)
      : stickers.some((s) => s.id === ref.id && s.kind === "text"),
  );
  /** Several clips picked (box, Shift/⌘-click, phone select mode); one alone is a plain selection. */
  const selectClips = (refs: ClipRef[]) => {
    if (refs.length <= 1 && !multiMode) {
      selectClip(refs[0] ?? null);
      return;
    }
    selectClip(null);
    setMultiClips(refs);
  };
  const timelineSelection: ClipRef[] =
    liveMulti.length || multiMode ? liveMulti : selectedClip ? [selectedClip] : [];
  /** where the clips were when a group drag began, and how far they may go */
  const groupMoveRef = useRef<{
    words: Word[];
    stickers: Sticker[];
    captions: Set<string>;
    texts: Set<string>;
    min: number;
    max: number;
  } | null>(null);
  /** Moves the picked clips together; caption lines stop at the lines that are not picked. */
  const moveClips = (refs: ClipRef[], dt: number, first: boolean) => {
    if (first || !groupMoveRef.current) {
      const captions = new Set(refs.filter((r) => r.kind === "caption").map((r) => r.id));
      const texts = new Set(refs.filter((r) => r.kind === "text").map((r) => r.id));
      const limits = groupMoveLimits(
        groups.filter((g) => g.id).map((g) => ({ id: g.id!, start: g.start, end: g.end })),
        stickers
          .filter((s) => s.kind === "text")
          .map((s) => ({ id: s.id, start: s.start, end: s.end })),
        captions,
        texts,
        duration,
      );
      groupMoveRef.current = { words, stickers, captions, texts, ...limits };
    }
    const m = groupMoveRef.current;
    const d = Math.max(m.min, Math.min(m.max, dt));
    const shift = <T extends { start: number; end: number }>(item: T): T => ({
      ...item,
      start: item.start + d,
      end: item.end + d,
    });
    if (m.captions.size) {
      setWords(m.words.map((w) => (w.clip && m.captions.has(w.clip) ? shift(w) : w)));
    }
    if (m.texts.size) {
      setStickers(
        m.stickers.map((s) =>
          m.texts.has(s.id) ? { ...shift(s), words: s.words?.map(shift) } : s,
        ),
      );
    }
  };
  /** Deletes every picked clip in one step. */
  const deleteClips = (refs: ClipRef[]) => {
    const captions = new Set(refs.filter((r) => r.kind === "caption").map((r) => r.id));
    const texts = new Set(refs.filter((r) => r.kind === "text").map((r) => r.id));
    if (captions.size) updateWords(words.filter((w) => !(w.clip && captions.has(w.clip))));
    if (texts.size) setStickers((current) => current.filter((s) => !texts.has(s.id)));
    setClipStyles((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !captions.has(id))),
    );
    selectClip(null);
    setMultiMode(false);
    setTextSheet(null);
  };
  /** ⌘A: every caption line and text clip. */
  const selectAllClips = () => {
    const all: ClipRef[] = [
      ...groups.filter((g) => g.id).map((g) => ({ kind: "caption" as const, id: g.id! })),
      ...stickers
        .filter((s) => s.kind === "text")
        .map((s) => ({ kind: "text" as const, id: s.id })),
    ];
    if (!all.length) return false;
    selectClip(null);
    setMultiClips(all);
    return true;
  };
  const clipGroup = (ref: ClipRef): CaptionGroup | undefined =>
    ref.kind === "caption"
      ? groups.find((g) => g.id === ref.id)
      : textGroups.find((g) => g.id === ref.id);
  /** The look a clip is drawn with (shared style + its own settings). */
  const clipLook = (ref: ClipRef): CaptionStyle => mergedStyle(style, clipGroup(ref));
  const styleClip = (ref: ClipRef, patch: Partial<CaptionStyle>) => {
    if (ref.kind === "caption") {
      setClipStyles((current) => ({ ...current, [ref.id]: { ...current[ref.id], ...patch } }));
      return;
    }
    setStickers((current) =>
      current.map((s) =>
        s.id === ref.id ? { ...s, style: { ...textClipStyle(s), ...patch } } : s,
      ),
    );
  };
  /** Free text clip at the playhead (CapCut "Add text"), selected and ready to type. */
  const addTextLayer = () => {
    const start = Math.max(0, Math.min(time, Math.max(0, duration - 0.5)));
    const layer: Sticker = {
      id: newStickerId(),
      kind: "text",
      asset: "ข้อความ",
      start,
      end: Math.min(duration || start + 3, start + 3),
      x: 50,
      y: 35,
      size: style.size,
      rotation: 0,
      // a title-like text: no per-word effects unless chosen in its Animation tab
      style: { posX: 50, posY: 35, highlight: "none", animation: "none" },
    };
    videoRef.current?.pause();
    setStickers((current) => [...current, layer]);
    selectClip({ kind: "text", id: layer.id });
    if (!isDesktop) setTextSheet(layer.id);
  };
  /** A caption line as a free text clip with the same words, timing and look. */
  const captionToText = (group: CaptionGroup, at = group.start): Sticker => {
    const look = mergedStyle(style, group);
    const length = Math.max(0.2, group.end - group.start);
    return {
      id: newStickerId(),
      kind: "text",
      asset: joinCaptionWords(group.words, look.joinWords) || " ",
      start: at,
      end: at + length,
      x: look.posX,
      y: look.posY,
      size: look.size,
      rotation: look.rotation ?? 0,
      words: retimeWords(
        group.words.map(({ clip: _clip, ...w }) => w),
        group,
        { start: at, end: at + length },
      ),
      style: { ...group.style, posX: look.posX, posY: look.posY },
    };
  };
  const duplicateSticker = (id: string) => {
    const source = stickers.find((s) => s.id === id);
    if (!source) return;
    const copy: Sticker =
      source.kind === "text"
        ? (() => {
            const look = textClipStyle(source);
            const y = Math.min(95, (look.posY ?? source.y) + 8);
            return { ...source, id: newStickerId(), y, style: { ...look, posY: y } };
          })()
        : { ...source, id: newStickerId(), y: Math.min(95, source.y + 8) };
    setStickers((current) => [...current, copy]);
    selectClip(source.kind === "text" ? { kind: "text", id: copy.id } : null);
    if (source.kind !== "text") setSelectedSticker(copy.id);
    if (textSheet) setTextSheet(copy.id);
  };
  const duplicateClip = (ref: ClipRef) => {
    if (ref.kind === "text") {
      duplicateSticker(ref.id);
      return;
    }
    const group = clipGroup(ref);
    if (!group) return;
    const copy = captionToText(group);
    const y = Math.min(95, (copy.style?.posY ?? copy.y) + 8);
    copy.y = y;
    copy.style = { ...copy.style, posY: y };
    setStickers((current) => [...current, copy]);
    selectClip({ kind: "text", id: copy.id });
  };
  const deleteClip = (ref: ClipRef) => {
    if (ref.kind === "text") {
      removeSticker(ref.id);
      return;
    }
    updateWords(words.filter((w) => w.clip !== ref.id));
    setClipStyles(({ [ref.id]: _gone, ...rest }) => rest);
    setSelectedCaption(null);
  };
  /** Cuts a clip in two at the playhead (CapCut "Split"). */
  const splitClip = (ref: ClipRef) => {
    const at = videoRef.current?.currentTime ?? time;
    const fail = () => toast.error("เลื่อนเส้นเวลาไปไว้กลางข้อความก่อน แล้วค่อยกดตัด");
    if (ref.kind === "caption") {
      const clipWords = words.filter((w) => w.clip === ref.id && w.text !== LINE_BREAK);
      const firstAfter = words.findIndex(
        (w) => w.clip === ref.id && w.text !== LINE_BREAK && w.start >= at - 0.01,
      );
      const index = firstAfter < 0 ? -1 : clipWords.indexOf(words[firstAfter]!);
      if (index <= 0) {
        fail();
        return;
      }
      const id = newClipId();
      let after = false;
      updateWords(
        words.map((w) => {
          if (w === words[firstAfter]) after = true;
          return after && w.clip === ref.id ? { ...w, clip: id } : w;
        }),
      );
      setClipStyles((current) =>
        current[ref.id] ? { ...current, [id]: { ...current[ref.id] } } : current,
      );
      setSelectedCaption(id);
      return;
    }
    const source = stickers.find((s) => s.id === ref.id);
    if (!source || at <= source.start + 0.1 || at >= source.end - 0.1) {
      fail();
      return;
    }
    if (source.kind !== "text") {
      const second = { ...source, id: newStickerId(), start: at };
      setStickers((current) =>
        current.flatMap((s) => (s.id === ref.id ? [{ ...s, end: at }, second] : [s])),
      );
      setSelectedSticker(second.id);
      return;
    }
    const group = textClipGroup(source);
    const before = group.words.filter((w) => w.start < at);
    const rest = group.words.filter((w) => w.start >= at);
    const look = textClipStyle(source);
    const part = (ws: Word[], start: number, end: number, id: string): Sticker => ({
      ...source,
      id,
      start,
      end,
      asset: ws.length ? joinCaptionWords(ws, look.joinWords ?? style.joinWords) : source.asset,
      words: ws.length ? ws : undefined,
    });
    const second = part(rest, at, source.end, newStickerId());
    setStickers((current) =>
      current.flatMap((s) =>
        s.id === ref.id ? [part(before, source.start, at, source.id), second] : [s],
      ),
    );
    setSelectedSticker(second.id);
    if (textSheet) setTextSheet(second.id);
  };
  /** A clip dragged or trimmed on the timeline; its words keep their place in it. */
  const retimeClip = (ref: ClipRef, start: number, end: number) => {
    if (ref.kind === "text") {
      const source = stickers.find((s) => s.id === ref.id);
      if (!source) return;
      updateSticker(ref.id, {
        start,
        end,
        words: source.words?.length ? retimeWords(source.words, source, { start, end }) : undefined,
      });
      return;
    }
    const index = groups.findIndex((g) => g.id === ref.id);
    const group = groups[index];
    if (!group) return;
    // caption lines stay in order: keep clear of the lines before and after
    const lo = groups[index - 1]?.end ?? 0;
    const hi = groups[index + 1]?.start ?? duration;
    const length = end - start;
    let s0 = Math.max(lo, start);
    let e0 = Math.min(hi, end);
    if (Math.abs(length - (group.end - group.start)) < 0.001) {
      // a move keeps its length
      s0 = Math.min(Math.max(lo, start), hi - length);
      e0 = s0 + length;
    }
    if (e0 - s0 < 0.1) return;
    const retimed = new Map(
      retimeWords(group.words, group, { start: s0, end: e0 }).map((w, i) => [group.words[i]!, w]),
    );
    setWords((current) => current.map((w) => retimed.get(w) ?? w));
  };
  const editClipText = (ref: ClipRef, text: string) => {
    if (ref.kind === "text") {
      updateSticker(ref.id, { asset: text, words: undefined });
      return;
    }
    const group = clipGroup(ref);
    if (group) editActiveGroupText(text, group);
  };
  const editTextLayer = (id: string) => {
    selectClip({ kind: "text", id });
    if (!isDesktop) setTextSheet(id);
  };
  const editCaptionClip = (id: string) => {
    selectClip({ kind: "caption", id });
    if (!isDesktop) setTextSheet(id);
  };
  /** What the CapCut-style editor needs for one clip (desktop panel and phone sheet). */
  const clipEditing = (ref: ClipRef): ClipEditing | null => {
    const group = clipGroup(ref);
    if (!group) return null;
    const look = clipLook(ref);
    const layer = ref.kind === "text" ? stickers.find((s) => s.id === ref.id) : undefined;
    return {
      key: `${ref.kind}:${ref.id}`,
      title: ref.kind === "caption" ? "ซับที่เลือก" : "ข้อความที่เลือก",
      text: layer ? layer.asset : joinCaptionWords(group.words, look.joinWords),
      look,
      live: ref.kind === "text",
      onText: (text) => editClipText(ref, text),
      onStyle: (patch) => styleClip(ref, patch),
      onSplit: () => splitClip(ref),
      onDuplicate: () => duplicateClip(ref),
      onDelete: () => deleteClip(ref),
      onDone: () => {
        if (isDesktop) selectClip(null);
        else setTextSheet(null);
      },
    };
  };

  // ── Sound effects from the sound library ──
  const selectSound = (id: string | null) => {
    setSelectedWord(null);
    setSelectedCaption(null);
    setSelectedSticker(null);
    setSelectedPart(null);
    setSelectedSound(id);
  };
  // ── Video pieces (CapCut-style): split the video at the playhead, delete
  // pieces (left out of preview and export with a hard cut), bring them back.
  const parts = useMemo(() => cutVideoParts(duration, videoEdit), [duration, videoEdit]);
  const selectPart = (index: number | null) => {
    setSelectedWord(null);
    setSelectedCaption(null);
    setSelectedSticker(null);
    setSelectedSound(null);
    setMultiClips([]);
    setSelectedPart(index);
  };
  const splitVideoAtPlayhead = () => {
    const at = videoRef.current?.currentTime ?? time;
    const next = splitVideo(videoEdit, at, duration);
    if (!next) {
      toast.error("เลื่อนเส้นเวลาไปตรงจุดที่จะตัดก่อน (ห่างจากรอยตัดเดิมเล็กน้อย)");
      return;
    }
    setVideoEdit(next);
    // the piece before the cut stays selected, like CapCut
    setSelectedPart(partAt(cutVideoParts(duration, next), at - 0.01));
  };
  const deleteVideoPart = (index: number) => {
    const part = parts[index];
    if (!part) return;
    if (parts.every((p, i) => i === index || p.removed)) {
      toast.error("ต้องเหลือวิดีโออย่างน้อย 1 ช่วง");
      return;
    }
    setVideoEdit(removePart(videoEdit, part));
    toast.success("ลบช่วงวิดีโอแล้ว — แตะช่วงนั้นแล้วกด กู้คืน เพื่อเอากลับ");
  };
  const restoreVideoPart = (index: number) => {
    const part = parts[index];
    if (part) setVideoEdit(restorePart(videoEdit, part));
  };
  const selectedPartValid =
    selectedPart != null && selectedPart < parts.length ? selectedPart : null;
  // ── Sticker tools, like the text clip ones
  const splitSticker = (id: string) => {
    const sticker = stickers.find((s) => s.id === id);
    const at = videoRef.current?.currentTime ?? time;
    if (!sticker || at <= sticker.start + 0.1 || at >= sticker.end - 0.1) {
      toast.error("เลื่อนเส้นเวลาไปไว้กลางสติกเกอร์ก่อน แล้วค่อยกดตัด");
      return;
    }
    const second: Sticker = { ...sticker, id: newStickerId(), start: at };
    setStickers((current) =>
      current.flatMap((s) => (s.id === id ? [{ ...s, end: at }, second] : [s])),
    );
  };
  const selectedPlainSticker =
    selectedSticker && stickers.some((s) => s.id === selectedSticker && s.kind !== "text")
      ? selectedSticker
      : null;
  const addSound = (soundId: string) => {
    const at = videoRef.current?.currentTime ?? time;
    const clip = makeSoundClip(soundId, at);
    setSounds((current) => [...current, clip]);
    selectSound(clip.id);
    toast.success(`เพิ่มเสียง ${soundName(soundId)} ที่ ${at.toFixed(1)} วิ`);
  };
  const updateSound = (id: string, patch: Partial<SoundClip>) =>
    setSounds((current) => current.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const retimeSound = (id: string, start: number, end: number) =>
    setSounds((current) => current.map((c) => (c.id === id ? retimeSoundClip(c, start, end) : c)));
  const deleteSound = (id: string) => {
    setSounds((current) => current.filter((c) => c.id !== id));
    setSelectedSound((current) => (current === id ? null : current));
  };
  const duplicateSound = (id: string) => {
    const source = sounds.find((c) => c.id === id);
    if (!source) return;
    const copy = { ...source, id: makeSoundClip("", 0).id, start: source.start + source.duration };
    setSounds((current) => [...current, copy]);
    selectSound(copy.id);
  };
  const splitSound = (id: string) => {
    const source = sounds.find((c) => c.id === id);
    const at = videoRef.current?.currentTime ?? time;
    const parts = source ? splitSoundClip(source, at) : null;
    if (!parts) {
      toast.message("เลื่อนเส้นเวลาไปไว้กลางเสียงก่อนตัด");
      return;
    }
    setSounds((current) => current.flatMap((c) => (c.id === id ? parts : [c])));
    selectSound(parts[1].id);
  };
  const soundEditing = (id: string | null): SoundEditing | null => {
    const clip = id ? sounds.find((c) => c.id === id) : undefined;
    if (!clip) return null;
    return {
      id: clip.id,
      name: soundName(clip.sound),
      volume: clip.volume,
      onVolume: (volume) => updateSound(clip.id, { volume }),
      onPreview: () => void previewSound(clip.sound, clip.volume),
      onSplit: () => splitSound(clip.id),
      onDuplicate: () => duplicateSound(clip.id),
      onDelete: () => deleteSound(clip.id),
    };
  };
  useSoundPlayback(videoRef, sounds, muted, previewSrc);

  // Play watchdog: iPhones can accept play() yet never move, leaving the
  // button on "playing" with a frozen picture. A big phone clip can also take
  // a moment to start after a pause (the preview shows a loading spinner
  // then). If nothing moves for 6 s, show it as paused so the next tap
  // starts it cleanly. It never seeks: a seek while starting stalls longer.
  useEffect(() => {
    if (!playing) return;
    const v = videoRef.current;
    if (!v) return;
    let last = v.currentTime;
    let still = 0;
    const id = window.setInterval(() => {
      if (v.paused || v.ended || jumpingRef.current || isPriming(v)) {
        last = v.currentTime;
        still = 0;
        return;
      }
      if (Math.abs(v.currentTime - last) > 0.01) {
        last = v.currentTime;
        still = 0;
        return;
      }
      still += 0.5;
      if (still < 6) return;
      playIntentRef.current = false;
      v.pause();
      setPlaying(false);
    }, 500);
    return () => window.clearInterval(id);
  }, [playing]);

  /** The playing preview is waiting for data (shown as a spinner). */
  const [buffering, setBuffering] = useState(false);

  /** Where to put the video back after Safari resets it (it then restarts at 0). */
  const restoreAtRef = useRef<number | null>(null);

  const exportFinalVideo = (type: ExportType = exportType) => {
    if (type === "srt") {
      exportSrt();
      return;
    }
    if (!videoUrl || !outputSegments.length) {
      toast.error("อัปโหลดคลิปและวิเคราะห์เสียงก่อน");
      return;
    }
    // Facebook, LINE, TikTok… open links in their own browser, which often
    // cannot save a file at all: the export finishes and nothing is saved.
    if (/FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Messenger/i.test(navigator.userAgent)) {
      toast.warning(
        "เปิดจากในแอป (Facebook/LINE/TikTok) อาจบันทึกไฟล์ไม่ได้ — กด ⋯ แล้วเลือก “เปิดใน Safari/Chrome” แล้วส่งออกใหม่",
        { duration: 20_000 },
      );
    }
    const webCodecs = supportsWebCodecsExport();
    if (!webCodecs) {
      toast.warning(
        "เบราว์เซอร์นี้ไม่รองรับ WebCodecs กำลังใช้โหมดสำรอง (อาจกระตุก) แนะนำ Chrome หรือ Edge",
      );
    } else if (resolution === "4k") {
      toast.info("4K จะใช้เวลาเรนเดอร์นานกว่ามาก แต่ไฟล์ที่ได้จะเดินเฟรมครบ ไม่กระตุก");
    }
    // The preview would compete with the export for the phone's video hardware.
    videoRef.current?.pause();
    setPlaying(false);
    void runJob("เรนเดอร์วิดีโอพร้อมซับ", async (signal, onProgress) => {
      const shared = {
        smoothCuts: true,
        sourceAudio: audioBufferRef.current,
        onStage: (note: string | null) => setJob((current) => current && { ...current, note }),
        transitions,
        captions: type === "captions",
        signal,
        scenes,
        sceneElements,
        resolution,
        fps: exportFps,
        stickers,
        sounds,
        templateItems,
        quiet,
        templateTheme: itemsTheme,
        ...(stackOn ? { stackCaption: { ...stackOptions, font: itemsTheme.font } } : {}),
      };
      const seconds = outputSegments.reduce((n, s) => n + (s.end - s.start), 0);

      if (webCodecs) {
        const run = (options: typeof shared) =>
          exportWebCodecsVideo(
            videoUrl,
            [...outputSegments],
            [...groups, ...textGroups],
            style,
            onProgress,
            { ...options, source: file },
          );
        let result: Awaited<ReturnType<typeof run>> | null = null;
        try {
          result = await run(shared);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (/AUDIO_LOST/.test(message) && !signal.aborted) {
            // The sound did not make it into the file this way (seen on some
            // iPhones): record it with the browser's own recorder below instead
            // of handing back a silent video.
            console.error("[export-webcodecs] audio lost, using the recorder export", error);
            toast.info("กำลังส่งออกอีกวิธีเพื่อให้มีเสียงครบ ใช้เวลาประมาณเท่าความยาวคลิป…");
          } else {
            // A phone encoder that keeps failing usually copes with smaller frames.
            // "Canvas has no frame": iPhone ran out of canvas memory; a 720p
            // canvas needs less than half of a 1080p one.
            const encoderTrouble =
              /เข้ารหัสวิดีโอ|CANVAS_MEMORY|Canvas has no frame/.test(message) && !signal.aborted;
            if (!encoderTrouble || resolution === "720") throw error;
            console.error("[export-webcodecs] encoder failed, retrying at 720p", error);
            toast.info(
              `เครื่องนี้เข้ารหัสความละเอียดนี้ไม่ไหว กำลังลองใหม่ที่ 720p… (${message.slice(0, 160)})`,
            );
            result = await run({ ...shared, resolution: "720" });
          }
        }
        if (signal.aborted) return;
        if (result) {
          console.info("[export-webcodecs] completed", result);
          saveBlob(result.blob, videoName(result.ext));
          offerSaveToPhotos(result.blob, videoName(result.ext));
          const f = result.frameSource;
          toast.success(
            `ได้วิดีโอพร้อมโพสต์แล้ว ${result.width}x${result.height} · ${result.fps}fps · ${result.frames} เฟรม`,
            // ?debug=1: where the time went, for a screenshot from a phone
            /[?&]debug\b/.test(window.location.search)
              ? {
                  duration: 60_000,
                  description: `ใช้เวลา ${(result.renderMs / 1000).toFixed(0)} วิ · ถอดเฟรมตรง ${f.decoded} · กรอวิดีโอ ${f.seeked} (${(f.seekMs / 1000).toFixed(0)} วิ) · ซ้ำ ${f.reused} · ตัวถอด ${f.reader ? "เปิดได้" : "เปิดไม่ได้"}${f.dropped ? ` · หยุด: ${f.dropped}` : ""} · ${result.videoCodec} · เสียง ${result.audioPath}`,
                }
              : undefined,
          );
          if (result.soundsSkipped) {
            toast.warning(
              "เบราว์เซอร์นี้ใส่เสียงเอฟเฟกต์ลงไฟล์ไม่ได้ ลองส่งออกด้วย Chrome หรือ Safari รุ่นใหม่",
            );
          }
          return;
        }
      }

      if (sounds.length) {
        toast.warning(
          "โหมดสำรองใส่เสียงเอฟเฟกต์ลงไฟล์ไม่ได้ แนะนำ Chrome, Edge หรือ Safari รุ่นใหม่",
        );
      }
      const {
        blob,
        ext,
        width,
        height,
        fps,
        plannedFps,
        fpsAdapted,
        frames,
        chunks,
        expectedDuration,
        segments: exportDiagnostics,
      } = await exportBurnedVideo(
        videoUrl,
        [...outputSegments],
        [...groups, ...textGroups],
        style,
        onProgress,
        shared,
      );
      if (signal.aborted) return;
      console.info("[export-burned] completed", {
        expectedDuration,
        chunks,
        frames,
        fps,
        plannedFps,
        segments: exportDiagnostics,
      });
      const durationDelta = Math.abs(
        exportDiagnostics.reduce((sum, segment) => sum + segment.played, 0) - expectedDuration,
      );
      if (durationDelta > Math.max(0.12, 2 / fps)) {
        throw new Error(
          `วิดีโอเล่นช่วงที่เลือกไม่ครบ (คลาดเคลื่อน ${durationDelta.toFixed(2)} วินาที)`,
        );
      }
      saveBlob(blob, videoName(ext));
      offerSaveToPhotos(blob, videoName(ext));
      const realFps = seconds > 0 ? frames / seconds : fps;
      toast.success(`ได้วิดีโอพร้อมโพสต์แล้ว ${width}x${height} · ~${realFps.toFixed(0)}fps`);
      if (fpsAdapted) {
        toast.warning(
          `เครื่องนี้เรนเดอร์ ${width}x${height} ได้ไม่ถึง ${plannedFps}fps จึงปรับเป็น ${fps}fps อัตโนมัติ`,
        );
      }
    });
  };

  const exportCapCutPackage = () => {
    if (!videoUrl || !outputSegments.length || !groups.length) {
      toast.error("ต้องมีวิดีโอ ช่วงตัด และซับก่อน");
      return;
    }
    void runJob("สร้าง CapCut Package", async (signal, onProgress) => {
      const video = await exportTrimmedWebm(
        videoUrl,
        [...outputSegments],
        (r) => onProgress(r * 0.9),
        {
          smoothCuts: true,
          signal,
        },
      );
      if (signal.aborted) return;
      const bundle = await buildCapCutPackage({
        baseName: baseName(),
        video,
        duration,
        keep: [...outputSegments],
        removed: [...silences],
        groups: [...groups],
      });
      onProgress(1);
      saveBlob(bundle, `${baseName()}-capcut.zip`);
      toast.success("ดาวน์โหลดวิดีโอ + SRT ที่เวลาแม็ปตรงกันแล้ว");
    });
  };

  const applyTranscriptEdit = () => {
    if (!transcript.trim()) {
      toast.error("ยังไม่มีข้อความ");
      return;
    }
    const timed = alignTextToTiming(transcript, measuredTimingRef.current);
    setWords(
      timed ??
        (audioBufferRef.current
          ? forcedAlignWords(audioBufferRef.current, segments, transcript, duration)
          : alignWordsToSegments(transcript, segments, duration)),
    );
    toast.success("อัปเดตข้อความซับแล้ว");
  };

  const updateWords = (next: Word[]) => {
    setWords(next);
    setTranscript(wordsToTranscript(next));
  };

  /** Retime one word from the bottom timeline (drag handles). */
  /** A word dragged on the timeline to a new place (may pass other words). */
  const moveWord = (index: number, start: number, end: number) => {
    const moved = moveWordTo(words, index, start, end, duration);
    updateWords(moved);
    // Keep the dragged word selected at its new position in the list.
    const target = words[index];
    const at = moved.findIndex((w) => w.text === target?.text && Math.abs(w.start - start) < 1e-6);
    if (at >= 0) setSelectedWord(at);
  };

  const retimeWord = (index: number, start: number, end: number) => {
    updateWords(
      normalizeWordTimes(
        words.map((word, i) => (i === index ? { ...word, start, end } : word)),
        duration,
      ),
    );
  };

  /** แก้ข้อความของบล็อกซับที่กำลังแสดงบนพรีวิว ("\n" = แยกแถว) */
  const editActiveGroupText = (text: string, target = activeGroup) => {
    const activeGroup = target;
    if (!activeGroup) return;
    const first = words.findIndex((w) => w === activeGroup.words[0]);
    if (first < 0) return;
    const last = first + activeGroup.words.length;
    const rows = text
      .split("\n")
      .map((r) => r.trim())
      .filter(Boolean);
    if (!rows.length) return;
    const span = Math.max(0.12, activeGroup.end - activeGroup.start);
    let replacement: Word[];
    if (autoResync && segments.length) {
      // รีซิงก์อัตโนมัติ: กระจายคำตามช่วงเสียงพูดจริงภายในบล็อกนี้
      replacement = buildRowWords(rows, activeGroup.start, activeGroup.end, segments);
    } else {
      const totalChars = rows.reduce((n, r) => n + r.length, 0) || 1;
      replacement = [];
      let cursor = activeGroup.start;
      rows.forEach((row, i) => {
        const rowEnd =
          i === rows.length - 1 ? activeGroup.end : cursor + (row.length / totalChars) * span;
        if (i > 0) replacement.push({ text: LINE_BREAK, start: cursor, end: cursor });
        replacement.push(
          ...alignWordsToSegments(row, [{ start: cursor, end: rowEnd }], rowEnd - cursor),
        );
        cursor = rowEnd;
      });
    }
    if (!replacement.length) return;
    // the new words stay in the same caption clip
    replacement = replacement.map((w) => ({ ...w, clip: activeGroup.id }));
    updateWords([...words.slice(0, first), ...replacement, ...words.slice(last)]);
    toast.success(
      autoResync && segments.length
        ? "แก้ข้อความและรีซิงก์เวลาให้ตรงเสียงพูดแล้ว"
        : "อัปเดตข้อความบนพรีวิวแล้ว",
    );
  };

  // Non-null while playing, including the moment between the tap on play and
  // the video really starting (slow on iPhones): a scroll of the timeline in
  // that moment (the glide after dragging it) used to seek the video over and
  // over, so it stuck, then jumped to the start or the end.
  // Scrubbing seeks one at a time (see seeker.ts).
  const seeker = useMemo(() => createSeeker(() => videoRef.current), []);

  const playClock = useCallback(() => {
    const v = videoRef.current;
    return v && (!v.paused || playIntentRef.current) ? v.currentTime : null;
  }, []);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (preview.state === "checking" || preview.state === "making") {
      toast.message("กำลังเตรียมพรีวิวให้เล่นลื่น รอสักครู่ — ระหว่างนี้สร้างซับได้เลย");
      return;
    }
    // The muted warm-up counts as paused: the person wants to start playing.
    if (v.paused || isPriming(v)) {
      markUserPlay(v);
      // Sound effects play through Web Audio, which iPhone keeps locked until
      // a tap; waking it on every play could stall the video starting, so
      // only when there are effects to hear.
      if (sounds.length) unlockAudio();
      // Media playback, not "ambient": iPhone mutes ambient sound with the
      // ring/silent switch, and the preview played silent. A no-op once set.
      restoreAudioSession();
      seeker.flush();
      // Pressed during the muted warm-up: iPhone treats muted video as
      // background sound, which the silent switch mutes, and unmuting it
      // while it runs can keep it that way. Start it again unmuted instead.
      if (isPriming(v) && !v.paused) v.pause();
      v.muted = mutedRef.current; // the warm-up plays muted
      playIntentRef.current = true;
      setPlaying(true);
      // The button must not claim it is playing when the browser refused.
      v.play()?.catch(() => setPlaying(v.paused ? false : true));
    } else {
      playIntentRef.current = false;
      v.pause();
      setPlaying(false);
    }
  };

  // Space bar plays / pauses, except while typing in a text field.
  const togglePlayRef = useRef(togglePlay);
  togglePlayRef.current = togglePlay;
  // Delete / Backspace removes the selected word or sticker (desktop, like CapCut).
  const deleteSelectionRef = useRef<() => boolean>(() => false);
  const clipKey = selectedClip ? `${selectedClip.kind}:${selectedClip.id}` : null;
  // picking anything else lets go of the template card, so Delete hits that thing
  useEffect(() => {
    if (
      selectedWord != null ||
      selectedCaption ||
      selectedSticker ||
      selectedSound ||
      clipKey ||
      selectedPart != null
    )
      setSelectedTemplateItem(null);
  }, [selectedWord, selectedCaption, selectedSticker, selectedSound, clipKey, selectedPart]);
  deleteSelectionRef.current = () => {
    if (selectedTemplateItem && templateItems.some((item) => item.id === selectedTemplateItem)) {
      setTemplateItems((items) => items.filter((item) => item.id !== selectedTemplateItem));
      setSelectedTemplateItem(null);
      return true;
    }
    if (selectedPartValid != null) {
      if (parts[selectedPartValid]?.removed) restoreVideoPart(selectedPartValid);
      else deleteVideoPart(selectedPartValid);
      return true;
    }
    if (liveMulti.length) {
      deleteClips(liveMulti);
      return true;
    }
    if (selectedSound) {
      deleteSound(selectedSound);
      return true;
    }
    if (selectedWordValid != null) {
      updateWords(words.filter((_, i) => i !== selectedWordValid));
      setSelectedWord(null);
      return true;
    }
    if (selectedSticker) {
      removeSticker(selectedSticker);
      return true;
    }
    if (selectedCaption) {
      deleteClip({ kind: "caption", id: selectedCaption });
      return true;
    }
    return false;
  };
  // ── Undo / redo (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y) over words, texts, stickers
  // and the caption style. Rapid changes (a drag, typing) are grouped into one
  // step: a step is saved once things have been still for 400 ms.
  type EditSnapshot = {
    words: Word[];
    stickers: Sticker[];
    style: CaptionStyle;
    clipStyles: Record<string, Partial<CaptionStyle>>;
    sounds: SoundClip[];
    videoEdit: VideoEdit;
    templateItems: TemplateItem[];
  };
  const historyRef = useRef<{
    past: EditSnapshot[];
    future: EditSnapshot[];
    committed: EditSnapshot | null;
    pendingBase: EditSnapshot | null;
    restoring: boolean;
    timer: number;
  }>({ past: [], future: [], committed: null, pendingBase: null, restoring: false, timer: 0 });
  useEffect(() => {
    const h = historyRef.current;
    const now = { words, stickers, style, clipStyles, sounds, videoEdit, templateItems };
    if (h.restoring || !h.committed) {
      h.restoring = false;
      h.committed = now;
      return;
    }
    if (!h.pendingBase) h.pendingBase = h.committed;
    window.clearTimeout(h.timer);
    h.timer = window.setTimeout(() => {
      if (h.pendingBase) {
        h.past.push(h.pendingBase);
        if (h.past.length > 100) h.past.shift();
        h.future = [];
      }
      h.pendingBase = null;
      h.committed = { words, stickers, style, clipStyles, sounds, videoEdit, templateItems };
    }, 400);
  }, [words, stickers, style, clipStyles, sounds, videoEdit, templateItems]);
  // AI captions (and words added later) become caption clips right away, like
  // CapCut's auto captions. Not an edit of its own, so it is not an undo step.
  useEffect(() => {
    if (transcribing || !words.some((w) => !w.clip)) return;
    historyRef.current.restoring = true;
    setWords((current) => assignClipIds(current, style));
  }, [words, transcribing, style]);

  /**
   * The Style Sub tab: changes every caption and text clip at once (a clip's
   * own setting for the same thing is dropped). A new "words at a time"
   * choice splits the captions into new clips.
   */
  const changeGlobalStyle = (
    patch: Partial<CaptionStyle> | ((s: CaptionStyle) => CaptionStyle),
  ) => {
    const next = typeof patch === "function" ? patch(style) : { ...style, ...patch };
    const keys = (Object.keys(next) as (keyof CaptionStyle)[]).filter(
      (key) => next[key] !== style[key],
    );
    // where a clip sits on the video stays its own
    const keep = new Set<keyof CaptionStyle>(["posX", "posY", "rotation"]);
    const drop = keys.filter((key) => !keep.has(key) || typeof patch !== "function");
    setStyle(next);
    if (drop.length) {
      const strip = (look: Partial<CaptionStyle> | undefined) => {
        if (!look) return look;
        const out = { ...look };
        for (const key of drop) delete out[key];
        return out;
      };
      setClipStyles((current) =>
        Object.fromEntries(Object.entries(current).map(([id, look]) => [id, strip(look) ?? {}])),
      );
      setStickers((current) =>
        current.map((sticker) =>
          sticker.kind === "text" ? { ...sticker, style: strip(textClipStyle(sticker)) } : sticker,
        ),
      );
    }
    if (keys.includes("captionMode") || keys.includes("wordsPerGroup")) {
      setClipStyles({});
      // the lines get new ids; the translation follows once they are regrouped
      if (subtitles) resubtitleRef.current = true;
      setWords((current) =>
        assignClipIds(
          current.map(({ clip: _clip, ...w }) => w),
          next,
        ),
      );
    }
  };

  const historyStepRef = useRef<(direction: "undo" | "redo") => boolean>(() => false);
  historyStepRef.current = (direction) => {
    const h = historyRef.current;
    const current = { words, stickers, style, clipStyles, sounds, videoEdit, templateItems };
    // A change still settling counts as its own step first.
    if (h.pendingBase) {
      window.clearTimeout(h.timer);
      h.past.push(h.pendingBase);
      h.pendingBase = null;
      h.future = [];
    }
    const from = direction === "undo" ? h.past : h.future;
    const to = direction === "undo" ? h.future : h.past;
    const snap = from.pop();
    if (!snap) return false;
    to.push(current);
    h.restoring = true;
    h.committed = snap;
    setWords(snap.words);
    setTranscript(wordsToTranscript(snap.words));
    setStickers(snap.stickers);
    setStyle(snap.style);
    setClipStyles(snap.clipStyles);
    setSounds(snap.sounds);
    setVideoEdit(snap.videoEdit);
    setTemplateItems(snap.templateItems);
    setSelectedTemplateItem((id) =>
      id && snap.templateItems.some((item) => item.id === id) ? id : null,
    );
    setSelectedPart(null);
    setSelectedSound((id) => (id && snap.sounds.some((c) => c.id === id) ? id : null));
    setSelectedWord(null);
    setSelectedCaption(null);
    setSelectedSticker((id) => (id && snap.stickers.some((s) => s.id === id) ? id : null));
    return true;
  };

  // ── Copy / paste (Ctrl+C, Ctrl+V) for texts and stickers, like CapCut:
  // the copy lands at the playhead, in the same place on the video.
  const clipboardRef = useRef<Sticker | null>(null);
  const soundClipboardRef = useRef<SoundClip | null>(null);
  const lastCopiedRef = useRef<"clip" | "sound">("clip");
  const clipboardKeyRef = useRef<(key: "c" | "v" | "x" | "d") => boolean>(() => false);
  clipboardKeyRef.current = (key) => {
    const sound = sounds.find((c) => c.id === selectedSound);
    if (sound && key !== "v") {
      if (key === "d") duplicateSound(sound.id);
      else {
        soundClipboardRef.current = sound;
        lastCopiedRef.current = "sound";
        if (key === "x") deleteSound(sound.id);
        else toast.message("คัดลอกเสียงแล้ว — กด Ctrl+V เพื่อวาง");
      }
      return true;
    }
    if (key === "v" && lastCopiedRef.current === "sound" && soundClipboardRef.current) {
      const at = videoRef.current?.currentTime ?? time;
      const copy = { ...soundClipboardRef.current, id: makeSoundClip("", 0).id, start: at };
      setSounds((current) => [...current, copy]);
      selectSound(copy.id);
      return true;
    }
    // A copied caption line pastes as a free text clip (same words, timing
    // inside it, and look), so the copy can overlap the original like CapCut.
    const captionGroup = selectedCaption ? groups.find((g) => g.id === selectedCaption) : undefined;
    if (captionGroup) {
      if (key === "c" || key === "x") {
        clipboardRef.current = captionToText(captionGroup);
        lastCopiedRef.current = "clip";
        if (key === "x") deleteClip({ kind: "caption", id: captionGroup.id ?? "" });
        else toast.message("คัดลอกแล้ว — กด Ctrl+V เพื่อวาง");
        return true;
      }
      if (key === "d") {
        duplicateClip({ kind: "caption", id: captionGroup.id ?? "" });
        return true;
      }
    }
    const selected = stickers.find((s) => s.id === selectedSticker);
    if (key === "c" || key === "x") {
      if (!selected) return false;
      clipboardRef.current = selected;
      lastCopiedRef.current = "clip";
      if (key === "x") removeSticker(selected.id);
      else toast.message("คัดลอกแล้ว — กด Ctrl+V เพื่อวาง");
      return true;
    }
    const source = key === "d" ? selected : clipboardRef.current;
    if (!source) return false;
    const length = source.end - source.start;
    const at = key === "d" ? source.start : (videoRef.current?.currentTime ?? time);
    const start = Math.max(0, Math.min(at, Math.max(0, (duration || at + length) - length)));
    if (key === "d") {
      duplicateSticker(source.id);
      return true;
    }
    const copy: Sticker = {
      ...source,
      id: newStickerId(),
      start,
      end: start + length,
      words: source.words?.length
        ? retimeWords(source.words, source, { start, end: start + length })
        : undefined,
    };
    setStickers((current) => [...current, copy]);
    setSelectedWord(null);
    setSelectedCaption(null);
    setSelectedSticker(copy.id);
    return true;
  };
  const selectAllRef = useRef<() => boolean>(() => false);
  selectAllRef.current = selectAllClips;
  /** ⌘B (CapCut's split): the selected text or sticker, otherwise the video */
  const splitRef = useRef<() => boolean>(() => false);
  splitRef.current = () => {
    if (!duration) return false;
    if (selectedClip) splitClip(selectedClip);
    else if (selectedPlainSticker) splitSticker(selectedPlainSticker);
    else splitVideoAtPlayhead();
    return true;
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      // Inside a text field these keys keep their normal meaning.
      if (
        target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      let handled = false;
      if (key === "z") handled = historyStepRef.current(event.shiftKey ? "redo" : "undo");
      else if (key === "y") handled = historyStepRef.current("redo");
      else if (key === "a") handled = selectAllRef.current();
      else if (key === "b") handled = splitRef.current();
      else if (key === "c" || key === "v" || key === "x" || key === "d") {
        handled = clipboardKeyRef.current(key);
      }
      if (handled) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const escape = event.key === "Escape";
      if (!escape && event.key !== "Delete" && event.key !== "Backspace") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")
      ) {
        return;
      }
      if (escape) {
        // Esc closes the selection panel, like its X
        setSelectedWord(null);
        setSelectedCaption(null);
        setSelectedSticker(null);
        setSelectedSound(null);
        setMultiClips([]);
        setMultiMode(false);
        setSelectedPart(null);
        setSelectedTemplateItem(null);
        return;
      }
      if (deleteSelectionRef.current()) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== " ") return;
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")
      ) {
        return;
      }
      // Also covers a focused button, which would otherwise be clicked again.
      event.preventDefault();
      togglePlayRef.current();
    };
    // A focused button activates on Space keyup; swallow that too.
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== " ") return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")
      ) {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const remap = useCallback(
    (t: number) => (outputSegments.length ? mapToTrimmed(t, outputSegments) : t),
    [outputSegments],
  );

  const exportSrt = () => {
    if (!groups.length) {
      toast.error("ยังไม่มีซับไตเติล");
      return;
    }
    download(`${baseName()}-captions.srt`, buildSrt(groups, remap), "application/x-subrip");
    toast.success("ดาวน์โหลด .srt แล้ว — ลากเข้า CapCut ได้เลย");
  };
  const exportEdl = () => {
    if (!outputSegments.length) {
      toast.error("ยังไม่ได้วิเคราะห์เสียง");
      return;
    }
    download(`${file?.name ?? "clip"}.edl`, buildEdl(outputSegments, file?.name ?? "clip"));
    toast.success("ดาวน์โหลด .edl (cut list) แล้ว");
  };
  const exportJson = () => {
    if (!outputSegments.length) {
      toast.error("ยังไม่ได้วิเคราะห์เสียง");
      return;
    }
    download(
      `${file?.name ?? "clip"}.capcut.json`,
      buildCutListJson({
        clipName: file?.name ?? "clip",
        duration,
        keep: outputSegments,
        removed: silences,
        groups,
      }),
      "application/json",
    );
    toast.success("ดาวน์โหลดไฟล์ cut list แล้ว");
  };
  const exportXml = () => {
    if (!outputSegments.length) {
      toast.error("ยังไม่ได้วิเคราะห์เสียง");
      return;
    }
    const v = videoRef.current;
    download(
      `${baseName()}-timeline.xml`,
      buildFcpxml({
        clipName: file?.name ?? "clip",
        duration,
        keep: outputSegments,
        width: v?.videoWidth || 1080,
        height: v?.videoHeight || 1920,
      }),
      "application/xml",
    );
    toast.success("ดาวน์โหลด .xml (timeline) แล้ว");
  };

  /** AI title, big-word cards and end card from the captions; name labels stay. */
  // Find the face once per clip, when a template is in use (the detector loads then).
  const faceForRef = useRef("");
  const faceMovedCaptionsRef = useRef("");
  useEffect(() => {
    if (!cardsTemplate || !avoidFace || !previewSrc || !(duration > 0)) return;
    if (faceForRef.current === previewSrc) return;
    const src = previewSrc;
    faceForRef.current = src;
    setFaceZone(null);
    setFaceStatus("looking");
    // the answer counts only if it is still the same clip (a re-render must not drop it)
    findFaceZone(src, duration).then(
      (zone) => {
        if (faceForRef.current !== src) return;
        setFaceZone(zone);
        setFaceStatus(zone ? "found" : "none");
      },
      () => {
        if (faceForRef.current !== src) return;
        // the detector could not load (offline, blocked): try again next time
        faceForRef.current = "";
        setFaceStatus("none");
      },
    );
  }, [cardsTemplate, avoidFace, previewSrc, duration]);
  // Captions sitting on the face move under the chin, once per clip.
  useEffect(() => {
    if (!avoidFace || !faceZone || !cardsTemplate || !previewSrc) return;
    if (faceMovedCaptionsRef.current === previewSrc) return;
    faceMovedCaptionsRef.current = previewSrc;
    const top = style.posY - style.size * 1.2;
    const bottom = style.posY + style.size * 1.2;
    if (bottom > faceZone.y0 * 100 && top < faceZone.y1 * 100) {
      const posY = Math.min(88, Math.round(faceZone.y1 * 100 + style.size * 1.4));
      changeGlobalStyle({ posY });
      toast.message("ย้ายซับลงมาใต้คางแล้ว ไม่ให้บังหน้า (กด ⌘Z เพื่อย้อน)");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faceZone, avoidFace, cardsTemplate, previewSrc]);
  useEffect(() => {
    if (!videoUrl) {
      setFaceZone(null);
      setFaceStatus("idle");
      faceForRef.current = "";
    }
  }, [videoUrl]);

  /** A still of the clip for the template samples, taken when the Template menu opens. */
  const [sampleFrame, setSampleFrame] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (tab !== "templates" || !videoUrl) return;
    const v = videoRef.current;
    if (!v) return;
    const grab = () => {
      if (!v.videoWidth || !v.videoHeight) return;
      const scale = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(v.videoWidth * scale);
      c.height = Math.round(v.videoHeight * scale);
      try {
        c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
        setSampleFrame(c);
      } catch {
        /* not drawable (yet): the samples keep their own backdrop */
      }
    };
    if (v.readyState >= 2) grab();
    else v.addEventListener("loadeddata", grab, { once: true });
    return () => v.removeEventListener("loadeddata", grab);
  }, [tab, videoUrl]);
  useEffect(() => {
    if (!videoUrl) setSampleFrame(null);
  }, [videoUrl]);

  /** Lets go of every other selection when a template card is picked. */
  const letGoForTemplate = () => {
    setSelectedWord(null);
    setSelectedCaption(null);
    setSelectedSticker(null);
    setSelectedSound(null);
    setSelectedPart(null);
    selectClip(null);
  };
  /** A template card picked on the timeline: open it in the Template menu. */
  const selectTemplateItem = (id: string) => {
    letGoForTemplate();
    setSelectedTemplateItem(id);
    setTab("templates");
    const item = templateItems.find((i) => i.id === id);
    if (item && (time < item.start || time > item.end)) seekTo(item.start + 0.05);
  };
  const retimeTemplateItem = (id: string, start: number, end: number) => {
    const r = (v: number) => Math.round(v * 100) / 100;
    setTemplateItems((items) =>
      items.map((item) => (item.id === id ? { ...item, start: r(start), end: r(end) } : item)),
    );
  };

  /** A style or template picked in the Style or Template menu. */
  const pickStyle = (preset: CaptionStyle) => {
    if (templateOf(preset) && !templatesUnlocked) {
      showMembersOnly();
      return;
    }
    changeGlobalStyle((current) => ({
      ...preset,
      captionMode: current.captionMode ?? preset.captionMode,
      joinWords: current.joinWords ?? preset.joinWords,
      // presets on the default Latin font keep the font picked for the language
      fontFamily:
        preset.fontFamily === baseStyle.fontFamily ? current.fontFamily : preset.fontFamily,
    }));
    toast.success(`ใช้สไตล์ ${preset.name}`);
    const picked = templateOf(preset);
    // a new template keeps only the pieces it has (a Tier List item means
    // nothing in Editorial Blue); ⌘Z brings the rest back
    const kept =
      picked && templateById(picked.template)?.cards
        ? templateItems.filter((item) =>
            (TEMPLATE_KINDS[picked.template] ?? []).includes(item.kind),
          )
        : templateItems;
    if (kept.length !== templateItems.length) setTemplateItems(kept);
    if (picked && templateById(picked.template)?.cards && !kept.length) {
      // a start: the opening title (Reply Comment: the comment) and the
      // end card; big-word cards are added by the person
      const end = Math.max(0, (duration || 10) - 2.5);
      setTemplateItems([
        picked.template === "reply"
          ? {
              id: "ti-comment",
              kind: "comment",
              start: 0,
              end: Math.round(Math.max(3, duration || 10) * 10) / 10,
              text: "พิมพ์คอมเมนต์ที่จะตอบ *ตรงนี้*",
              small: "ชื่อคนคอมเมนต์",
            }
          : {
              id: "ti-title",
              kind: "title",
              start: 0,
              end: 2.8,
              text: "หัวข้อคลิป *สั้นๆ*",
            },
        {
          id: "ti-end",
          kind: "end",
          start: Math.round(end * 10) / 10,
          end: Math.round((end + 2.5) * 10) / 10,
          text: "ติดตามได้ที่ *OneRun*",
          foot: "กดติดตามเพื่อไม่พลาดคลิปใหม่",
        },
      ]);
    }
  };

  const suggestCards = async (forTemplate: string = templateId): Promise<boolean> => {
    if (!templatesUnlocked) {
      showMembersOnly();
      return false;
    }
    try {
      const lang = languages[0] ?? "lo";
      const answer = await suggestCardsFn({
        data: {
          language: lang === "th" || lang === "en" ? lang : "lo",
          template: AI_CARD_TEMPLATES.includes(forTemplate as AiCardTemplate)
            ? (forTemplate as AiCardTemplate)
            : "podcast",
          duration: Math.max(1, duration),
          lines: groupsRef.current.slice(0, 600).map((group) => ({
            start: group.start,
            end: group.end,
            text: joinCaptionWords(group.words).replace(/\n/g, " ").slice(0, 400),
          })),
        },
      });
      // only the pieces this template has (Travel has no full-screen cards…)
      const kinds = TEMPLATE_KINDS[forTemplate] ?? TEMPLATE_KINDS["podcast"]!;
      const suggested = answer.filter((item) => kinds.includes(item.kind));
      if (!suggested.length) {
        toast.error("AI ยังคิดการ์ดไม่ได้ ลองใหม่อีกครั้ง");
        return false;
      }
      setTemplateItems((current) => [
        // labels the person wrote themselves stay
        ...current.filter((item) => item.kind === "name" || item.kind === "bar"),
        ...suggested,
      ]);
      toast.success(
        forTemplate === "tierlist"
          ? `AI จัดอันดับให้ ${suggested.filter((i) => i.kind === "tier").length} ไอเทม แก้ไขต่อได้เลย`
          : forTemplate === "diary"
            ? `AI ใส่ชิ้นไดอารี่ ${suggested.filter((i) => ["chapter", "head", "bubble", "tag"].includes(i.kind)).length} ชิ้น แก้ไขต่อได้เลย`
            : forTemplate === "glow"
              ? `AI ใส่ป้ายคำ ${suggested.filter((i) => i.kind === "mix").length} ป้าย แก้ไขต่อได้เลย`
              : `AI ใส่หัวคลิปและการ์ด ${suggested.filter((i) => i.kind === "card").length} ใบ แก้ไขต่อได้เลย`,
      );
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "AI คิดการ์ดไม่สำเร็จ");
      return false;
    }
  };

  /**
   * "ทำให้เลย": one tap from an uploaded clip to one ready to post. Cuts the
   * silences (already done on upload), makes the captions, puts on a cards
   * template and lets the AI write the title, cards and end card. All of it
   * is one undo step.
   */
  const [autoSteps, setAutoSteps] = useState<AutoStep[] | null>(null);
  const autoRunning = !!autoSteps?.some((step) => step.state === "run" || step.state === "wait");
  const autoEdit = async () => {
    if (!file || autoRunning) return;
    if (!templatesUnlocked) {
      showMembersOnly();
      return;
    }
    const useTemplate: AiCardTemplate = AI_CARD_TEMPLATES.includes(templateId as AiCardTemplate)
      ? (templateId as AiCardTemplate)
      : "podcast";
    const steps: AutoStep[] = [
      { key: "cut", label: "ตัดช่วงเงียบ", state: "wait" },
      { key: "captions", label: "ทำซับ", state: "wait" },
      {
        key: "style",
        label: `ใส่สไตล์ ${templateById(useTemplate)?.name ?? useTemplate}`,
        state: "wait",
      },
      { key: "cards", label: "AI ใส่หัวข้อ การ์ด และการ์ดปิดท้าย", state: "wait" },
    ];
    const mark = (key: AutoStep["key"], state: AutoStep["state"], note?: string) => {
      const step = steps.find((s) => s.key === key)!;
      step.state = state;
      step.note = note;
      setAutoSteps(steps.map((s) => ({ ...s })));
    };
    setAutoSteps(steps.map((s) => ({ ...s })));
    // everything below becomes one undo step
    const h = historyRef.current;
    const pastLength = h.past.length;
    const before = h.pendingBase ?? h.committed;
    const stop = (key: AutoStep["key"], note: string) => {
      mark(key, "fail", note);
      for (const s of steps) if (s.state === "wait") s.state = "skip";
      setAutoSteps(steps.map((s) => ({ ...s })));
    };
    try {
      mark("cut", "run");
      if (analysisPromiseRef.current) await analysisPromiseRef.current.catch(() => undefined);
      mark("cut", "done");

      if (words.length) mark("captions", "skip", "มีซับอยู่แล้ว");
      else {
        mark("captions", "run");
        if (!(await runTranscribe())) return stop("captions", "ทำซับไม่สำเร็จ");
        mark("captions", "done");
      }
      // the new lines reach groupsRef on the next render
      for (let i = 0; i < 40 && !groupsRef.current.length; i++) {
        await new Promise((r) => window.setTimeout(r, 50));
      }
      if (!groupsRef.current.length) return stop("cards", "ไม่พบคำพูดในคลิป");

      if (cardsTemplate && templateId === useTemplate) mark("style", "skip", "ใช้สไตล์เดิม");
      else {
        mark("style", "run");
        const preset = templateById(useTemplate)?.build(lookById(templateLookId));
        if (preset) pickStyle(preset);
        mark("style", "done");
      }

      mark("cards", "run");
      if (!(await suggestCards(useTemplate))) return stop("cards", "AI คิดการ์ดไม่ได้");
      mark("cards", "done");
      seekTo(0);
    } finally {
      // history saves a change once things are still for 400 ms: after that,
      // fold the steps this run left into one
      window.setTimeout(() => {
        const hist = historyRef.current;
        if (hist.past.length <= pastLength) return;
        hist.past.splice(pastLength);
        if (before) hist.past.push(before);
        hist.future = [];
      }, 500);
    }
  };
  /** Seconds of speech the captions would be made from (what the quota counts). */
  const speechSeconds = segments.reduce((sum, seg) => sum + Math.max(0, seg.end - seg.start), 0);

  const seekTo = (t: number) => {
    if (!videoRef.current) return;
    seeker.seek(t);
    setTime(Math.max(0, t));
  };

  const saveNow = () => {
    saveProject(snapshot());
    setSavedInfo(loadProject());
    toast.success("บันทึกงานแล้ว");
  };

  const toggleSceneElement = (id: string) => {
    setSceneElements((current) =>
      current.map((element) =>
        element.id === id ? { ...element, enabled: !element.enabled } : element,
      ),
    );
  };

  const updateElementText = (id: string, text: string) => {
    setSceneElements((current) => updateSceneElementText(current, id, text));
  };

  const updateElementTiming = (id: string, offset: number, durationSec: number) => {
    setSceneElements((current) => updateSceneElementTiming(current, id, offset, durationSec));
  };

  const updateElementFormat = (id: string, patch: { bold?: boolean; italic?: boolean }) => {
    setSceneElements((current) => updateSceneElementFormat(current, id, patch));
  };

  const updateElementMotionKind = (id: string, motionKind: MotionKind) => {
    setSceneElements((current) => updateSceneElementMotionKind(current, id, motionKind));
  };

  const updateElementLayout = (
    id: string,
    patch: { offsetX?: number; offsetY?: number; scalePercent?: number },
  ) => {
    setSceneElements((current) => updateSceneElementLayout(current, id, patch));
  };

  const updateElementAsset = (id: string, patch: SceneAssetPatch) => {
    setSceneElements((current) => updateSceneElementAsset(current, id, patch));
  };

  const addElement = (sceneId: string, kind: SceneElementKind) => {
    setSceneElements((current) => addSceneElement(current, sceneId, kind));
  };

  /** แบ่งซีนตรงเวลาที่กำลังเล่น (ถ้า playhead ไม่อยู่ในซีน ใช้กึ่งกลางซีน) */
  const splitScene = (scene: Scene) => {
    const inside = time > scene.start + 0.05 && time < scene.end - 0.05;
    const at = inside ? time : (scene.start + scene.end) / 2;
    const next = splitSceneAt(scenes, at);
    if (next.length === scenes.length) {
      toast.error("ซีนสั้นเกินไปสำหรับการแบ่ง");
      return;
    }
    setSceneElements((current) => reassignElementsAfterSplit(current, scene, next));
    setSplitPoints((current) => [...current, at]);
    toast.success("แบ่งซีนแล้ว");
  };

  return (
    <main className="studio-shell flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <div
        className="orbit-decoration pointer-events-none absolute -right-32 top-24 -z-10 h-72 w-[32rem] opacity-60"
        aria-hidden="true"
      />
      <header className="studio-header sticky top-0 z-40 flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2 sm:gap-3 sm:px-6 sm:py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
          <OneRunLogo className="shrink-0 [&>span+span]:hidden sm:[&>span+span]:inline" />
          <div className="hidden h-8 w-px bg-border sm:block" />
          <div className="min-w-0 max-w-[280px] flex-1">
            <h1 className="sr-only">OneRunAI Short Video Editor</h1>
            <Input
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              aria-label="ชื่อโปรเจกต์"
              className="h-8 border-transparent bg-transparent px-1 text-sm font-semibold shadow-none focus-visible:border-input sm:text-base"
            />
            <p className="hidden px-1 text-xs text-muted-foreground sm:block">
              AI short video workspace
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {/* Visually hidden but still rendered: iOS can drop the change event
              of a display:none input. */}
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,audio/*"
            tabIndex={-1}
            aria-hidden="true"
            className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
            // Some iOS versions fire only one of these; whichever comes first wins.
            onInput={(e) => takePickedFile(e.currentTarget)}
            onChange={(e) => takePickedFile(e.currentTarget)}
          />
          <Button
            variant="secondary"
            onClick={() => openFilePicker()}
            className="px-3 sm:px-4"
            aria-label="อัปโหลดคลิป"
          >
            <Upload className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">อัปโหลดคลิป</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label="ย้อนกลับ (Ctrl+Z)"
            title="ย้อนกลับ (Ctrl+Z)"
            onClick={() => {
              if (!historyStepRef.current("undo")) toast.message("ไม่มีอะไรให้ย้อนกลับ");
            }}
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label="ทำซ้ำ (Ctrl+Shift+Z)"
            title="ทำซ้ำ (Ctrl+Shift+Z)"
            onClick={() => {
              if (!historyStepRef.current("redo")) toast.message("ไม่มีอะไรให้ทำซ้ำ");
            }}
          >
            <Redo2 className="h-4 w-4" />
          </Button>
          <Button variant="secondary" onClick={saveNow} className="hidden md:inline-flex">
            <Save className="mr-2 h-4 w-4" /> บันทึก
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={darkMode ? "ใช้โหมดสว่าง" : "ใช้โหมดมืด"}
            title={darkMode ? "ใช้โหมดสว่าง" : "ใช้โหมดมืด"}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <ExportMenu
            settings={{ resolution, fps: exportFps, type: exportType, transitions }}
            onChange={(patch) => {
              if (patch.transitions) setTransitions(patch.transitions);
              if (patch.resolution) setResolution(patch.resolution);
              if (patch.fps) setExportFps(patch.fps);
              if (patch.type) setExportType(patch.type);
            }}
            onExport={() => exportFinalVideo()}
            busy={rendering}
            disabled={exportType === "srt" ? !groups.length : !outputSegments.length}
          />
          <AccountMenu />
        </div>
      </header>

      {receivingFile && (
        <div
          role="status"
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-background/85 px-6 text-center backdrop-blur-sm"
        >
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-base font-semibold">กำลังรับคลิปจากเครื่อง…</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            คลิปยาวหรือ 4K จาก iPhone อาจใช้เวลาสักครู่ กรุณาอย่าปิดหน้านี้
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              pickerOpenRef.current = false;
              setReceivingFile(false);
            }}
          >
            ยกเลิก
          </Button>
        </div>
      )}

      {job && (
        // Covers the editor while a render runs: playing the preview or
        // switching panels competes with the render for the phone and made
        // the page half-draw (and the render slower).
        <div
          role="status"
          aria-live="polite"
          // Opaque, no blur and no spinner: a blurred backdrop is redrawn on
          // every frame and competed with the render for the graphics chip.
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-4 bg-background px-6 text-center"
        >
          <div className="w-full max-w-xs">
            <div className="flex justify-between gap-3 text-sm font-semibold">
              <span className="truncate">{job.label}</span>
              <span>{Math.round((job.ratio ?? 0) * 100)}%</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-primary" style={{ width: `${(job.ratio ?? 0) * 100}%` }} />
            </div>
          </div>
          {job.note ? <p className="max-w-xs text-sm text-primary">{job.note}</p> : null}
          <p className="max-w-xs text-sm text-muted-foreground">
            กรุณาอย่าปิดหน้านี้หรือสลับไปแอปอื่นจนกว่าจะเสร็จ
          </p>
          <Button variant="ghost" size="sm" onClick={cancelJob}>
            ยกเลิก
          </Button>
        </div>
      )}

      <div
        className={cn(
          "mx-auto flex min-h-0 w-full min-w-0 max-w-[1600px] flex-1 flex-col gap-2 overflow-hidden p-2 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:gap-3 sm:p-3 sm:pb-[calc(4.25rem+env(safe-area-inset-bottom))] lg:grid lg:gap-3 lg:p-3 lg:pb-3",
          // Desktop (as in the editor design): menu · wide work panel · video,
          // the word timeline across the whole bottom. Selecting a word, text
          // or sticker opens its settings as an extra column beside the panel.
          desktopInspector
            ? "lg:grid-cols-[184px_minmax(0,1fr)_320px_minmax(340px,440px)]"
            : "lg:grid-cols-[184px_minmax(0,1fr)_minmax(340px,440px)]",
          // The timeline row exists only once a clip is loaded.
          duration > 0 ? "lg:grid-rows-[minmax(0,1fr)_auto]" : "lg:grid-rows-[minmax(0,1fr)]",
        )}
      >
        {/* Desktop menu */}
        <nav
          aria-label="เมนูเครื่องมือ"
          className="studio-panel hidden min-h-0 flex-col gap-1 overflow-y-auto rounded-2xl border border-border bg-card p-2.5 lg:col-start-1 lg:row-start-1 lg:flex"
        >
          {SECTIONS.map(({ id, label, short, tab: target, icon: Icon }) => {
            const current = sectionOf(tab) === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={current ? "page" : undefined}
                onClick={() => {
                  if (!current) setTab(target);
                }}
                title={label}
                className={cn(
                  "flex h-11 w-full min-w-0 items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors",
                  current
                    ? "bg-accent font-semibold text-foreground"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                <Icon className={cn("h-[18px] w-[18px] shrink-0", current && "text-primary")} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
          <div className="mt-auto border-t border-border px-3 pt-3 text-xs text-muted-foreground">
            ภาษาของคลิป
            <span className="mt-1 block text-sm font-semibold text-foreground">
              {LANGUAGES.find((language) => language.code === languages[0])?.label ?? "-"}
            </span>
          </div>
        </nav>

        {/* Controls panel */}
        <section
          ref={panelRef}
          className="studio-panel order-3 min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-3 sm:p-5 lg:order-none lg:col-start-2 lg:row-start-1 lg:rounded-2xl lg:p-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 empty:hidden sm:mb-4">
            <h2 className="hidden text-lg font-bold sm:block">
              {SECTIONS.find((s) => s.id === sectionOf(tab))?.label}
            </h2>
            {(sectionOf(tab) === "captions" || sectionOf(tab) === "scenes") && (
              <div
                role="group"
                aria-label="มุมมองย่อย"
                className="flex rounded-lg bg-secondary p-1"
              >
                {(
                  (sectionOf(tab) === "captions"
                    ? [
                        ["text", "แก้คำ"],
                        ["accuracy", "ความแม่นยำ & คลังคำ"],
                      ]
                    : [
                        ["scenes", "ซีน & B-roll"],
                        ["stickers", "ข้อความ & สติกเกอร์"],
                      ]) as [Tab, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={tab === key}
                    onClick={() => setTab(key)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm transition-colors",
                      tab === key
                        ? "bg-card font-semibold text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {tab === "tools" && (
            <div className="space-y-8">
              {file && (
                <section
                  aria-labelledby="auto-edit-heading"
                  className="rounded-xl border border-primary/40 bg-primary/5 p-4"
                >
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
                      <Wand2 className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 id="auto-edit-heading" className="text-sm font-semibold">
                        ทำให้เลย
                      </h2>
                      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                        กดครั้งเดียว: ตัดช่วงเงียบ ทำซับ ใส่สไตล์ หัวข้อ การ์ด และการ์ดปิดท้าย
                        แก้ต่อได้ทุกอย่าง หรือกดย้อนกลับครั้งเดียวกลับเหมือนเดิม
                      </p>
                    </div>
                  </div>
                  <Button
                    className="mt-3 w-full"
                    onClick={() => void autoEdit()}
                    disabled={autoRunning || transcribing || analyzing}
                  >
                    {autoRunning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : templatesUnlocked ? (
                      <Wand2 className="h-4 w-4" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                    {autoRunning
                      ? "กำลังทำให้…"
                      : templatesUnlocked
                        ? "✨ ทำให้เลย"
                        : "ทำให้เลย · สำหรับสมาชิก"}
                  </Button>
                  {templatesUnlocked && !autoSteps && !words.length && speechSeconds > 0 && (
                    <p className="mt-2 text-center text-[11px] text-muted-foreground">
                      ใช้โควตาทำซับประมาณ {Math.max(1, Math.ceil(speechSeconds / 60))} นาที
                    </p>
                  )}
                  {autoSteps && (
                    <ol className="mt-3 space-y-1.5" aria-live="polite">
                      {autoSteps.map((step) => (
                        <li key={step.key} className="flex items-center gap-2 text-xs">
                          {step.state === "run" ? (
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                          ) : step.state === "done" ? (
                            <CircleCheck className="h-4 w-4 shrink-0 text-primary" />
                          ) : step.state === "fail" ? (
                            <CircleX className="h-4 w-4 shrink-0 text-destructive" />
                          ) : step.state === "skip" ? (
                            <CircleMinus className="h-4 w-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <CircleDashed className="h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                          <span
                            className={cn(
                              step.state === "wait" || step.state === "skip"
                                ? "text-muted-foreground"
                                : "text-foreground",
                            )}
                          >
                            {step.label}
                          </span>
                          {step.note && (
                            <span className="text-muted-foreground">· {step.note}</span>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                  {autoSteps && !autoRunning && autoSteps.every((s) => s.state !== "fail") && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          seekTo(0);
                          togglePlay();
                        }}
                      >
                        <Play className="h-4 w-4" /> ดูผลลัพธ์
                      </Button>
                      <Button size="sm" onClick={() => setTab("export")}>
                        <Download className="h-4 w-4" /> ส่งออก
                      </Button>
                    </div>
                  )}
                </section>
              )}
              <section aria-labelledby="ai-tools-heading">
                {/* The panel header already says "เครื่องมือ AI". */}
                <h2 id="ai-tools-heading" className="sr-only">
                  เครื่องมือ AI
                </h2>

                <div className="divide-y divide-border">
                  <div className="py-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                        <Captions className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">AI Captions</p>
                        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                          ถอดเสียงและสร้างซับอัตโนมัติ ปรับได้ทีละคำ
                        </p>
                      </div>
                      <Switch
                        className="mt-1 shrink-0"
                        checked={captionsOn}
                        onCheckedChange={setCaptionsOn}
                        aria-label="เปิดคำบรรยาย"
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 sm:ml-[52px]">
                      <Button
                        size="sm"
                        onClick={() => void runTranscribe()}
                        disabled={transcribing || !file || analyzing || autoRunning}
                      >
                        {transcribing || analyzing ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        สร้างซับด้วย AI
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setTab("styles")}>
                        สไตล์
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setTab("text")}>
                        แก้ไข
                      </Button>
                      {analyzing ? (
                        <span className="basis-full text-xs text-muted-foreground">
                          กำลังเตรียมไฟล์เสียง…
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-4 ml-0 border-l-2 border-primary/20 pl-3 sm:ml-[52px]">
                      <Label className="text-[11px] uppercase text-muted-foreground">
                        ภาษาต้นฉบับในวิดีโอ
                      </Label>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {LANGUAGES.map((language) => (
                          <Button
                            key={language.code}
                            size="sm"
                            variant={languages[0] === language.code ? "default" : "outline"}
                            onClick={() => {
                              setLanguages((current) => [
                                language.code,
                                ...current.filter((code) => code !== language.code),
                              ]);
                              setStyle((current) => ({ ...current, fontFamily: language.font }));
                            }}
                          >
                            {language.label}
                          </Button>
                        ))}
                      </div>
                      {languages[0] === "lo" && (
                        <Accordion type="single" collapsible className="mt-3">
                          <AccordionItem value="glossary" className="border-0">
                            <AccordionTrigger className="text-xs text-muted-foreground hover:no-underline">
                              ตั้งค่าขั้นสูง
                            </AccordionTrigger>
                            <AccordionContent>
                              <div className="max-w-xl space-y-1.5">
                                <Label className="text-[11px] uppercase text-muted-foreground">
                                  คำศัพท์ / ชื่อเฉพาะภาษาลาว
                                </Label>
                                <Textarea
                                  value={glossary}
                                  onChange={(event) => setGlossary(event.target.value)}
                                  rows={3}
                                  placeholder="ใส่ชื่อคน สถานที่ แบรนด์ หรือคำเฉพาะ คั่นด้วย comma หรือขึ้นบรรทัดใหม่"
                                />
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        </Accordion>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                        <Type className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">Viral Text</p>
                        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                          เพิ่มข้อความดึงดูดสายตาในแต่ละซีน
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setTab("scenes")}>
                      แก้ไข
                    </Button>
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                        <AudioLines className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">คลังเสียง</p>
                        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                          เลือกเสียงเอฟเฟกต์มาวางบนไทม์ไลน์เอง
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setTab("audio")}>
                      เปิด
                    </Button>
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                        <Zap className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">Motion Graphic</p>
                        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                          เพิ่มองค์ประกอบเคลื่อนไหวให้ซีน
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setTab("stickers")}>
                      แก้ไข
                    </Button>
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                        <Clapperboard className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">B-roll</p>
                        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                          เพิ่มภาพประกอบให้แต่ละช่วงของวิดีโอ
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setTab("scenes")}>
                      แก้ไข
                    </Button>
                  </div>
                </div>
              </section>

              <section
                className="border-t border-border pt-6"
                aria-labelledby="caption-actions-heading"
              >
                <h2
                  id="caption-actions-heading"
                  className="mb-4 text-sm font-semibold text-foreground"
                >
                  ภาษาและการแปล
                </h2>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                      <Wand2 className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">แปลซับด้วย AI</p>
                      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                        {subtitles
                          ? `มีซับแปล ${LANGUAGES.find((l) => l.code === subtitles.lang)?.label ?? ""} อยู่ใต้ซับ ตรงจังหวะเดิม`
                          : "เพิ่มบรรทัดคำแปลใต้ซับ ตรงจังหวะเดิม"}
                      </p>
                    </div>
                  </div>
                  <div className="col-span-2 flex flex-wrap gap-2">
                    {words.length ? (
                      LANGUAGES.map((language) => (
                        <Button
                          key={language.code}
                          aria-label={`เพิ่มซับแปล ${language.label}`}
                          size="sm"
                          variant={subtitles?.lang === language.code ? "default" : "outline"}
                          disabled={translating || !words.length}
                          onClick={() => void translateCaptions(language.code)}
                        >
                          {translating ? <Loader2 className="h-4 w-4 animate-spin" /> : null} ซับแปล{" "}
                          {language.label}
                        </Button>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        สร้างซับก่อนเลือกภาษาแปล
                      </span>
                    )}
                    {subtitles ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={translating}
                        onClick={() => setSubtitles(null)}
                      >
                        ลบซับแปล
                      </Button>
                    ) : null}
                  </div>
                </div>
              </section>

              <section className="border-t border-border pt-4" aria-labelledby="saved-work-heading">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground">
                    <Save className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 id="saved-work-heading" className="text-sm font-semibold">
                      งานที่บันทึกไว้
                    </h2>
                    <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                      {savedInfo
                        ? `บันทึกล่าสุด: ${savedInfo.fileName} · ${new Date(savedInfo.savedAt).toLocaleString()}`
                        : "ระบบบันทึกช่วงที่ตัดและซับที่แก้ให้อัตโนมัติ"}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          saveProject(snapshot());
                          setSavedInfo(loadProject());
                          toast.success("บันทึกงานแล้ว");
                        }}
                      >
                        บันทึกตอนนี้
                      </Button>
                      <Button size="sm" variant="outline" onClick={restoreProject}>
                        โหลดงานกลับ
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          clearProject();
                          setSavedInfo(null);
                          toast.success("ลบงานที่บันทึกแล้ว");
                        }}
                      >
                        ล้างงานที่บันทึก
                      </Button>
                    </div>
                  </div>
                </div>
              </section>

              <Button variant="secondary" className="w-full" onClick={() => setTab("export")}>
                <Download className="h-4 w-4" /> ไปที่หน้า Export
              </Button>
            </div>
          )}

          {tab === "stickers" && (
            <Button className="mb-3 w-full" onClick={addTextLayer} disabled={!videoUrl}>
              <Type className="mr-2 h-4 w-4" /> เพิ่มข้อความ
            </Button>
          )}
          {tab === "stickers" && (
            <StickerPanel
              stickers={stickers}
              time={time}
              duration={duration}
              selectedId={selectedSticker}
              onSelect={(id) => {
                setSelectedSticker(id);
                const picked = stickers.find((s) => s.id === id);
                if (picked && (time < picked.start || time > picked.end))
                  seekTo(picked.start + 0.05);
              }}
              onAdd={(sticker) => {
                setStickers((current) => [...current, sticker]);
                setSelectedSticker(sticker.id);
              }}
              onChange={updateSticker}
              onRemove={removeSticker}
              onAutoEmoji={() => {
                const suggested = suggestEmojiStickers(visibleWords);
                if (!suggested.length) {
                  toast.info("ไม่พบคำที่เข้ากับอิโมจิในซับ ลองเลือกเพิ่มเองได้เลย");
                  return;
                }
                setStickers((current) => [...current, ...suggested]);
                toast.success(`ใส่อิโมจิแล้ว ${suggested.length} จุด`);
              }}
              canAuto={visibleWords.length > 0}
            />
          )}

          {tab === "scenes" && (
            <ScenesPanel
              scenes={scenes}
              dropped={dropped}
              activeTime={time}
              onSeek={seekTo}
              onPreview={previewRange}
              onToggle={(id, keep) =>
                setDropped((current) => (keep ? current.filter((x) => x !== id) : [...current, id]))
              }
              elements={sceneElements}
              onAddElement={addElement}
              onToggleElement={toggleSceneElement}
              onUpdateElementText={updateElementText}
              onUpdateElementTiming={updateElementTiming}
              onUpdateElementFormat={updateElementFormat}
              onUpdateElementMotionKind={updateElementMotionKind}
              onUpdateElementLayout={updateElementLayout}
              onUpdateElementAsset={updateElementAsset}
              onSplitScene={splitScene}
            />
          )}

          {tab === "export" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-border bg-secondary/40 p-3 text-xs">
                พร้อมส่งออก: ความยาว {keptDuration(outputSegments).toFixed(1)}s · ซับ{" "}
                {groups.length} บล็อก
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="export-file-name"
                  className="text-[11px] uppercase tracking-wide text-muted-foreground"
                >
                  ชื่อไฟล์
                </Label>
                <Input
                  id="export-file-name"
                  value={projectName}
                  onChange={(event) => setProjectName(event.target.value)}
                  placeholder={fileStem()}
                  className="h-9"
                />
                <p className="text-[11px] text-muted-foreground">
                  ไฟล์ที่ส่งออกจะใช้ชื่อนี้ เช่น {videoName("mp4")}
                </p>
              </div>

              <div className="rounded-xl border border-primary/40 bg-primary/5 p-4">
                <p className="mb-1 text-sm font-medium">
                  ส่งออกวิดีโอสำเร็จรูป (ไม่ต้องใช้ CapCut)
                </p>
                <p className="mb-3 text-xs text-muted-foreground">
                  ฝังซับลงในภาพตามสไตล์ปัจจุบัน (ไม่รวมซีนที่ปิดไว้) โพสต์ลง TikTok / Reels ได้ทันที
                </p>
                <div className="mb-3 space-y-2">
                  <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    ความละเอียดที่ส่งออก
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: "source", label: "ต้นฉบับ" },
                        { id: "4k", label: "4K" },
                        { id: "1080", label: "1080 (HD)" },
                        { id: "720", label: "720" },
                      ] as { id: ExportResolution; label: string }[]
                    ).map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setResolution(option.id);
                          const v = videoRef.current;
                          if (v?.videoWidth) {
                            const t = targetSize(v.videoWidth, v.videoHeight, option.id);
                            if (t.upscaled) {
                              toast.warning(
                                `ต้นฉบับ ${v.videoWidth}x${v.videoHeight} เล็กกว่า ${t.width}x${t.height} — เป็นการขยายภาพ (upscale) ไม่ได้เพิ่มรายละเอียดจริง`,
                              );
                            }
                          }
                        }}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs transition",
                          resolution === option.id
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-secondary text-muted-foreground",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    ใช้ได้เฉพาะปุ่ม "เรนเดอร์วิดีโอพร้อมซับ" (เรนเดอร์ผ่าน canvas) — ไฟล์ .webm และ
                    CapCut Package ยังใช้ความละเอียดต้นฉบับ
                  </p>
                  {resolution === "4k" ? (
                    supportsWebCodecsExport() ? (
                      <p className="text-[11px] text-muted-foreground">
                        4K เรนเดอร์ทีละเฟรม ภาพเดินครบทุกเฟรมไม่กระตุก
                        แต่ใช้เวลานานกว่าและไฟล์ใหญ่กว่า · ความคมขึ้นกับคลิปต้นฉบับ: ถ้าถ่ายมา 1080p
                        ให้เลือก "ต้นฉบับ" จะคมเท่ากันและเร็วกว่า · อยากได้ 4K จริงให้ตั้งกล้อง
                        iPhone เป็น 4K (การตั้งค่า › กล้อง › บันทึกวิดีโอ)
                      </p>
                    ) : (
                      <p className="text-[11px] text-amber-500">
                        เบราว์เซอร์นี้ไม่รองรับ WebCodecs จึงต้องอัดแบบเรียลไทม์ ซึ่งทำ 4K ได้เพียง
                        ~6–12fps (ภาพจะไม่ลื่น) แนะนำเปิดด้วย Chrome หรือ Edge หรือใช้ 1080
                      </p>
                    )
                  ) : null}
                </div>
                <div className="mb-3">
                  <TransitionSwitches
                    value={transitions}
                    onChange={setTransitions}
                    rowClassName="flex min-h-10 items-center justify-between gap-3"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() => exportFinalVideo(captionsOn ? "captions" : "clean")}
                  disabled={rendering || !outputSegments.length}
                >
                  {rendering ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="mr-2 h-4 w-4" />
                  )}
                  เรนเดอร์วิดีโอพร้อมซับ
                </Button>
              </div>

              <div className="rounded-xl border border-border p-4">
                <p className="mb-1 text-sm font-medium">ส่งออกเข้า CapCut / โปรแกรมตัดต่อ</p>
                <p className="mb-3 text-xs text-muted-foreground">
                  ดาวน์โหลดแพ็กเกจเดียวที่มีวิดีโอ + SRT ซึ่งใช้ไทม์ไลน์เดียวกัน แล้ว Import
                  ทั้งสองไฟล์เข้า CapCut
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={exportCapCutPackage}
                    disabled={rendering || !outputSegments.length || !groups.length}
                  >
                    {rendering ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="mr-2 h-4 w-4" />
                    )}
                    CapCut Package .zip
                  </Button>
                  <Button size="sm" variant="secondary" onClick={exportSrt}>
                    <FileDown className="mr-2 h-4 w-4" /> .srt
                  </Button>
                  <Button
                    size="sm"
                    onClick={exportTrimmedVideo}
                    disabled={rendering || !outputSegments.length}
                  >
                    {rendering ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="mr-2 h-4 w-4" />
                    )}
                    วิดีโอ .webm
                  </Button>
                  <Button size="sm" variant="secondary" onClick={exportXml}>
                    <FileDown className="mr-2 h-4 w-4" /> .xml
                  </Button>
                  <Button size="sm" variant="secondary" onClick={exportEdl}>
                    <FileDown className="mr-2 h-4 w-4" /> .edl
                  </Button>
                  <Button size="sm" variant="secondary" onClick={exportJson}>
                    <FileDown className="mr-2 h-4 w-4" /> cut list .json
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      transcript
                        ? download(`${file?.name ?? "clip"}.txt`, transcript)
                        : toast.error("ยังไม่มีข้อความ")
                    }
                  >
                    transcript .txt
                  </Button>
                </div>
              </div>
            </div>
          )}

          {(tab === "styles" || tab === "customize") && (
            <div className="mb-5 flex items-center gap-2 border-b border-border">
              <div className="grid min-w-0 flex-1 grid-cols-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setTab("styles")}
                  className={cn(
                    "relative h-12 rounded-none px-2 text-sm text-muted-foreground shadow-none",
                    tab === "styles" &&
                      "text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-primary",
                  )}
                >
                  เลือกสไตล์
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setTab("customize")}
                  className={cn(
                    "relative h-12 rounded-none px-2 text-sm text-muted-foreground shadow-none",
                    tab === "customize" &&
                      "text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-primary",
                  )}
                >
                  แก้คำบรรยาย
                </Button>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setTab("customize")}
                className="mb-1 hidden shrink-0 sm:inline-flex"
              >
                <SlidersHorizontal /> ปรับแต่ง Ani
              </Button>
            </div>
          )}

          {(tab === "styles" || tab === "customize") && (
            <div className="mb-5">
              <CaptionLayoutControls style={style} onChange={changeGlobalStyle} />
              <div className="mt-4">
                <CaptionColorControls style={style} onChange={changeGlobalStyle} />
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                อยากให้บางคำเป็นสีอื่น: ไปที่ ซับไตเติล → แตะคำ → เลือก “สีของคำนี้”
              </p>
              {subtitles ? (
                <div className="mt-4">
                  <SubtitleControls
                    style={style}
                    onChange={changeGlobalStyle}
                    script={subtitles.lang === "en" ? "latin" : subtitles.lang}
                  />
                </div>
              ) : null}
            </div>
          )}

          {tab === "styles" && (
            <StylePicker
              activeId={style.id}
              activeStyle={style}
              language={languages[0] ?? "th"}
              onChange={changeGlobalStyle}
              onSelect={pickStyle}
            />
          )}
          {tab === "templates" && (cardsTemplate || templateItems.length > 0) && (
            <div className="mb-5">
              <TemplateItemsPanel
                items={templateItems}
                onChange={setTemplateItems}
                now={() => clock.get()}
                duration={duration}
                onSeek={seekTo}
                onSuggest={
                  groups.length
                    ? async () => {
                        await suggestCards();
                      }
                    : undefined
                }
                kinds={TEMPLATE_KINDS[templateId] ?? TEMPLATE_KINDS["podcast"]!}
                selectedId={selectedTemplateItem}
                face={{ status: faceStatus, on: avoidFace, onChange: toggleAvoidFace }}
                lineKeysOf={(item) => lineKeys(item, itemsTheme)}
              />
            </div>
          )}

          {tab === "templates" && !templatesUnlocked && (
            <div className="mb-4 flex items-start gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Template สำหรับสมาชิกรายเดือนและรายปี</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  ดูตัวอย่างได้ สมัครแพ็กเกจเพื่อใช้ template การ์ดจาก AI และปุ่ม "ทำให้เลย"
                </p>
              </div>
              <Button size="sm" onClick={() => window.location.assign("/billing")}>
                ดูแพ็กเกจ
              </Button>
            </div>
          )}
          {tab === "templates" && (
            <StylePicker
              templatesOnly
              sampleFrame={sampleFrame}
              activeId={style.id}
              activeStyle={style}
              language={languages[0] ?? "th"}
              onChange={changeGlobalStyle}
              onSelect={pickStyle}
            />
          )}
          {tab === "customize" && (
            <div className="space-y-5">
              <StyleControls
                style={style}
                onChange={changeGlobalStyle}
                scripts={languages.map((c) => (c === "en" ? "latin" : c))}
                lineCount={Math.max(2, previewLineCount)}
                language={languages[0] ?? "th"}
              />
              <Accordion type="single" collapsible className="border-t border-border">
                <AccordionItem value="caption-languages" className="border-b-0">
                  <AccordionTrigger className="hover:no-underline">ภาษาและฟอนต์</AccordionTrigger>
                  <AccordionContent className="space-y-2">
                    <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      ภาษา (เลือกเพิ่ม/เอาออกได้)
                    </Label>
                    <div className="flex flex-wrap gap-2">
                      {LANGUAGES.map((l) => {
                        const on = languages.includes(l.code);
                        return (
                          <Button
                            key={l.code}
                            type="button"
                            size="sm"
                            variant={on ? "default" : "secondary"}
                            onClick={() => {
                              const next = on
                                ? languages.filter((c) => c !== l.code)
                                : [...languages, l.code];
                              if (!next.length) {
                                toast.error("ต้องเลือกอย่างน้อย 1 ภาษา");
                                return;
                              }
                              setLanguages(next);
                              if (!on) setStyle((s) => ({ ...s, fontFamily: l.font }));
                            }}
                          >
                            {l.label}
                          </Button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      ภาษาแรกที่เลือกจะใช้ถอดเสียง และรายชื่อฟอนต์จะกรองตามภาษาที่เลือก
                    </p>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          )}

          {tab === "text" && (
            <div className="space-y-5">
              <CaptionList
                groups={groups}
                words={words}
                duration={duration}
                activeIndex={activeGroupIndex}
                selected={selectedWord != null && selectedWord < words.length ? selectedWord : null}
                onSelect={setSelectedWord}
                onSeek={seekTo}
                onPreview={previewRange}
                onChange={updateWords}
                onRetranscribe={(start, end) => void retranscribeRange(start, end)}
                busy={retryingSync}
                popoverEdit={false}
                showSub={!!subtitles}
                onSubChange={editSubtitle}
              />

              {words.some((w) => w.confidenceLabel === "low" || w.confidenceLabel === "review") && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <span className="min-w-0 flex-1">
                    มี{" "}
                    {
                      words.filter(
                        (w) => w.confidenceLabel === "low" || w.confidenceLabel === "review",
                      ).length
                    }{" "}
                    คำที่ AI ไม่แน่ใจ (ขีดเส้นใต้สีเหลือง)
                  </span>
                  <Button size="sm" variant="secondary" onClick={() => setTab("accuracy")}>
                    ตรวจทีละคำ
                  </Button>
                </div>
              )}

              <Accordion type="multiple" className="border-t border-border">
                <AccordionItem value="bulk-text">
                  <AccordionTrigger className="text-sm">
                    แก้ทั้งข้อความในครั้งเดียว
                  </AccordionTrigger>
                  <AccordionContent className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      การอัปเดตส่วนนี้จะคำนวณเวลาของคำใหม่ทั้งคลิป
                    </p>
                    <Textarea
                      value={transcript}
                      onChange={(e) => setTranscript(e.target.value)}
                      rows={10}
                      placeholder="กด “สร้างซับด้วย AI” หรือพิมพ์ข้อความเองที่นี่..."
                    />
                    <div className="flex gap-2">
                      <Button onClick={applyTranscriptEdit}>
                        <Wand2 className="mr-2 h-4 w-4" /> อัปเดตซับ
                      </Button>
                      <span className="self-center text-xs text-muted-foreground">
                        {words.length} คำ · {groups.length} บล็อก
                      </span>
                    </div>
                  </AccordionContent>
                </AccordionItem>
                <AccordionItem value="advanced-words">
                  <AccordionTrigger className="text-sm">
                    เครื่องมือคำขั้นสูง (แยก/รวมคำ, ตรวจซิงก์)
                  </AccordionTrigger>
                  <AccordionContent>
                    <WordTimelineEditor
                      words={words}
                      duration={duration}
                      onChange={updateWords}
                      onPreview={previewRange}
                      onRetryIssues={(issues) => void retrySyncIssues(issues)}
                      retrying={retryingSync}
                    />
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          )}

          {tab === "accuracy" && (
            <div className="space-y-8">
              <AccuracyPanel
                words={words}
                segments={segments}
                duration={duration}
                language={languages[0] ?? "th"}
                busy={retryingSync}
                onPreview={previewRange}
                onRetranscribe={(start, end) => void retranscribeRange(start, end)}
                onRetranscribeAllWeak={() => void retranscribeWeakSpots()}
              />
              <div className="border-t border-border pt-6">
                <GlossaryManager
                  glossary={glossary}
                  rules={lexRules}
                  onGlossaryChange={setGlossary}
                  onRulesChange={setLexRules}
                  onApplyNow={() => {
                    const ruled = applyRulesToWords(words, lexRules);
                    setLexRules(ruled.rules);
                    setWords(ruled.words);
                    setTranscript(wordsToTranscript(ruled.words));
                    toast.success(
                      ruled.changed ? `แก้คำตามกฎ ${ruled.changed} จุด` : "ไม่พบคำที่ต้องแก้ตามกฎ",
                    );
                  }}
                />
              </div>
            </div>
          )}

          {tab === "audio" && (
            <SoundLibrary
              onAdd={addSound}
              usage={sounds.reduce<Record<string, number>>((n, c) => {
                n[c.sound] = (n[c.sound] ?? 0) + 1;
                return n;
              }, {})}
            />
          )}
        </section>

        {/* Right: preview */}
        <section
          className={cn(
            // The video runs the full height on the right, like CapCut.
            "order-1 min-w-0 shrink-0 lg:order-none lg:row-span-full lg:flex lg:min-h-0 lg:flex-col",
            desktopInspector ? "lg:col-start-4" : "lg:col-start-3",
          )}
        >
          <div className="studio-panel rounded-xl border border-border bg-card p-2 sm:p-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
            {expanded && (
              <>
                <div className="fixed inset-0 z-[65] bg-black" aria-hidden="true" />
                {/* A tap on the video plays or pauses (the video's own click); text and
                    stickers above it stay draggable while paused. The big ▶ only shows
                    the state and lets taps through. */}
                {!playing && (
                  <div className="pointer-events-none fixed inset-0 z-[75] flex items-center justify-center">
                    <span className="grid h-20 w-20 place-items-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur-sm">
                      <Play className="ml-1 h-9 w-9" />
                    </span>
                  </div>
                )}
                <div className="fixed inset-x-0 bottom-0 z-[80] flex items-center gap-3 bg-gradient-to-t from-black/80 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
                  <Button
                    size="icon"
                    variant="secondary"
                    className="h-11 w-11 shrink-0 rounded-full bg-white/15 text-white hover:bg-white/25"
                    onClick={togglePlay}
                    aria-label={playing ? "หยุด" : "เล่น"}
                  >
                    {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                  </Button>
                  <Clocked clock={clock}>
                    {(t) => (
                      <Slider
                        className="min-w-0 flex-1"
                        value={[t]}
                        min={0}
                        max={Math.max(duration, 0.1)}
                        step={0.01}
                        aria-label="ตำแหน่งวิดีโอ (เต็มจอ)"
                        onValueChange={([v]) => seekTo(v ?? 0)}
                      />
                    )}
                  </Clocked>
                </div>
                <div className="fixed inset-x-0 top-0 z-[80] flex items-center justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
                  <span className="rounded-full bg-black/60 px-3 py-1 font-mono text-xs text-white">
                    <Clocked clock={clock}>{(t) => fmt(t)}</Clocked> / {fmt(duration)}
                  </span>
                  <Button
                    size="icon"
                    variant="secondary"
                    className="h-11 w-11 rounded-full bg-black/60 text-white hover:bg-black/80"
                    onClick={() => setExpanded(false)}
                    aria-label="ออกจากเต็มจอ"
                  >
                    <X className="h-5 w-5" />
                  </Button>
                </div>
              </>
            )}
            {/* Desktop: the player fills all the height of the right column (CapCut). */}
            <div
              ref={previewSlotRef}
              className="lg:flex lg:min-h-0 lg:flex-1 lg:items-center lg:justify-center"
            >
              <div
                ref={frameRef}
                style={desktopFrameHeight ? { height: desktopFrameHeight } : undefined}
                title={
                  videoUrl
                    ? "ลากข้อความเพื่อย้าย · ลากจุดมุมเพื่อย่อ/ขยาย · ลากปุ่มด้านบนเพื่อหมุน · ดับเบิลคลิกเพื่อแก้ข้อความ"
                    : undefined
                }
                className={cn(
                  "mx-auto max-w-full overflow-hidden bg-preview",
                  "aspect-[9/16]",
                  expanded
                    ? "fixed left-1/2 top-1/2 z-[70] h-[100dvh] w-auto max-w-[100vw] -translate-x-1/2 -translate-y-1/2"
                    : "relative h-[26dvh] w-auto rounded-xl shadow-primary-lg ring-1 ring-primary/20 sm:h-[30dvh]",
                )}
              >
                {videoUrl ? (
                  <>
                    <video
                      ref={videoRef}
                      src={previewSrc}
                      preload="auto"
                      // iOS Safari shows a blank box until a video has played once
                      onLoadedData={(e) => primeFirstFrame(e.currentTarget)}
                      className="h-full w-full object-cover will-change-transform"
                      playsInline
                      onLoadedMetadata={(e) => {
                        setDuration(e.currentTarget.duration);
                        const at = restoreAtRef.current;
                        restoreAtRef.current = null;
                        if (at != null) e.currentTarget.currentTime = at;
                      }}
                      // iPhone Safari can drop the decoded video under memory
                      // pressure or a failed seek: the element empties and starts
                      // over at 0. Reload it and return to where the person was.
                      onEmptied={() => {
                        if (lastClockRef.current > 0.2) restoreAtRef.current = lastClockRef.current;
                      }}
                      onError={(e) => {
                        const v = e.currentTarget;
                        if (lastClockRef.current > 0.2) restoreAtRef.current = lastClockRef.current;
                        playIntentRef.current = false;
                        setPlaying(false);
                        window.setTimeout(() => v.load(), 300);
                      }}
                      onEnded={() => setPlaying(false)}
                      // Follow the real state: iOS can pause on its own (calls,
                      // other audio), and a play can start late.
                      onPause={(e) => {
                        setBuffering(false);
                        if (!isPriming(e.currentTarget)) setPlaying(false);
                      }}
                      onPlaying={(e) => {
                        setBuffering(false);
                        if (!isPriming(e.currentTarget)) setPlaying(true);
                      }}
                      // a big phone clip can take a moment to start: say so
                      onWaiting={(e) => {
                        if (!isPriming(e.currentTarget)) setBuffering(true);
                      }}
                      onCanPlay={() => setBuffering(false)}
                      onClick={togglePlay}
                    />
                    {/* the last picture, held over the video while it jumps a cut */}
                    <canvas
                      ref={holdRef}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                      style={{ visibility: "hidden" }}
                    />
                    {preview.state === "making" ? (
                      <div className="absolute inset-0 z-[36] flex flex-col items-center justify-center gap-2 bg-black/55 px-4 text-center text-white">
                        <Loader2 className="h-7 w-7 animate-spin" />
                        <div className="text-sm font-semibold">
                          กำลังเตรียมพรีวิวให้เล่นลื่น… {Math.round(preview.ratio * 100)}%
                        </div>
                        <div className="text-xs text-white/80">
                          คลิปความละเอียดสูง ระหว่างนี้กดสร้างซับได้เลย ·
                          ไฟล์ที่ส่งออกยังคมเท่าต้นฉบับ
                        </div>
                        <button
                          type="button"
                          onClick={skipPreviewCopy}
                          className="mt-1 rounded-full border border-white/40 px-3 py-1 text-xs text-white/90"
                        >
                          เล่นไฟล์ต้นฉบับไปก่อน
                        </button>
                      </div>
                    ) : null}
                    {buffering && playing ? (
                      <div className="pointer-events-none absolute inset-0 z-[35] grid place-items-center">
                        <Loader2 className="h-9 w-9 animate-spin text-white drop-shadow-lg" />
                      </div>
                    ) : null}
                  </>
                ) : (
                  <button
                    onClick={() => openFilePicker()}
                    className="flex h-full w-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground"
                  >
                    <Upload className="h-6 w-6" />
                    แตะเพื่ออัปโหลดคลิป
                  </button>
                )}
                {/* Only the preview layers follow every clock tick. */}
                <Clocked clock={clock}>
                  {(t) => (
                    <>
                      <BrollOverlay
                        scenes={scenes}
                        sceneElements={sceneElements}
                        time={t}
                        playing={playing}
                      />
                      {(() => {
                        // Every visible clip: the caption line, then free texts on top.
                        // Podcast Stack draws its caption line in TemplateItemsOverlay
                        const line =
                          captionsOn && !stackOn
                            ? groups.find((g) => captionShowsAt(g, t, 0, quiet))
                            : undefined;
                        const visible = [
                          ...(line
                            ? [
                                {
                                  ref: { kind: "caption", id: line.id ?? "" } as ClipRef,
                                  group: line,
                                },
                              ]
                            : []),
                          ...textGroups
                            .filter((g) => t >= g.start && t <= g.end)
                            .map((g) => ({
                              ref: { kind: "text", id: g.id ?? "" } as ClipRef,
                              group: g,
                            })),
                        ];
                        return visible.map(({ ref, group }, i) => {
                          const selected =
                            selectedClip?.kind === ref.kind && selectedClip.id === ref.id;
                          return (
                            <CaptionOverlay
                              key={`${ref.kind}-${ref.id}`}
                              group={group}
                              time={t}
                              style={mergedStyle(style, group)}
                              height={frameHeight}
                              safeArea={false}
                              zIndex={selected ? 40 : 30 + i}
                              onSelect={() => selectClip(ref)}
                              onPositionChange={({ posX, posY }) => styleClip(ref, { posX, posY })}
                              onEditText={(text) => editClipText(ref, text)}
                              onTransform={(patch) => styleClip(ref, patch)}
                              onSubResize={
                                ref.kind === "caption"
                                  ? (subSize) => changeGlobalStyle({ subSize })
                                  : undefined
                              }
                              onDelete={() => deleteClip(ref)}
                              onEdit={() =>
                                ref.kind === "text"
                                  ? editTextLayer(ref.id)
                                  : editCaptionClip(ref.id)
                              }
                              showHandles={!playing && selected}
                            />
                          );
                        });
                      })()}
                      <ViralTextOverlay
                        scenes={scenes}
                        sceneElements={sceneElements}
                        time={t}
                        height={frameHeight}
                      />
                      <TemplateItemsOverlay
                        items={templateItems}
                        theme={itemsTheme}
                        time={t}
                        width={frameWidth}
                        height={frameHeight}
                        onChange={setTemplateItems}
                        interactive={!playing}
                        selectedId={selectedTemplateItem}
                        onSelect={(id) => {
                          setSelectedTemplateItem(id);
                          if (id) {
                            letGoForTemplate();
                            setTab("templates");
                          }
                        }}
                        stack={
                          stackOn
                            ? {
                                line: captionsOn
                                  ? (groups.find((g) => captionShowsAt(g, t, 0, quiet)) ?? null)
                                  : null,
                                options: stackOptions,
                              }
                            : undefined
                        }
                      />
                      {stickers.some((sticker) => sticker.kind !== "text") && (
                        <StickerOverlay
                          stickers={stickers.filter((sticker) => sticker.kind !== "text")}
                          time={t}
                          width={frameWidth}
                          height={frameHeight}
                          selectedId={selectedSticker}
                          onSelect={setSelectedSticker}
                          onChange={updateSticker}
                          onRemove={removeSticker}
                          onEdit={editTextLayer}
                          interactive={!playing}
                        />
                      )}
                    </>
                  )}
                </Clocked>
              </div>
            </div>

            {debugPlayback && <PlaybackDebug videoRef={videoRef} />}
            <div className="mt-2 space-y-2 lg:mt-4 lg:space-y-3">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 lg:gap-y-3">
                <Button
                  size="icon"
                  variant="secondary"
                  className="h-10 w-10 shrink-0"
                  onClick={togglePlay}
                  disabled={!videoUrl}
                  aria-label={playing ? "หยุด" : "เล่น"}
                >
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </Button>
                <Clocked clock={clock}>
                  {(t) => (
                    <Slider
                      className="min-w-0 flex-1 lg:order-first lg:basis-full"
                      value={[t]}
                      min={0}
                      max={Math.max(duration, 0.1)}
                      step={0.01}
                      aria-label="ตำแหน่งวิดีโอ"
                      onValueChange={([v]) => {
                        seekTo(v ?? 0);
                      }}
                    />
                  )}
                </Clocked>
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground sm:text-xs lg:flex-1">
                  <Clocked clock={clock}>{(t) => fmt(t)}</Clocked>
                  <span className="hidden sm:inline"> / {fmt(duration)}</span>
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-10 shrink-0 gap-1 px-2.5 font-semibold"
                  onClick={addTextLayer}
                  disabled={!videoUrl}
                  aria-label="เพิ่มข้อความ"
                  title="เพิ่มข้อความ"
                >
                  <Type className="h-4 w-4" />
                  <span className="hidden sm:inline lg:hidden 2xl:inline">ข้อความ</span>
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-10 w-10 shrink-0"
                  onClick={() => {
                    const next = !muted;
                    setMuted(next);
                    if (videoRef.current) videoRef.current.muted = next;
                  }}
                  disabled={!videoUrl}
                  aria-label={muted ? "เปิดเสียง" : "ปิดเสียง"}
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-10 w-10 shrink-0"
                  onClick={() => setExpanded(true)}
                  disabled={!videoUrl}
                  aria-label="ขยายเต็มจอ"
                >
                  <Maximize2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* Desktop: settings for the selection, on the right */}
        {desktopInspector && (
          <Inspector
            className="hidden lg:col-start-3 lg:row-start-1 lg:block"
            words={words}
            duration={duration}
            selectedWord={selectedWordValid}
            lineRange={selectedLineRange}
            sticker={stickers.find((sticker) => sticker.id === selectedSticker) ?? null}
            stickerLabel={
              timelineLanes.stickers?.find((item) => item.id === selectedSticker)?.label ?? ""
            }
            style={style}
            busy={retryingSync}
            onWordsChange={updateWords}
            onSelectWord={setSelectedWord}
            onPreview={previewRange}
            onRetranscribe={(start, end) => void retranscribeRange(start, end)}
            onStickerChange={updateSticker}
            onStickerRemove={removeSticker}
            onStickerDuplicate={duplicateSticker}
            onStickerSplit={(id) => splitClip({ kind: "text", id })}
            onOpenStickers={() => setTab("stickers")}
            onStyleChange={changeGlobalStyle}
            onClose={() => {
              selectClip(null);
              setSelectedSound(null);
            }}
            sound={soundEditing(selectedSound)}
            clip={selectedClip ? clipEditing(selectedClip) : null}
          />
        )}

        {/* Phone: in a settings tab the timeline makes room for the panel */}
        {duration > 0 && SETTINGS_TABS.includes(tab) && (
          <button
            type="button"
            onClick={() => setPhoneTimeline((on) => !on)}
            aria-expanded={!phoneTimelineHidden}
            className="order-2 flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-card py-1 text-xs text-muted-foreground lg:hidden"
          >
            <ChevronDown
              className={cn("h-3.5 w-3.5 transition-transform", !phoneTimelineHidden && "rotate-180")}
            />
            {phoneTimelineHidden ? "แสดงไทม์ไลน์" : "ซ่อนไทม์ไลน์"}
          </button>
        )}
        {/* Phone: word timeline right under the video */}
        {duration > 0 && (
          <div
            className={cn(
              "studio-panel order-2 min-w-0 shrink-0 overflow-hidden rounded-xl border border-border bg-card lg:hidden",
              phoneTimelineHidden && "hidden",
            )}
          >
            <WordTrack
              words={words}
              duration={duration}
              time={time}
              cuts={silences}
              selected={selectedWord != null && selectedWord < words.length ? selectedWord : null}
              onSelect={(index) => {
                setSelectedSticker(null);
                setSelectedWord(index);
              }}
              onSeek={seekTo}
              onRetime={retimeWord}
              onMove={moveWord}
              compact
              centered
              clock={playClock}
              lanes={timelineLanes}
              selectedSticker={selectedSticker}
              onStickerTime={(id, start, end) => updateSticker(id, { start, end })}
              selectedText={selectedClip}
              onSelectText={(ref) => {
                selectClip(ref);
                if (!isDesktop && textSheet) setTextSheet(ref.id);
              }}
              onTextTime={retimeClip}
              selectedTexts={timelineSelection}
              onSelectTexts={selectClips}
              onMoveTexts={moveClips}
              multiSelect={multiMode}
              videoParts={parts}
              selectedPart={selectedPartValid}
              onSelectPart={selectPart}
              selectedSound={selectedSound}
              onSelectSound={selectSound}
              selectedTemplate={selectedTemplateItem}
              onSelectTemplate={selectTemplateItem}
              onTemplateTime={retimeTemplateItem}
              onSoundTime={retimeSound}
              onSelectSticker={(id) => {
                setSelectedWord(null);
                setSelectedPart(null);
                setSelectedSticker(id);
                setTab("stickers");
              }}
              onDeselect={() => {
                setSelectedTemplateItem(null);
                setSelectedWord(null);
                setSelectedSticker(null);
                setSelectedSound(null);
                setSelectedPart(null);
                if (!multiMode) setMultiClips([]);
              }}
              onScrubStart={() => {
                if (playing) {
                  videoRef.current?.pause();
                  setPlaying(false);
                }
              }}
            />
          </div>
        )}

        {/* Desktop: word timeline under the menu and inspector; the preview
            runs the full height beside it, like CapCut */}
        {duration > 0 && (
          <div className="hidden min-w-0 lg:col-start-1 lg:col-end-[-2] lg:row-start-2 lg:block">
            <div className="studio-panel relative overflow-hidden rounded-xl border border-border bg-card">
              {liveMulti.length <= 1 && (selectedPartValid != null || selectedPlainSticker) && (
                <div
                  role="toolbar"
                  aria-label={
                    selectedPartValid != null ? "ช่วงวิดีโอที่เลือก" : "สติกเกอร์ที่เลือก"
                  }
                  className="absolute right-24 top-2 z-20 flex items-center gap-1 rounded-full border border-border bg-background/95 py-1 pl-3 pr-1 text-xs shadow-md"
                >
                  <span className="mr-1">
                    {selectedPartValid != null
                      ? `ช่วงวิดีโอ ${selectedPartValid + 1}${parts[selectedPartValid]?.removed ? " (ลบแล้ว)" : ""}`
                      : "สติกเกอร์"}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7"
                    title="ตัดตรงเส้นเวลา (⌘/Ctrl+B)"
                    onClick={() =>
                      selectedPlainSticker && selectedPartValid == null
                        ? splitSticker(selectedPlainSticker)
                        : splitVideoAtPlayhead()
                    }
                  >
                    <Scissors className="h-3.5 w-3.5" /> ตัด
                  </Button>
                  {selectedPartValid == null && selectedPlainSticker && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7"
                      onClick={() => duplicateSticker(selectedPlainSticker)}
                    >
                      <Copy className="h-3.5 w-3.5" /> ทำซ้ำ
                    </Button>
                  )}
                  {selectedPartValid != null && parts[selectedPartValid]?.removed ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7"
                      onClick={() => restoreVideoPart(selectedPartValid)}
                    >
                      <Undo2 className="h-3.5 w-3.5" /> กู้คืน
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-destructive"
                      onClick={() =>
                        selectedPartValid != null
                          ? deleteVideoPart(selectedPartValid)
                          : selectedPlainSticker && removeSticker(selectedPlainSticker)
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" /> ลบ
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7"
                    onClick={() => {
                      setSelectedPart(null);
                      setSelectedSticker(null);
                    }}
                  >
                    ยกเลิก
                  </Button>
                </div>
              )}
              {liveMulti.length > 1 && (
                <div
                  role="toolbar"
                  aria-label="ข้อความที่เลือกไว้"
                  className="absolute right-24 top-2 z-20 flex items-center gap-2 rounded-full border border-border bg-background/95 py-1 pl-3 pr-1 text-xs shadow-md"
                >
                  <span>เลือก {liveMulti.length} ข้อความ · ลากเพื่อย้ายพร้อมกัน</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-destructive"
                    onClick={() => deleteClips(liveMulti)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> ลบ
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7"
                    onClick={() => setMultiClips([])}
                  >
                    ยกเลิก
                  </Button>
                </div>
              )}
              <WordTrack
                onDeselect={() => {
                  setSelectedTemplateItem(null);
                  setMultiClips([]);
                  setSelectedPart(null);
                }}
                words={words}
                duration={duration}
                time={time}
                cuts={silences}
                selected={selectedWord != null && selectedWord < words.length ? selectedWord : null}
                onSelect={(index) => {
                  setSelectedSticker(null);
                  setSelectedWord(index);
                }}
                onSeek={seekTo}
                onRetime={retimeWord}
                onMove={moveWord}
                clock={playClock}
                lanes={timelineLanes}
                selectedSticker={selectedSticker}
                onStickerTime={(id, start, end) => updateSticker(id, { start, end })}
                selectedText={selectedClip}
                onSelectText={(ref) => {
                  selectClip(ref);
                  if (!isDesktop && textSheet) setTextSheet(ref.id);
                }}
                onTextTime={retimeClip}
                selectedTexts={timelineSelection}
                onSelectTexts={selectClips}
                onMoveTexts={moveClips}
                videoParts={parts}
                selectedPart={selectedPartValid}
                onSelectPart={selectPart}
                selectedSound={selectedSound}
                onSelectSound={selectSound}
                selectedTemplate={selectedTemplateItem}
                onSelectTemplate={selectTemplateItem}
                onTemplateTime={retimeTemplateItem}
                onSoundTime={retimeSound}
                onSelectSticker={(id) => {
                  setSelectedWord(null);
                  setSelectedPart(null);
                  setSelectedSticker(id);
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Phone: editing a text clip */}
      {!isDesktop &&
        (() => {
          const ref: ClipRef | null =
            textSheet && selectedClip?.id === textSheet ? selectedClip : null;
          const clip = ref ? clipEditing(ref) : null;
          if (!ref || !clip) return null;
          const layer = ref.kind === "text" ? stickers.find((s) => s.id === ref.id) : undefined;
          return <MobileTextSheet clip={clip} autoFocus={layer?.asset === "ข้อความ"} />;
        })()}

      {/* Phone: tools for the selected sound replace the bottom menu */}
      {!isDesktop &&
        (() => {
          const sound = soundEditing(selectedSound);
          if (!sound) return null;
          return (
            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
              <div className="flex items-center gap-3 px-4 pt-2.5">
                <span className="max-w-[40%] truncate text-xs font-semibold text-sky-400">
                  ♪ {sound.name}
                </span>
                <Slider
                  value={[sound.volume * 100]}
                  min={0}
                  max={200}
                  step={5}
                  aria-label="ระดับเสียง"
                  className="flex-1"
                  onValueChange={([value]) => sound.onVolume((value ?? 100) / 100)}
                />
                <span className="w-10 text-right font-mono text-xs">
                  {Math.round(sound.volume * 100)}%
                </span>
              </div>
              <nav aria-label="เครื่องมือเสียง" className="grid h-14 grid-cols-5 px-1">
                {(
                  [
                    { label: "ฟัง", icon: Play, run: sound.onPreview },
                    { label: "ตัด", icon: Scissors, run: sound.onSplit },
                    { label: "ทำซ้ำ", icon: Copy, run: sound.onDuplicate },
                    { label: "ลบ", icon: Trash2, run: sound.onDelete },
                    { label: "กลับ", icon: ChevronDown, run: () => setSelectedSound(null) },
                  ] satisfies { label: string; icon: LucideIcon; run: () => void }[]
                ).map(({ label, icon: Icon, run }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={run}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground",
                      label === "ลบ" && "text-destructive",
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </nav>
            </div>
          );
        })()}

      {/* Phone: tools for the selected text clip replace the bottom menu */}
      {!isDesktop && selectedClip && !textSheet && selectedWordValid == null && !multiMode && (
        <nav
          aria-label="เครื่องมือข้อความ"
          className="fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-7 border-t border-border bg-background/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          {(
            [
              { label: "แก้ไข", icon: Pencil, run: () => setTextSheet(selectedClip.id) },
              { label: "ตัด", icon: Scissors, run: () => splitClip(selectedClip) },
              { label: "ทำซ้ำ", icon: Copy, run: () => duplicateClip(selectedClip) },
              { label: "ลบ", icon: Trash2, run: () => deleteClip(selectedClip) },
              {
                label: "เลือกหลายอัน",
                icon: ListChecks,
                run: () => {
                  const first = selectedClip;
                  selectClip(null);
                  setMultiMode(true);
                  setMultiClips([first]);
                },
              },
              { label: "เพิ่มข้อความ", icon: Type, run: addTextLayer },
              { label: "กลับ", icon: ChevronDown, run: () => selectClip(null) },
            ] satisfies { label: string; icon: LucideIcon; run: () => void }[]
          ).map(({ label, icon: Icon, run }) => (
            <button
              key={label}
              type="button"
              onClick={run}
              className={cn(
                "flex flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground",
                label === "ลบ" && "text-destructive",
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>
      )}

      {/* Phone: tools for a selected video piece or sticker replace the bottom menu */}
      {!isDesktop &&
        !multiMode &&
        (selectedPartValid != null || selectedPlainSticker) &&
        (() => {
          const part = selectedPartValid != null ? parts[selectedPartValid] : null;
          const sticker = part ? null : selectedPlainSticker;
          const items: { label: string; icon: LucideIcon; run: () => void }[] = part
            ? [
                { label: "ตัด", icon: Scissors, run: splitVideoAtPlayhead },
                part.removed
                  ? {
                      label: "กู้คืน",
                      icon: Undo2,
                      run: () => restoreVideoPart(selectedPartValid!),
                    }
                  : { label: "ลบ", icon: Trash2, run: () => deleteVideoPart(selectedPartValid!) },
                { label: "กลับ", icon: ChevronDown, run: () => setSelectedPart(null) },
              ]
            : [
                { label: "ตัด", icon: Scissors, run: () => splitSticker(sticker!) },
                { label: "ทำซ้ำ", icon: Copy, run: () => duplicateSticker(sticker!) },
                { label: "ลบ", icon: Trash2, run: () => removeSticker(sticker!) },
                { label: "กลับ", icon: ChevronDown, run: () => setSelectedSticker(null) },
              ];
          return (
            <nav
              aria-label={part ? "เครื่องมือช่วงวิดีโอ" : "เครื่องมือสติกเกอร์"}
              className={cn(
                "fixed inset-x-0 bottom-0 z-40 grid h-14 border-t border-border bg-background/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden",
                items.length === 3 ? "grid-cols-3" : "grid-cols-4",
              )}
            >
              {items.map(({ label, icon: Icon, run }) => (
                <button
                  key={label}
                  type="button"
                  onClick={run}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground",
                    label === "ลบ" && "text-destructive",
                  )}
                >
                  <Icon className="h-5 w-5" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </nav>
          );
        })()}

      {/* Phone: select-several mode */}
      {!isDesktop && multiMode && (
        <nav
          aria-label="เลือกหลายข้อความ"
          className="fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-4 border-t border-border bg-background/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <span className="flex items-center justify-center text-[11px] font-semibold">
            เลือก {liveMulti.length}
          </span>
          {(
            [
              { label: "เลือกทั้งหมด", icon: ListChecks, run: () => void selectAllClips() },
              {
                label: "ลบ",
                icon: Trash2,
                run: () => (liveMulti.length ? deleteClips(liveMulti) : undefined),
              },
              {
                label: "เสร็จ",
                icon: ChevronDown,
                run: () => {
                  setMultiMode(false);
                  setMultiClips([]);
                },
              },
            ] satisfies { label: string; icon: LucideIcon; run: () => void }[]
          ).map(({ label, icon: Icon, run }) => (
            <button
              key={label}
              type="button"
              onClick={run}
              className={cn(
                "flex flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground",
                label === "ลบ" && "text-destructive",
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>
      )}

      {/* Phone: tools for the selected word replace the bottom menu */}
      {!isDesktop && selectedWordValid != null && (
        <MobileWordBar
          words={words}
          index={selectedWordValid}
          duration={duration}
          lineRange={selectedLineRange}
          busy={retryingSync}
          onChange={updateWords}
          onSelect={setSelectedWord}
          onPreview={previewRange}
          onRetranscribe={(start, end) => void retranscribeRange(start, end)}
        />
      )}

      {/* Phone: bottom toolbar */}
      <nav
        hidden={
          !isDesktop &&
          (selectedWordValid != null ||
            selectedClip != null ||
            selectedSound != null ||
            multiMode ||
            selectedPartValid != null ||
            selectedPlainSticker != null)
        }
        aria-label="เมนูเครื่องมือ"
        className="fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-7 border-t border-border bg-background/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {SECTIONS.map(({ id, short, tab: target, icon: Icon }) => {
          const current = sectionOf(tab) === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={current ? "page" : undefined}
              onClick={() => {
                if (!current) setTab(target);
              }}
              className={cn(
                "flex min-w-0 flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px]",
                current ? "font-semibold text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="h-5 w-5" />
              {short}
            </button>
          );
        })}
      </nav>
    </main>
  );
}
