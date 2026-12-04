import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { DocsNav, GlossarySearch } from "@/components/docs/DocsClient";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { STATE_COLOR, STATE_LABEL, PACKET_COLOR } from "@/components/three/palette";
import { Icon, Pill } from "@/components/ui";
import type { ControlDef, NodeVisualState } from "@/lib/sim/types";
import { SCENARIOS } from "@/scenarios/registry";

export const metadata: Metadata = { title: "Documentation" };

const SECTIONS = [
  { id: "introduction", label: "Introduction" },
  { id: "lab-flow", label: "How a lab works" },
  { id: "3d-view", label: "Using the 3D view" },
  { id: "reading-the-scene", label: "Reading the scene" },
  { id: "defense-missions", label: "Defense missions" },
  { id: "simulation-model", label: "Simulation model & safety" },
  { id: "lab-reference", label: "Lab reference" },
  { id: "glossary", label: "Glossary" },
  { id: "faq", label: "FAQ" },
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-line pt-10 first:border-t-0 first:pt-0">
      <h2 className="text-xl font-semibold tracking-tight text-fg">
        <a href={`#${id}`} className="hover:text-signal">
          {title}
        </a>
      </h2>
      <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-fg-muted">{children}</div>
    </section>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-line-strong bg-ink-900 px-1.5 py-0.5 tabular-nums text-[12px] text-fg">{children}</kbd>;
}

function describe(c: ControlDef) {
  if (c.kind === "select") return c.options.map((o) => o.label).join(" · ");
  if (c.kind === "slider") return `${c.min}–${c.max}${c.unit ?? ""}`;
  if (c.kind === "text") return "Free text";
  return "On / Off";
}

const MODES: { name: string; icon: "eye" | "flask" | "shield" | "quiz" | "split"; text: string }[] = [
  { name: "Watch", icon: "eye", text: "A guided walkthrough of the attack, one step at a time. Use Next step to move at your own pace, and switch between “As deployed” and “With defenses” to see both outcomes." },
  { name: "Explore", icon: "flask", text: "Your sandbox. Pick an attack, turn defenses on and off, and the simulation re-runs instantly. The outcome card and the 3D scene update as you change things." },
  { name: "Defend", icon: "shield", text: "A puzzle. You inherit the vulnerable system, choose controls, then launch an attack suite. Every attack gets a verdict and an explanation." },
  { name: "Quiz", icon: "quiz", text: "Five questions per lab with an explanation for every answer, right or wrong." },
  { name: "Side by side", icon: "split", text: "The same attack against a vulnerable and a defended system, synchronised step by step, with a table of what changed." },
];

const STATES: NodeVisualState[] = ["active", "vulnerable", "compromised", "protected", "blocking", "overloaded", "degraded", "disabled"];

