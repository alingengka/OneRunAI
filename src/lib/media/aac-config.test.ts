import { aacAudioSpecificConfig } from "./aac-config";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const from = (h: string) => new Uint8Array(Buffer.from(h, "hex"));

// What Safari's AudioEncoder gave for a customer's export (48 kHz stereo
// AAC-LC): a whole ES descriptor instead of the 2-byte config "1190".
const safari = from(
  "038080802200000004808080144014001800000000000000000005808080021190068080800102",
);
assert(hex(aacAudioSpecificConfig(safari, 48000, 2)) === "1190", "Safari ES descriptor → 1190");

// Chrome's plain config is kept as is.
assert(hex(aacAudioSpecificConfig(from("1190"), 48000, 2)) === "1190", "plain config kept");
assert(hex(aacAudioSpecificConfig(from("1210"), 44100, 2)) === "1210", "44.1 kHz kept");

// Nothing, or something unreadable: built from the rate and channels.
assert(hex(aacAudioSpecificConfig(undefined, 48000, 2)) === "1190", "built 48 kHz stereo");
assert(hex(aacAudioSpecificConfig(undefined, 44100, 1)) === "1208", "built 44.1 kHz mono");
assert(hex(aacAudioSpecificConfig(from("0380"), 48000, 2)) === "1190", "broken wrapper rebuilt");

// An ArrayBuffer works as well as a view.
assert(
  hex(aacAudioSpecificConfig(safari.slice().buffer, 48000, 2)) === "1190",
  "ArrayBuffer input",
);

console.log("aac-config ok");
