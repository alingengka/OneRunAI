/**
 * รั้วกันพังของวิดีโอและเสียง — ต้องรันก่อนส่งงานที่แตะการอ่านคลิป พรีวิว หรือส่งออก
 *
 *   bun run guard:media
 *
 * ต้องมี dev server ที่ http://localhost:8080 (เปลี่ยนด้วย GUARD_APP_URL) และ ffmpeg/ffprobe
 *
 * สร้างคลิปทดสอบด้วย ffmpeg แบบที่ลูกค้าเคยเจอปัญหาจริง แล้วอัปโหลด → ส่งออกผ่าน UI จริง
 * ในเบราว์เซอร์ 2 แบบ: Chrome บนคอม และ "Safari บน iPhone" จำลอง (จอมือถือ ไม่มี WebCodecs
 * AudioDecoder/AudioEncoder และ decodeAudioData อ่านเสียงจากไฟล์ที่มีภาพไม่ได้ — สาเหตุของ
 * "Decoding failed" ใน #91) แล้วตรวจไฟล์ที่ได้:
 *  - อ่านเสียงได้ ไม่มี error ขึ้นตอนอัปโหลด
 *  - ส่งออกได้ ขนาดภาพถูก จำนวนเฟรมครบ
 *  - มีแทร็กเสียงและไม่เงียบ (Cinematic/Spatial Audio เคยออกมาไม่มีเสียง #89)
 *  - ต้นคลิปไม่มีเฟรมดำ (#92)
 *  - คลิป 4K ใช้ไฟล์พรีวิว 720p ได้เมื่อเปิด ?proxy=1 และพรีวิวมีเสียง (#90)
 * ห้ามลดขอบเขตข้อใดข้อหนึ่งเพื่อให้ผ่าน
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, devices, type Browser, type Page } from "playwright";

const APP = process.env["GUARD_APP_URL"] ?? "http://localhost:8080";
const FPS = 30;
const failures: string[] = [];

/* ------------------------------ คลิปทดสอบ ------------------------------ */
const dir = mkdtempSync(join(tmpdir(), "media-guard-"));
const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args]);
const bt709 = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];
const h264 = ["-c:v", "libx264", "-pix_fmt", "yuv420p", ...bt709];

type Fixture = {
  name: string;
  file: string;
  heavy?: boolean;
  /** add a sound effect from the library before exporting */
  sound?: boolean;
  /** export this many times in a row in the same page */
  repeat?: number;
  /**
   * a phone whose AAC encoder says yes, then writes nothing (a customer's
   * iPhone exported videos with an empty sound track this way)
   */
  silentAacEncoder?: boolean;
  /**
   * the phone runs out of canvas memory part way: two frames in a row fail
   * with "Canvas has no frame" (seen on customers' iPhones)
   */
  canvasHiccup?: boolean;
  /**
   * the in-order decoder gives one picture, then none (a customer's iPhone
   * export showed one still picture for the whole clip)
   */
  readerGaps?: boolean;
  /**
   * the AAC config arrives wrapped in an ES descriptor, as from Safari's
   * AudioEncoder (Safari exports played silent everywhere)
   */
  safariAacConfig?: boolean;
};

/** Real Lao speech, so the editor finds speech to keep (a steady tone has none). */
const SPEECH = "tests/fixtures/lao-sample.wav";
const SECONDS = 4;
const speech = ["-t", String(SECONDS), "-i", SPEECH];

