import type { Config, Flow, NodeVisualState, SimOutcome, SimRun, SimStep } from "@/lib/sim/types";

export type Weakness = "legit" | "bola" | "enum" | "jwt-none" | "jwt-expired" | "exposure" | "leaked-key" | "mass-assign" | "admin";
export type Stage = "gateway" | "token" | "function" | "object" | "rate" | "filter";
export type StageResult = "pass" | "block" | "skip" | "off" | "n/a";

export interface TraceRow {
  stage: Stage;
  label: string;
  result: StageResult;
  note: string;
}

export interface ApiData {
  weakness: Weakness;
  anonymous: boolean;
  request: { method: string; path: string; auth: string; body?: string };
  response: { status: number; fields: { key: string; value: string; sensitive: boolean; foreign: boolean }[]; note: string };
  trace: TraceRow[];
  blockedAt: Stage | null;
  recordsExposed: number;
}

const REQUESTS: Record<Weakness, ApiData["request"]> = {
  legit: { method: "GET", path: "/api/orders/1042", auth: "Bearer <customer token · valid · sub=dana>" },
  bola: { method: "GET", path: "/api/orders/1043", auth: "Bearer <customer token · valid · sub=mallory>" },
  enum: { method: "GET", path: "/api/orders/{1000…9999}", auth: "Bearer <customer token · valid · sub=mallory>" },
  "jwt-none": { method: "GET", path: "/api/orders?all=true", auth: "Bearer <forged token · alg=none · sub=admin · no signature>" },
  "jwt-expired": { method: "GET", path: "/api/orders/1042", auth: "Bearer <dana's token · expired 30 days ago>" },
  exposure: { method: "GET", path: "/api/users/me", auth: "Bearer <customer token · valid · sub=mallory>" },
  "leaked-key": { method: "GET", path: "/api/orders?all=true", auth: "X-App-Key: <static key extracted from the app bundle>" },
  "mass-assign": { method: "PATCH", path: "/api/users/me", auth: "Bearer <customer token · valid · sub=mallory>", body: '{ "display_name": "M", "role": "admin" }' },
  admin: { method: "GET", path: "/api/admin/users", auth: "Bearer <customer token · valid · sub=mallory>" },
};

