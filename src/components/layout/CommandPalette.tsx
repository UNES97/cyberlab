"use client";

import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, cn } from "@/components/ui";
import { CASES } from "@/lib/cases";
import { LIBRARY, labHue } from "@/lib/sim/library";

interface Item {
  id: string;
  group: string;
  title: string;
  hint: string;
  href: string;
  badge: string;
  color: string;
}

const ITEMS: Item[] = [
  ...LIBRARY.map((l) => ({ id: "lab-" + l.id, group: "Labs", title: l.title, hint: `${l.level} · ${l.category}`, href: `/lab/${l.id}`, badge: l.code, color: labHue(l.id) })),
  ...CASES.map((c) => ({ id: "case-" + c.id, group: "Real attacks", title: c.title, hint: `${c.year} · ${c.org}`, href: `/cases/${c.id}`, badge: String(c.year).slice(2), color: labHue(c.scenarioId) })),
  { id: "p-lib", group: "Pages", title: "Attack Library", hint: "All labs", href: "/library", badge: "◆", color: "#18181b" },
  { id: "p-cases", group: "Pages", title: "Real Attacks", hint: "Incidents replayed in 3D", href: "/cases", badge: "◆", color: "#18181b" },
  { id: "p-paths", group: "Pages", title: "Learning Paths", hint: "Suggested routes", href: "/paths", badge: "◆", color: "#18181b" },
  { id: "p-docs", group: "Pages", title: "Documentation", hint: "How it works, glossary, FAQ", href: "/docs", badge: "◆", color: "#18181b" },
];

export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return [open, setOpen] as const;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return ITEMS;
    return ITEMS.filter((i) => `${i.title} ${i.hint} ${i.group}`.toLowerCase().includes(t));
  }, [q]);

  useEffect(() => {
    if (open) {
      setQ("");
      setSel(0);
      setTimeout(() => input.current?.focus(), 10);
    }
  }, [open]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const go = (i?: Item) => {
    if (!i) return;
    onClose();
    router.push(i.href);
  };

  let lastGroup = "";
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[90] flex items-start justify-center bg-[#18181b]/25 px-4 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onMouseDown={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Jump to"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.2, 0.7, 0.2, 1] }}
            className="w-full max-w-[560px] overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-float)] ring-1 ring-line"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Icon name="focus" className="size-4 text-fg-subtle" />
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(s + 1, results.length - 1)));
                  else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(s - 1, 0)));
                  else if (e.key === "Enter") go(results[sel]);
                  else if (e.key === "Escape") onClose();
                }}
                placeholder="Jump to a lab, a real attack or a page…"
                aria-label="Search"
                className="h-14 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-fg-subtle"
              />
              <kbd className="rounded-md px-1.5 py-0.5 font-mono text-[10px] text-fg-subtle ring-1 ring-inset ring-line-strong">ESC</kbd>
            </div>
            <ul ref={listRef} className="max-h-[min(420px,60vh)] overflow-y-auto p-2" role="listbox">
              {results.length === 0 && <li className="px-3 py-8 text-center text-sm text-fg-subtle">Nothing matches “{q}”.</li>}
              {results.map((r, i) => {
                const header = r.group !== lastGroup ? ((lastGroup = r.group), r.group) : null;
                return (
                  <li key={r.id}>
                    {header && <div className="px-3 pb-1.5 pt-3 text-[10.5px] font-bold uppercase tracking-[0.14em] text-fg-subtle">{header}</div>}
                    <button
                      type="button"
                      data-i={i}
                      role="option"
                      aria-selected={i === sel}
                      onMouseMove={() => setSel(i)}
                      onClick={() => go(r)}
                      className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", i === sel && "bg-ink-800")}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg text-[12px] font-bold text-white" style={{ background: r.color }}>
                        {r.badge}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold text-fg">{r.title}</span>
                        <span className="block truncate text-xs text-fg-muted">{r.hint}</span>
                      </span>
                      {i === sel && <Icon name="arrow" className="size-4 text-fg-subtle" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center gap-4 border-t border-line bg-ink-850 px-4 py-2 text-[11px] text-fg-subtle">
              <span>↑↓ to move</span>
              <span>↵ to open</span>
              <span className="ml-auto">{results.length} result{results.length === 1 ? "" : "s"}</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
