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
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-fg-muted ring-1 ring-inset ring-line">
              <span className="size-1.5 rounded-full bg-safe" /> {LIBRARY.filter((l) => l.available).length} labs · fully simulated · no sign-up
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
              <div key={s.l} className="min-w-[104px] rounded-2xl bg-white px-4 py-3 ring-1 ring-inset ring-line">
                <div className="text-2xl font-bold tabular-nums text-fg">{s.n}</div>
                <div className="text-xs text-fg-muted">{s.l}</div>
              </div>
            ))}
          </div>
        </header>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Segmented
            label="Filter by level"
            size="sm"
            value={level}
            onChange={setLevel}
            options={[{ value: "all" as const, label: "All levels" }, ...levelOrder.map((l) => ({ value: l, label: l }))]}
          />
          <span className="ml-auto hidden items-center gap-1.5 text-xs text-fg-subtle sm:flex">
            Tip: press <kbd className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] text-fg ring-1 ring-inset ring-line-strong">⌘K</kbd> to jump anywhere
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
                  className="cl-lab-card group relative flex h-full flex-col overflow-hidden rounded-2xl bg-white p-5 ring-1 ring-inset ring-line transition duration-200 hover:-translate-y-0.5"
                >
                  <div className="flex items-start justify-between">
                    <span className="grid size-12 place-items-center rounded-xl text-xl font-bold text-white" style={{ background: hue }}>
                      {l.code}
                    </span>
                    <span className="flex items-center gap-1" title={l.level} aria-label={`Level: ${l.level}`}>
                      {[1, 2, 3, 4].map((d) => (
                        <span key={d} className="h-1.5 w-3.5 rounded-full" style={{ background: d <= LEVEL_DOTS[l.level] ? hue : "rgb(24 24 27 / 0.08)" }} />
                      ))}
                    </span>
                  </div>
                  <div className="mt-4 text-[11px] font-bold uppercase tracking-[0.12em]" style={{ color: `color-mix(in srgb, ${hue} 80%, #000)` }}>
                    {l.category}
                  </div>
                  <h2 className="mt-1 text-[18px] font-bold leading-snug tracking-tight text-fg">{l.title}</h2>
                  <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-fg-muted">{l.blurb}</p>
                  <div className="mt-5 flex items-center justify-between border-t border-line pt-3.5 text-xs">
                    <span className="font-medium text-fg-subtle">
                      {l.level} · ~{l.minutes} min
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
