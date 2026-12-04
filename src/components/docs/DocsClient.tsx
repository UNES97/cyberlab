"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/components/ui";
import { GLOSSARY } from "@/lib/glossary";
import { LIBRARY } from "@/lib/sim/library";

/** Sticky section navigation that highlights the section in view. */
export function DocsNav({ sections }: { sections: { id: string; label: string }[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e);
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-80px 0px -70% 0px" },
    );
    els.forEach((e) => obs.observe(e));
    return () => obs.disconnect();
  }, [sections]);
  return (
    <nav aria-label="Documentation sections" className="sticky top-20">
      <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">On this page</div>
      <ul className="space-y-0.5 border-l border-line">
        {sections.map((s) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              aria-current={active === s.id ? "location" : undefined}
              className={cn(
                "-ml-px block border-l py-1.5 pl-4 text-[13px] transition-colors",
                active === s.id ? "border-signal font-medium text-fg" : "border-transparent text-fg-muted hover:text-fg",
              )}
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function GlossarySearch() {
  const [q, setQ] = useState("");
  const terms = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...GLOSSARY].sort((a, b) => a.term.localeCompare(b.term)).filter((g) => !needle || (g.term + " " + g.def).toLowerCase().includes(needle));
  }, [q]);
  return (
    <div>
      <label className="block">
        <span className="sr-only">Search the glossary</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search ${GLOSSARY.length} terms…`}
          className="h-10 w-full rounded-lg border border-line-strong bg-ink-900 px-3.5 text-sm text-fg placeholder:text-fg-subtle focus:border-signal focus:outline-none sm:w-80"
        />
      </label>
      <dl className="mt-5 divide-y divide-line rounded-xl border border-line bg-ink-900">
        {terms.map((g) => {
          const lab = g.lab ? LIBRARY.find((l) => l.id === g.lab) : undefined;
          return (
            <div key={g.term} className="grid gap-1 px-4 py-3.5 sm:grid-cols-[200px_1fr] sm:gap-6">
              <dt className="text-sm font-semibold text-fg">{g.term}</dt>
              <dd className="text-sm leading-relaxed text-fg-muted">
                {g.def}
                {lab && (
                  <Link href={`/lab/${lab.id}`} className="ml-1.5 whitespace-nowrap text-signal hover:underline">
                    {lab.title} lab →
                  </Link>
                )}
              </dd>
            </div>
          );
        })}
        {terms.length === 0 && <p className="px-4 py-6 text-sm text-fg-muted">No terms match “{q}”.</p>}
      </dl>
    </div>
  );
}
