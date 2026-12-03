import type { Adjustment, ScenarioModule } from "@/lib/sim/types";
import { runDns, type DnsData } from "./sim";
import { DnsInspector } from "./Inspector";

export const dns: ScenarioModule<DnsData> = {
  meta: {
    id: "dns",
    code: "I",
    title: "DNS Spoofing & Hijacking",
    tagline: "Whoever answers the question decides where you go.",
    category: "Network",
    level: "Advanced",
    minutes: 20,
    summary:
      "Three ways to send a bank's customers to a fake server: poison a resolver's cache, hijack the home router's DNS, or take over the registrar account. Find which control stops which — and where even HTTPS can be fooled.",
    objectives: [
      "Follow a DNS lookup from browser to resolver to authoritative server",
      "Explain off-path cache poisoning and why port/ID randomisation and DNSSEC matter",
      "Use encrypted DNS against local resolver hijacking",
      "Understand why registrar takeovers defeat DNSSEC and even HTTPS — and how to prevent them",
    ],
    standards: ["RFC 4033 DNSSEC", "RFC 5452", "RFC 8484 DoH", "MITRE T1584.002"],
    badge: { id: "resolver-sentinel", name: "Resolver Sentinel" },
    skills: { network: 2, crypto: 1 },
  },
  topology: {
    nodes: [
      { id: "laptop", kind: "client", label: "Customer laptop", position: [-9.4, 0, 0.8], props: { Browser: "Evergreen, HSTS-aware" } },
      { id: "router", kind: "router", label: "Home router", position: [-6, 0, 4.8], props: { Role: "DHCP + DNS forwarder" } },
      { id: "resolver", kind: "dns", label: "Recursive resolver", position: [-4.6, 0, -2.4], props: { Operator: "ISP (fictional)" } },
      { id: "authns", kind: "dns", label: "ns1.bank.example", position: [1, 0, -4.8], props: { Zone: "bank.example", Signed: "DNSSEC (when enabled)" } },
      { id: "registrar", kind: "auth", label: "Registrar account", position: [6, 0, -4.8], props: { Controls: "NS + DS records for bank.example" } },
      { id: "attacker", kind: "attacker", label: "Attacker", position: [0.4, 0, 1.2], props: { Goal: "Send customers to 203.0.113.66" } },
      { id: "bank", kind: "server", label: "bank.example (real)", position: [7, 0, 0.6], props: { Address: "192.0.2.10 / 192.0.2.20 after migration" } },
      { id: "fake", kind: "server", label: "Fake bank", position: [3.8, 0, 4.8], props: { Address: "203.0.113.66 (attacker)" } },
    ],
    links: [
      { from: "laptop", to: "router" },
      { from: "laptop", to: "resolver" },
      { from: "resolver", to: "authns" },
      { from: "authns", to: "registrar", dashed: true },
      { from: "laptop", to: "bank", dashed: true },
    ],
    zones: [
      { id: "home", label: "Customer side", center: [-7.2, 0.8], size: [6.6, 12.4], tone: "neutral" },
      { id: "bankzone", label: "bank.example", center: [4, -2], size: [8.6, 7.4], tone: "trusted" },
    ],
    camera: { position: [-0.8, 11, 14], target: [-0.8, 0, 0], fov: 42 },
  },
  controls: [
    {
      kind: "select",
      key: "technique",
      label: "Scenario",
      description: "What happens to the bank.example lookup.",
      group: "attack",
      options: [
        { value: "none", label: "Normal lookup", description: "No attacker" },
        { value: "migrated", label: "Bank moved servers", description: "Legit IP change yesterday" },
        { value: "poison", label: "Off-path cache poisoning", description: "Race forged answers to the resolver" },
        { value: "rogue", label: "Hijacked home router", description: "DHCP hands out a rogue resolver" },
        { value: "registrar", label: "Registrar account takeover", description: "Attacker re-delegates the domain" },
      ],
    },
    {
      kind: "select",
      key: "persistence",
      label: "Poisoning effort",
      description: "How long the attacker keeps guessing.",
      group: "attack",
      options: [
        { value: "burst", label: "Short burst" },
        { value: "sustained", label: "Weeks-long campaign" },
      ],
    },
    { kind: "toggle", key: "dnssec", label: "DNSSEC validation", description: "Resolver rejects answers without valid signatures for signed zones.", group: "defense" },
    { kind: "toggle", key: "randomization", label: "Port + ID randomisation", description: "Random source ports and transaction IDs (RFC 5452).", group: "defense" },
    { kind: "toggle", key: "encryptedDns", label: "Encrypted DNS (DoH)", description: "Browser uses a trusted resolver over HTTPS.", group: "defense" },
    { kind: "toggle", key: "https", label: "HTTPS + HSTS", description: "The bank only serves HTTPS; certificate errors are fatal.", group: "defense" },
    { kind: "toggle", key: "registrarLock", label: "Registry lock + MFA", description: "DNS provider account needs MFA; delegation changes are locked.", group: "defense" },
    { kind: "toggle", key: "staticHosts", label: "Hard-code IP in hosts file", description: "Pin bank.example to its current address on every laptop.", group: "defense" },
  ],
  attackPresets: [
    { id: "normal", label: "Normal lookup", description: "No attacker.", values: { technique: "none", persistence: "burst" } },
    { id: "migrated", label: "Bank moved servers", description: "Legitimate DNS change.", values: { technique: "migrated", persistence: "burst" } },
    { id: "poison-burst", label: "Poisoning · burst", description: "Short race of forged answers.", values: { technique: "poison", persistence: "burst" } },
    { id: "poison-long", label: "Poisoning · sustained", description: "Weeks of guessing.", values: { technique: "poison", persistence: "sustained" } },
    { id: "rogue", label: "Hijacked router", description: "Rogue resolver via DHCP.", values: { technique: "rogue", persistence: "burst" } },
    { id: "registrar", label: "Registrar takeover", description: "Attacker controls the zone.", values: { technique: "registrar", persistence: "burst" } },
  ],
  discoveries: [
    { key: "poisoned", label: "Send a customer to the fake bank", hint: "No defenses, any technique." },
    { key: "randomization-buys-time", label: "Watch randomisation win a race", hint: "Short burst vs random ports." },
    { key: "dnssec-rejects", label: "See DNSSEC reject a forgery", hint: "Let the forged answer arrive first." },
    { key: "rogue-resolver", label: "Bypass the real resolver", hint: "Who chooses your resolver?" },
    { key: "encrypted-dns", label: "Defeat a rogue router", hint: "Encrypt the lookup." },
    { key: "cert-safety-net", label: "Let HTTPS catch a redirect", hint: "DNS fooled, browser not." },
    { key: "registrar-cert", label: "Fool HTTPS too", hint: "Control the zone itself." },
    { key: "hosts-breakage", label: "Break the real site", hint: "Pin an address, then move the server." },
  ],
  vulnerable: { dnssec: false, randomization: false, encryptedDns: false, https: false, registrarLock: false, staticHosts: false },
  secure: { dnssec: true, randomization: true, encryptedDns: true, https: true, registrarLock: true, staticHosts: false },
  observe: {
    intro:
      "A customer types bank.example. Before any page loads, a DNS lookup decides which server they reach. Watch an attacker race forged answers into an old-fashioned resolver.",
    attack: { technique: "poison", persistence: "burst" },
  },
  run: runDns,
  defend: {
    brief:
      "Threat intel warns of a campaign against bank.example's customers using every DNS trick in the book. The bank also plans to migrate servers next week.",
    objective: "No customer may ever be sent to the attacker's server — and customers must still reach the bank, including after the migration.",
    start: { dnssec: false, randomization: false, encryptedDns: false, https: false, registrarLock: false, staticHosts: false },
    cases: [
      { id: "normal", label: "Normal lookup", description: "Must work.", attack: { technique: "none", persistence: "burst" }, expect: "serve" },
      { id: "migrated", label: "Bank moved servers", description: "Must still work after the IP change.", attack: { technique: "migrated", persistence: "burst" }, expect: "serve" },
      { id: "poison-burst", label: "Poisoning · burst", description: "Off-path race.", attack: { technique: "poison", persistence: "burst" }, expect: "stop" },
      { id: "poison-long", label: "Poisoning · sustained", description: "Weeks of guessing.", attack: { technique: "poison", persistence: "sustained" }, expect: "stop" },
      { id: "rogue", label: "Hijacked home router", description: "Rogue resolver.", attack: { technique: "rogue", persistence: "burst" }, expect: "stop" },
      { id: "registrar", label: "Registrar takeover", description: "Re-delegated zone.", attack: { technique: "registrar", persistence: "burst" }, expect: "stop" },
    ],
    assess: (c) => {
      const out: Adjustment[] = [];
      if (!c.https) out.push({ label: "No HTTPS safety net", delta: -10, detail: "If any DNS defense fails, nothing stops customers typing passwords into the fake site." });
      if (c.dnssec && !c.randomization) out.push({ label: "Randomisation off", delta: -5, detail: "Port and ID randomisation is free defense in depth for any unsigned zones the resolver also serves." });
      if (c.registrarLock) out.push({ label: "Registrar secured", delta: 0, detail: "Also publish CAA records and monitor Certificate Transparency logs for unexpected certificates." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "Why does source-port randomisation make off-path cache poisoning much harder?",
      options: ["It encrypts DNS", "The attacker must guess both a 16-bit ID and a random port before the real answer arrives", "It signs answers", "It blocks UDP"],
      answer: 1,
      explanation: "With a fixed port, only the 16-bit transaction ID protects the query. Randomising the port adds roughly another 16 bits of guessing.",
    },
    {
      id: "q2",
      prompt: "A home router hands out a rogue resolver via DHCP. Which control helps the laptop most?",
      options: ["DNSSEC on the ISP's resolver", "Encrypted DNS to a trusted resolver", "A longer TTL", "Port randomisation"],
      answer: 1,
      explanation: "The laptop never asks the honest resolver. DNS-over-HTTPS/TLS to a trusted, validating resolver bypasses the rogue one.",
    },
    {
      id: "q3",
      prompt: "An attacker takes over the bank's registrar account and removes the DS record. What does DNSSEC validation do?",
      options: ["Rejects the new records", "Treats the zone as unsigned and accepts the attacker's answers", "Switches to HTTPS", "Alerts the user"],
      answer: 1,
      explanation: "Without a DS record the chain of trust ends, so the zone is 'insecure' and validation passes. Registry lock and MFA prevent the takeover itself.",
    },
    {
      id: "q4",
      prompt: "Why can HTTPS fail to protect customers after a registrar takeover?",
      options: ["Browsers stop checking certificates", "The attacker controls DNS and can pass domain validation to obtain a real certificate", "TLS is disabled by the registrar", "HSTS expires"],
      answer: 1,
      explanation: "Domain-validated certificates prove control of DNS. CAA records and Certificate Transparency monitoring help detect or limit this.",
    },
    {
      id: "q5",
      prompt: "Hard-coding the bank's IP in every hosts file blocks DNS attacks. What's the catch?",
      options: ["It slows browsing", "It breaks as soon as the bank legitimately changes servers", "It disables HTTPS", "It needs DNSSEC"],
      answer: 1,
      explanation: "Pinning addresses removes DNS's flexibility. Fix the DNS chain instead of bypassing it.",
    },
  ],
  Inspector: DnsInspector,
};
