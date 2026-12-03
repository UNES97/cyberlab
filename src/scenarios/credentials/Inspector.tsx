"use client";

import type { ReactNode } from "react";
import type { InspectorProps } from "@/lib/sim/types";
import { Eyebrow, Pill, cn } from "@/components/ui";
import {
  HASHES,
  PASSWORDS,
  SOURCES,
  VICTIM,
  crackSeconds,
  fmtBig,
  fmtDuration,
  CRACK_WINDOW_S,
  type Effective,
  type Hashing,
} from "./model";
import { techName, type CredData } from "./sim";

function Block({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <Eyebrow>{title}</Eyebrow>
        {right}
      </div>
      {children}
    </section>
  );
}

function Row({ label, value, tone, pending }: { label: string; value: ReactNode; tone?: "danger" | "safe" | "warn" | "muted"; pending?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line py-1.5 text-xs first:border-t-0 first:pt-0">
      <span className="text-fg-muted">{label}</span>
      <span
        className={cn(
          "text-right font-mono text-[12px] tabular-nums",
          pending ? "text-fg-subtle" : tone === "danger" ? "text-threat" : tone === "safe" ? "text-safe" : tone === "warn" ? "text-warn" : tone === "muted" ? "text-fg-subtle" : "text-fg",
        )}
      >
        {pending ? "—" : value}
      </span>
    </div>
  );
}

/** Log-scale bar so 5 and 10¹⁵ can share one axis. */
function LogBar({ label, value, max, tone }: { label: string; value: number | null; max: number; tone: "danger" | "safe" | "info" }) {
  const w = value === null ? 0 : Math.max(2, (Math.log10(value + 1) / Math.log10(max + 1)) * 100);
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-xs">
      <span className="text-fg-muted">{label}</span>
      <span className="font-mono text-[12px] tabular-nums text-fg">{value === null ? "not on list" : fmtBig(value)}</span>
      <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-tint/[0.05]">
        <div
          className={cn("h-full rounded-full transition-[width] duration-500", tone === "danger" ? "bg-threat/70" : tone === "safe" ? "bg-safe/70" : "bg-signal/60")}
          style={{ width: `${Math.min(100, w)}%` }}
        />
      </div>
    </div>
  );
}

const ROWS: Effective[] = ["common", "reused", "passphrase", "strong"];
const COLS: Hashing[] = ["plaintext", "sha256", "argon2id"];
const colShort: Record<Hashing, string> = { plaintext: "Plain", sha256: "SHA-256", argon2id: "Argon2id" };

