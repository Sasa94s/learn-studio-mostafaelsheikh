/// <reference lib="webworker" />
import { evaluateJsCriterion } from "@/lib/evaluator";
import type { CompletionCriterion } from "@/types/course";

self.onmessage = (event: MessageEvent<{ code: string; criteria: CompletionCriterion[] }>) => {
  const { code, criteria } = event.data;
  const outcomes = criteria.map((c) => evaluateJsCriterion(code, c));
  (self as unknown as Worker).postMessage({ ok: true, outcomes });
};
