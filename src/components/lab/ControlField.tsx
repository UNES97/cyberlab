"use client";

import { useId } from "react";
import type { ConfigValue, ControlDef } from "@/lib/sim/types";
import { Segmented, Slider, Toggle, cn } from "@/components/ui";

export function ControlField({ def, value, onChange }: { def: ControlDef; value: ConfigValue | undefined; onChange: (v: ConfigValue) => void }) {
  const id = useId();
  if (def.kind === "toggle") {
    return <Toggle checked={!!value} onChange={onChange} label={def.label} description={def.description} />;
  }
  if (def.kind === "slider") {
    const v = Number(value ?? def.min);
    return <Slider value={v} min={def.min} max={def.max} step={def.step} onChange={onChange} label={def.label} description={def.description} display={`${v}${def.unit ?? ""}`} />;
  }
  if (def.kind === "text") {
    return (
      <div className="px-3 py-2.5">
        <label htmlFor={id} className="block text-[13px] font-medium text-fg">
          {def.label}
        </label>
        <p className="mt-0.5 text-xs text-fg-muted">{def.description}</p>
        <input
          id={id}
          value={String(value ?? "")}
          maxLength={def.maxLength}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
          className="mt-2 h-9 w-full rounded-lg bg-ink-950/70 px-3 font-mono text-[13px] text-fg ring-1 ring-inset ring-line-strong placeholder:text-fg-subtle focus:outline-none focus:ring-signal/60"
        />
      </div>
    );
  }
  const compact = def.options.length <= 3 && def.options.every((o) => !o.description) && def.options.every((o) => o.label.length < 26);
  if (compact) {
    return (
      <div className="px-3 py-2.5">
        <div className="text-[13px] font-medium text-fg">{def.label}</div>
        <p className="mt-0.5 text-xs text-fg-muted">{def.description}</p>
        <Segmented className="mt-2 flex w-full" size="sm" label={def.label} value={String(value)} onChange={onChange} options={def.options.map((o) => ({ value: o.value, label: o.label }))} />
      </div>
    );
  }
  return (
    <fieldset className="px-3 py-2.5">
      <legend className="text-[13px] font-medium text-fg">{def.label}</legend>
      <p className="mt-0.5 text-xs text-fg-muted">{def.description}</p>
      <div className="mt-2 grid gap-1.5" role="radiogroup" aria-label={def.label}>
        {def.options.map((o) => {
          const active = String(value) === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              className={cn(
                "flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left ring-1 ring-inset transition",
                active ? "bg-signal/[0.08] ring-signal/40" : "bg-tint/[0.02] ring-line hover:bg-tint/[0.04]",
              )}
            >
              <span className={cn("mt-1 grid size-3.5 shrink-0 place-items-center rounded-full ring-1 ring-inset", active ? "ring-signal" : "ring-line-strong")}>
                {active && <span className="size-1.5 rounded-full bg-signal" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] text-fg">{o.label}</span>
                {o.description && <span className="block truncate font-mono text-[11px] text-fg-subtle">{o.description}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
