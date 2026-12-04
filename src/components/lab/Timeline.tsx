"use client";

import type { SimStep } from "@/lib/sim/types";
import { Icon, cn, toneBg, toneText } from "@/components/ui";
import { stepDuration, type Playback } from "./usePlayback";

export function Timeline({ steps, pb, disabled }: { steps: SimStep[]; pb: Playback; disabled?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3 border-t border-line bg-ink-900 px-3 py-2.5 sm:px-4", disabled && "pointer-events-none opacity-40")}>
      <div className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={pb.prev} disabled={pb.index === 0} aria-label="Previous step" className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-tint/[0.06] hover:text-fg disabled:opacity-30">
          <Icon name="prev" />
        </button>
        <button
          type="button"
          onClick={pb.toggle}
          aria-label={pb.playing ? "Pause" : "Play"}
          className="grid size-9 place-items-center rounded-full bg-signal text-on-signal transition-colors hover:bg-[#d6ff5c]"
        >
          <Icon name={pb.playing ? "pause" : "play"} />
        </button>
        <button type="button" onClick={pb.next} disabled={pb.index >= steps.length - 1} aria-label="Next step" className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-tint/[0.06] hover:text-fg disabled:opacity-30">
          <Icon name="next" />
        </button>
        <button type="button" onClick={() => pb.restart(true)} aria-label="Replay from start" className="hidden size-8 place-items-center rounded-lg text-fg-muted hover:bg-tint/[0.06] hover:text-fg sm:grid">
          <Icon name="restart" />
        </button>
      </div>

      <ol className="flex min-w-0 flex-1 gap-1.5" aria-label="Attack timeline">
        {steps.map((s, i) => {
          const current = i === pb.index;
          const done = i < pb.index;
          const dur = stepDuration(s);
          return (
            <li key={s.id} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => pb.goTo(i)}
                aria-current={current ? "step" : undefined}
                aria-label={`Step ${i + 1}: ${s.title}${s.skipped ? " (not reached)" : ""}`}
                className="group block w-full text-left"
              >
                <div className="relative h-1.5 overflow-hidden rounded-full bg-tint/[0.08]">
                  {done && <div className={cn("absolute inset-0", s.skipped ? "bg-tint/15" : toneBg[s.tone], "opacity-70")} />}
                  {current && (
                    <div
                      key={`${s.id}-${pb.playing}-${pb.elapsed}`}
                      className={cn("absolute inset-y-0 left-0", s.skipped ? "bg-tint/25" : toneBg[s.tone])}
                      style={
                        pb.playing
                          ? { width: "100%", transformOrigin: "left", animation: `cl-fill ${dur}ms linear both`, animationDelay: `-${pb.elapsed}ms` }
                          : { width: "100%" }
                      }
                    />
                  )}
                </div>
                <div className="mt-1.5 hidden items-center gap-1.5 md:flex">
                  <span className={cn("tabular-nums text-[10px] tabular-nums", current ? toneText[s.tone] : "text-fg-subtle")}>{String(i + 1).padStart(2, "0")}</span>
                  <span className={cn("truncate text-[11px]", current ? "text-fg" : s.skipped ? "text-fg-subtle line-through" : "text-fg-muted group-hover:text-fg")}>{s.title}</span>
                </div>
              </button>
            </li>
          );
        })}
      </ol>
      <style>{`@keyframes cl-fill { from { transform: scaleX(0) } to { transform: scaleX(1) } }`}</style>
    </div>
  );
}
