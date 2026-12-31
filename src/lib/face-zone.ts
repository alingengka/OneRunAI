/**
 * Where the person's head is in a clip, so template labels and captions can
 * keep off the face. MediaPipe's face detector runs in the browser on a few
 * stills of the clip: nothing is uploaded. The detector code (WASM) loads
 * from jsDelivr, pinned to the installed version, and only when a template
 * needs it; the small model file is served by the site.
 */

import { openFrameReader, probeVideo } from "./media/frame-reader";
import { releaseCanvas } from "./media/release-canvas";

/** The head, hair to chin, as fractions of the frame. */
export type FaceZone = { x0: number; y0: number; x1: number; y1: number };

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const MODEL = "/models/blaze_face_short_range.tflite";

type Detector = {
  detect: (image: HTMLCanvasElement) => {
    detections: {
      boundingBox?: { originX: number; originY: number; width: number; height: number };
    }[];
  };
};

let detectorPromise: Promise<Detector> | null = null;

function detector(): Promise<Detector> {
  detectorPromise ??= (async () => {
    const { FilesetResolver, FaceDetector } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(WASM);
    return (await FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },
      runningMode: "IMAGE",
      minDetectionConfidence: 0.5,
    })) as unknown as Detector;
  })().catch((error: unknown) => {
    detectorPromise = null;
    throw error;
  });
  return detectorPromise;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

/** Seeks a video and resolves once the frame is there (or after a timeout). */
function seek(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      video.removeEventListener("seeked", done);
      resolve();
    };
    const timer = window.setTimeout(done, 3000);
    video.addEventListener("seeked", done);
    video.currentTime = time;
  });
}

/**
 * Looks at six stills of the clip and returns where the head usually is,
 * or null when no face shows up in at least two of them.
 */
/**
 * The stills to look for a face in, from the file itself: no second <video>
 * on the page. On iPhone a muted video playing or loading beside the preview
 * made the page's sound "background" sound, and the ring/silent switch muted
 * the preview. Null when this browser cannot decode the clip.
 */
async function stillsFromFile(
  src: string,
  times: number[],
  size: { width: number; height: number },
): Promise<CanvasImageSource[] | null> {
  const blob = await fetch(src).then((r) => r.blob());
  const reader = await openFrameReader(blob, times, { ...size, fit: "fill" }, { anyColor: true });
  if (!reader) return null;
  const stills: CanvasImageSource[] = [];
  try {
    const canvas = (w: number, h: number) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    };
    for (let i = 0; i < times.length; i++) {
      const frame = await reader.next();
      if (!frame) continue;
      // the reader reuses its canvases: keep a copy
      const copy = canvas(size.width, size.height);
      copy.getContext("2d")?.drawImage(frame, 0, 0, size.width, size.height);
      stills.push(copy);
    }
  } finally {
    reader.dispose();
  }
  return stills;
}

/** The same stills by seeking a muted <video> (computers only: no silent switch there). */
async function stillsFromVideo(
  src: string,
  times: number[],
): Promise<{ stills: CanvasImageSource[]; width: number; height: number } | null> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = src;
  try {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener("loadeddata", () => resolve(), { once: true });
      video.addEventListener("error", () => reject(new Error("video")), { once: true });
      window.setTimeout(() => reject(new Error("timeout")), 15000);
    });
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;
    const scale = Math.min(1, 320 / Math.max(vw, vh));
    const width = Math.round(vw * scale);
    const height = Math.round(vh * scale);
    const stills: CanvasImageSource[] = [];
    for (const time of times) {
      await seek(video, time);
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      c.getContext("2d")?.drawImage(video, 0, 0, width, height);
      stills.push(c);
    }
    return { stills, width, height };
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

export async function findFaceZone(src: string, duration: number): Promise<FaceZone | null> {
  if (typeof document === "undefined" || !src || !(duration > 0)) return null;
  const found = await detector();
  const times = [0.08, 0.24, 0.4, 0.56, 0.72, 0.88].map((f) =>
    Math.min(duration - 0.05, duration * f),
  );
  let stills: CanvasImageSource[] | null = null;
  let width = 0;
  let height = 0;
  const probe = await fetch(src)
    .then((r) => r.blob())
    .then(probeVideo)
    .catch(() => null);
  if (probe?.width && probe.height) {
    const scale = Math.min(1, 320 / Math.max(probe.width, probe.height));
    width = Math.round(probe.width * scale);
    height = Math.round(probe.height * scale);
    stills = await stillsFromFile(src, times, { width, height }).catch(() => null);
  }
  const phone = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  if (!stills?.length && !phone) {
    const viaVideo = await stillsFromVideo(src, times).catch(() => null);
    if (viaVideo) ({ stills, width, height } = viaVideo);
  }
  if (!stills?.length || !width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const boxes: FaceZone[] = [];
  for (const still of stills) {
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(still, 0, 0, width, height);
    const faces = found
      .detect(canvas)
      .detections.map((d) => d.boundingBox)
      .filter((b): b is NonNullable<typeof b> => !!b);
    // the biggest face is the person talking
    const b = faces.sort((a, c) => c.width * c.height - a.width * a.height)[0];
    if (b) {
      boxes.push({
        x0: b.originX / canvas.width,
        y0: b.originY / canvas.height,
        x1: (b.originX + b.width) / canvas.width,
        y1: (b.originY + b.height) / canvas.height,
      });
    }
  }
  for (const still of stills) if (still instanceof HTMLCanvasElement) releaseCanvas(still);
  releaseCanvas(canvas);
  if (boxes.length < 2) return null;
  const x0 = median(boxes.map((b) => b.x0));
  const y0 = median(boxes.map((b) => b.y0));
  const x1 = median(boxes.map((b) => b.x1));
  const y1 = median(boxes.map((b) => b.y1));
  const fw = x1 - x0;
  const fh = y1 - y0;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  // the detector boxes the face: widen it to the hair and a little under the chin
  return {
    x0: clamp(x0 - fw * 0.15),
    y0: clamp(y0 - fh * 0.45),
    x1: clamp(x1 + fw * 0.15),
    y1: clamp(y1 + fh * 0.12),
  };
}
