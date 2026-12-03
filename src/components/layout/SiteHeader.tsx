"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Icon, cn } from "@/components/ui";
import { Wordmark } from "./Logo";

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
  useEffect(() => setOpen(false), [path]);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-white">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-6 px-4 sm:px-6">
        <Link href="/library" aria-label="CYBERLAB — Attack Library" className="shrink-0">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(path, n.href) ? "page" : undefined}
              className={cn(
                "relative rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
                isActive(path, n.href) ? "text-fg" : "text-fg-muted hover:text-fg",
              )}
            >
              {n.label}
              {isActive(path, n.href) && <motion.span layoutId="nav-underline" className="absolute inset-x-3 -bottom-[13px] h-px bg-signal" />}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-xs font-medium text-fg-subtle md:flex">
            <Icon name="lock" className="size-3.5" /> Free · no sign-up · fully simulated
          </span>
          <Link
            href="/library"
            className="hidden h-9 items-center gap-1.5 rounded-lg bg-signal px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#6d28d9] sm:flex"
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
    </header>
  );
}
