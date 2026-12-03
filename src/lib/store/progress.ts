"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";

/**
 * Session-only learning state. Nothing is persisted and there are no
 * accounts: it only powers in-page hints (step checkmarks, discoveries found
 * during this visit). Refreshing the page starts fresh.
 */
export interface ScenarioProgress {
  observed: boolean;
  discoveries: string[];
  defend: { attempts: number; completed: boolean };
  quiz: { attempts: number; best: number; total: number };
}

interface SessionState {
  scenarios: Record<string, ScenarioProgress>;
  completeObserve: (id: string) => void;
  recordExperiment: (id: string, discoveries: string[]) => void;
  recordDefendAttempt: (id: string, passed: boolean) => void;
  recordQuiz: (id: string, correct: number, total: number) => void;
}

export const emptyScenario = (): ScenarioProgress => ({
  observed: false,
  discoveries: [],
  defend: { attempts: 0, completed: false },
  quiz: { attempts: 0, best: 0, total: 0 },
});

export const useProgress = create<SessionState>()((set, get) => {
  const update = (id: string, fn: (p: ScenarioProgress) => void) => {
    const next: ScenarioProgress = structuredClone(get().scenarios[id] ?? emptyScenario());
    fn(next);
    set({ scenarios: { ...get().scenarios, [id]: next } });
  };
  return {
    scenarios: {},
    completeObserve: (id) => {
      if (!get().scenarios[id]?.observed) update(id, (p) => (p.observed = true));
    },
    recordExperiment: (id, discoveries) =>
      update(id, (p) => {
        for (const d of discoveries) if (!p.discoveries.includes(d)) p.discoveries.push(d);
      }),
    recordDefendAttempt: (id, passed) =>
      update(id, (p) => {
        p.defend.attempts += 1;
        if (passed) p.defend.completed = true;
      }),
    recordQuiz: (id, correct, total) =>
      update(id, (p) => {
        p.quiz.attempts += 1;
        p.quiz.total = total;
        p.quiz.best = Math.max(p.quiz.best, correct);
      }),
  };
});

/** Kept for components that render session-dependent UI after mount. */
export function useHydrated() {
  const [ok, setOk] = useState(false);
  useEffect(() => setOk(true), []);
  return ok;
}
