/**
 * detectQuiet: where nobody speaks, for hiding captions. Built after a real
 * clip whose pause had hiss above 4 kHz: measured on the full band, the
 * pause looked like speech and the caption stayed on screen.
 * Run: bun src/lib/media/quiet.test.ts
 */
import { detectQuiet } from "./audio";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const sr = 44100;
const seconds = 6;
const data = new Float32Array(sr * seconds);
let seed = 7;
const noise = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647 - 0.5;
};
for (let i = 0; i < data.length; i++) {
  const t = i / sr;
  // speech-like: a 220 Hz voice wobbling at 5 Hz, 0–2 s and 3.5–6 s
  const talking = t < 2 || t >= 3.5;
  const voice = talking
    ? 0.3 * Math.sin(2 * Math.PI * 220 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 5 * t))
    : 0;
  // hiss everywhere, strongest in the pause (a fan / breath above 8 kHz)
  const hiss = (talking ? 0.004 : 0.08) * Math.sin(2 * Math.PI * 9000 * t + noise());
  data[i] = voice + hiss + 0.001 * noise();
}
const buffer = {
  sampleRate: sr,
  length: data.length,
  duration: seconds,
  numberOfChannels: 1,
  getChannelData: () => data,
} as unknown as AudioBuffer;

const quiet = detectQuiet(buffer);
const pause = quiet.find((q) => q.start < 2.6 && q.end > 3.0);
assert(!!pause, `the pause with hiss is quiet: ${JSON.stringify(quiet)}`);
assert(
  pause!.start < 2.2 && pause!.end > 3.3,
  `covers most of the pause: ${JSON.stringify(pause)}`,
);
assert(
  !quiet.some((q) => (q.start < 1.9 && q.end > 0.1) || (q.start < 5.9 && q.end > 3.6)),
  `no quiet while talking: ${JSON.stringify(quiet)}`,
);
console.log("quiet tests passed");
