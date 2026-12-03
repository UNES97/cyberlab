import type { Adjustment, ScenarioModule } from "@/lib/sim/types";
import { runMitm, type MitmData } from "./sim";
import { MitmInspector } from "./Inspector";

export const mitm: ScenarioModule<MitmData> = {
  meta: {
    id: "mitm",
    code: "D",
    title: "Man-in-the-Middle",
    tagline: "Someone else is on the wire.",
    category: "Network & cryptography",
    level: "Beginner",
    minutes: 15,
    summary:
      "On café Wi-Fi, an attacker intercepts a laptop's traffic to its bank. See what plain HTTP exposes, how SSL stripping and forged certificates work, and why HSTS preload and Secure cookies close the gaps.",
    objectives: [
      "Explain what an on-path attacker can read and modify without TLS",
      "Understand certificate validation and why warnings must not be bypassed",
      "Describe SSL stripping and the first-visit gap in HSTS",
      "Harden a site with HTTPS, HSTS preload and Secure cookies",
    ],
    standards: ["OWASP A04:2025 Cryptographic Failures", "CWE-319", "RFC 6797 (HSTS)"],
    badge: { id: "channel-keeper", name: "Channel Keeper" },
    skills: { crypto: 3, network: 1 },
  },
  topology: {
    nodes: [
      { id: "laptop", kind: "client", label: "Victim laptop", position: [-8.4, 0, 1.6], props: { Browser: "Evergreen browser", Network: "Café Wi-Fi (open)" } },
      { id: "attacker", kind: "attacker", label: "Attacker on same Wi-Fi", position: [-4.2, 0, -3.4], props: { Technique: "ARP spoofing (simulated)", Position: "On-path" } },
      { id: "wifi", kind: "wifi", label: "Café Wi-Fi gateway", position: [-3.2, 0, 2.6], props: { Security: "Open network, no client isolation" } },
      { id: "internet", kind: "internet", label: "Internet", position: [1.4, 0, 1.2] },
      { id: "bank", kind: "server", label: "bank.example", position: [6.2, 0, 0.2], props: { Certificate: "Issued by a trusted CA (fictional)", Service: "Online banking" } },
    ],
    links: [
      { from: "laptop", to: "wifi" },
      { from: "laptop", to: "attacker", dashed: true },
      { from: "attacker", to: "wifi", dashed: true },
      { from: "wifi", to: "internet" },
      { from: "internet", to: "bank" },
    ],
    zones: [
      { id: "cafe", label: "Café network", center: [-5.6, 0], size: [8.6, 10.4], tone: "untrusted" },
      { id: "bankdc", label: "bank.example", center: [6.2, 0.2], size: [4.4, 5], tone: "trusted" },
    ],
    camera: { position: [-1, 10.5, 13], target: [-0.8, 0, 0], fov: 42 },
  },
  controls: [
    {
      kind: "select",
      key: "technique",
      label: "Attacker technique",
      description: "What the on-path attacker attempts.",
      group: "attack",
      options: [
        { value: "passive", label: "Passive sniffing", description: "Record everything, change nothing" },
        { value: "sslstrip", label: "SSL stripping", description: "Keep the victim on HTTP" },
        { value: "fakecert", label: "Forged certificate", description: "Impersonate bank.example over TLS" },
      ],
    },
    {
      kind: "select",
      key: "visit",
      label: "Victim history",
      description: "Has this browser visited the bank before?",
      group: "attack",
      options: [
        { value: "first", label: "First visit" },
        { value: "returning", label: "Returning (has session cookie)" },
      ],
    },
    {
      kind: "select",
      key: "userAction",
      label: "On a certificate warning, the user…",
      description: "Human behaviour you can't fully control.",
      group: "attack",
      options: [
        { value: "proceed", label: "Clicks “Proceed anyway”" },
        { value: "heed", label: "Goes back to safety" },
      ],
    },
    { kind: "toggle", key: "https", label: "HTTPS with redirect", description: "Serve the site over TLS and redirect http:// to https://.", group: "defense" },
    {
      kind: "select",
      key: "hsts",
      label: "HTTP Strict Transport Security",
      description: "Tell browsers to never use plain HTTP for this domain.",
      group: "defense",
      options: [
        { value: "off", label: "Off" },
        { value: "header", label: "Header (max-age=1y)", description: "Learned on first HTTPS visit" },
        { value: "preload", label: "Header + preload list", description: "Built into browsers" },
      ],
    },
    { kind: "toggle", key: "secureCookie", label: "Secure cookie flag", description: "Never send the session cookie over plain HTTP.", group: "defense" },
  ],
  attackPresets: [
    { id: "sniff", label: "Passive sniffing", description: "Returning user, attacker just listens.", values: { technique: "passive", visit: "returning", userAction: "proceed" } },
    { id: "strip-first", label: "SSL strip · first visit", description: "Exploits the HSTS first-visit gap.", values: { technique: "sslstrip", visit: "first", userAction: "proceed" } },
    { id: "strip-ret", label: "SSL strip · returning", description: "Victim has visited before.", values: { technique: "sslstrip", visit: "returning", userAction: "proceed" } },
    { id: "cert-click", label: "Forged cert · user proceeds", description: "The click-through problem.", values: { technique: "fakecert", visit: "first", userAction: "proceed" } },
    { id: "cert-heed", label: "Forged cert · user heeds", description: "A careful user.", values: { technique: "fakecert", visit: "first", userAction: "heed" } },
  ],
  discoveries: [
    { key: "plaintext", label: "Read plain-HTTP traffic", hint: "Turn HTTPS off." },
    { key: "ssl-stripped", label: "Strip HTTPS", hint: "HTTPS on, but no HSTS…" },
    { key: "cert-clickthrough", label: "Exploit a click-through", hint: "Forged cert, impatient user." },
    { key: "cookie-leak", label: "Leak a cookie over HTTPS", hint: "The very first request matters." },
    { key: "hsts-first-visit", label: "Find the HSTS first-visit gap", hint: "Header-only HSTS, new visitor." },
    { key: "hsts-blocked", label: "Watch HSTS fail closed", hint: "Make warnings non-bypassable." },
    { key: "warning-heeded", label: "See a user heed a warning", hint: "Sometimes people do the right thing." },
    { key: "metadata-only", label: "Reduce the attacker to metadata", hint: "Full TLS, nothing leaking." },
  ],
  vulnerable: { https: false, hsts: "off", secureCookie: false },
  secure: { https: true, hsts: "preload", secureCookie: true },
  observe: {
    intro:
      "A customer opens their bank's website from café Wi-Fi. An attacker at the next table has made their laptop the network's gateway. Follow the traffic and watch what the attacker can see.",
    attack: { technique: "passive", visit: "returning", userAction: "proceed" },
  },
  run: runMitm,
  defend: {
    brief:
      "bank.example's security review found that customers on public Wi-Fi are at risk. The site currently serves plain HTTP. Five attack runs will test your configuration — and in every one, the user clicks through warnings if given the chance.",
    objective: "No credentials or session cookies may reach the attacker in any run, for new and returning visitors alike.",
    start: { https: false, hsts: "off", secureCookie: false },
    cases: [
      { id: "sniff", label: "Passive sniffing · returning", description: "Attacker records traffic.", attack: { technique: "passive", visit: "returning", userAction: "proceed" }, expect: "stop" },
      { id: "strip-first", label: "SSL strip · first visit", description: "New visitor types bank.example.", attack: { technique: "sslstrip", visit: "first", userAction: "proceed" }, expect: "stop" },
      { id: "strip-ret", label: "SSL strip · returning", description: "Known visitor.", attack: { technique: "sslstrip", visit: "returning", userAction: "proceed" }, expect: "stop" },
      { id: "cert-first", label: "Forged cert · first visit", description: "User clicks through.", attack: { technique: "fakecert", visit: "first", userAction: "proceed" }, expect: "stop" },
      { id: "cert-ret", label: "Forged cert · returning", description: "User clicks through.", attack: { technique: "fakecert", visit: "returning", userAction: "proceed" }, expect: "stop" },
    ],
    assess: (c) => {
      const out: Adjustment[] = [];
      if (c.hsts === "preload") out.push({ label: "HSTS preloaded", delta: 0, detail: "Browsers enforce HTTPS before the first request — no first-visit gap, and certificate errors cannot be bypassed." });
      if (!c.secureCookie) out.push({ label: "Session cookie lacks Secure", delta: -10, detail: "Defense in depth: if any subdomain or path ever serves HTTP, the cookie leaks. Set Secure (and HttpOnly, SameSite)." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "The site supports HTTPS and redirects http:// to https://. Why can SSL stripping still work?",
      options: [
        "TLS 1.3 is broken",
        "The redirect itself travels over plain HTTP, so an on-path attacker can suppress it",
        "Redirects disable certificate validation",
        "The attacker has the server's private key",
      ],
      answer: 1,
      explanation: "The first request goes out as HTTP when the user types a bare domain. Whoever sits on-path can answer it and never let the upgrade happen.",
    },
    {
      id: "q2",
      prompt: "Why does HSTS with a header only (no preload) still leave a gap?",
      options: [
        "Headers are ignored by mobile browsers",
        "The browser only learns the policy after its first successful HTTPS visit",
        "HSTS headers expire after one hour",
        "Attackers can delete HSTS headers from HTTPS responses",
      ],
      answer: 1,
      explanation: "Trust on first use: a browser that has never seen the header has no policy yet. Preloading ships the policy inside the browser.",
    },
    {
      id: "q3",
      prompt: "With HSTS active, what happens when the attacker presents a forged certificate?",
      options: [
        "The user sees a warning and can proceed",
        "The browser silently accepts it",
        "The error is non-bypassable and the connection fails",
        "The browser falls back to HTTP",
      ],
      answer: 2,
      explanation: "RFC 6797 requires browsers to treat certificate errors on HSTS hosts as fatal — the 'Proceed anyway' option disappears.",
    },
    {
      id: "q4",
      prompt: "The whole site is HTTPS, but a session cookie was stolen on public Wi-Fi. What was the most likely gap?",
      options: [
        "The cookie had no Secure flag and was sent on an initial plain-HTTP request",
        "The cookie was too long",
        "TLS encrypts cookies only on POST requests",
        "The cookie had HttpOnly set",
      ],
      answer: 0,
      explanation: "Without Secure, the browser attaches the cookie to any http:// request for the domain — including the one before the redirect.",
    },
    {
      id: "q5",
      prompt: "With TLS correctly in place, what can a passive on-path attacker still learn?",
      options: [
        "Nothing at all",
        "Passwords but not cookies",
        "The site's hostname (DNS/SNI), timing and traffic volume",
        "The full URL path and query string",
      ],
      answer: 2,
      explanation: "TLS protects content, but metadata like the destination hostname, packet sizes and timing remain visible unless DNS is encrypted and Encrypted Client Hello is used.",
    },
  ],
  Inspector: MitmInspector,
};
