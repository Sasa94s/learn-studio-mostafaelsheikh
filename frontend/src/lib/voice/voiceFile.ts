/**
 * One file with a voice, its ways of speaking and their recordings: a backup, and the way from the
 * browser to the Mac app. It keeps the ids, so a lesson's lines stay up to date on the other side.
 * Opening it needs the owner's confirmation again: a confirmation written in a file proves nothing.
 */
import { base64ToBytes, decodeWav } from "@/lib/audio/voicePreview";
import { getMediaStore } from "@/lib/media/localStore";
import { REFERENCE_SAMPLE_RATE, loadOwnVoices, parseOwnVoices, referenceWav, saveOwnVoices, voiceReference, type OwnVoice, type VoiceStyle } from "./ownVoices";

export const VOICE_FILE_EXTENSION = ".lsvoice";
const FORMAT = "learn-studio-voice";
const VERSION = 1;
const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_STYLES = 50;

export const voiceFileName = (voice: OwnVoice): string => `${voice.name.replace(/[^\p{L}\p{N} _-]+/gu, "_")}${VOICE_FILE_EXTENSION}`;

/** The voice as a file. Ways of speaking that share a recording share it in the file too. */
export async function saveVoiceFile(voice: OwnVoice): Promise<Blob> {
  const clips: Record<string, string> = {};
  for (const s of voice.styles) clips[s.sha256] ??= (await voiceReference(voice, s.id)).wavBase64;
  const styles = voice.styles.map(({ id, name, text, sha256, speaking, kind }) => ({ id, name, text, clip: sha256, speaking, kind }));
  return new Blob([JSON.stringify({ format: FORMAT, version: VERSION, id: voice.id, name: voice.name, styles, clips })], { type: "application/json" });
}

const unusedName = (name: string, taken: VoiceStyle[]) => {
  const used = (n: string) => taken.some((s) => s.name.toLowerCase() === n.toLowerCase());
  let free = name;
  for (let n = 2; used(free); n++) free = `${name.slice(0, 36)} ${n}`;
  return free;
};

/**
 * Adds the voice in the file. When the voice is already here, only the ways of speaking it lacks
 * are added. Everything is checked before anything is saved.
 */
export async function openVoiceFile(file: Blob, ownVoice: boolean): Promise<{ voice: OwnVoice; added: number }> {
  if (!ownVoice) throw new Error("Confirm that this is your own voice.");
  if (file.size > MAX_FILE_BYTES) throw new Error("This voice file is too large.");
  const bad = new Error("This is not a Learn Studio voice file, or it is damaged.");
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw bad;
  }
  if (raw?.format !== FORMAT || !Array.isArray(raw.styles) || !raw.styles.length || raw.styles.length > MAX_STYLES) throw bad;
  if (raw.version !== VERSION) throw new Error("This voice file is from a newer Learn Studio. Update the app first.");

  const clips = new Map<string, { wav: Uint8Array; durationMs: number }>();
  for (const [key, b64] of Object.entries((raw.clips ?? {}) as Record<string, unknown>)) {
    let wave: ReturnType<typeof decodeWav>;
    let bytes: Uint8Array;
    try {
      bytes = base64ToBytes(b64 as string);
      wave = decodeWav(bytes);
    } catch {
      throw bad;
    }
    const checked = referenceWav([wave.samples], wave.sampleRate);
    clips.set(key, wave.sampleRate === REFERENCE_SAMPLE_RATE ? { ...checked, wav: bytes } : checked);
  }
  const consent = { ownVoice: true, confirmedAt: new Date().toISOString() };
  const read = (stored: Map<string, { mediaId: string; sha256: string }>) =>
    parseOwnVoices([
      {
        id: raw.id,
        name: raw.name,
        styles: (raw.styles as unknown[]).map((x) => {
          const s = (x ?? {}) as Record<string, unknown>;
          const clip = String(s.clip);
          return { ...s, mediaId: "", sha256: "", ...stored.get(clip), durationMs: clips.get(clip)?.durationMs, consent };
        }),
      },
    ])[0];
  if (read(new Map())?.styles.length !== raw.styles.length) throw bad;

  const stored = new Map<string, { mediaId: string; sha256: string }>();
  for (const [key, clip] of clips) {
    const rec = await getMediaStore().putMedia(new Blob([new Uint8Array(clip.wav)], { type: "audio/wav" }), { name: `${raw.name}.wav`, source: "upload", durationMs: clip.durationMs });
    stored.set(key, { mediaId: rec.id, sha256: rec.sha256 });
  }
  const opened = read(stored);
  const all = loadOwnVoices();
  const here = all.find((v) => v.id === opened.id);
  if (!here) {
    saveOwnVoices([...all, opened]);
    return { voice: opened, added: opened.styles.length };
  }
  const styles = [...here.styles];
  for (const s of opened.styles) if (!styles.some((o) => o.id === s.id)) styles.push({ ...s, name: unusedName(s.name, styles) });
  const voice = { ...here, styles };
  saveOwnVoices(all.map((v) => (v.id === voice.id ? voice : v)));
  return { voice, added: styles.length - here.styles.length };
}
