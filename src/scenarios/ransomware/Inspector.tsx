"use client";

import type { ReactNode } from "react";
import type { InspectorProps } from "@/lib/sim/types";
import { Eyebrow, Pill, cn } from "@/components/ui";
import { DATASETS, TOTAL_FILES, fmtGb, fmtHours, fmtInt, type DatasetId } from "./model";
import type { ChainStage, RansomwareData, VirtualFile } from "./sim";

type FileView = "ok" | "exfiltrated" | "encrypted" | "restored" | "lost";

const fileLabel: Record<FileView, { text: string; tone: "danger" | "safe" | "warn" | "neutral" }> = {
  ok: { text: "ok", tone: "neutral" },
  exfiltrated: { text: "exfiltrated", tone: "warn" },
  encrypted: { text: "encrypted", tone: "danger" },
  restored: { text: "restored", tone: "safe" },
  lost: { text: "unrecoverable", tone: "danger" },
};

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

function stagePill(s: ChainStage, reached: boolean): { text: string; tone: "danger" | "safe" | "warn" | "neutral" } {
  if (!reached) return { text: "pending", tone: "neutral" };
  if (s.status === "skipped") return { text: "not reached", tone: "neutral" };
  if (s.stepId === "recovery") {
    if (s.status === "blocked") return { text: "recovered", tone: "safe" };
    if (s.status === "limited") return { text: "slow recovery", tone: "warn" };
    return { text: "unrecoverable", tone: "danger" };
  }
  if (s.status === "blocked") return { text: "blocked", tone: "safe" };
  if (s.status === "limited") return { text: "limited", tone: "warn" };
  return { text: "attacker succeeded", tone: "danger" };
}

