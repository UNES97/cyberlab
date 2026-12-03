/**
 * CYBERLAB simulation engine contract.
 *
 * Every scenario is a pure, deterministic function from a configuration
 * (attacker variables + defensive controls) to a SimRun: an ordered list of
 * timeline steps plus an outcome. The 3D renderer, timeline, experiment,
 * defend and compare modes are all generic over this contract, so adding a
 * scenario never requires touching the engine or the UI shell.
 *
 * Nothing here talks to a network, a filesystem or a real system. All hosts,
 * users and data are fictional.
 */
import type { ComponentType } from "react";

/* ------------------------------------------------------------------ */
/* Topology                                                            */
/* ------------------------------------------------------------------ */

export type NodeKind =
  | "client"
  | "mobile"
  | "attacker"
  | "bot"
  | "internet"
  | "router"
  | "wifi"
  | "cdn"
  | "firewall"
  | "waf"
  | "loadbalancer"
  | "server"
  | "api"
  | "auth"
  | "database"
  | "cache"
  | "siem"
  | "dns"
  | "reflector"
  | "mail"
  | "backup";

export type NodeVisualState =
  | "idle"
  | "active"
  | "vulnerable"
  | "compromised"
  | "protected"
  | "overloaded"
  | "degraded"
  | "blocking"
  | "disabled";

export interface TopologyNode {
  id: string;
  kind: NodeKind;
  label: string;
  position: [number, number, number];
  scale?: number;
  /** Hide this node's label unless selected (e.g. repeated bots). */
  quiet?: boolean;
  /** Static, inspectable properties shown in the info panel. */
  props?: Record<string, string>;
}

export interface TopologyLink {
  from: string;
  to: string;
  /** Management / logging plane links render dashed and dim. */
  dashed?: boolean;
}

export interface Zone {
  id: string;
  label: string;
  center: [number, number];
  size: [number, number];
  tone: "trusted" | "untrusted" | "neutral";
}

export interface Topology {
  nodes: TopologyNode[];
  links: TopologyLink[];
  zones?: Zone[];
  camera?: { position: [number, number, number]; target: [number, number, number]; fov?: number };
}

/* ------------------------------------------------------------------ */
/* Timeline steps                                                      */
/* ------------------------------------------------------------------ */

export type PacketKind = "normal" | "encrypted" | "suspicious" | "attack";
export type Tone = "info" | "warn" | "danger" | "safe";

export interface Flow {
  /** Ordered node ids the packets travel through. */
  path: string[];
  kind: PacketKind;
  /** Visual packets per second. */
  rate: number;
  /** Node where some or all packets stop. */
  stopAt?: string;
  /** Fraction of packets that stop at `stopAt` (default 1). */
  stopRatio?: number;
  /** "blocked" = a defense stopped it (green burst). "dropped" = lost to overload (red burst). */
  stopTone?: "blocked" | "dropped";
  /** Lateral scatter, useful for swarms of bot traffic. */
  spread?: number;
  speed?: number;
}

export interface Tunnel {
  path: string[];
  tone: "secure" | "compromised";
}

export interface Callout {
  node: string;
  text: string;
  tone: Tone;
}

export interface SimStep {
  id: string;
  title: string;
  narration: string;
  /** Extra "why this matters" explanation. */
  insight?: string;
  tone: Tone;
  /** Not reached in this run (an earlier control stopped the attack). */
  skipped?: boolean;
  /** Autoplay duration, ms. */
  duration: number;
  nodeStates: Partial<Record<string, NodeVisualState>>;
  /** Small live annotations under node labels (e.g. "CPU 97%"). */
  nodeNotes?: Partial<Record<string, string>>;
  flows: Flow[];
  tunnels?: Tunnel[];
  callout?: Callout;
}

/* ------------------------------------------------------------------ */
/* Outcomes                                                            */
/* ------------------------------------------------------------------ */

export type OutcomeStatus = "normal" | "blocked" | "mitigated" | "degraded" | "compromised";

export interface Impact {
  label: string;
  value: string;
  tone: Tone;
}

export interface SimOutcome {
  status: OutcomeStatus;
  headline: string;
  summary: string;
  attackSucceeded: boolean;
  /** Did legitimate users still get the service they expected? */
  legitimateOk: boolean;
  impacts: Impact[];
  /** Discovery keys earned by producing this outcome in Experiment mode. */
  discoveries: string[];
}

export interface SimRun<D = unknown> {
  steps: SimStep[];
  outcome: SimOutcome;
  data: D;
}

/* ------------------------------------------------------------------ */
/* Configuration & controls                                            */
/* ------------------------------------------------------------------ */

export type ConfigValue = string | number | boolean;
export type Config = Record<string, ConfigValue>;

interface ControlBase {
  key: string;
  label: string;
  description: string;
  group: "attack" | "defense";
}

export type ControlDef =
  | (ControlBase & { kind: "toggle" })
  | (ControlBase & {
      kind: "select";
      options: { value: string; label: string; description?: string }[];
    })
  | (ControlBase & {
      kind: "slider";
      min: number;
      max: number;
      step: number;
      unit?: string;
    })
  | (ControlBase & { kind: "text"; placeholder?: string; maxLength?: number });

export interface AttackPreset {
  id: string;
  label: string;
  description: string;
  values: Config;
}

/* ------------------------------------------------------------------ */
/* Defend mode                                                         */
/* ------------------------------------------------------------------ */

export interface DefendCase {
  id: string;
  label: string;
  description: string;
  attack: Config;
  /** "stop": the attack must fail. "serve": legitimate use must still work. */
  expect: "stop" | "serve";
}

export interface Adjustment {
  label: string;
  delta: number;
  detail: string;
}

export interface Constraint {
  label: string;
  ok: boolean;
  detail: string;
}

export interface CaseResult {
  case: DefendCase;
  run: SimRun;
  passed: boolean;
}

export interface DefendSpec {
  brief: string;
  objective: string;
  /** The vulnerable configuration the learner inherits. */
  start: Config;
  cases: DefendCase[];
  /** Hard requirements beyond the cases (e.g. a budget). */
  constraints?: (config: Config, results: CaseResult[]) => Constraint[];
  /** Score adjustments explaining strengths and mistakes. */
  assess: (config: Config, results: CaseResult[]) => Adjustment[];
}

/* ------------------------------------------------------------------ */
/* Scenario module                                                     */
/* ------------------------------------------------------------------ */

export type Level = "Beginner" | "Intermediate" | "Advanced" | "Expert";

export interface Discovery {
  key: string;
  label: string;
  hint: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
}

export interface ScenarioMeta {
  id: string;
  code: string;
  title: string;
  tagline: string;
  category: string;
  level: Level;
  minutes: number;
  summary: string;
  objectives: string[];
  standards: string[];
  badge: { id: string; name: string };
  skills: Partial<Record<SkillArea, number>>;
}

export type SkillArea = "web" | "network" | "crypto" | "resilience";

export interface InspectorProps<D = unknown> {
  run: SimRun<D>;
  stepIndex: number;
  config: Config;
  compact?: boolean;
}

export interface ScenarioModule<D = any> {
  meta: ScenarioMeta;
  topology: Topology;
  controls: ControlDef[];
  attackPresets: AttackPreset[];
  discoveries: Discovery[];
  /** Baseline (vulnerable) and hardened defense configurations. */
  vulnerable: Config;
  secure: Config;
  observe: {
    intro: string;
    attack: Config;
  };
  run: (config: Config) => SimRun<D>;
  defend: DefendSpec;
  quiz: QuizQuestion[];
  Inspector: ComponentType<InspectorProps<D>>;
}
