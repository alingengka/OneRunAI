/**
 * Export แบบ WebCodecs (เส้นทางหลัก)
 *
 * ต่างจากเส้นทางเดิม (canvas.captureStream + MediaRecorder) ตรงที่ "ไม่แข่งกับเวลาจริง":
 * เรา seek วิดีโอไปทีละเฟรมตามช่วงเวลาคงที่ (1/fps) รอ event `seeked` จริง วาดลง canvas
 * แล้วเข้ารหัสเฟรมนั้นทันทีด้วย VideoEncoder เครื่องช้าก็แค่ export นานขึ้น
 * แต่ไฟล์ที่ได้มีเฟรมครบทุกช่วงเวลา ไม่มีเฟรมหลุด
 *
 * เสียงประมวลผลล่วงหน้าด้วย OfflineAudioContext (เร็วกว่าเวลาจริงมาก) แล้วเข้ารหัสด้วย
 * AudioEncoder จากนั้นรวม video+audio เป็นไฟล์ .mp4 เดียวด้วย mp4-muxer
 */
import { releaseCanvas } from "./release-canvas";
import {
  loadTemplateFont,
  loadTemplateImages,
  type StackOptions,
  type TemplateItem,
  type TemplateTheme,
} from "../template-items";
import { aacAudioSpecificConfig } from "./aac-config";

/** AAC configs get the plain 2-byte AudioSpecificConfig (see aac-config). */
function aacConfigFixed(config: AudioDecoderConfig): AudioDecoderConfig {
  if (!/^mp4a\.40/.test(config.codec)) return config;
  return {
    ...config,
    description: aacAudioSpecificConfig(
      config.description,
      config.sampleRate,
      config.numberOfChannels,
    ),
  };
}
import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import { decodeAudioFromFile, type Segment } from "./audio";
import type { MotionElement, MotionScene } from "./motion";
import {
  createBurnRenderer,
  ensureCaptionFonts,
  targetSize,
  type ExportResolution,
  type VideoTransitions,
} from "./burn-render";
import { brollWindows, createBrollTrack, type BrollTrack } from "./broll";
import { createStickerLayer, type Sticker, type StickerLayer } from "./stickers";
import { openFrameReader, probeVideo, type FrameReader } from "./frame-reader";
import { copyAudioPackets, type CopiedAudio } from "./audio-passthrough";
import { encodeAacFallback } from "./aac-fallback";
import { loadSound, outputTimeOf, restoreAudioSession, type SoundClip } from "../sounds";
import type { CaptionGroup, CaptionStyle } from "../captions";

/**
 * The browser can no longer read the picked video: on a computer it reads the
 * file from disk again, which fails once the file was moved, renamed, re-saved
 * or is a OneDrive/Google Drive placeholder ("Failed to fetch").
 */
export class SourceFileUnreadableError extends Error {
  constructor() {
    super(
      "อ่านไฟล์วิดีโอต้นฉบับไม่ได้ (ไฟล์อาจถูกย้าย เปลี่ยนชื่อ หรือแก้ไขหลังอัปโหลด) — กด “เลือกไฟล์เดิม” แล้วส่งออกใหม่ งานที่ทำไว้ไม่หาย",
    );
    this.name = "SourceFileUnreadableError";
  }
}

type Progress = (ratio: number) => void;

export function supportsWebCodecsExport(): boolean {
  return typeof window !== "undefined" && "VideoEncoder" in window && "VideoFrame" in window;
}

export type WebCodecsExportResult = {
  blob: Blob;
  ext: "mp4";
  width: number;
  height: number;
  fps: number;
  frames: number;
  expectedDuration: number;
  audioCodec: "aac" | "opus" | "none";
  /** how the sound got into the file (for support when a phone loses it) */
  audioPath: "encoder" | "wasm-aac" | "recorded" | "copied" | "none";
  /** The clip's audio was copied as is (no AudioEncoder): no noise reduction or fades. */
  audioCopied: boolean;
  /** Sound effects were placed but this browser could not mix them into the file. */
  soundsSkipped: boolean;
  videoCodec: string;
  renderMs: number;
  /** where the pictures came from (seeking the <video> is several times slower) */
  frameSource: FrameSource;
};

export type FrameSource = {
  /** the in-order decoder could open this clip */
  reader: boolean;
  decoded: number;
  /** a short decoder gap: the previous picture again */
  reused: number;
  seeked: number;
  seekMs: number;
  /** why the decoder was given up part way, if it was */
  dropped: string;
};

const dbg = (m: string) => {
  if ((window as unknown as { __EXPORT_DEBUG?: boolean }).__EXPORT_DEBUG)
    console.log("[webcodecs] " + m);
};

let probeCtx: CanvasRenderingContext2D | null = null;

/** True when a picture is (all but) pure black, judged on a 16x16 thumbnail. */
function isBlackPicture(image: CanvasImageSource): boolean {
  if (!probeCtx) {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 16;
    probeCtx = probe.getContext("2d", { willReadFrequently: true });
  }
  if (!probeCtx) return false;
  try {
    probeCtx.clearRect(0, 0, 16, 16);
    probeCtx.drawImage(image, 0, 0, 16, 16);
    const data = probeCtx.getImageData(0, 0, 16, 16).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 24 || data[i + 1]! > 24 || data[i + 2]! > 24) return false;
    }
    return true;
  } catch {
    return false; // unreadable: treat as a real picture
  }
}

/** Waits (briefly) until the <video> has put a decoded frame on screen. */
function presentedFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, 300);
    video.requestVideoFrameCallback?.(() => {
      window.clearTimeout(timer);
      resolve();
    });
  });
}

class SeekTimeoutError extends Error {
  constructor() {
    super("เลื่อนไปยังช่วงวิดีโอไม่สำเร็จ");
    this.name = "SeekTimeoutError";
  }
}

