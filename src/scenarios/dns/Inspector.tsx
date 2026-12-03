"use client";

import type { InspectorProps } from "@/lib/sim/types";
import { Eyebrow, Pill, cn } from "@/components/ui";
import type { DnsData } from "./sim";

const certLabel: Record<DnsData["cert"], { text: string; tone: "safe" | "danger" | "warn" | "neutral" }> = {
  valid: { text: "valid · bank.example", tone: "safe" },
  invalid: { text: "invalid — connection refused", tone: "safe" },
  "attacker-valid": { text: "valid — but issued to the attacker", tone: "danger" },
  none: { text: "not checked (plain HTTP)", tone: "warn" },
};

export function DnsInspector({ run, stepIndex }: InspectorProps<DnsData>) {
  const d = run.data;
  return (
    <div className="space-y-3">
      <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
        <Eyebrow className="mb-2.5">DNS query</Eyebrow>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[12px]">
          <dt className="text-fg-subtle">question</dt>
          <dd className="text-fg">{d.query.name}</dd>
          <dt className="text-fg-subtle">resolver</dt>
          <dd className={cn(d.resolverUsed.startsWith("Rogue") ? "text-threat" : "text-fg-muted")}>{d.resolverUsed}</dd>
          {!d.usedHosts && (
            <>
              <dt className="text-fg-subtle">txid</dt>
              <dd className="text-fg-muted">{d.query.txid}</dd>
              <dt className="text-fg-subtle">src port</dt>
              <dd className={d.query.port.startsWith("53") ? "text-warn" : "text-fg-muted"}>{d.query.port}</dd>
            </>
          )}
        </dl>
      </section>

      {stepIndex >= 2 && !d.usedHosts && (
        <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
          <Eyebrow className="mb-2.5">Answers received</Eyebrow>
          <ul className="space-y-2">
            {d.answers.map((a, i) => (
              <li key={i} className={cn("rounded-lg px-2.5 py-2 ring-1 ring-inset", a.accepted ? (a.ip === "203.0.113.66" ? "bg-threat/[0.07] ring-threat/25" : "bg-safe/[0.06] ring-safe/20") : "bg-tint/[0.02] ring-line")}>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="truncate font-medium text-fg">{a.from}</span>
                  <Pill tone={a.accepted ? (a.ip === "203.0.113.66" ? "danger" : "safe") : "neutral"}>{a.accepted ? "accepted" : "dropped"}</Pill>
                </div>
                <div className="mt-1 grid grid-cols-3 gap-2 font-mono text-[11px] text-fg-muted">
                  <span className={a.ip === "203.0.113.66" ? "text-threat" : ""}>A {a.ip}</span>
                  <span className={a.txidMatch ? "" : "text-safe"}>{a.txidMatch ? "txid ✓" : "txid ✗"}</span>
                  <span className={a.signed === "valid" ? "text-safe" : a.signed === "unsigned-zone" ? "text-warn" : "text-threat"}>{a.signed === "valid" ? "RRSIG ✓" : a.signed === "unsigned-zone" ? "zone unsigned" : "no RRSIG"}</span>
                </div>
                <p className="mt-1 text-[11.5px] leading-snug text-fg-subtle">{a.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stepIndex >= 4 && (
        <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
          <Eyebrow className="mb-2.5">Connection</Eyebrow>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12.5px]">
            <dt className="text-fg-subtle">Connected to</dt>
            <dd className={cn("font-mono", d.finalIp === "203.0.113.66" ? "text-threat" : "text-fg")}>{d.finalIp}</dd>
            <dt className="text-fg-subtle">Certificate</dt>
            <dd>
              <Pill tone={certLabel[d.cert].tone}>{certLabel[d.cert].text}</Pill>
            </dd>
          </dl>
          <p className="mt-2 text-[11px] text-fg-subtle">Addresses use reserved documentation ranges (192.0.2.0/24, 203.0.113.0/24).</p>
        </section>
      )}
    </div>
  );
}
