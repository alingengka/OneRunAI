/**
 * AAC for browsers that cannot encode it themselves (Chrome without the
 * platform encoder, Firefox, iPhone/iPad Safari before WebCodecs audio).
 * Without it a clip whose own sound is not AAC (camera or screen-recorder PCM,
 * MP3, WebM/Opus) was exported as Opus, which plays silent in iPhone Photos and
 * QuickTime, or with no audio track at all.
 *
 * Uses Mediabunny's WASM build of FFmpeg's AAC encoder, loaded only when needed.
 */
import { copyAudioPackets, type CopiedAudio } from "./audio-passthrough";

let registered = false;

/** Encodes a finished mix to AAC packets; null when this browser cannot run the encoder. */
export async function encodeAacFallback(mix: AudioBuffer): Promise<CopiedAudio | null> {
  if (typeof WebAssembly === "undefined" || typeof Worker === "undefined") return null;
  try {
    const { AudioBufferSource, BufferTarget, Mp4OutputFormat, Output } = await import("mediabunny");
    // Always the WASM encoder here (Mediabunny tries registered encoders
    // first): this runs when the browser's own AAC encoder is missing or
    // wrote nothing (an iPhone that says it can encode AAC, then does not).
    if (!registered) {
      const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
      registerAacEncoder();
      registered = true;
    }
    const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
    const source = new AudioBufferSource({ codec: "aac", bitrate: 128_000 });
    output.addAudioTrack(source);
    await output.start();
    await source.add(mix);
    source.close();
    await output.finalize();
    const buffer = output.target.buffer;
    if (!buffer) return null;
    const copied = await copyAudioPackets(new Blob([buffer], { type: "audio/mp4" }), [
      { start: 0, end: mix.duration },
    ]);
    return copied?.codec === "aac" ? copied : null;
  } catch (error) {
    console.error("[export] AAC fallback failed", error);
    return null;
  }
}