async function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new SeekTimeoutError());
    }, 10000);
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("seeked", done);
      video.removeEventListener("error", failed);
    };
    const done = () => {
      cleanup();
      resolve();
    };
    const failed = () => {
      cleanup();
      reject(new Error("อ่านช่วงวิดีโอไม่สำเร็จ"));
    };
    video.addEventListener("seeked", done, { once: true });
    video.addEventListener("error", failed, { once: true });
    video.currentTime = time;
  });
}

/**
 * Encodes one blank frame and waits for the result. Safari (iPhone) answers
 * "supported" to configs it then fails to encode, so a config is only trusted
 * once a frame has really come out.
 */
async function encoderWorks(config: VideoEncoderConfig): Promise<string | null> {
  let failure: string | null = null;
  let produced = false;
  let probeCanvas: HTMLCanvasElement | null = null;
  const encoder = new VideoEncoder({
    output: () => {
      produced = true;
    },
    error: (error) => {
      failure = error.message || String(error);
    },
  });
  try {
    encoder.configure(config);
    probeCanvas = document.createElement("canvas");
    probeCanvas.width = config.width;
    probeCanvas.height = config.height;
    probeCanvas.getContext("2d")?.fillRect(0, 0, config.width, config.height);
    const frame = new VideoFrame(probeCanvas, { timestamp: 0 });
    encoder.encode(frame, { keyFrame: true });
    frame.close();
    await Promise.race([
      encoder.flush(),
      new Promise((_, reject) => window.setTimeout(() => reject(new Error("timeout")), 8000)),
    ]);
  } catch (error) {
    failure ??= error instanceof Error ? error.message : String(error);
  } finally {
    try {
      if (encoder.state !== "closed") encoder.close();
    } catch {
      /* ignore */
    }
    releaseCanvas(probeCanvas);
  }
  return produced && !failure ? null : (failure ?? "no output");
}

/** เลือก codec วิดีโอที่เครื่องนี้เข้ารหัสได้จริงที่ความละเอียดนี้ */
async function pickVideoCodec(width: number, height: number, bitrate: number, fps: number) {
  // Lowest H.264 level that fits first: phones often reject levels above
  // what the frame size needs (High 4.0 covers 1080p30, 4.2 covers 1080p60).
  const large = width * height > 1920 * 1088;
  const candidates = large
    ? ["avc1.640033", "avc1.640034", "avc1.4d0033"]
    : fps > 30
      ? ["avc1.64002a", "avc1.4d002a", "avc1.640033"]
      : ["avc1.640028", "avc1.4d0028", "avc1.64002a", "avc1.640033"];
  // Level 4.x tops out around 20-25 Mbps.
  const avcBitrate = large ? bitrate : Math.min(bitrate, 20_000_000);
  const failures: string[] = [];
  for (const codec of candidates) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate: avcBitrate,
      framerate: fps,
      avc: { format: "avc" },
    };
    const support = await VideoEncoder.isConfigSupported(config).catch(() => null);
    if (!support?.supported) continue;
    const failure = await encoderWorks(config);
    if (!failure) return { codec, config, muxCodec: "avc" as const };
    failures.push(`${codec}: ${failure}`);
  }
  const vp9: VideoEncoderConfig = {
    codec: "vp09.00.51.08",
    width,
    height,
    bitrate,
    framerate: fps,
  };
  const support = await VideoEncoder.isConfigSupported(vp9).catch(() => null);
  if (support?.supported) {
    const failure = await encoderWorks(vp9);
    if (!failure) return { codec: vp9.codec, config: vp9, muxCodec: "vp9" as const };
    failures.push(`vp9: ${failure}`);
  }
  dbg(`no working encoder: ${failures.join(" | ")}`);
  throw new Error(
    `เบราว์เซอร์นี้เข้ารหัสวิดีโอ ${width}x${height} ไม่ได้ ลองลดความละเอียดหรือ FPS ลง` +
      (failures.length ? ` (${failures[0]})` : ""),
  );
}

async function pickAudioCodec(sampleRate: number, channels: number, only: "aac" | "opus") {
  const options: Array<{ codec: string; mux: "aac" | "opus" }> = [
    { codec: "mp4a.40.2", mux: "aac" as const },
    { codec: "opus", mux: "opus" as const },
  ].filter((option) => option.mux === only);
  for (const option of options) {
    const config: AudioEncoderConfig = {
      codec: option.codec,
      sampleRate,
      numberOfChannels: channels,
      bitrate: 128_000,
    };
    try {
      const support = await AudioEncoder.isConfigSupported(config);
      if (support.supported) return { config, mux: option.mux };
    } catch {
      /* ลองตัวถัดไป */
    }
  }
  return null;
}

/** First sample louder than a whisper, in seconds (null when silent throughout). */
function onsetOf(buffer: AudioBuffer): number | null {
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) if (Math.abs(data[i]!) > 0.02) return i / buffer.sampleRate;
  return null;
}

/**
 * Encodes a finished mix without AudioEncoder (older iPhone Safari): plays it
 * into a MediaRecorder in real time, then takes the recorded AAC/Opus packets.
 * The recorder starts a little late, so the recording is lined up with the
 * mix by where the sound first begins in each.
 */
