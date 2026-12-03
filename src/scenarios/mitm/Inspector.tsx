"use client";

import type { InspectorProps } from "@/lib/sim/types";
import { Eyebrow, Icon, Pill, cn } from "@/components/ui";
import type { Exposure, MitmData } from "./sim";

const stateLabel: Record<Exposure, { text: string; tone: "danger" | "safe" | "warn" | "neutral" }> = {
  exposed: { text: "exposed", tone: "danger" },
  protected: { text: "encrypted", tone: "safe" },
  metadata: { text: "metadata", tone: "warn" },
  "not-sent": { text: "never sent", tone: "neutral" },
};

const scramble = (s: string) =>
  s
    .split("")
    .map((c, i) => (c === " " ? " " : "▚▞▙▟▛▜"[(c.charCodeAt(0) + i) % 6]))
    .join("");

export function MitmInspector({ run, stepIndex }: InspectorProps<MitmData>) {
  const d = run.data;
  const final = stepIndex >= run.steps.length - 1;
  const revealUpTo = stepIndex >= 4 ? 4 : stepIndex >= 3 ? 2 : stepIndex >= 1 ? 1 : 0;
  const url = d.initialHttp ? "http://bank.example" : "https://bank.example";
  const browserLock = d.channel === "tls";
  const browserWarn = d.channel === "intercepted";

  return (
    <div className="space-y-3">
      <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
        <div className="mb-2.5 flex items-center justify-between">
          <Eyebrow>Victim&apos;s browser</Eyebrow>
          <Pill tone={browserLock ? "safe" : d.channel === "aborted" ? "neutral" : "danger"}>{d.channel === "aborted" ? "blocked" : browserLock ? "secure" : "not secure"}</Pill>
        </div>
        <div className="rounded-lg bg-white shadow-sm ring-1 ring-inset ring-line">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2 font-mono text-[12px]">
            <Icon name={browserLock ? "lock" : "unlock"} className={cn("size-3.5", browserLock ? "text-safe" : "text-threat")} />
            <span className={browserLock ? "text-fg" : "text-fg-muted"}>
              {d.channel === "stripped" ? "http://bank.example/login" : browserLock || browserWarn ? "https://bank.example/login" : `${url}/login`}
            </span>
            {browserWarn && <span className="ml-auto text-[11px] text-threat">Not secure</span>}
          </div>
          <div className="px-3 py-2.5 text-[13px]">
            {d.channel === "aborted" ? (
              <span className="text-warn">
                {d.hstsActive ? "Your connection is not private. bank.example uses HSTS — you can't visit it right now." : "Your connection is not private. (User chose “Back to safety”.)"}
              </span>
            ) : (
              <span className="text-fg-muted">Bank Example · Sign in → Account overview</span>
            )}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          <dt className="text-fg-muted">HTTPS</dt>
          <dd className={d.https ? "text-safe" : "text-threat"}>{d.https ? "Enabled + redirect" : "Not offered"}</dd>
          <dt className="text-fg-muted">HSTS for this visit</dt>
          <dd className={d.hstsActive ? "text-safe" : "text-warn"}>{d.hstsActive ? (d.hsts === "preload" ? "Active (preloaded)" : "Active (remembered)") : d.hsts === "header" && d.visit === "first" ? "Not yet known (first visit)" : "Inactive"}</dd>
          <dt className="text-fg-muted">Cookie Secure flag</dt>
          <dd className={d.secureCookie ? "text-safe" : "text-warn"}>{d.secureCookie ? "Set" : "Missing"}</dd>
        </dl>
      </section>

      <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
        <div className="mb-2.5 flex items-center justify-between">
          <Eyebrow>Attacker&apos;s capture</Eyebrow>
          <span className="font-mono text-[11px] text-fg-subtle">{d.tamper ? "can modify traffic" : "read-only metadata"}</span>
        </div>
        <ul className="space-y-2">
          {d.exposure.map((e, i) => {
            const visible = i < revealUpTo || final;
            const st = stateLabel[e.state];
            return (
              <li key={e.key} className={cn("rounded-lg px-2.5 py-2 ring-1 ring-inset transition-opacity", visible ? "opacity-100" : "opacity-35", e.state === "exposed" ? "bg-threat/[0.07] ring-threat/20" : "bg-tint/[0.02] ring-line")}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-fg-muted">{e.label}</span>
                  {visible ? <Pill tone={st.tone}>{st.text}</Pill> : <span className="text-[11px] text-fg-subtle">pending</span>}
                </div>
                <div className={cn("mt-1 truncate font-mono text-[12px]", !visible ? "text-fg-subtle" : e.state === "exposed" ? "text-threat" : e.state === "metadata" ? "text-warn" : "text-fg-subtle")}>
                  {!visible ? "—" : e.state === "exposed" || e.state === "metadata" ? e.value : e.state === "protected" ? scramble(e.value) : "∅"}
                </div>
              </li>
            );
          })}
        </ul>
        {final && (
          <p className="mt-3 text-[11px] leading-relaxed text-fg-subtle">
            The site name leaks through DNS and the TLS SNI field even with HTTPS. Encrypted DNS and Encrypted Client Hello reduce that metadata.
          </p>
        )}
      </section>
    </div>
  );
}
