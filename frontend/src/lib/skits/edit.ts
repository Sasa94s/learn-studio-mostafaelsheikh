/** Changes to an acted scene's cast and lines, for the Acted scene panel. Each returns a new skit. */
import type { Skit, SkitLine, SkitMember } from "@/types/skit";
import { newId } from "@/lib/timeline";
import { personById } from "./looks";
import { BEAT_PAUSE, MAX_CAST, MAX_LINES, TELL_PACE } from "./skit";

const swap = <T extends { id: string }>(list: T[], id: string, by: -1 | 1): T[] => {
  const i = list.findIndex((x) => x.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

export const setMember = (skit: Skit, id: string, patch: Partial<SkitMember>): Skit => ({ ...skit, cast: skit.cast.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
export const moveMember = (skit: Skit, id: string, by: -1 | 1): Skit => ({ ...skit, cast: swap(skit.cast, id, by) });

/** Gives the part to a ready-made person, or to the presenter on the stage. The name and the lines stay. */
export function castAs(skit: Skit, id: string, personId: string): Skit {
  const who = personId === "presenter" ? undefined : personById(personId);
  return {
    ...skit,
    cast: skit.cast.map((m) => {
      if (m.id !== id) return m;
      const { look: _old, asOnStage: _as, ...rest } = m;
      void [_old, _as];
      // Another installed voice stays chosen; the pitch and the pace are the new person's.
      const voice = { ...m.voice, pitch: who?.voice.pitch ?? 0, pace: who?.voice.pace ?? 1 };
      return who ? { ...rest, look: who.look, voice } : { ...rest, voice };
    }),
  };
}

export function addMember(skit: Skit, personId: string, name: string): Skit {
  if (skit.cast.length >= MAX_CAST) return skit;
  const who = personById(personId);
  let free = name;
  for (let n = 2; skit.cast.some((m) => m.name === free); n++) free = `${name} ${n}`;
  const member: SkitMember = { id: newId("role"), name: free, look: who.look, energy: 0.6, style: "news", voice: { ...who.voice } };
  // A split screen has two halves.
  return { ...skit, cast: [...skit.cast, member], layout: skit.cast.length >= 2 ? "together" : skit.layout };
}

/** Takes a person out with what they say. The last one stays. */
export const removeMember = (skit: Skit, id: string): Skit =>
  skit.cast.length < 2 ? skit : { ...skit, ...(skit.lookAtZoom ? { lookAtZoom: skit.lookAtZoom.filter((x) => x !== id) } : {}), ...(skit.listen ? { listen: { ...skit.listen, who: skit.listen.who.filter((x) => x !== id) } } : {}), layout: skit.cast.length === 3 ? skit.layout : "together", cast: skit.cast.filter((m) => m.id !== id), lines: skit.lines.filter((l) => l.who !== id) };

/** A line that changes its beat gets that beat's pause: a joke needs room for the laugh. */
export const setLine = (skit: Skit, id: string, patch: Partial<SkitLine>): Skit => ({
  ...skit,
  lines: skit.lines.map((l) => (l.id === id ? { ...l, ...(patch.beat && patch.beat !== l.beat ? { pauseMs: BEAT_PAUSE[patch.beat] } : {}), ...patch } : l)),
});
export const moveLine = (skit: Skit, id: string, by: -1 | 1): Skit => ({ ...skit, lines: swap(skit.lines, id, by) });
export const removeLine = (skit: Skit, id: string): Skit => ({ ...skit, lines: skit.lines.filter((l) => l.id !== id) });

/** A new line after another, or at the end, for whoever would answer. */
export function addLine(skit: Skit, after?: string): Skit {
  if (skit.lines.length >= MAX_LINES) return skit;
  const at = after ? skit.lines.findIndex((l) => l.id === after) + 1 : skit.lines.length;
  const said = skit.lines[at - 1]?.who;
  const who = said ? skit.cast[(skit.cast.findIndex((m) => m.id === said) + 1) % skit.cast.length] : skit.cast[0];
  const line: SkitLine = { id: newId("line"), who: who.id, text: "", beat: said ? "reaction" : "setup", emotion: "calm", gesture: "auto", to: "partner", pauseMs: BEAT_PAUSE[said ? "reaction" : "setup"] };
  return { ...skit, lines: [...skit.lines.slice(0, at), line, ...skit.lines.slice(at)] };
}

/** An empty scene with two people, to write from nothing. */
export const ownSkit = (): Skit => ({
  version: 1, templateId: "own", audience: "adults", layout: "together", place: "office", place2: "home", camera: "cuts", names: true, card: true, tellPace: TELL_PACE.usual, ending: "exciting", point: "",
  cast: [
    { id: newId("role"), name: "سارة", look: personById("engineer").look, energy: 0.6, style: "news", voice: { ...personById("engineer").voice } },
    { id: newId("role"), name: "كريم", look: personById("developer").look, energy: 0.6, style: "news", voice: { ...personById("developer").voice } },
  ],
  lines: [],
});
