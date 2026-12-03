/**
 * Deterministic capacity model for the DDoS lab. Numbers are simplified but
 * the cause-and-effect is faithful: volumetric floods saturate the uplink
 * before any server-side control can act, SYN floods exhaust the connection
 * backlog without much CPU (so CPU-based autoscaling never fires), and HTTP
 * floods exhaust application capacity, where per-IP rate limits only help
 * against small botnets.
 */
import type { Config } from "@/lib/sim/types";

export type AttackType = "http" | "syn" | "udp";

export const LEGIT_RPS = 2000;
export const LEGIT_GBPS = 0.3;
export const UPLINK_GBPS = 10;
export const SERVER_RPS = 2500;
export const SYN_BACKLOG_PPS = 60_000; // per server, without SYN cookies
export const RATE_LIMIT = 50; // req/s per source IP
export const MAX_AUTOSCALE = 24;
export const CDN_CACHE_LEGIT = 0.3;
export const CDN_CACHE_ATTACK = 0.25;
export const BOT_FILTER_PASS = 0.04;
export const COST = { instance: 0.6, cdn: 2.0, bot: 0.5 };
export const BUDGET = 6;

export interface DdosParams {
  attack: AttackType;
  intensity: number; // 0..1
  botnet: "small" | "large";
  cdn: boolean;
  rateLimit: boolean;
  botFilter: boolean;
  synCookies: boolean;
  autoscale: boolean;
  instances: number;
}

export function params(c: Config): DdosParams {
  return {
    attack: (c.attack as AttackType) ?? "http",
    intensity: Number(c.intensity ?? 70) / 100,
    botnet: (c.botnet as "small" | "large") ?? "large",
    cdn: !!c.cdn,
    rateLimit: !!c.rateLimit,
    botFilter: !!c.botFilter,
    synCookies: !!c.synCookies,
    autoscale: !!c.autoscale,
    instances: Number(c.instances ?? 2),
  };
}

export const botnetIps = (b: "small" | "large") => (b === "small" ? 400 : 40_000);

export interface Raw {
  gbps: number;
  rps: number;
  synPps: number;
}

export function rawAttack(p: DdosParams, level: number): Raw {
  const v = p.intensity * level;
  if (p.attack === "udp") return { gbps: 400 * v, rps: 0, synPps: 0 };
  if (p.attack === "syn") {
    const pps = 12_000_000 * v;
    return { gbps: (pps * 64 * 8) / 1e9, rps: 0, synPps: pps };
  }
  const rps = 300_000 * v;
  return { gbps: (rps * 2048 * 8) / 1e9, rps, synPps: 0 };
}

export interface Snapshot {
  t: number;
  level: number;
  raw: Raw;
  /** Attack traffic remaining after each layer. */
  afterEdge: Raw;
  originGbps: number;
  linkUtil: number;
  linkLoss: number;
  demandRps: number;
  attackRpsAtOrigin: number;
  instances: number;
  cpu: number;
  served: number;
  synFail: number;
  legitSuccess: number;
  p95: number;
  costPerHour: number;
  edgeBlockedShare: number;
  rateLimited: boolean;
  bottleneck: "none" | "link" | "backlog" | "cpu";
}

/**
 * Steady-state evaluation for a given attack level (0..1 of configured
 * intensity) and whether the autoscaler has had time to react.
 */
