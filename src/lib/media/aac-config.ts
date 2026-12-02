/**
 * The AAC "AudioSpecificConfig" an MP4 file needs (2 bytes for AAC-LC).
 *
 * Safari's AudioEncoder hands over its config wrapped in a whole MPEG-4
 * ES descriptor (the body of an esds box) instead. Written as-is, players read
 * the wrapper as the config ("22050 Hz, 0 channels") and the exported video
 * plays with no sound, though the sound is in the file. Chrome hands over the
 * plain config, so only Safari exports were silent.
 */

const RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
];

function bytesOf(source: AllowSharedBufferSource): Uint8Array {
  return ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);
}

/** A config players can decode: a known AAC type, rate and 1–7 channels. */
function plausible(config: Uint8Array): boolean {
  if (config.length < 2) return false;
  const type = config[0]! >> 3;
  const rate = ((config[0]! & 7) << 1) | (config[1]! >> 7);
  const channels = (config[1]! >> 3) & 15;
  return [1, 2, 3, 4, 5, 29].includes(type) && (rate < 13 || rate === 15) && channels >= 1;
}

/** The DecoderSpecificInfo (tag 5) inside an ES descriptor (tag 3), if any. */
function fromEsDescriptor(bytes: Uint8Array): Uint8Array | null {
  let at = 0;
  const header = () => {
    const tag = bytes[at++];
    let size = 0;
    for (let i = 0; i < 4 && at < bytes.length; i++) {
      const b = bytes[at++]!;
      size = (size << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    return { tag, size };
  };
  if (header().tag !== 3) return null;
  at += 2; // ES_ID
  const flags = bytes[at++] ?? 0;
  if (flags & 0x80) at += 2; // depends on another stream
  if (flags & 0x40) at += 1 + (bytes[at] ?? 0); // URL
  if (flags & 0x20) at += 2; // OCR stream
  while (at < bytes.length) {
    const { tag, size } = header();
    if (tag === 4) {
      at += 13; // object type, stream type, buffer size, bitrates
      continue; // its first child is the DecoderSpecificInfo
    }
    if (tag === 5) return bytes.slice(at, at + size);
    at += size;
  }
  return null;
}

/** AAC-LC config from the rate and channel count. */
function build(sampleRate: number, channels: number): Uint8Array {
  const rate = Math.max(0, RATES.indexOf(sampleRate));
  const ch = Math.min(7, Math.max(1, channels));
  return new Uint8Array([(2 << 3) | (rate >> 1), ((rate & 1) << 7) | (ch << 3)]);
}

export function aacAudioSpecificConfig(
  description: AllowSharedBufferSource | undefined,
  sampleRate: number,
  channels: number,
): Uint8Array {
  if (description) {
    const bytes = bytesOf(description);
    if (bytes[0] !== 3 && plausible(bytes)) return bytes;
    const inner = fromEsDescriptor(bytes);
    if (inner && plausible(inner)) return inner;
  }
  return build(sampleRate, channels);
}
