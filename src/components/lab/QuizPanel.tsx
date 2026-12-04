"use client";

import { useState } from "react";
import type { QuizQuestion } from "@/lib/sim/types";
import { Button, Eyebrow, Icon, cn } from "@/components/ui";

export function QuizPanel({ questions, onFinish, best }: { questions: QuizQuestion[]; onFinish: (correct: number, total: number) => void; best: number }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const q = questions[i];
  const correct = answers.filter((a, k) => a === questions[k].answer).length;

  const submit = () => {
    if (picked === null) return;
    const next = [...answers, picked];
    setAnswers(next);
    if (next.length === questions.length) onFinish(next.filter((a, k) => a === questions[k].answer).length, questions.length);
  };
  const advance = () => {
    setI((v) => v + 1);
    setPicked(null);
  };
  const retry = () => {
    setI(0);
    setPicked(null);
    setAnswers([]);
    setDone(false);
  };

  if (done) {
    const mistakes = questions.map((qq, k) => ({ qq, a: answers[k] })).filter((x) => x.a !== x.qq.answer);
    return (
      <div className="space-y-4">
        <div className={cn("rounded-xl p-4 ring-1 ring-inset", correct === questions.length ? "bg-safe/[0.07] ring-safe/25" : "bg-tint/[0.03] ring-line-strong")}>
          <Eyebrow>Knowledge check complete</Eyebrow>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-semibold text-fg">{correct}</span>
            <span className="text-fg-muted">/ {questions.length} correct</span>
          </div>
          <p className="mt-1 text-xs text-fg-subtle">Best: {Math.max(best, correct)} / {questions.length}</p>
        </div>
        {mistakes.length > 0 ? (
          <div>
            <Eyebrow className="mb-2">Review your mistakes</Eyebrow>
            <ul className="space-y-3">
              {mistakes.map(({ qq, a }) => (
                <li key={qq.id} className="rounded-xl bg-tint/[0.02] p-3 ring-1 ring-inset ring-line">
                  <p className="text-[13px] font-medium text-fg">{qq.prompt}</p>
                  <p className="mt-2 text-xs text-threat">Your answer: {qq.options[a]}</p>
                  <p className="mt-1 text-xs text-safe">Correct: {qq.options[qq.answer]}</p>
                  <p className="mt-2 text-xs leading-relaxed text-fg-muted">{qq.explanation}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-[13px] text-fg-muted">Perfect run. Every concept is solid.</p>
        )}
        <Button onClick={retry} className="w-full">
          <Icon name="restart" /> Try again
        </Button>
      </div>
    );
  }

  const answered = answers.length > i;
  const isRight = answered && answers[i] === q.answer;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Eyebrow>
          Question {i + 1} of {questions.length}
        </Eyebrow>
        <div className="flex gap-1">
          {questions.map((_, k) => (
            <span key={k} className={cn("h-1 w-5 rounded-full", k < answers.length ? (answers[k] === questions[k].answer ? "bg-safe" : "bg-threat") : k === i ? "bg-signal" : "bg-tint/10")} />
          ))}
        </div>
      </div>
      <p className="text-[15px] font-medium leading-snug text-fg">{q.prompt}</p>
      <div role="radiogroup" aria-label="Answers" className="grid gap-2">
        {q.options.map((o, k) => {
          const chosen = (answered ? answers[i] : picked) === k;
          const reveal = answered && (k === q.answer || chosen);
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={chosen}
              disabled={answered}
              onClick={() => setPicked(k)}
              className={cn(
                "flex items-start gap-3 rounded-xl px-3.5 py-3 text-left text-[13px] ring-1 ring-inset transition",
                reveal && k === q.answer
                  ? "bg-safe/[0.08] text-fg ring-safe/40"
                  : reveal && chosen
                    ? "bg-threat/[0.08] text-fg ring-threat/40"
                    : chosen
                      ? "bg-signal/[0.08] text-fg ring-signal/40"
                      : "bg-tint/[0.02] text-fg-muted ring-line hover:bg-tint/[0.04] hover:text-fg",
              )}
            >
              <span className="mt-px tabular-nums text-[11px] text-fg-subtle">{String.fromCharCode(65 + k)}</span>
              <span>{o}</span>
            </button>
          );
        })}
      </div>
      {answered && (
        <div className={cn("rounded-xl p-3 text-[13px] leading-relaxed ring-1 ring-inset", isRight ? "bg-safe/[0.06] ring-safe/20" : "bg-threat/[0.06] ring-threat/20")} aria-live="polite">
          <span className={cn("font-medium", isRight ? "text-safe" : "text-threat")}>{isRight ? "Correct." : "Not quite."}</span> <span className="text-fg-muted">{q.explanation}</span>
        </div>
      )}
      {!answered ? (
        <Button variant="primary" className="w-full" disabled={picked === null} onClick={submit}>
          Check answer
        </Button>
      ) : i < questions.length - 1 ? (
        <Button variant="primary" className="w-full" onClick={advance}>
          Next question <Icon name="arrow" />
        </Button>
      ) : (
        <Button variant="primary" className="w-full" onClick={() => setDone(true)}>
          See results <Icon name="arrow" />
        </Button>
      )}
    </div>
  );
}
