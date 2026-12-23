/**
 * A way of speaking from the settings. The engine cannot invent a tone, so the energy setting picks
 * the owner's recording that comes closest and sets the pace and pauses that go with it.
 */
import { base64ToBytes, decodeWav } from "@/lib/audio/voicePreview";
import type { MannerKind } from "./autoStyle";
import { measureManner, type MannerMeasure } from "./manner";
import { styleKind, voiceReference, type OwnVoice, type VoiceStyle } from "./ownVoices";
import { parseSpeaking, type Speaking } from "./speaking";

/** How lively a clip is: fast speech and a moving voice raise it, pauses lower it. */
export const energyOf = (m: MannerMeasure): number => m.wordsPerSec / 3 + m.pitchSpread / 2 - m.pauseShare * 2;

export interface RankedStyle {
  style: VoiceStyle;
  /** 0 for the calmest of the voice's recordings, 1 for the liveliest. */
  energy: number;
}

/** Places clips between the calmest and the liveliest. One clip alone is in the middle. */
export function rankStyles(measured: { style: VoiceStyle; measure: MannerMeasure }[]): RankedStyle[] {
  const values = measured.map((m) => energyOf(m.measure));
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return measured.map(({ style }, i) => ({ style, energy: high > low ? (values[i] - low) / (high - low) : 0.5 })).sort((a, b) => a.energy - b.energy);
}

/** The voice's own recordings by energy. Styles made from the settings share a clip, so they are left out. */
export async function stylesByEnergy(voice: OwnVoice): Promise<RankedStyle[]> {
  const clips = voice.styles.filter((s) => styleKind(s) === "speaking").filter((s, i, all) => all.findIndex((o) => o.mediaId === s.mediaId) === i);
  return rankStyles(
    await Promise.all(
      clips.map(async (style) => {
        const { wavBase64, text } = await voiceReference(voice, style.id);
        return { style, measure: measureManner(decodeWav(base64ToBytes(wavBase64)), text) };
      })
    )
  );
}

export const nearestStyle = (ranked: RankedStyle[], energy: number): VoiceStyle =>
  ranked.reduce((a, b) => (Math.abs(b.energy - energy) < Math.abs(a.energy - energy) ? b : a)).style;

/** Slower with longer pauses when calm, faster with shorter ones when lively, as recorded in the middle. */
export const speakingForEnergy = (energy: number): Speaking =>
  parseSpeaking({ pace: 0.9 + energy * 0.2, pauses: energy < 0.5 ? 1.75 - energy * 1.5 : 1.25 - energy * 0.5 });

export const kindOfEnergy = (energy: number): MannerKind => (energy < 0.35 ? "calm" : energy > 0.65 ? "lively" : "explain");
