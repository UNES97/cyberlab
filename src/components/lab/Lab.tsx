"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Config, ConfigValue, ControlDef, ScenarioModule, SimRun, SimStep } from "@/lib/sim/types";
import { evaluateDefense, type DefenseReport } from "@/lib/sim/defend";
import { getScenario } from "@/scenarios/registry";
import { emptyScenario, useHydrated, useProgress } from "@/lib/store/progress";
import Scene from "@/components/three/Scene";
import { STATE_COLOR } from "@/components/three/palette";
import { labHue } from "@/lib/sim/library";
import { Button, Dot, Icon, Pill, Segmented, cn, toneBg, toneText, type IconName } from "@/components/ui";
import { ControlField } from "./ControlField";
import { DefendPanel } from "./DefendPanel";
import { NodeInfo } from "./NodeInfo";
import { OutcomeCard, statusLabel, statusTone } from "./OutcomeCard";
import { QuizPanel } from "./QuizPanel";
import { Timeline } from "./Timeline";
import { usePlayback } from "./usePlayback";

export type LabMode = "observe" | "experiment" | "defend" | "compare" | "check";

const PATH: { value: LabMode; label: string; icon: IconName; hint: string }[] = [
  { value: "observe", label: "Watch", icon: "eye", hint: "Guided walkthrough" },
  { value: "experiment", label: "Explore", icon: "flask", hint: "Try attacks & defenses" },
  { value: "defend", label: "Defend", icon: "shield", hint: "Pass the mission" },
  { value: "check", label: "Quiz", icon: "quiz", hint: "Check your knowledge" },
];

function valueLabel(def: ControlDef, v: ConfigValue | undefined) {
  if (def.kind === "toggle") return v ? "On" : "Off";
  if (def.kind === "select") return def.options.find((o) => o.value === v)?.label ?? String(v);
  if (def.kind === "slider") return `${v}${def.unit ?? ""}`;
  return String(v);
}

function SectionTitle({ n, title, aside }: { n?: number; title: string; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        {n !== undefined && <span className="grid size-6 place-items-center rounded-full bg-signal text-[11px] font-bold text-on-signal">{n}</span>}
        <h2 className="text-[15px] font-bold text-fg">{title}</h2>
      </div>
      {aside}
    </div>
  );
}

function Disclosure({ title, count, children, defaultOpen }: { title: string; count?: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="group rounded-2xl bg-ink-850 ring-1 ring-inset ring-line" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13px] font-semibold text-fg">
        <span>{title}</span>
        <span className="flex items-center gap-2 text-xs font-medium text-fg-subtle">
          {count}
          <Icon name="next" className="size-3.5 transition-transform group-open:rotate-90" />
        </span>
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}

