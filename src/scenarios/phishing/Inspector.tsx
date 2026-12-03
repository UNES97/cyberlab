"use client";

import { useState, type ReactNode } from "react";
import type { InspectorProps } from "@/lib/sim/types";
import { Eyebrow, Pill, cn } from "@/components/ui";
import { EMPLOYEE, RECIPIENTS, type AuthVerdict, type PhishData, type RedFlag, type Spot } from "./sim";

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

const verdictTone = (v: AuthVerdict) => (v === "pass" ? "safe" : v === "fail" ? "danger" : "neutral");

/* ------------------------------------------------------------------ */
/* Interactive training email                                          */
/* ------------------------------------------------------------------ */

function FlagSpot({ state, onInspect, children, className }: { state: "found" | "miss" | "idle"; onInspect: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onInspect}
      aria-pressed={state === "found"}
      className={cn(
        "rounded-[4px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/50",
        state === "found" ? "bg-threat/10 ring-1 ring-inset ring-threat/30" : state === "miss" ? "bg-tint/[0.05]" : "hover:bg-warn/10",
        className,
      )}
    >
      {children}
    </button>
  );
}

function EmailCard({ d, showGateway, final }: { d: PhishData; showGateway: boolean; final: boolean }) {
  const [found, setFound] = useState<string[]>([]);
  const [miss, setMiss] = useState<Spot | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const e = d.email;
  const flagAt = (spot: Spot): RedFlag | undefined => d.flags.find((f) => f.spot === spot);
  const isFound = (spot: Spot) => {
    const f = flagAt(spot);
    return !!f && (found.includes(f.id) || showAll);
  };
  const inspect = (spot: Spot) => {
    const f = flagAt(spot);
    if (f) {
      setMiss(null);
      setFound((cur) => (cur.includes(f.id) ? cur : [...cur, f.id]));
    } else setMiss(spot);
  };

  const sp = (spot: Spot) => ({ state: isFound(spot) ? ("found" as const) : miss === spot ? ("miss" as const) : ("idle" as const), onInspect: () => inspect(spot) });

  const visibleFlags = d.flags.filter((f) => found.includes(f.id) || showAll);
  const total = d.flags.length;
  const count = d.flags.filter((f) => found.includes(f.id)).length;
  const shownHref = e.rewrittenHref ?? e.linkHref;

  return (
    <Block title="Training simulation · inspect the email" right={<Pill tone={count === total ? "safe" : "warn"}>{`Red flags ${count}/${total}`}</Pill>}>
      <p className="mb-2.5 text-[11px] leading-relaxed text-fg-subtle">
        A fictional message for practice. Click anything suspicious; hover or focus the button to see where it really goes.
      </p>
      <div className="overflow-hidden rounded-lg bg-white text-[12.5px] shadow-sm ring-1 ring-inset ring-line">
        {showGateway && !d.delivered && (
          <div className="border-b border-line bg-safe/10 px-3 py-1.5 text-[11px] text-safe">Rejected at the gateway — shown here for inspection only.</div>
        )}
        {showGateway && d.bannerShown && (
          <FlagSpot {...sp("banner")} className="block w-full rounded-none border-b border-warn/30 bg-warn/10 px-3 py-1.5 text-[11px] text-warn">
            [EXTERNAL] This message came from outside Northwind. Be careful with links and requests.
          </FlagSpot>
        )}
        <div className="space-y-1 border-b border-line px-3 py-2.5">
          <div className="grid grid-cols-[56px_1fr] items-baseline gap-x-2">
            <span className="text-[11px] text-fg-subtle">From</span>
            <span className="min-w-0">
              <span className="font-medium text-fg">{e.displayName}</span>{" "}
              <FlagSpot {...sp("fromAddr")} className="break-all font-mono text-[12px] text-fg-muted">
                &lt;{e.fromAddr}&gt;
              </FlagSpot>
            </span>
            <span className="text-[11px] text-fg-subtle">Reply-To</span>
            <FlagSpot {...sp("replyTo")} className={cn("break-all font-mono text-[12px]", e.replyTo ? "text-fg-muted" : "text-fg-subtle")}>
              {e.replyTo ?? "(same as From)"}
            </FlagSpot>
            <span className="text-[11px] text-fg-subtle">To</span>
            <span className="font-mono text-[12px] text-fg-muted">{e.to}</span>
            <span className="text-[11px] text-fg-subtle">Subject</span>
            <FlagSpot {...sp("subject")} className="font-medium text-fg">
              {e.subject}
            </FlagSpot>
          </div>
        </div>
        <div className="border-b border-line bg-tint/[0.02] px-3 py-2">
          <div className="mb-1 text-[11px] text-fg-subtle">Authentication-Results: mx.northwind.test</div>
          {showGateway ? (
            <FlagSpot {...sp("auth")} className="block w-full">
              <code className="block space-y-0.5 font-mono text-[11.5px] leading-5">
                {e.authResults.map((line) => {
                  const [k, rest] = line.split(/=(.*)/s);
                  const v = rest.split(/[\s(]/)[0] as AuthVerdict;
                  return (
                    <span key={line} className="block break-all text-fg-muted">
                      {k}=<span className={v === "pass" ? "text-safe" : v === "fail" ? "text-threat" : "text-warn"}>{v}</span>
                      {rest.slice(v.length)}
                    </span>
                  );
                })}
              </code>
            </FlagSpot>
          ) : (
            <span className="font-mono text-[11.5px] text-fg-subtle">added by the gateway on arrival…</span>
          )}
        </div>
        <div className="space-y-2 px-3 py-3 text-fg">
          <FlagSpot {...sp("greeting")}>{e.greeting}</FlagSpot>
          <FlagSpot {...sp("body")} className="block w-full space-y-2">
            {e.body.map((p) => (
              <span key={p} className="block">
                {p}
              </span>
            ))}
          </FlagSpot>
          {e.linkText && (
            <div className="pt-1">
              <button
                type="button"
                onMouseEnter={() => setRevealed(true)}
                onFocus={() => setRevealed(true)}
                onClick={() => setRevealed(true)}
                aria-describedby="phish-link-target"
                className="inline-block cursor-default rounded-md bg-signal px-3 py-1.5 text-[12.5px] font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/50"
              >
                {e.linkText}
              </button>
            </div>
          )}
          <div className="pt-1 text-fg-muted">— {e.signoff}</div>
        </div>
        {e.linkText && (
          <div id="phish-link-target" className="border-t border-line bg-tint/[0.03] px-3 py-1.5">
            {revealed || showAll ? (
              <FlagSpot {...sp("link")} className="block w-full font-mono text-[11px] leading-4">
                <span className="text-fg-subtle">Really goes to </span>
                <span className="break-all text-fg">{shownHref}</span>
                {e.rewrittenHref && <span className="block break-all text-fg-subtle">original: {e.linkHref}</span>}
                {e.linkDest && e.linkDest !== e.linkHref && <span className="block break-all text-fg-subtle">redirects to: {e.linkDest}</span>}
              </FlagSpot>
            ) : (
              <span className="font-mono text-[11px] text-fg-subtle">Hover or focus the button to preview its address</span>
            )}
          </div>
        )}
      </div>

      {miss && <p className="mt-2 text-[11px] text-fg-subtle">Nothing suspicious there — keep looking.</p>}
      {visibleFlags.length > 0 && (
        <ul className="mt-2.5 space-y-1.5">
          {visibleFlags.map((f) => (
            <li key={f.id} className="rounded-lg bg-threat/[0.06] px-2.5 py-1.5 ring-1 ring-inset ring-threat/15">
              <div className="text-[12px] font-medium text-threat">{f.label}</div>
              <div className="text-[11.5px] leading-snug text-fg-muted">{f.detail}</div>
            </li>
          ))}
        </ul>
      )}
      {final && !showAll && count < total && (
        <button type="button" onClick={() => setShowAll(true)} className="mt-2 rounded-full px-2.5 py-1 text-[11px] text-fg-muted ring-1 ring-inset ring-line hover:bg-tint/[0.05]">
          Show the {total - count} I missed
        </button>
      )}
    </Block>
  );
}

/* ------------------------------------------------------------------ */
/* Inspector                                                           */
/* ------------------------------------------------------------------ */

export function PhishingInspector({ run, stepIndex }: InspectorProps<PhishData>) {
  const d = run.data;
  const final = stepIndex >= run.steps.length - 1;
  const hasLink = !!d.email.linkText;
  const sig = [d.lure, d.sender, d.link, d.dmarc, d.banner, d.scan].join("|");
  const host = d.email.linkDest ? new URL(d.email.linkDest).host : "";

  return (
    <div className="space-y-3">
      <EmailCard key={sig} d={d} showGateway={stepIndex >= 1} final={final} />

      {stepIndex >= 1 && (
        <Block title="Gateway verdict" right={<Pill tone={d.delivered ? "danger" : "safe"}>{d.delivered ? "delivered" : "rejected"}</Pill>}>
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            <Pill tone={verdictTone(d.email.spf)}>{`SPF ${d.email.spf}`}</Pill>
            <Pill tone={verdictTone(d.email.dkim)}>{`DKIM ${d.email.dkim}`}</Pill>
            <Pill tone={verdictTone(d.email.dmarc)}>{`DMARC ${d.email.dmarc}`}</Pill>
            <span className="self-center font-mono text-[11px] text-fg-subtle">for {d.email.authDomain}</span>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-fg-muted">Banner</dt>
            <dd className={cn("text-right", d.bannerShown ? "text-safe" : "text-fg-subtle")}>
              {!d.banner ? "not deployed" : d.bannerShown ? "[EXTERNAL] added" : d.delivered ? "none — From looks internal" : "—"}
            </dd>
            <dt className="text-fg-muted">Links</dt>
            <dd className={cn("text-right", d.scan && hasLink ? "text-safe" : "text-fg-subtle")}>{!hasLink ? "no links in message" : d.scan ? "rewritten for time-of-click scan" : "left as-is"}</dd>
            <dt className="text-fg-muted">Payroll notice (HR platform)</dt>
            <dd className={cn("text-right font-mono text-[11px]", d.payroll.delivered ? "text-fg-muted" : "text-threat")}>{d.payroll.verdict}</dd>
          </dl>
        </Block>
      )}

      {stepIndex >= 3 && hasLink && (
        <Block
          title="What the fake page captured"
          right={
            <Pill tone={d.captured.length === 0 ? "safe" : d.takeover ? "danger" : "warn"}>
              {d.clickResult === "blocked" ? "blocked" : d.captured.length === 0 ? "nothing" : stepIndex >= 4 ? (d.takeover ? "account lost" : "password only") : "capturing"}
            </Pill>
          }
        >
          {d.clickResult === "blocked" ? (
            <p className="text-[13px] text-fg-muted">The time-of-click scanner showed a block page instead of {host}. Nothing was entered.</p>
          ) : d.captured.length === 0 ? (
            <p className="text-[13px] text-fg-muted">Sam never visited the page.</p>
          ) : (
            <>
              <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11.5px] shadow-sm ring-1 ring-inset ring-line">
                <span className="text-fg-subtle">https://</span>
                <span className="truncate text-threat">{host}</span>
                <span className="text-fg-subtle">/login</span>
              </div>
              <ul className="space-y-1.5">
                {d.captured.map((c, i) => {
                  const visible = i < 2 || stepIndex >= 4;
                  return (
                    <li key={c.label} className={cn("flex items-baseline justify-between gap-3 border-t border-line pt-1.5 text-xs first:border-t-0 first:pt-0", !visible && "opacity-35")}>
                      <span className="text-fg-muted">{c.label}</span>
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className={cn("truncate font-mono text-[11.5px]", c.state === "refused" || c.state === "useless" ? "text-fg-subtle" : "text-threat")}>{visible ? c.value : "—"}</span>
                        {visible && <Pill tone={c.state === "refused" ? "safe" : c.state === "useless" ? "neutral" : "danger"}>{c.state}</Pill>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {stepIndex >= 4 && (
                <p className={cn("mt-2.5 text-[12px] leading-relaxed", d.takeover ? "text-threat" : "text-safe")}>
                  {d.mfaResult === "none"
                    ? "Password-only sign-in: the captured password is a working login."
                    : d.mfaResult === "relayed"
                      ? "The proxy relayed the code and kept the session cookie — MFA was satisfied on the attacker's behalf."
                      : `The passkey is bound to northwind.test; on ${host} the browser had nothing to sign. Sign-in failed.`}
                </p>
              )}
            </>
          )}
        </Block>
      )}

      {stepIndex >= 3 && !hasLink && (
        <Block title="Sam's reply" right={<Pill tone={d.moneyLost ? "danger" : "safe"}>{d.moneyLost ? `$${d.moneyLost.toLocaleString("en-US")} lost` : "no reply"}</Pill>}>
          {d.moneyLost ? (
            <pre className="whitespace-pre-wrap font-mono text-[12px] leading-5 text-fg-muted">
              <span className="text-fg-subtle">To: </span>
              <span className="text-threat">{d.email.replyTo ?? d.email.fromAddr}</span>
              {"\n"}Here you go — 8 cards attached.{"\n"}
              <span className="text-threat">[8 photos of gift-card codes · $2,000]</span>
            </pre>
          ) : (
            <p className="text-[13px] text-fg-muted">{d.delivered ? "Sam didn't reply. No money moved." : "The message never arrived."}</p>
          )}
        </Block>
      )}

      {final && (
        <Block title="SOC response" right={<Pill tone={d.purge.happened || !d.delivered ? "safe" : "danger"}>{!d.delivered ? "not needed" : d.purge.happened ? "purged" : "still live"}</Pill>}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-fg-muted">Reported by</dt>
            <dd className="text-right text-fg">{!d.delivered ? "—" : d.purge.by === "sam" ? EMPLOYEE.name : d.purge.by === "colleagues" ? "Two colleagues" : d.action === "forwarded" ? "Helpdesk ticket (slow)" : "No one"}</dd>
            <dt className="text-fg-muted">Other inboxes</dt>
            <dd className={cn("text-right", !d.delivered || d.purge.happened ? "text-safe" : "text-threat")}>
              {!d.delivered ? "never delivered" : d.purge.happened ? `${RECIPIENTS} purged in ${d.purge.minutes} min` : `live in ${RECIPIENTS - 1}`}
            </dd>
            <dt className="text-fg-muted">Payroll mail</dt>
            <dd className={cn("text-right", d.payroll.delivered ? "text-safe" : "text-threat")}>{d.payroll.delivered ? "delivered" : "rejected by your own DMARC policy"}</dd>
          </dl>
        </Block>
      )}
    </div>
  );
}
