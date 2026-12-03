import type { Config, Flow, NodeVisualState, PacketKind, SimOutcome, SimRun, SimStep } from "@/lib/sim/types";
import { BUDGET, SCALE_AT, botnetIps, evaluate, levelAt, params, series, type DdosParams, type Snapshot } from "./model";

export interface DdosData {
  p: DdosParams;
  series: Snapshot[];
  snaps: Snapshot[];
  stepTimes: number[];
  final: Snapshot;
  peakCost: number;
}

const BOTS = ["b1", "b2", "b3"];
const SERVERS = ["s1", "s2", "s3", "s4"];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const ms = (v: number) => (v >= 4000 ? "timeouts" : `${Math.round(v)} ms`);
const fmtRaw = (p: DdosParams, s: Snapshot) =>
  p.attack === "udp"
    ? `${s.raw.gbps.toFixed(0)} Gbps`
    : p.attack === "syn"
      ? `${(s.raw.synPps / 1e6).toFixed(1)} M SYN/s`
      : `${Math.round(s.raw.rps / 1000)}k req/s`;

/** Split one visual stream into the parts that stop at each layer. */
function funnel(path: string[], kind: PacketKind, rate: number, stages: { node: string; ratio: number; tone: "blocked" | "dropped" }[], spread = 0): Flow[] {
  const out: Flow[] = [];
  let remaining = rate;
  for (const st of stages) {
    const idx = path.indexOf(st.node);
    if (idx < 0 || st.ratio <= 0.001) continue;
    const stopped = remaining * Math.min(1, st.ratio);
    if (stopped > 0.05) out.push({ path: path.slice(0, idx + 1), kind, rate: stopped, stopAt: st.node, stopTone: st.tone, spread });
    remaining -= stopped;
  }
  if (remaining > 0.05) out.push({ path, kind, rate: remaining, spread });
  return out;
}

