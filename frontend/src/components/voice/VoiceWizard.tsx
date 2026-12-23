"use client";

/**
 * Making a voice, step by step. First the way: a quick copy of a few read lines, or a voice trained
 * on a long recording. Both take the owner's own voice only and keep everything on this computer.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, GraduationCap, Zap } from "lucide-react";
import { Modal } from "@/components/project/ProjectDialogs";
import type { OwnVoice } from "@/lib/voice/ownVoices";
import { GOOD_TRAINING_MS, loadTrainingSets, trainingMs } from "@/lib/voice/trainingSet";
import { QuickVoice } from "./QuickVoice";
import { TrainedVoice } from "./TrainedVoice";
import { wizardButton as btn } from "./wizardParts";

type Way = "quick" | "trained";

const WAYS = [
  {
    id: "quick",
    title: "Quick copy",
    icon: Zap,
    needs: "A minute or two of talk, or one line per way of speaking",
    ready: "At once",
    about: "The narrator imitates short clips of you: your voice, and each way you speak. Nothing is trained.",
  },
  {
    id: "trained",
    title: "Trained voice",
    icon: GraduationCap,
    needs: `${GOOD_TRAINING_MS / 60_000} minutes of clean speech, over as many sittings as you like`,
    ready: "After training. For now the wizard records and saves the training files",
    about: "A model learns your voice from a long recording. The closest to you, and the slowest to make.",
  },
] as const;

export function VoiceWizard({ voice, onAdded, onClose }: { /** Adds ways of speaking to this voice instead of making a new one. */ voice?: OwnVoice; onAdded: (voice: OwnVoice) => void; onClose: () => void }) {
  const [way, setWay] = useState<Way | null>(voice ? "quick" : null);
  /** Takes that would be lost by closing. */
  const unsaved = useRef(false);
  const [leaving, setLeaving] = useState<"close" | "back" | null>(null);
  const [collected, setCollected] = useState(0);
  useEffect(() => {
    if (!way) setCollected(loadTrainingSets().reduce((sum, s) => sum + trainingMs(s), 0));
  }, [way]);

  const setUnsaved = useCallback((v: boolean) => {
    unsaved.current = v;
    if (!v) setLeaving(null);
  }, []);
  const go = (to: "close" | "back") => {
    if (to === "close") return onClose();
    unsaved.current = false;
    setLeaving(null);
    setWay(null);
  };
  const leave = (to: "close" | "back") => (unsaved.current ? setLeaving(to) : go(to));

  const title = voice ? `Add a way of speaking to ${voice.name}` : way ? WAYS.find((w) => w.id === way)!.title : "Create a voice";
  return createPortal(
    <Modal title={title} wide onClose={() => leave("close")}>
      {leaving && (
        <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 rounded border border-accent p-2">
          Your recordings here are not saved as a voice yet.
          <button type="button" className={btn} onClick={() => setLeaving(null)}>
            Keep working
          </button>
          <button type="button" className={btn} onClick={() => go(leaving)}>
            Leave without saving
          </button>
        </div>
      )}
      {!way && (
        <>
          <p className="mb-3 text-ink-muted">Only your own voice. Recordings and voices stay on this computer.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {WAYS.map(({ id, title: name, icon: Icon, needs, ready, about }) => (
              <button key={id} type="button" onClick={() => setWay(id)} className="flex flex-col gap-2 rounded-lg border border-edge bg-raised p-3 text-start hover:border-accent">
                <span className="flex items-center gap-1.5 text-sm font-bold">
                  <Icon className="h-4 w-4 text-accent" /> {name}
                </span>
                <span className="text-ink-body">{about}</span>
                <span className="text-ink-muted">
                  <b>You record:</b> {needs}
                </span>
                <span className="text-ink-muted">
                  <b>Ready:</b> {ready}
                </span>
                {id === "trained" && collected > 0 && <span className="font-semibold text-accent">{Math.floor(collected / 60_000)} minutes recorded so far. Continue.</span>}
              </button>
            ))}
          </div>
        </>
      )}
      {way && !voice && (
        <button type="button" className={`${btn} mb-3`} onClick={() => leave("back")}>
          <ArrowLeft className="h-3 w-3" /> All ways
        </button>
      )}
      {way === "quick" && <QuickVoice voice={voice} onAdded={onAdded} onUnsaved={setUnsaved} />}
      {way === "trained" && <TrainedVoice onQuick={() => setWay("quick")} />}
    </Modal>,
    document.body
  );
}
