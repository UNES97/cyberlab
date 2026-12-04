import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Icon } from "@/components/ui";
import { CASES } from "@/lib/cases";
import { LIBRARY, labHue } from "@/lib/sim/library";

export const metadata: Metadata = { title: "Real attacks" };

export default function CasesPage() {
  const sorted = [...CASES].sort((a, b) => b.year - a.year);
  return (
    <main>
      <div className="mx-auto max-w-[1200px] px-6 pb-20 pt-12">
        <PageHeader eyebrow="Real attacks" title="Attacks that really happened, replayed step by step.">
          Ten well-documented incidents. Each one is replayed in 3D on the matching lab — first as it happened, then with the fix that would have stopped it. Facts come from public reports, linked on every page.
        </PageHeader>

        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {sorted.map((c) => {
            const lab = LIBRARY.find((l) => l.id === c.scenarioId);
            return (
              <li key={c.id} className="min-w-0">
                <Link href={`/cases/${c.id}`} style={{ "--hue": labHue(c.scenarioId) } as React.CSSProperties} className="cl-lab-card group flex h-full flex-col rounded-2xl bg-ink-900 p-5 ring-1 ring-inset ring-line transition duration-200">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
                    <span className="tabular-nums text-xs font-semibold text-fg-subtle">{c.year}</span>
                    <span className="text-xs text-fg-subtle">·</span>
                    <span className="min-w-0 truncate text-xs font-medium text-fg-muted">{c.org}</span>
                    {lab && (
                      <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ color: `color-mix(in srgb, ${labHue(c.scenarioId)} 70%, #fff)`, background: `color-mix(in srgb, ${labHue(c.scenarioId)} 16%, #0f1112)` }}>
                        <span className="size-1.5 rounded-full" style={{ background: labHue(c.scenarioId) }} />
                        {lab.title}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-3 text-[17px] font-semibold leading-snug text-fg">{c.title}</h2>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-fg-muted">{c.hook}</p>
                  <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-signal">
                    Watch the replay <Icon name="arrow" className="size-3.5 transition group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <p className="mt-8 max-w-3xl text-xs leading-relaxed text-fg-subtle">
          The replays are simplified models running on fictional systems — they show how each technique works, not the exact infrastructure involved. Where reports disagree on a detail, the case page says so.
        </p>
      </div>
      <SiteFooter />
    </main>
  );
}
