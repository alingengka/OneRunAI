export {};

// navigator.audioSession and the page's visibility, as on an iPhone
const writes: string[] = [];
let type = "auto";
const listeners: Record<string, (() => void)[]> = {};
let visibility = "visible";
Object.assign(globalThis, {
  navigator: {
    audioSession: {
      get type() {
        return type;
      },
      set type(value: string) {
        writes.push(value);
        type = value;
      },
    },
  },
  document: {
    get visibilityState() {
      return visibility;
    },
    addEventListener: (name: string, fn: () => void) => (listeners[name] ??= []).push(fn),
  },
  window: { addEventListener: (name: string, fn: () => void) => (listeners[name] ??= []).push(fn) },
});
const { restoreAudioSession } = await import("./sounds");

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const take = () => writes.splice(0).join(",");

restoreAudioSession();
assert(take() === "playback", "first play sets media playback");
restoreAudioSession();
assert(take() === "", "already set: left alone (changing it can stall a starting video)");

// another app, Control Center, a screen recording: iPhone resets the session,
// yet it still reads "playback"
visibility = "hidden";
for (const fn of listeners["visibilitychange"] ?? []) fn();
visibility = "visible";
for (const fn of listeners["visibilitychange"] ?? []) fn();
assert(type === "playback", "the property still reads playback");
restoreAudioSession();
assert(take() === "auto,playback", "after the background the next play applies it again");
restoreAudioSession();
assert(take() === "", "and then leaves it alone again");

// after an export (recording) it is always applied again
restoreAudioSession({ force: true });
assert(take() === "auto,playback", "force applies it again");

console.log("audio-session ok");