function makeFixtures(): Fixture[] {
  const hd = join(dir, "hd.mp4");
  ffmpeg(
    "-f",
    "lavfi",
    "-i",
    `testsrc=s=1080x1920:r=${FPS}:d=${SECONDS}`,
    ...speech,
    ...h264,
    "-c:a",
    "aac",
    "-shortest",
    hd,
  );
  // iPhone 4K: landscape frames turned upright by rotation metadata
  const raw4k = join(dir, "4k-raw.mp4");
  ffmpeg(
    "-f",
    "lavfi",
    "-i",
    `testsrc=s=3840x2160:r=${FPS}:d=${SECONDS}`,
    ...speech,
    ...h264,
    "-c:a",
    "aac",
    "-shortest",
    raw4k,
  );
  const fourK = join(dir, "4k.mov");
  ffmpeg("-display_rotation", "90", "-i", raw4k, "-c", "copy", fourK);
  // Spatial Audio: the main (default) audio track is one browsers cannot decode
  // (APAC on a real iPhone, ALAC here), the stereo AAC track comes second
  const spatial = join(dir, "spatial.mov");
  ffmpeg(
    "-i",
    hd,
    "-f",
    "lavfi",
    "-i",
    `anoisesrc=d=${SECONDS}:a=0.0003`,
    "-map",
    "0:v",
    "-map",
    "1:a",
    "-map",
    "0:a",
    "-c:v",
    "copy",
    "-c:a:0",
    "alac",
    "-c:a:1",
    "aac",
    "-disposition:a:0",
    "default",
    "-disposition:a:1",
    "0",
    spatial,
  );
  // a clip that opens on black, like the first frames some iPhones decode
  const black = join(dir, "black-start.mp4");
  ffmpeg(
    "-f",
    "lavfi",
    "-i",
    `color=black:s=1080x1920:r=${FPS}:d=0.6`,
    "-f",
    "lavfi",
    "-i",
    `testsrc=s=1080x1920:r=${FPS}:d=${SECONDS - 0.6}`,
    ...speech,
    "-filter_complex",
    "[0:v][1:v]concat=n=2:v=1[v]",
    "-map",
    "[v]",
    "-map",
    "2:a",
    ...h264,
    "-c:a",
    "aac",
    "-shortest",
    black,
  );
  // speech, two seconds of silence, speech: the editor cuts the gap out, so
  // the export's audio is put together from separate pieces
  const pauses = join(dir, "pauses.mp4");
  ffmpeg(
    "-f",
    "lavfi",
    "-i",
    `testsrc=s=1080x1920:r=${FPS}:d=18.65`,
    "-i",
    SPEECH,
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=16000:cl=mono:d=2",
    "-i",
    "tests/fixtures/lao-codeswitch.wav",
    "-filter_complex",
    "[1:a][2:a][3:a]concat=n=3:v=0:a=1[a]",
    "-map",
    "0:v",
    "-map",
    "[a]",
    ...h264,
    "-c:a",
    "aac",
    "-shortest",
    pauses,
  );
  // Clips whose sound is not 48/44.1 kHz AAC: camera and screen-recorder PCM,
  // MP3, browser recordings (WebM/Opus) and odd sample rates.
  const variant = (name: string, out: string, audio: string[], video = h264): Fixture => {
    const file = join(dir, out);
    ffmpeg(
      "-f",
      "lavfi",
      "-i",
      `testsrc=s=1080x1920:r=${FPS}:d=${SECONDS}`,
      ...speech,
      ...video,
      ...audio,
      "-shortest",
      file,
    );
    return { name, file };
  };
  const otherAudio = [
    variant("เสียงอื่น: PCM 48 kHz (กล้อง/อัดจอ)", "pcm.mov", [
      "-c:a",
      "pcm_s16le",
      "-ar",
      "48000",
    ]),
    variant("เสียงอื่น: PCM 96 kHz 24-bit", "pcm96.mov", ["-c:a", "pcm_s24le", "-ar", "96000"]),
    variant("เสียงอื่น: MP3", "mp3.mp4", ["-c:a", "libmp3lame", "-ar", "44100"]),
    variant("เสียงอื่น: AAC 22 kHz", "aac22.mp4", ["-c:a", "aac", "-ar", "22050"]),
    variant("เสียงอื่น: AAC 96 kHz", "aac96.mp4", ["-c:a", "aac", "-ar", "96000"]),
    variant(
      "เสียงอื่น: WebM Opus",
      "opus.webm",
      ["-c:a", "libopus", "-ar", "48000"],
      ["-c:v", "libvpx-vp9", "-b:v", "2M", "-deadline", "realtime", "-cpu-used", "8"],
    ),
  ];
  return [
    ...otherAudio,
    { name: "HD 1080p", file: hd },
    { name: "HD + เสียงเอฟเฟกต์", file: hd, sound: true },
    { name: "มีช่วงเงียบที่ถูกตัด", file: pauses },
    { name: "4K (หมุนด้วย metadata)", file: fourK, heavy: true },
    { name: "Spatial Audio (แทร็กหลักเล่นไม่ได้)", file: spatial },
    { name: "เฟรมดำต้นคลิป", file: black },
    // a customer exporting again and again in one visit
    { name: "ส่งออกซ้ำ 3 รอบ", file: hd, repeat: 3 },
    { name: "ตัวเข้ารหัส AAC ของเครื่องไม่เขียนเสียง", file: hd, silentAacEncoder: true },
    { name: "หน่วยความจำ canvas เต็มกลางการส่งออก", file: hd, canvasHiccup: true },
    { name: "ตัวถอดรหัสหยุดให้ภาพกลางคลิป", file: hd, readerGaps: true },
    { name: "ค่าเสียง AAC แบบ Safari", file: hd, safariAacConfig: true },
  ];
}