export function runApi(config: Config): SimRun<ApiData> {
  const weakness = (config.weakness as Weakness) ?? "bola";
  const anonymous = config.account === "anonymous" && ["bola", "enum", "admin"].includes(weakness);
  const d = {
    gatewayAuth: !!config.gatewayAuth,
    jwtStrict: !!config.jwtStrict,
    objectAuthz: !!config.objectAuthz,
    functionAuthz: !!config.functionAuthz,
    responseFilter: !!config.responseFilter,
    secretMgmt: !!config.secretMgmt,
    rateLimit: (config.rateLimit as "off" | "per-ip" | "per-identity") ?? "off",
  };
  const legit = weakness === "legit";
  const request = { ...REQUESTS[weakness], auth: anonymous ? "(no credentials)" : REQUESTS[weakness].auth };

  /* ---------- decision pipeline ---------- */
  const trace: TraceRow[] = [];
  let blockedAt: Stage | null = null;
  const add = (stage: Stage, label: string, result: StageResult, note: string) => {
    if (blockedAt) trace.push({ stage, label, result: "skip", note: "Not reached" });
    else {
      trace.push({ stage, label, result, note });
      if (result === "block") blockedAt = stage;
    }
  };

  // 1. Gateway authentication: is there any credential at all?
  if (!d.gatewayAuth) add("gateway", "Gateway authentication", "off", "Not enforced — requests pass straight through.");
  else if (anonymous) add("gateway", "Gateway authentication", "block", "401 — no credentials supplied.");
  else if (weakness === "leaked-key" && d.secretMgmt) add("gateway", "Gateway authentication", "block", "401 — static app keys were retired; only short-lived user tokens are accepted.");
  else add("gateway", "Gateway authentication", "pass", weakness === "leaked-key" ? "The extracted key is a real, valid credential." : "A credential is present.");

  // 2. Token validation: signature, algorithm allowlist, expiry.
  const badToken = weakness === "jwt-none" || weakness === "jwt-expired";
  if (!d.jwtStrict) add("token", "Token validation", badToken ? "pass" : "off", badToken ? (weakness === "jwt-none" ? "Unsigned token accepted — the claims are trusted as-is." : "Expiry not checked — an old token still works.") : "Claims read without strict checks.");
  else if (badToken) add("token", "Token validation", "block", weakness === "jwt-none" ? "401 — algorithm 'none' is not on the allowlist; signature missing." : "401 — token expired.");
  else if (weakness === "leaked-key") add("token", "Token validation", "n/a", "App keys carry no user identity to validate.");
  else add("token", "Token validation", "pass", anonymous ? "No token." : "Signature, algorithm and expiry valid.");

  // 3. Function-level authorization: may this role call this operation / write these fields?
  const needsFunction = weakness === "admin" || weakness === "mass-assign" || weakness === "jwt-none" || weakness === "leaked-key";
  if (!needsFunction) add("function", "Function-level authorization", "n/a", "Ordinary customer operation.");
  else if (!d.functionAuthz) add("function", "Function-level authorization", "off", weakness === "mass-assign" ? "Every field in the body is written, including role." : "No role check on this operation.");
  else if (weakness === "jwt-none") add("function", "Function-level authorization", "pass", "Claims say admin — and they were never verified.");
  else add("function", "Function-level authorization", "block", weakness === "mass-assign" ? "403 — role is not a writable field for customers." : weakness === "leaked-key" ? "403 — app keys may not list every order." : "403 — admin role required.");

  // 4. Object-level authorization: does this caller own this object?
  const foreignObject = weakness === "bola" || weakness === "enum";
  if (!foreignObject) add("object", "Object-level authorization", "n/a", "The object belongs to the caller (or is a collection call).");
  else if (!d.objectAuthz) add("object", "Object-level authorization", "off", "Any authenticated user can read any order id.");
  else add("object", "Object-level authorization", "block", "404 — order 1043 does not belong to this user.");

  // 5. Rate limiting
  let throttledLegit = false;
  let rateCapped = false;
  if (d.rateLimit === "off") add("rate", "Rate limiting", "off", weakness === "enum" ? "Unlimited — 9,000 requests in minutes." : "No quota.");
  else if (d.rateLimit === "per-ip") {
    if (legit) {
      throttledLegit = true;
      add("rate", "Rate limiting", "block", "429 — this mobile carrier puts thousands of phones behind one IP; the shared address hit the per-IP limit.");
    } else add("rate", "Rate limiting", "pass", weakness === "enum" ? "The attacker rotates through proxy IPs and never hits the per-IP limit." : "Under the per-IP limit.");
  } else {
    if (weakness === "enum") rateCapped = true;
    add("rate", "Rate limiting", "pass", weakness === "enum" ? "Per-identity quota: capped at 100 requests/hour for this account." : "Within the per-identity quota.");
  }

  // 6. Response filtering
  const overExposed = weakness === "exposure" || weakness === "legit" || weakness === "bola" || weakness === "enum";
  if (!d.responseFilter) add("filter", "Response schema", overExposed ? "pass" : "off", overExposed ? "Full database object returned; the app hides fields client-side." : "Not enforced.");
  else add("filter", "Response schema", "pass", "Only allow-listed fields leave the API.");

  /* ---------- result ---------- */
  const reached = !blockedAt;
  const fieldsFor = (owner: "self" | "foreign"): ApiData["response"]["fields"] => {
    const f = owner === "foreign";
    const base = [
      { key: "order_id", value: f ? "1043" : "1042", sensitive: false, foreign: f },
      { key: "customer", value: f ? "Priya N." : weakness === "exposure" ? "Mallory" : "Dana K.", sensitive: f, foreign: f },
      { key: "items", value: f ? "3 × office chair" : "1 × desk lamp", sensitive: false, foreign: f },
      { key: "ship_to", value: f ? "14 Elm Road, Riverton" : "2 Hill St, Northvale", sensitive: f, foreign: f },
    ];
    const internal = [
      { key: "password_hash", value: "argon2id$…(redacted)", sensitive: true, foreign: f },
      { key: "card_number", value: "4111 •••• •••• 1111 (full PAN)", sensitive: true, foreign: f },
      { key: "internal_note", value: "VIP — manual refunds OK", sensitive: true, foreign: f },
    ];
    return d.responseFilter ? base : [...base, ...internal];
  };

  let response: ApiData["response"];
  let recordsExposed = 0;
  if (blockedAt) {
    const status = blockedAt === "rate" ? 429 : blockedAt === "object" ? 404 : blockedAt === "function" ? 403 : 401;
    response = { status, fields: [], note: trace.find((t) => t.stage === blockedAt)!.note };
  } else if (weakness === "bola" || weakness === "enum") {
    recordsExposed = weakness === "enum" ? (rateCapped ? 100 : 9000) : 1;
    response = { status: 200, fields: fieldsFor("foreign"), note: weakness === "enum" ? `${recordsExposed.toLocaleString("en-US")} other customers' orders harvested.` : "Another customer's order." };
  } else if (weakness === "jwt-none" || weakness === "leaked-key") {
    recordsExposed = 9000;
    response = { status: 200, fields: fieldsFor("foreign"), note: "Every order in the system returned." };
  } else if (weakness === "jwt-expired") {
    recordsExposed = 1;
    response = { status: 200, fields: fieldsFor("self"), note: "Dana's account, used with a token Dana thinks is long dead." };
  } else if (weakness === "mass-assign") {
    response = { status: 200, fields: [{ key: "display_name", value: "M", sensitive: false, foreign: false }, { key: "role", value: "admin", sensitive: true, foreign: false }], note: "The account is now an administrator." };
  } else if (weakness === "admin") {
    recordsExposed = 4200;
    response = { status: 200, fields: [{ key: "users", value: "4,200 accounts with emails and roles", sensitive: true, foreign: true }], note: "The full user directory." };
  } else {
    response = { status: 200, fields: fieldsFor("self"), note: weakness === "exposure" ? "The app only displays name and items — but the raw JSON carries much more." : "Dana's own order." };
  }

  const exposureLeak = reached && !d.responseFilter && (weakness === "exposure" || weakness === "bola" || weakness === "enum");
  const attackSucceeded = !legit && reached && (weakness !== "exposure" || exposureLeak);
  const legitimateOk = legit ? reached : true;

  /* ---------- outcome ---------- */
  const discoveries: string[] = [];
  if (attackSucceeded && (weakness === "bola" || weakness === "enum")) discoveries.push("bola-leak");
  if (attackSucceeded && (weakness === "bola" || weakness === "enum") && d.gatewayAuth && !anonymous) discoveries.push("authn-not-authz");
  if (attackSucceeded && weakness === "jwt-none") discoveries.push("jwt-forged");
  if (attackSucceeded && weakness === "jwt-expired") discoveries.push("token-replayed");
  if (attackSucceeded && weakness === "exposure") discoveries.push("data-overexposed");
  if (attackSucceeded && weakness === "leaked-key") discoveries.push("key-abused");
  if (attackSucceeded && (weakness === "mass-assign" || weakness === "admin")) discoveries.push("privilege-escalated");
  if (throttledLegit) discoveries.push("nat-collateral");

  const blockRow = blockedAt ? trace.find((t) => t.stage === blockedAt)! : null;
  let outcome: SimOutcome;
  if (legit) {
    outcome = reached
      ? { status: "normal", headline: "Customer sees their own order", summary: d.responseFilter ? "The request passed every check and returned only the fields the app needs." : "It works — though the response quietly carries internal fields the app never shows.", attackSucceeded: false, legitimateOk: true, impacts: [{ label: "Response", value: "200 OK", tone: "safe" }, { label: "Extra fields", value: d.responseFilter ? "None" : "3 sensitive", tone: d.responseFilter ? "safe" : "warn" }], discoveries }
      : { status: "degraded", headline: "Real customer locked out", summary: `${blockRow!.note} Rate limiting by IP punishes everyone behind shared addresses; limit per identity instead.`, attackSucceeded: false, legitimateOk: false, impacts: [{ label: "Response", value: "429 Too Many Requests", tone: "danger" }, { label: "Cause", value: "Per-IP limit", tone: "warn" }], discoveries };
  } else if (!attackSucceeded) {
    outcome = {
      status: "blocked",
      headline: blockRow ? `Stopped at ${blockRow.label.toLowerCase()}` : "Nothing sensitive leaked",
      summary: blockRow ? blockRow.note : "The response schema stripped every internal field before it left the API.",
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [{ label: "Response", value: blockRow ? `${response.status}` : "200 (filtered)", tone: "safe" }, { label: "Records exposed", value: "0", tone: "safe" }],
      discoveries,
    };
  } else {
    const headline: Record<Weakness, string> = {
      legit: "",
      bola: "Read another customer's order",
      enum: rateCapped ? "Enumeration slowed — but still leaking" : "Every order harvested by counting ids",
      "jwt-none": "Forged token accepted as admin",
      "jwt-expired": "Expired token replayed",
      exposure: "Internal fields exposed in the raw response",
      "leaked-key": "Leaked app key unlocked all orders",
      "mass-assign": "Customer promoted themselves to admin",
      admin: "Customer called an admin endpoint",
    };
    const summary: Record<Weakness, string> = {
      legit: "",
      bola: d.gatewayAuth ? "The caller was authenticated — so the gateway let it through. Nobody checked whether order 1043 belonged to them. Authentication is not authorization." : "Nobody checked whether order 1043 belonged to the caller.",
      enum: rateCapped ? "The per-identity quota limits how fast data leaks, not whether it leaks. The missing ownership check is the real bug." : "With no ownership check and no quota, a loop over sequential ids downloads every order.",
      "jwt-none": "The API read the token's claims without verifying a signature. Anyone can write 'admin' into an unsigned token.",
      "jwt-expired": "The API never checked the expiry claim, so a token stolen from an old backup still works.",
      exposure: "The API returned the whole database row and relied on the mobile app to hide fields. Anyone reading the raw JSON sees everything.",
      "leaked-key": "A long-lived key shipped inside the app is a secret anyone can extract. It authenticates the app, not the user.",
      "mass-assign": "The API bound every JSON field to the user record, including role. Writes need an allowlist.",
      admin: "The endpoint checked that the caller was logged in, not that the caller was an administrator.",
    };
    outcome = {
      status: rateCapped ? "degraded" : "compromised",
      headline: headline[weakness],
      summary: summary[weakness],
      attackSucceeded: true,
      legitimateOk: true,
      impacts: [
        { label: "Response", value: `${response.status} OK`, tone: "danger" },
        { label: "Records exposed", value: recordsExposed ? recordsExposed.toLocaleString("en-US") : weakness === "mass-assign" ? "Role → admin" : "Internal fields", tone: "danger" },
        { label: "Missing control", value: { bola: "Object authz", enum: "Object authz", "jwt-none": "Token validation", "jwt-expired": "Token validation", exposure: "Response schema", "leaked-key": "Secret management", "mass-assign": "Function authz", admin: "Function authz", legit: "" }[weakness], tone: "warn" },
      ],
      discoveries,
    };
  }

  /* ---------- steps ---------- */
  const src = legit ? "app" : "attacker";
  const kind = legit ? "encrypted" : "attack";
  const stageIdx = (s: Stage) => trace.findIndex((t) => t.stage === s);
  const blockIdx = blockedAt ? stageIdx(blockedAt) : 99;
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    [src]: "active",
    gateway: d.gatewayAuth ? "protected" : "vulnerable",
    auth: d.jwtStrict ? "protected" : "idle",
    orders: d.objectAuthz && d.functionAuthz ? "protected" : "vulnerable",
    db: "idle",
  });
  const stop = (node: string): Partial<Flow> => ({ stopAt: node, stopTone: "blocked" });
  const skipped = (id: string, title: string): SimStep => ({ id, title, tone: "info", duration: 1600, skipped: true, narration: `Not reached — ${blockRow?.note ?? "the request was rejected earlier."}`, nodeStates: base(), flows: [] });

  const steps: SimStep[] = [];
  steps.push({
    id: "request",
    title: "Request sent",
    tone: legit ? "info" : "warn",
    duration: 3400,
    narration: legit
      ? "Dana opens the shop app to check order 1042. The app calls the API with her short-lived login token."
      : `The attacker sends ${request.method} ${request.path} with ${anonymous ? "no credentials at all" : request.auth.replace(/[<>]/g, "")}.`,
    insight: "APIs expose your data model directly. Every id, field and endpoint is visible to anyone with a proxy.",
    nodeStates: base(),
    flows: [{ path: [src, "gateway"], kind, rate: 3 }],
    callout: { node: src, text: `${request.method} ${request.path.length > 22 ? request.path.slice(0, 21) + "…" : request.path}`, tone: legit ? "info" : "danger" },
  });

  const gw = trace[stageIdx("gateway")];
  const tk = trace[stageIdx("token")];
  steps.push({
    id: "authn",
    title: "Authentication",
    tone: blockIdx <= 1 ? "safe" : tk.result === "pass" && badToken ? "danger" : "info",
    duration: 3800,
    narration: `${gw.note} ${tk.result === "skip" ? "" : tk.note}`,
    insight: badToken ? "Validate every token: signature, an allowlist of algorithms, issuer, audience and expiry." : weakness === "leaked-key" ? "Anything shipped in a client is public. Use per-user, short-lived tokens." : undefined,
    nodeStates: { ...base(), gateway: blockedAt === "gateway" ? "blocking" : base().gateway, auth: blockedAt === "token" ? "blocking" : badToken && tk.result === "pass" ? "compromised" : base().auth },
    flows: blockedAt === "gateway" ? [{ path: [src, "gateway"], kind, rate: 3, ...stop("gateway") }] : blockedAt === "token" ? [{ path: [src, "gateway", "auth"], kind, rate: 3, ...stop("auth") }] : [{ path: [src, "gateway", "auth"], kind, rate: 3 }],
    callout: blockedAt === "gateway" || blockedAt === "token" ? { node: blockedAt === "gateway" ? "gateway" : "auth", text: "401 Unauthorized", tone: "safe" } : badToken ? { node: "auth", text: "Claims trusted unverified", tone: "danger" } : undefined,
  });

  if (blockIdx <= 1) steps.push(skipped("authz", "Authorization"));
  else {
    const fn = trace[stageIdx("function")];
    const ob = trace[stageIdx("object")];
    const relevant = fn.result !== "n/a" ? fn : ob;
    const bad = relevant.result === "off" || (relevant.result === "pass" && weakness === "jwt-none");
    steps.push({
      id: "authz",
      title: "Authorization",
      tone: blockedAt === "function" || blockedAt === "object" ? "safe" : bad ? "danger" : "info",
      duration: 4000,
      narration: relevant.result === "n/a" ? "This is an ordinary request for the caller's own data; no special authorization is needed." : relevant.note,
      insight: weakness === "bola" || weakness === "enum" ? "Check ownership on every object access, server-side. Unguessable ids help, but they are not authorization." : weakness === "mass-assign" || weakness === "admin" ? "Authorize functions by role, and bind only allow-listed fields from request bodies." : undefined,
      nodeStates: { ...base(), orders: blockedAt === "function" || blockedAt === "object" ? "blocking" : bad ? "compromised" : base().orders },
      flows: blockedAt === "function" || blockedAt === "object" ? [{ path: ["gateway", "orders"], kind, rate: 3, ...stop("orders") }] : [{ path: ["gateway", "orders"], kind, rate: 3 }],
      callout: blockedAt === "function" || blockedAt === "object" ? { node: "orders", text: `${response.status} — not yours`, tone: "safe" } : bad ? { node: "orders", text: "No ownership/role check", tone: "danger" } : undefined,
    });
  }

  if (blockIdx <= 3) steps.push(skipped("quota", "Rate limiting"));
  else {
    const rt = trace[stageIdx("rate")];
    steps.push({
      id: "quota",
      title: "Rate limiting",
      tone: throttledLegit ? "warn" : weakness === "enum" ? (rateCapped ? "warn" : "danger") : "info",
      duration: 3400,
      narration: rt.note,
      insight: weakness === "enum" || legit ? "Limit by authenticated identity, not IP: carriers and offices share addresses, attackers rotate them." : undefined,
      nodeStates: { ...base(), gateway: throttledLegit ? "blocking" : weakness === "enum" && !rateCapped ? "overloaded" : base().gateway },
      flows: throttledLegit ? [{ path: [src, "gateway"], kind, rate: 6, ...stop("gateway") }] : [{ path: [src, "gateway", "orders"], kind, rate: weakness === "enum" ? (rateCapped ? 4 : 12) : 3, spread: weakness === "enum" ? 0.2 : 0 }],
      callout: throttledLegit ? { node: "gateway", text: "429 — shared carrier IP", tone: "warn" } : undefined,
    });
  }

  if (blockedAt) steps.push(skipped("data", "Data access"));
  else
    steps.push({
      id: "data",
      title: "Data access",
      tone: attackSucceeded ? "danger" : "info",
      duration: 3600,
      narration: weakness === "mass-assign" ? "The orders service writes every field from the body into the user record — role included." : `The service loads ${recordsExposed > 1 ? `${recordsExposed.toLocaleString("en-US")} records` : "the record"} from the database${d.responseFilter ? " and maps it to the public response schema." : " and serialises the entire row, internal columns and all."}`,
      nodeStates: { ...base(), orders: attackSucceeded ? "compromised" : base().orders, db: attackSucceeded ? "compromised" : "active" },
      nodeNotes: recordsExposed > 1 && attackSucceeded ? { db: `${recordsExposed.toLocaleString("en-US")} rows` } : undefined,
      flows: [{ path: ["orders", "db"], kind: attackSucceeded ? "attack" : "normal", rate: 3 }],
    });

  steps.push({
    id: "response",
    title: "Response",
    tone: attackSucceeded ? "danger" : legit && !legitimateOk ? "warn" : "safe",
    duration: 4200,
    narration: `${response.status} — ${outcome.summary}`,
    nodeStates: { ...base(), [src]: attackSucceeded ? "compromised" : "active", db: attackSucceeded ? "compromised" : "idle" },
    flows: blockedAt ? [] : [{ path: ["db", "orders", "gateway", src], kind: attackSucceeded ? "attack" : "encrypted", rate: 3 }],
    callout: { node: src, text: attackSucceeded ? "Data received" : `${response.status} ${response.status === 200 ? "OK" : "rejected"}`, tone: attackSucceeded ? "danger" : "safe" },
  });

  return { steps, outcome, data: { weakness, anonymous, request, response, trace, blockedAt, recordsExposed } };
}
