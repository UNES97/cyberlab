"use client";

import Link from "next/link";
import { clsx, type ClassValue } from "clsx";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { Tone } from "@/lib/sim/types";

export function cn(...v: ClassValue[]) {
  return clsx(v);
}

export const toneText: Record<Tone, string> = {
  info: "text-signal",
  warn: "text-warn",
  danger: "text-threat",
  safe: "text-safe",
};
export const toneBg: Record<Tone, string> = {
  info: "bg-signal",
  warn: "bg-warn",
  danger: "bg-threat",
  safe: "bg-safe",
};
export const toneSoft: Record<Tone, string> = {
  info: "bg-signal/10 text-signal ring-signal/25",
  warn: "bg-warn/10 text-warn ring-warn/25",
  danger: "bg-threat/10 text-threat ring-threat/25",
  safe: "bg-safe/10 text-safe ring-safe/25",
};

/* ---------------- Button ---------------- */

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variantCls: Record<Variant, string> = {
  primary:
    "bg-signal text-on-signal hover:bg-[#d6ff5c]",
  secondary: "bg-ink-850 text-fg ring-1 ring-inset ring-line-strong hover:bg-ink-700",
  ghost: "text-fg-muted hover:text-fg hover:bg-tint/[0.05]",
  danger: "bg-threat/15 text-threat ring-1 ring-inset ring-threat/30 hover:bg-threat/25",
};
const sizeCls: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-[15px] gap-2.5 rounded-xl",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  href?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", href, className, children, ...rest },
  ref,
) {
  const cls = cn(
    "inline-flex select-none items-center justify-center font-medium whitespace-nowrap transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40",
    variantCls[variant],
    sizeCls[size],
    className,
  );
  if (href) {
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button ref={ref} className={cls} {...rest}>
      {children}
    </button>
  );
});

/* ---------------- Pill ---------------- */

export function Pill({ tone = "info", children, className }: { tone?: Tone | "neutral"; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
        tone === "neutral" ? "bg-tint/[0.04] text-fg-muted ring-line-strong" : toneSoft[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Dot({ tone = "info", pulse, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2 shrink-0", className)}>
      <span className={cn("relative inline-flex size-2 rounded-full", toneBg[tone])} />
    </span>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("tabular-nums text-[11px] font-semibold uppercase tracking-[0.16em] text-signal", className)}>
      {children}
    </div>
  );
}

/* ---------------- Toggle ---------------- */

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-tint/[0.03] disabled:opacity-40"
    >
      <span
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full ring-1 ring-inset transition-colors",
          checked ? "bg-safe ring-safe" : "bg-tint/[0.12] ring-line-strong",
        )}
      >
        <span
          className={cn(
            "inline-block size-3.5 rounded-full bg-ink-900 transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-[3px]",
          )}
        />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-relaxed text-fg-muted">{description}</span>}
      </span>
    </button>
  );
}

/* ---------------- Segmented ---------------- */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size = "md",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-xl bg-ink-800 p-1 ring-1 ring-inset ring-line", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative flex-1 whitespace-nowrap rounded-lg font-medium transition-colors",
              size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-[13px]",
              active ? "bg-ink-900 text-fg ring-1 ring-inset ring-line-strong" : "text-fg-muted hover:text-fg",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Slider ---------------- */

export function Slider({
  value,
  onChange,
  min,
  max,
  step,
  label,
  display,
  description,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  label: string;
  display: string;
  description?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block px-3 py-2.5">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-fg">{label}</span>
        <span className="tabular-nums text-xs tabular-nums text-signal">{display}</span>
      </span>
      {description && <span className="mt-0.5 block text-xs leading-relaxed text-fg-muted">{description}</span>}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="cl-range mt-2.5 w-full"
        style={{ ["--pct" as string]: `${pct}%` }}
      />
    </label>
  );
}

/* ---------------- Meter ---------------- */

export function Meter({ value, tone = "info", label, display }: { value: number; tone?: Tone; label: string; display: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-fg-muted">{label}</span>
        <span className={cn("tabular-nums tabular-nums", toneText[tone])}>{display}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-tint/[0.08]" role="meter" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn("h-full rounded-full transition-[width] duration-500", toneBg[tone])} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
      </div>
    </div>
  );
}

/* ---------------- Icons (inline, stroke) ---------------- */

const icons = {
  play: <path d="M7 5.5v13l11-6.5-11-6.5Z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" />
      <rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  prev: <path d="M15 18 9 12l6-6" />,
  next: <path d="m9 18 6-6-6-6" />,
  restart: <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />,
  shield: <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" />,
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  flask: <path d="M9.5 3.5h5M10 3.5v5.2L4.8 18a1.8 1.8 0 0 0 1.6 2.6h11.2a1.8 1.8 0 0 0 1.6-2.6L14 8.7V3.5M7.3 14h9.4" />,
  split: <path d="M12 3v18M4 6h5v12H4zM15 6h5v12h-5z" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  back: <path d="M19 12H5m6 6-6-6 6-6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  quiz: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 7.7-1.5" />
    </>
  ),
  flame: <path d="M12 21c4 0 6.5-2.6 6.5-6.2 0-3.3-2.4-5.4-3.6-8.3-.8 2-2 3-3.2 3.4.2-2.6-.8-5-2.7-6.4C9 7 5.5 9.6 5.5 14.6 5.5 18.4 8 21 12 21Z" />,
  star: <path d="m12 3.5 2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.8l6-.7L12 3.5Z" />,
  reset: <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />,
  layers: <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
    </>
  ),
  tag: <path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.3 7.3a1 1 0 0 1-1.4 0l-8.3-8.3Z" />,
  focus: <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />,
} as const;

export type IconName = keyof typeof icons;

export function Icon({ name, className, title }: { name: IconName; className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-4 shrink-0", className)}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title && <title>{title}</title>}
      {icons[name]}
    </svg>
  );
}
