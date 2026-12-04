import type { NodeVisualState, PacketKind, Tone } from "@/lib/sim/types";

/** Scene background — also the colour bursts fade into. */
export const SCENE_BG = "#0c0e0f";

export const PACKET_COLOR: Record<PacketKind, string> = {
  normal: "#0ea5e9",
  encrypted: "#6366f1",
  suspicious: "#f59e0b",
  attack: "#e11d48",
};
export const BURST_COLOR = { blocked: "#10b981", dropped: "#e11d48" };

export const STATE_COLOR: Record<NodeVisualState, string> = {
  idle: "#94a3b8",
  active: "#3b82f6",
  vulnerable: "#f43f5e",
  compromised: "#e11d48",
  protected: "#10b981",
  overloaded: "#f97316",
  degraded: "#f59e0b",
  blocking: "#059669",
  disabled: "#cbd5e1",
};

export const TONE_COLOR: Record<Tone, string> = {
  info: "#2563eb",
  warn: "#d97706",
  danger: "#e11d48",
  safe: "#059669",
};

export const STATE_LABEL: Record<NodeVisualState, string> = {
  idle: "Idle",
  active: "Normal",
  vulnerable: "Vulnerable",
  compromised: "Compromised",
  protected: "Protected",
  overloaded: "Overloaded",
  degraded: "Degraded",
  blocking: "Blocking attack",
  disabled: "Not deployed",
};
