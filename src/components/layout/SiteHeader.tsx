"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Icon, cn } from "@/components/ui";
import { Wordmark } from "./Logo";
import { CommandPalette, useCommandPalette } from "./CommandPalette";

export const NAV = [
  { href: "/library", label: "Attack Library" },
  { href: "/cases", label: "Real Attacks" },
  { href: "/paths", label: "Learning Paths" },
  { href: "/docs", label: "Documentation" },
];

function isActive(path: string, href: string) {
  if (href === "/") return path === "/";
  if (href === "/library") return path.startsWith("/library") || path.startsWith("/lab");
  return path.startsWith(href);
}

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useCommandPalette();
  useEffect(() => setOpen(false), [path]);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-ink-900">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-6 px-4 sm:px-6">
        <Link href="/library" aria-label="CYBERLAB — Attack Library" className="shrink-0">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 rounded-xl bg-ink-800 p-1 lg:flex">
          {NAV.map((n) => {
            const on = isActive(path, n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={cn("relative rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-colors", on ? "text-ink-950" : "text-fg-muted hover:text-fg")}
              >
                {on && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-lg bg-fg" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <span className="relative">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPalette(true)}
            className="hidden h-9 w-56 items-center gap-2 rounded-xl bg-ink-900 px-3 text-[13px] text-fg-subtle ring-1 ring-inset ring-line-strong transition hover:text-fg-muted md:flex"
          >
            <Icon name="focus" className="size-3.5" />
            Jump to…
            <kbd className="ml-auto rounded-md bg-ink-800 px-1.5 py-0.5 tabular-nums text-[10px] font-semibold text-fg-muted">⌘K</kbd>
          </button>
          <Link
            href="/library"
            className="hidden h-9 items-center gap-1.5 rounded-xl bg-signal px-4 text-[13px] font-semibold text-on-signal transition-colors hover:bg-[#d6ff5c] xl:flex"
          >
            Start a lab <Icon name="arrow" className="size-3.5" />
          </Link>
          <button
            type="button"
            className="grid size-9 place-items-center rounded-lg text-fg-muted hover:bg-tint/[0.05] hover:text-fg lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name={open ? "close" : "menu"} className="size-5" />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav
            aria-label="Main mobile"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-line lg:hidden"
          >
            <div className="grid gap-1 px-4 py-3">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn("rounded-lg px-3 py-2.5 text-sm", isActive(path, n.href) ? "bg-tint/[0.05] text-fg" : "text-fg-muted")}
                >
                  {n.label}
                </Link>
              ))}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </header>
  );
}
