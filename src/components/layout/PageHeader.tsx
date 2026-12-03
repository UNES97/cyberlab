import type { ReactNode } from "react";
import { Eyebrow } from "@/components/ui";

export function PageHeader({ eyebrow, title, children, aside }: { eyebrow: string; title: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="flex flex-col gap-6 border-b border-line pb-8 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-fg sm:text-4xl">{title}</h1>
        {children && <div className="mt-3 text-[15px] leading-relaxed text-fg-muted">{children}</div>}
      </div>
      {aside}
    </header>
  );
}
