"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import type { Config, ConfigValue, ScenarioModule } from "@/lib/sim/types";
import type { DefenseReport } from "@/lib/sim/defend";
import { Button, Eyebrow, Icon, Pill, cn } from "@/components/ui";
import { ControlField } from "./ControlField";

interface Props {
  mod: ScenarioModule;
  defense: Config;
  setDefense: (k: string, v: ConfigValue) => void;
  report: DefenseReport | null;
  stale: boolean;
  onLaunch: () => void;
  onReset: () => void;
  selected: number;
  onSelect: (i: number) => void;
}

export function DefendPanel({ mod, defense, setDefense, report, stale, onLaunch, onReset, selected, onSelect }: Props) {
  const d = mod.defend;
  const defenseControls = mod.controls.filter((c) => c.group === "defense");
  const held = report ? report.results.filter((r) => r.passed).length : 0;
  const resultsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (report) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [report]);

  return (
    <div className="space-y-5">
      <section>
        <div className="flex items-center justify-between">
          <Eyebrow>Mission brief</Eyebrow>
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">{d.brief}</p>
        <div className="mt-3 flex gap-2.5 rounded-xl bg-signal/[0.06] p-3 ring-1 ring-inset ring-signal/20">
          <Icon name="target" className="mt-0.5 text-signal" />
          <p className="text-[13px] leading-relaxed text-fg">{d.objective}</p>
        </div>
      </section>

      <section>
        <div className="mb-1 flex items-center justify-between">
          <Eyebrow>Your configuration</Eyebrow>
          <button type="button" onClick={onReset} className="text-xs text-fg-subtle hover:text-fg">
            Reset to inherited
          </button>
        </div>
        <div className="-mx-3 divide-y divide-line">
          {defenseControls.map((c) => (
            <ControlField key={c.key} def={c} value={defense[c.key]} onChange={(v) => setDefense(c.key, v)} />
          ))}
        </div>
      </section>

      <Button variant="primary" size="lg" className="w-full" onClick={onLaunch}>
        <Icon name="bolt" />
        {report ? "Relaunch attack suite" : "Launch attack suite"}
        <span className="text-xs tabular-nums opacity-70">· {d.cases.length} runs</span>
      </Button>

      <div ref={resultsRef} className="scroll-mt-4" />
      <AnimatePresence mode="wait">
        {report && (
          <motion.section key={JSON.stringify(report.results.map((r) => r.passed))} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
            <div
              className={cn(
                "rounded-xl p-4 ring-1 ring-inset",
                report.passed ? "bg-safe/[0.07] ring-safe/25" : "bg-threat/[0.07] ring-threat/25",
              )}
            >
              {stale && <p className="mb-2 text-[11px] text-warn">Configuration changed since this run — relaunch to re-test.</p>}
              <div className="flex items-baseline justify-between">
                <div className={cn("text-[15px] font-semibold", report.passed ? "text-safe" : "text-threat")}>
                  {report.passed ? "Mission passed" : "Mission failed"}
                </div>
                <div className="text-sm tabular-nums text-fg">
                  {held}/{report.results.length} held
                </div>
              </div>
              {report.passed ? (
                <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">
                  Every attack was stopped and real users were still served.{" "}
                  {report.adjustments.some((x) => x.delta < 0) ? "Check the review below for weaknesses that remain." : "Nice — a solid, layered configuration."}
                </p>
              ) : (
                <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">Select a failed run to watch exactly how the attack got through, adjust your controls and relaunch.</p>
              )}
            </div>

            {report.constraints.map((c) => (
              <div key={c.label} className="flex items-start gap-2.5 rounded-lg bg-tint/[0.02] px-3 py-2 ring-1 ring-inset ring-line">
                <Icon name={c.ok ? "check" : "x"} className={c.ok ? "text-safe" : "text-threat"} />
                <div>
                  <div className="text-[13px] text-fg">{c.label}</div>
                  <div className="text-xs text-fg-muted">{c.detail}</div>
                </div>
              </div>
            ))}

            <ul className="space-y-1.5" aria-label="Attack runs">
              {report.results.map((r, i) => (
                <li key={r.case.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(i)}
                    aria-pressed={selected === i}
                    className={cn(
                      "w-full rounded-lg px-3 py-2.5 text-left ring-1 ring-inset transition",
                      selected === i ? "bg-tint/[0.06] ring-signal/40" : "bg-tint/[0.02] ring-line hover:bg-tint/[0.04]",
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full", r.passed ? "bg-safe/15 text-safe" : "bg-threat/15 text-threat")}>
                        <Icon name={r.passed ? "check" : "x"} className="size-3" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] text-fg">{r.case.label}</span>
                      <span className="shrink-0 text-[11px] text-fg-subtle">{r.case.expect === "serve" ? "must work" : "must fail"}</span>
                    </div>
                    {(selected === i || !r.passed) && (
                      <p className="mt-1.5 pl-[30px] text-xs leading-relaxed text-fg-muted">
                        <span className={r.passed ? "text-safe" : "text-threat"}>{r.run.outcome.headline}.</span> {r.run.outcome.summary}
                      </p>
                    )}
                  </button>
                </li>
              ))}
            </ul>

            {report.adjustments.length > 0 && (
              <div>
                <Eyebrow className="mb-2">Review</Eyebrow>
                <ul className="space-y-2">
                  {report.adjustments.map((a) => (
                    <li key={a.label} className="flex gap-2.5 text-xs leading-relaxed">
                      <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", a.delta < 0 ? "bg-warn" : "bg-safe")} />
                      <span>
                        <span className="font-medium text-fg">{a.label}.</span> <span className="text-fg-muted">{a.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "warn" | "safe" }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-fg-muted">{label}</span>
      <span className={cn("tabular-nums", tone === "warn" ? "text-warn" : tone === "safe" ? "text-safe" : "text-fg")}>{value}</span>
    </div>
  );
}
