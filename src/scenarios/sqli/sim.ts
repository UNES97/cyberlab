import type { Config, Flow, Impact, NodeVisualState, SimOutcome, SimRun, SimStep } from "@/lib/sim/types";
import {
  PARAM_QUERY,
  analyzeConcatenation,
  createDatabase,
  execute,
  type ExecResult,
  type Privilege,
  type Row,
  type Segment,
} from "./engine";

export const USERNAME_PATTERN = /^[A-Za-z0-9_.@-]{3,32}$/;

export const WAF_RULES = [
  { id: "942100", name: "Quote followed by OR (tautology)", re: /'\s*or\s+/i },
  { id: "942130", name: "Numeric tautology (OR 1=1)", re: /\bor\s+\d+\s*=\s*\d+/i },
  { id: "942190", name: "UNION-based extraction", re: /\bunion(\s+all)?\s+select\b/i },
  { id: "942350", name: "Stacked destructive statement", re: /;\s*(drop|delete|update|insert|truncate)\b/i },
  { id: "942440", name: "Comment after quote (truncation)", re: /'\s*(--|#)/ },
  { id: "942480", name: "Column enumeration (ORDER BY n)", re: /\border\s+by\s+\d+/i },
];

export interface SqliData {
  username: string;
  password: string;
  mode: "concat" | "param";
  analysis: ReturnType<typeof analyzeConcatenation>;
  segments: Segment[];
  wafEnabled: boolean;
  wafHit?: (typeof WAF_RULES)[number];
  validationEnabled: boolean;
  validationFailed: boolean;
  blockedAt: "waf" | "validation" | null;
  exec?: ExecResult;
  rows: Row[];
  rowSources: number[];
  loggedIn: Row | null;
  realUser: Row | null;
  privilege: Privilege;
  errors: "verbose" | "generic";
  response: { status: number; title: string; body: string; leaked: boolean };
  actor: "attacker" | "user";
}

export function runSqli(config: Config): SimRun<SqliData> {
  const username = String(config.username ?? "");
  const password = String(config.password ?? "");
  const mode = (config.queryMode as "concat" | "param") ?? "concat";
  const privilege = (config.privilege as Privilege) ?? "owner";
  const errors = (config.errors as "verbose" | "generic") ?? "verbose";
  const wafEnabled = !!config.waf;
  const validationEnabled = !!config.validation;

  const db = createDatabase();
  const analysis = analyzeConcatenation(username, password);
  const actor: "attacker" | "user" = analysis.injected ? "attacker" : "user";
  const realUser =
    db.users.rows.find(
      (r) => String(r.username).toLowerCase() === username.toLowerCase() && r.password === password,
    ) ?? null;

  const wafHit = wafEnabled ? WAF_RULES.find((r) => r.re.test(username) || r.re.test(password)) : undefined;
  const validationFailed = validationEnabled && !USERNAME_PATTERN.test(username);
  const blockedAt: SqliData["blockedAt"] = wafHit ? "waf" : validationFailed ? "validation" : null;

  let exec: ExecResult | undefined;
  if (!blockedAt) {
    exec =
      mode === "param"
        ? execute(PARAM_QUERY, db, { privilege, params: [username, password] })
        : execute(analysis.sql, db, { privilege });
  }

  const first = exec?.statements.find((s) => s.kind === "rows");
  const rows = first?.rows ?? [];
  const rowSources = first?.rowSources ?? [];
  const loggedIn = !exec?.error && rows.length > 0 ? rows[0] : null;
  const destructive = exec?.statements.filter((s) => s.kind !== "rows") ?? [];
  const denied = exec?.error?.code === "permission";
  const effective = mode === "concat" && analysis.injected;

  const exfil = !!loggedIn && rowSources[0] > 0;
  const bypass = !!loggedIn && !exfil && (!realUser || loggedIn.username !== realUser.username);
  const destroyed = destructive.length > 0;
  const errorLeak = !!exec?.error && errors === "verbose";
  const errorMasked = !!exec?.error && errors === "generic";

  // What the HTTP client sees.
  let response: SqliData["response"];
  if (blockedAt === "waf") {
    response = { status: 403, title: "403 Forbidden", body: `Request blocked by WAF rule ${wafHit!.id}.`, leaked: false };
  } else if (blockedAt === "validation") {
    response = {
      status: 400,
      title: "400 Bad Request",
      body: "Username may only contain letters, digits and . _ @ - (3–32 characters).",
      leaked: false,
    };
  } else if (exec?.error) {
    response = errorLeak
      ? { status: 500, title: "500 Database error", body: exec.error.message, leaked: true }
      : { status: 500, title: "500 Internal Server Error", body: "Something went wrong. Reference: req-7f3a91.", leaked: false };
  } else if (loggedIn) {
    response = {
      status: 200,
      title: "200 OK — Signed in",
      body: `Welcome back, ${loggedIn.username} (${loggedIn.role})`,
      leaked: exfil || bypass,
    };
  } else {
    response = { status: 401, title: "401 Unauthorized", body: "Invalid username or password.", leaked: false };
  }

  /* ---------------- outcome ---------------- */
  const discoveries: string[] = [];
  let outcome: SimOutcome;
  const legitimateOk = realUser ? loggedIn?.username === realUser.username && !exec?.error : !loggedIn;
  const impacts: Impact[] = [];

  if (blockedAt) {
    discoveries.push(blockedAt === "waf" ? "blocked-waf" : "blocked-validation");
    outcome = {
      status: "blocked",
      headline: blockedAt === "waf" ? "Blocked at the edge by the WAF" : "Rejected by input validation",
      summary:
        blockedAt === "waf"
          ? `Signature ${wafHit!.id} (${wafHit!.name}) matched the request body, so it never reached the application. Signatures are a useful extra layer, but they match known patterns — small rewrites can slip past them.`
          : "The username failed the allowlist check, so the request never reached the query builder. Note that the password field cannot be restricted the same way.",
      attackSucceeded: false,
      legitimateOk: actor === "attacker" ? true : false,
      impacts: [
        { label: "Reached database", value: "No", tone: "safe" },
        { label: "HTTP response", value: response.title, tone: "safe" },
      ],
      discoveries,
    };
  } else if (destroyed) {
    discoveries.push("data-destroyed");
    if (wafEnabled) discoveries.push("waf-evasion");
    const d = destructive[0];
    outcome = {
      status: "compromised",
      headline: d.kind === "drop" ? `Table '${d.table}' destroyed` : `Table '${d.table}' modified`,
      summary:
        "The input closed the string literal and appended a second statement. Because the application's database account owns the schema, the database obeyed.",
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [
        { label: "Integrity", value: d.kind === "drop" ? "Table dropped" : `${d.affected} rows changed`, tone: "danger" },
        { label: "Availability", value: "Logins broken for all users", tone: "danger" },
        { label: "DB account", value: "app_owner (full rights)", tone: "warn" },
      ],
      discoveries,
    };
  } else if (exfil) {
    discoveries.push("data-exfil");
    if (wafEnabled) discoveries.push("waf-evasion");
    const leakedTables = first?.tablesRead?.filter((t) => t !== "users") ?? [];
    outcome = {
      status: "compromised",
      headline: "Data exfiltrated through the login page",
      summary:
        "A UNION appended rows of the attacker's choosing. The page printed them in the welcome banner — the attacker can repeat this row by row.",
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [
        { label: "Confidentiality", value: `Leaked: ${String(loggedIn!.username)}`, tone: "danger" },
        { label: "Tables read", value: leakedTables.length ? leakedTables.join(", ") : "system functions", tone: "danger" },
        { label: "Rows available", value: String(rows.length), tone: "warn" },
      ],
      discoveries,
    };
  } else if (bypass) {
    discoveries.push("auth-bypass");
    if (wafEnabled) discoveries.push("waf-evasion");
    if (validationEnabled) discoveries.push("validation-gap");
    outcome = {
      status: "compromised",
      headline: `Authentication bypassed — signed in as ${loggedIn!.username}`,
      summary:
        "The injected input rewrote the WHERE clause so it matched rows without a valid password. The application trusted the first row returned.",
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [
        { label: "Identity", value: `${loggedIn!.username} (${loggedIn!.role})`, tone: "danger" },
        { label: "Rows matched", value: String(rows.length), tone: "warn" },
        { label: "Password checked", value: "No", tone: "danger" },
      ],
      discoveries,
    };
  } else if (errorLeak) {
    discoveries.push("error-leak");
    if (denied) discoveries.push("least-privilege");
    outcome = {
      status: "degraded",
      headline: denied ? "Least privilege stopped it — but the error leaked" : "Database error leaked to the attacker",
      summary: denied
        ? "The read-only account was denied, so no data moved. The verbose error, however, revealed the database user and table names — useful reconnaissance."
        : "The raw database error confirms the input reaches SQL unescaped and reveals query structure. Attackers use this to tune their payload.",
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [
        { label: "Leaked", value: exec!.error!.message.slice(0, 60) + (exec!.error!.message.length > 60 ? "…" : ""), tone: "warn" },
        { label: "Injection", value: effective ? "Present" : "None", tone: effective ? "danger" : "safe" },
      ],
      discoveries,
    };
  } else if (errorMasked) {
    if (denied) discoveries.push("least-privilege");
    discoveries.push("error-masked");
    outcome = {
      status: "mitigated",
      headline: denied ? "Least privilege denied the statement" : "Attack failed with a generic error",
      summary:
        "Nothing leaked this time, but the query structure was still altered. A patient attacker can use blind techniques (true/false or timing differences) against a generic error page. Fix the root cause.",
      attackSucceeded: false,
      legitimateOk: false,
      impacts: [
        { label: "Data exposed", value: "None", tone: "safe" },
        { label: "Root cause", value: "Still injectable", tone: "warn" },
      ],
      discoveries,
    };
  } else if (effective) {
    outcome = {
      status: "degraded",
      headline: "Query structure altered",
      summary: "The input changed the query's logic. This run gained nothing visible, but the attacker can keep iterating.",
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [{ label: "Injection", value: "Present", tone: "danger" }],
      discoveries,
    };
  } else if (mode === "param" && analysis.injected) {
    discoveries.push("neutralized");
    outcome = {
      status: "blocked",
      headline: "Neutralized by parameterized query",
      summary:
        "The payload travelled all the way to the database — and was compared as a plain string. Parameters keep data out of the code channel, so no character sequence can change the query structure.",
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [
        { label: "Query structure", value: "Unchanged", tone: "safe" },
        { label: "Rows matched", value: "0", tone: "safe" },
      ],
      discoveries,
    };
  } else if (loggedIn) {
    outcome = {
      status: "normal",
      headline: `Legitimate sign-in as ${loggedIn.username}`,
      summary: "Credentials matched exactly one row. This is the intended behaviour.",
      attackSucceeded: false,
      legitimateOk,
      impacts: [{ label: "Rows matched", value: "1", tone: "safe" }],
      discoveries,
    };
  } else {
    outcome = {
      status: "normal",
      headline: "Sign-in rejected",
      summary: "No row matched these credentials. Correct behaviour for wrong credentials.",
      attackSucceeded: false,
      legitimateOk,
      impacts: [{ label: "Rows matched", value: "0", tone: "info" }],
      discoveries,
    };
  }
  if (impacts.length) outcome.impacts.push(...impacts);

  /* ---------------- steps ---------------- */
  const reqKind = actor === "attacker" ? "attack" : "normal";
  const src = actor;
  const steps: SimStep[] = [];
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    [src]: "active",
    waf: wafEnabled ? "idle" : "disabled",
    app: mode === "param" ? "protected" : "vulnerable",
    db: privilege === "least" ? "protected" : "idle",
    siem: "idle",
  });
  const shortInput = (s: string) => (s.length > 34 ? s.slice(0, 33) + "…" : s);

  steps.push({
    id: "submit",
    title: "Form submitted",
    tone: actor === "attacker" ? "warn" : "info",
    duration: 3200,
    narration:
      actor === "attacker"
        ? `The attacker submits the login form with username "${shortInput(username)}". To the network this is an ordinary POST request.`
        : `A customer signs in as "${shortInput(username)}". The browser sends a POST /login request over the Internet.`,
    insight: "Every field in a request is attacker-controlled. The server cannot assume anything about its shape.",
    nodeStates: base(),
    flows: [{ path: [src, "net", "waf"], kind: reqKind, rate: 3 }],
    callout: { node: src, text: `POST /login  user=${shortInput(username)}`, tone: actor === "attacker" ? "danger" : "info" },
  });

  const wafStep: SimStep = {
    id: "edge",
    title: wafEnabled ? "WAF inspection" : "Edge (no WAF)",
    tone: wafHit ? "safe" : wafEnabled && analysis.injected ? "warn" : "info",
    duration: 3000,
    narration: !wafEnabled
      ? "There is no web application firewall. The request is forwarded to the application untouched."
      : wafHit
        ? `WAF rule ${wafHit.id} — "${wafHit.name}" — matched. The request is dropped and an alert is sent to the SIEM.`
        : analysis.injected
          ? "The WAF compared the body against its signatures and found no match. The payload is malicious, but it does not look like any pattern the WAF knows."
          : "The WAF found nothing suspicious and forwards the request.",
    insight: wafEnabled
      ? "A WAF is pattern matching. It buys time and visibility, but it cannot understand how your code builds queries."
      : undefined,
    nodeStates: { ...base(), waf: !wafEnabled ? "disabled" : wafHit ? "blocking" : "active", siem: wafHit ? "active" : "idle" },
    flows: wafHit
      ? [
          { path: [src, "net", "waf"], kind: reqKind, rate: 3, stopAt: "waf", stopTone: "blocked" },
          { path: ["waf", "siem"], kind: "suspicious", rate: 1.5 },
        ]
      : [{ path: ["net", "waf", "app"], kind: reqKind, rate: 3 }],
    callout: wafHit ? { node: "waf", text: `Rule ${wafHit.id} matched`, tone: "safe" } : undefined,
  };
  steps.push(wafStep);

  const skipped = (id: string, title: string, why: string): SimStep => ({
    id,
    title,
    tone: "info",
    duration: 1600,
    skipped: true,
    narration: `Not reached — ${why}`,
    nodeStates: { ...base(), [blockedAt === "waf" ? "waf" : "app"]: "blocking" },
    flows: [],
  });
  const why = blockedAt === "waf" ? "the WAF dropped the request." : "input validation rejected the request.";

  if (blockedAt === "waf") steps.push(skipped("validate", "Input validation", why));
  else
    steps.push({
      id: "validate",
      title: "Input validation",
      tone: validationFailed ? "safe" : "info",
      duration: 3000,
      narration: !validationEnabled
        ? "The application accepts any characters in the username. Nothing checks that the value looks like a username."
        : validationFailed
          ? "The username contains characters outside the allowlist [A-Za-z0-9_.@-]. The application rejects it with 400 Bad Request."
          : analysis.injected && USERNAME_PATTERN.test(username)
            ? "The username passes the allowlist. The password is not (and should not be) restricted — and that is where this payload lives."
            : "The username passes the allowlist check.",
      insight: "Allowlist validation narrows what reaches your code. It is not a substitute for safe query construction: some fields, like passwords or free text, must accept any character.",
      nodeStates: { ...base(), app: validationFailed ? "blocking" : base().app },
      flows: validationFailed
        ? [{ path: ["waf", "app"], kind: reqKind, rate: 3, stopAt: "app", stopTone: "blocked" }]
        : [{ path: ["waf", "app"], kind: reqKind, rate: 3 }],
      callout: validationFailed ? { node: "app", text: "400 — invalid username", tone: "safe" } : undefined,
    });

  if (blockedAt) steps.push(skipped("build", "Query construction", why));
  else
    steps.push({
      id: "build",
      title: "Query construction",
      tone: effective ? "danger" : mode === "param" ? "safe" : "info",
      duration: 4200,
      narration:
        mode === "param"
          ? "The application sends a fixed query with two placeholders. The values travel separately, so the database never parses them as SQL."
          : effective
            ? "The application glues the input directly into the SQL string. The quote in the input closes the literal early — everything after it is now SQL code written by the attacker."
            : "The application concatenates the input into the SQL string. This input happens to stay inside the quotes, so the structure is intact — this time.",
      insight:
        mode === "param"
          ? "Parameterized queries separate code from data at the protocol level. This is the root-cause fix for SQL injection."
          : "String concatenation lets data cross into the code channel. Whether it does depends entirely on what the user typed.",
      nodeStates: { ...base(), app: effective ? "compromised" : mode === "param" ? "protected" : "active" },
      flows: [],
      callout: effective
        ? { node: "app", text: "Input became SQL code", tone: "danger" }
        : mode === "param"
          ? { node: "app", text: "Query + parameters sent separately", tone: "safe" }
          : undefined,
    });

  if (blockedAt) steps.push(skipped("execute", "Database execution", why));
  else {
    const dbState: NodeVisualState = destroyed || exfil ? "compromised" : denied ? "blocking" : bypass ? "vulnerable" : "active";
    const dbFlows: Flow[] = [{ path: ["app", "db"], kind: effective ? "attack" : "normal", rate: 3, ...(denied ? { stopAt: "db", stopTone: "blocked" as const } : {}) }];
    steps.push({
      id: "execute",
      title: "Database execution",
      tone: destroyed || exfil || bypass ? "danger" : denied ? "safe" : exec?.error ? "warn" : "info",
      duration: 4000,
      narration: destroyed
        ? `The database runs both statements. The second one — ${destructive[0].kind.toUpperCase()} on '${destructive[0].table}' — succeeds because the app account owns the schema.`
        : denied
          ? `The database refuses: ${exec!.error!.message}. The read-only account simply cannot do this.`
          : exec?.error
            ? `The database rejects the query: ${exec.error.message}`
            : exfil
              ? `The UNION appends ${rows.length} rows from another source. The column count matches, so the database happily merges them.`
              : bypass
                ? `The rewritten WHERE clause matches ${rows.length} row(s) without checking the password.`
                : `The query returns ${rows.length} row(s).`,
      insight: denied
        ? "Least privilege does not prevent injection, but it limits the blast radius when injection happens."
        : destroyed
          ? "The app only ever needs to read users. An account with DROP rights turns a bug into a catastrophe."
          : undefined,
      nodeStates: { ...base(), app: effective ? "compromised" : base().app, db: dbState },
      nodeNotes: destroyed ? { db: `${destructive[0].table} ${destructive[0].kind === "drop" ? "dropped" : "modified"}` } : exfil ? { db: "rows leaking" } : undefined,
      flows: dbFlows,
      callout: destroyed
        ? { node: "db", text: `${destructive[0].kind.toUpperCase()} ${destructive[0].table}`, tone: "danger" }
        : denied
          ? { node: "db", text: "Permission denied", tone: "safe" }
          : exfil
            ? { node: "db", text: "UNION merged foreign rows", tone: "danger" }
            : undefined,
    });
  }

  const respKind = response.leaked ? "attack" : "normal";
  steps.push({
    id: "response",
    title: "Response",
    tone: outcome.attackSucceeded ? "danger" : outcome.status === "blocked" || outcome.status === "mitigated" ? "safe" : "info",
    duration: 4200,
    narration: `${response.title}: "${response.body}"  ${outcome.summary}`,
    nodeStates: {
      ...base(),
      app: blockedAt === "validation" ? "blocking" : effective ? "compromised" : base().app,
      waf: blockedAt === "waf" ? "blocking" : base().waf,
      db: destroyed || exfil ? "compromised" : base().db,
      [src]: outcome.attackSucceeded ? "compromised" : "active",
    },
    flows: blockedAt === "waf"
      ? [{ path: ["waf", "net", src], kind: "normal", rate: 2 }]
      : blockedAt === "validation"
        ? [{ path: ["app", "waf", "net", src], kind: "normal", rate: 2 }]
        : [{ path: ["db", "app", "waf", "net", src], kind: respKind, rate: 3 }],
    callout: { node: src, text: response.title, tone: outcome.attackSucceeded ? "danger" : "safe" },
  });

  return {
    steps,
    outcome,
    data: {
      username,
      password,
      mode,
      analysis,
      segments: analysis.segments,
      wafEnabled,
      wafHit,
      validationEnabled,
      validationFailed,
      blockedAt,
      exec,
      rows,
      rowSources,
      loggedIn,
      realUser,
      privilege,
      errors,
      response,
      actor,
    },
  };
}