function buildStep(p: DdosParams, s: Snapshot, opts: { c2?: boolean }): Pick<SimStep, "nodeStates" | "nodeNotes" | "flows"> {
  const nodeStates: Partial<Record<string, NodeVisualState>> = {};
  const nodeNotes: Partial<Record<string, string>> = {};
  const attacking = s.level > 0;

  nodeStates.c2 = attacking || opts.c2 ? "active" : "idle";
  BOTS.forEach((b) => (nodeStates[b] = attacking ? "compromised" : opts.c2 ? "vulnerable" : "idle"));
  nodeStates.reflector = p.attack === "udp" && attacking ? "compromised" : "disabled";
  nodeStates.cdn = p.cdn ? (attacking && s.edgeBlockedShare > 0.05 ? "blocking" : "protected") : "disabled";
  nodeStates.uplink = s.linkLoss > 0.01 ? "overloaded" : s.linkUtil > 0.8 ? "degraded" : "active";
  nodeStates.lb = attacking && (p.rateLimit || p.botFilter) && !p.cdn ? "blocking" : "active";
  const active = Math.min(4, s.instances);
  SERVERS.forEach((id, i) => {
    if (i >= active) nodeStates[id] = "disabled";
    else if (s.synFail > 0.05) nodeStates[id] = "overloaded";
    else nodeStates[id] = s.cpu > 1 ? "overloaded" : s.cpu > 0.85 ? "degraded" : p.synCookies ? "protected" : "active";
  });
  nodeStates.db = s.served < 0.9 ? "degraded" : "active";

  nodeNotes.uplink = `${pct(Math.min(s.linkUtil, 9.99))} of 10 Gbps`;
  for (let i = 0; i < active; i++) nodeNotes[SERVERS[i]] = s.synFail > 0.05 ? "backlog full" : `CPU ${pct(Math.min(s.cpu, 9.99))}`;
  if (s.instances > 4) nodeNotes.s4 = `+${s.instances - 4} more · CPU ${pct(Math.min(s.cpu, 9.99))}`;
  if (p.cdn && attacking) nodeNotes.cdn = `${pct(s.edgeBlockedShare)} absorbed`;

  const flows: Flow[] = [];
  const edge = p.cdn ? ["cdn"] : [];
  const serverStop = (s.synFail > 0.01 ? s.synFail : 0) + (1 - s.served) * (1 - s.synFail);

  // Legitimate customers
  const legitPath = (src: string, k: number) => [src, ...edge, "uplink", "lb", SERVERS[k % active]];
  ["u1", "u2"].forEach((u, i) => {
    flows.push(
      ...funnel(legitPath(u, i), "normal", 2.2, [
        { node: "uplink", ratio: s.linkLoss, tone: "dropped" },
        { node: SERVERS[i % active], ratio: serverStop, tone: "dropped" },
      ]),
    );
  });

  if (opts.c2 && !attacking) {
    BOTS.forEach((b) => flows.push({ path: ["c2", b], kind: "suspicious", rate: 0.8 }));
  }

  if (attacking) {
    const perBot = 3 + 9 * s.level;
    const l7Share = p.attack === "http" && !p.cdn && (p.rateLimit || p.botFilter) ? 1 - s.afterEdge.rps / Math.max(1, s.raw.rps) : 0;
    BOTS.forEach((b, i) => {
      const target = SERVERS[i % active];
      const path = p.attack === "udp" ? [b, "reflector", ...edge, "uplink", "lb"] : [b, ...edge, "uplink", "lb", target];
      const stages: { node: string; ratio: number; tone: "blocked" | "dropped" }[] = [];
      if (p.cdn) stages.push({ node: "cdn", ratio: s.edgeBlockedShare, tone: "blocked" });
      stages.push({ node: "uplink", ratio: s.linkLoss, tone: "dropped" });
      if (p.attack === "udp") stages.push({ node: "lb", ratio: 1, tone: "blocked" });
      if (l7Share > 0) stages.push({ node: "lb", ratio: l7Share, tone: "blocked" });
      if (p.attack !== "udp") stages.push({ node: target, ratio: p.attack === "syn" ? 1 : serverStop, tone: p.attack === "syn" && p.synCookies ? "blocked" : "dropped" });
      flows.push(...funnel(path, "attack", perBot, stages, 0.35));
    });
    flows.push({ path: ["c2", BOTS[2]], kind: "suspicious", rate: 0.6 });
  }

  // App ↔ database chatter for the requests actually served
  flows.push({ path: [SERVERS[0], "db"], kind: "normal", rate: 1.2 * s.served });

  return { nodeStates, nodeNotes, flows };
}

