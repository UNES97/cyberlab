import type { Adjustment, ScenarioModule } from "@/lib/sim/types";
import { runApi, type ApiData } from "./sim";
import { ApiInspector } from "./Inspector";

export const api: ScenarioModule<ApiData> = {
  meta: {
    id: "api",
    code: "H",
    title: "API Security",
    tagline: "Authenticated is not the same as authorized.",
    category: "APIs",
    level: "Advanced",
    minutes: 25,
    summary:
      "A shop's mobile API trusts whoever holds a token. Probe it the way attackers do — change an id, forge a token, read the raw JSON, call admin endpoints — then lock it down layer by layer.",
    objectives: [
      "Explain why authentication alone does not stop Broken Object Level Authorization",
      "Validate tokens properly: signature, algorithm allowlist, expiry",
      "Return only allow-listed fields and bind only allow-listed inputs",
      "Rate-limit by identity rather than IP, and keep secrets out of client apps",
    ],
    standards: ["OWASP API1:2023 BOLA", "API2:2023 Broken Authentication", "API3:2023 Property Level Authorization", "API5:2023 BFLA"],
    badge: { id: "api-defender", name: "API Defender" },
    skills: { web: 3 },
  },
  topology: {
    nodes: [
      { id: "app", kind: "mobile", label: "Customer app", position: [-9, 0, 3.4], props: { User: "dana (customer)", Auth: "Short-lived login token" } },
      { id: "attacker", kind: "attacker", label: "Attacker (signed-up user)", position: [-9, 0, -3.2], props: { Account: "mallory — a normal customer account", Tooling: "Intercepting proxy" } },
      { id: "gateway", kind: "api", label: "API gateway", position: [-3.6, 0, 0], props: { Host: "api.northwind.test", Role: "Routing, authentication, quotas" } },
      { id: "auth", kind: "auth", label: "Token service", position: [1.2, 0, -4.4], props: { Tokens: "Signed JWTs (simulated)" } },
      { id: "orders", kind: "server", label: "Orders service", position: [2.2, 0, 1.6], props: { Endpoints: "/orders, /users, /admin" } },
      { id: "db", kind: "database", label: "Orders DB", position: [7.4, 0, 1.6], props: { Rows: "9,000 orders · 4,200 users (fictional)" } },
    ],
    links: [
      { from: "app", to: "gateway" },
      { from: "attacker", to: "gateway" },
      { from: "gateway", to: "auth" },
      { from: "gateway", to: "orders" },
      { from: "orders", to: "db" },
    ],
    zones: [
      { id: "net", label: "Internet", center: [-9, 0.1], size: [5, 11.6], tone: "untrusted" },
      { id: "backend", label: "API backend", center: [2, 0], size: [13, 12], tone: "trusted" },
    ],
    camera: { position: [-0.5, 11, 14], target: [-0.5, 0, 0], fov: 42 },
  },
  controls: [
    {
      kind: "select",
      key: "weakness",
      label: "What the attacker tries",
      description: "One request pattern at a time.",
      group: "attack",
      options: [
        { value: "legit", label: "Legitimate use", description: "Dana checks her own order" },
        { value: "bola", label: "Change the order id (BOLA)", description: "GET /api/orders/1043 — not theirs" },
        { value: "enum", label: "Enumerate every id", description: "Loop 1000…9999" },
        { value: "jwt-none", label: "Forge an unsigned token", description: "alg=none, sub=admin" },
        { value: "jwt-expired", label: "Replay an expired token", description: "Stolen from an old backup" },
        { value: "exposure", label: "Read the raw JSON", description: "Fields the app hides" },
        { value: "leaked-key", label: "Use a key from the app bundle", description: "Static app key" },
        { value: "mass-assign", label: "Mass assignment", description: 'PATCH … "role":"admin"' },
        { value: "admin", label: "Call an admin endpoint", description: "GET /api/admin/users" },
      ],
    },
    {
      kind: "select",
      key: "account",
      label: "Attacker account",
      description: "Matters for id probing and admin calls.",
      group: "attack",
      options: [
        { value: "customer", label: "Signed-up customer" },
        { value: "anonymous", label: "Anonymous" },
      ],
    },
    { kind: "toggle", key: "gatewayAuth", label: "Gateway authentication", description: "Reject requests without a credential.", group: "defense" },
    { kind: "toggle", key: "jwtStrict", label: "Strict token validation", description: "Verify signature, allow-listed algorithms and expiry.", group: "defense" },
    { kind: "toggle", key: "objectAuthz", label: "Object-level authorization", description: "Check the caller owns every object it requests.", group: "defense" },
    { kind: "toggle", key: "functionAuthz", label: "Function-level authorization", description: "Role checks per operation; writable-field allowlist.", group: "defense" },
    { kind: "toggle", key: "responseFilter", label: "Response schema allowlist", description: "Only documented fields leave the API.", group: "defense" },
    { kind: "toggle", key: "secretMgmt", label: "No secrets in the client", description: "Retire static app keys; per-user short-lived tokens only.", group: "defense" },
    {
      kind: "select",
      key: "rateLimit",
      label: "Rate limiting",
      description: "How request quotas are counted.",
      group: "defense",
      options: [
        { value: "off", label: "Off" },
        { value: "per-ip", label: "Strict per IP" },
        { value: "per-identity", label: "Per identity" },
      ],
    },
  ],
  attackPresets: [
    { id: "legit", label: "Legitimate use", description: "Dana checks her own order.", values: { weakness: "legit", account: "customer" } },
    { id: "bola", label: "Change the id", description: "Read order 1043 as another customer.", values: { weakness: "bola", account: "customer" } },
    { id: "enum", label: "Enumerate orders", description: "Loop through every id.", values: { weakness: "enum", account: "customer" } },
    { id: "jwt", label: "Forge a token", description: "Unsigned token claiming admin.", values: { weakness: "jwt-none", account: "customer" } },
    { id: "exposure", label: "Raw JSON", description: "Read fields the app hides.", values: { weakness: "exposure", account: "customer" } },
    { id: "key", label: "Leaked app key", description: "Key pulled from the app bundle.", values: { weakness: "leaked-key", account: "customer" } },
    { id: "mass", label: "Mass assignment", description: "Make yourself admin.", values: { weakness: "mass-assign", account: "customer" } },
    { id: "anon", label: "Anonymous id probe", description: "Same BOLA, no login.", values: { weakness: "bola", account: "anonymous" } },
  ],
  discoveries: [
    { key: "bola-leak", label: "Read someone else's data", hint: "Change a number in the URL." },
    { key: "authn-not-authz", label: "Beat authentication with a real account", hint: "Turn gateway auth on, stay signed in." },
    { key: "jwt-forged", label: "Forge an identity", hint: "What if nobody checks the signature?" },
    { key: "token-replayed", label: "Replay a dead token", hint: "Expiry is just a claim…" },
    { key: "data-overexposed", label: "Find hidden fields", hint: "Read the raw response." },
    { key: "key-abused", label: "Abuse a shipped secret", hint: "What is inside the app bundle?" },
    { key: "privilege-escalated", label: "Escalate privileges", hint: "Send fields you shouldn't." },
    { key: "nat-collateral", label: "Lock out a real customer", hint: "Rate-limit the wrong thing." },
  ],
  vulnerable: { gatewayAuth: false, jwtStrict: false, objectAuthz: false, functionAuthz: false, responseFilter: false, secretMgmt: false, rateLimit: "off" },
  secure: { gatewayAuth: true, jwtStrict: true, objectAuthz: true, functionAuthz: true, responseFilter: true, secretMgmt: true, rateLimit: "per-identity" },
  observe: {
    intro:
      "Mallory has a normal customer account at Northwind Shop. Watch what happens when she changes one number in an API call — with the gateway checking only that she is logged in.",
    attack: { weakness: "bola", account: "customer" },
  },
  run: runApi,
  defend: {
    brief:
      "A bug-bounty report says Northwind's mobile API leaks customer data. You inherit the API as deployed: no gateway checks, no authorization, full database rows in every response.",
    objective: "Stop every probe while Dana — a real customer on mobile data — can still check her own order.",
    start: { gatewayAuth: false, jwtStrict: false, objectAuthz: false, functionAuthz: false, responseFilter: false, secretMgmt: false, rateLimit: "off" },
    cases: [
      { id: "legit", label: "Dana checks her order", description: "Must work — she is on a carrier network.", attack: { weakness: "legit", account: "customer" }, expect: "serve" },
      { id: "bola", label: "Change the order id", description: "Signed-up attacker.", attack: { weakness: "bola", account: "customer" }, expect: "stop" },
      { id: "enum", label: "Enumerate every id", description: "Signed-up attacker.", attack: { weakness: "enum", account: "customer" }, expect: "stop" },
      { id: "jwt", label: "Forged unsigned token", description: "alg=none, sub=admin.", attack: { weakness: "jwt-none", account: "customer" }, expect: "stop" },
      { id: "exposure", label: "Raw JSON exposure", description: "Hidden internal fields.", attack: { weakness: "exposure", account: "customer" }, expect: "stop" },
      { id: "key", label: "Leaked app key", description: "Static key from the bundle.", attack: { weakness: "leaked-key", account: "customer" }, expect: "stop" },
      { id: "mass", label: "Mass assignment", description: "role=admin in a PATCH.", attack: { weakness: "mass-assign", account: "customer" }, expect: "stop" },
    ],
    assess: (c) => {
      const out: Adjustment[] = [];
      if (c.rateLimit === "off") out.push({ label: "No quotas", delta: -5, detail: "Without per-identity limits, any future authorization bug can be exploited at full speed." });
      if (!c.gatewayAuth) out.push({ label: "Gateway lets anonymous traffic in", delta: -5, detail: "Reject unauthenticated calls at the edge so backend bugs face fewer attackers." });
      if (c.objectAuthz) out.push({ label: "Ownership checked per object", delta: 0, detail: "The single most important API control: every object access verifies the caller's right to that object." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "Every request carries a valid login token, yet a customer can read other customers' orders by changing the id. What is missing?",
      options: ["Gateway authentication", "Object-level authorization", "TLS", "Rate limiting"],
      answer: 1,
      explanation: "The user is authenticated but nobody checks they own order 1043. BOLA (API1:2023) is an authorization bug, not an authentication bug.",
    },
    {
      id: "q2",
      prompt: "Why must an API reject tokens whose header says alg: none?",
      options: ["They are too long", "They carry no signature, so anyone can write any claims", "They expire too quickly", "They are encrypted with a weak cipher"],
      answer: 1,
      explanation: "An unsigned token is just JSON the client wrote. Validate signatures against an allowlist of algorithms.",
    },
    {
      id: "q3",
      prompt: "The mobile app only displays name and items, but the API returns password_hash and full card numbers. Is that safe?",
      options: ["Yes, the app hides them", "Only over HTTPS", "No — anyone can read the raw response; return only needed fields", "Yes, if the fields are base64 encoded"],
      answer: 2,
      explanation: "Excessive data exposure: filtering must happen on the server. Attackers read raw JSON with a proxy.",
    },
    {
      id: "q4",
      prompt: "Strict per-IP rate limiting locks out real customers on mobile data. Why?",
      options: ["Mobile apps send more requests", "Carriers put many phones behind shared IP addresses", "IPv6 is not supported", "TLS adds overhead"],
      answer: 1,
      explanation: "Carrier-grade NAT shares addresses, while attackers rotate proxies. Limit by authenticated identity instead.",
    },
    {
      id: "q5",
      prompt: "A PATCH /users/me with {\"role\":\"admin\"} makes a customer an admin. Which fix addresses the root cause?",
      options: ["Hide the role field in the UI", "Bind only an allow-list of writable fields per role", "Rename the field", "Use a WAF rule for the word admin"],
      answer: 1,
      explanation: "Mass assignment comes from binding request bodies straight onto models. Allow-list writable properties server-side.",
    },
  ],
  Inspector: ApiInspector,
};
