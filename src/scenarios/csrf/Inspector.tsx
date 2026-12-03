"use client";

import type { ReactNode } from "react";
import type { InspectorProps } from "@/lib/sim/types";
import { cn, Eyebrow, Pill } from "@/components/ui";
import { ATTACK_AMOUNT, BALANCE, LEGIT_AMOUNT, SESSION, SNIPPETS, TOKEN, WWW_ORIGIN, type CheckStatus, type CsrfData, type RequestType, type SameSite } from "./sim";

function Block({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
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

const ROWS: { type: RequestType | "sub"; label: string; sent: Record<SameSite, boolean> }[] = [
  { type: "same-site", label: "Same site (www → api)", sent: { none: true, lax: true, strict: true } },
  { type: "top-get", label: "Cross-site link / redirect (GET)", sent: { none: true, lax: true, strict: false } },
  { type: "top-post", label: "Cross-site form POST", sent: { none: true, lax: false, strict: false } },
  { type: "sub", label: "Cross-site <img> / fetch()", sent: { none: true, lax: false, strict: false } },
];

const statusPill: Record<CheckStatus, { text: string; tone: "safe" | "danger" | "neutral" | "warn" }> = {
  pass: { text: "pass", tone: "safe" },
  fail: { text: "rejected", tone: "danger" },
  off: { text: "not enabled", tone: "neutral" },
  "n/a": { text: "n/a", tone: "neutral" },
  "not-reached": { text: "not reached", tone: "neutral" },
};

const eur = (n: number) => `€${n.toLocaleString("en-US")}`;

export function CsrfInspector({ run, stepIndex }: InspectorProps<CsrfData>) {
  const d = run.data;
  const reached = (id: string) => {
    const idx = run.steps.findIndex((s) => s.id === id);
    return idx >= 0 && idx <= stepIndex && !run.steps[idx]?.skipped;
  };
  const final = stepIndex >= run.steps.length - 1;
  const rowType = d.requestType === "subresource" || d.requestType === "cors" ? "sub" : d.requestType;
  const cookieAttrs = `${SESSION}; Domain=northwind-bank.test; Secure; HttpOnly; ${d.sameSite === "none" ? "SameSite=None" : d.sameSite === "lax" ? "SameSite=Lax" : "SameSite=Strict"}`;
  const pageOrigin = d.attack ? "https://evil.example" : d.technique === "legit" ? WWW_ORIGIN : "https://mail.example";
  // A legitimate rent payment carries a matching CSRF token; the forged ones don't (unless leaked through CORS).
  const tokenSent = d.technique === "legit" ? d.csrfToken : d.tokenLeaked;

  return (
    <div className="space-y-3">
      <Block title="Session cookie" right={<Pill tone={!d.loggedIn ? "neutral" : d.sameSite === "none" ? "warn" : "safe"}>{d.loggedIn ? `SameSite=${d.sameSite === "none" ? "None" : d.sameSite === "lax" ? "Lax" : "Strict"}` : "not signed in"}</Pill>}>
        <p className="break-all font-mono text-[11.5px] leading-5 text-fg-muted">
          <span className="text-fg">Set-Cookie:</span> {d.loggedIn ? cookieAttrs : "—"}
        </p>
        <table className="mt-2.5 w-full text-[11.5px]">
          <thead>
            <tr className="text-left text-fg-subtle">
              <th className="pb-1 font-normal">Request</th>
              {(["none", "lax", "strict"] as SameSite[]).map((s) => (
                <th key={s} className={cn("pb-1 text-center font-normal", s === d.sameSite && "text-fg")}>
                  {s === "none" ? "None" : s === "lax" ? "Lax" : "Strict"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => {
              const current = r.type === rowType;
              return (
                <tr key={r.type} className={cn("border-t border-line", current ? "bg-signal/[0.06]" : "")}>
                  <td className={cn("py-1 pr-2", current ? "font-medium text-fg" : "text-fg-muted")}>{r.label}</td>
                  {(["none", "lax", "strict"] as SameSite[]).map((s) => (
                    <td key={s} className={cn("py-1 text-center font-mono", s === d.sameSite ? (r.sent[s] ? (r.type === "same-site" ? "text-safe" : "text-threat") : "text-safe") : "text-fg-subtle")}>
                      {r.sent[s] ? "sent" : "—"}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">Highlighted row: this run&apos;s request. &quot;Site&quot; means the registrable domain, so www and api are the same site.</p>
      </Block>

      {stepIndex >= 1 && (
        <Block title="Page that starts the request" right={<span className={cn("font-mono text-[11px]", d.attack ? "text-threat" : "text-fg-subtle")}>{pageOrigin}</span>}>
          <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11.5px] leading-5 text-fg-muted">{SNIPPETS[d.technique]}</pre>
          {d.attack && d.stripReferer && <p className="mt-2 font-mono text-[11px] text-warn">&lt;meta name=&quot;referrer&quot; content=&quot;no-referrer&quot;&gt;</p>}
        </Block>
      )}

      {stepIndex >= 2 && (
        <Block title="What the browser sends" right={!d.sent ? <Pill tone="safe">never sent</Pill> : d.cookieSent ? <Pill tone={d.attack ? "danger" : "safe"}>cookie attached</Pill> : <Pill tone={d.attack ? "safe" : "warn"}>no cookie</Pill>}>
          {d.preflight && (
            <div className="mb-2.5 rounded-lg bg-tint/[0.03] p-2.5 ring-1 ring-inset ring-line">
              <pre className="whitespace-pre-wrap break-all font-mono text-[11.5px] leading-5 text-fg-muted">
                <span className="text-signal">OPTIONS</span> /transfer{"\n"}Origin: <span className={d.attack ? "text-threat" : "text-fg"}>{d.preflight.origin}</span>
                {"\n"}Access-Control-Request-Headers: content-type{d.technique === "legit" ? ", x-csrf-token" : ""}
              </pre>
              <pre className={cn("mt-1.5 whitespace-pre-wrap break-all border-t border-line pt-1.5 font-mono text-[11.5px] leading-5", d.preflight.ok ? (d.attack ? "text-threat" : "text-safe") : "text-safe")}>
                {d.preflight.acao ? `Access-Control-Allow-Origin: ${d.preflight.acao}\nAccess-Control-Allow-Credentials: true` : "(no Access-Control-* headers)"}
              </pre>
              <p className="mt-1.5 text-[11px] text-fg-subtle">{d.preflight.ok ? "Preflight passed — the real request follows." : "Origin not allowed — the browser blocks the real request."}</p>
            </div>
          )}
          {d.sent ? (
            <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11.5px] leading-5 text-fg-muted">
              <span className="text-signal">{d.method}</span> {d.path}
              {"\n"}Host: {d.host}
              {"\n"}Cookie: {d.cookieSent ? <span className={d.attack ? "text-threat" : "text-fg"}>{SESSION}</span> : <span className="text-safe">(none)</span>}
              {"\n"}Origin: {d.origin ? <span className={d.origin === WWW_ORIGIN ? "text-fg" : "text-threat"}>{d.origin}</span> : <span className="text-fg-subtle">(not sent)</span>}
              {"\n"}Referer: {d.referer ? <span className={d.referer.startsWith(WWW_ORIGIN) ? "text-fg" : "text-warn"}>{d.referer}</span> : <span className="text-fg-subtle">(not sent)</span>}
              {d.method === "POST" && (
                <>
                  {"\n"}Content-Type: {d.technique === "form" ? "application/x-www-form-urlencoded" : "application/json"}
                  {d.technique === "legit" && d.csrfToken && (
                    <>
                      {"\n"}X-CSRF-Token: <span className="text-safe">{TOKEN}</span>
                    </>
                  )}
                  {d.technique === "fetch" && d.tokenLeaked && (
                    <>
                      {"\n"}X-CSRF-Token: <span className="text-threat">{TOKEN} (leaked)</span>
                    </>
                  )}
                  {"\n\n"}
                  {d.technique === "form" ? `to=acct-6666&amount=${ATTACK_AMOUNT}` : d.technique === "legit" ? `{"to":"northwind-lettings","amount":${LEGIT_AMOUNT}}` : `{"to":"acct-6666","amount":${ATTACK_AMOUNT}}`}
                </>
              )}
            </pre>
          ) : (
            <p className="text-[13px] text-fg-muted">The POST never left the browser.</p>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">{d.cookieReason}</p>
        </Block>
      )}

      {reached("checks") && (
        <Block title="Server-side checks" right={d.blockedAt ? <Pill tone={d.attack ? "safe" : "danger"}>stopped</Pill> : <Pill tone={d.attack ? "danger" : "safe"}>all passed</Pill>}>
          <ul className="space-y-1.5">
            {d.checks
              .filter((c) => c.key !== "preflight")
              .map((c) => {
                const st = statusPill[c.status];
                return (
                  <li key={c.key} className={cn("rounded-lg px-2.5 py-2 ring-1 ring-inset", c.status === "fail" ? "bg-safe/[0.06] ring-safe/20" : "bg-tint/[0.02] ring-line")}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-fg">{c.label}</span>
                      <Pill tone={c.status === "fail" && !d.attack ? "danger" : c.status === "fail" ? "safe" : st.tone === "safe" && d.attack ? "warn" : st.tone}>{st.text}</Pill>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-fg-subtle">{c.detail}</p>
                  </li>
                );
              })}
          </ul>
          {d.csrfToken && d.stateChanging && (
            <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">
              Token expected: <span className="font-mono">{TOKEN}</span> · received: <span className={cn("font-mono", tokenSent ? (d.attack ? "text-threat" : "text-safe") : "text-fg-muted")}>{tokenSent ? TOKEN : "(none)"}</span>
            </p>
          )}
        </Block>
      )}

      {final && (
        <Block title="Sam's account" right={<Pill tone={run.outcome.attackSucceeded ? "danger" : run.outcome.legitimateOk ? "safe" : "warn"}>{run.outcome.attackSucceeded ? "money stolen" : d.attack ? "untouched" : run.outcome.legitimateOk ? "as intended" : "customer blocked"}</Pill>}>
          <div className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-inset ring-line">
            <div className="flex items-baseline justify-between">
              <span className="text-[12px] text-fg-muted">Balance</span>
              <span className={cn("font-mono text-[15px] font-semibold", d.balanceAfter < BALANCE && d.attack ? "text-threat" : "text-fg")}>{eur(d.balanceAfter)}</span>
            </div>
            <ul className="mt-2 space-y-1 border-t border-line pt-2 font-mono text-[11.5px]">
              {d.success && d.stateChanging ? (
                <li className={cn("flex justify-between", d.attack ? "text-threat" : "text-fg")}>
                  <span>{d.attack ? "→ acct-6666" : "→ Northwind Lettings"}</span>
                  <span>−{eur(d.attack ? ATTACK_AMOUNT : LEGIT_AMOUNT)}</span>
                </li>
              ) : (
                <li className="text-fg-subtle">{d.technique === "inbound" ? (d.success ? "Statement viewed (signed in)" : "Redirected to the login page") : "No new transactions"}</li>
              )}
            </ul>
          </div>
          {d.attack && d.success && (
            <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">In the bank&apos;s logs this transfer is indistinguishable from one Sam made deliberately: right session, right IP, right browser.</p>
          )}
        </Block>
      )}
    </div>
  );
}
