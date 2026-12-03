import type { Config, Flow, NodeVisualState, SimOutcome, SimRun, SimStep } from "@/lib/sim/types";
import {
  analyze,
  applyFilter,
  encodeHtml,
  isSafeUrl,
  templateFor,
  VISIBLE_TAGS,
  type Analysis,
  type Context,
  type CspMode,
  type FilterMode,
  type FilterResult,
  type Sink,
  type Template,
  type Vector,
  type XssType,
} from "./engine";

export const HOST = "app.northwind.test";
export const COLLECT = "collect.evil.example";
export const SID = "sid=7f3c9a1e4b2d";

export const CSP_HEADER: Record<CspMode, string | null> = {
  none: null,
  "unsafe-inline": "script-src 'self' 'unsafe-inline'",
  strict: "script-src 'self'; object-src 'none'; base-uri 'none'",
};

export type Neutralizer = "encoding" | "safe-dom" | "url-check" | "filter" | "context" | null;

export interface XssData {
  xssType: XssType;
  context: Context;
  payload: string;
  inputFilter: FilterMode;
  encoding: boolean;
  safeDom: boolean;
  csp: CspMode;
  httpOnly: boolean;
  actor: "attacker" | "user";
  template: Template;
  sink: Sink;
  /** Did the server ever see the value? (Not for DOM-based: the fragment stays in the browser.) */
  serverSees: boolean;
  filter: FilterResult;
  /** Exactly what was inserted into the page (after filtering and encoding). */
  inserted: string;
  urlBlocked: boolean;
  analysis: Analysis;
  /** What the same input would have done with no defenses at all. */
  rawAnalysis: Analysis;
  executed: Vector[];
  cspBlocked: Vector[];
  inert: Vector[];
  defaced: boolean;
  cookie: "stolen" | "hidden" | "not-targeted";
  actsAsUser: boolean;
  neutralizedBy: Neutralizer;
  /** Would a single-pass strip filter turn this input into working script? */
  stripAssembles: boolean;
  requestLine: string;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const trim = (s: string, n = 30) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function analyzeXss(config: Config) {
  const xssType = (config.xssType as XssType) ?? "stored";
  const context = (config.context as Context) ?? "html";
  const payload = String(config.payload ?? "");
  const inputFilter = (config.inputFilter as FilterMode) ?? "none";
  const encoding = !!config.encoding;
  const safeDom = !!config.safeDom;
  const csp = (config.csp as CspMode) ?? "none";
  const httpOnly = !!config.httpOnly;

  const template = templateFor(xssType, context);
  const serverSees = xssType !== "dom";
  // Server-side controls only ever see what reaches the server.
  const filter = serverSees ? applyFilter(inputFilter, payload) : applyFilter("none", payload);
  const sink: Sink = xssType === "dom" ? (safeDom ? "safe" : "innerHTML") : "parser";

  let inserted = filter.value;
  let urlBlocked = false;
  let encodedView = false;
  if (xssType === "dom") {
    if (safeDom) {
      // textContent / property assignment: the value is never parsed as HTML.
      // The serialized DOM shows it escaped. URLs are scheme-checked before use.
      if (context === "url" && !isSafeUrl(inserted)) {
        inserted = "/";
        urlBlocked = true;
      } else inserted = encodeHtml(inserted);
      encodedView = true;
    }
  } else if (encoding) {
    if (context === "url" && !isSafeUrl(inserted)) {
      inserted = "#";
      urlBlocked = true;
    } else inserted = encodeHtml(inserted);
    encodedView = true;
  }

  const analysis = analyze(template.before, inserted, template.after, sink === "innerHTML" ? "innerHTML" : "parser", csp, encodedView);
  const rawAnalysis = analyze(template.before, payload, template.after, xssType === "dom" ? "innerHTML" : "parser", "none", false);

  // Is this input an attack anywhere? (A legitimate comment never creates tags or script.)
  const actor: "attacker" | "user" = (["html", "attr", "url"] as Context[]).some((c) => {
    const t = templateFor(xssType === "dom" ? "stored" : xssType, c);
    const a = analyze(t.before, payload, t.after, "parser", "none", false);
    return a.vectors.length > 0 || a.injectedTags.length > 0;
  })
    ? "attacker"
    : "user";

  const executed = analysis.vectors.filter((v) => v.status === "runs");
  const cspBlocked = analysis.vectors.filter((v) => v.status === "csp");
  const inert = analysis.vectors.filter((v) => v.status !== "runs" && v.status !== "csp");
  const defaced = analysis.injectedTags.some((t) => VISIBLE_TAGS.has(t));
  const mentionsCookie = /document\s*\.\s*cookie/i.test(payload);
  const cookie: XssData["cookie"] = executed.length && mentionsCookie ? (httpOnly ? "hidden" : "stolen") : "not-targeted";
  const actsAsUser = executed.length > 0 && /fetch\s*\(|XMLHttpRequest|\.submit\s*\(/i.test(payload);

  let neutralizedBy: Neutralizer = null;
  if (actor === "attacker" && !filter.rejected && !analysis.injectedMarkup && analysis.vectors.length === 0) {
    const rawDangerous = rawAnalysis.vectors.length > 0 || rawAnalysis.injectedTags.length > 0 || rawAnalysis.breakout;
    if (!rawDangerous) neutralizedBy = "context";
    else if (urlBlocked) neutralizedBy = "url-check";
    else if (xssType === "dom" && safeDom) neutralizedBy = "safe-dom";
    else if (xssType !== "dom" && encoding) neutralizedBy = "encoding";
    else neutralizedBy = "filter";
  }

  const stripAssembles =
    xssType !== "dom" &&
    inputFilter !== "strip" &&
    analyze(template.before, applyFilter("strip", payload).value, template.after, "parser", "none", false).vectors.length > rawAnalysis.vectors.length;

  const path = xssType === "reflected" ? `/search?${template.field}=` : xssType === "stored" ? "/products/42" : "/search#";
  const requestLine =
    xssType === "stored" ? `POST /products/42/comments  ${template.field}=${payload}` : xssType === "reflected" ? `GET ${path}${payload}` : `GET /search  (#${payload} stays in the browser)`;

  const data: XssData = {
    xssType,
    context,
    payload,
    inputFilter,
    encoding,
    safeDom,
    csp,
    httpOnly,
    actor,
    template,
    sink,
    serverSees,
    filter,
    inserted,
    urlBlocked,
    analysis,
    rawAnalysis,
    executed,
    cspBlocked,
    inert,
    defaced,
    cookie,
    actsAsUser,
    neutralizedBy,
    stripAssembles,
    requestLine,
  };
  return data;
}

export function runXss(config: Config): SimRun<XssData> {
  const d = analyzeXss(config);
  const { xssType, context, payload, analysis, executed, cspBlocked, inert, filter, actor } = d;
  const rejected = filter.rejected;
  const ran = executed.length > 0;
  const atk = actor === "attacker";
  const where = context === "html" ? "the page body" : context === "attr" ? "an attribute value" : "a link's href";
  const vec = ran ? executed[0] : cspBlocked[0] ?? inert[0];
  const vecName = (v: Vector) =>
    v.kind === "inline-script" ? "an inline <script>" : v.kind === "external-script" ? "an external <script src>" : v.kind === "handler" ? `an ${v.attr} handler on <${v.tag}>` : "a javascript: URL";

  /* ---------------- outcome ---------------- */
  const discoveries: string[] = [];
  let outcome: SimOutcome;
  const mangled = filter.removed.length > 0 || analysis.injectedMarkup;

  if (!atk) {
    if (rejected) {
      outcome = {
        status: "degraded",
        headline: "Legitimate comment rejected",
        summary: "The input filter refuses any < or >, so an ordinary customer writing \"<3\" gets a 400 error. Blunt input rules break real users — and still miss payloads that need no angle brackets.",
        attackSucceeded: false,
        legitimateOk: false,
        impacts: [{ label: "Customer", value: "400 Bad Request", tone: "danger" }],
        discoveries,
      };
    } else if (mangled) {
      outcome = {
        status: "degraded",
        headline: "Legitimate text displayed incorrectly",
        summary: analysis.injectedMarkup
          ? "Without output encoding, an ordinary quote in the text closed the attribute early, so the page shows a truncated value. Encoding fixes correctness as well as security."
          : "The blacklist removed part of a legitimate message. Filters that rewrite input corrupt real content.",
        attackSucceeded: false,
        legitimateOk: false,
        impacts: [{ label: "Content", value: "Mangled", tone: "warn" }],
        discoveries,
      };
    } else {
      outcome = {
        status: "normal",
        headline: "Displayed exactly as typed",
        summary: `The value is rendered as text in ${where}. Characters like <, " and & appear literally${d.encoding || d.safeDom ? " because they were encoded for the context" : " because, in this input, they never form a tag"}.`,
        attackSucceeded: false,
        legitimateOk: true,
        impacts: [{ label: "Customer", value: "Works as intended", tone: "safe" }],
        discoveries,
      };
    }
  } else if (rejected) {
    outcome = {
      status: "blocked",
      headline: "Rejected by input validation",
      summary: "The input contained < or >, so the server refused it. That stops tag injection — but attribute breakouts and javascript: URLs need no angle brackets, and real customers who type \"<3\" are rejected too.",
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [
        { label: "Reached the page", value: "No", tone: "safe" },
        { label: "Root cause", value: "Output still unencoded", tone: "warn" },
      ],
      discoveries,
    };
  } else if (ran) {
    if (d.cookie === "stolen") discoveries.push("cookie-theft");
    if (d.httpOnly) discoveries.push("httponly-limit");
    if (d.inputFilter !== "none" && xssType !== "dom") discoveries.push("filter-bypass");
    if (analysis.breakout) discoveries.push("context-breakout");
    if (xssType === "dom") discoveries.push("dom-xss");
    const v = executed[0];
    outcome = {
      status: "compromised",
      headline:
        d.cookie === "stolen"
          ? "Session cookie stolen"
          : d.cookie === "hidden"
            ? "HttpOnly hid the cookie — the script still ran"
            : d.actsAsUser
              ? "Account changed from the victim's own browser"
              : `Attacker's script runs on ${HOST}`,
      summary: `${cap(vecName(v))} injected into ${where} executed ${v.trigger}. It runs with the page's full authority: ${
        d.cookie === "stolen"
          ? "it read the session cookie and sent it to the attacker, who can now replay it."
          : d.cookie === "hidden"
            ? "document.cookie no longer reveals the session, but the script can still read the page and send requests as the victim."
            : d.actsAsUser
              ? "its same-origin request carried the victim's cookie automatically. HttpOnly cannot help here."
              : "this payload only proves execution, but any code could run here instead."
      }`,
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [
        { label: "Script execution", value: `Yes · ${v.kind}`, tone: "danger" },
        {
          label: "Session cookie",
          value: d.cookie === "stolen" ? "Stolen" : d.httpOnly ? "Hidden (HttpOnly)" : "Readable by script",
          tone: d.cookie === "stolen" ? "danger" : d.httpOnly ? "safe" : "warn",
        },
        { label: "Act as victim", value: "Possible", tone: "danger" },
      ],
      discoveries,
    };
    if (d.defaced) outcome.impacts.push({ label: "Page", value: "Defaced", tone: "warn" });
  } else if (d.defaced) {
    discoveries.push("scriptless");
    if (cspBlocked.length) discoveries.push("csp-blocked");
    const form = analysis.injectedTags.includes("form") || analysis.injectedTags.includes("input");
    outcome = {
      status: "compromised",
      headline: cspBlocked.length ? "CSP blocked the script — not the markup" : form ? "Fake login form injected" : "Page defaced",
      summary: `The input still became HTML in ${where}${cspBlocked.length ? "; CSP refused the script parts, but" : ", and"} the injected ${form ? "form asks visitors for their password and posts it to " + COLLECT : "markup changes what every visitor sees"}. CSP governs scripts, not HTML. Only encoding the output removes the injection.`,
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [
        { label: "HTML injection", value: `<${analysis.injectedTags.filter((t) => VISIBLE_TAGS.has(t)).slice(0, 3).join("> <")}>`, tone: "danger" },
        { label: "Script execution", value: cspBlocked.length ? "Blocked by CSP" : "None needed", tone: cspBlocked.length ? "safe" : "warn" },
        { label: "Trust in the page", value: form ? "Phishing form on real domain" : "Content altered", tone: "danger" },
      ],
      discoveries,
    };
  } else if (cspBlocked.length) {
    discoveries.push("csp-blocked");
    outcome = {
      status: "mitigated",
      headline: "CSP refused to run the injected script",
      summary: `The payload still became markup in ${where}, but the policy "${CSP_HEADER[d.csp]}" forbids inline scripts, event-handler attributes and javascript: URLs. The bug is still there — CSP is the safety net, encoding is the fix.`,
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [
        { label: "Script execution", value: "Blocked by CSP", tone: "safe" },
        { label: "HTML injection", value: "Still present", tone: "warn" },
        { label: "Violation report", value: "Sent to /csp-report", tone: "info" },
      ],
      discoveries,
    };
  } else if (analysis.injectedMarkup) {
    const why =
      vec?.status === "innerhtml"
        ? "Scripts inserted with innerHTML are never executed by the browser — but an <img onerror> in the same spot would be."
        : vec?.status === "unterminated"
          ? "The <script> element was never closed, so its code swallowed the rest of the page and failed."
          : vec?.status === "dormant"
            ? `The handler will never fire: it runs ${vec.trigger.replace(/^never: /, "")}.`
            : d.stripAssembles
              ? "Ironically, this payload is broken on purpose: a single-pass <script> strip filter would 'repair' it into a working script tag."
              : "The injected markup carries no script this time.";
    outcome = {
      status: "degraded",
      headline: "Markup injected — inert this time",
      summary: `The input changed the page's HTML structure in ${where}. ${why} The vulnerability is real; this payload just didn't use it.`,
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [
        { label: "HTML injection", value: "Present", tone: "danger" },
        { label: "Script execution", value: "None", tone: "warn" },
      ],
      discoveries,
    };
  } else {
    const nb = d.neutralizedBy;
    if (nb === "encoding" || nb === "url-check") discoveries.push("encoded");
    if (nb === "safe-dom") discoveries.push("encoded");
    outcome = {
      status: nb === "filter" || nb === "context" ? "mitigated" : "blocked",
      headline:
        nb === "encoding"
          ? "Neutralized by output encoding"
          : nb === "url-check"
            ? "Unsafe URL scheme replaced"
            : nb === "safe-dom"
              ? "Neutralized by a safe DOM API"
              : nb === "filter"
                ? "The blacklist removed the <script> tags"
                : "Payload doesn't fit this context",
      summary:
        nb === "encoding"
          ? `Every special character was encoded for ${where}, so the browser shows the payload as text. No character sequence can open a tag or close the attribute.`
          : nb === "url-check"
            ? "Context-aware output for URLs allows only http(s) and mailto schemes. The javascript: URL was replaced with a harmless '#'."
            : nb === "safe-dom"
              ? "The client-side code writes the fragment with textContent / property assignment, which never parses HTML. The payload appears as plain text."
              : nb === "filter"
                ? "This exact payload was caught, but the filter only knows one pattern. Event handlers, javascript: URLs and nested tags all pass through. The output is still unencoded."
                : `The input stays inside ${where} as plain data. It would be dangerous in a different context — which is exactly why defenses must be context-aware, not payload-aware.`,
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [
        { label: "Script execution", value: "None", tone: "safe" },
        { label: "Rendered as", value: "Text", tone: "safe" },
        ...(nb === "filter" || nb === "context" ? [{ label: "Root cause", value: "Still unencoded", tone: "warn" as const }] : []),
      ],
      discoveries,
    };
  }

  /* ---------------- steps ---------------- */
  const appSafe = xssType === "dom" ? d.safeDom : d.encoding;
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    attacker: atk ? "active" : "idle",
    victim: "idle",
    app: appSafe ? "protected" : "vulnerable",
    db: "idle",
    collect: "idle",
  });
  const kind = atk ? "attack" : "normal";
  const surviving = analysis.injectedMarkup || analysis.vectors.length > 0;
  const steps: SimStep[] = [];
  const author = atk ? "The attacker" : "A customer";

  // 1 — plant
  {
    let narration: string;
    let flows: Flow[];
    let callout: SimStep["callout"];
    if (xssType === "stored") {
      narration = rejected
        ? `${author} submits a comment ${context === "html" ? "" : `with ${context === "attr" ? "a display name" : "a website URL"} `}containing "${trim(payload, 40)}". The server's input check finds < or > and answers 400 — nothing is saved.`
        : `${author} posts a comment whose ${d.template.field} field is "${trim(payload, 40)}". ${
            d.inputFilter === "strip" && filter.removed.length
              ? `The blacklist strips ${filter.removed.length} <script> tag${filter.removed.length > 1 ? "s" : ""} and saves what is left.`
              : d.inputFilter === "strip"
                ? "The blacklist finds no <script> tag and saves it unchanged."
                : "The server stores it in the comments table exactly as typed."
          }`;
      flows = rejected
        ? [{ path: [atk ? "attacker" : "victim", "app"], kind, rate: 2.6, stopAt: "app", stopTone: "blocked" }]
        : [{ path: [atk ? "attacker" : "victim", "app", "db"], kind, rate: 2.6 }];
      callout = { node: "app", text: rejected ? "400 — < or > not allowed" : `POST /comments`, tone: rejected ? "safe" : atk ? "warn" : "info" };
    } else if (xssType === "reflected") {
      narration = atk
        ? `The attacker builds a link to ${HOST}/search?${d.template.field}=… with the payload in the query string, and sends it to Dana by email and chat. Nothing has touched the server yet.`
        : `Dana searches the shop for "${trim(payload, 40)}". The term travels in the query string of ${HOST}/search.`;
      flows = atk ? [{ path: ["attacker", "victim"], kind: "suspicious", rate: 1.8 }] : [];
      callout = atk ? { node: "victim", text: "Link: Northwind deal 🔗", tone: "warn" } : { node: "victim", text: `?${d.template.field}=${trim(payload, 20)}`, tone: "info" };
    } else {
      narration = atk
        ? `The attacker sends Dana a link to ${HOST}/search#… with the payload after the "#". The fragment is never sent to any server, so server-side filters and logs will not see it.`
        : `Dana opens ${HOST}/search#${trim(payload, 30)}. The part after "#" is the URL fragment: it stays in the browser.`;
      flows = atk ? [{ path: ["attacker", "victim"], kind: "suspicious", rate: 1.8 }] : [];
      callout = { node: "victim", text: "…/search#<payload>", tone: atk ? "warn" : "info" };
    }
    steps.push({
      id: "plant",
      title: xssType === "stored" ? "Payload submitted" : "Link delivered",
      tone: rejected ? "safe" : atk ? "warn" : "info",
      duration: 3600,
      narration,
      insight:
        xssType === "stored"
          ? "Stored XSS is the most dangerous kind: the payload waits in the database and fires for every visitor."
          : xssType === "reflected"
            ? "Reflected XSS needs a victim to open a crafted link — phishing is its delivery mechanism."
            : "DOM-based XSS lives entirely in client-side JavaScript. The server may never see the payload.",
      nodeStates: { ...base(), victim: xssType !== "stored" || !atk ? "active" : "idle", db: xssType === "stored" && !rejected ? "active" : "idle", app: rejected ? "blocking" : base().app },
      nodeNotes: xssType === "stored" && !rejected ? { db: atk ? "payload stored" : "comment saved" } : undefined,
      flows,
      callout,
    });
  }

  // 2 — request
  {
    const reflectedReject = xssType === "reflected" && rejected;
    steps.push({
      id: "request",
      title: "Victim loads the page",
      tone: reflectedReject ? "safe" : xssType === "dom" ? "info" : atk && !rejected ? "warn" : "info",
      duration: 3400,
      narration:
        xssType === "stored"
          ? rejected
            ? "Dana opens the product page. The server reads the comments table — the attacker's comment was never saved."
            : `Dana, signed in to ${HOST}, opens product 42. The server fetches the comments from the database, including the one just posted.`
          : xssType === "reflected"
            ? reflectedReject
              ? "Dana clicks the link. The server's input check sees < or > in the query string and answers 400 Bad Request instead of the results page."
              : `Dana clicks the link. Her browser requests ${HOST}/search?${d.template.field}=… with her session cookie attached.${
                  d.inputFilter === "strip" ? (filter.removed.length ? " The blacklist strips the <script> tags from the parameter." : " The blacklist finds nothing it recognises.") : ""
                }`
            : `Dana's browser requests ${HOST}/search — without the fragment. ${d.inputFilter !== "none" || d.encoding ? "The server's input filter and output encoding have nothing to inspect." : "The server has nothing to inspect."}`,
      insight: xssType === "dom" ? "Browsers never send the #fragment in HTTP requests (RFC 3986 §3.5). Defenses for DOM XSS must live in the client-side code." : undefined,
      nodeStates: { ...base(), victim: "active", app: reflectedReject ? "blocking" : "active", db: xssType === "stored" ? "active" : "idle" },
      flows:
        xssType === "stored"
          ? [
              { path: ["victim", "app"], kind: "normal", rate: 2.4 },
              { path: ["db", "app"], kind: rejected ? "normal" : kind, rate: 2.4 },
            ]
          : xssType === "reflected"
            ? [{ path: ["victim", "app"], kind, rate: 2.6, ...(reflectedReject ? { stopAt: "app", stopTone: "blocked" as const } : {}) }]
            : [{ path: ["victim", "app"], kind: "normal", rate: 2.4 }],
      callout:
        xssType === "dom"
          ? { node: "victim", text: "#fragment never sent", tone: "info" }
          : reflectedReject
            ? { node: "app", text: "400 — < or > not allowed", tone: "safe" }
            : { node: "app", text: xssType === "stored" ? "GET /products/42" : `GET /search?${d.template.field}=…`, tone: atk ? "warn" : "info" },
      nodeNotes: { victim: "signed in as Dana" },
    });
  }

  // 3 — render
  {
    const injectedNow = !rejected && surviving;
    let narration: string;
    if (rejected) narration = xssType === "stored" ? "The page renders the existing comments only. There is nothing of the attacker's to render." : "The 400 page is a fixed message — the search term is not echoed back.";
    else if (xssType === "dom")
      narration = d.safeDom
        ? `The server returns a static page. Its script reads location.hash and writes it with a safe API (${context === "url" ? "a scheme-checked href" : context === "attr" ? "input.value" : "textContent"}): the browser treats the value as text, never as HTML.`
        : `The server returns a static page. Its script reads location.hash and assigns it to innerHTML — handing attacker-controlled text to the HTML parser, right inside Dana's page.`;
    else if (d.encoding)
      narration = d.urlBlocked
        ? `The template validates the URL scheme before writing ${where}. "${trim(payload, 24)}" is not http(s), so it is replaced with "#".`
        : `The template encodes the value for ${where}: < becomes &lt;, " becomes &quot;. The bytes still arrive, but as text.`;
    else
      narration = injectedNow
        ? `The server pastes the value into ${where} with no encoding. The browser can't tell which parts of the HTML the developer wrote and which came from ${atk ? "the attacker" : "a user"}.`
        : `The server pastes the value into ${where} with no encoding. This input happens to stay plain data here${atk ? " — the payload does not fit this context" : ""}.`;
    steps.push({
      id: "render",
      title: xssType === "dom" ? "Client-side rendering" : "Server renders HTML",
      tone: rejected ? "safe" : injectedNow ? "danger" : appSafe ? "safe" : "info",
      duration: 4200,
      narration,
      insight:
        xssType === "dom"
          ? "innerHTML, outerHTML, insertAdjacentHTML and document.write are HTML sinks. textContent and setAttribute are not."
          : "Encoding must match the context: HTML body, attribute, URL and JavaScript each have different dangerous characters.",
      nodeStates: { ...base(), victim: "active", app: injectedNow && xssType !== "dom" ? "compromised" : base().app },
      flows: [{ path: ["app", "victim"], kind: injectedNow && xssType !== "dom" ? "attack" : "normal", rate: 2.6 }],
      callout:
        rejected
          ? undefined
          : xssType === "dom"
            ? { node: "victim", text: d.safeDom ? "textContent ← location.hash" : "innerHTML ← location.hash", tone: d.safeDom ? "safe" : "danger" }
            : { node: "app", text: d.encoding ? (d.urlBlocked ? 'href="#" (scheme blocked)' : "Output encoded") : injectedNow ? "Input became markup" : "Raw value inserted", tone: d.encoding ? "safe" : injectedNow ? "danger" : "info" },
    });
  }

  // 4 — parse
  if (rejected) {
    steps.push({ id: "parse", title: "Browser parses the page", tone: "info", duration: 3000, skipped: true, narration: "Not reached — input validation rejected the value, so nothing of it reached the page.", nodeStates: { ...base(), app: "blocking" }, flows: [] });
  } else {
    const cspOn = d.csp !== "none";
    let narration: string;
    if (ran) {
      const v = executed[0];
      narration = `The browser builds the DOM and finds ${vecName(v)}. It runs ${v.trigger}${d.csp === "unsafe-inline" ? " — the CSP allows 'unsafe-inline', so it waves inline code through" : cspOn ? "" : " — there is no Content Security Policy to object"}.`;
    } else if (cspBlocked.length) {
      narration = `The browser finds ${vecName(cspBlocked[0])}, checks the Content-Security-Policy and refuses: script-src has no 'unsafe-inline'${cspBlocked[0].kind === "external-script" ? " and the host isn't 'self'" : ""}. A violation report goes back to the server.${d.defaced ? " The injected HTML itself still renders." : ""}`;
    } else if (d.defaced) narration = `The browser renders the injected <${analysis.injectedTags.find((t) => VISIBLE_TAGS.has(t))}> as part of the real page. No script is needed — and CSP's script-src has nothing to block.`;
    else if (analysis.injectedMarkup)
      narration =
        vec?.status === "innerhtml"
          ? "The HTML parser creates a <script> element — but scripts inserted via innerHTML are never executed. This payload is inert; an event handler would not be."
          : vec?.status === "dormant"
            ? `The browser creates ${vecName(vec)}, but it fires ${vec.trigger.replace(/^never: /, "never — ")}.`
            : "The input changed the page structure, but nothing in it runs.";
    else if (!atk) narration = "The browser renders the text exactly as the customer typed it.";
    else if (context === "attr") narration = "The whole payload stays inside the attribute as its value. No quote closes it early, so no new attributes or tags appear.";
    else if (context === "url") narration = d.urlBlocked ? `The link now points to "${d.inserted}". Clicking it does nothing dangerous.` : "The href holds a harmless relative or http(s) URL; nothing in it can run.";
    else narration = "The browser shows the payload as visible text. It looks odd, and it is completely harmless.";
    steps.push({
      id: "parse",
      title: "Browser parses the page",
      tone: ran || d.defaced ? "danger" : cspBlocked.length || !atk || !surviving ? "safe" : "warn",
      duration: 4000,
      narration,
      insight: cspOn
        ? d.csp === "strict"
          ? "A CSP without 'unsafe-inline' blocks inline <script>, on* attributes and javascript: URLs. Production sites usually use nonces or hashes for their own inline code."
          : "'unsafe-inline' re-allows exactly what XSS payloads use. A CSP with it gives almost no XSS protection."
        : "Without CSP, the browser runs any script that ends up in the page — it has no way to know who wrote it.",
      nodeStates: { ...base(), victim: ran ? "compromised" : d.defaced ? "degraded" : cspBlocked.length ? "protected" : surviving ? "vulnerable" : "protected", app: cspBlocked.length ? "active" : base().app },
      nodeNotes: cspOn ? { victim: d.csp === "strict" ? "CSP: script-src 'self'" : "CSP: 'unsafe-inline'" } : undefined,
      flows: cspBlocked.length ? [{ path: ["victim", "app"], kind: "suspicious", rate: 1.2 }] : [],
      callout: ran
        ? { node: "victim", text: `Script running (${executed[0].kind})`, tone: "danger" }
        : cspBlocked.length
          ? { node: "victim", text: "CSP: refused to execute", tone: "safe" }
          : d.defaced
            ? { node: "victim", text: "Injected HTML rendered", tone: "danger" }
            : { node: "victim", text: atk ? "Rendered as text" : "Displayed as typed", tone: "safe" },
    });
  }

  // 5 — payload
  if (!ran) {
    const why = rejected
      ? "the value was rejected before it reached the page."
      : cspBlocked.length
        ? "the Content Security Policy refused to execute the injected script."
        : d.defaced
          ? "this payload uses no script; the damage is the injected HTML itself."
          : analysis.injectedMarkup
            ? "the injected markup never executed."
            : "the payload was rendered as text, so there was no code to run.";
    steps.push({ id: "payload", title: "Attacker's code runs", tone: "info", duration: 3000, skipped: true, narration: `Not reached — ${why}`, nodeStates: { ...base(), victim: d.defaced ? "degraded" : "protected" }, flows: [] });
  } else {
    const flows: Flow[] = [];
    let narration: string;
    if (d.cookie === "stolen") {
      narration = `The script reads document.cookie — "${SID}" — and sends it to ${COLLECT} as an image request. No warning, no prompt: to Dana the page looks normal.`;
      flows.push({ path: ["victim", "collect"], kind: "attack", rate: 2.6 });
    } else if (d.cookie === "hidden") {
      narration = `The script reads document.cookie, but the session cookie is HttpOnly, so it isn't there: the beacon reaches ${COLLECT} empty. The script is still running inside Dana's page, though — it can read anything on screen and send requests as her.`;
      flows.push({ path: ["victim", "collect"], kind: "suspicious", rate: 1.4 }, { path: ["victim", "app"], kind: "attack", rate: 2 });
    } else if (d.actsAsUser) {
      narration = `The script sends a same-origin request to ${HOST}. The browser attaches Dana's session cookie automatically — HttpOnly or not — and the server sees a perfectly legitimate request from her.`;
      flows.push({ path: ["victim", "app", "db"], kind: "attack", rate: 2.6 });
    } else {
      narration = `This payload only proves execution. A real attacker would load more code here: read the page, ${d.httpOnly ? "call the account API (HttpOnly would hide the cookie itself)" : "read document.cookie, call the account API"} — anything Dana can do.`;
      flows.push({ path: ["victim", "app"], kind: "suspicious", rate: 1.4 });
    }
    steps.push({
      id: "payload",
      title: "Attacker's code runs",
      tone: "danger",
      duration: 4200,
      narration,
      insight: "Injected script runs with the page's origin: same cookies, same DOM, same APIs. To the server, it is the user.",
      nodeStates: { ...base(), victim: "compromised", collect: d.cookie === "stolen" ? "compromised" : d.cookie === "hidden" ? "active" : "idle", app: d.actsAsUser || d.cookie === "hidden" ? "compromised" : base().app, db: d.actsAsUser ? "compromised" : "idle", attacker: "active" },
      nodeNotes: d.cookie === "stolen" ? { collect: "sid received" } : d.cookie === "hidden" ? { collect: "empty cookie" } : d.actsAsUser ? { db: "email changed" } : undefined,
      flows,
      callout:
        d.cookie === "stolen"
          ? { node: "collect", text: `?c=${SID}`, tone: "danger" }
          : d.cookie === "hidden"
            ? { node: "collect", text: "Cookie hidden (HttpOnly)", tone: "safe" }
            : d.actsAsUser
              ? { node: "app", text: "POST /api/account (as Dana)", tone: "danger" }
              : { node: "victim", text: "alert() — code execution", tone: "danger" },
    });
  }

  // 6 — aftermath
  {
    const flows: Flow[] = [];
    if (ran && d.cookie === "stolen") flows.push({ path: ["attacker", "app"], kind: "attack", rate: 2.4 });
    else if (ran) flows.push({ path: ["victim", "app"], kind: "attack", rate: 1.8 });
    else if (d.defaced && analysis.injectedTags.includes("form")) flows.push({ path: ["victim", "collect"], kind: "attack", rate: 1.8 });
    else flows.push({ path: ["app", "victim"], kind: "normal", rate: 1.6 });
    steps.push({
      id: "aftermath",
      title: "Aftermath",
      tone: outcome.attackSucceeded ? "danger" : outcome.status === "degraded" ? "warn" : "safe",
      duration: 4400,
      narration: `${outcome.headline}. ${outcome.summary}`,
      nodeStates: {
        ...base(),
        victim: outcome.attackSucceeded ? "compromised" : "protected",
        attacker: atk ? (outcome.attackSucceeded ? "active" : "idle") : "idle",
        collect: outcome.attackSucceeded && (d.cookie === "stolen" || d.defaced) ? "compromised" : "idle",
        app: rejected ? "blocking" : ran && (d.cookie === "stolen" || d.actsAsUser) ? "compromised" : base().app,
      },
      flows,
      callout: { node: ran && d.cookie === "stolen" ? "attacker" : "victim", text: ran && d.cookie === "stolen" ? "Replaying Dana's session" : outcome.attackSucceeded ? "Victim compromised" : atk ? "Nothing executed" : "Works as intended", tone: outcome.attackSucceeded ? "danger" : "safe" },
    });
  }

  return { steps, outcome, data: d };
}