function CrackTable({ eff, hashing }: { eff: Effective; hashing: Hashing }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[11px]">
        <thead>
          <tr className="text-fg-subtle">
            <th className="pb-1.5 pr-2 font-normal">Password</th>
            {COLS.map((c) => (
              <th key={c} className={cn("pb-1.5 pr-1 font-normal", c === hashing && "text-fg")}>
                {colShort[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r} className={cn("border-t border-line", r === eff && "bg-signal/[0.06]")}>
              <td className="py-1.5 pr-2">
                <div className={cn("font-mono text-[11.5px]", r === eff ? "text-fg" : "text-fg-muted")}>{PASSWORDS[r].sample.length > 18 ? PASSWORDS[r].label : PASSWORDS[r].sample}</div>
              </td>
              {COLS.map((c) => {
                const t = crackSeconds(r, c);
                const falls = t <= CRACK_WINDOW_S;
                const here = r === eff && c === hashing;
                return (
                  <td key={c} className="py-1.5 pr-1 align-top">
                    <span
                      className={cn(
                        "font-mono text-[11px]",
                        falls ? "text-threat" : "text-safe",
                        here && "rounded px-1 ring-1 ring-inset",
                        here && (falls ? "bg-threat/10 ring-threat/30" : "bg-safe/10 ring-safe/30"),
                      )}
                    >
                      {fmtDuration(t)}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">
        8-GPU rig: ~{fmtBig(HASHES.sha256.rate)} SHA-256 guesses/s vs ~{fmtBig(HASHES.argon2id.rate)} Argon2id guesses/s. Red = falls within the attacker&apos;s 30-day budget.
      </p>
    </div>
  );
}

export function CredentialsInspector({ run, stepIndex }: InspectorProps<CredData>) {
  const { p, e, detections } = run.data;
  const final = stepIndex >= run.steps.length - 1;
  const c = e.counters;
  const stored =
    p.hashing === "plaintext" ? PASSWORDS[e.eff].sample : p.hashing === "sha256" ? "5e8f3c0b…a91d  (same for every user with this password)" : "$argon2id$v=19$m=19456,t=2,p=1$Qm9…$Jt7…";

  return (
    <div className="space-y-3">
      <Block title="Attack campaign" right={<Pill tone={e.takeover ? "danger" : stepIndex >= 2 && !e.pwKnown ? "safe" : "warn"}>{techName[p.technique]}</Pill>}>
        <div className="mb-2.5 rounded-lg bg-white px-2.5 py-2 font-mono text-[12px] shadow-sm ring-1 ring-inset ring-line">
          <span className="text-fg-subtle">target </span>
          <span className="text-fg">{VICTIM}</span>
          <div className="mt-0.5 text-fg-muted">
            <span className="text-fg-subtle">password </span>
            {PASSWORDS[e.eff].sample}
            {p.policy && p.password === "common" && <span className="ml-1.5 text-safe">(blocklist forced a change)</span>}
          </div>
        </div>
        {e.online ? (
          <div>
            <Row label="Source" value={SOURCES[p.source].label} />
            <Row label="Attempts launched" value={fmtBig(c.launched)} pending={stepIndex < 1} />
            <Row label="Stopped by per-IP limit" value={p.rateLimit ? fmtBig(c.blockedRate) : "not deployed"} tone={!p.rateLimit ? "muted" : c.blockedRate > 0 ? "safe" : "warn"} pending={stepIndex < 1} />
            <Row label="Stopped by bot detection" value={p.botDetection ? fmtBig(c.blockedBot) : "not deployed"} tone={!p.botDetection ? "muted" : c.blockedBot > 0 ? "safe" : "warn"} pending={stepIndex < 1} />
            <Row label="Refused by lockout" value={p.lockout === "off" ? "not deployed" : fmtBig(c.refusedLockout)} tone={p.lockout === "off" ? "muted" : c.refusedLockout > 0 ? "safe" : "warn"} pending={stepIndex < 2} />
            <Row label="Checked against j.rivera" value={fmtBig(c.onVictim)} pending={stepIndex < 2} />
            <Row label="Correct password found" value={e.found ? `yes · after ${fmtDuration(e.timeToFind ?? 0)}` : "no"} tone={e.found ? "danger" : "safe"} pending={stepIndex < 2} />
            <Row
              label="Second factor"
              value={e.mfaResult === "n/a" ? "not reached" : e.mfaResult === "none" ? "none asked" : e.mfaResult === "fatigue" ? "push approved (#9)" : `${p.mfa === "passkey" ? "passkey" : "TOTP"} · blocked`}
              tone={e.mfaResult === "n/a" ? "muted" : e.takeover ? "danger" : "safe"}
              pending={stepIndex < 3}
            />
          </div>
        ) : (
          <div>
            <Row label="Rows in the dump" value="5,000" pending={stepIndex < 1} />
            <Row label="Storage" value={HASHES[p.hashing].label} tone={p.hashing === "argon2id" ? "safe" : "danger"} pending={stepIndex < 1} />
            <Row label="Stored value" value={<span className="break-all">{stored}</span>} pending={stepIndex < 1} />
            <Row label="Cracking speed" value={p.hashing === "plaintext" ? "n/a" : `${fmtBig(HASHES[p.hashing].rate)} /s`} pending={stepIndex < 2} />
            <Row label="Time to crack j.rivera" value={fmtDuration(e.crackTime)} tone={e.cracked ? "danger" : "safe"} pending={stepIndex < 2} />
            <Row
              label="Replayed at sign-in"
              value={e.mfaResult === "n/a" ? "not reached" : e.takeover ? (e.mfaResult === "fatigue" ? "push approved" : "signed in") : "MFA blocked"}
              tone={e.mfaResult === "n/a" ? "muted" : e.takeover ? "danger" : "safe"}
              pending={stepIndex < 3}
            />
          </div>
        )}
      </Block>

      {e.online && stepIndex >= 2 && (
        <Block title="Guessing budget for j.rivera" right={<span className="font-mono text-[11px] text-fg-subtle">24 h</span>}>
          <div className="space-y-2.5">
            <LogBar label="Guesses the attacker needs" value={e.needed} max={1e16} tone="info" />
            <LogBar label="Guesses the defenses allow" value={e.allowed} max={1e16} tone={e.found ? "danger" : "safe"} />
          </div>
          <p className="mt-2.5 text-[11px] leading-relaxed text-fg-subtle">
            {p.technique === "brute"
              ? "Online guessing succeeds only when the allowed budget reaches the password's position in the attacker's list."
              : `${p.technique === "spray" ? "Spraying" : "Stuffing"} tries ${p.technique === "spray" ? "3 passwords" : "1 combo"} per account — it wins only if the password is on the list, whatever the lockout threshold.`}
          </p>
        </Block>
      )}

      {((!e.online && stepIndex >= 2) || (e.online && final)) && (
        <Block title={e.online ? "If the database ever leaks" : "Estimated time to crack"}>
          <CrackTable eff={e.eff} hashing={p.hashing} />
        </Block>
      )}

      {stepIndex >= 4 && (
        <Block title="SIEM" right={<Pill tone={detections.some((d) => d.tone === "safe") ? "safe" : "warn"}>{detections.some((d) => d.tone === "safe") ? "alerting" : "quiet"}</Pill>}>
          <ul className="space-y-1.5">
            {detections.map((d, i) => (
              <li key={i} className="flex gap-2 text-[12px] leading-snug">
                <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", d.tone === "safe" ? "bg-safe" : d.tone === "danger" ? "bg-threat" : "bg-warn")} />
                <span className="text-fg-muted">{d.text}</span>
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}
