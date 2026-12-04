import Link from "next/link";
import { LIBRARY } from "@/lib/sim/library";
import { Wordmark } from "./Logo";

export function SiteFooter() {
  const labs = LIBRARY.filter((l) => l.available);
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-[1400px] gap-10 px-6 py-12 md:grid-cols-[1.4fr_1fr_1.4fr]">
        <div className="max-w-sm">
          <Wordmark />
          <p className="mt-4 text-sm leading-relaxed text-fg-muted">
            A free cybersecurity playground. Every simulation is deterministic and runs entirely in your browser against fictional networks, users and data — no account, nothing stored, nothing touches a real system.
          </p>
        </div>
        <div>
          <div className="tabular-nums text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">Explore</div>
          <ul className="mt-3 space-y-2 text-sm text-fg-muted">
            <li><Link className="hover:text-fg" href="/library">Attack Library</Link></li>
            <li><Link className="hover:text-fg" href="/cases">Real Attacks</Link></li>
            <li><Link className="hover:text-fg" href="/paths">Learning Paths</Link></li>
            <li><Link className="hover:text-fg" href="/docs">Documentation</Link></li>
          </ul>
        </div>
        <div>
          <div className="tabular-nums text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">Labs</div>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-fg-muted">
            {labs.map((l) => (
              <li key={l.id}>
                <Link className="hover:text-fg" href={`/lab/${l.id}`}>
                  {l.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