export function RansomwareInspector({ run, stepIndex, compact }: InspectorProps<RansomwareData>) {
  const d = run.data;
  const idx = (id: string) => run.steps.findIndex((s) => s.id === id);
  const reached = (id: string) => {
    const i = idx(id);
    return i >= 0 && i <= stepIndex && !run.steps[i].skipped;
  };
  const exfilDone = reached("exfil");
  const impactDone = reached("impact");
  const recoveryDone = reached("recovery") && d.entry;

  const viewOf = (f: VirtualFile): FileView => {
    if (recoveryDone && f.encrypted) return f.restored ? "restored" : "lost";
    if (impactDone && f.encrypted) return "encrypted";
    if (exfilDone && f.exfiltrated) return "exfiltrated";
    return "ok";
  };
  const lockedNow = impactDone ? d.lockedFiles : 0;
  const restoredNow = recoveryDone && d.restorable ? d.lockedFiles : 0;
  const groups = DATASETS.filter((ds) => !compact || ds.id !== "projects");

  return (
    <div className="space-y-3">
      <Block
        title="Virtual file system"
        right={
          <Pill tone={lockedNow === 0 ? "neutral" : restoredNow > 0 ? "safe" : "danger"}>
            {lockedNow === 0 ? "simulated · no real files" : restoredNow > 0 ? `${fmtInt(restoredNow)} restored` : `${fmtInt(lockedNow)} / ${fmtInt(TOTAL_FILES)} locked`}
          </Pill>
        }
      >
        <div className="space-y-2.5">
          {groups.map((ds) => {
            const res = d.datasets.find((x) => x.id === ds.id)!;
            const files = d.files.filter((f) => f.dataset === (ds.id as DatasetId));
            const locked = impactDone ? res.locked : 0;
            const leaked = exfilDone && res.exfiltrated;
            return (
              <div key={ds.id} className="rounded-lg bg-ink-900/70 px-2.5 py-2 ring-1 ring-inset ring-line">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[12px] text-fg">{ds.path}</span>
                  <span className={cn("shrink-0 font-mono text-[11px] tabular-nums", locked > 0 ? (recoveryDone && res.restored ? "text-safe" : "text-threat") : "text-fg-subtle")}>
                    {locked > 0 ? `${fmtInt(locked)}/${fmtInt(ds.files)} ${recoveryDone && res.restored ? "restored" : "locked"}` : `${fmtInt(ds.files)} files`}
                  </span>
                </div>
                <ul className="mt-1.5 space-y-1">
                  {files.map((f) => {
                    const v = viewOf(f);
                    const st = fileLabel[v];
                    const name = v === "encrypted" || v === "lost" ? `${f.name}.locked` : f.name;
                    return (
                      <li key={f.name} className="flex items-center justify-between gap-2">
                        <span className={cn("min-w-0 truncate font-mono text-[12px]", v === "encrypted" || v === "lost" ? "text-threat" : v === "restored" ? "text-safe" : v === "exfiltrated" ? "text-warn" : "text-fg-muted")}>
                          {name}
                          {f.note && <span className="ml-1.5 text-fg-subtle">· {f.note}</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {leaked && v !== "exfiltrated" && <Pill tone="warn">leaked</Pill>}
                          <Pill tone={st.tone}>{st.text}</Pill>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        {d.entry && impactDone && (
          <p className="mt-2.5 text-[11px] leading-relaxed text-fg-subtle">
            Encrypted files are renamed <span className="font-mono">.locked</span> and a ransom note is left in each folder. Everything here is fictional data — no real file is touched.
          </p>
        )}
      </Block>

      <Block title="Kill chain" right={<span className="font-mono text-[11px] text-fg-subtle">MITRE ATT&amp;CK</span>}>
        <ol className="space-y-1.5">
          {d.chain.map((s, i) => {
            const stepIdx = idx(s.stepId);
            const isReached = stepIdx >= 0 && stepIdx <= stepIndex;
            const pill = stagePill(s, isReached);
            return (
              <li
                key={s.stepId}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 ring-1 ring-inset transition-opacity",
                  !isReached ? "opacity-45 ring-line" : pill.tone === "danger" ? "bg-threat/[0.06] ring-threat/20" : pill.tone === "safe" ? "bg-safe/[0.06] ring-safe/20" : pill.tone === "warn" ? "bg-warn/[0.06] ring-warn/20" : "ring-line",
                )}
              >
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="min-w-0 truncate text-fg">
                    <span className="mr-1.5 font-mono text-[11px] text-fg-subtle">{i + 1}</span>
                    {s.label}
                  </span>
                  <Pill tone={pill.tone}>{pill.text}</Pill>
                </div>
                {isReached && (
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-mono text-fg-subtle">{s.technique}</span>
                    <span className={cn("shrink-0 text-right", s.control ? (pill.tone === "safe" ? "text-safe" : "text-warn") : "text-fg-muted")}>
                      {s.control ? `${s.status === "blocked" && s.stepId !== "recovery" ? "by" : "via"} ${s.control}` : s.detail}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </Block>

      {(impactDone || stepIndex >= run.steps.length - 1) && (
        <Block title="Recovery metrics">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-fg-muted">Files encrypted</dt>
            <dd className={cn("text-right font-mono", d.lockedFiles > 0 ? "text-threat" : "text-safe")}>
              {d.entry ? `${fmtInt(d.lockedFiles)} (${Math.round((d.lockedFiles / TOTAL_FILES) * 100)}%)` : "0"}
            </dd>
            <dt className="text-fg-muted">Containment</dt>
            <dd className={cn("text-right", d.p.edr === "isolate" ? "text-safe" : d.p.edr === "alert" && d.p.irPlan ? "text-warn" : d.entry ? "text-threat" : "text-fg-subtle")}>{d.containment}</dd>
            <dt className="text-fg-muted">Data leaked</dt>
            <dd className={cn("text-right font-mono", d.leakedGb > 0 ? "text-threat" : "text-safe")}>
              {d.leakedGb > 0 ? fmtGb(d.leakedGb) : d.attemptedGb > 0 ? `0 GB (${fmtGb(d.attemptedGb)} blocked)` : "0 GB"}
            </dd>
            <dt className="text-fg-muted">Backups</dt>
            <dd className={cn("text-right", d.backupState === "destroyed" || d.backupState === "none" ? "text-threat" : "text-safe")}>
              {d.backupState === "none" ? "None" : d.backupState === "destroyed" ? "Restore points deleted" : d.backupState === "immutable" ? "Immutable · intact" : "Online · intact"}
            </dd>
            <dt className="text-fg-muted">Recovery point</dt>
            <dd className="text-right text-fg">{d.restorable ? "Last night, 01:00" : "—"}</dd>
            <dt className="text-fg-muted">Downtime</dt>
            <dd className={cn("text-right font-mono", !d.entry ? "text-safe" : d.downtimeHours > 24 ? "text-threat" : d.downtimeHours > 8 ? "text-warn" : "text-safe")}>
              {d.entry ? fmtHours(d.downtimeHours) : "None"}
            </dd>
            <dt className="text-fg-muted">Unrecoverable</dt>
            <dd className={cn("text-right font-mono", d.lostFiles > 0 ? "text-threat" : "text-safe")}>{fmtInt(d.lostFiles)} files</dd>
          </dl>
          {d.entry && (
            <p className="mt-3 text-[11px] leading-relaxed text-fg-subtle">
              Target: business back within 24 h, nothing leaked. {d.leakedGb > 0 && d.restorable ? "Backups restored the files, but they cannot un-leak the data." : ""}
            </p>
          )}
        </Block>
      )}
    </div>
  );
}
