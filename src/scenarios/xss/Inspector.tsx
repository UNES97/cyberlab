"use client";

import { useState, type ReactNode } from "react";
import type { InspectorProps } from "@/lib/sim/types";
import { cn, Eyebrow, Pill } from "@/components/ui";
import { decodeEntities, type Segment, type VectorStatus } from "./engine";
import { COLLECT, CSP_HEADER, HOST, SID, type XssData } from "./sim";

const segCls: Record<Segment["cls"], string> = {
  template: "text-fg-muted",
  data: "text-signal",
  injected: "text-threat bg-threat/15 rounded-[3px] ring-1 ring-threat/30",
  encoded: "text-safe bg-safe/10 rounded-[3px]",
};

function HtmlView({ segments, className }: { segments: Segment[]; className?: string }) {
  return (
    <code className={cn("block whitespace-pre-wrap break-all font-mono text-[12px] leading-6", className)}>
      {segments.map((s, i) => (
        <span key={i} className={segCls[s.cls]}>
          {s.text}
        </span>
      ))}
    </code>
  );
}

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

const vecStatus: Record<VectorStatus, { text: string; tone: "danger" | "safe" | "neutral" | "warn" }> = {
  runs: { text: "executes", tone: "danger" },
  csp: { text: "blocked by CSP", tone: "safe" },
  innerhtml: { text: "inert (innerHTML)", tone: "neutral" },
  unterminated: { text: "broken script", tone: "neutral" },
  dormant: { text: "never fires", tone: "neutral" },
};

const kindLabel = { "inline-script": "inline <script>", "external-script": "<script src>", handler: "event handler", "js-url": "javascript: URL" } as const;