export function evaluate(p: DdosParams, level: number, scaled: boolean, t = 0): Snapshot {
  const raw = rawAttack(p, level);
  const cacheShare = p.cdn ? CDN_CACHE_LEGIT : 0;
  const legitOrigin = LEGIT_RPS * (1 - cacheShare);
  const legitGbps = LEGIT_GBPS * (1 - cacheShare);

  // --- Edge (CDN / scrubbing) ---
  let rps = raw.rps;
  let gbps = raw.gbps;
  let synPps = raw.synPps;
  if (p.cdn) {
    if (p.attack === "udp") gbps = 0;
    if (p.attack === "syn") {
      synPps *= 0.001;
      gbps *= 0.001;
    }
    if (p.attack === "http") {
      rps *= 1 - CDN_CACHE_ATTACK;
    }
  }
  // L7 filters applied at the edge if a CDN exists; otherwise at the origin LB.
  const ips = botnetIps(p.botnet);
  let l7 = rps;
  let rateLimited = false;
  if (p.attack === "http" && p.rateLimit) {
    const cap = ips * RATE_LIMIT;
    if (l7 > cap) rateLimited = true;
    l7 = Math.min(l7, cap);
  }
  if (p.attack === "http" && p.botFilter) l7 *= BOT_FILTER_PASS;

  if (p.attack === "http") gbps = p.cdn ? (l7 * 2048 * 8) / 1e9 : (rps * 2048 * 8) / 1e9;
  const afterEdge: Raw = { gbps, rps: l7, synPps };

  // --- Uplink ---
  const originGbps = legitGbps + gbps;
  const linkUtil = originGbps / UPLINK_GBPS;
  const linkLoss = linkUtil > 1 ? 1 - 1 / linkUtil : 0;
  const pass = 1 - linkLoss;

  // --- Servers ---
  const attackRpsAtOrigin = l7 * pass;
  const demandRps = (legitOrigin + attackRpsAtOrigin);
  const synAtOrigin = synPps * pass;
  const synCpu = p.synCookies ? synAtOrigin / 4_000_000 : synAtOrigin / 20_000_000;
  let instances = p.instances;
  if (p.autoscale && scaled) {
    // CPU-driven autoscaler, target 70% utilisation.
    const cpuNow = demandRps / (p.instances * SERVER_RPS) + synCpu / p.instances;
    if (cpuNow > 0.7) {
      const needed = Math.ceil((demandRps / SERVER_RPS + synCpu) / 0.7);
      instances = Math.min(MAX_AUTOSCALE, Math.max(p.instances, needed));
    }
  }
  const cpu = demandRps / (instances * SERVER_RPS) + synCpu / instances;
  const served = cpu <= 1 ? 1 : 1 / cpu;
  const backlog = instances * SYN_BACKLOG_PPS;
  const synFail = !p.synCookies && synAtOrigin > backlog ? 1 - backlog / synAtOrigin : 0;

  const originSuccess = pass * served * (1 - synFail);
  const legitSuccess = cacheShare + (1 - cacheShare) * originSuccess;

  let p95 = 70 / (1 - Math.min(cpu, 0.97)) + linkLoss * 1800 + synFail * 2500;
  if (served < 0.98 || originSuccess < 0.9) p95 = Math.max(p95, 4000);
  p95 = Math.min(p95, 10_000);

  const costPerHour = instances * COST.instance + (p.cdn ? COST.cdn : 0) + (p.botFilter ? COST.bot : 0);
  const totalAttack = p.attack === "http" ? raw.rps : p.attack === "syn" ? raw.synPps : raw.gbps;
  const remaining = p.attack === "http" ? afterEdge.rps : p.attack === "syn" ? afterEdge.synPps : afterEdge.gbps;
  const edgeBlockedShare = totalAttack > 0 ? 1 - remaining / totalAttack : 0;

  const bottleneck: Snapshot["bottleneck"] =
    linkLoss > 0.01 ? "link" : synFail > 0.01 ? "backlog" : served < 0.99 ? "cpu" : "none";

  return {
    t,
    level,
    raw,
    afterEdge,
    originGbps,
    linkUtil,
    linkLoss,
    demandRps,
    attackRpsAtOrigin,
    instances,
    cpu,
    served,
    synFail,
    legitSuccess,
    p95,
    costPerHour,
    edgeBlockedShare,
    rateLimited,
    bottleneck,
  };
}

/** Attack ramps from t=15s to full at t=30s; autoscaler reacts at t=45s. */
export const levelAt = (t: number) => (t < 15 ? 0 : t < 30 ? (t - 15) / 15 : 1);
export const SCALE_AT = 45;

export function series(p: DdosParams) {
  const out: Snapshot[] = [];
  for (let t = 0; t <= 90; t += 2) out.push(evaluate(p, levelAt(t), t >= SCALE_AT, t));
  return out;
}
