"use client";

import { motion } from "framer-motion";
import type { OutcomeStatus, SimOutcome, Tone } from "@/lib/sim/types";
import { Dot, Eyebrow, cn, toneText } from "@/components/ui";

export const statusTone: Record<OutcomeStatus, Tone> = {
  normal: "info",
  blocked: "safe",
  mitigated: "safe",
  degraded: "warn",
  compromised: "danger",
};
export const statusLabel: Record<OutcomeStatus, string> = {
  normal: "Normal operation",
  blocked: "Attack blocked",
  mitigated: "Attack mitigated",
  degraded: "Partially successful",
  compromised: "Attack succeeded",
};

const ring: Record<Tone, string> = {
  info: "ring-line bg-ink-900",
  warn: "ring-warn/25 bg-warn/[0.04]",
  danger: "ring-threat/25 bg-threat/[0.04]",
  safe: "ring-safe/25 bg-safe/[0.04]",
};

export function OutcomeCard({ outcome, compact }: { outcome: SimOutcome; compact?: boolean }) {
  const tone = statusTone[outcome.status];
  return (
    <motion.section
      key={outcome.headline}
      initial={{ opacity: 0.4, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      aria-live="polite"
      className={cn("rounded-xl p-4 ring-1 ring-inset", ring[tone])}
    >
      <div className="flex items-center gap-2">
        <Dot tone={tone} pulse={outcome.status === "compromised"} />
        <Eyebrow className={toneText[tone]}>{statusLabel[outcome.status]}</Eyebrow>
      </div>
      <h3 className="mt-2 text-[15px] font-semibold leading-snug text-fg">{outcome.headline}</h3>
      {!compact && <p className="mt-1.5 text-[13px] leading-relaxed text-fg-muted">{outcome.summary}</p>}
      {outcome.impacts.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3">
          {outcome.impacts.slice(0, compact ? 2 : 4).map((im) => (
            <div key={im.label} className="min-w-0">
              <dt className="text-[11px] text-fg-subtle">{im.label}</dt>
              <dd className={cn("truncate text-[13px] font-medium", toneText[im.tone])} title={im.value}>
                {im.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </motion.section>
  );
}
