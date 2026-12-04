"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import type { NodeVisualState, TopologyNode } from "@/lib/sim/types";
import { COMPONENTS } from "@/lib/sim/catalog";
import { LIBRARY } from "@/lib/sim/library";
import { Eyebrow, Icon } from "@/components/ui";
import { STATE_COLOR, STATE_LABEL } from "@/components/three/palette";

export function NodeInfo({ node, state, note, onClose, currentLab }: { node: TopologyNode; state: NodeVisualState; note?: string; onClose: () => void; currentLab?: string }) {
  const info = COMPONENTS[node.kind];
  const labs = info.labs.map((id) => LIBRARY.find((l) => l.id === id)).filter((l) => l && l.available && l.id !== currentLab);
  return (
    <motion.aside
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 12 }}
      transition={{ duration: 0.2 }}
      aria-label={`${node.label} details`}
      className="cl-panel absolute right-3 top-3 z-10 max-h-[calc(100%-1.5rem)] w-[min(340px,calc(100%-1.5rem))] overflow-y-auto rounded-xl p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <Eyebrow>{info.title}</Eyebrow>
          <h3 className="mt-1 text-base font-semibold text-fg">{node.label}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="grid size-7 place-items-center rounded-lg text-fg-muted hover:bg-tint/[0.06] hover:text-fg">
          <Icon name="close" />
        </button>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs">
        <span className="size-2 rounded-full" style={{ background: STATE_COLOR[state] }} />
        <span className="text-fg">{STATE_LABEL[state]}</span>
        {note && <span className="tabular-nums text-fg-muted">· {note}</span>}
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-fg-muted">{info.role}</p>
      {node.props && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-ink-950/50 p-2.5 text-xs ring-1 ring-inset ring-line">
          {Object.entries(node.props).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-fg-subtle">{k}</dt>
              <dd className="tabular-nums text-fg-muted">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-threat/80">Common risks</div>
          <ul className="mt-1.5 space-y-1 text-xs text-fg-muted">
            {info.risks.map((r) => (
              <li key={r} className="flex gap-1.5"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-threat/70" />{r}</li>
            ))}
          </ul>
        </div>
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-safe/80">Good practice</div>
          <ul className="mt-1.5 space-y-1 text-xs text-fg-muted">
            {info.practices.map((r) => (
              <li key={r} className="flex gap-1.5"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-safe/70" />{r}</li>
            ))}
          </ul>
        </div>
      </div>
      {labs.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="text-[11px] text-fg-subtle">Related labs</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {labs.map((l) => (
              <Link key={l!.id} href={`/lab/${l!.id}`} className="inline-flex items-center gap-1 rounded-lg bg-tint/[0.04] px-2.5 py-1 text-xs text-fg ring-1 ring-inset ring-line-strong hover:bg-tint/[0.08]">
                {l!.title} <Icon name="arrow" className="size-3" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </motion.aside>
  );
}
