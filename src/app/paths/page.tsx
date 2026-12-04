"use client";

import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Button, Eyebrow, Icon, Pill, cn } from "@/components/ui";
import { LIBRARY } from "@/lib/sim/library";
import type { Level } from "@/lib/sim/types";

const PATHS: { id: string; title: string; level: Level; summary: string; labs: string[] }[] = [
  { id: "foundations", title: "Foundations", level: "Beginner", summary: "How attackers abuse trust in input and in the network — and the core controls that stop them.", labs: ["sql-injection", "mitm", "credentials", "phishing"] },
  { id: "web", title: "Web Application Defender", level: "Intermediate", summary: "Injection, script execution and forged requests: the bugs that live in application code.", labs: ["sql-injection", "xss", "csrf", "api"] },
  { id: "network", title: "Network & Availability", level: "Intermediate", summary: "Keep services reachable and conversations private under hostile network conditions.", labs: ["mitm", "ddos", "dns"] },
  { id: "ir", title: "Incident Responder", level: "Expert", summary: "Detect, contain and recover from a full intrusion in a sandboxed estate.", labs: ["ddos", "ransomware"] },
];

const OWASP: { code: string; name: string; labs: string[] }[] = [
  { code: "A01", name: "Broken Access Control", labs: ["csrf", "api"] },
  { code: "A02", name: "Security Misconfiguration", labs: ["sql-injection", "mitm"] },
  { code: "A03", name: "Software Supply Chain Failures", labs: [] },
  { code: "A04", name: "Cryptographic Failures", labs: ["mitm"] },
  { code: "A05", name: "Injection", labs: ["sql-injection", "xss"] },
  { code: "A06", name: "Insecure Design", labs: ["ddos"] },
  { code: "A07", name: "Authentication Failures", labs: ["credentials"] },
  { code: "A08", name: "Software or Data Integrity Failures", labs: [] },
  { code: "A09", name: "Security Logging & Alerting Failures", labs: ["sql-injection"] },
  { code: "A10", name: "Mishandling of Exceptional Conditions", labs: ["sql-injection"] },
];

export default function PathsPage() {

  return (
    <main>
      <div className="mx-auto max-w-[1200px] px-6 pb-20 pt-12">
        <PageHeader eyebrow="Learning Paths" title="Structured routes from first principles to incident response.">
          Paths sequence the labs so each one builds on the last. Follow one, or jump into any lab you like — there is nothing to sign up for.
        </PageHeader>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {PATHS.map((path) => {
            const entries = path.labs.map((id) => LIBRARY.find((l) => l.id === id)!).filter(Boolean);
            const playable = entries.filter((e) => e.available);
            const next = playable[0];
            const minutes = playable.reduce((a, e) => a + e.minutes, 0);
            return (
              <section key={path.id} className="rounded-2xl bg-ink-900/50 p-6 ring-1 ring-inset ring-line" aria-labelledby={`path-${path.id}`}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <Pill tone="neutral">{path.level}</Pill>
                    <h2 id={`path-${path.id}`} className="mt-3 text-xl font-semibold text-fg">{path.title}</h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{path.summary}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-2xl font-bold text-fg">{playable.length}</div>
                    <div className="text-[11px] text-fg-subtle">labs · ~{minutes} min</div>
                  </div>
                </div>
                <ol className="mt-5 space-y-0">
                  {entries.map((e, i) => {
                    const content = (
                      <div className="flex items-center gap-3 py-2.5">
                        <span className={cn("grid size-7 shrink-0 place-items-center rounded-full tabular-nums text-[11px] ring-1 ring-inset", e.available ? "bg-signal/10 text-signal ring-signal/25" : "bg-tint/[0.03] text-fg-subtle ring-line")}>
                          {i + 1}
                        </span>
                        <span className={cn("flex-1 text-sm", e.available ? "text-fg" : "text-fg-subtle")}>{e.title}</span>
                        {e.available ? <span className="text-xs text-fg-muted">~{e.minutes} min</span> : <span className="text-[11px] text-fg-subtle">In development</span>}
                      </div>
                    );
                    return <li key={e.id} className="border-t border-line first:border-t-0">{e.available ? <Link href={`/lab/${e.id}`} className="block hover:bg-tint/[0.02]">{content}</Link> : content}</li>;
                  })}
                </ol>
                {next ? (
                  <Button href={`/lab/${next.id}`} variant="primary" size="sm" className="mt-4">
                    Start with {next.title} <Icon name="arrow" className="size-3.5" />
                  </Button>
                ) : (
                  <p className="mt-4 text-xs text-fg-subtle">Labs in this path are still in development.</p>
                )}
              </section>
            );
          })}
        </div>

        <section className="mt-16" aria-labelledby="owasp">
          <Eyebrow>OWASP Top 10 · 2025</Eyebrow>
          <h2 id="owasp" className="mt-2 text-2xl font-semibold text-fg">Where each risk is practised</h2>
          <div className="mt-6 overflow-hidden rounded-2xl ring-1 ring-inset ring-line">
            <table className="w-full text-sm">
              <tbody>
                {OWASP.map((o) => {
                  const labs = o.labs.map((id) => LIBRARY.find((l) => l.id === id)!);
                  return (
                    <tr key={o.code} className="border-t border-line first:border-t-0">
                      <td className="w-16 px-4 py-3 tabular-nums text-xs text-signal">{o.code}</td>
                      <td className="px-4 py-3 text-fg">{o.name}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {labs.length === 0 && <span className="text-xs text-fg-subtle">Planned</span>}
                          {labs.map((l) =>
                            l.available ? (
                              <Link key={l.id} href={`/lab/${l.id}`} className="rounded-lg bg-signal/10 px-2 py-0.5 text-xs text-signal ring-1 ring-inset ring-signal/25 hover:bg-signal/20">{l.title}</Link>
                            ) : (
                              <span key={l.id} className="rounded-lg bg-tint/[0.03] px-2 py-0.5 text-xs text-fg-subtle ring-1 ring-inset ring-line">{l.title}</span>
                            ),
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

      </div>
      <SiteFooter />
    </main>
  );
}