/* ------------------------------- เบราว์เซอร์ ------------------------------- */
/** Canvas memory the iPhone simulation allows (all canvases together). */
const CANVAS_CAP_BYTES = Number(process.env["GUARD_CANVAS_CAP_MB"] ?? 64) * 1024 * 1024;
type Mode = "chrome" | "iphone";

async function openEditor(browser: Browser, mode: Mode, proxy: boolean): Promise<Page> {
  const context = await browser.newContext({
    ...(mode === "iphone" ? devices["iPhone 13"] : { viewport: { width: 1440, height: 900 } }),
    acceptDownloads: true,
  });
  if (mode === "iphone") {
    await context.addInitScript((capBytes: number) => {
      const w = window as unknown as Record<string, unknown>;
      delete w["AudioDecoder"];
      delete w["AudioEncoder"];
      // iPhone Safari caps the memory of all canvases on a page together and
      // frees a canvas only on garbage collection, which can be much later.
      // Over the cap a canvas has no pixels and a video frame made from it
      // fails with "Canvas has no frame". Here a canvas counts until it is
      // shrunk to nothing (as if it were never collected).
      const sizes = new Map<object, number>();
      const total = () => [...sizes.values()].reduce((a, b) => a + b, 0);
      let peak = 0;
      const watch = (proto: object) => {
        for (const key of ["width", "height"] as const) {
          const desc = Object.getOwnPropertyDescriptor(proto, key);
          if (!desc?.set || !desc.get) continue;
          Object.defineProperty(proto, key, {
            ...desc,
            set(this: HTMLCanvasElement, value: number) {
              desc.set!.call(this, value);
              const bytes = this.width * this.height * 4;
              if (bytes) sizes.set(this, bytes);
              else sizes.delete(this);
              peak = Math.max(peak, total());
              w["__canvasPeak"] = peak;
            },
          });
        }
      };
      watch(HTMLCanvasElement.prototype);
      if (typeof OffscreenCanvas !== "undefined") {
        watch(OffscreenCanvas.prototype);
        // A Proxy keeps the real constructor (instanceof, statics) intact.
        w["OffscreenCanvas"] = new Proxy(OffscreenCanvas, {
          construct(target, args: [number, number]) {
            const canvas = Reflect.construct(target, args) as OffscreenCanvas;
            if (args[0] * args[1]) sizes.set(canvas, args[0] * args[1] * 4);
            return canvas;
          },
        });
      }
      w["VideoFrame"] = new Proxy(VideoFrame, {
        construct(target, args: [unknown, VideoFrameInit?]) {
          const source = args[0];
          const isCanvas =
            source instanceof HTMLCanvasElement ||
            (typeof OffscreenCanvas !== "undefined" && source instanceof OffscreenCanvas);
          if (isCanvas && total() > capBytes) {
            throw new DOMException("Canvas has no frame", "InvalidStateError");
          }
          return Reflect.construct(target, args);
        },
      });
      const decode = BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData = function (data, ...rest) {
        // iPhone Safari cannot decode the audio of a whole phone video, only of
        // an audio-only file: refuse anything with a video track ("vide" handler)
        const bytes = new Uint8Array(data);
        let video = false;
        for (let i = 0; i + 3 < bytes.length && !video; i++) {
          video =
            bytes[i] === 0x76 &&
            bytes[i + 1] === 0x69 &&
            bytes[i + 2] === 0x64 &&
            bytes[i + 3] === 0x65;
        }
        if (video) {
          return Promise.reject(new DOMException("Decoding failed", "EncodingError"));
        }
        return decode.call(this, data, ...rest);
      };
      // A live AudioContext switches iPhone's page sound to "ambient", which
      // the ring/silent switch mutes: the preview video went silent. Count them.
      w["__liveAudioContexts"] = 0;
      w["AudioContext"] = new Proxy(AudioContext, {
        construct(target, args: unknown[]) {
          (w["__liveAudioContexts"] as number)++;
          return Reflect.construct(target, args);
        },
      });
    }, CANVAS_CAP_BYTES);
  }
  const page = await context.newPage();
  // the editor sits behind sign-in; the guard checks the editor itself
  await page.route(/AccessGate\.tsx/, (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "export function AccessGate({ children }) { return children; }",
    }),
  );
  await page.goto(`${APP}/app${proxy ? "?proxy=1" : "?proxy=0"}`, { waitUntil: "load" });
  await page.waitForFunction(
    () => !!(window as unknown as { __shortcutState?: unknown }).__shortcutState,
    undefined,
    {
      timeout: 90_000,
    },
  );
  return page;
}

