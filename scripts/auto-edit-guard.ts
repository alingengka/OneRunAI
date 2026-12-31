/**
 * Guard for the "ทำให้เลย" button: upload a clip, press it once, and check
 * every step ran, the captions and the AI's cards are in, and one undo brings
 * the clip back as it was.
 *
 * The AI servers need a signed-in account, so transcription and the card
 * suggestions are answered in the browser with fixed results (no quota is
 * used). Needs a dev server at http://localhost:8080 (or GUARD_APP_URL) and ffmpeg.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const APP = process.env["GUARD_APP_URL"] ?? "http://localhost:8080";
const dir = mkdtempSync(join(tmpdir(), "auto-edit-guard-"));
// WebM (VP9 + Opus): Playwright's own Chromium, as in CI, cannot play an
// H.264/AAC MP4 at all (canPlayType says ""), so an MP4 never loaded there.
// This guard is about the button's steps, not about codecs (guard:media is).
const clip = join(dir, "clip.webm");
execFileSync("ffmpeg", [
  "-v",
  "error",
  "-y",
  "-f",
  "lavfi",
  "-i",
  "testsrc=s=540x960:r=30:d=12",
  "-i",
  "tests/fixtures/lao-sample.wav",
  "-c:v",
  "libvpx-vp9",
  "-deadline",
  "realtime",
  "-cpu-used",
  "8",
  "-b:v",
  "1M",
  "-c:a",
  "libopus",
  "-shortest",
  clip,
]);

const failures: string[] = [];
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? "✅" : "❌"} ${what}`);
  if (!ok) failures.push(what);
};

type Probe = {
  __shortcutState?: { analyzing?: boolean; segmentCount?: number; words?: unknown[] };
  __transcribeCalls?: number;
  __cardsTemplate?: string;
  __cardsLines?: number;
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await page.route(/AccessGate\.tsx/, (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "export function AccessGate({ children }) { return children; }",
    }),
  );
  await page.route(/transcribe\.functions\.ts/, (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `export const transcribeAudio = async ({ data }) => {
        window.__transcribeCalls = (window.__transcribeCalls || 0) + 1;
        const secs = Math.max(0.5, (data.audioBase64.length * 3 / 4 - 44) / 32000);
        const words = ["ທົດສອບ", "ລະບົບ", "ເຮັດ", "ໃຫ້", "ເລີຍ", "ງ່າຍ", "ຫຼາຍ"];
        const step = secs / words.length;
        return { text: words.join(" "), words: words.map((text, i) => ({ text, start: i * step, end: (i + 0.8) * step })) };
      };`,
    }),
  );
  await page.route(/template-ai\.functions\.ts/, (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `export const suggestTemplateCards = async ({ data }) => {
        window.__cardsTemplate = data.template;
        window.__cardsLines = data.lines.length;
        return [
          { id: "ai-title", kind: "title", start: 0, end: 3, text: "ຫົວຂໍ້ *ທົດສອບ*", small: "" },
          { id: "ai-card", kind: "card", start: 3.2, end: 5.2, text: "ຄຳ *ໃຫຍ່*", small: "ເທິງ", foot: "ລຸ່ມ", tone: "dark" },
          { id: "ai-end", kind: "end", start: 6, end: 8.5, text: "ຕິດຕາມ *OneRun*", foot: "ກົດຕິດຕາມ" },
        ];
      };`,
    }),
  );
  // A fresh dev server (as in CI) prepares its packages on the first visit and
  // then reloads the page by itself, which threw away a clip already picked:
  // count the page's loads and wait until it has stayed put for a while.
  let loads = 0;
  page.on("load", () => loads++);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(String(e).slice(0, 300)));
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") pageErrors.push(m.text().slice(0, 300));
  });
  await page.goto(`${APP}/app?proxy=0`, { waitUntil: "load" });
  const editorReady = () =>
    page.waitForFunction(() => !!(window as unknown as Probe).__shortcutState, undefined, {
      timeout: 120_000,
    });
  await editorReady();
  for (let seen = -1; seen !== loads;) {
    seen = loads;
    await page.waitForTimeout(4000);
    await editorReady();
  }
  const analysed = (timeout: number) =>
    page
      .waitForFunction(
        () => {
          const s = (window as unknown as Probe).__shortcutState;
          return !!s && !s.analyzing && (s.segmentCount ?? 0) > 0;
        },
        undefined,
        { timeout },
      )
      .then(() => true)
      .catch(() => false);
  // pick the clip; again if a late reload still lost it
  let ready = false;
  for (let attempt = 1; attempt <= 3 && !ready; attempt++) {
    await editorReady();
    await page.locator('input[type="file"]').first().setInputFiles(clip);
    ready = await analysed(60_000);
  }
  if (!ready) {
    // what the page knew, so a failure on another machine (CI) can be explained
    const state = await page.evaluate(() => {
      const s = (window as unknown as Probe).__shortcutState as Record<string, unknown> | undefined;
      const toasts = [...document.querySelectorAll("[data-sonner-toast]")].map(
        (t) => t.textContent,
      );
      const codecs = {
        audioDecoder: typeof AudioDecoder !== "undefined",
        videoDecoder: typeof VideoDecoder !== "undefined",
        mp4Aac: document
          .createElement("video")
          .canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'),
      };
      return {
        analyzing: s?.["analyzing"],
        segmentCount: s?.["segmentCount"],
        duration: s?.["duration"],
        toasts,
        codecs,
        ua: navigator.userAgent,
      };
    });
    console.log("page state:", JSON.stringify(state));
    console.log("page errors:", JSON.stringify(pageErrors.slice(-10)));
    throw new Error("อัปโหลดคลิปแล้ววิเคราะห์ไม่เสร็จ (ลอง 3 รอบ)");
  }
  const button = page.getByRole("button", { name: /ทำให้เลย/ });
  await button.waitFor({ state: "visible", timeout: 60_000 });
  const card = page.locator("section[aria-labelledby=auto-edit-heading]");
  check(/ใช้โควตาทำซับประมาณ \d+ นาที/.test(await card.innerText()), "บอกโควตาที่จะใช้ก่อนกด");

  await button.click();
  await page.waitForFunction(
    () => {
      const sec = document.querySelector("section[aria-labelledby=auto-edit-heading]");
      return (
        !!sec &&
        sec.querySelectorAll("li").length > 0 &&
        !sec.querySelector("li .animate-spin") &&
        !sec.textContent?.includes("กำลังทำให้")
      );
    },
    undefined,
    { timeout: 120_000 },
  );
  const failed = await card.locator("li svg.text-destructive").count();
  check(failed === 0, "ทุกขั้นสำเร็จ (ไม่มีขั้นที่ล้มเหลว)");
  const probe = await page.evaluate(() => {
    const w = window as unknown as Probe;
    return {
      transcribe: w.__transcribeCalls ?? 0,
      template: w.__cardsTemplate,
      lines: w.__cardsLines ?? 0,
      words: w.__shortcutState?.words?.length ?? 0,
    };
  });
  check(probe.transcribe >= 1 && probe.words > 0, `ทำซับแล้ว (${probe.words} คำ)`);
  check(probe.template === "podcast" && probe.lines > 0, "AI ได้ซับไปคิดการ์ดสำหรับ Podcast");
  const lane = await page.locator("text=การ์ดปิดท้าย").count();
  check(lane > 0, "การ์ดจาก AI อยู่บนไทม์ไลน์");
  check(
    (await card.getByRole("button", { name: /ส่งออก/ }).count()) > 0,
    "มีปุ่มส่งออกต่อได้ทันที",
  );

  // one undo: back to the clip as it was before the button
  await page.waitForTimeout(800);
  await page.locator("body").click({ position: { x: 700, y: 5 } });
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(800);
  const afterUndo = await page.evaluate(
    () => (window as unknown as Probe).__shortcutState?.words?.length ?? -1,
  );
  check(afterUndo === 0, "กดย้อนกลับครั้งเดียว กลับเหมือนก่อนกด");
} catch (error) {
  failures.push(String(error).split("\n")[0]!);
  console.log(`❌ ${String(error).split("\n")[0]}`);
} finally {
  await browser.close();
}

console.log(failures.length ? "\n❌ AUTO EDIT GUARD FAILED" : "\n✅ AUTO EDIT GUARD PASSED");
process.exit(failures.length ? 1 : 0);
