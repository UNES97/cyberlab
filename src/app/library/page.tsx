"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Icon, Segmented, cn } from "@/components/ui";
import { CASES } from "@/lib/cases";
import { LIBRARY, labHue, levelOrder } from "@/lib/sim/library";
import type { Level } from "@/lib/sim/types";

const LEVEL_DOTS: Record<Level, number> = { Beginner: 1, Intermediate: 2, Advanced: 3, Expert: 4 };

export default function LibraryPage() {
  const [level, setLevel] = useState<Level | "all">("all");
  const list = useMemo(() => LIBRARY.filter((l) => level === "all" || l.level === level), [level]);

  return (
    <main>
      <div className="mx-auto max-w-[1240px] px-6 pb-20 pt-10">
        {/* Hero */}
        <header className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-md bg-ink-900 px-2.5 py-1 tabular-nums text-[11px] font-medium uppercase tracking-[0.12em] text-fg-muted ring-1 ring-inset ring-line">
              <span className="size-1.5 rounded-full bg-signal" /> sim online · {LIBRARY.filter((l) => l.available).length} labs · no sign-up
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-[1.05] tracking-[-0.035em] text-fg sm:text-[52px]">
              Break it. Watch it.
              <br />
              <span className="text-signal">Then fix it.</span>
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-fg-muted">
              Every attack, from first packet to fix — in a 3D playground where nothing is real and everything is explained.
            </p>
          </div>
          <div className="flex gap-3">
            {[
              { n: LIBRARY.length, l: "attack labs" },
              { n: CASES.length, l: "real incidents" },
              { n: 4, l: "modes per lab" },
            ].map((s) => (
              <div key={s.l} className="min-w-[104px] rounded-2xl bg-ink-900 px-4 py-3 ring-1 ring-inset ring-line">
                <div className="tabular-nums text-2xl font-bold tabular-nums text-fg">{String(s.n).padStart(2, "0")}</div>
                <div className="tabular-nums text-[10.5px] uppercase tracking-[0.1em] text-fg-subtle">{s.l}</div>
              </div>
            ))}
          </div>
        </header>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <div className="-mx-6 max-w-[100vw] overflow-x-auto px-6 sm:mx-0 sm:px-0">
            <Segmented
              label="Filter by level"
              size="sm"
              value={level}
              onChange={setLevel}
              options={[{ value: "all" as const, label: "All levels" }, ...levelOrder.map((l) => ({ value: l, label: l }))]}
            />
          </div>
          <span className="ml-auto hidden items-center gap-1.5 text-xs text-fg-subtle sm:flex">
            Tip: press <kbd className="rounded-md bg-ink-900 px-1.5 py-0.5 tabular-nums text-[11px] text-fg ring-1 ring-inset ring-line-strong">⌘K</kbd> to jump anywhere
          </span>
        </div>

        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((l) => {
            const hue = labHue(l.id);
            return (
              <li key={l.id}>
                <Link
                  href={`/lab/${l.id}`}
                  style={{ "--hue": hue } as React.CSSProperties}
                  className="cl-lab-card group relative flex h-full flex-col overflow-hidden rounded-2xl bg-ink-900 p-5 ring-1 ring-inset ring-line transition duration-200"
                >
                  <div className="flex items-start justify-between">
                    <span className="grid size-12 place-items-center rounded-xl tabular-nums text-xl font-bold" style={{ background: `color-mix(in srgb, ${hue} 18%, transparent)`, color: hue, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${hue} 45%, transparent)` }}>
                      {l.code}
                    </span>
                    <span className="flex items-center gap-1" title={l.level} aria-label={`Level: ${l.level}`}>
                      {[1, 2, 3, 4].map((d) => (
                        <span key={d} className="h-1.5 w-3.5 rounded-full" style={{ background: d <= LEVEL_DOTS[l.level] ? hue : "rgb(255 255 255 / 0.1)" }} />
                      ))}
                    </span>
                  </div>
                  <div className="mt-4 tabular-nums text-[10.5px] font-semibold uppercase tracking-[0.14em]" style={{ color: `color-mix(in srgb, ${hue} 70%, #fff)` }}>
                    {l.category}
                  </div>
                  <h2 className="mt-1 text-[18px] font-bold leading-snug tracking-tight text-fg">{l.title}</h2>
                  <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-fg-muted">{l.blurb}</p>
                  <div className="mt-5 flex items-center justify-between border-t border-line pt-3.5 text-xs">
                    <span className="tabular-nums text-[11px] text-fg-subtle">
                      {l.level.toUpperCase()} · {l.minutes}MIN
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-fg transition group-hover:gap-2" style={{ color: hue }}>
                      Open <Icon name="arrow" className="size-3.5" />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <SiteFooter />
    </main>
  );
}