const errorToasts = (page: Page) =>
  page.$$eval('[data-sonner-toast][data-type="error"]', (toasts) =>
    toasts.map((t) => (t.textContent ?? "").replace(/\s+/g, " ").trim()),
  );

/* ------------------------------ ตรวจไฟล์ส่งออก ------------------------------ */
function inspect(file: string) {
  const probe = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-show_format",
      "-of",
      "json",
      file,
    ]).toString(),
  ) as {
    streams: {
      codec_type: string;
      codec_name?: string;
      width?: number;
      height?: number;
      nb_frames?: string;
    }[];
  };
  const video = probe.streams.find((s) => s.codec_type === "video");
  const audioCodec = probe.streams.find((s) => s.codec_type === "audio")?.codec_name ?? null;
  const hasAudio = !!audioCodec;
  let volume = -Infinity;
  if (hasAudio) {
    const log = execFileSync("sh", [
      "-c",
      `ffmpeg -hide_banner -i "${file}" -map 0:a:0 -af volumedetect -f null - 2>&1 || true`,
    ]).toString();
    volume = Number(/mean_volume: (-?[\d.]+) dB/.exec(log)?.[1] ?? -Infinity);
  }
  const lumaLog = execFileSync("sh", [
    "-c",
    `ffmpeg -hide_banner -i "${file}" -vf "select='lt(n\\,5)',signalstats,metadata=print:key=lavfi.signalstats.YAVG" -an -f null - 2>&1 || true`,
  ]).toString();
  const openingBlack = [...lumaLog.matchAll(/YAVG=([\d.]+)/g)].filter(
    (m) => Number(m[1]) < 20,
  ).length;
  // The test clips move every frame: a picture that stays put is a frozen
  // export. (The opening may hold the first real picture over black frames.)
  const freezeLog = execFileSync("sh", [
    "-c",
    `ffmpeg -hide_banner -i "${file}" -an -vf "freezedetect=n=0.001:d=0.4" -f null - 2>&1 || true`,
  ]).toString();
  const starts = [...freezeLog.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...freezeLog.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const frozen = Math.max(
    0,
    ...starts.map((start, k) => (start < 1 ? 0 : (ends[k] ?? start + 99) - start)),
  );
  return {
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    frames: Number(video?.nb_frames ?? 0),
    frozen,
    hasAudio,
    audioCodec,
    volume,
    openingBlack,
  };
}