const short = (s: string, n = 64) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function XssInspector({ run, stepIndex }: InspectorProps<XssData>) {
  const d = run.data;
  const [compare, setCompare] = useState(false);
  const reached = (id: string) => {
    const idx = run.steps.findIndex((s) => s.id === id);
    return idx >= 0 && idx <= stepIndex && !run.steps[idx]?.skipped;
  };
  const atIdx = (id: string) => stepIndex >= run.steps.findIndex((s) => s.id === id);
  const final = stepIndex >= run.steps.length - 1;
  const filterAt = d.xssType === "reflected" ? "request" : "plant";
  const injected = d.analysis.injectedMarkup || d.analysis.vectors.length > 0;

  return (
    <div className="space-y-3">
      <Block title={d.xssType === "stored" ? "Comment submission" : "Crafted URL"} right={<Pill tone={d.actor === "attacker" ? "danger" : "neutral"}>{d.actor === "attacker" ? "malicious" : "benign"}</Pill>}>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[12px] leading-5 text-fg-muted">
          {d.xssType === "stored" ? (
            <>
              <span className="text-signal">POST</span> /products/42/comments{"\n"}Host: {HOST}
              {"\n\n"}
              <span className="text-fg">{d.template.field}=</span>
              <span className={d.actor === "attacker" ? "text-threat" : "text-fg"}>{d.payload || "∅"}</span>
            </>
          ) : d.xssType === "reflected" ? (
            <>
              https://{HOST}/search?<span className="text-fg">{d.template.field}=</span>
              <span className={d.actor === "attacker" ? "text-threat" : "text-fg"}>{d.payload || "∅"}</span>
            </>
          ) : (
            <>
              https://{HOST}/search<span className="text-fg">#</span>
              <span className={d.actor === "attacker" ? "text-threat" : "text-fg"}>{d.payload || "∅"}</span>
            </>
          )}
        </pre>
        {d.xssType === "dom" && (
          <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">
            Sent to the server: <span className="font-mono text-fg-muted">GET /search</span> — the fragment after # never leaves the browser.
          </p>
        )}
      </Block>

      {atIdx(filterAt) && (
        <Block
          title="Input filter"
          right={
            !d.serverSees || d.inputFilter === "none" ? (
              <Pill tone="neutral">{d.serverSees ? "none" : "never sees it"}</Pill>
            ) : d.filter.rejected ? (
              <Pill tone="safe">400 rejected</Pill>
            ) : d.filter.removed.length ? (
              <Pill tone="warn">stripped {d.filter.removed.length}</Pill>
            ) : (
              <Pill tone="neutral">passed</Pill>
            )
          }
        >
          {!d.serverSees ? (
            <p className="text-[13px] text-fg-muted">Server-side filters can&apos;t inspect a URL fragment. Whatever is configured, it never runs on this value.</p>
          ) : d.inputFilter === "none" ? (
            <p className="text-[13px] text-fg-muted">No filter: the value is used exactly as received.</p>
          ) : d.inputFilter === "reject" ? (
            <p className="text-[13px] text-fg-muted">
              Rule <span className="font-mono text-[12px] text-fg">/[&lt;&gt;]/</span> → {d.filter.rejected ? <span className="text-safe">matched, request refused</span> : <span className="text-warn">no match, value accepted unchanged</span>}
            </p>
          ) : (
            <>
              <code className="block whitespace-pre-wrap break-all font-mono text-[12px] leading-6">
                {d.filter.parts.map((p, i) => (
                  <span key={i} className={p.removed ? "text-fg-subtle line-through decoration-threat/60" : d.actor === "attacker" ? "text-fg" : "text-fg-muted"}>
                    {p.text}
                  </span>
                ))}
              </code>
              <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">
                Single pass of <span className="font-mono">/&lt;\/?script\b[^&gt;]*&gt;/gi</span>. {d.filter.removed.length ? "Struck-through parts were removed; the rest is kept." : "Nothing matched."}
              </p>
            </>
          )}
        </Block>
      )}

      {reached("render") && (
        <Block
          title={d.xssType === "dom" ? "DOM after the client-side write" : "Rendered HTML"}
          right={injected ? <Pill tone="danger">markup injected</Pill> : d.filter.rejected ? <Pill tone="neutral">not rendered</Pill> : <Pill tone="safe">text only</Pill>}
        >
          <div className="mb-2 rounded-lg bg-tint/[0.03] px-2.5 py-1.5 font-mono text-[11.5px] leading-5 text-fg-muted ring-1 ring-inset ring-line">
            {d.xssType === "dom" ? (d.safeDom ? d.template.safeCode : d.template.code) : d.encoding ? d.template.safeCode : d.template.code}
          </div>
          {d.filter.rejected ? (
            <p className="text-[13px] text-fg-muted">Nothing rendered — the value was refused.</p>
          ) : (
            <>
              <HtmlView segments={compare ? d.rawAnalysis.segments : d.analysis.segments} />
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-fg-subtle">
                <span><span className="text-fg-muted">■</span> template</span>
                <span><span className="text-signal">■</span> input as text</span>
                <span><span className="text-threat">■</span> input as markup/code</span>
                <span><span className="text-safe">■</span> encoded</span>
              </div>
              {d.urlBlocked && !compare && <p className="mt-2 text-[11px] text-safe">Scheme not in http / https / mailto, so the value was replaced.</p>}
              <button
                type="button"
                onClick={() => setCompare((c) => !c)}
                className="mt-2.5 text-[11px] font-medium text-signal underline-offset-2 hover:underline"
              >
                {compare ? "← Back to this configuration" : "Compare: same input with no defenses"}
              </button>
            </>
          )}
        </Block>
      )}

      {reached("parse") && (
        <Block title="Script vectors" right={d.csp !== "none" ? <Pill tone={d.csp === "strict" ? "safe" : "warn"}>CSP {d.csp === "strict" ? "strict" : "unsafe-inline"}</Pill> : <Pill tone="neutral">no CSP</Pill>}>
          {d.csp !== "none" && (
            <p className="mb-2 break-all font-mono text-[11px] leading-5 text-fg-muted">
              Content-Security-Policy: <span className="text-fg">{CSP_HEADER[d.csp]}</span>
            </p>
          )}
          {d.analysis.vectors.length === 0 ? (
            <p className="text-[13px] text-fg-muted">{d.defaced ? "No script in the injected markup — and none is needed." : "The parsed page contains no attacker-controlled script."}</p>
          ) : (
            <ul className="space-y-2">
              {d.analysis.vectors.map((v, i) => {
                const st = vecStatus[v.status];
                return (
                  <li key={i} className={cn("rounded-lg px-2.5 py-2 ring-1 ring-inset", v.status === "runs" ? "bg-threat/[0.07] ring-threat/20" : "bg-tint/[0.02] ring-line")}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-fg">
                        {kindLabel[v.kind]}
                        {v.attr && v.kind === "handler" ? <span className="text-fg-subtle"> · {v.attr} on &lt;{v.tag}&gt;</span> : null}
                      </span>
                      <Pill tone={st.tone}>{st.text}</Pill>
                    </div>
                    <div className={cn("mt-1 break-all font-mono text-[11.5px]", v.status === "runs" ? "text-threat" : "text-fg-subtle")}>{short(v.code.trim() || "(empty)")}</div>
                    <div className="mt-1 text-[11px] text-fg-subtle">Fires {v.trigger}</div>
                  </li>
                );
              })}
            </ul>
          )}
          {d.xssType === "dom" && !d.safeDom && d.analysis.vectors.some((v) => v.status === "innerhtml") && (
            <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">HTML spec: &lt;script&gt; elements inserted through innerHTML are never executed. Event handlers on inserted elements are.</p>
          )}
        </Block>
      )}

      {atIdx("payload") && d.executed.length > 0 && (
        <Block title="Session & exfiltration" right={<Pill tone={d.cookie === "stolen" ? "danger" : d.httpOnly ? "safe" : "warn"}>{d.httpOnly ? "HttpOnly" : "readable by JS"}</Pill>}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 font-mono text-[12px]">
            <dt className="text-fg-subtle">Set-Cookie</dt>
            <dd className="break-all text-fg-muted">
              {SID}; Secure; SameSite=Lax{d.httpOnly ? <span className="text-safe">; HttpOnly</span> : ""}
            </dd>
            <dt className="text-fg-subtle">document.cookie</dt>
            <dd className={d.httpOnly ? "text-safe" : "text-threat"}>{d.httpOnly ? '""' : `"${SID}"`}</dd>
          </dl>
          {d.cookie !== "not-targeted" && (
            <div className="mt-2.5 rounded-lg bg-white p-2.5 font-mono text-[11.5px] leading-5 shadow-sm ring-1 ring-inset ring-line">
              <div className="text-fg-subtle">{COLLECT} access log</div>
              <div className={d.cookie === "stolen" ? "text-threat" : "text-fg-muted"}>GET /c?{d.cookie === "stolen" ? SID : ""} <span className="text-fg-subtle">Referer: {HOST}</span></div>
            </div>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-fg-subtle">
            {d.httpOnly
              ? "HttpOnly hides the cookie from script — but requests the script sends to the shop still carry it automatically."
              : "Without HttpOnly, one line of script copies the session to another machine."}
          </p>
        </Block>
      )}

      {final && (
        <Block title="What Dana sees">
          <div className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-inset ring-line">
            <div className="flex items-center gap-1.5 pb-2">
              <span className="size-2 rounded-full bg-tint/10" />
              <span className="size-2 rounded-full bg-tint/10" />
              <span className="size-2 rounded-full bg-tint/10" />
              <span className="ml-2 truncate font-mono text-[11px] text-fg-subtle">{HOST}{d.xssType === "stored" ? "/products/42" : "/search"}</span>
            </div>
            {d.filter.rejected ? (
              <div className="text-[13px] text-fg-muted">{d.actor === "attacker" ? "Page shows only legitimate content." : <span className="text-threat">400 Bad Request — Invalid characters in input.</span>}</div>
            ) : d.defaced ? (
              <div className="space-y-1.5">
                <div className="text-[13px] font-semibold text-fg">Session expired</div>
                <div className="h-7 rounded-md bg-ink-950/60 px-2 text-[12px] leading-7 text-fg-subtle ring-1 ring-inset ring-line">Password</div>
                <div className="inline-block rounded-md bg-signal px-2.5 py-1 text-[12px] text-white">Sign in</div>
                <p className="text-[11px] text-threat">Injected markup on the real {HOST} — submits to {COLLECT}.</p>
              </div>
            ) : d.analysis.injectedMarkup && !d.executed.length ? (
              <div className="text-[13px] text-fg-muted">
                The page looks almost normal, but its HTML structure changed
                {d.analysis.injectedTags.length ? <span className="font-mono text-[12px]"> (injected: &lt;{d.analysis.injectedTags.slice(0, 3).join("> <")}&gt;)</span> : null}.
                <span className="mt-1 block text-[11px] text-warn">Nothing ran this time — the injection point is still open.</span>
              </div>
            ) : d.executed.length ? (
              <div className="text-[13px] text-fg-muted">
                The page looks completely normal.
                <span className="mt-1 block text-[11px] text-threat">Script ran silently {d.executed[0].trigger}.</span>
              </div>
            ) : (
              <div className="break-words text-[13px] text-fg">
                {d.context === "html" ? (
                  <>
                    {d.xssType === "stored" ? "" : "Results for "}
                    <span className={d.actor === "attacker" ? "font-mono text-[12px] text-fg-muted" : ""}>{decodeEntities(d.inserted)}</span>
                  </>
                ) : (
                  <span className="text-fg-muted">
                    {d.context === "attr" ? "Field value: " : "Link target: "}
                    <span className="font-mono text-[12px]">{decodeEntities(d.inserted) || "(empty)"}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </Block>
      )}
    </div>
  );
}
