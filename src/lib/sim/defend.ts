import type { Adjustment, CaseResult, Config, Constraint, ScenarioModule } from "./types";

export interface DefenseReport {
  results: CaseResult[];
  constraints: Constraint[];
  adjustments: Adjustment[];
  passed: boolean;
  score: number;
  attemptPenalty: number;
}

/** Run a scenario's full attack suite against a defensive configuration. */
export function evaluateDefense(mod: ScenarioModule, defense: Config, priorFailures: number): DefenseReport {
  const results: CaseResult[] = mod.defend.cases.map((c) => {
    const run = mod.run({ ...defense, ...c.attack });
    const passed = c.expect === "stop" ? !run.outcome.attackSucceeded : run.outcome.legitimateOk;
    return { case: c, run, passed };
  });
  const constraints = mod.defend.constraints?.(defense, results) ?? [];
  const passed = results.every((r) => r.passed) && constraints.every((c) => c.ok);
  const adjustments = mod.defend.assess(defense, results);
  const attemptPenalty = Math.min(40, priorFailures * 10);
  const raw = 100 - attemptPenalty + adjustments.reduce((a, b) => a + b.delta, 0);
  return { results, constraints, adjustments, passed, score: passed ? Math.max(20, Math.min(100, raw)) : 0, attemptPenalty };
}

export const pickDefense = (mod: ScenarioModule, config: Config): Config => {
  const keys = mod.controls.filter((c) => c.group === "defense").map((c) => c.key);
  return Object.fromEntries(keys.map((k) => [k, config[k]]));
};

export const pickAttack = (mod: ScenarioModule, config: Config): Config => {
  const keys = mod.controls.filter((c) => c.group === "attack").map((c) => c.key);
  return Object.fromEntries(keys.map((k) => [k, config[k]]));
};
