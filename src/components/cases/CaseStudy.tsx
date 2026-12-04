"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Scene from "@/components/three/Scene";
import { Timeline } from "@/components/lab/Timeline";
import { usePlayback } from "@/components/lab/usePlayback";
import { Button, Icon, Segmented, cn } from "@/components/ui";
import { CASES, getCase } from "@/lib/cases";
import { getScenario } from "@/scenarios/registry";

type Version = "happened" | "fixed";

export function CaseStudy({ id }: { id: string }) {
  const c = getCase(id)!;
  const mod = getScenario(c.scenarioId)!;
  const [version, setVersion] = useState<Version>("happened");

  const runs = useMemo(() => {
    const preset = mod.attackPresets.find((p) => p.id === c.preset)!;
    const base = { ...mod.vulnerable, ...(c.asHappened ?? {}), ...preset.values };
    return { happened: mod.run(base), fixed: mod.run({ ...base, ...c.fix }) };
  }, [mod, c]);

  const run = runs[version];
  const pb = usePlayback(run.steps, 0.8);
  const { restart } = pb;
  const step = run.steps[Math.min(pb.index, run.steps.length - 1)];
  const isLast = pb.index === run.steps.length - 1;

  useEffect(() => {
    restart(true);
  }, [version, restart]);

  const idx = CASES.findIndex((x) => x.id === c.id);
  const next = CASES[(idx + 1) % CASES.length];
  const breached = run.outcome.attackSucceeded;

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-3.5rem)]">
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row">
        {/* Case file */}
        <aside className="cl-card w-full shrink-0 overflow-y-auto rounded-2xl lg:w-[440px]">
          <div className="space-y-6 p-5">
            <div>
              <Link href="/cases" className="hidden items-center gap-1 text-xs font-semibold text-fg-subtle hover:text-fg lg:inline-flex">
                <Icon name="back" className="size-3.5" /> Real attacks
              </Link>
              <div className="mt-3 hidden lg:block tabular-nums text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">
                {c.year} · {c.org}
              </div>
              <h1 className="mt-1 hidden text-xl font-bold leading-snug text-fg lg:block">{c.title}</h1>
              <p className="mt-2 text-[14px] leading-relaxed text-fg-muted">{c.summary}</p>
            </div>

            <dl className="grid grid-cols-3 gap-2">
              {c.impact.map((s) => (
                <div key={s.label} className="rounded-xl bg-ink-850 px-3 py-2.5 ring-1 ring-inset ring-line">
                  <dt className="sr-only">{s.label}</dt>
                  <dd className="text-[15px] font-bold leading-tight text-fg">{s.value}</dd>
                  <dd className="mt-1 text-[11px] leading-snug text-fg-muted">{s.label}</dd>
                </div>
              ))}
            </dl>

            <section>
              <h2 className="text-[13px] font-bold text-fg">What happened, when</h2>
              <ol className="mt-3 space-y-3 border-l border-line pl-4">
                {c.timeline.map((e) => (
                  <li key={e.date + e.text} className="relative">
                    <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-threat ring-4 ring-ink-900" />
                    <div className="tabular-nums text-[11px] font-semibold text-fg-subtle">{e.date}</div>
                    <p className="text-[13px] leading-snug text-fg">{e.text}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section className="rounded-xl bg-signal/[0.05] p-4 ring-1 ring-inset ring-signal/20">
              <div className="flex items-center gap-2 text-xs font-bold text-signal">
                <Icon name="eye" className="size-3.5" /> How the replay maps to the real attack
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-fg">{c.modelNote}</p>
            </section>

            <section>
              <h2 className="text-[13px] font-bold text-fg">Lessons</h2>
              <ul className="mt-2 space-y-2">
                {c.lessons.map((l) => (
                  <li key={l} className="flex gap-2 text-[13px] leading-snug text-fg-muted">
                    <Icon name="check" className="mt-0.5 size-3.5 shrink-0 text-safe" />
                    {l}
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h2 className="text-[13px] font-bold text-fg">Sources</h2>
              <ul className="mt-2 space-y-1.5">
                {c.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noreferrer noopener" className="text-[13px] text-signal hover:underline">
                      {s.label} ↗
                    </a>
                  </li>
                ))}
              </ul>
            </section>

            <div className="flex flex-wrap gap-2 border-t border-line pt-5">
              <Button variant="primary" href={`/lab/${c.scenarioId}`}>
                Try it in the {mod.meta.title} lab
              </Button>
              <Button href={`/cases/${next.id}`}>
                Next case <Icon name="arrow" className="size-4" />
              </Button>
            </div>
          </div>
        </aside>

        {/* 3D replay */}
        <section className="cl-card order-first flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl lg:order-none lg:min-h-[460px]" aria-label="Attack replay">
          <div className="border-b border-line px-4 pb-3 pt-4 lg:hidden">
            <Link href="/cases" className="inline-flex items-center gap-1 text-xs font-semibold text-fg-subtle">
              <Icon name="back" className="size-3.5" /> Real attacks
            </Link>
            <div className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">
              {c.year} · {c.org}
            </div>
            <h1 className="mt-0.5 text-lg font-bold leading-snug text-fg">{c.title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-b border-line bg-ink-900 px-4 py-3">
            <Segmented
              label="Replay version"
              size="sm"
              value={version}
              onChange={setVersion}
              options={[
                { value: "happened" as const, label: "As it happened" },
                { value: "fixed" as const, label: "With the fix" },
              ]}
            />
            <span className="min-w-0 truncate text-xs text-fg-muted">
              {version === "happened" ? "The defenses as they were." : <>Added: <span className="font-semibold text-fg">{c.fixLabel}</span></>}
            </span>
          </div>
          <div className="relative h-[52vh] min-h-[340px] lg:h-auto lg:min-h-[320px] lg:flex-1">
            <Scene topology={mod.topology} state={step} ariaLabel={`3D replay: ${c.title}`} />
            {isLast && (
              <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center px-4">
                <div className={cn("cl-panel rounded-xl px-4 py-2.5 text-[13px] font-semibold", breached ? "text-threat" : "text-safe")}>
                  {breached ? "Breached: " : "Stopped: "}
                  <span className="font-normal text-fg">{run.outcome.headline}</span>
                </div>
              </div>
            )}
          </div>
          <div className="border-t border-line bg-ink-900 px-5 py-3.5">
            <div className="text-xs font-semibold text-fg-subtle">
              Step {pb.index + 1} of {run.steps.length}
            </div>
            <div className="mt-0.5 text-[15px] font-bold text-fg">{step.title}</div>
            <p className={cn("mt-1 text-[13.5px] leading-relaxed", step.skipped ? "text-fg-subtle" : "text-fg-muted")}>{step.narration}</p>
          </div>
          <Timeline steps={run.steps} pb={pb} />
        </section>
      </div>
    </div>
  );
}
