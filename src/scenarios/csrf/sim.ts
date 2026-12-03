import type { Config, Flow, NodeVisualState, PacketKind, SimOutcome, SimRun, SimStep } from "@/lib/sim/types";

export type Technique = "form" | "img" | "nav" | "fetch" | "legit" | "inbound";
export type SameSite = "none" | "lax" | "strict";
export type OriginCheck = "off" | "lenient" | "strict";
export type Cors = "none" | "reflect" | "allowlist";
export type RequestType = "same-site" | "top-get" | "top-post" | "subresource" | "cors";
export type CheckStatus = "pass" | "fail" | "off" | "n/a" | "not-reached";

export const WWW = "www.northwind-bank.test";
export const API = "api.northwind-bank.test";
export const WWW_ORIGIN = `https://${WWW}`;
export const EVIL_ORIGIN = "https://evil.example";
export const SESSION = "session=b81e4c07d2";
export const TOKEN = "q7Zk2…fP9w";
export const BALANCE = 8140;
export const ATTACK_AMOUNT = 2500;
export const LEGIT_AMOUNT = 900;

export interface Check {
  key: "preflight" | "method" | "origin" | "session" | "token";
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface CsrfData {
  technique: Technique;
  loggedIn: boolean;
  stripReferer: boolean;
  sameSite: SameSite;
  csrfToken: boolean;
  originCheck: OriginCheck;
  postOnly: boolean;
  cors: Cors;
  attack: boolean;
  method: "GET" | "POST";
  host: string;
  path: string;
  requestType: RequestType;
  stateChanging: boolean;
  cookieSent: boolean;
  cookieReason: string;
  origin: string | null;
  referer: string | null;
  preflight: { origin: string; ok: boolean; acao: string | null; reason: string } | null;
  sent: boolean;
  checks: Check[];
  blockedAt: Check["key"] | null;
  tokenLeaked: boolean;
  success: boolean;
  responseReadable: boolean;
  balanceAfter: number;
}

const eur = (n: number) => `€${n.toLocaleString("en-US")}`;

export const SNIPPETS: Record<Technique, string> = {
  form: `<form action="${WWW_ORIGIN}/transfer" method="POST">\n  <input type="hidden" name="to" value="acct-6666">\n  <input type="hidden" name="amount" value="${ATTACK_AMOUNT}">\n</form>\n<script>document.forms[0].submit()</script>`,
  img: `<img src="${WWW_ORIGIN}/transfer?to=acct-6666&amount=${ATTACK_AMOUNT}"\n     width="1" height="1">`,
  nav: `<script>\n  location = "${WWW_ORIGIN}/transfer?to=acct-6666&amount=${ATTACK_AMOUNT}";\n</script>`,
  fetch: `fetch("https://${API}/transfer", {\n  method: "POST",\n  credentials: "include",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({ to: "acct-6666", amount: ${ATTACK_AMOUNT} })\n});`,
  legit: `// ${WWW}/transfer — the bank's own app\nfetch("https://${API}/transfer", {\n  method: "POST",\n  credentials: "include",\n  headers: { "Content-Type": "application/json",\n             "X-CSRF-Token": csrfToken },\n  body: JSON.stringify({ to: "northwind-lettings", amount: ${LEGIT_AMOUNT} })\n});`,
  inbound: `<!-- partner newsletter on mail.example -->\n<a href="${WWW_ORIGIN}/account">View your statement</a>`,
};

export function analyzeCsrf(config: Config): CsrfData {
  const technique = (config.technique as Technique) ?? "form";
  const loggedIn = config.loggedIn === undefined ? true : !!config.loggedIn;
  const stripReferer = !!config.stripReferer;
  const sameSite = (config.sameSite as SameSite) ?? "none";
  const csrfToken = !!config.csrfToken;
  const originCheck = (config.originCheck as OriginCheck) ?? "off";
  const postOnly = !!config.postOnly;
  const cors = (config.cors as Cors) ?? "reflect";

  const attack = technique !== "legit" && technique !== "inbound";
  const crossSite = technique !== "legit";
  const method: "GET" | "POST" = technique === "img" || technique === "nav" || technique === "inbound" ? "GET" : "POST";
  const toApi = technique === "fetch" || technique === "legit";
  const host = toApi ? API : WWW;
  const path = technique === "inbound" ? "/account" : technique === "img" || technique === "nav" ? `/transfer?to=acct-6666&amount=${ATTACK_AMOUNT}` : "/transfer";
  const stateChanging = technique !== "inbound";
  const requestType: RequestType = !crossSite
    ? "same-site"
    : technique === "nav" || technique === "inbound"
      ? "top-get"
      : technique === "form"
        ? "top-post"
        : technique === "fetch"
          ? "cors"
          : "subresource";

  /* ---- Browser: which cookie goes along? (RFC 6265bis SameSite rules) ---- */
  let cookieSent: boolean;
  let cookieReason: string;
  if (!loggedIn) {
    cookieSent = false;
    cookieReason = "Sam has no session — not signed in.";
  } else if (!crossSite) {
    cookieSent = true;
    cookieReason = `Same-site request (${WWW} → ${API}): sent under every SameSite value.`;
  } else if (sameSite === "none") {
    cookieSent = true;
    cookieReason = "SameSite=None: sent on every cross-site request (requires Secure).";
  } else if (sameSite === "strict") {
    cookieSent = false;
    cookieReason = "SameSite=Strict: never sent on cross-site requests, not even top-level links.";
  } else {
    cookieSent = requestType === "top-get";
    cookieReason = cookieSent
      ? "SameSite=Lax: sent, because this is a top-level navigation with a safe method (GET)."
      : requestType === "top-post"
        ? "SameSite=Lax: withheld — a cross-site POST is not a safe-method navigation."
        : "SameSite=Lax: withheld — subresource and fetch requests from other sites get no cookie.";
  }

  /* ---- Browser: Origin / Referer headers (Fetch standard) ---- */
  let origin: string | null = null;
  let referer: string | null = null;
  if (technique === "legit") {
    origin = WWW_ORIGIN;
    referer = `${WWW_ORIGIN}/transfer`;
  } else if (technique === "inbound") {
    referer = "https://mail.example/";
  } else {
    referer = stripReferer ? null : `${EVIL_ORIGIN}/`;
    if (technique === "fetch") origin = EVIL_ORIGIN;
    else if (technique === "form") origin = stripReferer ? "null" : EVIL_ORIGIN;
  }

  /* ---- CORS preflight for the JSON API ---- */
  let preflight: CsrfData["preflight"] = null;
  if (toApi) {
    const o = origin ?? "null";
    const ok = cors === "reflect" || (cors === "allowlist" && o === WWW_ORIGIN);
    preflight = {
      origin: o,
      ok,
      acao: cors === "reflect" ? o : cors === "allowlist" ? WWW_ORIGIN : null,
      reason:
        cors === "none"
          ? "No Access-Control-Allow-Origin header: the browser refuses to send the real request."
          : cors === "reflect"
            ? `The API echoes ${o} back with Allow-Credentials: true — any site is trusted.`
            : ok
              ? `${o} is on the API's allowlist.`
              : `Allow-Origin is ${WWW_ORIGIN}, not ${o}: the browser refuses to send the real request.`,
    };
  }
  const sent = !preflight || preflight.ok;

  /* ---- Server checks, in order ---- */
  const checks: Check[] = [];
  let blockedAt: CsrfData["blockedAt"] = null;
  const push = (c: Check) => {
    if (blockedAt) c = { ...c, status: c.status === "off" || c.status === "n/a" ? c.status : "not-reached" };
    else if (c.status === "fail") blockedAt = c.key;
    checks.push(c);
  };
  if (preflight)
    push({ key: "preflight", label: "CORS preflight", status: preflight.ok ? "pass" : "fail", detail: preflight.reason });
  if (!sent) blockedAt = "preflight";

  push({
    key: "method",
    label: "Method policy",
    status: !stateChanging ? "n/a" : !postOnly ? "off" : method === "POST" ? "pass" : "fail",
    detail: !stateChanging
      ? "Read-only page: GET is the right method."
      : !postOnly
        ? `The legacy handler accepts ${method} for transfers.`
        : method === "POST"
          ? "POST — allowed."
          : "405 Method Not Allowed: transfers require POST.",
  });

  const evidence = origin ?? (referer ? new URL(referer).origin : null);
  const originOk = evidence === WWW_ORIGIN;
  push({
    key: "origin",
    label: "Origin / Referer check",
    status: !stateChanging ? "n/a" : originCheck === "off" ? "off" : evidence === null ? (originCheck === "lenient" ? "pass" : "fail") : originOk ? "pass" : "fail",
    detail: !stateChanging
      ? "Not applied to read-only pages."
      : originCheck === "off"
        ? "Not checked."
        : evidence === null
          ? originCheck === "lenient"
            ? "No Origin and no Referer — the lenient check lets it through."
            : "No Origin and no Referer — rejected, provenance unknown."
          : originOk
            ? `${origin ? "Origin" : "Referer"} ${evidence} matches.`
            : `${origin ? "Origin" : "Referer"} ${evidence} is not ${WWW_ORIGIN}.`,
  });

  push({
    key: "session",
    label: "Session cookie",
    status: cookieSent ? "pass" : "fail",
    detail: cookieSent ? `${SESSION} → Sam (valid session).` : loggedIn ? "No cookie arrived — the request is anonymous (401)." : "No session exists — redirect to sign-in.",
  });

  const tokenLeaked = technique === "fetch" && csrfToken && cors === "reflect" && cookieSent;
  const hasToken = technique === "legit" || tokenLeaked;
  push({
    key: "token",
    label: "CSRF token",
    status: !stateChanging ? "n/a" : !csrfToken ? "off" : hasToken ? "pass" : "fail",
    detail: !stateChanging
      ? "Read-only page: no token needed."
      : !csrfToken
        ? "Not required."
        : technique === "legit"
          ? "X-CSRF-Token matches the value stored in Sam's session."
          : tokenLeaked
            ? "Valid! The attacker read it first via GET /csrf-token — the reflective CORS policy let them see the response."
            : "Missing — the attacker's page cannot read the token from another origin.",
  });

  if (!sent) for (const c of checks) if (c.key !== "preflight" && c.status !== "off" && c.status !== "n/a") c.status = "not-reached";

  const success = sent && !blockedAt;
  const responseReadable = technique === "fetch" && sent && cors === "reflect";
  const balanceAfter = success && stateChanging ? BALANCE - (attack ? ATTACK_AMOUNT : LEGIT_AMOUNT) : BALANCE;

  return {
    technique,
    loggedIn,
    stripReferer,
    sameSite,
    csrfToken,
    originCheck,
    postOnly,
    cors,
    attack,
    method,
    host,
    path,
    requestType,
    stateChanging,
    cookieSent,
    cookieReason,
    origin,
    referer,
    preflight,
    sent,
    checks,
    blockedAt,
    tokenLeaked,
    success,
    responseReadable,
    balanceAfter,
  };
}

export function runCsrf(config: Config): SimRun<CsrfData> {
  const d = analyzeCsrf(config);
  const { technique, attack } = d;
  const target = d.host === API ? "api" : "www";
  const kind: PacketKind = attack ? "attack" : "normal";
  const techName: Record<Technique, string> = {
    form: "an auto-submitting form",
    img: "a hidden <img>",
    nav: "a scripted redirect",
    fetch: "a cross-site fetch()",
    legit: "the bank's own app",
    inbound: "a newsletter link",
  };
  const blockerText: Record<NonNullable<CsrfData["blockedAt"]>, string> = {
    preflight: "the CORS preflight failed, so the browser never sent the request",
    method: "the server only accepts transfers via POST",
    origin: "the Origin/Referer check rejected the request",
    session: "no session cookie arrived with the request",
    token: "the request carried no valid CSRF token",
  };

  /* ---------------- outcome ---------------- */
  const discoveries: string[] = [];
  let outcome: SimOutcome;
  if (attack) {
    if (d.success) {
      discoveries.push("csrf-transfer");
      if (d.postOnly && d.method === "POST") discoveries.push("post-trap");
      if (d.sameSite === "lax" && technique === "nav") discoveries.push("lax-gap");
      if (d.originCheck === "lenient" && d.origin === null && d.referer === null) discoveries.push("referer-bypass");
      if (technique === "fetch" && d.cors === "reflect") discoveries.push("cors-leak");
      outcome = {
        status: "compromised",
        headline: `${eur(ATTACK_AMOUNT)} transferred to the attacker`,
        summary: `Sam only opened a page on evil.example. ${cap(techName[technique])} made Sam's browser send the transfer, and the browser attached the session cookie on its own. The bank saw a valid session and ${d.tokenLeaked ? "even a valid token — the reflective CORS policy let the attacker read it first" : "had nothing to tell it apart from Sam's own request"}.`,
        attackSucceeded: true,
        legitimateOk: false,
        impacts: [
          { label: "Money moved", value: `${eur(ATTACK_AMOUNT)} → acct-6666`, tone: "danger" },
          { label: "Sam's balance", value: `${eur(BALANCE)} → ${eur(d.balanceAfter)}`, tone: "danger" },
          { label: "Response readable", value: d.responseReadable ? "Yes (CORS reflects origin)" : "No — CSRF is blind, it doesn't need to be", tone: d.responseReadable ? "danger" : "warn" },
        ],
        discoveries,
      };
    } else {
      if (d.blockedAt === "session" && d.loggedIn && d.sameSite !== "none") discoveries.push("samesite-block");
      if (d.blockedAt === "token") discoveries.push("token-block");
      if (d.blockedAt === "preflight") discoveries.push("preflight-block");
      outcome = {
        status: "blocked",
        headline:
          d.blockedAt === "preflight"
            ? "Stopped by the browser: CORS preflight failed"
            : d.blockedAt === "method"
              ? "405 — transfers require POST"
              : d.blockedAt === "origin"
                ? "Rejected: request came from another site"
                : d.blockedAt === "session"
                  ? d.loggedIn
                    ? `SameSite=${cap(d.sameSite)} kept the cookie home`
                    : "Sam wasn't signed in — nothing to ride"
                  : "Rejected: missing CSRF token",
        summary:
          d.blockedAt === "preflight"
            ? "A JSON request from another origin needs permission first. The API didn't grant it to evil.example, so the browser never sent the transfer."
            : d.blockedAt === "method"
              ? "The forged GET hit a handler that refuses state changes over GET. Good — but forms can POST too, so this alone doesn't stop CSRF."
              : d.blockedAt === "origin"
                ? `The bank checked where the request came from and saw ${d.origin ?? (d.referer ? new URL(d.referer).origin : "nothing")} instead of ${WWW_ORIGIN}.`
                : d.blockedAt === "session"
                  ? d.loggedIn
                    ? `${d.cookieReason} Without a cookie the forged request is anonymous and gets a 401.`
                    : "CSRF rides an existing session. With no session cookie in the browser, the bank just asks for a login."
                  : "The transfer endpoint requires a secret token tied to Sam's session. The attacker's page can make Sam's browser send requests, but it can't read the token from the bank's pages.",
        attackSucceeded: false,
        legitimateOk: true,
        impacts: [
          { label: "Money moved", value: "None", tone: "safe" },
          { label: "Stopped by", value: d.blockedAt === "preflight" ? "Browser (CORS)" : d.blockedAt === "session" ? (d.loggedIn ? "Browser (SameSite)" : "No session") : d.blockedAt === "method" ? "Method policy" : d.blockedAt === "origin" ? "Origin check" : "CSRF token", tone: "safe" },
        ],
        discoveries,
      };
    }
  } else if (technique === "inbound") {
    outcome = d.success
      ? {
          status: "normal",
          headline: "Sam lands on the statement, signed in",
          summary: `A cross-site top-level GET navigation. ${d.cookieReason} Read-only pages are exactly what SameSite=Lax is designed to allow.`,
          attackSucceeded: false,
          legitimateOk: true,
          impacts: [{ label: "Customer", value: "Works as intended", tone: "safe" }],
          discoveries,
        }
      : {
          status: "degraded",
          headline: d.loggedIn ? "Sam appears signed out" : "Sam has to sign in first",
          summary: d.loggedIn
            ? "SameSite=Strict withholds the cookie on every cross-site navigation, so a link from the newsletter shows the login page even though Sam has a session. Strict is safe but hurts inbound links; Lax allows this read-only case."
            : "Sam has no session, so the statement page asks for a login. Expected behaviour.",
          attackSucceeded: false,
          legitimateOk: false,
          impacts: [{ label: "Customer", value: d.loggedIn ? "Bounced to login" : "Must sign in", tone: "warn" }],
          discoveries,
        };
  } else {
    outcome = d.success
      ? {
          status: "normal",
          headline: `Sam pays ${eur(LEGIT_AMOUNT)} rent`,
          summary: `The bank's web app on ${WWW} calls ${API}. That is cross-origin but same-site, so the cookie is sent under any SameSite value, and the preflight and every enabled server check pass.`,
          attackSucceeded: false,
          legitimateOk: true,
          impacts: [
            { label: "Customer", value: "Transfer completed", tone: "safe" },
            { label: "Balance", value: `${eur(BALANCE)} → ${eur(d.balanceAfter)}`, tone: "info" },
          ],
          discoveries,
        }
      : {
          status: "degraded",
          headline: "Sam's own transfer fails",
          summary:
            d.blockedAt === "preflight"
              ? `The API sends no CORS headers, so the browser blocks the bank's own app on ${WWW} from calling ${API}. CORS must allow your real front-end origin — just not every origin.`
              : `The legitimate transfer was refused: ${blockerText[d.blockedAt ?? "session"]}.`,
          attackSucceeded: false,
          legitimateOk: false,
          impacts: [{ label: "Customer", value: "Transfer broken", tone: "danger" }],
          discoveries,
        };
  }

  /* ---------------- steps ---------------- */
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    victim: "idle",
    evil: attack ? "active" : "idle",
    www: "idle",
    api: "idle",
    session: "idle",
    ledger: "idle",
  });
  const steps: SimStep[] = [];
  const sameSiteAttr = d.sameSite === "none" ? "SameSite=None; Secure" : `SameSite=${cap(d.sameSite)}`;

  // 1 — login
  steps.push({
    id: "login",
    title: "Session established",
    tone: d.loggedIn ? (d.sameSite === "none" ? "warn" : "info") : "info",
    duration: 3400,
    narration: d.loggedIn
      ? `Earlier, Sam signed in to ${WWW}. The bank set a session cookie for the whole site (Domain=northwind-bank.test, ${sameSiteAttr}). From now on the browser decides when to attach it.`
      : "Sam is not signed in to the bank today, so the browser holds no session cookie for northwind-bank.test.",
    insight: "Cookies are ambient credentials: the browser attaches them to requests automatically, no matter which page started the request — unless SameSite says otherwise.",
    nodeStates: { ...base(), victim: "active", www: "active", session: d.loggedIn ? "active" : "idle", evil: "idle" },
    nodeNotes: d.loggedIn ? { session: "Sam · active" } : undefined,
    flows: d.loggedIn
      ? [
          { path: ["victim", "www"], kind: "encrypted", rate: 2 },
          { path: ["www", "session"], kind: "normal", rate: 1.4 },
        ]
      : [],
    callout: d.loggedIn ? { node: "victim", text: `Cookie: ${sameSiteAttr}`.slice(0, 32), tone: d.sameSite === "none" ? "warn" : "info" } : { node: "victim", text: "No session cookie", tone: "info" },
  });

  // 2 — lure
  steps.push({
    id: "lure",
    title: attack ? "Sam visits evil.example" : technique === "legit" ? "Sam opens the transfer page" : "Sam clicks a newsletter link",
    tone: attack ? "warn" : "info",
    duration: 3600,
    narration: attack
      ? `In another tab, Sam opens a page on evil.example — maybe a link in a forum post. The page contains ${techName[technique]} aimed at ${d.host}${d.path.split("?")[0]}. No click is needed.${d.stripReferer && (technique === "img" || technique === "nav") ? " It also sets referrerpolicy=\"no-referrer\" to hide where the request comes from." : ""}`
      : technique === "legit"
        ? `Sam opens ${WWW}/transfer to pay rent. ${d.csrfToken ? "The page embeds a CSRF token generated for Sam's session and" : "The page (no CSRF token in use)"} calls the JSON API on ${API}.`
        : `A partner newsletter on mail.example links to ${WWW}/account. Sam clicks it to check a statement — a cross-site, top-level GET navigation.`,
    insight: attack ? "The attacker never sees Sam's cookie. CSRF doesn't steal the session — it borrows it, from inside Sam's own browser." : undefined,
    nodeStates: { ...base(), victim: "active", evil: attack ? "compromised" : "idle", www: technique === "legit" ? "active" : "idle" },
    flows: attack
      ? [
          { path: ["victim", "evil"], kind: "normal", rate: 1.6 },
          { path: ["evil", "victim"], kind: "attack", rate: 2.2 },
        ]
      : technique === "legit"
        ? [{ path: ["www", "victim"], kind: "encrypted", rate: 2 }]
        : [],
    callout: attack ? { node: "evil", text: techLabel(technique), tone: "danger" } : technique === "legit" ? { node: "www", text: "Page with CSRF token", tone: "info" } : { node: "victim", text: "Link from mail.example", tone: "info" },
  });

  // 3 — send
  {
    const pf = d.preflight;
    const narration = pf
      ? pf.ok
        ? `The JSON body makes this a non-simple cross-origin request, so the browser first sends OPTIONS from ${pf.origin}. ${pf.reason} The real POST follows — ${d.cookieSent ? "with" : "without"} the session cookie. ${d.cookieReason}`
        : `The JSON body makes this a non-simple cross-origin request, so the browser first asks permission with OPTIONS from ${pf.origin}. ${pf.reason}`
      : `The browser sends ${d.method} ${d.path.split("?")[0]}${d.method === "GET" && attack ? "?to=acct-6666…" : ""} to ${d.host}. ${d.cookieReason}${d.origin ? ` Origin: ${d.origin}.` : ""}${d.referer ? ` Referer: ${d.referer}` : d.attack ? (d.origin ? " No Referer." : " No Origin, no Referer.") : ""}`;
    const flows: Flow[] = pf
      ? [
          { path: ["victim", "api"], kind: attack ? "suspicious" : "normal", rate: 1.6, ...(pf.ok ? {} : { stopAt: "api", stopTone: "blocked" as const }) },
          ...(pf.ok ? [{ path: ["victim", "api"], kind: d.cookieSent ? kind : "normal", rate: 2.4 } satisfies Flow] : []),
        ]
      : [{ path: ["victim", target], kind: d.cookieSent ? kind : "normal", rate: 2.4 }];
    steps.push({
      id: "send",
      title: pf ? "Preflight & request" : "Browser sends the request",
      tone: !d.sent ? "safe" : d.cookieSent ? (attack ? "danger" : "info") : attack ? "safe" : "warn",
      duration: 4200,
      narration,
      insight: pf
        ? "CORS relaxes the same-origin policy; it doesn't protect the server. A policy that reflects any Origin with credentials turns every website into a trusted client."
        : d.sameSite === "none" && d.requestType === "subresource"
          ? "Some browsers also block third-party cookies on subresources by default — but many users' browsers don't, and the server can't tell. Set SameSite yourself."
          : "SameSite is enforced by the browser before the request leaves. Lax permits top-level GET navigations because they should never change state.",
      nodeStates: { ...base(), victim: d.cookieSent && attack ? "vulnerable" : "active", evil: attack ? "active" : "idle", [target]: !d.sent ? "blocking" : "active" },
      nodeNotes: { victim: d.cookieSent ? "cookie attached" : d.loggedIn ? "cookie withheld" : "no cookie" },
      flows,
      callout: pf
        ? { node: "api", text: pf.ok ? (d.cors === "reflect" ? `ACAO: ${pf.origin}`.slice(0, 32) : "Preflight OK") : "Preflight denied", tone: pf.ok ? (attack ? "danger" : "safe") : "safe" }
        : { node: "victim", text: d.cookieSent ? `Cookie: ${SESSION}`.slice(0, 32) : "Cookie withheld", tone: d.cookieSent ? (attack ? "danger" : "info") : "safe" },
    });
  }

  // 4 — checks
  if (!d.sent) {
    steps.push({ id: "checks", title: "Server-side checks", tone: "info", duration: 3000, skipped: true, narration: "Not reached — the browser never sent the request because the CORS preflight failed.", nodeStates: { ...base(), api: "blocking" }, flows: [] });
  } else {
    const failed = d.checks.find((c) => c.status === "fail");
    const active = d.checks.filter((c) => c.key !== "preflight" && c.status !== "n/a");
    const offList = active.filter((c) => c.status === "off").map((c) => (c.key === "origin" ? "the origin check" : c.key === "token" ? "CSRF tokens" : "the method policy"));
    const lenientPass = d.originCheck === "lenient" && d.origin === null && d.referer === null;
    steps.push({
      id: "checks",
      title: "Server-side checks",
      tone: failed ? (attack ? "safe" : "warn") : attack ? "danger" : "safe",
      duration: 4200,
      narration: failed
        ? !d.stateChanging
          ? "The account page needs a session, but no cookie arrived — Sam is shown the login page."
          : `${d.host} checks the request: ${failed.detail}${attack ? "" : " The real customer is caught by it."}`
        : !d.stateChanging
          ? "The account page only needs a session — and the cookie is there."
          : attack
            ? `Nothing stops it: the session is valid${lenientPass ? ", the lenient origin check found no Origin or Referer and let it through" : ""}${offList.length ? `, and ${listJoin(offList)} ${offList.length > 1 ? "are" : "is"} not enabled` : ""}. To the bank, this is an ordinary transfer by Sam.`
            : `The session is valid and every enabled check passes${offList.length ? ` (not enabled: ${listJoin(offList)})` : ""}.`,
      insight: "A CSRF token works because the attacker can make the browser send requests but cannot read the bank's responses — the same-origin policy keeps the token secret.",
      nodeStates: { ...base(), victim: "active", [target]: failed ? "blocking" : attack ? "compromised" : "protected", session: failed?.key === "session" ? "idle" : "active", evil: attack ? "active" : "idle" },
      flows: [
        { path: ["victim", target], kind: d.cookieSent ? kind : "normal", rate: 2, ...(failed ? { stopAt: target, stopTone: "blocked" as const } : {}) },
        ...(d.cookieSent ? [{ path: [target, "session"], kind: "normal" as const, rate: 1.2 }] : []),
      ],
      callout: failed ? { node: target, text: shortFail(failed.key, d), tone: attack ? "safe" : "danger" } : { node: target, text: attack ? "All checks passed" : "Request valid", tone: attack ? "danger" : "safe" },
    });
  }

  // 5 — transfer
  if (!d.success || !d.stateChanging) {
    steps.push({
      id: "transfer",
      title: "Transfer executed",
      tone: "info",
      duration: 3000,
      skipped: true,
      narration: `Not reached — ${!d.stateChanging ? "this request reads a page; nothing is transferred." : blockerText[d.blockedAt ?? "session"] + "."}`,
      nodeStates: { ...base(), [target]: d.sent ? "blocking" : "idle", api: !d.sent ? "blocking" : base().api },
      flows: [],
    });
  } else {
    steps.push({
      id: "transfer",
      title: "Transfer executed",
      tone: attack ? "danger" : "safe",
      duration: 4000,
      narration: attack
        ? `The bank debits ${eur(ATTACK_AMOUNT)} from Sam's account and credits acct-6666. ${d.responseReadable ? "Because the API reflects evil.example in Access-Control-Allow-Origin, the attacker's script can even read the confirmation." : "The attacker never sees the response — and doesn't need to."}`
        : `The bank debits ${eur(LEGIT_AMOUNT)} and pays Northwind Lettings. This is the app working as designed.`,
      nodeStates: { ...base(), victim: attack ? "compromised" : "active", [target]: attack ? "compromised" : "protected", ledger: attack ? "compromised" : "active", evil: attack ? "active" : "idle" },
      nodeNotes: { ledger: `Sam: ${eur(d.balanceAfter)}` },
      flows: [
        { path: [target, "ledger"], kind, rate: 2.4 },
        ...(d.responseReadable ? [{ path: [target, "victim", "evil"], kind: "attack" as const, rate: 1.6 }] : []),
      ],
      callout: { node: "ledger", text: attack ? `−${eur(ATTACK_AMOUNT)} → acct-6666` : `−${eur(LEGIT_AMOUNT)} rent`, tone: attack ? "danger" : "safe" },
    });
  }

  // 6 — aftermath
  steps.push({
    id: "aftermath",
    title: "Aftermath",
    tone: outcome.attackSucceeded ? "danger" : outcome.legitimateOk || attack ? "safe" : "warn",
    duration: 4400,
    narration: `${outcome.headline}. ${outcome.summary}`,
    nodeStates: {
      ...base(),
      victim: outcome.attackSucceeded ? "compromised" : outcome.legitimateOk ? "protected" : "degraded",
      [target]: outcome.attackSucceeded ? "compromised" : d.blockedAt && attack ? "protected" : outcome.legitimateOk ? "protected" : "degraded",
      ledger: outcome.attackSucceeded ? "compromised" : "idle",
      evil: attack ? (outcome.attackSucceeded ? "active" : "idle") : "idle",
    },
    flows: outcome.attackSucceeded ? [{ path: ["ledger", "evil"], kind: "attack", rate: 1.6 }] : [],
    callout: {
      node: outcome.attackSucceeded ? "evil" : "victim",
      text: outcome.attackSucceeded ? `+${eur(ATTACK_AMOUNT)} received` : attack ? "No money moved" : outcome.legitimateOk ? "Works as intended" : "Customer blocked",
      tone: outcome.attackSucceeded ? "danger" : attack || outcome.legitimateOk ? "safe" : "warn",
    },
  });

  return { steps, outcome, data: d };
}

function listJoin(a: string[]) {
  return a.length <= 1 ? (a[0] ?? "") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function techLabel(t: Technique) {
  return t === "form" ? "<form> + auto-submit" : t === "img" ? '<img src="…/transfer?…">' : t === "nav" ? "location = …/transfer?…" : "fetch(…, credentials)";
}

function shortFail(key: Check["key"], d: CsrfData) {
  switch (key) {
    case "method":
      return "405 — POST required";
    case "origin":
      return d.origin === "null" ? "Origin: null — rejected" : d.origin || d.referer ? "Foreign origin — 403" : "No Origin/Referer — 403";
    case "session":
      return "401 — no session cookie";
    case "token":
      return "403 — CSRF token missing";
    default:
      return "Preflight denied";
  }
}
