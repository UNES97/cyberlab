"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Icon, Pill, Segmented, cn } from "@/components/ui";
import { LIBRARY, levelOrder } from "@/lib/sim/library";
import type { Level } from "@/lib/sim/types";

export default function LibraryPage() {
  const [level, setLevel] = useState<Level | "all">("all");
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const list = useMemo(
    () => LIBRARY.filter((l) => (level === "all" || l.level === level) && (!onlyAvailable || l.available)),
    [level, onlyAvailable],
  );

  return (
    <main>
      <div className="mx-auto max-w-[1200px] px-6 pb-20 pt-12">
        <PageHeader eyebrow="Attack Library" title="Every attack, from first packet to fix.">
          Each lab is a self-contained simulated environment with a guided walkthrough, a sandbox to experiment in, a defense mission and a knowledge check.
        </PageHeader>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Segmented
            label="Filter by level"
            size="sm"
            value={level}
            onChange={setLevel}
            options={[{ value: "all" as const, label: "All levels" }, ...levelOrder.map((l) => ({ value: l, label: l }))]}
          />
          <button
            type="button"
            aria-pressed={onlyAvailable}
            onClick={() => setOnlyAvailable((v) => !v)}
            className={cn("rounded-xl px-3 py-1.5 text-xs ring-1 ring-inset", onlyAvailable ? "bg-signal/10 text-signal ring-signal/30" : "text-fg-muted ring-line hover:text-fg")}
          >
            Playable only
          </button>
          <span className="ml-auto font-mono text-[11px] text-fg-subtle">
            {LIBRARY.filter((l) => l.available).length} interactive labs · free · no sign-up
          </span>
        </div>

        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-2xl ring-1 ring-inset ring-line">
          {list.map((l) => {
            const body = (
              <div className={cn("grid gap-4 px-5 py-5 transition sm:grid-cols-[56px_1fr_auto] sm:items-center", l.available ? "hover:bg-tint/[0.025]" : "opacity-55")}>
                <span className={cn("grid size-12 place-items-center rounded-xl font-mono text-lg font-semibold ring-1 ring-inset", l.available ? "bg-signal/10 text-signal ring-signal/25" : "bg-tint/[0.03] text-fg-subtle ring-line")}>{l.code}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[17px] font-semibold text-fg">{l.title}</h2>
                    <Pill tone="neutral">{l.level}</Pill>
                    {!l.available && <Pill tone="warn">In development</Pill>}
                  </div>
                  <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-fg-muted">{l.blurb}</p>
                  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-fg-subtle">
                    <span>{l.category}</span>
                    <span>~{l.minutes} min</span>
                    {l.standards.map((s) => (
                      <span key={s}>{s}</span>
                    ))}
                  </div>
                </div>
                {l.available && (
                  <div className="flex items-center gap-5 sm:justify-end">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-signal">
                      Open lab <Icon name="arrow" className="size-3.5" />
                    </span>
                  </div>
                )}
              </div>
            );
            return (
              <li key={l.id}>
                {l.available ? (
                  <Link href={`/lab/${l.id}`} className="block focus-visible:outline-offset-[-2px]">
                    {body}
                  </Link>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <SiteFooter />
    </main>
  );
}