export default function DocsPage() {
  return (
    <main>
      <div className="mx-auto grid max-w-[1200px] gap-12 px-6 pb-20 pt-12 lg:grid-cols-[200px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <DocsNav sections={SECTIONS} />
        </aside>

        <article className="min-w-0 max-w-3xl space-y-10">
          <header>
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">Documentation</div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg sm:text-4xl">Using CYBERLAB</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-fg-muted">Everything you need to get the most out of the labs: how they work, how to read the 3D scenes, and a reference for every attack and defense.</p>
          </header>

          <Section id="introduction" title="Introduction">
            <p>
              CYBERLAB is a free cybersecurity playground. Each lab drops you into a small, simulated system — a login service, an online shop, a bank, an office network — and lets you watch an attack unfold, change the system&apos;s defenses, and see immediately how the outcome changes.
            </p>
            <p>There is no account and nothing to install. Open any lab from the <Link href="/library" className="text-signal hover:underline">Attack Library</Link> and start; follow a <Link href="/paths" className="text-signal hover:underline">Learning Path</Link> if you want a suggested order, or see how real incidents unfolded in <Link href="/cases" className="text-signal hover:underline">Real Attacks</Link>.</p>
          </Section>

          <Section id="lab-flow" title="How a lab works">
            <p>Every lab has the same structure, shown as numbered steps at the top of the page. You can jump to any step at any time.</p>
            <ul className="divide-y divide-line rounded-xl border border-line bg-ink-900">
              {MODES.map((m) => (
                <li key={m.name} className="flex gap-4 px-4 py-3.5">
                  <Icon name={m.icon} className="mt-0.5 size-5 text-fg" />
                  <div>
                    <div className="text-sm font-semibold text-fg">{m.name}</div>
                    <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">{m.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p>The <strong className="font-semibold text-fg">story bar</strong> under the scene explains the current step, and the <strong className="font-semibold text-fg">Behind the scenes</strong> panel shows the technical detail: the request, the query, the headers, the decision each control made.</p>
          </Section>

          <Section id="3d-view" title="Using the 3D view">
            <div className="overflow-hidden rounded-xl border border-line bg-ink-900">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-line">
                  {[
                    ["Rotate", "Drag with the left mouse button (one finger on touch)"],
                    ["Zoom", "Scroll wheel or pinch"],
                    ["Pan", "Drag with the right mouse button (two fingers on touch)"],
                    ["Inspect a component", "Click it, or use the Components menu in the scene toolbar"],
                    ["Reset the camera", "Focus button in the scene toolbar"],
                    ["Hide labels", "Tag button in the scene toolbar"],
                  ].map(([a, b]) => (
                    <tr key={a}>
                      <td className="w-48 px-4 py-2.5 font-medium text-fg">{a}</td>
                      <td className="px-4 py-2.5 text-fg-muted">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Keyboard: <Kbd>Space</Kbd> play or pause the timeline, <Kbd>←</Kbd> <Kbd>→</Kbd> previous / next step, <Kbd>Esc</Kbd> close the component panel.
            </p>
          </Section>

          <Section id="reading-the-scene" title="Reading the scene">
            <p>Moving dots are network traffic. Their colour tells you what kind of traffic it is:</p>
            <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl border border-line bg-ink-900 px-4 py-3 text-sm">
              {[
                ["normal", "Normal"],
                ["encrypted", "Encrypted (TLS)"],
                ["suspicious", "Suspicious"],
                ["attack", "Attack"],
              ].map(([k, l]) => (
                <span key={k} className="flex items-center gap-2 text-fg">
                  <span className="size-2.5 rounded-full" style={{ background: PACKET_COLOR[k as keyof typeof PACKET_COLOR] }} /> {l}
                </span>
              ))}
              <span className="flex items-center gap-2 text-fg">
                <span className="size-2.5 rounded-full bg-[#10b981]" /> Blocked by a defense (burst)
              </span>
            </div>
            <p>Each component sits on a tile whose coloured rim shows its state. Attacked components also get a red <strong className="font-semibold text-fg">!</strong> badge, protected ones a green check. A translucent, greyed-out component is a defense that is not deployed.</p>
            <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
              {STATES.map((s) => (
                <div key={s} className="flex items-center gap-3 bg-ink-900 px-4 py-2.5 text-sm">
                  <span className="size-3 rounded-full" style={{ background: STATE_COLOR[s] }} />
                  <span className="text-fg">{STATE_LABEL[s]}</span>
                </div>
              ))}
            </div>
          </Section>

          <Section id="defense-missions" title="Defense missions">
            <p>In Defend mode you inherit the system exactly as deployed. Choose your controls, then launch the attack suite. Each run is one of two kinds:</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong className="font-semibold text-fg">Must fail</strong> — an attack. It passes if the attack does not succeed.</li>
              <li><strong className="font-semibold text-fg">Must work</strong> — legitimate use. It passes if real users still get the service. Over-blocking fails these.</li>
            </ul>
            <p>Some missions add constraints, such as a budget. The mission passes when every run and constraint passes. The review underneath points out weaknesses that remain even in a passing configuration. Click any run to replay it in 3D and see exactly where it was stopped — or where it got through.</p>
          </Section>

          <Section id="simulation-model" title="Simulation model & safety">
            <p>Every lab is a deterministic model that runs entirely in your browser. The same configuration always produces the same result, step for step — which is what makes Side by side comparisons possible.</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>All companies, people, domains and data are fictional (<code className="font-mono text-[13px] text-fg">.test</code> and <code className="font-mono text-[13px] text-fg">.example</code> domains, documentation IP ranges).</li>
              <li>Nothing is sent to any network and nothing touches your files. Payloads are analysed as text, never executed.</li>
              <li>The models are simplified for teaching, but the cause and effect follows real behaviour: browser cookie rules, DNS validation, TLS and HSTS, rate limits, and so on.</li>
            </ul>
          </Section>

          <Section id="lab-reference" title="Lab reference">
            <p>Every lab, what you will learn, and every control you can change.</p>
            <div className="space-y-2">
              {SCENARIOS.map((m) => {
                const attack = m.controls.filter((c) => c.group === "attack");
                const defense = m.controls.filter((c) => c.group === "defense");
                return (
                  <details key={m.meta.id} id={`lab-${m.meta.id}`} className="group scroll-mt-20 rounded-xl border border-line bg-ink-900">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ink-800 text-xs font-semibold text-fg">{m.meta.code}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-fg">{m.meta.title}</span>
                        <span className="block truncate text-[13px] text-fg-muted">{m.meta.tagline}</span>
                      </span>
                      <Pill tone="neutral" className="hidden sm:inline-flex">{m.meta.level} · ~{m.meta.minutes} min</Pill>
                      <Icon name="next" className="size-4 text-fg-subtle transition-transform group-open:rotate-90" />
                    </summary>
                    <div className="space-y-5 border-t border-line px-4 py-4 text-sm">
                      <p className="leading-relaxed text-fg-muted">{m.meta.summary}</p>
                      <div>
                        <div className="text-[13px] font-semibold text-fg">You will learn to</div>
                        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-fg-muted">
                          {m.meta.objectives.map((o) => (
                            <li key={o}>{o}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="grid gap-5 md:grid-cols-2">
                        <div>
                          <div className="text-[13px] font-semibold text-fg">Attack variables</div>
                          <dl className="mt-1.5 space-y-2">
                            {attack.map((c) => (
                              <div key={c.key}>
                                <dt className="font-medium text-fg">{c.label}</dt>
                                <dd className="text-[13px] text-fg-muted">{describe(c)}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                        <div>
                          <div className="text-[13px] font-semibold text-fg">Defenses</div>
                          <dl className="mt-1.5 space-y-2">
                            {defense.map((c) => (
                              <div key={c.key}>
                                <dt className="font-medium text-fg">{c.label}</dt>
                                <dd className="text-[13px] text-fg-muted">{c.description}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                        <div className="flex flex-wrap gap-1.5">
                          {m.meta.standards.map((s) => (
                            <Pill key={s} tone="neutral">{s}</Pill>
                          ))}
                        </div>
                        <Link href={`/lab/${m.meta.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-signal hover:underline">
                          Open lab <Icon name="arrow" className="size-3.5" />
                        </Link>
                      </div>
                    </div>
                  </details>
                );
              })}
            </div>
          </Section>

          <Section id="glossary" title="Glossary">
            <GlossarySearch />
          </Section>

          <Section id="faq" title="FAQ">
            <dl className="space-y-5">
              {[
                ["Do I need an account?", "No. CYBERLAB has no accounts and stores nothing. Refreshing a page starts the lab fresh."],
                ["Can I break anything?", "No. Every attack runs against a fictional system inside your browser. Nothing is sent over the network."],
                ["Which lab should I start with?", "SQL Injection or Man-in-the-Middle are good first labs. The Learning Paths page suggests an order."],
                ["Why did my defense fail a “must work” run?", "Some controls block legitimate users too — for example hard account lockouts, strict per-IP rate limits, or pinning DNS records. Find the control that stops the attack without hurting real users."],
                ["The 3D view is slow on my device", "Close other heavy tabs, hide labels with the tag button, or use a browser with hardware acceleration enabled. The labs also work on tablets."],
              ].map(([q, a]) => (
                <div key={q}>
                  <dt className="font-semibold text-fg">{q}</dt>
                  <dd className="mt-1">{a}</dd>
                </div>
              ))}
            </dl>
          </Section>
        </article>
      </div>
      <SiteFooter />
    </main>
  );
}
