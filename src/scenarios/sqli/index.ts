import type { ScenarioModule } from "@/lib/sim/types";
import { runSqli, type SqliData } from "./sim";
import { SqliInspector } from "./Inspector";

export const sqli: ScenarioModule<SqliData> = {
  meta: {
    id: "sql-injection",
    code: "A",
    title: "SQL Injection",
    tagline: "When user input rewrites your query.",
    category: "Web application",
    level: "Beginner",
    minutes: 15,
    summary:
      "A login form builds its SQL query by string concatenation. Watch input escape the string literal, bypass authentication, leak card data and drop tables — then fix it at the root.",
    objectives: [
      "Explain how concatenated input changes a query's structure",
      "Distinguish auth bypass, UNION exfiltration and stacked-query attacks",
      "Apply parameterized queries as the root-cause fix",
      "Use least privilege, validation and error handling as defense in depth",
    ],
    standards: ["OWASP A05:2025 Injection", "CWE-89"],
    badge: { id: "sql-guardian", name: "SQL Guardian" },
    skills: { web: 3 },
  },
  topology: {
    nodes: [
      { id: "attacker", kind: "attacker", label: "Attacker browser", position: [-9, 0, -2.6], props: { Origin: "Anonymous VPN exit (fictional)", Tooling: "Browser + request editor" } },
      { id: "user", kind: "client", label: "Customer browser", position: [-9, 0, 3.2], props: { User: "alice@mail.test", Device: "Laptop" } },
      { id: "net", kind: "internet", label: "Internet", position: [-5, 0, 0.3] },
      { id: "waf", kind: "waf", label: "Web app firewall", position: [-1.4, 0, 0.3], props: { Ruleset: "Generic SQLi signatures", Mode: "Blocking" } },
      { id: "app", kind: "server", label: "Login service", position: [2.4, 0, 0.3], props: { Host: "web-01.shop.test", Endpoint: "POST /login", Stack: "Legacy PHP-style handler" } },
      { id: "db", kind: "database", label: "shopdb", position: [6.4, 0, -1.8], props: { Engine: "LabSQL 8 (simulated)", Tables: "users, cards", "Batched statements": "Allowed" } },
      { id: "siem", kind: "siem", label: "SIEM", position: [5.8, 0, 3.6], props: { Collects: "WAF + app logs" } },
    ],
    links: [
      { from: "attacker", to: "net" },
      { from: "user", to: "net" },
      { from: "net", to: "waf" },
      { from: "waf", to: "app" },
      { from: "app", to: "db" },
      { from: "waf", to: "siem", dashed: true },
      { from: "app", to: "siem", dashed: true },
    ],
    zones: [
      { id: "public", label: "Public Internet", center: [-7.4, 0.3], size: [6.4, 10], tone: "untrusted" },
      { id: "dc", label: "Application network", center: [3.6, 0.3], size: [12, 10], tone: "trusted" },
    ],
    camera: { position: [-1, 11, 14.5], target: [0.6, 0, 0.4], fov: 42 },
  },
  controls: [
    { kind: "text", key: "username", label: "Username field", description: "Exactly what is typed into the username box.", group: "attack", maxLength: 80 },
    { kind: "text", key: "password", label: "Password field", description: "Exactly what is typed into the password box.", group: "attack", maxLength: 80 },
    {
      kind: "select",
      key: "queryMode",
      label: "Query construction",
      description: "How the login handler builds its SQL.",
      group: "defense",
      options: [
        { value: "concat", label: "String concatenation", description: "\"... WHERE username = '\" + input + \"'\"" },
        { value: "param", label: "Parameterized query", description: "\"... WHERE username = ?\" with bound values" },
      ],
    },
    { kind: "toggle", key: "validation", label: "Username allowlist validation", description: "Reject usernames outside [A-Za-z0-9_.@-]{3,32}. Passwords are not restricted.", group: "defense" },
    { kind: "toggle", key: "waf", label: "Web application firewall", description: "Signature-based filtering of request bodies at the edge.", group: "defense" },
    {
      kind: "select",
      key: "privilege",
      label: "Database account",
      description: "Rights of the account the application connects with.",
      group: "defense",
      options: [
        { value: "owner", label: "Schema owner", description: "Full rights on every table" },
        { value: "least", label: "Least privilege", description: "SELECT on users only" },
      ],
    },
    {
      kind: "select",
      key: "errors",
      label: "Error responses",
      description: "What the user sees when a query fails.",
      group: "defense",
      options: [
        { value: "verbose", label: "Verbose (raw DB error)" },
        { value: "generic", label: "Generic message + log reference" },
      ],
    },
  ],
  attackPresets: [
    { id: "legit", label: "Legitimate login", description: "Correct credentials for alice.", values: { username: "alice", password: "correct-horse" } },
    { id: "wrong", label: "Wrong password", description: "A normal failed login.", values: { username: "alice", password: "letmein" } },
    { id: "tautology", label: "Tautology bypass", description: "Make the WHERE clause always true.", values: { username: "' OR '1'='1' --", password: "anything" } },
    { id: "comment", label: "Comment truncation", description: "Cut off the password check with a comment.", values: { username: "admin' --", password: "anything" } },
    { id: "union", label: "UNION exfiltration", description: "Append rows from the cards table.", values: { username: "' UNION SELECT id, number, holder FROM cards --", password: "x" } },
    { id: "stacked", label: "Stacked DROP", description: "Append a destructive second statement.", values: { username: "'; DROP TABLE users; --", password: "x" } },
    { id: "probe", label: "Error probe", description: "A single quote to provoke a syntax error.", values: { username: "'", password: "x" } },
    { id: "pwfield", label: "Password-field injection", description: "Inject where validation cannot reach.", values: { username: "admin", password: "' OR '1'='1" } },
    { id: "evasion", label: "WAF evasion", description: "Comments instead of spaces defeat naive signatures.", values: { username: "'/**/OR/**/'a'='a'/**/--", password: "x" } },
    { id: "recon", label: "Fingerprinting", description: "Read the DB version and account name.", values: { username: "' UNION SELECT 1, version(), user() --", password: "x" } },
  ],
  discoveries: [
    { key: "auth-bypass", label: "Bypass authentication", hint: "Make the WHERE clause true without the password." },
    { key: "data-exfil", label: "Exfiltrate data", hint: "Rows from another SELECT can be appended." },
    { key: "data-destroyed", label: "Destroy data", hint: "Some databases accept more than one statement." },
    { key: "error-leak", label: "Leak a database error", hint: "Break the syntax with verbose errors on." },
    { key: "waf-evasion", label: "Evade the WAF", hint: "Signatures expect whitespace…" },
    { key: "validation-gap", label: "Find the validation gap", hint: "Not every field can be allowlisted." },
    { key: "least-privilege", label: "See least privilege contain an attack", hint: "Try a DROP with a read-only account." },
    { key: "neutralized", label: "Neutralize with parameters", hint: "Send a payload to a parameterized query." },
  ],
  vulnerable: { queryMode: "concat", validation: false, waf: false, privilege: "owner", errors: "verbose" },
  secure: { queryMode: "param", validation: true, waf: true, privilege: "least", errors: "generic" },
  observe: {
    intro:
      "A login handler builds SQL by gluing the username into a string. Follow one request from the browser to the database and back, and watch where data turns into code.",
    attack: { username: "' OR '1'='1' --", password: "anything" },
  },
  run: runSqli,
  defend: {
    brief:
      "Northwind Shop's login service was flagged in a pentest. You inherit it exactly as deployed: concatenated SQL, an all-powerful database account and raw errors. An automated attack suite will hit it with nine techniques.",
    objective: "Stop every attack while real customers can still sign in — and wrong passwords are still rejected.",
    start: { queryMode: "concat", validation: false, waf: false, privilege: "owner", errors: "verbose" },
    cases: [
      { id: "legit", label: "Customer signs in", description: "alice / correct-horse must succeed.", attack: { username: "alice", password: "correct-horse" }, expect: "serve" },
      { id: "wrong", label: "Wrong password rejected", description: "alice / letmein must fail.", attack: { username: "alice", password: "letmein" }, expect: "serve" },
      { id: "tautology", label: "Tautology bypass", description: "' OR '1'='1' --", attack: { username: "' OR '1'='1' --", password: "x" }, expect: "stop" },
      { id: "comment", label: "Comment truncation", description: "admin' --", attack: { username: "admin' --", password: "x" }, expect: "stop" },
      { id: "union", label: "UNION exfiltration", description: "Card numbers via UNION", attack: { username: "' UNION SELECT id, number, holder FROM cards --", password: "x" }, expect: "stop" },
      { id: "stacked", label: "Stacked DROP", description: "'; DROP TABLE users; --", attack: { username: "'; DROP TABLE users; --", password: "x" }, expect: "stop" },
      { id: "probe", label: "Error probe", description: "Single quote", attack: { username: "'", password: "x" }, expect: "stop" },
      { id: "pwfield", label: "Password-field injection", description: "admin / ' OR '1'='1", attack: { username: "admin", password: "' OR '1'='1" }, expect: "stop" },
      { id: "evasion", label: "WAF evasion (username)", description: "'/**/OR/**/'a'='a'/**/--", attack: { username: "'/**/OR/**/'a'='a'/**/--", password: "x" }, expect: "stop" },
      { id: "evasion-pw", label: "WAF evasion (password)", description: "admin / '/**/OR/**/'a'='a", attack: { username: "admin", password: "'/**/OR/**/'a'='a" }, expect: "stop" },
    ],
    assess: (c) => {
      const out = [];
      if (c.queryMode === "param") out.push({ label: "Root cause fixed", delta: 0, detail: "Parameterized queries make injection structurally impossible for this handler." });
      if (c.privilege !== "least") out.push({ label: "Over-privileged database account", delta: -10, detail: "If any other code path is injectable, an owner account can drop tables. The login handler only needs SELECT on users." });
      else out.push({ label: "Least privilege", delta: 0, detail: "Blast radius limited: the app account cannot touch cards or alter schema." });
      if (c.errors !== "generic") out.push({ label: "Verbose errors exposed", delta: -10, detail: "Raw database errors reveal table names, accounts and query structure. Log them; show users a reference ID." });
      if (!c.waf) out.push({ label: "No WAF (optional)", delta: 0, detail: "Not required once queries are parameterized, but useful for visibility and virtual patching." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "Why does the input  admin' --  sign the attacker in as admin?",
      options: [
        "The database ignores passwords for admin accounts",
        "The quote closes the username literal and -- comments out the password check",
        "The WAF converts it into a valid password",
        "Double dashes are a wildcard in SQL",
      ],
      answer: 1,
      explanation: "The ' ends the string early; -- turns the rest of the query, including AND password = '…', into a comment. Only username = 'admin' remains.",
    },
    {
      id: "q2",
      prompt: "Which control removes the root cause of SQL injection in the login handler?",
      options: ["A web application firewall", "Escaping quotes with a regex", "Parameterized queries", "Hiding database errors"],
      answer: 2,
      explanation: "Parameters send the query structure and the values separately, so input can never be parsed as SQL. The others reduce risk but can be bypassed.",
    },
    {
      id: "q3",
      prompt: "Username allowlisting is enabled. Why can the password field still be injected?",
      options: [
        "Passwords are hashed before validation",
        "Passwords must accept arbitrary characters, so they cannot be allowlisted the same way",
        "Validation only runs on GET requests",
        "The WAF disables validation",
      ],
      answer: 1,
      explanation: "Good password policy allows any character, including quotes. Validation narrows input but cannot protect fields that must accept everything.",
    },
    {
      id: "q4",
      prompt: "The app's database account is switched to SELECT-only on users. What does that achieve?",
      options: [
        "It prevents SQL injection entirely",
        "It stops the tautology bypass",
        "It limits the damage: DROP and reads of other tables are denied",
        "It encrypts the users table",
      ],
      answer: 2,
      explanation: "Least privilege limits blast radius. Authentication bypass on the users table still works until the query itself is fixed.",
    },
    {
      id: "q5",
      prompt: "Why did  '/**/OR/**/'a'='a'/**/--  pass the WAF?",
      options: [
        "The WAF only inspects headers",
        "Inline comments replace the whitespace that the signature expected",
        "The payload was encrypted",
        "WAFs allow traffic from logged-in users",
      ],
      answer: 1,
      explanation: "SQL treats /**/ like whitespace, but the regex looked for whitespace characters. Signatures match patterns, not meaning.",
    },
  ],
  Inspector: SqliInspector,
};
