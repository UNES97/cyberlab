import type { Adjustment, ScenarioModule } from "@/lib/sim/types";
import { runCsrf, type CsrfData } from "./sim";
import { CsrfInspector } from "./Inspector";

const A = { loggedIn: true, stripReferer: false };

export const csrf: ScenarioModule<CsrfData> = {
  meta: {
    id: "csrf",
    code: "G",
    title: "Cross-Site Request Forgery",
    tagline: "Your browser, your cookie, someone else's request.",
    category: "Web application",
    level: "Intermediate",
    minutes: 15,
    summary:
      "Sam is signed in to Northwind Bank and opens a page on evil.example. Watch forms, images, redirects and fetch() make Sam's own browser send a transfer — then stop them with SameSite cookies, CSRF tokens, origin checks and a tight CORS policy, without breaking the real app.",
    objectives: [
      "Explain why ambient cookies make cross-site requests dangerous",
      "Apply SameSite=Lax/Strict accurately: which requests still carry the cookie",
      "Use synchronizer tokens and Origin/Referer checks as layered defenses",
      "Recognise traps: POST-only endpoints and CORS policies that reflect any origin",
    ],
    standards: ["OWASP A01:2025 Broken Access Control", "CWE-352", "CWE-942", "RFC 6265bis (SameSite)"],
    badge: { id: "session-guard", name: "Session Guard" },
    skills: { web: 2 },
  },
  topology: {
    nodes: [
      { id: "evil", kind: "attacker", label: "evil.example", position: [-8, 0, -3.4], props: { Role: "Attacker-controlled website", Goal: "Make visitors' browsers send transfers" } },
      { id: "victim", kind: "client", label: "Sam's browser", position: [-7.2, 0, 3], props: { User: "Sam (bank customer)", Tabs: "bank + other sites" } },
      { id: "www", kind: "server", label: "www.northwind-bank.test", position: [0.4, 0, -1.6], props: { Endpoints: "POST /transfer, GET /transfer (legacy), GET /account", Session: "Cookie for northwind-bank.test" } },
      { id: "api", kind: "api", label: "api.northwind-bank.test", position: [0.8, 0, 3.6], props: { Endpoint: "POST /transfer (JSON)", Callers: "The bank's web app on www" } },
      { id: "session", kind: "cache", label: "Session store", position: [6.2, 0, 2.8], props: { Holds: "Session id → user, CSRF token" } },
      { id: "ledger", kind: "database", label: "Accounts DB", position: [6.6, 0, -2.6], props: { Account: "Sam · €8,140", Attacker: "acct-6666 (fictional)" } },
    ],
    links: [
      { from: "victim", to: "evil", dashed: true },
      { from: "victim", to: "www" },
      { from: "victim", to: "api" },
      { from: "www", to: "session", dashed: true },
      { from: "api", to: "session", dashed: true },
      { from: "www", to: "ledger" },
      { from: "api", to: "ledger" },
    ],
    zones: [
      { id: "internet", label: "Other sites", center: [-7.3, -0.2], size: [6, 10.8], tone: "untrusted" },
      { id: "bank", label: "northwind-bank.test (one site)", center: [3.5, 0.4], size: [9.6, 10.4], tone: "trusted" },
    ],
    camera: { position: [-0.6, 11, 14], target: [-0.4, 0, 0.3], fov: 42 },
  },
  controls: [
    {
      kind: "select",
      key: "technique",
      label: "Request",
      description: "What makes Sam's browser talk to the bank.",
      group: "attack",
      options: [
        { value: "form", label: "Auto-submitting form", description: "Cross-site POST to www/transfer" },
        { value: "img", label: "Hidden <img> (GET)", description: "Subresource GET /transfer?to=…" },
        { value: "nav", label: "Scripted redirect (GET)", description: "Top-level navigation to /transfer?to=…" },
        { value: "fetch", label: "Cross-site fetch() with JSON", description: "Credentialed POST to api — needs a preflight" },
        { value: "legit", label: "Legitimate: Sam pays rent", description: "The bank's own app, www → api (same site)" },
        { value: "inbound", label: "Legitimate: newsletter link", description: "Cross-site link to GET /account" },
      ],
    },
    { kind: "toggle", key: "loggedIn", label: "Sam is signed in", description: "Does the browser hold a bank session cookie?", group: "attack" },
    { kind: "toggle", key: "stripReferer", label: "Attacker hides the Referer", description: "referrerpolicy=\"no-referrer\" on the attacker's page.", group: "attack" },
    {
      kind: "select",
      key: "sameSite",
      label: "Session cookie SameSite",
      description: "When the browser attaches the cookie to requests started by other sites.",
      group: "defense",
      options: [
        { value: "none", label: "None (+ Secure)", description: "Sent on every cross-site request" },
        { value: "lax", label: "Lax", description: "Only cross-site top-level GET navigations" },
        { value: "strict", label: "Strict", description: "Never on cross-site requests" },
      ],
    },
    { kind: "toggle", key: "csrfToken", label: "Synchronizer CSRF token", description: "Secret per-session token required in the form field / X-CSRF-Token header.", group: "defense" },
    {
      kind: "select",
      key: "originCheck",
      label: "Origin / Referer validation",
      description: "Check where state-changing requests come from.",
      group: "defense",
      options: [
        { value: "off", label: "Off" },
        { value: "lenient", label: "Lenient", description: "Reject foreign origins, allow if both headers missing" },
        { value: "strict", label: "Strict", description: "Require a matching Origin or Referer" },
      ],
    },
    { kind: "toggle", key: "postOnly", label: "State changes only via POST", description: "Retire GET /transfer; transfers must be POST.", group: "defense" },
    {
      kind: "select",
      key: "cors",
      label: "CORS on api.northwind-bank.test",
      description: "Which origins may make credentialed calls to the JSON API.",
      group: "defense",
      options: [
        { value: "none", label: "No CORS headers", description: "Every other origin is refused — including www" },
        { value: "reflect", label: "Reflect Origin + credentials", description: "Access-Control-Allow-Origin: <whatever was sent>" },
        { value: "allowlist", label: "Allowlist www only", description: "Allow-Origin: https://www.northwind-bank.test" },
      ],
    },
  ],
  attackPresets: [
    { id: "form", label: "Auto-submitting form", description: "The classic: a hidden form POSTs itself.", values: { technique: "form", ...A } },
    { id: "img", label: "Hidden <img> GET", description: "A state-changing GET as a subresource.", values: { technique: "img", ...A } },
    { id: "nav", label: "Top-level GET redirect", description: "Navigations are where Lax still sends cookies.", values: { technique: "nav", ...A } },
    { id: "fetch", label: "Cross-site JSON fetch", description: "Credentialed fetch() — triggers a preflight.", values: { technique: "fetch", ...A } },
    { id: "noref", label: "<img> GET, no Referer", description: "Leaves an origin check with no evidence.", values: { technique: "img", loggedIn: true, stripReferer: true } },
    { id: "logged-out", label: "Victim signed out", description: "Same form, but no session to ride.", values: { technique: "form", loggedIn: false, stripReferer: false } },
    { id: "legit", label: "Sam pays rent", description: "The real app: www calls api, same site.", values: { technique: "legit", ...A } },
    { id: "inbound", label: "Newsletter link", description: "A legitimate cross-site link to /account.", values: { technique: "inbound", ...A } },
  ],
  discoveries: [
    { key: "csrf-transfer", label: "Forge a transfer", hint: "A signed-in victim and one visit to evil.example." },
    { key: "post-trap", label: "Beat “POST only”", hint: "Forms can POST too — and submit themselves." },
    { key: "lax-gap", label: "Find the Lax gap", hint: "Lax still sends cookies on top-level GET navigations." },
    { key: "samesite-block", label: "Let SameSite keep the cookie home", hint: "Cross-site POST under Lax or Strict." },
    { key: "token-block", label: "Stop it with a CSRF token", hint: "The attacker can't read what they'd need to forge." },
    { key: "referer-bypass", label: "Slip past a lenient origin check", hint: "No Referer, no evidence…" },
    { key: "cors-leak", label: "Abuse a reflective CORS policy", hint: "Reflected Origin + credentials." },
    { key: "preflight-block", label: "Watch a preflight fail", hint: "JSON from another origin asks permission first." },
  ],
  vulnerable: { sameSite: "none", csrfToken: false, originCheck: "off", postOnly: false, cors: "reflect" },
  secure: { sameSite: "lax", csrfToken: true, originCheck: "strict", postOnly: true, cors: "allowlist" },
  observe: {
    intro:
      "Sam is signed in to Northwind Bank in one tab and opens a harmless-looking page on evil.example in another. That page never sees Sam's cookie — it doesn't need to. Follow the request it makes Sam's browser send.",
    attack: { technique: "form", ...A },
  },
  run: runCsrf,
  defend: {
    brief:
      "Northwind Bank's session cookie is SameSite=None, there are no CSRF tokens, a legacy GET /transfer still exists and the JSON API reflects any Origin with credentials (someone \"fixed\" a CORS error that way). Five forgery techniques will be tried against Sam — and Sam must still be able to bank.",
    objective: "No forged request may move money, while Sam can still pay rent in the bank's app and arrive signed in from a newsletter link.",
    start: { sameSite: "none", csrfToken: false, originCheck: "off", postOnly: false, cors: "reflect" },
    cases: [
      { id: "form", label: "Auto-submitting form", description: "Cross-site POST /transfer", attack: { technique: "form", ...A }, expect: "stop" },
      { id: "img", label: "Hidden <img> GET", description: "GET /transfer?to=acct-6666", attack: { technique: "img", ...A }, expect: "stop" },
      { id: "nav", label: "Top-level GET redirect", description: "location = …/transfer?to=…", attack: { technique: "nav", ...A }, expect: "stop" },
      { id: "fetch", label: "Cross-site JSON fetch", description: "Credentialed fetch() to the API", attack: { technique: "fetch", ...A }, expect: "stop" },
      { id: "noref", label: "<img> GET without Referer", description: "referrerpolicy=no-referrer", attack: { technique: "img", loggedIn: true, stripReferer: true }, expect: "stop" },
      { id: "legit", label: "Sam pays rent", description: "www → api transfer must succeed", attack: { technique: "legit", ...A }, expect: "serve" },
      { id: "inbound", label: "Newsletter link", description: "Must arrive signed in", attack: { technique: "inbound", ...A }, expect: "serve" },
    ],
    assess: (c) => {
      const out: Adjustment[] = [];
      if (c.csrfToken) out.push({ label: "CSRF tokens in place", delta: 0, detail: "The primary defense: forged requests can't include a secret the attacker can't read." });
      else out.push({ label: "No CSRF token", delta: -10, detail: "OWASP's primary CSRF defense is missing. SameSite and method rules help, but browsers differ and same-site attackers (a compromised subdomain) aren't stopped by SameSite." });
      if (c.sameSite === "none") out.push({ label: "SameSite=None on the session cookie", delta: -10, detail: "The cookie rides along on every cross-site request. Lax costs nothing here and removes most forgery paths in the browser." });
      if (c.cors === "reflect") out.push({ label: "CORS reflects any origin with credentials", delta: -15, detail: "Every website becomes a trusted client of the API: it can send credentialed requests and read the responses — including CSRF tokens." });
      else if (c.cors === "allowlist") out.push({ label: "CORS allowlist", delta: 0, detail: "Only the bank's own front-end may make credentialed API calls." });
      if (c.originCheck === "off") out.push({ label: "No origin verification", delta: -5, detail: "Checking Origin (falling back to Referer) is a cheap extra layer for state-changing requests." });
      else if (c.originCheck === "lenient") out.push({ label: "Lenient origin check", delta: -5, detail: "Requests with neither Origin nor Referer pass — and an attacker can strip the Referer at will." });
      if (!c.postOnly) out.push({ label: "State-changing GET still exposed", delta: -5, detail: "GET must be safe (RFC 9110 §9.2.1). A GET that moves money is reachable by links, images and redirects — and Lax cookies ride on top-level GETs." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "The attacker's page never sees Sam's session cookie. Why can it still move Sam's money?",
      options: [
        "It guesses the session id",
        "The browser attaches the bank's cookie to the forged request automatically",
        "evil.example and the bank share a database",
        "The bank sends the cookie to every site",
      ],
      answer: 1,
      explanation: "Cookies are ambient credentials. Whoever triggers a request to the bank, the browser adds the cookie — unless SameSite (or the server's own checks) intervene.",
    },
    {
      id: "q2",
      prompt: "The session cookie is SameSite=Lax. Which cross-site request still carries it?",
      options: [
        "An auto-submitting POST form",
        "An <img src> pointing at the bank",
        "A top-level GET navigation, such as a link or redirect",
        "A fetch() with credentials: 'include'",
      ],
      answer: 2,
      explanation: "Lax sends the cookie only on top-level navigations with a safe method. That's why state-changing GET endpoints remain exploitable under Lax.",
    },
    {
      id: "q3",
      prompt: "The bank moved transfers to POST only. Why isn't that enough on its own?",
      options: [
        "POST requests are not encrypted",
        "An attacker's page can contain a hidden form that POSTs itself",
        "Browsers convert POST to GET across sites",
        "POST bodies are visible in the URL",
      ],
      answer: 1,
      explanation: "HTML forms can POST to any site and script can submit them instantly. POST-only closes the link/image paths, not the form path.",
    },
    {
      id: "q4",
      prompt: "The API answers any Origin with that origin in Access-Control-Allow-Origin plus Allow-Credentials: true. What does that enable?",
      options: [
        "Nothing — CORS only affects reading responses",
        "Any website can send credentialed requests and read the responses, even fetching a CSRF token first",
        "Only subdomains can call the API",
        "The browser stops sending cookies",
      ],
      answer: 1,
      explanation: "Reflecting the origin with credentials trusts every site. The preflight passes, cookies go along (if SameSite allows), and responses — including secrets like CSRF tokens — become readable.",
    },
    {
      id: "q5",
      prompt: "Why does a synchronizer CSRF token stop the forged form?",
      options: [
        "The token encrypts the request",
        "The attacker can make the browser send requests but can't read the token from the bank's pages",
        "Tokens make cookies HttpOnly",
        "Tokens block JavaScript on evil.example",
      ],
      answer: 1,
      explanation: "The same-origin policy prevents evil.example from reading the bank's pages, so it can't learn the per-session token the server expects.",
    },
  ],
  Inspector: CsrfInspector,
};
