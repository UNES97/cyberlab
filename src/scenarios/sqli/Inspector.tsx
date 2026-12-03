"use client";

import type { ReactNode } from "react";
import type { InspectorProps } from "@/lib/sim/types";
import { cn, Eyebrow, Pill } from "@/components/ui";
import { PARAM_QUERY, type Segment } from "./engine";
import type { SqliData } from "./sim";

const segCls: Record<Segment["cls"], string> = {
  template: "text-fg-muted",
  data: "text-signal",
  injected: "text-threat bg-threat/15 rounded-[3px] ring-1 ring-threat/30",
  neutralized: "text-fg-subtle line-through decoration-fg-subtle/60",
};

export function QueryView({ segments, className }: { segments: Segment[]; className?: string }) {
  return (
    <code className={cn("block whitespace-pre-wrap break-all font-mono text-[12.5px] leading-6", className)}>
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

export function SqliInspector({ run, stepIndex }: InspectorProps<SqliData>) {
  const d = run.data;
  const reached = (id: string) => {
    const idx = run.steps.findIndex((s) => s.id === id);
    return idx <= stepIndex && !run.steps[idx]?.skipped;
  };

  return (
    <div className="space-y-3">
      <Block title="HTTP request" right={<Pill tone={d.actor === "attacker" ? "danger" : "neutral"}>{d.actor === "attacker" ? "malicious" : "benign"}</Pill>}>
        <pre className="overflow-x-auto font-mono text-[12px] leading-5 text-fg-muted">
          <span className="text-signal">POST</span> /login HTTP/1.1{"\n"}Host: shop.test{"\n"}Content-Type: application/x-www-form-urlencoded{"\n\n"}
          <span className="text-fg">username=</span>
          <span className={d.actor === "attacker" ? "text-threat" : "text-fg"}>{d.username || "∅"}</span>
          {"\n"}
          <span className="text-fg">password=</span>
          <span className={d.actor === "attacker" ? "text-threat" : "text-fg"}>{d.password || "∅"}</span>
        </pre>
      </Block>

      {stepIndex >= 1 && (
        <Block title="Gates">
          <ul className="space-y-1.5 text-[13px]">
            <li className="flex items-start justify-between gap-3">
              <span className="text-fg-muted">WAF</span>
              <span className={cn("text-right", !d.wafEnabled ? "text-fg-subtle" : d.wafHit ? "text-safe" : "text-fg")}>
                {!d.wafEnabled ? "Not deployed" : d.wafHit ? `Blocked · rule ${d.wafHit.id}` : "No signature matched"}
              </span>
            </li>
            {stepIndex >= 2 && (
              <li className="flex items-start justify-between gap-3">
                <span className="text-fg-muted">Validation</span>
                <span
                  className={cn(
                    "text-right",
                    d.blockedAt === "waf" ? "text-fg-subtle" : !d.validationEnabled ? "text-fg-subtle" : d.validationFailed ? "text-safe" : "text-fg",
                  )}
                >
                  {d.blockedAt === "waf" ? "Not reached" : !d.validationEnabled ? "Disabled" : d.validationFailed ? "Rejected username" : "Username passed"}
                </span>
              </li>
            )}
          </ul>
        </Block>
      )}

      {reached("build") && (
        <Block
          title={d.mode === "param" ? "Prepared statement" : "Constructed SQL"}
          right={
            d.mode === "param" ? (
              <Pill tone="safe">structure fixed</Pill>
            ) : d.analysis.injected ? (
              <Pill tone="danger">structure altered</Pill>
            ) : (
              <Pill tone="neutral">structure intact</Pill>
            )
          }
        >
          {d.mode === "param" ? (
            <div className="space-y-2.5">
              <code className="block whitespace-pre-wrap font-mono text-[12.5px] leading-6 text-fg-muted">
                {PARAM_QUERY.split("?").map((part, i, arr) => (
                  <span key={i}>
                    {part}
                    {i < arr.length - 1 && <span className="rounded bg-safe/15 px-1 text-safe">?{i + 1}</span>}
                  </span>
                ))}
              </code>
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[12px]">
                <span className="text-safe">?1</span>
                <span className="break-all text-signal">&quot;{d.username}&quot; <span className="text-fg-subtle">string</span></span>
                <span className="text-safe">?2</span>
                <span className="break-all text-signal">&quot;{d.password}&quot; <span className="text-fg-subtle">string</span></span>
              </div>
              {d.analysis.injected && (
                <details className="group rounded-lg bg-threat/5 p-2.5 ring-1 ring-inset ring-threat/15">
                  <summary className="cursor-pointer text-xs text-fg-muted marker:text-fg-subtle">What concatenation would have produced</summary>
                  <QueryView segments={d.segments} className="mt-2" />
                </details>
              )}
            </div>
          ) : (
            <>
              <QueryView segments={d.segments} />
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-fg-subtle">
                <span><span className="text-fg-muted">■</span> template</span>
                <span><span className="text-signal">■</span> input as data</span>
                <span><span className="text-threat">■</span> input as code</span>
                <span className="line-through">commented out</span>
              </div>
            </>
          )}
        </Block>
      )}

      {reached("execute") && d.exec && (
        <Block
          title="Database"
          right={
            d.exec.error ? (
              <Pill tone={d.exec.error.code === "permission" ? "safe" : "warn"}>{d.exec.error.code}</Pill>
            ) : (
              <Pill tone="neutral">{d.rows.length} row{d.rows.length === 1 ? "" : "s"}</Pill>
            )
          }
        >
          {d.exec.statements
            .filter((s) => s.kind !== "rows")
            .map((s, i) => (
              <div key={i} className="mb-2 rounded-lg bg-threat/10 px-2.5 py-1.5 font-mono text-[12px] text-threat ring-1 ring-inset ring-threat/25">
                {s.kind.toUpperCase()} {s.table} {s.kind === "drop" ? "— table destroyed" : `— ${s.affected} rows`}
              </div>
            ))}
          {d.exec.error && <p className="mb-2 font-mono text-[12px] leading-5 text-warn">{d.exec.error.message}</p>}
          {d.rows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full font-mono text-[12px]">
                <thead>
                  <tr className="text-left text-fg-subtle">
                    {Object.keys(d.rows[0]).map((c) => (
                      <th key={c} className="pb-1 pr-3 font-normal">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.rows.slice(0, 6).map((r, i) => (
                    <tr key={i} className={cn("border-t border-line", d.rowSources[i] > 0 ? "text-threat" : i === 0 ? "text-fg" : "text-fg-muted")}>
                      {Object.values(r).map((v, j) => (
                        <td key={j} className="py-1 pr-3">{String(v)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.rowSources.some((s) => s > 0) && <p className="mt-2 text-[11px] text-threat">Red rows were appended by the attacker&apos;s UNION.</p>}
            </div>
          ) : (
            !d.exec.error && <p className="text-[13px] text-fg-muted">Empty result set.</p>
          )}
        </Block>
      )}

      {stepIndex >= run.steps.length - 1 && (
        <Block title="What the browser shows">
          <div className="rounded-lg bg-white shadow-sm p-3 ring-1 ring-inset ring-line">
            <div className="flex items-center gap-1.5 pb-2">
              <span className="size-2 rounded-full bg-tint/10" />
              <span className="size-2 rounded-full bg-tint/10" />
              <span className="size-2 rounded-full bg-tint/10" />
              <span className="ml-2 truncate font-mono text-[11px] text-fg-subtle">shop.test/login</span>
            </div>
            <div className={cn("font-mono text-xs", d.response.status === 200 ? "text-safe" : d.response.status >= 500 ? "text-warn" : "text-fg-muted")}>{d.response.title}</div>
            <div className={cn("mt-1 break-words text-[13px]", d.response.leaked ? "text-threat" : "text-fg")}>{d.response.body}</div>
          </div>
        </Block>
      )}
    </div>
  );
}