export function runDdos(config: Config): SimRun<DdosData> {
  const p = params(config);
  const all = series(p);
  const stepTimes = [10, 15, 24, 40, 52, 80];
  const snaps = stepTimes.map((t) => evaluate(p, levelAt(t), t >= SCALE_AT, t));
  const [base, , ramp, peak, resp, final] = snaps;
  const name = p.attack === "udp" ? "UDP amplification" : p.attack === "syn" ? "SYN flood" : "HTTP flood";
  const noAttack = p.intensity === 0;
  const ips = botnetIps(p.botnet).toLocaleString("en-US");

  const bottleneckText: Record<Snapshot["bottleneck"], string> = {
    link: `The 10 Gbps uplink is saturated (${pct(peak.linkUtil)}). Packets are dropped before they ever reach the firewall — legitimate ones included. Nothing inside the datacenter can fix a full pipe.`,
    backlog: `Each server's half-open connection backlog is full. New TCP handshakes — including real customers' — are dropped. CPU is only ${pct(peak.cpu)}, so nothing looks busy.`,
    cpu: `Servers are at ${pct(peak.cpu)} of capacity. Requests queue, time out and fail; the database sees a trickle.`,
    none: `The infrastructure absorbs the flood. Servers sit at ${pct(peak.cpu)} CPU and real users barely notice.`,
  };

  const steps: SimStep[] = [];
  steps.push({
    id: "baseline",
    title: "Normal traffic",
    tone: "info",
    duration: 3000,
    narration: `A normal afternoon: about 2,000 requests per second from real customers, spread across ${p.instances} web server${p.instances > 1 ? "s" : ""} behind a load balancer. Uplink at ${pct(base.linkUtil)}, CPU at ${pct(base.cpu)}.`,
    insight: "Know your baseline. You can only spot an attack if you know what normal looks like.",
    ...buildStep(p, base, {}),
  });
  steps.push({
    id: "activation",
    title: "Botnet activation",
    tone: noAttack ? "info" : "warn",
    duration: 2800,
    narration: noAttack
      ? "Attack intensity is set to 0% — the botnet stays silent. Increase intensity to launch the simulated attack."
      : `The command-and-control server instructs ${ips} compromised devices to begin a ${name}${p.attack === "udp" ? ", using open DNS and memcached servers as amplifiers" : ""}.`,
    insight: p.attack === "udp" ? "Amplification abuses UDP services that send large replies to small, spoofed requests — the victim receives traffic it never asked for." : undefined,
    ...buildStep(p, base, { c2: !noAttack }),
  });
  steps.push({
    id: "ramp",
    title: "Traffic ramps up",
    tone: noAttack ? "info" : ramp.legitSuccess < 0.95 ? "danger" : "warn",
    duration: 3400,
    narration: noAttack
      ? "No attack traffic."
      : `Attack traffic climbs to ${fmtRaw(p, ramp)}. ${p.cdn ? `The anycast edge spreads it across many locations and absorbs ${pct(ramp.edgeBlockedShare)}.` : "Every packet heads straight for the origin."}`,
    ...buildStep(p, ramp, {}),
  });
  steps.push({
    id: "peak",
    title: "Peak impact",
    tone: noAttack ? "info" : peak.legitSuccess >= 0.99 ? "safe" : "danger",
    duration: 4200,
    narration: noAttack ? "No attack traffic." : `${fmtRaw(p, peak)} at peak. ${bottleneckText[peak.bottleneck]}`,
    insight:
      peak.bottleneck === "link"
        ? "Volumetric attacks must be absorbed upstream — by a CDN, scrubbing centre or your ISP — because they fill the pipe before your controls see them."
        : peak.bottleneck === "backlog"
          ? "SYN floods exploit TCP's handshake state. SYN cookies remove the state; edge proxies terminate handshakes for you."
          : peak.bottleneck === "cpu" && p.rateLimit && p.attack === "http" && !peak.rateLimited
            ? `Rate limiting is on, but ${ips} bots each send only ~${Math.max(1, Math.round(peak.raw.rps / botnetIps(p.botnet)))} req/s — under the ${50} req/s limit. Large botnets look like many polite users.`
            : undefined,
    ...buildStep(p, peak, {}),
  });

  const scaledUp = resp.instances > peak.instances;
  steps.push({
    id: "response",
    title: "Automated response",
    tone: noAttack ? "info" : resp.legitSuccess >= 0.99 ? "safe" : resp.legitSuccess >= 0.8 ? "warn" : "danger",
    duration: 4000,
    narration: noAttack
      ? "Nothing to respond to."
      : !p.autoscale
        ? `Autoscaling is off. The fleet stays at ${p.instances} instance${p.instances > 1 ? "s" : ""}.`
        : scaledUp
          ? `CPU crossed the 70% target, so the autoscaler adds instances: ${peak.instances} → ${resp.instances}. Cost rises to $${resp.costPerHour.toFixed(2)}/h.${resp.instances >= 24 ? " It hits the 24-instance cap and still cannot keep up." : ""}`
          : peak.bottleneck === "backlog"
            ? "The autoscaler watches CPU — and CPU looks fine. It never fires, while the connection backlog stays full."
            : peak.bottleneck === "link"
              ? "Adding servers cannot help: the bottleneck is the uplink in front of them."
              : "Utilisation stays below the scaling threshold; no new instances needed.",
    insight: p.autoscale && scaledUp && resp.costPerHour > BUDGET ? "Scaling to absorb an attack turns a denial of service into a denial of wallet." : undefined,
    ...buildStep(p, resp, {}),
  });

  const ok = final.legitSuccess >= 0.99 && final.p95 <= 800;
  const degraded = !ok && final.legitSuccess >= 0.8;
  steps.push({
    id: "outcome",
    title: "Sustained outcome",
    tone: noAttack ? "info" : ok ? "safe" : degraded ? "warn" : "danger",
    duration: 4600,
    narration: noAttack
      ? "Service is normal."
      : ok
        ? `The service survives the ${name}: ${(final.legitSuccess * 100).toFixed(1)}% of customer requests succeed with p95 latency of ${ms(final.p95)}.`
        : `${degraded ? "Service is degraded" : "Service is effectively down"}: only ${(final.legitSuccess * 100).toFixed(1)}% of customer requests succeed. ${bottleneckText[final.bottleneck]}`,
    ...buildStep(p, final, {}),
  });

  const discoveries: string[] = [];
  if (!noAttack) {
    if (!ok && final.bottleneck === "link") discoveries.push("outage-link");
    if (!ok && final.bottleneck === "backlog") discoveries.push("outage-backlog");
    if (!ok && final.bottleneck === "cpu") discoveries.push("outage-cpu");
    if (p.autoscale && p.attack === "syn" && final.bottleneck === "backlog") discoveries.push("autoscale-blind");
    if (p.attack === "http" && p.rateLimit && !final.rateLimited && !ok) discoveries.push("rate-limit-bypass");
    if (final.costPerHour > BUDGET && p.autoscale) discoveries.push("cost-blowout");
    if (p.cdn && (p.attack === "udp" || p.attack === "syn") && ok) discoveries.push("scrubbed");
    if (ok && p.intensity >= 0.7) discoveries.push("mitigated");
  }

  const outcome: SimOutcome = {
    status: noAttack ? "normal" : ok ? "mitigated" : degraded ? "degraded" : "compromised",
    headline: noAttack ? "No attack running" : ok ? `${name} absorbed` : degraded ? "Service degraded" : "Service outage",
    summary: noAttack
      ? "Raise the attack intensity to see the system under load."
      : ok
        ? `Customers kept being served at ${ms(final.p95)} p95. ${final.costPerHour > BUDGET ? `But it cost $${final.costPerHour.toFixed(2)}/h, above the $${BUDGET}/h budget.` : `Cost: $${final.costPerHour.toFixed(2)}/h.`}`
        : bottleneckText[final.bottleneck],
    attackSucceeded: !noAttack && !ok,
    legitimateOk: ok,
    impacts: [
      { label: "Customer success", value: `${(final.legitSuccess * 100).toFixed(1)}%`, tone: final.legitSuccess >= 0.99 ? "safe" : final.legitSuccess >= 0.8 ? "warn" : "danger" },
      { label: "p95 latency", value: ms(final.p95), tone: final.p95 <= 800 ? "safe" : "danger" },
      { label: "Uplink", value: pct(Math.min(final.linkUtil, 9.99)), tone: final.linkLoss > 0 ? "danger" : final.linkUtil > 0.8 ? "warn" : "safe" },
      { label: "Cost", value: `$${final.costPerHour.toFixed(2)}/h`, tone: final.costPerHour > BUDGET ? "warn" : "info" },
    ],
    discoveries,
  };

  return {
    steps,
    outcome,
    data: { p, series: all, snaps, stepTimes, final, peakCost: Math.max(...all.map((s) => s.costPerHour)) },
  };
}
