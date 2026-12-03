import type { NodeKind } from "./types";

export interface ComponentInfo {
  title: string;
  role: string;
  risks: string[];
  practices: string[];
  labs: string[];
}

export const COMPONENTS: Record<NodeKind, ComponentInfo> = {
  client: {
    title: "Client device",
    role: "A user's laptop or desktop browser. It starts most interactions and holds sessions, cookies and credentials.",
    risks: ["Malicious scripts (XSS)", "Phishing and credential theft", "Traffic interception on untrusted networks"],
    practices: ["Keep browsers and OS patched", "Prefer HTTPS-only mode", "Use phishing-resistant MFA"],
    labs: ["mitm", "sql-injection"],
  },
  mobile: {
    title: "Mobile client",
    role: "A native app talking to backend APIs, often on cellular or public networks.",
    risks: ["Hard-coded API keys", "Disabled certificate validation", "Insecure local storage"],
    practices: ["Validate certificates (consider pinning)", "Never ship secrets in the app", "Use short-lived tokens"],
    labs: ["ddos"],
  },
  attacker: {
    title: "Threat actor",
    role: "A simulated adversary. In CYBERLAB it only ever acts inside the sandboxed model.",
    risks: ["Reconnaissance", "Exploitation", "Persistence and exfiltration"],
    practices: ["Assume breach", "Monitor and alert on anomalies", "Reduce attack surface"],
    labs: ["sql-injection", "mitm", "ddos"],
  },
  bot: {
    title: "Compromised device (bot)",
    role: "An IoT device, router or VM enrolled into a botnet and directed by a command-and-control server.",
    risks: ["DDoS participation", "Credential stuffing", "Spam and proxying"],
    practices: ["Behavioural bot detection", "Reputation filtering", "Rate limits per identity, not just IP"],
    labs: ["ddos"],
  },
  internet: {
    title: "Public Internet",
    role: "Untrusted transit between users and services. Assume anyone can observe or inject traffic here.",
    risks: ["Interception", "Spoofing", "Route hijacks"],
    practices: ["Encrypt in transit (TLS 1.2+)", "Authenticate endpoints", "Use DNSSEC where possible"],
    labs: ["mitm"],
  },
  router: {
    title: "Router / uplink",
    role: "Connects the network to its provider. Its bandwidth is a hard ceiling for everything behind it.",
    risks: ["Bandwidth saturation", "Misconfigured ACLs", "Firmware vulnerabilities"],
    practices: ["Upstream DDoS protection", "Ingress/egress filtering (BCP 38)", "Monitor utilisation"],
    labs: ["ddos"],
  },
  wifi: {
    title: "Wi-Fi access point",
    role: "A shared local network. On open or shared-key networks, other clients can see or redirect traffic.",
    risks: ["ARP spoofing", "Rogue access points", "Evil-twin networks"],
    practices: ["Client isolation", "WPA3-Enterprise", "Treat public Wi-Fi as hostile — rely on TLS"],
    labs: ["mitm"],
  },
  cdn: {
    title: "CDN / edge network",
    role: "Globally distributed proxies that cache content and absorb traffic close to its source.",
    risks: ["Origin IP exposure bypassing the edge", "Cache poisoning", "Misconfigured TLS between edge and origin"],
    practices: ["Lock origin to CDN IP ranges", "Enable scrubbing and bot rules", "Encrypt edge-to-origin"],
    labs: ["ddos"],
  },
  firewall: {
    title: "Network firewall",
    role: "Allows or denies traffic by address, port and protocol, separating trust zones.",
    risks: ["Over-permissive rules", "Rule sprawl", "Assuming 'inside' means trusted"],
    practices: ["Default deny", "Segment networks", "Review rules regularly"],
    labs: ["ddos"],
  },
  waf: {
    title: "Web application firewall",
    role: "Inspects HTTP requests against signatures and behavioural rules before they reach the application.",
    risks: ["Signature bypass via encoding or comments", "False positives blocking users", "False sense of security"],
    practices: ["Treat as defense in depth", "Tune rules to your app", "Fix root causes in code"],
    labs: ["sql-injection"],
  },
  loadbalancer: {
    title: "Load balancer",
    role: "Distributes requests across servers and often terminates TLS and applies L7 policies.",
    risks: ["Single point of failure", "Weak TLS configuration", "Header spoofing (X-Forwarded-For)"],
    practices: ["Health checks and redundancy", "Modern TLS", "Rate limiting at the edge"],
    labs: ["ddos"],
  },
  server: {
    title: "Application server",
    role: "Runs business logic: handles requests, builds queries and renders responses.",
    risks: ["Injection flaws", "Unpatched dependencies", "Verbose error messages"],
    practices: ["Parameterized queries", "Patch and pin dependencies", "Generic errors, detailed logs"],
    labs: ["sql-injection", "ddos", "mitm"],
  },
  api: {
    title: "API gateway",
    role: "Front door for APIs: routing, authentication, quotas and request validation.",
    risks: ["Broken object-level authorization", "Missing rate limits", "Excessive data exposure"],
    practices: ["Authorize every object access", "Quotas per client", "Return only needed fields"],
    labs: [],
  },
  auth: {
    title: "Authentication service",
    role: "Verifies identities and issues sessions or tokens.",
    risks: ["Credential stuffing", "Weak password storage", "Session fixation"],
    practices: ["MFA", "Argon2id / bcrypt hashing", "Rate limiting and lockout"],
    labs: [],
  },
  database: {
    title: "Database",
    role: "Stores the organisation's most valuable data: customers, orders, credentials.",
    risks: ["SQL injection", "Over-privileged app accounts", "Unencrypted backups"],
    practices: ["Least-privilege accounts", "Encryption at rest", "Never reachable from the Internet"],
    labs: ["sql-injection"],
  },
  cache: {
    title: "Cache",
    role: "In-memory store (e.g. Redis) for sessions and hot data.",
    risks: ["Exposed without authentication", "Cache poisoning", "Sensitive data at rest"],
    practices: ["Bind to private networks", "Require auth + TLS", "Set sensible TTLs"],
    labs: [],
  },
  siem: {
    title: "SIEM / monitoring",
    role: "Collects logs and alerts from across the estate so defenders can detect and investigate.",
    risks: ["Blind spots from missing logs", "Alert fatigue", "Logs tampered by intruders"],
    practices: ["Centralise and protect logs", "Alert on high-signal events", "Practise incident response"],
    labs: ["sql-injection"],
  },
  dns: {
    title: "DNS resolver",
    role: "Translates names to addresses. Every connection starts with a DNS lookup.",
    risks: ["Cache poisoning", "Hijacked records", "Open resolvers used for amplification"],
    practices: ["DNSSEC validation", "Registrar lock + MFA", "Restrict recursion"],
    labs: [],
  },
  mail: {
    title: "Mail server",
    role: "Receives, filters and delivers email. The front door for phishing and business email compromise.",
    risks: ["Spoofed senders", "Malicious links and attachments", "Credential-harvesting campaigns"],
    practices: ["Enforce SPF, DKIM and DMARC", "Link and attachment sandboxing", "Easy one-click reporting for users"],
    labs: ["phishing"],
  },
  backup: {
    title: "Backup vault",
    role: "Stores copies of data so it can be restored after deletion, corruption or ransomware.",
    risks: ["Backups reachable from production credentials", "Untested restores", "Backups encrypted along with live data"],
    practices: ["Offline or immutable copies (3-2-1 rule)", "Separate credentials and network", "Rehearse restores regularly"],
    labs: ["ransomware"],
  },
  reflector: {
    title: "Open reflectors",
    role: "Misconfigured public services (DNS, memcached, NTP) that answer spoofed requests with much larger replies.",
    risks: ["Amplification DDoS", "Abuse complaints", "Bandwidth costs"],
    practices: ["Disable unneeded UDP services", "Restrict to trusted clients", "Rate-limit responses"],
    labs: ["ddos"],
  },
};
