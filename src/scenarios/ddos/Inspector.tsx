"use client";

import type { InspectorProps } from "@/lib/sim/types";
import { Eyebrow, Meter, cn } from "@/components/ui";
import { BUDGET, SCALE_AT, type Snapshot } from "./model";
import type { DdosData } from "./sim";

function Chart({ series, t, attackLabel }: { series: Snapshot[]; t: number; attackLabel: string }) {
  const W = 320;
  const H = 120;
  const pad = { l: 28, r: 8, t: 8, b: 18 };
  const x = (time: number) => pad.l + (time / 90) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v) * (H - pad.t - pad.b);
  const success = series.map((s, i) => `${i ? "L" : "M"}${x(s.t).toFixed(1)},${y(s.legitSuccess).toFixed(1)}`).join(" ");
  const attack = `M${x(0)},${y(0)} ` + series.map((s) => `L${x(s.t).toFixed(1)},${y(s.level * 0.9).toFixed(1)}`).join(" ") + ` L${x(90)},${y(0)} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Customer success rate over 90 seconds, with ${attackLabel} attack level`}>
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="rgba(15,23,42,0.08)" strokeDasharray={v === 0 ? undefined : "2 3"} />
          <text x={pad.l - 6} y={y(v) + 3} fontSize="9" textAnchor="end" fill="#8a95ab" className="font-mono">
            {v * 100}%
          </text>
        </g>
      ))}
      {[0, 30, 60, 90].map((s) => (
        <text key={s} x={x(s)} y={H - 4} fontSize="9" textAnchor="middle" fill="#8a95ab" className="font-mono">
          {s}s
        </text>
      ))}
      <path d={attack} fill="rgba(225,29,72,0.10)" stroke="rgba(225,29,72,0.55)" strokeWidth="1" />
      <line x1={x(SCALE_AT)} x2={x(SCALE_AT)} y1={pad.t} y2={H - pad.b} stroke="rgba(37,99,235,0.45)" strokeDasharray="3 3" />
      <text x={x(SCALE_AT) + 3} y={pad.t + 8} fontSize="8.5" fill="#7c3aed" className="font-mono">
        autoscaler
      </text>
      <path d={success} fill="none" stroke="#059669" strokeWidth="2" strokeLinejoin="round" />
      <line x1={x(t)} x2={x(t)} y1={pad.t} y2={H - pad.b} stroke="#18181b" strokeWidth="1" />
      <circle cx={x(t)} cy={y(series.reduce((a, s) => (Math.abs(s.t - t) < Math.abs(a.t - t) ? s : a)).legitSuccess)} r="3.5" fill="#18181b" />
    </svg>
  );
}

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`);

export function DdosInspector({ run, stepIndex }: InspectorProps<DdosData>) {
  const d = run.data;
  const s = d.snaps[Math.min(stepIndex, d.snaps.length - 1)];
  const t = d.stepTimes[Math.min(stepIndex, d.stepTimes.length - 1)];
  const attackName = d.p.attack === "udp" ? "UDP amplification" : d.p.attack === "syn" ? "SYN flood" : "HTTP flood";
  const unit = d.p.attack === "udp" ? "Gbps" : d.p.attack === "syn" ? "SYN/s" : "req/s";
  const rawVal = d.p.attack === "udp" ? s.raw.gbps : d.p.attack === "syn" ? s.raw.synPps : s.raw.rps;
  const edgeVal = d.p.attack === "udp" ? s.afterEdge.gbps : d.p.attack === "syn" ? s.afterEdge.synPps : s.afterEdge.rps;
  const originVal = edgeVal * (1 - s.linkLoss);
  const layers = [
    { label: "Launched by botnet", v: rawVal },
    { label: d.p.cdn || d.p.rateLimit || d.p.botFilter ? "After edge filters" : "No edge filtering", v: edgeVal },
    { label: "Through the uplink", v: originVal },
  ];
  const maxV = Math.max(1, ...layers.map((l) => l.v));

  return (
    <div className="space-y-3">
      <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
        <div className="mb-1 flex items-center justify-between">
          <Eyebrow>Customer success · 90 s</Eyebrow>
          <span className="font-mono text-[11px] text-fg-subtle">t = {t}s</span>
        </div>
        <Chart series={d.series} t={t} attackLabel={attackName} />
        <div className="mt-1 flex gap-4 text-[11px] text-fg-subtle">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-safe" /> customer success</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm bg-threat/30" /> attack level</span>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
        <Meter label="Customer success" value={s.legitSuccess} display={`${(s.legitSuccess * 100).toFixed(1)}%`} tone={s.legitSuccess >= 0.99 ? "safe" : s.legitSuccess >= 0.8 ? "warn" : "danger"} />
        <Meter label="p95 latency" value={Math.min(1, s.p95 / 4000)} display={s.p95 >= 4000 ? "timeouts" : `${Math.round(s.p95)} ms`} tone={s.p95 <= 300 ? "safe" : s.p95 <= 800 ? "warn" : "danger"} />
        <Meter label="Uplink (10 Gbps)" value={Math.min(1, s.linkUtil)} display={`${Math.round(Math.min(s.linkUtil, 9.99) * 100)}%`} tone={s.linkLoss > 0 ? "danger" : s.linkUtil > 0.8 ? "warn" : "info"} />
        <Meter label="Server CPU" value={Math.min(1, s.cpu)} display={`${Math.round(Math.min(s.cpu, 9.99) * 100)}%`} tone={s.cpu > 1 ? "danger" : s.cpu > 0.85 ? "warn" : "info"} />
        <div className="col-span-2 flex items-baseline justify-between border-t border-line pt-2.5 text-xs">
          <span className="text-fg-muted">
            Instances <span className="font-mono text-fg">{s.instances}</span>
            {s.synFail > 0.01 && <span className="ml-2 text-threat">· backlog full ({Math.round(s.synFail * 100)}% SYNs dropped)</span>}
          </span>
          <span className={cn("font-mono", s.costPerHour > BUDGET ? "text-warn" : "text-fg-muted")}>${s.costPerHour.toFixed(2)}/h</span>
        </div>
      </section>

      <section className="rounded-xl bg-ink-950/60 p-3.5 ring-1 ring-inset ring-line">
        <Eyebrow className="mb-2.5">Attack traffic per layer ({unit})</Eyebrow>
        <div className="space-y-2">
          {layers.map((l) => (
            <div key={l.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-xs">
              <span className="text-fg-muted">{l.label}</span>
              <span className="font-mono tabular-nums text-fg">{s.level === 0 ? "0" : fmt(l.v)}</span>
              <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-tint/[0.05]">
                <div className="h-full rounded-full bg-threat/70 transition-[width] duration-500" style={{ width: `${s.level === 0 ? 0 : (l.v / maxV) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
