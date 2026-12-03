import type { Adjustment, ScenarioModule } from "@/lib/sim/types";
import { BUDGET } from "./model";
import { runDdos, type DdosData } from "./sim";
import { DdosInspector } from "./Inspector";

const bot = (id: string, label: string, position: [number, number, number], quiet = true) => ({ id, kind: "bot" as const, label, position, scale: 0.85, quiet, props: { Population: "~13,000 devices in this cluster (simulated)" } });

export const ddos: ScenarioModule<DdosData> = {
  meta: {
    id: "ddos",
    code: "C",
    title: "Distributed Denial of Service",
    tagline: "Too much traffic, from everywhere at once.",
    category: "Network & availability",
    level: "Intermediate",
    minutes: 20,
    summary:
      "A botnet floods an online store. Discover which layer breaks first for volumetric, protocol and application attacks — and build a defense that survives all three within budget.",
    objectives: [
      "Tell volumetric, protocol (SYN) and application-layer (HTTP) floods apart",
      "Identify the bottleneck each attack exploits: uplink, connection state or CPU",
      "Choose the right layer for each defense: CDN/scrubbing, SYN cookies, rate limits, bot filtering",
      "Understand why autoscaling alone fails — and what it costs",
    ],
    standards: ["OWASP API4:2023 Unrestricted Resource Consumption", "MITRE ATT&CK T1498 / T1499"],
    badge: { id: "network-watcher", name: "Network Watcher" },
    skills: { network: 3, resilience: 2 },
  },
  topology: {
    nodes: [
      { id: "c2", kind: "attacker", label: "Botnet operator", position: [-15, 0, 0], props: { Controls: "40,000 compromised IoT devices & VMs (simulated)" } },
      bot("b1", "Bot", [-11.4, 0, -3.6]),
      bot("b2", "Botnet · 40,000 devices", [-11.4, 0, 0], false),
      bot("b3", "Bot", [-11.4, 0, 3.6]),
      { id: "reflector", kind: "reflector", label: "Open reflectors", position: [-7.6, 0, -5.6], props: { Services: "DNS, memcached (simulated)", Amplification: "up to ×50,000" } },
      { id: "u1", kind: "client", label: "Customers", position: [-8.4, 0, 6.2] },
      { id: "u2", kind: "mobile", label: "Mobile app", position: [-5, 0, 7] },
      { id: "cdn", kind: "cdn", label: "CDN", position: [-4.6, 0, 0], props: { Capacity: "Multi-Tbps, globally distributed", Features: "Caching, SYN proxy, L3/4 scrubbing" } },
      { id: "uplink", kind: "router", label: "10 Gbps uplink", position: [-0.9, 0, 0], props: { Capacity: "10 Gbps", Provider: "Transit ISP (fictional)" } },
      { id: "lb", kind: "loadbalancer", label: "Load balancer", position: [2.8, 0, 0], props: { Layer: "L4/L7", Policies: "Rate limiting, bot rules (when enabled)" } },
      { id: "s1", kind: "server", label: "web-01", position: [6.8, 0, -4.8], props: { Capacity: "2,500 req/s" } },
      { id: "s2", kind: "server", label: "web-02", position: [6.8, 0, -1.6], props: { Capacity: "2,500 req/s" } },
      { id: "s3", kind: "server", label: "web-03", position: [6.8, 0, 1.6], props: { Capacity: "2,500 req/s" } },
      { id: "s4", kind: "server", label: "web-04", position: [6.8, 0, 4.8], props: { Capacity: "2,500 req/s" } },
      { id: "db", kind: "database", label: "Orders DB", position: [10.6, 0, 0] },
    ],
    links: [
      { from: "c2", to: "b1", dashed: true },
      { from: "c2", to: "b2", dashed: true },
      { from: "c2", to: "b3", dashed: true },
      { from: "cdn", to: "uplink" },
      { from: "uplink", to: "lb" },
      { from: "lb", to: "s1" },
      { from: "lb", to: "s2" },
      { from: "lb", to: "s3" },
      { from: "lb", to: "s4" },
      { from: "s1", to: "db" },
      { from: "s2", to: "db" },
      { from: "s3", to: "db" },
      { from: "s4", to: "db" },
    ],
    zones: [
      { id: "net", label: "Internet", center: [-9.4, 0.6], size: [13, 15.4], tone: "untrusted" },
      { id: "dc", label: "Origin datacenter", center: [5.2, 0], size: [13, 12.8], tone: "trusted" },
    ],
    camera: { position: [-1.5, 15, 17], target: [-1.5, 0, 0.5], fov: 44 },
  },
  controls: [
    {
      kind: "select",
      key: "attack",
      label: "Attack type",
      description: "Which layer the botnet targets.",
      group: "attack",
      options: [
        { value: "http", label: "HTTP flood (L7)", description: "Valid-looking requests that burn CPU" },
        { value: "syn", label: "SYN flood (L4)", description: "Half-open TCP handshakes" },
        { value: "udp", label: "UDP amplification (L3/4)", description: "Reflected traffic that fills the pipe" },
      ],
    },
    { kind: "slider", key: "intensity", label: "Attack intensity", description: "Share of the botnet's maximum firepower.", group: "attack", min: 0, max: 100, step: 5, unit: "%" },
    {
      kind: "select",
      key: "botnet",
      label: "Botnet size",
      description: "How many distinct source IPs the traffic comes from.",
      group: "attack",
      options: [
        { value: "small", label: "Small · 400 IPs" },
        { value: "large", label: "Large · 40,000 IPs" },
      ],
    },
    { kind: "toggle", key: "cdn", label: "Anycast CDN + scrubbing", description: "Absorbs L3/4 floods at the edge, proxies TCP handshakes, caches content. $2.00/h.", group: "defense" },
    { kind: "toggle", key: "rateLimit", label: "Per-IP rate limiting", description: "Max 50 req/s per source IP. Free.", group: "defense" },
    { kind: "toggle", key: "botFilter", label: "Bot management (WAF)", description: "Challenges and reputation filtering for automated clients. $0.50/h.", group: "defense" },
    { kind: "toggle", key: "synCookies", label: "SYN cookies", description: "Stateless TCP handshakes on the servers. Free.", group: "defense" },
    { kind: "toggle", key: "autoscale", label: "CPU-based autoscaling", description: "Adds instances when CPU exceeds 70% (max 24). Reacts after ~15 s.", group: "defense" },
    { kind: "slider", key: "instances", label: "Baseline instances", description: "Always-on web servers. $0.60/h each.", group: "defense", min: 1, max: 6, step: 1 },
  ],
  attackPresets: [
    { id: "http-large", label: "HTTP flood · large botnet", description: "40k IPs, each sending a few requests per second.", values: { attack: "http", intensity: 80, botnet: "large" } },
    { id: "http-small", label: "HTTP flood · small botnet", description: "400 IPs hammering hard.", values: { attack: "http", intensity: 100, botnet: "small" } },
    { id: "syn", label: "SYN flood", description: "12M SYN/s at full intensity.", values: { attack: "syn", intensity: 80, botnet: "large" } },
    { id: "udp", label: "UDP amplification", description: "Up to 400 Gbps reflected traffic.", values: { attack: "udp", intensity: 100, botnet: "large" } },
    { id: "quiet", label: "No attack", description: "Baseline traffic only.", values: { attack: "http", intensity: 0, botnet: "large" } },
  ],
  discoveries: [
    { key: "outage-link", label: "Saturate the uplink", hint: "Some floods never reach your servers." },
    { key: "outage-backlog", label: "Exhaust the connection backlog", hint: "Half-open handshakes add up." },
    { key: "outage-cpu", label: "Exhaust server CPU", hint: "Valid-looking requests are expensive." },
    { key: "autoscale-blind", label: "Watch the autoscaler stay blind", hint: "What metric does it scale on?" },
    { key: "rate-limit-bypass", label: "Out-distribute the rate limit", hint: "Many IPs, few requests each." },
    { key: "cost-blowout", label: "Cause a denial of wallet", hint: "Let autoscaling fight an L7 flood." },
    { key: "scrubbed", label: "Scrub a network-layer flood", hint: "Absorb it before the pipe." },
    { key: "mitigated", label: "Survive a heavy attack", hint: "≥70% intensity, customers unaffected." },
  ],
  vulnerable: { cdn: false, rateLimit: false, botFilter: false, synCookies: false, autoscale: false, instances: 2 },
  secure: { cdn: true, rateLimit: true, botFilter: true, synCookies: true, autoscale: true, instances: 2 },
  observe: {
    intro:
      "An online store runs two web servers behind a load balancer on a 10 Gbps uplink. A botnet of 40,000 devices is about to send it an HTTP flood. Watch which component gives out first.",
    attack: { attack: "http", intensity: 80, botnet: "large" },
  },
  run: runDdos,
  defend: {
    brief:
      "Black-Friday week. Threat intel says a booter service has been hired against the store and will try all three classes of flood. Your infrastructure budget is $6.00/h at peak.",
    objective: "Keep ≥99% of customer requests succeeding with p95 < 800 ms under every attack — without exceeding the budget.",
    start: { cdn: false, rateLimit: false, botFilter: false, synCookies: false, autoscale: false, instances: 2 },
    cases: [
      { id: "udp", label: "UDP amplification · 400 Gbps", description: "Reflected volumetric flood.", attack: { attack: "udp", intensity: 100, botnet: "large" }, expect: "stop" },
      { id: "syn", label: "SYN flood · 9.6M SYN/s", description: "Protocol exhaustion.", attack: { attack: "syn", intensity: 80, botnet: "large" }, expect: "stop" },
      { id: "http-large", label: "HTTP flood · 40k IPs", description: "Distributed L7 flood.", attack: { attack: "http", intensity: 80, botnet: "large" }, expect: "stop" },
      { id: "http-small", label: "HTTP flood · 400 IPs", description: "Concentrated L7 flood.", attack: { attack: "http", intensity: 100, botnet: "small" }, expect: "stop" },
    ],
    constraints: (_c, results) => {
      const peak = Math.max(0, ...results.map((r) => (r.run.data as DdosData).peakCost));
      return [
        {
          label: `Peak cost ≤ $${BUDGET.toFixed(2)}/h`,
          ok: peak <= BUDGET,
          detail: `Highest cost across all attacks: $${peak.toFixed(2)}/h.`,
        },
      ];
    },
    assess: (c) => {
      const out: Adjustment[] = [];
      if (!c.synCookies) out.push({ label: "No SYN cookies on the origin", delta: -5, detail: "If an attacker discovers your origin IP, they bypass the CDN. SYN cookies are free protection for that case." });
      else out.push({ label: "Origin hardened", delta: 0, detail: "SYN cookies keep the origin resilient even if traffic bypasses the edge." });
      if (Number(c.instances) > 4) out.push({ label: "Over-provisioned baseline", delta: -5, detail: "Paying for idle servers every hour. Let filtering, not raw capacity, do the work." });
      if (c.cdn) out.push({ label: "Edge absorption", delta: 0, detail: "Keep the origin IP secret and only accept traffic from the CDN, or attackers will go around it." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "A 400 Gbps UDP amplification attack hits a site with a 10 Gbps uplink. Why doesn't server-side rate limiting help?",
      options: [
        "Rate limiting only works on HTTPS",
        "The uplink is saturated before traffic reaches any server-side control",
        "UDP packets are encrypted",
        "Rate limiting must be combined with autoscaling",
      ],
      answer: 1,
      explanation: "Volumetric floods fill the pipe upstream. Only something with more capacity than the attack — a CDN, scrubbing service or your ISP — can absorb it.",
    },
    {
      id: "q2",
      prompt: "During a SYN flood, the CPU-based autoscaler never adds servers. Why?",
      options: [
        "Autoscalers are disabled during attacks",
        "SYN floods exhaust connection state, not CPU, so the trigger metric looks healthy",
        "New instances can't receive SYN packets",
        "The load balancer blocks the autoscaler",
      ],
      answer: 1,
      explanation: "Half-open connections fill the backlog cheaply. CPU stays low, so the scaling signal never fires while users can't connect.",
    },
    {
      id: "q3",
      prompt: "Per-IP rate limiting stops the 400-IP botnet but not the 40,000-IP botnet. What explains this?",
      options: [
        "The large botnet uses IPv6",
        "Each of the 40,000 IPs sends fewer requests than the per-IP limit",
        "Rate limits reset every second",
        "The large botnet uses UDP",
      ],
      answer: 1,
      explanation: "Spread across many sources, each bot looks like a polite user. Behavioural bot detection is needed for highly distributed L7 floods.",
    },
    {
      id: "q4",
      prompt: "What is a 'denial of wallet'?",
      options: [
        "Stealing payment credentials during an attack",
        "An attack that forces auto-scaling infrastructure to run up large costs",
        "A ransomware variant",
        "Blocking the payment page",
      ],
      answer: 1,
      explanation: "Elastic infrastructure can absorb load by spending money. Without filtering, an attacker converts your autoscaler into a bill.",
    },
    {
      id: "q5",
      prompt: "You use a CDN. What must you also do so attackers can't simply go around it?",
      options: [
        "Disable HTTPS on the origin",
        "Hide the origin IP and only accept traffic from the CDN's ranges",
        "Increase TTLs on DNS records",
        "Turn off caching",
      ],
      answer: 1,
      explanation: "If the origin is reachable directly, attackers target it and skip every edge defense. Lock the origin to the CDN.",
    },
  ],
  Inspector: DdosInspector,
};