export function Lab({ id, initialMode }: { id: string; initialMode?: LabMode }) {
  const mod = getScenario(id) as ScenarioModule;
  const hydrated = useHydrated();
  const progress = useProgress((s) => s.scenarios[id]) ?? emptyScenario();
  const completeObserve = useProgress((s) => s.completeObserve);
  const recordExperiment = useProgress((s) => s.recordExperiment);
  const recordDefendAttempt = useProgress((s) => s.recordDefendAttempt);
  const recordQuiz = useProgress((s) => s.recordQuiz);

  const [mode, setMode] = useState<LabMode>(initialMode ?? "observe");
  const [observeSecured, setObserveSecured] = useState(false);
  const [expAttack, setExpAttack] = useState<Config>(() => ({ ...mod.observe.attack }));
  const [expDefense, setExpDefense] = useState<Config>(() => ({ ...mod.vulnerable }));
  const [defDefense, setDefDefense] = useState<Config>(() => ({ ...mod.defend.start }));
  const [report, setReport] = useState<{ r: DefenseReport; cfg: string } | null>(null);
  const [caseIdx, setCaseIdx] = useState(0);
  const [cmpAttack, setCmpAttack] = useState<Config>(() => ({ ...mod.observe.attack }));
  const [selected, setSelected] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [resetKey, setResetKey] = useState(0);
  const [listOpen, setListOpen] = useState(false);

  /* ---------------- runs ---------------- */
  const observeRun = useMemo(() => mod.run({ ...(observeSecured ? mod.secure : mod.vulnerable), ...mod.observe.attack }), [mod, observeSecured]);
  const expRun = useMemo(() => mod.run({ ...expDefense, ...expAttack }), [mod, expDefense, expAttack]);
  const stagingRun = useMemo(() => mod.run({ ...defDefense, ...(mod.defend.cases.find((c) => c.expect === "stop") ?? mod.defend.cases[0]).attack }), [mod, defDefense]);
  const cmpLeft = useMemo(() => mod.run({ ...mod.vulnerable, ...cmpAttack }), [mod, cmpAttack]);
  const cmpRight = useMemo(() => mod.run({ ...mod.secure, ...cmpAttack }), [mod, cmpAttack]);

  const run: SimRun =
    mode === "observe" || mode === "check"
      ? observeRun
      : mode === "experiment"
        ? expRun
        : mode === "defend"
          ? report
            ? report.r.results[Math.min(caseIdx, report.r.results.length - 1)].run
            : stagingRun
          : cmpLeft;

  const pb = usePlayback(run.steps, 0.8);
  const step: SimStep = run.steps[pb.index];
  const stage = mode === "defend" && !report;
  const isLast = pb.index === run.steps.length - 1;

  /* ---------------- transitions ---------------- */
  const reduced = useMemo(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const { restart } = pb;
  useEffect(() => {
    // Watch is paced by the learner; the other modes animate on their own.
    restart(!reduced && (mode === "experiment" || mode === "compare"));
    setSelected(null);
  }, [mode, restart, reduced]);
  useEffect(() => {
    if (mode === "observe") restart(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [observeSecured]);

  /* ---------------- progress tracking ---------------- */
  useEffect(() => {
    if (mode === "observe" && !observeSecured && isLast) completeObserve(id);
  }, [mode, observeSecured, isLast, completeObserve, id]);

  const touched = useRef(false);
  const expKey = JSON.stringify([expAttack, expDefense]);
  useEffect(() => {
    if (mode !== "experiment" || !touched.current) return;
    const t = setTimeout(() => recordExperiment(id, expRun.outcome.discoveries), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expKey, mode]);

  const setExp = (group: "attack" | "defense", k: string, v: ConfigValue) => {
    touched.current = true;
    if (group === "attack") setExpAttack((c) => ({ ...c, [k]: v }));
    else setExpDefense((c) => ({ ...c, [k]: v }));
  };

  const launch = useCallback(() => {
    const r = evaluateDefense(mod, defDefense, 0);
    recordDefendAttempt(id, r.passed);
    setReport({ r, cfg: JSON.stringify(defDefense) });
    const firstFail = r.results.findIndex((x) => !x.passed);
    setCaseIdx(firstFail >= 0 ? firstFail : r.results.findIndex((x) => x.case.expect === "stop"));
    restart(!reduced);
  }, [mod, defDefense, recordDefendAttempt, id, restart, reduced]);

  /* ---------------- keyboard ---------------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(t.tagName) || t.isContentEditable) return;
      if (e.key === " ") {
        e.preventDefault();
        pb.toggle();
      } else if (e.key === "ArrowRight") pb.next();
      else if (e.key === "ArrowLeft") pb.prev();
      else if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pb]);

  const selNode = selected ? mod.topology.nodes.find((n) => n.id === selected) : undefined;
  const Inspector = mod.Inspector;
  const attackControls = mod.controls.filter((c) => c.group === "attack");
  const defenseControls = mod.controls.filter((c) => c.group === "defense");
  const doneFor = (m: LabMode) =>
    hydrated && (m === "observe" ? progress.observed : m === "experiment" ? progress.discoveries.length > 0 : m === "defend" ? progress.defend.completed : m === "check" ? progress.quiz.attempts > 0 : false);

  /* ---------------- next-step action in the story bar ---------------- */
  const nextAction: { label: string; onClick: () => void } = !isLast
    ? { label: "Next step", onClick: pb.next }
    : mode === "observe"
      ? observeSecured
        ? { label: "Try it yourself", onClick: () => setMode("experiment") }
        : { label: "Now see it defended", onClick: () => setObserveSecured(true) }
      : mode === "defend" && report && caseIdx < report.r.results.length - 1
        ? {
            label: "Next attack run",
            onClick: () => {
              setCaseIdx(caseIdx + 1);
              restart(!reduced);
            },
          }
        : { label: "Replay", onClick: () => restart(true) };

  /* ---------------- stage pieces ---------------- */
  const sceneFor = (r: SimRun, compact?: boolean) => {
    const st = r.steps[Math.min(pb.index, r.steps.length - 1)];
    return (
      <Scene
        topology={mod.topology}
        state={stage ? { ...st, flows: [], callout: undefined } : st}
        selectedId={selected}
        onSelect={setSelected}
        showLabels={showLabels && !compact}
        resetKey={resetKey}
        ariaLabel={`3D view of ${mod.meta.title}: ${st.title}`}
      />
    );
  };

  const OutcomePill = ({ r }: { r: SimRun }) => (
    <div className="cl-panel flex w-fit max-w-full items-center gap-2 rounded-full px-3.5 py-2">
      <Dot tone={statusTone[r.outcome.status]} pulse={r.outcome.status === "compromised"} />
      <span className={cn("text-xs font-bold", toneText[statusTone[r.outcome.status]])}>{statusLabel[r.outcome.status]}</span>
      <span className="hidden truncate text-xs text-fg-muted sm:inline">· {r.outcome.headline}</span>
    </div>
  );

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-3.5rem)]">
      {/* ---------- Header: title + learning path ---------- */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 pb-1 pt-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/library" aria-label="Back to library" className="grid size-9 place-items-center rounded-xl text-fg-muted ring-1 ring-inset ring-line-strong hover:bg-ink-800 hover:text-fg">
            <Icon name="back" />
          </Link>
          <span className="grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold" style={{ color: labHue(mod.meta.id), background: `color-mix(in srgb, ${labHue(mod.meta.id)} 18%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${labHue(mod.meta.id)} 45%, transparent)` }}>{mod.meta.code}</span>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold leading-tight text-fg">{mod.meta.title}</h1>
            <div className="text-xs text-fg-muted">
              {mod.meta.level} · ~{mod.meta.minutes} min
            </div>
          </div>
        </div>

        <nav aria-label="Lab steps" className="-mx-1 ml-auto flex w-full items-center gap-1 overflow-x-auto px-1 py-1 sm:w-auto">
          {PATH.map((p, i) => {
            const active = mode === p.value;
            const done = doneFor(p.value);
            return (
              <div key={p.value} className="flex items-center">
                {i > 0 && <span className={cn("mx-1 h-px w-4 shrink-0 sm:w-6", done || active ? "bg-signal/50" : "bg-line-strong")} />}
                <button
                  type="button"
                  onClick={() => setMode(p.value)}
                  aria-current={active ? "step" : undefined}
                  title={p.hint}
                  className={cn(
                    "flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-[13px] font-semibold transition",
                    active ? "bg-ink-900 text-fg ring-1 ring-inset ring-line-strong" : "text-fg-muted hover:text-fg",
                  )}
                >
                  <span className={cn("grid size-6 place-items-center rounded-full text-[11px] font-bold", done ? "bg-safe text-white" : active ? "bg-signal text-on-signal" : "bg-ink-700 text-fg-muted")}>
                    {done ? <Icon name="check" className="size-3.5" /> : i + 1}
                  </span>
                  {p.label}
                </button>
              </div>
            );
          })}
          <span className="mx-2 h-6 w-px shrink-0 bg-line-strong" />
          <button
            type="button"
            onClick={() => setMode(mode === "compare" ? "experiment" : "compare")}
            aria-pressed={mode === "compare"}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition",
              mode === "compare" ? "bg-fg text-ink-950" : "text-fg-muted ring-1 ring-inset ring-line-strong hover:bg-ink-800 hover:text-fg",
            )}
          >
            <Icon name="split" className="size-4" /> Side by side
          </button>
        </nav>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row">
        {/* ---------- Stage ---------- */}
        <section className="cl-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl" aria-label="Simulation stage">
          <div className="relative h-[52vh] min-h-[360px] lg:h-auto lg:min-h-0 lg:flex-1">
            {mode === "compare" ? (
              <div className="absolute inset-0 grid grid-cols-1 grid-rows-2 gap-[2px] bg-ink-700 md:grid-cols-2 md:grid-rows-1">
                {[
                  { r: cmpLeft, title: "Vulnerable", tone: "danger" as const },
                  { r: cmpRight, title: "Defended", tone: "safe" as const },
                ].map(({ r, title, tone }) => (
                  <div key={title} className="relative bg-ink-800">
                    {sceneFor(r, true)}
                    <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-col gap-2">
                      <span className={cn("w-fit rounded-full px-3 py-1 text-xs font-bold text-white", tone === "danger" ? "bg-threat" : "bg-safe")}>{title}</span>
                      <OutcomePill r={r} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {sceneFor(run)}
                <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-col gap-2">
                  {mode === "observe" && (
                    <Segmented
                      label="Configuration"
                      className="cl-panel w-fit"
                      value={observeSecured ? "secure" : "vulnerable"}
                      onChange={(v) => setObserveSecured(v === "secure")}
                      options={[
                        { value: "vulnerable", label: <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-threat" />As deployed</span> },
                        { value: "secure", label: <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-safe" />With defenses</span> },
                      ]}
                    />
                  )}
                  {(mode === "experiment" || (mode === "defend" && report) || (mode === "observe" && isLast)) && <OutcomePill r={run} />}
                  {mode === "defend" && report && <span className="cl-panel w-fit rounded-full px-3 py-1.5 text-xs font-semibold text-fg">Attack run {caseIdx + 1}/{report.r.results.length} · {report.r.results[caseIdx].case.label}</span>}
                </div>
                {stage && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-16 z-10 flex justify-center px-4">
                    <div className="cl-panel max-w-md rounded-2xl px-5 py-3.5 text-center">
                      <div className="text-sm font-bold text-fg">Your system, as deployed</div>
                      <p className="mt-1 text-[13px] text-fg-muted">Components marked with a red badge are vulnerable. Choose defenses on the right, then launch the attack suite.</p>
                    </div>
                  </div>
                )}
              </>
            )}

            <AnimatePresence>
              {selNode && mode !== "compare" && (
                <NodeInfo key={selNode.id} node={selNode} state={step.nodeStates[selNode.id] ?? "idle"} note={step.nodeNotes?.[selNode.id]} onClose={() => setSelected(null)} currentLab={id} />
              )}
            </AnimatePresence>

            {/* Toolbar */}
            <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-full border border-line bg-ink-900 p-1">
              <div className="relative">
                <button type="button" onClick={() => setListOpen((v) => !v)} aria-expanded={listOpen} aria-label="List components" className="flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-fg-muted hover:bg-tint/[0.05] hover:text-fg">
                  <Icon name="layers" className="size-3.5" /> <span className="hidden sm:inline">Components</span>
                </button>
                {listOpen && (
                  <ul className="cl-panel absolute bottom-11 right-0 max-h-72 w-60 overflow-y-auto rounded-2xl p-1.5">
                    {mod.topology.nodes.map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(n.id);
                            setListOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-fg-muted hover:bg-tint/[0.05] hover:text-fg"
                        >
                          <span className="size-2 rounded-full" style={{ background: STATE_COLOR[step.nodeStates[n.id] ?? "idle"] }} />
                          {n.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button type="button" onClick={() => setShowLabels((v) => !v)} aria-pressed={showLabels} aria-label="Toggle labels" className={cn("grid size-8 place-items-center rounded-full hover:bg-tint/[0.05]", showLabels ? "text-fg" : "text-fg-subtle")}>
                <Icon name="tag" className="size-3.5" />
              </button>
              <button type="button" onClick={() => setResetKey((k) => k + 1)} aria-label="Reset camera" className="grid size-8 place-items-center rounded-full text-fg-muted hover:bg-tint/[0.05] hover:text-fg">
                <Icon name="focus" className="size-3.5" />
              </button>
            </div>
            <Legend />
          </div>

          {/* ---------- Story bar ---------- */}
          <div className="border-t border-line bg-ink-900 px-5 py-4" aria-live="polite">
            {mode === "compare" ? (
              <div className="grid gap-4 md:grid-cols-2">
                {[cmpLeft, cmpRight].map((r, i) => {
                  const st = r.steps[Math.min(pb.index, r.steps.length - 1)];
                  return (
                    <div key={i} className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white", i ? "bg-safe" : "bg-threat")}>{i ? "Defended" : "Vulnerable"}</span>
                        <span className="truncate text-sm font-bold text-fg">{st.title}</span>
                      </div>
                      <p className={cn("mt-1.5 line-clamp-3 text-[13.5px] leading-relaxed", st.skipped ? "text-fg-subtle" : "text-fg-muted")}>{st.narration}</p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-4 md:flex-row md:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <span className={cn("size-2 rounded-full", stage ? "bg-fg-subtle" : toneBg[step.tone])} />
                    <span className="text-xs font-semibold text-fg-subtle">{stage ? "Staging" : `Step ${pb.index + 1} of ${run.steps.length}`}</span>
                  </div>
                  <h2 className="mt-1 text-[17px] font-bold leading-snug text-fg">{stage ? "The attack suite is ready" : step.title}</h2>
                  <p className={cn("mt-1 text-[14px] leading-relaxed", step.skipped && !stage ? "text-fg-subtle" : "text-fg-muted")}>
                    {stage ? `You inherit the system exactly as deployed. ${mod.defend.cases.length} attack runs are queued against it.` : step.narration}
                  </p>
                  {mode === "observe" && step.insight && !step.skipped && (
                    <p className="mt-2.5 flex gap-2 rounded-xl bg-signal/[0.06] px-3 py-2 text-[13px] leading-relaxed text-fg">
                      <Icon name="bolt" className="mt-0.5 size-3.5 text-signal" />
                      <span>
                        <span className="font-semibold">Why it matters: </span>
                        {step.insight}
                      </span>
                    </p>
                  )}
                </div>
                {!stage && (
                  <div className="flex shrink-0 gap-2 md:pt-5">
                    <Button size="md" onClick={pb.prev} disabled={pb.index === 0} aria-label="Previous step">
                      <Icon name="prev" />
                    </Button>
                    <Button size="md" variant="primary" onClick={nextAction.onClick}>
                      {nextAction.label} <Icon name="arrow" className="size-4" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
          <Timeline steps={run.steps} pb={pb} disabled={stage} />
        </section>

        {/* ---------- Sidebar ---------- */}
        <aside className="cl-card w-full shrink-0 rounded-2xl lg:w-[420px] lg:overflow-y-auto xl:w-[460px]" aria-label={`${mode} panel`}>
          <div className="space-y-6 p-5">
            {mode === "observe" && (
              <>
                <section>
                  <SectionTitle title="About this lab" />
                  <p className="text-[13.5px] leading-relaxed text-fg-muted">{mod.observe.intro}</p>
                  <p className="mt-2 text-xs text-fg-subtle">Use Next step to move at your own pace, or press play on the timeline.</p>
                </section>
                {isLast && (
                  <motion.section initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                    <OutcomeCard outcome={run.outcome} />
                  </motion.section>
                )}
                <section>
                  <SectionTitle title="Behind the scenes" aside={<Pill tone="neutral">Step {pb.index + 1}</Pill>} />
                  <Inspector run={run} stepIndex={pb.index} config={{}} />
                </section>
                <Disclosure title="What you'll learn" count={`${mod.meta.objectives.length} goals`}>
                  <ul className="space-y-2">
                    {mod.meta.objectives.map((o) => (
                      <li key={o} className="flex gap-2 text-[13px] text-fg-muted">
                        <Icon name="check" className="mt-0.5 size-3.5 text-safe" /> {o}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {mod.meta.standards.map((s) => (
                      <Pill key={s} tone="neutral">{s}</Pill>
                    ))}
                  </div>
                </Disclosure>
              </>
            )}

            {mode === "experiment" && (
              <>
                <section>
                  <SectionTitle n={1} title="Pick an attack" />
                  <div className="grid grid-cols-2 gap-2">
                    {mod.attackPresets.map((p) => {
                      const active = Object.entries(p.values).every(([k, v]) => expAttack[k] === v);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            touched.current = true;
                            setExpAttack({ ...p.values });
                            restart(!reduced);
                          }}
                          className={cn(
                            "rounded-2xl px-3 py-2.5 text-left ring-1 ring-inset transition",
                            active ? "bg-threat/[0.05] ring-threat/40" : "bg-ink-900 ring-line hover:ring-line-strong",
                          )}
                        >
                          <span className={cn("block text-[13px] font-bold", active ? "text-threat" : "text-fg")}>{p.label}</span>
                          <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-fg-muted">{p.description}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3">
                    <Disclosure title="Fine-tune the attack">
                      <div className="-mx-3 divide-y divide-line">
                        {attackControls.map((c) => (
                          <ControlField key={c.key} def={c} value={expAttack[c.key]} onChange={(v) => setExp("attack", c.key, v)} />
                        ))}
                      </div>
                    </Disclosure>
                  </div>
                </section>

                <section>
                  <SectionTitle
                    n={2}
                    title="Choose defenses"
                    aside={
                      <div className="flex gap-1 text-xs font-semibold">
                        <button type="button" className="rounded-full px-2.5 py-1 text-fg-muted hover:bg-tint/[0.05]" onClick={() => { touched.current = true; setExpDefense({ ...mod.vulnerable }); }}>
                          None
                        </button>
                        <button type="button" className="rounded-full bg-safe/10 px-2.5 py-1 text-safe hover:bg-safe/15" onClick={() => { touched.current = true; setExpDefense({ ...mod.secure }); }}>
                          Recommended
                        </button>
                      </div>
                    }
                  />
                  <div className="-mx-3 divide-y divide-line">
                    {defenseControls.map((c) => (
                      <ControlField key={c.key} def={c} value={expDefense[c.key]} onChange={(v) => setExp("defense", c.key, v)} />
                    ))}
                  </div>
                </section>

                <section>
                  <SectionTitle n={3} title="See what happens" />
                  <OutcomeCard outcome={expRun.outcome} />
                  <div className="mt-3">
                    <Disclosure title="Behind the scenes" defaultOpen>
                      <Inspector run={run} stepIndex={pb.index} config={{ ...expDefense, ...expAttack }} />
                    </Disclosure>
                  </div>
                </section>

                <Disclosure title="Discoveries" count={`${hydrated ? progress.discoveries.length : 0} / ${mod.discoveries.length}`}>
                  <ul className="grid gap-1.5">
                    {mod.discoveries.map((d) => {
                      const found = hydrated && progress.discoveries.includes(d.key);
                      return (
                        <li key={d.key} className="flex items-start gap-2.5 py-1">
                          <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full", found ? "bg-safe text-white" : "bg-ink-700 text-fg-subtle")}>
                            {found ? <Icon name="check" className="size-2.5" /> : <span className="size-1 rounded-full bg-current" />}
                          </span>
                          <span>
                            <span className={cn("block text-[13px] font-medium", found ? "text-fg" : "text-fg-muted")}>{d.label}</span>
                            {!found && <span className="block text-[11.5px] text-fg-subtle">Hint: {d.hint}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </Disclosure>
                <Button className="w-full" variant="primary" onClick={() => setMode("defend")}>
                  Ready? Take the defense mission <Icon name="arrow" className="size-4" />
                </Button>
              </>
            )}

            {mode === "defend" && (
              <>
                <DefendPanel
                  mod={mod}
                  defense={defDefense}
                  setDefense={(k, v) => setDefDefense((c) => ({ ...c, [k]: v }))}
                  report={report?.r ?? null}
                  stale={!!report && report.cfg !== JSON.stringify(defDefense)}
                  onLaunch={launch}
                  onReset={() => setDefDefense({ ...mod.defend.start })}
                  selected={caseIdx}
                  onSelect={(i) => {
                    setCaseIdx(i);
                    restart(!reduced);
                  }}
                />
                {report && (
                  <Disclosure title="Selected run · behind the scenes">
                    <Inspector run={run} stepIndex={pb.index} config={defDefense} />
                  </Disclosure>
                )}
              </>
            )}

            {mode === "compare" && (
              <>
                <section>
                  <SectionTitle title="Same attack, two systems" />
                  <p className="text-[13.5px] leading-relaxed text-fg-muted">Both receive identical traffic, step for step. Pick an attack and watch where their behaviour diverges.</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {mod.attackPresets.map((p) => {
                      const active = Object.entries(p.values).every(([k, v]) => cmpAttack[k] === v);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setCmpAttack({ ...p.values });
                            restart(!reduced);
                          }}
                          className={cn("rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition", active ? "bg-threat text-white ring-threat" : "bg-ink-900 text-fg-muted ring-line-strong hover:text-fg")}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </section>
                <section className="overflow-hidden rounded-2xl ring-1 ring-inset ring-line">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="bg-ink-850 text-left text-[11px] text-fg-subtle">
                        <th className="px-3 py-2.5 font-semibold">Outcome</th>
                        <th className="px-3 py-2.5 font-semibold text-threat">Vulnerable</th>
                        <th className="px-3 py-2.5 font-semibold text-safe">Defended</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-t border-line">
                        <td className="px-3 py-2.5 text-fg-muted">Result</td>
                        <td className={cn("px-3 py-2.5 font-semibold", toneText[statusTone[cmpLeft.outcome.status]])}>{statusLabel[cmpLeft.outcome.status]}</td>
                        <td className={cn("px-3 py-2.5 font-semibold", toneText[statusTone[cmpRight.outcome.status]])}>{statusLabel[cmpRight.outcome.status]}</td>
                      </tr>
                      {cmpLeft.outcome.impacts.map((im, i) => {
                        const other = cmpRight.outcome.impacts.find((x) => x.label === im.label) ?? cmpRight.outcome.impacts[i];
                        return (
                          <tr key={im.label} className="border-t border-line">
                            <td className="px-3 py-2.5 text-fg-muted">{im.label}</td>
                            <td className={cn("max-w-[120px] truncate px-3 py-2.5", toneText[im.tone])} title={im.value}>{im.value}</td>
                            <td className={cn("max-w-[120px] truncate px-3 py-2.5", other ? toneText[other.tone] : "text-fg-subtle")} title={other?.value}>{other?.value ?? "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </section>
                <section>
                  <SectionTitle title="What changed" />
                  <ul className="space-y-1.5">
                    {defenseControls
                      .filter((c) => mod.vulnerable[c.key] !== mod.secure[c.key])
                      .map((c) => (
                        <li key={c.key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-xl bg-ink-850 px-3 py-2.5 text-xs ring-1 ring-inset ring-line">
                          <span className="font-medium text-fg">{c.label}</span>
                          <span className="tabular-nums">
                            <span className="text-threat">{valueLabel(c, mod.vulnerable[c.key])}</span>
                            <span className="text-fg-subtle"> → </span>
                            <span className="text-safe">{valueLabel(c, mod.secure[c.key])}</span>
                          </span>
                        </li>
                      ))}
                  </ul>
                </section>
              </>
            )}

            {mode === "check" && <QuizPanel key={id} questions={mod.quiz} best={hydrated ? progress.quiz.best : 0} onFinish={(c, t) => recordQuiz(id, c, t)} />}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Legend() {
  const items = [
    { c: "#0ea5e9", l: "Normal" },
    { c: "#6366f1", l: "Encrypted" },
    { c: "#f59e0b", l: "Suspicious" },
    { c: "#e11d48", l: "Attack" },
    { c: "#10b981", l: "Blocked" },
  ];
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden items-center gap-3 rounded-full border border-line bg-ink-900 px-3.5 py-2 md:flex" aria-hidden>
      {items.map((i) => (
        <span key={i.l} className="flex items-center gap-1.5 text-[11px] font-medium text-fg-muted">
          <span className="size-2 rounded-full" style={{ background: i.c }} />
          {i.l}
        </span>
      ))}
    </div>
  );
}