async function recordMix(
  mix: AudioBuffer,
  total: number,
  onProgress?: (done: number) => void,
): Promise<CopiedAudio | null> {
  if (typeof MediaRecorder === "undefined") return null;
  // AAC only: Opus plays silent on iPhone, and the clip's own AAC is a
  // better fallback even without the effects.
  const mime = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4"].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
  if (!mime) return null;
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx({ sampleRate: mix.sampleRate });
  try {
    const destination = ctx.createMediaStreamDestination();
    const recorder = new MediaRecorder(destination.stream, {
      mimeType: mime,
      audioBitsPerSecond: 160_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    // Half a second of silence first: recorders drop the first instant of
    // what they hear, and this way that instant is the silence.
    const pad = 0.5;
    const padded = ctx.createBuffer(
      mix.numberOfChannels,
      mix.length + Math.round(pad * mix.sampleRate),
      mix.sampleRate,
    );
    for (let c = 0; c < mix.numberOfChannels; c++) {
      padded.getChannelData(c).set(mix.getChannelData(c), Math.round(pad * mix.sampleRate));
    }
    await ctx.resume();
    recorder.start();
    const source = ctx.createBufferSource();
    source.buffer = padded;
    source.connect(destination);
    source.start();
    const startedAt = ctx.currentTime;
    // it plays in real time: show how far along it is
    const ticker = window.setInterval(
      () => onProgress?.(Math.min(1, (ctx.currentTime - startedAt) / padded.duration)),
      250,
    );
    await new Promise<void>((resolve) => {
      source.onended = () => resolve();
    }).finally(() => window.clearInterval(ticker));
    await new Promise((r) => window.setTimeout(r, 150));
    recorder.stop();
    await stopped;
    const recorded = new Blob(chunks, { type: mime.split(";")[0] ?? mime });
    // Where the first sound is in the recording, read on the same packet
    // timeline the copy below uses.
    let lead = pad;
    try {
      const { ALL_FORMATS, AudioBufferSink, BlobSource, EncodedPacketSink, Input } =
        await import("mediabunny");
      const input = new Input({ source: new BlobSource(recorded), formats: ALL_FORMATS });
      try {
        const track = await input.getPrimaryAudioTrack();
        let a: number | null = null;
        if (track) {
          // decoded buffers can start before the first packet (codec pre-roll)
          let shift: number | null = null;
          const firstPacket = await new EncodedPacketSink(track).getFirstPacket();
          for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
            shift ??= (firstPacket?.timestamp ?? 0) - timestamp;
            const at = onsetOf(buffer);
            if (at != null) {
              a = timestamp + at + shift;
              break;
            }
          }
        }
        const b = onsetOf(mix);
        if (a != null && b != null && a - b > 0) lead = a - b;
        dbg(`recorded mix: onset ${a} vs ${b}`);
        // An Opus stream plays its first "pre-skip" samples silently; the copy
        // keeps that header, so start the copy that much later.
        if (track?.codec === "opus") {
          const head = (await track.getDecoderConfig())?.description;
          if (head && head.byteLength >= 12) {
            const bytes = ArrayBuffer.isView(head)
              ? new Uint8Array(head.buffer, head.byteOffset, head.byteLength)
              : new Uint8Array(head);
            lead += (bytes[10]! | (bytes[11]! << 8)) / 48000;
          }
        }
        // packets are copied whole: start on the packet edge nearest the lead
        if (track) {
          const sink = new EncodedPacketSink(track);
          const at = await sink.getPacket(lead);
          const next = at ? await sink.getNextPacket(at) : null;
          if (at) {
            lead =
              next && next.timestamp - lead < lead - at.timestamp ? next.timestamp : at.timestamp;
          }
        }
      } finally {
        input.dispose();
      }
    } catch {
      /* keep the planned lead-in */
    }
    dbg(`recorded mix: lead ${lead.toFixed(3)}s`);
    const out = await copyAudioPackets(recorded, [{ start: lead, end: lead + total }]);
    // Chrome without an AAC encoder records "audio/mp4" as Opus
    return out?.codec === "aac" ? out : null;
  } catch {
    return null;
  } finally {
    void ctx.close().catch(() => undefined);
    restoreAudioSession({ force: true });
  }
}

/**
 * ประมวลผลเสียงล่วงหน้า: ตัดเฉพาะช่วงที่เก็บไว้มาต่อกัน และผสมเสียงเอฟเฟกต์
 * คืนค่าเป็น AudioBuffer ของ timeline ผลลัพธ์ (เวลาต่อเนื่องหลังตัดช่วงเงียบแล้ว)
 */
async function renderAudio(
  source: Blob,
  segments: Segment[],
  total: number,
  options: {
    smoothCuts?: boolean;
    sourceAudio?: AudioBuffer | null;
  },
  sounds: SoundClip[] = [],
): Promise<AudioBuffer | null> {
  // The editor already decoded the clip's audio; reading a large phone video
  // again was the slowest part of starting an export.
  let decoded: AudioBuffer | null = options.sourceAudio ?? null;
  if (!decoded) {
    try {
      decoded = await decodeAudioFromFile(source);
    } catch {
      decoded = null; // คลิปไม่มีแทร็กเสียง หรืออ่านไม่ได้
    }
  }
  if (decoded && !decoded.length) decoded = null;
  // no sound of its own and no effects: picture only
  if (!decoded && !sounds.length) return null;
  const channels = decoded ? Math.min(2, Math.max(1, decoded.numberOfChannels)) : 2;

  const sampleRate = decoded?.sampleRate ?? 48000;
  const offline = new OfflineAudioContext(
    channels,
    Math.max(1, Math.ceil(total * sampleRate)),
    sampleRate,
  );

  const highpass = offline.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 20;
  const lowpass = offline.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 20000;
  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.ratio.value = 2;
  highpass.connect(lowpass).connect(compressor).connect(offline.destination);

  let cursor = 0;
  for (const segment of decoded ? segments : []) {
    const length = Math.max(0, segment.end - segment.start);
    if (length <= 0) continue;
    const source = offline.createBufferSource();
    source.buffer = decoded;
    const gain = offline.createGain();
    source.connect(gain).connect(highpass);
    if (options.smoothCuts !== false) {
      // เฟดสั้น ๆ ตรงรอยตัด กันเสียงป็อป (ตรงกับพฤติกรรมเดิม)
      const fade = Math.min(0.02, length / 4);
      gain.gain.setValueAtTime(0.0001, cursor);
      gain.gain.linearRampToValueAtTime(1, cursor + fade);
      gain.gain.setValueAtTime(1, cursor + length - fade);
      gain.gain.linearRampToValueAtTime(0.0001, cursor + length);
    }
    source.start(cursor, segment.start, length);
    cursor += length;
  }

  // Sound effects go straight to the output: the clip's noise filters and
  // compressor are for speech and would dull them.
  const buffers = await Promise.all(sounds.map((clip) => loadSound(clip.sound)));
  sounds.forEach((clip, i) => {
    const buffer = buffers[i];
    const at = outputTimeOf(clip.start, segments);
    if (!buffer || at == null || at >= total) return;
    const length = Math.min(clip.duration, buffer.duration - clip.offset, total - at);
    if (length <= 0.01) return;
    const effect = offline.createBufferSource();
    effect.buffer = buffer;
    const gain = offline.createGain();
    gain.gain.value = clip.volume;
    effect.connect(gain).connect(offline.destination);
    effect.start(at, clip.offset, length);
  });

  const rendered = await offline.startRendering();
  return rendered;
}

export async function exportWebCodecsVideo(
  url: string,
  segments: Segment[],
  groups: CaptionGroup[],
  style: CaptionStyle,
  onProgress?: Progress,
  options: {
    smoothCuts?: boolean;
    /** the clip's audio as the editor already decoded it (saves reading the file again) */
    sourceAudio?: AudioBuffer | null;
    /** a note for the person about a slow step in progress (null when it ends) */
    onStage?: (note: string | null) => void;
    transitions?: VideoTransitions;
    captions?: boolean;
    signal?: AbortSignal;
    scenes?: MotionScene[];
    sceneElements?: MotionElement[];
    resolution?: ExportResolution;
    stickers?: Sticker[];
    /** Output frame rate; defaults to 30. */
    fps?: number;
    /** Template cards and labels, with their colours. */
    templateItems?: TemplateItem[];
    /** stretches with no speech: no caption line there */
    quiet?: { start: number; end: number }[];
    templateTheme?: TemplateTheme;
    stackCaption?: StackOptions & { font: string };
    /** Sound effects from the sound library. */
    sounds?: SoundClip[];
    /**
     * The picked file itself. Read in slices, it is never loaded whole:
     * fetching `url` copies the whole clip into memory first, which iPhone
     * Safari refuses for a large one ("Load failed").
     */
    source?: Blob | null;
  } = {},
): Promise<WebCodecsExportResult> {
  if (!segments.length) throw new Error("ยังไม่ได้วิเคราะห์ช่วงเงียบ");
  if (!supportsWebCodecsExport()) throw new Error("เบราว์เซอร์นี้ไม่รองรับ WebCodecs");

  const started = performance.now();
  const video = document.createElement("video");
  video.src = url;
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.style.position = "fixed";
  video.style.left = "-10000px";
  video.style.width = "320px";
  document.body.appendChild(video);

  const waitFor = (ev: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error("โหลดวิดีโอไม่สำเร็จ (หมดเวลา)"));
      }, 20000);
      const ok = () => {
        cleanup();
        resolve();
      };
      const bad = () => {
        cleanup();
        reject(new Error("โหลดวิดีโอไม่สำเร็จ"));
      };
      const cleanup = () => {
        window.clearTimeout(timer);
        video.removeEventListener(ev, ok);
        video.removeEventListener("error", bad);
      };
      video.addEventListener(ev, ok, { once: true });
      video.addEventListener("error", bad, { once: true });
    });
  /**
   * The <video> is only needed for the seeking fallback. iPhone Safari loads a
   * video only after it plays, so start it muted for a moment.
   */
  let videoReady: Promise<void> | null = null;
  const ensureVideoReady = () =>
    (videoReady ??= (async () => {
      if (video.readyState >= 2) return;
      const loaded = waitFor("loadeddata");
      try {
        await video.play();
        video.pause();
      } catch {
        /* autoplay refused: loading may still finish */
      }
      await loaded;
    })());

  let encoder: VideoEncoder | null = null;
  let audioEncoder: AudioEncoder | null = null;
  let brollTrack: BrollTrack | null = null;
  let stickerLayer: StickerLayer | null = null;
  let frames: FrameReader | null = null;
  const frameSource: FrameSource = {
    reader: false,
    decoded: 0,
    reused: 0,
    seeked: 0,
    seekMs: 0,
    dropped: "",
  };
  /** Encoded-but-not-yet-output frame copies, for recovering a failed encoder. */
  const pending: { index: number; frame: VideoFrame }[] = [];
  let outputCanvas: HTMLCanvasElement | null = null;

  try {
    const sourceBlob =
      options.source ??
      (await fetch(url)
        .then((response) => response.blob())
        .catch(() => {
          throw new SourceFileUnreadableError();
        }));
    onProgress?.(0.01);
    // Read size and duration from the file; fall back to the <video> element.
    // A file the browser lost access to fails here, not halfway through.
    await sourceBlob
      .slice(0, 1)
      .arrayBuffer()
      .catch(() => {
        throw new SourceFileUnreadableError();
      });
    const probe = await probeVideo(sourceBlob);
    if (!probe) await ensureVideoReady();
    const duration = probe?.duration ?? video.duration;
    await ensureCaptionFonts(style);

    const sourceWidth = probe?.width || video.videoWidth || 1080;
    const sourceHeight = probe?.height || video.videoHeight || 1920;
    const target = targetSize(sourceWidth, sourceHeight, options.resolution ?? "source");
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    const width = even(target.width);
    const height = even(target.height);

    const canvas = document.createElement("canvas");
    outputCanvas = canvas;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("เบราว์เซอร์นี้ไม่รองรับการเรนเดอร์วิดีโอ");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // Plan every output frame up front: which source time it shows, and in which segment.
    const fps = options.fps && options.fps > 0 ? options.fps : 30;
    const normalized = segments.map((segment, index) => {
      const start = Math.max(0, Math.min(duration, segment.start));
      const end = Math.max(0, Math.min(duration, segment.end));
      if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < 0.02) {
        throw new Error(`ช่วงวิดีโอที่ ${index + 1} ไม่ถูกต้อง (${segment.start}–${segment.end})`);
      }
      return { start, end };
    });
    const total = normalized.reduce((n, s) => n + (s.end - s.start), 0);
    // `time` drives captions and effects; `sample` is where the video frame is
    // read. Reading exactly on a frame boundary picks the previous frame
    // whenever the clip's timestamps are rounded a little late (WebM keeps
    // milliseconds, phones write slightly uneven times), so the output repeats
    // a frame and then skips one: visible stutter. Half a frame later always
    // lands inside the right frame. Half a frame of whichever runs faster: a
    // 60 fps phone clip read half a 30 fps frame later lands exactly on its
    // next frame boundary and picks either side at random, which stuttered.
    const nudge = 0.5 / Math.max(fps, probe?.frameRate ?? 0);
    const plan: { time: number; sample: number; seg: Segment }[] = [];
    for (const seg of normalized) {
      const count = Math.max(1, Math.round((seg.end - seg.start) * fps));
      for (let k = 0; k < count; k++) {
        const time = Math.min(seg.end - 0.001, seg.start + k / fps);
        plan.push({ time, sample: Math.min(seg.end - 0.001, time + nudge), seg });
      }
    }
    const planTimes = plan.map((frame) => frame.time);
    const sampleTimes = plan.map((frame) => frame.sample);

    frames = await openFrameReader(sourceBlob, sampleTimes, { width, height, fit: "fill" });
    frameSource.reader = !!frames;
    dbg(frames ? "decoding frames in order" : "falling back to seeking");

    brollTrack = await createBrollTrack(brollWindows(options.scenes, options.sceneElements), {
      plannedTimes: planTimes,
      size: { width, height },
    });
    if (options.stickers?.length) {
      stickerLayer = createStickerLayer(Math.min(1024, Math.max(256, Math.round(height * 0.5))));
      await stickerLayer.prepare(options.stickers);
    }

    if (options.templateTheme) {
      await loadTemplateFont(options.templateTheme);
      await loadTemplateImages(options.templateItems ?? []);
    }
    const renderer = createBurnRenderer(ctx, width, height, groups, style, {
      captions: options.captions,
      smoothCuts: options.smoothCuts,
      transitions: options.transitions,
      segments,
      scenes: options.scenes,
      sceneElements: options.sceneElements,
      brollTrack,
      stickers: options.stickers,
      stickerLayer: stickerLayer ?? undefined,
      templateItems: options.templateItems,
      quiet: options.quiet,
      templateTheme: options.templateTheme,
      stackCaption: options.stackCaption,
    });

    // ไม่ต้องลด fps ตามความสามารถเครื่องอีกแล้ว เพราะไม่ได้อัดตามเวลาจริง
    const frameDurationUs = 1e6 / fps;
    const bitrateOverride = (window as unknown as { __EXPORT_BITRATE?: number }).__EXPORT_BITRATE;
    const bitrate =
      bitrateOverride ??
      Math.min(64_000_000, Math.max(8_000_000, Math.round(width * height * fps * 0.2)));

    const { config: videoConfig, muxCodec } = await pickVideoCodec(width, height, bitrate, fps);

    // ---- เสียง (ทำล่วงหน้าแบบ offline) ----
    const canEncodeAudio = typeof AudioEncoder !== "undefined" && typeof AudioData !== "undefined";
    const effects = options.sounds ?? [];
    // Always mixed: even without AudioEncoder the mix can go through the WASM
    // AAC encoder below.
    const audioBuffer =
      typeof OfflineAudioContext !== "undefined"
        ? await renderAudio(sourceBlob, normalized, total, options, effects)
        : null;
    onProgress?.(0.1);
    // AAC only here: Opus in an MP4 plays silent in iPhone Photos and
    // QuickTime ("the exported video has no sound"). Browsers that cannot
    // encode AAC (Firefox, some Chrome builds) take the paths below first.
    let audioPick =
      audioBuffer && canEncodeAudio
        ? await pickAudioCodec(
            audioBuffer.sampleRate,
            Math.min(2, audioBuffer.numberOfChannels),
            "aac",
          )
        : null;
    // No AAC encoder (older iPhone Safari, Firefox, some Chrome builds): encode
    // the mix with the WASM AAC encoder. Copying the clip's own audio only works
    // when that is already AAC; a PCM, MP3 or Opus clip came out silent.
    let copied: CopiedAudio | null = null;
    let soundsSkipped = false;
    let recordedMix = false;
    let wasmAac = false;
    if (!audioPick && audioBuffer) {
      options.onStage?.("กำลังเตรียมเสียง…");
      copied = await encodeAacFallback(audioBuffer);
      options.onStage?.(null);
      wasmAac = !!copied;
    }
    // Then record the mix when there are sound effects, else copy the clip's
    // own audio.
    if (!audioPick && !copied) {
      if (audioBuffer && effects.length) {
        options.onStage?.("ระบบกำลังบันทึกเสียงลงไฟล์ ใช้เวลาประมาณเท่าความยาวคลิป");
        copied = await recordMix(audioBuffer, total, (done) => onProgress?.(0.1 + done * 0.06));
        options.onStage?.(null);
      }
      recordedMix = !!copied;
      if (!copied) {
        soundsSkipped = effects.length > 0;
        copied = await copyAudioPackets(sourceBlob, normalized);
      }
    }
    // Last resort: Opus, which most players outside Apple's still play.
    if (!audioPick && !copied && audioBuffer && canEncodeAudio) {
      audioPick = await pickAudioCodec(
        audioBuffer.sampleRate,
        Math.min(2, audioBuffer.numberOfChannels),
        "opus",
      );
      if (audioPick) soundsSkipped = false;
    }

    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      // The muxer needs an integer timescale; 29.97fps uses 29970 ticks/s.
      video: {
        codec: muxCodec,
        width,
        height,
        frameRate: Number.isInteger(fps) ? fps : Math.round(fps * 1000),
      },
      ...(audioBuffer && audioPick
        ? {
            audio: {
              codec: audioPick.mux,
              numberOfChannels: Math.min(2, audioBuffer.numberOfChannels),
              sampleRate: audioBuffer.sampleRate,
            },
          }
        : copied
          ? {
              audio: {
                codec: copied.codec,
                numberOfChannels: copied.numberOfChannels,
                sampleRate: copied.sampleRate,
              },
            }
          : {}),
      fastStart: "in-memory" as const,
    });

    // Errors arrive in a callback; keep them so the loop can report the real cause.
    let encoderError: string | null = null;
    const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
    const encodeFailed = (cause?: unknown) =>
      new Error(
        `เข้ารหัสวิดีโอไม่สำเร็จ (${videoConfig.codec}): ${encoderError ?? messageOf(cause)}`,
      );
    const makeEncoder = () => {
      const next = new VideoEncoder({
        output: (chunk, meta) => {
          muxer.addVideoChunk(chunk, meta);
          // This frame is safely in the file: stop keeping its copy.
          const done = Math.round(chunk.timestamp / frameDurationUs);
          while (pending.length && pending[0]!.index <= done) pending.shift()!.frame.close();
        },
        error: (error) => {
          encoderError = error.message || String(error);
        },
      });
      next.configure(videoConfig);
      return next;
    };
    encoder = makeEncoder();
    let activeEncoder = encoder;

    /**
     * iPhone's hardware encoder can drop out part way ("Encoding task did not
     * complete"). Frames it had not finished are still kept in `pending`, so a
     * fresh encoder re-encodes them (starting with a key frame) and the file
     * continues without a gap.
     */
    let recoveries = 0;
    const recover = async () => {
      while (encoderError) {
        if (recoveries >= 3) throw encodeFailed();
        recoveries++;
        dbg(`encoder failed (${encoderError}); restarting with ${pending.length} pending frames`);
        try {
          if (activeEncoder.state !== "closed") activeEncoder.close();
        } catch {
          /* already gone */
        }
        encoderError = null;
        await new Promise<void>((r) => window.setTimeout(r, 120));
        activeEncoder = encoder = makeEncoder();
        try {
          pending.forEach((item, i) => activeEncoder.encode(item.frame, { keyFrame: i === 0 }));
        } catch (error) {
          encoderError ??= messageOf(error);
        }
      }
    };
    // Keep the encoder's queue short: WebKit fails more often when flooded.
    const queueLimit = 4;
    // Each kept copy is a full output frame (8 MB at 1080x1920, 33 MB at 4K).
    // 24 of them at 4K was close to a gigabyte, and iPhone Safari closes a
    // page that uses that much ("A problem repeatedly occurred").
    const pendingLimit = Math.max(4, Math.min(24, Math.floor(96_000_000 / (width * height * 4))));

    onProgress?.(0.16); // audio and setup done; the frames take the rest

    // ---- วนเฟรมทีละเฟรมตามเวลาที่ต้องการ ----
    let frameIndex = 0;
    let videoPresented = false;
    const keyEvery = Math.round(fps * 2); // keyframe ทุก 2 วินาที เพื่อให้ seek ในไฟล์ผลลัพธ์ลื่น
    let lastYield = performance.now();
    /**
     * iPhone Safari caps the memory of all canvases on a page together; over
     * it the output canvas loses its pixels and a frame made from it fails
     * with "Canvas has no frame" (seen part way through customers' exports).
     * Let the encoder finish the frame copies it holds, give the canvas's
     * memory back, take it again, repaint and try once more, a few times.
     */
    let canvasRetries = 0;
    const frameFromCanvas = async (timestamp: number, repaint: () => void) => {
      for (;;) {
        try {
          return new VideoFrame(canvas, { timestamp, duration: Math.round(frameDurationUs) });
        } catch (error) {
          if (canvasRetries >= 3) {
            throw new Error(
              `CANVAS_MEMORY: หน่วยความจำภาพของเครื่องเต็ม ลองปิดแอปและแท็บอื่นแล้วรีโหลดหน้านี้ (${messageOf(error).slice(0, 120)})`,
            );
          }
          canvasRetries++;
          dbg(
            `frame from canvas failed (${messageOf(error)}); freeing memory, try ${canvasRetries}`,
          );
          try {
            await activeEncoder.flush();
          } catch (flushError) {
            encoderError ??= messageOf(flushError);
          }
          if (encoderError) await recover();
          releaseCanvas(canvas);
          await new Promise<void>((r) => window.setTimeout(r, 250 * canvasRetries));
          canvas.width = width;
          canvas.height = height;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          repaint();
        }
      }
    };
    /** Paints one output frame from `image` and hands it to the encoder. */
    const emit = async (image: CanvasImageSource, time: number, seg: Segment) => {
      await brollTrack?.prepare(time);
      renderer.paint(image, time, seg);
      // Reading the canvas back makes Safari finish drawing it before the
      // VideoFrame copies it (the very first frames could come out blank).
      if (frameIndex < 15) isBlackPicture(canvas);
      const timestamp = Math.round(frameIndex * frameDurationUs);
      const frame = await frameFromCanvas(timestamp, () => renderer.paint(image, time, seg));
      // The encoder copies the frame; this copy stays until its chunk is out.
      pending.push({ index: frameIndex, frame });
      try {
        activeEncoder.encode(frame, { keyFrame: frameIndex % keyEvery === 0 });
      } catch (error) {
        encoderError ??= messageOf(error);
      }
      if (encoderError) await recover();
      frameIndex++;
      while (activeEncoder.encodeQueueSize >= queueLimit || pending.length > pendingLimit) {
        if (encoderError) await recover();
        await new Promise<void>((r) => window.setTimeout(r, 4));
      }
      // Give the page a moment now and then so progress paints and taps still work.
      if (performance.now() - lastYield > 50) {
        await new Promise<void>((r) => window.setTimeout(r, 0));
        lastYield = performance.now();
      }
      if ((frameIndex & 7) === 0)
        onProgress?.(Math.min(0.97, 0.16 + (frameIndex / plan.length) * 0.81));
    };
    let slowSeeks = 0;
    const seekImage = async (sample: number): Promise<CanvasImageSource> => {
      const seekStarted = performance.now();
      try {
        return await seekImageOnce(sample);
      } finally {
        frameSource.seeked++;
        frameSource.seekMs += performance.now() - seekStarted;
      }
    };
    const seekImageOnce = async (sample: number): Promise<CanvasImageSource> => {
      await ensureVideoReady();
      try {
        await seekTo(video, sample);
        slowSeeks = 0;
      } catch (error) {
        // A phone that is busy or in low power mode can stall one seek out
        // of the ~30 a second this does; that used to end the whole export.
        // Ask once more, then let this frame show the nearest picture the
        // video has and carry on. Only a video that keeps stalling stops it.
        if (!(error instanceof SeekTimeoutError)) throw error;
        try {
          await seekTo(video, sample + 0.001);
          slowSeeks = 0;
        } catch (again) {
          if (!(again instanceof SeekTimeoutError) || ++slowSeeks >= 5) throw again;
          dbg(`seek to ${sample.toFixed(3)} stalled; using the current picture`);
        }
      }
      if (!videoPresented) {
        // Safari draws a <video> as black until it has shown its first frame.
        await presentedFrame(video);
        videoPresented = true;
      }
      return video;
    };
    /**
     * The decoder has no picture for times before the clip's first shown
     * frame (iPhone clips often start it a little late, behind reordered
     * frames), and Safari draws the <video> fallback as black there: those
     * opening frames wait for the first decoded picture and reuse it. A gap
     * later on repeats the previous picture.
     */
    let lastImage: CanvasImageSource | null = null;
    /** Frames in a row the decoder had no picture for. */
    let misses = 0;
    let opening = true;
    const waiting: { time: number; sample: number; seg: Segment }[] = [];
    for (const { time, sample, seg } of plan) {
      if (options.signal?.aborted) throw new DOMException("ยกเลิกการเรนเดอร์", "AbortError");
      if (encoderError) await recover();
      let image: CanvasImageSource | null = null;
      if (frames) {
        try {
          image = await frames.next();
        } catch (error) {
          // The decoder gave up part way: finish the rest by seeking.
          dbg(`in-order decode failed, seeking instead: ${String(error)}`);
          frameSource.dropped = `error at frame ${frameIndex}: ${String(error).slice(0, 120)}`;
          frames.dispose();
          frames = null;
        }
      }
      const decoded = !!image;
      if (decoded) {
        misses = 0;
        frameSource.decoded++;
      } else if (frames) {
        misses++;
        // only at the start: nothing has been shown yet
        if (!lastImage && frameIndex === 0 && waiting.length < fps) {
          waiting.push({ time, sample, seg });
          continue;
        }
        // A short gap repeats the previous picture. A longer one used to
        // repeat it to the end: a customer's iPhone export showed one still
        // picture for the whole clip. Seek those frames instead, and stop
        // asking a decoder that has had nothing for a second.
        if (lastImage && misses <= 3) {
          image = lastImage;
          frameSource.reused++;
        } else if (misses > fps) {
          dbg(`no decoded picture for ${misses} frames, seeking instead`);
          frameSource.dropped = `no picture for ${misses} frames from frame ${frameIndex}`;
          frames.dispose();
          frames = null;
        }
      }
      image ??= await seekImage(sample);
      // Phones can also hand over pure black pictures at the start, for up to
      // about half a second on an iPhone (a customer's export opened on 16
      // black frames, one past the old half-second limit). While the opening
      // is still dark (up to two seconds) those wait too, so the file starts
      // on the first real picture.
      if (opening) {
        if (waiting.length < Math.round(fps * 2) && isBlackPicture(image)) {
          waiting.push({ time, sample, seg });
          continue;
        }
        opening = false;
      }
      for (const early of waiting.splice(0)) await emit(image, early.time, early.seg);
      // only a decoded picture: the <video> is not seeked again when reused
      if (decoded) lastImage = image;
      await emit(image, time, seg);
    }
    // no picture ever came from the decoder for those: fall back to seeking
    for (const early of waiting.splice(0)) {
      await emit(await seekImage(early.sample), early.time, early.seg);
    }
    dbg(`frames=${frameIndex}`);

    for (;;) {
      try {
        await activeEncoder.flush();
      } catch (error) {
        encoderError ??= messageOf(error);
      }
      if (!encoderError) break;
      await recover();
    }
    activeEncoder.close();
    encoder = null;

    // ---- เข้ารหัสเสียงที่เรนเดอร์ไว้ ----
    // Count what really reaches the file: an encoder that fails inside its
    // callback (or quietly writes nothing, seen on iPhones) used to leave an
    // empty audio track, and the video played with no sound.
    let audioChunks = 0;
    let audioError: string | null = null;
    if (audioBuffer && audioPick) {
      const channels = Math.min(2, audioBuffer.numberOfChannels);
      const sampleRate = audioBuffer.sampleRate;
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => {
          audioChunks++;
          const config = meta?.decoderConfig;
          // Safari wraps the AAC config in an ES descriptor: written as-is the
          // video played silent everywhere, though its sound was in the file.
          if (config && audioPick?.mux === "aac") {
            const description = aacAudioSpecificConfig(
              config.description,
              config.sampleRate || sampleRate,
              config.numberOfChannels || channels,
            );
            muxer.addAudioChunk(chunk, { ...meta, decoderConfig: { ...config, description } });
          } else muxer.addAudioChunk(chunk, meta);
        },
        error: (error) => {
          audioError = error.message || String(error);
        },
      });
      audioEncoder.configure(audioPick.config);
      const data: Float32Array[] = [];
      for (let c = 0; c < channels; c++) data.push(audioBuffer.getChannelData(c));
      const block = 4096;
      for (let offset = 0; offset < audioBuffer.length; offset += block) {
        const frames = Math.min(block, audioBuffer.length - offset);
        const planar = new Float32Array(frames * channels);
        for (let c = 0; c < channels; c++)
          planar.set(data[c]!.subarray(offset, offset + frames), c * frames);
        const audioData = new AudioData({
          format: "f32-planar",
          sampleRate,
          numberOfFrames: frames,
          numberOfChannels: channels,
          timestamp: Math.round((offset / sampleRate) * 1e6),
          data: planar,
        });
        if (audioError) {
          audioData.close();
          break;
        }
        audioEncoder.encode(audioData);
        audioData.close();
        if (audioEncoder.encodeQueueSize > 16) {
          while (audioEncoder.encodeQueueSize > 16)
            await new Promise<void>((r) => window.setTimeout(r, 4));
        }
      }
      await audioEncoder.flush().catch((error: unknown) => {
        audioError ??= error instanceof Error ? error.message : String(error);
      });
      if (audioEncoder.state !== "closed") audioEncoder.close();
      audioEncoder = null;
      // the same AAC track, from the WASM encoder instead
      if ((audioError || audioChunks === 0) && audioPick.mux === "aac") {
        console.error("[export] audio encoder wrote nothing", audioError);
        options.onStage?.("กำลังเตรียมเสียง…");
        copied = await encodeAacFallback(audioBuffer);
        options.onStage?.(null);
        if (copied) wasmAac = true;
      }
    }

    if (copied && (window as { __SAFARI_AAC_CONFIG?: boolean }).__SAFARI_AAC_CONFIG) {
      // media-guard: hand the config over wrapped in an ES descriptor, the
      // way Safari's AudioEncoder does
      const asc = copied.decoderConfig.description
        ? new Uint8Array(copied.decoderConfig.description as ArrayBuffer)
        : new Uint8Array();
      const len = (n: number) => [0x80, 0x80, 0x80, n];
      const dsi = [5, ...len(asc.length), ...asc];
      const dcd = [
        4,
        ...len(13 + dsi.length),
        0x40,
        0x14,
        ...new Array<number>(11).fill(0),
        ...dsi,
      ];
      const sl = [6, ...len(1), 2];
      const es = [3, ...len(3 + dcd.length + sl.length), 0, 0, 0, ...dcd, ...sl];
      copied = {
        ...copied,
        decoderConfig: { ...copied.decoderConfig, description: new Uint8Array(es) },
      };
    }
    if (copied) {
      audioChunks += copied.packets.length;
      copied.packets.forEach((packet, i) =>
        muxer.addAudioChunkRaw(
          packet.data,
          "key",
          packet.timestamp,
          packet.duration,
          i === 0 ? { decoderConfig: aacConfigFixed(copied.decoderConfig) } : undefined,
        ),
      );
    }

    // The clip has sound but none reached the file: never hand back a silent
    // video as if it were fine; the editor retries another way.
    if (audioBuffer && (audioPick || copied) && audioChunks === 0) {
      throw new Error(`AUDIO_LOST: ไม่มีเสียงในไฟล์ที่ส่งออก (${audioError ?? "no audio data"})`);
    }
    if (audioBuffer && !audioPick && !copied) {
      throw new Error("AUDIO_LOST: เครื่องนี้ใส่เสียงลงไฟล์ด้วยวิธีนี้ไม่ได้");
    }
    muxer.finalize();
    const buffer = (muxer.target as ArrayBufferTarget).buffer;
    const blob = new Blob([buffer], { type: "video/mp4" });
    if (blob.size < 1024) throw new Error("ไฟล์วิดีโอที่ส่งออกไม่มีข้อมูล");
    onProgress?.(1);

    return {
      blob,
      ext: "mp4",
      width,
      height,
      fps,
      frames: frameIndex,
      expectedDuration: total,
      audioCodec: audioBuffer && audioPick ? audioPick.mux : (copied?.codec ?? "none"),
      audioCopied: !!copied && !recordedMix && !wasmAac,
      audioPath: wasmAac
        ? "wasm-aac"
        : recordedMix
          ? "recorded"
          : copied
            ? "copied"
            : audioBuffer && audioPick
              ? "encoder"
              : "none",
      soundsSkipped,
      videoCodec: videoConfig.codec,
      renderMs: performance.now() - started,
      frameSource,
    };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.remove();
    frames?.dispose();
    for (const item of pending.splice(0)) item.frame.close();
    releaseCanvas(outputCanvas);
    try {
      brollTrack?.dispose();
    } catch {
      /* ignore */
    }
    stickerLayer?.destroy();
    try {
      if (encoder && encoder.state !== "closed") encoder.close();
    } catch {
      /* ignore */
    }
    try {
      if (audioEncoder && audioEncoder.state !== "closed") audioEncoder.close();
    } catch {
      /* ignore */
    }
  }
}
