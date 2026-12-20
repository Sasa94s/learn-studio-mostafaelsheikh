import { CompletionCriterion } from "@/types/course";

export interface CriterionResult {
  criterionId: string;
  label: string;
  passed: boolean;
  weight: number;
  message: string;
}

export interface EvaluationReport {
  passedAll: boolean;
  scorePercent: number;
  results: CriterionResult[];
}

export function evaluateCodeSubmission(
  code: string,
  language: string,
  criteria: CompletionCriterion[]
): EvaluationReport {
  const results: CriterionResult[] = criteria.map((c) => {
    if (c.kind === "regex-required") {
      const re = new RegExp(c.expression, "m");
      const ok = re.test(code);
      return {
        criterionId: c.id,
        label: c.label,
        passed: ok,
        weight: c.weight,
        message: ok ? "Required pattern matched." : `Expected pattern /${c.expression}/ not found.`,
      };
    }

    if (c.kind === "regex-forbidden") {
      const re = new RegExp(c.expression, "m");
      const ok = !re.test(code);
      return {
        criterionId: c.id,
        label: c.label,
        passed: ok,
        weight: c.weight,
        message: ok ? "No forbidden pattern detected." : `Forbidden pattern /${c.expression}/ found.`,
      };
    }

    if (language === "javascript" || language === "typescript") {
      try {
        const runner = new Function(
          `"use strict";
${code}
return (function(){ ${c.expression} })();`
        );
        const passed = Boolean(runner());
        return {
          criterionId: c.id,
          label: c.label,
          passed,
          weight: c.weight,
          message: passed ? "Assertion passed." : "Assertion returned false.",
        };
      } catch (err) {
        return {
          criterionId: c.id,
          label: c.label,
          passed: false,
          weight: c.weight,
          message: err instanceof Error ? `Runtime error: ${err.message}` : "Execution failed.",
        };
      }
    }

    return {
      criterionId: c.id,
      label: c.label,
      passed: false,
      weight: c.weight,
      message: `Language '${language}' requires backend sandbox evaluator (see /api/evaluator).`,
    };
  });

  const totalWeight = results.reduce((acc, r) => acc + r.weight, 0) || 1;
  const earnedWeight = results.filter((r) => r.passed).reduce((acc, r) => acc + r.weight, 0);
  const scorePercent = Math.round((earnedWeight / totalWeight) * 100);

  return {
    passedAll: results.every((r) => r.passed),
    scorePercent,
    results,
  };
}
