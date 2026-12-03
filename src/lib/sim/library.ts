import type { Level, NodeKind } from "./types";

/**
 * Catalogue of every scenario in the CYBERLAB roadmap. Only entries with
 * `available: true` have a simulation module registered in
 * src/scenarios/registry.ts; the rest are shown as "in development" and are
 * never clickable.
 */
export interface LibraryEntry {
  id: string;
  code: string;
  title: string;
  category: string;
  level: Level;
  minutes: number;
  blurb: string;
  available: boolean;
  targets: NodeKind[];
  standards: string[];
}

export const LIBRARY: LibraryEntry[] = [
  { id: "sql-injection", code: "A", title: "SQL Injection", category: "Web application", level: "Beginner", minutes: 15, available: true, targets: ["server", "database"], standards: ["OWASP A05:2025"], blurb: "Watch concatenated input rewrite a login query, then fix it at the root with parameters." },
  { id: "xss", code: "B", title: "Cross-Site Scripting", category: "Web application", level: "Intermediate", minutes: 20, available: true, targets: ["client", "server"], standards: ["OWASP A05:2025"], blurb: "Reflected, stored and DOM-based XSS, defended with output encoding, safe DOM APIs and CSP." },
  { id: "ddos", code: "C", title: "Distributed Denial of Service", category: "Network & availability", level: "Intermediate", minutes: 20, available: true, targets: ["router", "loadbalancer", "server"], standards: ["OWASP API4:2023"], blurb: "Volumetric, protocol and HTTP floods against a store — survive all three within budget." },
  { id: "mitm", code: "D", title: "Man-in-the-Middle", category: "Network & cryptography", level: "Beginner", minutes: 15, available: true, targets: ["client", "wifi"], standards: ["OWASP A04:2025"], blurb: "Plain HTTP, SSL stripping and forged certificates on café Wi-Fi; close the gaps with HSTS." },
  { id: "credentials", code: "E", title: "Brute Force & Credential Stuffing", category: "Identity", level: "Beginner", minutes: 15, available: true, targets: ["auth"], standards: ["OWASP A07:2025"], blurb: "Lockout, rate limiting, MFA and password hashing against automated login attacks." },
  { id: "phishing", code: "F", title: "Phishing & Social Engineering", category: "Human factor", level: "Beginner", minutes: 20, available: true, targets: ["client"], standards: ["MITRE T1566"], blurb: "Inspect simulated messages, lookalike domains, SPF, DKIM and DMARC." },
  { id: "csrf", code: "G", title: "Cross-Site Request Forgery", category: "Web application", level: "Intermediate", minutes: 15, available: true, targets: ["client", "server"], standards: ["OWASP A01:2025"], blurb: "Session cookies, SameSite, CSRF tokens and origin checks." },
  { id: "api", code: "H", title: "API Security", category: "APIs", level: "Advanced", minutes: 25, available: true, targets: ["api", "auth", "database"], standards: ["OWASP API Top 10"], blurb: "BOLA, broken authentication, excessive data exposure and leaked keys." },
  { id: "dns", code: "I", title: "DNS Spoofing & Hijacking", category: "Network", level: "Advanced", minutes: 20, available: true, targets: ["dns", "client"], standards: ["MITRE T1584.002"], blurb: "Resolver poisoning and hijacked records, defended with DNSSEC and certificate validation." },
  { id: "ransomware", code: "J", title: "Ransomware", category: "Incident response", level: "Expert", minutes: 30, available: true, targets: ["server", "database", "client"], standards: ["MITRE T1486"], blurb: "A fully simulated intrusion on a virtual file system — segmentation, EDR, offline backups." },
];

export const levelOrder: Level[] = ["Beginner", "Intermediate", "Advanced", "Expert"];

/** Signature colour for each lab — used for its tile, accents and chips (never inside the 3D scene). */
export const LAB_HUE: Record<string, string> = {
  "sql-injection": "#f97316",
  xss: "#ec4899",
  ddos: "#ef4444",
  mitm: "#0ea5e9",
  credentials: "#8b5cf6",
  phishing: "#f59e0b",
  csrf: "#14b8a6",
  api: "#6366f1",
  dns: "#06b6d4",
  ransomware: "#e11d48",
};
export const labHue = (id: string) => LAB_HUE[id] ?? "#7c3aed";
