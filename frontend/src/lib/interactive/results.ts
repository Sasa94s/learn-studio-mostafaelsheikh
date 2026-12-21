import type { CheckpointResult } from "./player";

/**
 * In-video quiz results, kept in the studio's own storage on the learner's device. TechSmith
 * retired its quiz results service, so the studio does not depend on one; a lesson exported as
 * SCORM reports to the learning management system instead.
 */
const RESULTS_KEY = "me_learn_studio_video_quiz_results_v1";

type ResultsByConcept = Record<string, Record<string, CheckpointResult>>;

function storageKey(learnerEmail: string, lessonId: string, conceptId: string): string {
  return `${learnerEmail.toLowerCase()}|${lessonId}|${conceptId}`;
}

function readAll(): ResultsByConcept {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(RESULTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    return parsed && typeof parsed === "object" ? (parsed as ResultsByConcept) : {};
  } catch {
    return {};
  }
}

export function loadCheckpointResults(learnerEmail: string, lessonId: string, conceptId: string): Record<string, CheckpointResult> {
  return readAll()[storageKey(learnerEmail, lessonId, conceptId)] ?? {};
}

export function saveCheckpointResult(learnerEmail: string, lessonId: string, conceptId: string, result: CheckpointResult): void {
  if (typeof window === "undefined") return;
  const all = readAll();
  const key = storageKey(learnerEmail, lessonId, conceptId);
  all[key] = { ...(all[key] ?? {}), [result.checkpointId]: result };
  try {
    window.localStorage.setItem(RESULTS_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the result still shows for this session.
  }
}