/* --------------------------------- สถานการณ์ --------------------------------- */
async function run(browser: Browser, fixture: Fixture, mode: Mode, proxy: boolean): Promise<void> {
  const label = `[${mode === "iphone" ? "iPhone Safari จำลอง" : "Chrome"}${proxy ? " + ไฟล์พรีวิว" : ""}] ${fixture.name}`;
  const fail = (why: string) => failures.push(`${label}: ${why}`);
  const page = await openEditor(browser, mode, proxy);
  if (fixture.silentAacEncoder) {
    await page.addInitScript(() => {
      class SilentAac {
        state = "unconfigured";
        encodeQueueSize = 0;
        configure() {
          this.state = "configured";
        }
        encode() {}
        async flush() {}
        close() {
          this.state = "closed";
        }
        static isConfigSupported = async (config: unknown) => ({ supported: true, config });
      }
      (window as unknown as Record<string, unknown>)["AudioEncoder"] = SilentAac;
    });
  }
  if (fixture.canvasHiccup) {
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      let made = 0;
      w["VideoFrame"] = new Proxy(VideoFrame, {
        construct(target, args: [unknown, VideoFrameInit?]) {
          if (args[0] instanceof HTMLCanvasElement || args[0] instanceof OffscreenCanvas) {
            made++;
            if (made === 40 || made === 41) {
              throw new DOMException("Canvas has no frame", "InvalidStateError");
            }
          }
          return Reflect.construct(target, args);
        },
      });
    });
  }
  if (fixture.readerGaps) {
    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>)["__FRAME_READER_GAPS"] = true;
    });
  }
  if (fixture.safariAacConfig) {
    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>)["__SAFARI_AAC_CONFIG"] = true;
    });
  }
  if (
    fixture.silentAacEncoder ||
    fixture.canvasHiccup ||
    fixture.readerGaps ||
    fixture.safariAacConfig
  ) {
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(
      () => !!(window as unknown as { __shortcutState?: unknown }).__shortcutState,
      undefined,
      { timeout: 90_000 },
    );
  }
  try {
    await page.locator('input[type="file"]').first().setInputFiles(fixture.file);
    // ready to edit: the audio is analysed and (with a preview copy) the copy is made
    await page
      .waitForFunction(
        () => {
          const s = (
            window as unknown as {
              __shortcutState?: {
                analyzing?: boolean;
                duration?: number;
                outputSegments?: unknown[];
              };
            }
          ).__shortcutState;
          return (
            !!s && !s.analyzing && (s.duration ?? 0) > 0 && (s.outputSegments?.length ?? 0) > 0
          );
        },
        undefined,
        { timeout: 120_000 },
      )
      .catch(() => fail("วิเคราะห์เสียงไม่เสร็จ"));
    if (proxy) {
      await page.waitForFunction(
        () => !/กำลังเตรียมพรีวิว/.test(document.body.innerText),
        undefined,
        {
          timeout: 240_000,
        },
      );
    }
    await page.waitForTimeout(1500);
    const uploadErrors = await errorToasts(page);
    if (uploadErrors.length) fail(`error ตอนอัปโหลด: ${uploadErrors.join(" | ")}`);
    if (mode === "iphone") {
      const live = await page.evaluate(
        () => (window as unknown as { __liveAudioContexts?: number }).__liveAudioContexts ?? 0,
      );
      if (live)
        fail(`ใส่คลิปแล้วสร้าง AudioContext ${live} ตัว — iPhone โหมดเงียบจะปิดเสียงพรีวิว`);
    }

    if (proxy && fixture.heavy) {
      const preview = await page.evaluate(async () => {
        const v = document.querySelector("video")!;
        await new Promise((r) =>
          v.readyState >= 1 ? r(null) : v.addEventListener("loadedmetadata", r, { once: true }),
        );
        v.muted = true;
        const at = v.currentTime;
        await v.play().catch(() => undefined);
        await new Promise((r) => setTimeout(r, 1500));
        v.pause();
        return {
          width: Math.min(v.videoWidth, v.videoHeight),
          advanced: v.currentTime - at,
          audio:
            (v as HTMLVideoElement & { webkitAudioDecodedByteCount?: number })
              .webkitAudioDecodedByteCount ?? 0,
        };
      });
      if (process.env["GUARD_DEBUG"])
        console.log(
          "   canvas peak MB",
          Math.round(
            ((await page.evaluate(
              () => (window as unknown as { __canvasPeak?: number }).__canvasPeak,
            )) ?? 0) / 1048576,
          ),
        );
      if (preview.width !== 720) fail(`พรีวิวไม่ได้ใช้ไฟล์ 720p (ด้านสั้น ${preview.width})`);
      if (preview.advanced < 0.5) fail("พรีวิวกดเล่นแล้วไม่เดิน");
      if (preview.audio <= 0) fail("พรีวิวไม่มีเสียง");
    }

    if (fixture.sound) {
      await page.getByRole("button", { name: "เสียง", exact: true }).first().click();
      await page
        .getByRole("button", { name: /^เพิ่มเสียง / })
        .first()
        .click();
      await page.waitForTimeout(800);
    }
    // the editor cuts silent gaps: the export is as long as what it keeps
    const kept = await page.evaluate(() =>
      (
        (
          window as unknown as {
            __shortcutState?: { outputSegments?: { start: number; end: number }[] };
          }
        ).__shortcutState?.outputSegments ?? []
      ).reduce((sum, seg) => sum + (seg.end - seg.start), 0),
    );
    let firstPeak: number | null = null;
    for (let round = 1; round <= (fixture.repeat ?? 1); round++) {
      const exportErrors = await errorToasts(page);
      if (exportErrors.length) fail(`error ก่อนส่งออกรอบ ${round}: ${exportErrors.join(" | ")}`);
      await page.getByRole("button", { name: "ส่งออก", exact: true }).last().click();
      const download = page.waitForEvent("download", { timeout: 300_000 });
      // the export tab, or on a phone with a clip selected, the header's export menu
      const render = page.getByRole("button", { name: "เรนเดอร์วิดีโอพร้อมซับ" }).last();
      if (
        await render
          .waitFor({ state: "visible", timeout: 3000 })
          .then(() => true)
          .catch(() => false)
      )
        await render.click();
      else await page.getByRole("button", { name: "ส่งออก", exact: true }).last().click();
      const out = join(dir, `${Math.random().toString(36).slice(2)}.mp4`);
      await (await download).saveAs(out);
      const r = inspect(out);
      const expectedFrames = Math.round(kept * FPS);
      if (r.width !== 1080 || r.height !== 1920)
        fail(`ขนาดภาพ ${r.width}x${r.height} (ควรเป็น 1080x1920)`);
      if (Math.abs(r.frames - expectedFrames) > 3)
        fail(`เฟรม ${r.frames} (ควรประมาณ ${expectedFrames})`);
      if (!r.hasAudio) fail("ไฟล์ส่งออกไม่มีแทร็กเสียง");
      else if (r.volume < -50) fail(`เสียงในไฟล์ส่งออกเงียบ (${r.volume} dB)`);
      // Opus in MP4 plays silent in iPhone Photos and QuickTime
      else if (r.audioCodec !== "aac")
        fail(`เสียงเป็น ${r.audioCodec} — iPhone เล่นแล้วไม่มีเสียง (ต้องเป็น aac)`);
      if (r.openingBlack > 0) fail(`ต้นคลิปมีเฟรมดำ ${r.openingBlack} เฟรม`);
      if (r.frozen > 0)
        fail(`ภาพค้างนิ่ง ${r.frozen >= 99 ? "จนจบคลิป" : `${r.frozen.toFixed(1)} วินาที`}`);
      const mine = failures
        .filter((f) => f.startsWith(label))
        .map((f) => f.slice(label.length + 2));
      console.log(
        `${mine.length ? "❌" : "✅"} ${label} — ${r.width}x${r.height}, ${r.frames} เฟรม, เสียง ${r.hasAudio ? `${r.audioCodec} ${r.volume} dB` : "ไม่มี"}, เฟรมดำต้นคลิป ${r.openingBlack}${mine.length ? ` → ${mine.join("; ")}` : ""}`,
      );
      if (fixture.repeat) {
        // What one export uses may stay until garbage collection on iPhone,
        // so every export must give its canvases back: no growth per round.
        const peak = await page.evaluate(
          () => (window as unknown as { __canvasPeak?: number }).__canvasPeak ?? 0,
        );
        firstPeak ??= peak;
        console.log(`   รอบ ${round}: canvas สูงสุด ${Math.round(peak / 1048576)} MB`);
        if (peak > firstPeak + 4 * 1048576)
          fail(
            `รอบ ${round}: canvas ไม่ถูกคืนหลังส่งออก (${Math.round(firstPeak / 1048576)} → ${Math.round(peak / 1048576)} MB) — iPhone จะขึ้น "Canvas has no frame"`,
          );
      }
    }
  } catch (error) {
    fail(String(error).split("\n")[0]!);
    console.log(`❌ ${label} — ${String(error).split("\n")[0]}`);
  } finally {
    await page.context().close();
  }
}

async function main(): Promise<void> {
  // GUARD_ONLY=<ข้อความ> รันเฉพาะคลิปที่ชื่อมีข้อความนั้น (ไว้ไล่ปัญหา)
  const only = process.env["GUARD_ONLY"];
  const fixtures = makeFixtures().filter((f) => !only || f.name.includes(only));
  const browser = await chromium.launch({ headless: true });
  try {
    for (const mode of ["chrome", "iphone"] as const) {
      for (const fixture of fixtures) await run(browser, fixture, mode, false);
      for (const fixture of fixtures.filter((f) => f.heavy || f.name.startsWith("Spatial"))) {
        await run(browser, fixture, mode, true);
      }
    }
  } finally {
    await browser.close();
  }
  if (failures.length) {
    console.log("\n❌ MEDIA GUARD FAILED");
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log("\n✅ MEDIA GUARD PASSED");
}

await main();
