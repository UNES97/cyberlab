"use client";

import type { InspectorProps } from "@/lib/sim/types";
import { Eyebrow, Pill, cn } from "@/components/ui";
import type { ApiData, StageResult } from "./sim";

const resultStyle: Record<StageResult, { text: string; cls: string }> = {
  pass: { text: "pass", cls: "text-fg-muted" },
  block: { text: "blocked", cls: "text-safe font-semibold" },
  skip: { text: "—", cls: "text-fg-subtle" },
  off: { text: "not enforced", cls: "text-threat" },
  "n/a": { text: "n/a", cls: "text-fg-subtle" },
};

export function ApiInspector({ run, stepIndex }: InspectorProps<ApiData>) {
  const d = run.data;
  const final = stepIndex >= run.steps.length - 1;
  return (
    <div className="space-y-3">
      <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
        <div className="mb-2.5 flex items-center justify-between">
          <Eyebrow>HTTP request</Eyebrow>
          <Pill tone={d.weakness === "legit" ? "neutral" : "danger"}>{d.weakness === "legit" ? "legitimate" : "probe"}</Pill>
        </div>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[12px] leading-5 text-fg-muted">
          <span className="text-signal">{d.request.method}</span> {d.request.path} HTTP/1.1{"\n"}Host: api.northwind.test{"\n"}
          <span className={d.weakness === "legit" ? "" : "text-threat"}>{d.request.auth.startsWith("(") ? "Authorization: (none)" : d.request.auth.startsWith("X-") ? d.request.auth : `Authorization: ${d.request.auth}`}</span>
          {d.request.body && (
            <>
              {"\n\n"}
              <span className="text-threat">{d.request.body}</span>
            </>
          )}
        </pre>
      </section>

      {stepIndex >= 1 && (
        <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
          <Eyebrow className="mb-2.5">Decision trace</Eyebrow>
          <ol className="space-y-2">
            {d.trace.map((t, i) => {
              const shown = i <= [1, 1, 3, 4, 5, 5][Math.min(stepIndex, 5)];
              const r = resultStyle[t.result];
              return (
                <li key={t.stage} className={cn("grid grid-cols-[1fr_auto] gap-x-3 text-[12.5px] transition-opacity", shown ? "opacity-100" : "opacity-30")}>
                  <span className="font-medium text-fg">{t.label}</span>
                  <span className={cn("text-right text-[12px]", shown ? r.cls : "text-fg-subtle")}>{shown ? r.text : "pending"}</span>
                  {shown && t.result !== "skip" && <span className="col-span-2 text-[11.5px] leading-snug text-fg-subtle">{t.note}</span>}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {final && (
        <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
          <div className="mb-2.5 flex items-center justify-between">
            <Eyebrow>Response</Eyebrow>
            <Pill tone={d.response.status === 200 ? (run.outcome.attackSucceeded ? "danger" : "safe") : "safe"}>{d.response.status}</Pill>
          </div>
          {d.response.fields.length > 0 ? (
            <pre className="overflow-x-auto font-mono text-[12px] leading-5">
              <span className="text-fg-subtle">{"{"}</span>
              {d.response.fields.map((f) => (
                <div key={f.key} className={cn("pl-3", f.sensitive ? "rounded bg-threat/10 text-threat" : "text-fg-muted")}>
                  &quot;{f.key}&quot;: &quot;{f.value}&quot;,
                </div>
              ))}
              <span className="text-fg-subtle">{"}"}</span>
            </pre>
          ) : (
            <p className="font-mono text-[12px] text-safe">{"{ \"error\": \"" + (d.response.status === 429 ? "too_many_requests" : d.response.status === 404 ? "not_found" : d.response.status === 403 ? "forbidden" : "unauthorized") + "\" }"}</p>
          )}
          <p className="mt-2 text-[12px] text-fg-muted">{d.response.note}</p>
          {d.response.fields.some((f) => f.sensitive) && <p className="mt-1 text-[11px] text-threat">Highlighted fields should never have left the API.</p>}
        </section>
      )}
    </div>
  );
}
