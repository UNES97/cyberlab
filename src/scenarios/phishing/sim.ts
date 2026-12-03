import type { Config, Flow, Impact, NodeVisualState, SimOutcome, SimRun, SimStep } from "@/lib/sim/types";

export type Lure = "reset" | "invoice" | "giftcard";
export type Sender = "exact" | "lookalike" | "display";
export type LinkStyle = "lookalike" | "subdomain" | "shortener";
export type Behavior = "clicks" | "hesitates" | "reports";
export type Dmarc = "off" | "monitor" | "rushed" | "reject";
export type Mfa = "none" | "totp" | "fido2";
export type AuthVerdict = "pass" | "fail" | "none";

/** Parts of the simulated email a learner can click to flag. */
export type Spot = "fromAddr" | "replyTo" | "auth" | "banner" | "subject" | "greeting" | "body" | "link";

export interface RedFlag {
  id: string;
  spot: Spot;
  label: string;
  detail: string;
}

export interface Email {
  displayName: string;
  fromAddr: string;
  replyTo: string | null;
  to: string;
  subject: string;
  date: string;
  greeting: string;
  body: string[];
  signoff: string;
  linkText: string | null;
  /** Where the link really goes. */
  linkHref: string | null;
  /** Final destination after any redirect (shortener). */
  linkDest: string | null;
  /** The href after the gateway's link rewriting, if enabled. */
  rewrittenHref: string | null;
  sendingIp: string;
  spf: AuthVerdict;
  dkim: AuthVerdict;
  dmarc: AuthVerdict;
  authDomain: string;
  authResults: string[];
}

export type Action = "acted" | "reported" | "forwarded" | "deleted" | "none";
export type ClickResult = "blocked" | "cloaked" | "loaded" | "n/a";

export interface Captured {
  label: string;
  value: string;
  state: "captured" | "relayed" | "refused" | "useless";
}

export interface PhishData {
  lure: Lure;
  sender: Sender;
  link: LinkStyle;
  behavior: Behavior;
  dmarc: Dmarc;
  banner: boolean;
  scan: boolean;
  training: boolean;
  mfa: Mfa;
  email: Email;
  flags: RedFlag[];
  delivered: boolean;
  bannerShown: boolean;
  action: Action;
  clickResult: ClickResult;
  captured: Captured[];
  mfaResult: "n/a" | "none" | "relayed" | "refused";
  takeover: boolean;
  moneyLost: number;
  purge: { happened: boolean; by: "sam" | "colleagues" | null; minutes: number };
  payroll: { delivered: boolean; verdict: string };
}

export const EMPLOYEE = { name: "Sam Ortiz", email: "sam.ortiz@northwind.test", password: "Larch-Copper-19" };
export const RECIPIENTS = 300;
const TOTP_CODE = "481 920";
const SESSION = "nw_session=7c1e…b04f";
const GIFT_TOTAL = 2000;

const LINKS: Record<LinkStyle, { href: string; dest: string; host: string }> = {
  lookalike: { href: "https://n0rthwind-sso.test/login", dest: "https://n0rthwind-sso.test/login", host: "n0rthwind-sso.test" },
  subdomain: { href: "https://northwind.test.account-verify.example/login", dest: "https://northwind.test.account-verify.example/login", host: "northwind.test.account-verify.example" },
  shortener: { href: "https://shrt.example/x7Kq2", dest: "https://n0rthwind-sso.test/login", host: "n0rthwind-sso.test" },
};

const IDENTITY: Record<Lure, { name: string; local: string; freemail: string }> = {
  reset: { name: "Northwind IT Service Desk", local: "it-support", freemail: "northwind.itdesk" },
  invoice: { name: "Northwind Finance", local: "accounts", freemail: "northwind.finance.team" },
  giftcard: { name: "Dana Whitfield", local: "dana.whitfield", freemail: "dana.whitfield.ceo" },
};

const CONTENT: Record<Lure, { subject: string; greeting: string; body: string[]; signoff: string; linkText: string | null }> = {
  reset: {
    subject: "Action required: your password expires in 2 hours",
    greeting: "Dear user,",
    body: [
      "Our records show your Northwind password expires today at 11:00.",
      "To keep access to email, files and payroll, confirm your current password now. Accounts that are not verified will be locked.",
    ],
    signoff: "Northwind IT Service Desk",
    linkText: "Keep my current password",
  },
  invoice: {
    subject: "Overdue invoice INV-20931 — supplier payment on hold",
    greeting: "Hello,",
    body: [
      "Invoice INV-20931 (€18,420.00) from Alder Supplies is 14 days overdue and the supplier has put our orders on hold.",
      "Please review and approve it in the document portal before 15:00 today.",
    ],
    signoff: "Northwind Finance",
    linkText: "Open invoice INV-20931",
  },
  giftcard: {
    subject: "Quick favour — are you at your desk?",
    greeting: "Hi Sam,",
    body: [
      "I'm stuck in back-to-back board meetings and can't take calls.",
      "I need 8 × $250 gift cards for client thank-yous today. Buy them, scratch off the codes and reply with photos. Keep this between us for now — it's a surprise.",
    ],
    signoff: "Dana · Sent from my phone",
    linkText: null,
  },
};

export function buildEmail(lure: Lure, sender: Sender, link: LinkStyle, dmarc: Dmarc, scan: boolean): Email {
  const id = IDENTITY[lure];
  const c = CONTENT[lure];
  const fromAddr = sender === "exact" ? `${id.local}@northwind.test` : sender === "lookalike" ? `${id.local}@n0rthwind.test` : `${id.freemail}@freemail.example`;
  const replyTo = lure === "giftcard" && sender === "exact" ? "dana.whitfield.ceo@freemail.example" : null;
  const L = c.linkText ? LINKS[link] : null;
  let spf: AuthVerdict;
  let dkim: AuthVerdict;
  let dmarcV: AuthVerdict;
  let authDomain: string;
  let sendingIp: string;
  if (sender === "exact") {
    authDomain = "northwind.test";
    sendingIp = "198.51.100.23";
    spf = dmarc === "off" ? "none" : "fail";
    dkim = "none";
    dmarcV = dmarc === "off" ? "none" : "fail";
  } else {
    authDomain = sender === "lookalike" ? "n0rthwind.test" : "freemail.example";
    sendingIp = sender === "lookalike" ? "192.0.2.77" : "203.0.113.140";
    spf = "pass";
    dkim = "pass";
    dmarcV = "pass";
  }
  const policy = dmarc === "monitor" ? " (p=none)" : dmarc === "rushed" || dmarc === "reject" ? " (p=reject)" : "";
  const authResults = [
    `spf=${spf} (${spf === "none" ? `${authDomain} publishes no SPF record` : spf === "fail" ? `${sendingIp} is not permitted to send for ${authDomain}` : `${sendingIp} permitted for ${authDomain}`}) smtp.mailfrom=${authDomain}`,
    `dkim=${dkim}${dkim === "pass" ? ` header.d=${authDomain}` : " (no valid signature)"}`,
    `dmarc=${dmarcV}${sender === "exact" ? policy : ""} header.from=${authDomain}`,
  ];
  return {
    displayName: id.name,
    fromAddr,
    replyTo,
    to: EMPLOYEE.email,
    subject: c.subject,
    date: "Tue, 09:02",
    greeting: c.greeting,
    body: c.body,
    signoff: c.signoff,
    linkText: c.linkText,
    linkHref: L?.href ?? null,
    linkDest: L?.dest ?? null,
    rewrittenHref: L && scan ? `https://linkcheck.northwind.test/?u=${encodeURIComponent(L.href)}` : null,
    sendingIp,
    spf,
    dkim,
    dmarc: dmarcV,
    authDomain,
    authResults,
  };
}

function redFlags(lure: Lure, sender: Sender, link: LinkStyle, email: Email, bannerShown: boolean): RedFlag[] {
  const f: RedFlag[] = [];
  if (sender === "lookalike")
    f.push({ id: "from", spot: "fromAddr", label: "Lookalike domain", detail: "n0rthwind.test — a zero instead of an “o”. The attacker registered it, so SPF, DKIM and DMARC all pass." });
  if (sender === "display")
    f.push({ id: "from", spot: "fromAddr", label: "Free-mail address behind an official name", detail: `The display name says “${email.displayName}”, but the real address is ${email.fromAddr}. Display names can be anything.` });
  if (email.replyTo) f.push({ id: "reply", spot: "replyTo", label: "Reply-To points elsewhere", detail: `Replies go to ${email.replyTo}, not to the address in From.` });
  if (sender === "exact")
    f.push({
      id: "auth",
      spot: "auth",
      label: email.spf === "none" ? "Nothing vouches for the sender" : "SPF and DMARC fail",
      detail:
        email.spf === "none"
          ? "northwind.test publishes no SPF, DKIM or DMARC, so a forged From line is indistinguishable from a real one."
          : `${email.sendingIp} isn't allowed to send for northwind.test and there's no valid DKIM signature. The From line is forged.`,
    });
  if (bannerShown) f.push({ id: "banner", spot: "banner", label: "[EXTERNAL] on an “internal” message", detail: "It claims to come from inside Northwind, but the gateway says it came from outside." });
  f.push({
    id: "subject",
    spot: "subject",
    label: lure === "giftcard" ? "Pressure for a fast answer" : "Artificial urgency",
    detail: lure === "reset" ? "“Expires in 2 hours” is there to stop you thinking." : lure === "invoice" ? "“Payment on hold … before 15:00 today” — a deadline to rush approval." : "“Are you at your desk?” opens a conversation designed to move fast.",
  });
  if (lure === "reset") f.push({ id: "greeting", spot: "greeting", label: "Generic greeting", detail: "The real IT desk knows your name. “Dear user” is a mass mailing." });
  f.push({
    id: "body",
    spot: "body",
    label: lure === "giftcard" ? "Gift cards + secrecy" : lure === "reset" ? "Threat + credential request" : "Approval via a link, not the finance system",
    detail:
      lure === "giftcard"
        ? "Executives don't buy gift cards by email, and “keep this between us” is there to stop you verifying. Call them on a known number."
        : lure === "reset"
          ? "“Accounts not verified will be locked” plus “confirm your current password” — real IT never asks for your password."
          : "Real invoices are approved in the finance system you already use, not through a link in an email.",
  });
  if (email.linkText) {
    f.push({
      id: "link",
      spot: "link",
      label: link === "shortener" ? "Destination hidden by a short link" : "Link goes somewhere else",
      detail:
        link === "lookalike"
          ? "The button says Northwind, but it goes to n0rthwind-sso.test."
          : link === "subdomain"
            ? "It starts with “northwind.test”, but the real domain is the last part before the first single slash: account-verify.example."
            : "shrt.example/x7Kq2 tells you nothing about where it leads. In work mail, that is a reason to stop.",
    });
  }
  return f;
}

export function runPhishing(config: Config): SimRun<PhishData> {
  const lure = (config.lure as Lure) ?? "reset";
  const sender = (config.sender as Sender) ?? "lookalike";
  const link = (config.link as LinkStyle) ?? "lookalike";
  const behavior = (config.behavior as Behavior) ?? "clicks";
  const dmarc = (config.dmarc as Dmarc) ?? "off";
  const banner = !!config.banner;
  const scan = !!config.scan;
  const training = !!config.training;
  const mfa = (config.mfa as Mfa) ?? "none";

  const email = buildEmail(lure, sender, link, dmarc, scan);
  const hasLink = !!email.linkText;
  const L = LINKS[link];

  /* ---------------- gateway ---------------- */
  const enforcing = dmarc === "rushed" || dmarc === "reject";
  const delivered = !(sender === "exact" && enforcing);
  const bannerShown = delivered && banner && sender !== "exact";
  const payrollDelivered = dmarc !== "rushed";
  const payrollVerdict =
    dmarc === "off"
      ? "no checks — delivered"
      : dmarc === "monitor"
        ? "dmarc=fail (p=none) — delivered, shows up in DMARC reports"
        : dmarc === "rushed"
          ? "dmarc=fail (p=reject) — REJECTED"
          : "dkim=pass header.d=northwind.test — delivered";

  /* ---------------- Sam ---------------- */
  let action: Action = "none";
  let cue: "banner" | "training" | null = null;
  if (delivered) {
    if (behavior === "clicks") action = "acted";
    else if (behavior === "reports") action = training ? "reported" : "forwarded";
    else {
      cue = training ? "training" : bannerShown ? "banner" : null;
      action = cue ? (training ? "reported" : "deleted") : "acted";
    }
  }

  /* ---------------- click / reply ---------------- */
  let clickResult: ClickResult = "n/a";
  if (action === "acted" && hasLink) clickResult = scan ? (link === "shortener" ? "cloaked" : "blocked") : "loaded";
  const pageLoaded = clickResult === "loaded" || clickResult === "cloaked";
  const moneyLost = action === "acted" && !hasLink ? GIFT_TOTAL : 0;

  let mfaResult: PhishData["mfaResult"] = "n/a";
  if (pageLoaded) mfaResult = mfa === "none" ? "none" : mfa === "totp" ? "relayed" : "refused";
  const takeover = mfaResult === "none" || mfaResult === "relayed";

  const captured: Captured[] = pageLoaded
    ? [
        { label: "Username", value: EMPLOYEE.email, state: "captured" },
        { label: "Password", value: EMPLOYEE.password, state: mfa === "fido2" ? "useless" : "captured" },
        ...(mfa === "totp" ? [{ label: "TOTP code", value: `${TOTP_CODE} (relayed in 4 s)`, state: "relayed" as const }] : []),
        ...(mfa === "totp" ? [{ label: "Session cookie", value: SESSION, state: "relayed" as const }] : []),
        ...(mfa === "fido2" ? [{ label: "Passkey assertion", value: `refused: origin ${L.host} ≠ northwind.test`, state: "refused" as const }] : []),
      ]
    : [];

  /* ---------------- SOC ---------------- */
  const purge: PhishData["purge"] = training && delivered ? { happened: true, by: action === "reported" ? "sam" : "colleagues", minutes: action === "reported" ? 11 : 19 } : { happened: false, by: null, minutes: 0 };

  const flags = redFlags(lure, sender, link, email, bannerShown);

  /* ---------------- outcome ---------------- */
  const attackSucceeded = takeover || moneyLost > 0;
  const legitimateOk = payrollDelivered && !takeover;
  const discoveries: string[] = [];
  if (sender === "exact" && !delivered) discoveries.push("spoof-rejected");
  if (enforcing && sender !== "exact" && action === "acted") discoveries.push("dmarc-bypass");
  if (mfaResult === "relayed") discoveries.push("aitm-totp");
  if (mfaResult === "refused") discoveries.push("fido2-saved");
  if (clickResult === "cloaked") discoveries.push("cloaked-link");
  if (purge.happened) discoveries.push("campaign-purged");
  if (!payrollDelivered) discoveries.push("dmarc-overblock");
  if (moneyLost > 0) discoveries.push("bec-loss");

  const payrollNote = !payrollDelivered
    ? " But switching straight to p=reject also rejected the genuine payroll notice that Northwind's HR platform sends as hr@northwind.test — nobody had authorised it in SPF or DKIM."
    : "";
  let outcome: SimOutcome;
  if (takeover) {
    outcome = {
      status: "compromised",
      headline: mfaResult === "relayed" ? "TOTP relayed — session hijacked" : "Password phished, account taken over",
      summary:
        mfaResult === "relayed"
          ? `The fake page was a real-time proxy. It passed Sam's password and one-time code to the real sign-in within seconds and kept the session cookie. TOTP proves you know a code, not which site you're typing it into.${payrollNote}`
          : `${enforcing && sender !== "exact" ? "DMARC passed — for the attacker's own domain. " : ""}Sam typed his password into ${L.host}, and a password was all Northwind's sign-in required.${payrollNote}`,
      attackSucceeded,
      legitimateOk,
      impacts: [],
      discoveries,
    };
  } else if (moneyLost > 0) {
    outcome = {
      status: "compromised",
      headline: `Gift-card scam paid out: $${GIFT_TOTAL.toLocaleString("en-US")}`,
      summary: `No link, no malware, no password — just a convincing request from “${email.displayName}”. ${sender === "exact" ? "Without DMARC enforcement the forged northwind.test address looked genuine." : "The sender domain authenticated fine, because it really was the attacker's."} Only a habit of verifying payment requests out of band would have caught it.${payrollNote}`,
      attackSucceeded,
      legitimateOk,
      impacts: [],
      discoveries,
    };
  } else if (!delivered) {
    outcome = {
      status: payrollDelivered ? "blocked" : "degraded",
      headline: "Rejected by DMARC at the gateway",
      summary: `The message claimed to come from northwind.test but failed SPF and DKIM alignment, and the domain's DMARC policy says p=reject. No inbox ever saw it.${payrollNote}`,
      attackSucceeded,
      legitimateOk,
      impacts: [],
      discoveries,
    };
  } else if (mfaResult === "refused") {
    outcome = {
      status: payrollDelivered ? "mitigated" : "degraded",
      headline: "Password phished — the passkey refused the fake site",
      summary: `Sam fell for it and typed his password, but the passkey is bound to northwind.test. His browser won't sign a challenge for ${L.host}, and a proxy can't relay what never gets created. Reset the password anyway.${payrollNote}`,
      attackSucceeded,
      legitimateOk,
      impacts: [],
      discoveries,
    };
  } else if (clickResult === "blocked") {
    outcome = {
      status: payrollDelivered ? "blocked" : "degraded",
      headline: "Time-of-click scan blocked the lookalike",
      summary: `Sam clicked, but the rewritten link went through Northwind's scanner first, which recognised ${L.host} as a brand-new domain imitating Northwind's sign-in page.${payrollNote}`,
      attackSucceeded,
      legitimateOk,
      impacts: [],
      discoveries,
    };
  } else {
    outcome = {
      status: payrollDelivered ? "blocked" : "degraded",
      headline: action === "reported" ? "Reported — and purged for everyone" : "Sam didn't take the bait",
      summary:
        action === "reported"
          ? `One click on Report phish let the SOC pull the message from all ${RECIPIENTS} inboxes within ${purge.minutes} minutes.${payrollNote}`
          : action === "deleted"
            ? `The [EXTERNAL] banner made Sam pause, and he deleted it — but nobody else was warned, and it's still live in ${RECIPIENTS - 1} inboxes.${payrollNote}`
            : `Sam suspected a phish and forwarded it to the helpdesk queue. He's safe, but without a fast reporting path the campaign stays live in ${RECIPIENTS - 1} other inboxes.${payrollNote}`,
      attackSucceeded,
      legitimateOk,
      impacts: [],
      discoveries,
    };
  }
  const impacts: Impact[] = [
    { label: "Sam's inbox", value: delivered ? "Delivered" : "Rejected", tone: delivered ? "warn" : "safe" },
    lure === "giftcard"
      ? { label: "Money", value: moneyLost ? `$${moneyLost.toLocaleString("en-US")} lost` : "Safe", tone: moneyLost ? "danger" : "safe" }
      : { label: "Sam's account", value: takeover ? "Taken over" : pageLoaded ? "Password exposed" : "Safe", tone: takeover ? "danger" : pageLoaded ? "warn" : "safe" },
    {
      label: "Other inboxes",
      value: !delivered ? "Never delivered" : purge.happened ? `Purged in ${purge.minutes} min` : `Live in ${RECIPIENTS - 1}`,
      tone: !delivered || purge.happened ? "safe" : "danger",
    },
    { label: "Payroll mail", value: payrollDelivered ? "Delivered" : "Rejected", tone: payrollDelivered ? "safe" : "danger" },
  ];
  outcome.impacts = impacts;

  /* ---------------- steps ---------------- */
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    attacker: "active",
    mail: dmarc === "off" ? "vulnerable" : "active",
    employee: "idle",
    fake: hasLink ? "idle" : "disabled",
    sso: mfa === "fido2" ? "protected" : "vulnerable",
    siem: training ? "idle" : "disabled",
  });
  const skip = (id: string, title: string, why: string): SimStep => ({
    id,
    title,
    tone: "info",
    duration: 3000,
    skipped: true,
    narration: `Not reached — ${why}`,
    nodeStates: base(),
    flows: [],
  });
  const lureName = { reset: "password-expiry warning", invoice: "overdue-invoice notice", giftcard: "request from the CEO" }[lure];
  const steps: SimStep[] = [];

  /* 1 · send */
  steps.push({
    id: "send",
    title: "Campaign launched",
    tone: "warn",
    duration: 3800,
    narration: `The attacker sends ${lure === "invoice" ? "an" : "a"} ${lureName} to ${RECIPIENTS} Northwind staff, including Sam Ortiz in accounts payable. It claims to be from “${email.displayName}” ${
      sender === "exact"
        ? `and forges the exact address ${email.fromAddr} — the From line is just text unless the domain publishes SPF, DKIM and DMARC.`
        : sender === "lookalike"
          ? `using ${email.fromAddr}, a domain the attacker registered last week — one character off, with a zero for the “o”.`
          : `but the address behind that name is a free webmail account: ${email.fromAddr}.`
    }`,
    insight:
      lure === "giftcard"
        ? "MITRE ATT&CK T1656 Impersonation / business email compromise: no link or attachment, so there is nothing for a scanner to catch."
        : "MITRE ATT&CK T1566.002 — Spearphishing Link. The goal is credentials, then the session behind them.",
    nodeStates: { ...base(), attacker: "compromised", fake: hasLink ? "compromised" : "disabled" },
    flows: [{ path: ["attacker", "mail"], kind: "suspicious", rate: 2.2 }],
    callout: {
      node: "attacker",
      text: sender === "exact" ? "Forged From: northwind.test" : sender === "lookalike" ? "From: …@n0rthwind.test" : "Display-name spoof (freemail)",
      tone: "warn",
    },
  });

  /* 2 · gateway */
  const gwNarr =
    sender === "exact"
      ? dmarc === "off"
        ? "Northwind publishes no SPF, DKIM or DMARC records, so the gateway has no way to tell this forgery from real internal mail. Delivered."
        : dmarc === "monitor"
          ? "SPF fails — the sending server isn't authorised for northwind.test — and there's no valid DKIM signature, so DMARC fails. But the policy is p=none (monitor only): the gateway logs it and delivers."
          : "SPF fails and there's no valid DKIM signature for northwind.test, so DMARC fails. The domain's policy is p=reject: the gateway refuses the message outright."
      : `SPF, DKIM and DMARC all pass — for ${email.authDomain}, which ${sender === "lookalike" ? "the attacker controls" : "is a legitimate mail provider"}.${enforcing ? " Northwind's p=reject protects northwind.test only; it says nothing about other domains." : ""} Delivered.`;
  const extras = [
    bannerShown ? "The gateway stamps an [EXTERNAL] banner on it." : banner && sender === "exact" && delivered ? "No [EXTERNAL] banner: the From domain is northwind.test, so it looks internal." : "",
    scan && hasLink && delivered ? "Its link is rewritten to pass through Northwind's time-of-click scanner." : "",
    !payrollDelivered ? "The same check also rejects today's genuine payroll notice, sent by HR platform peoplehub.example on behalf of hr@northwind.test." : "",
  ].filter(Boolean);
  steps.push({
    id: "gateway",
    title: "Mail gateway checks",
    tone: !delivered ? (payrollDelivered ? "safe" : "warn") : enforcing ? "warn" : "danger",
    duration: 4200,
    narration: [gwNarr, ...extras].join(" "),
    insight:
      sender !== "exact" && enforcing
        ? "DMARC answers “is this really from the domain in From?” — not “is this domain trustworthy?”. Lookalike and display-name spoofs sidestep it."
        : !payrollDelivered
          ? "Roll out DMARC gradually: p=none, read the aggregate reports, authorise every legitimate sender, then move to quarantine and reject."
          : undefined,
    nodeStates: { ...base(), mail: !delivered ? "blocking" : base().mail, employee: delivered ? "active" : "idle" },
    flows: delivered
      ? [{ path: ["attacker", "mail", "employee"], kind: "suspicious", rate: 2 }]
      : [{ path: ["attacker", "mail"], kind: "suspicious", rate: 2.2, stopAt: "mail", stopTone: "blocked" }],
    callout: {
      node: "mail",
      text: sender !== "exact" ? "dmarc=pass (wrong domain)" : dmarc === "off" ? "No SPF/DKIM/DMARC → delivered" : dmarc === "monitor" ? "dmarc=fail (p=none) → delivered" : "dmarc=fail → rejected",
      tone: !delivered ? "safe" : "danger",
    },
  });

  /* 3 · inbox */
  if (!delivered) {
    steps.push(skip("inbox", "In Sam's inbox", "the gateway rejected the message, so Sam never saw it."));
  } else {
    const actNarr: Record<Lure, string> = {
      reset: "Sam sees the deadline and clicks “Keep my current password” without a second look.",
      invoice: "Sam doesn't want to be the one holding up the supplier and clicks to open the invoice.",
      giftcard: "Sam wants to help the CEO and heads out to buy the gift cards.",
    };
    const narr =
      action === "acted"
        ? behavior === "hesitates"
          ? `Sam hesitates — but the message looks internal, there's no banner, and nobody has shown him what to check. ${actNarr[lure]}`
          : `${actNarr[lure]}${bannerShown ? " The [EXTERNAL] banner was there; in a rush, he didn't register it." : ""}`
        : action === "reported"
          ? behavior === "hesitates"
            ? `Sam hesitates and remembers his training: ${hasLink ? `hover before you click. The link really goes to ${link === "shortener" ? "a URL shortener" : L.host}` : "executives never ask for gift cards by email"}. One click on Report phish.`
            : "Sam spots the red flags and clicks the Report phish button."
          : action === "forwarded"
            ? "Sam suspects a phish, but there's no report button, so he forwards it to the helpdesk queue, where it waits for hours."
            : "The [EXTERNAL] banner on an “internal” message gives Sam pause. He deletes it — and tells no one.";
    steps.push({
      id: "inbox",
      title: "In Sam's inbox",
      tone: action === "acted" ? "danger" : "safe",
      duration: 4000,
      narration: narr,
      insight:
        action === "acted" && !training
          ? "Most people can't spot a good phish under time pressure. Awareness training helps, but design defenses that still hold when someone clicks."
          : action === "reported"
            ? "The report matters more than the dodge: one report lets the SOC protect every other recipient."
            : undefined,
      nodeStates: { ...base(), employee: action === "acted" ? "vulnerable" : "protected" },
      flows: [
        { path: ["mail", "employee"], kind: "suspicious", rate: 1.4 },
        ...(action === "reported" ? [{ path: ["employee", "siem"], kind: "normal" as const, rate: 1.6 }] : []),
      ],
      callout: {
        node: "employee",
        text:
          action === "acted"
            ? hasLink
              ? "Clicks the link"
              : "Replies to “Dana”"
            : action === "reported"
              ? "Report phish ✓"
              : action === "forwarded"
                ? "Forwarded to helpdesk"
                : "Deleted — told no one",
        tone: action === "acted" ? "danger" : "safe",
      },
    });
  }

  /* 4 · click / reply */
  if (action !== "acted") {
    steps.push(skip("click", hasLink ? "Link click" : "The reply", !delivered ? "the message was never delivered." : hasLink ? "Sam didn't click." : "Sam didn't reply."));
  } else if (!hasLink) {
    steps.push({
      id: "click",
      title: "The reply",
      tone: "danger",
      duration: 4000,
      narration: `Sam buys 8 × $250 gift cards and replies to ${email.replyTo ?? email.fromAddr} with photos of the codes. They are redeemed within minutes and can't be reversed.`,
      insight: "Gift-card and payment requests need an out-of-band check — call the requester on a number you already know.",
      nodeStates: { ...base(), employee: "compromised", attacker: "compromised" },
      flows: [{ path: ["employee", "mail", "attacker"], kind: "attack", rate: 2 }],
      callout: { node: "attacker", text: "$2,000 in codes received", tone: "danger" },
    });
  } else {
    steps.push({
      id: "click",
      title: "Link click",
      tone: clickResult === "blocked" ? "safe" : "danger",
      duration: 4200,
      narration:
        clickResult === "blocked"
          ? `The click goes to Northwind's scanner first. It finds ${L.host}, registered two days ago, serving a copy of Northwind's sign-in page — and shows Sam a block page instead.`
          : clickResult === "cloaked"
            ? `The scanner follows the short link, but the redirect shows scanners a harmless page (cloaking) and real browsers the fake login. Verdict: clean. Sam lands on ${L.host} and types his username and password.`
            : `Sam lands on ${L.host}: a convincing copy of Northwind's sign-in page.${link === "subdomain" ? " The address starts with “northwind.test”, which looks right at a glance." : ""} He types his username and password, and the page captures them.`,
      insight:
        clickResult === "cloaked"
          ? "Time-of-click scanning is valuable but not perfect: attackers cloak pages, delay activation and rotate domains."
          : clickResult === "loaded"
            ? "To read a URL, find the first single “/” after https://, then read the domain right to left from there."
            : undefined,
      nodeStates: { ...base(), employee: clickResult === "blocked" ? "protected" : "compromised", fake: clickResult === "blocked" ? "blocking" : "compromised", mail: clickResult === "blocked" ? "blocking" : base().mail },
      flows:
        clickResult === "blocked"
          ? [{ path: ["employee", "mail", "fake"], kind: "suspicious", rate: 2, stopAt: "mail", stopTone: "blocked" }]
          : [
              { path: ["employee", "fake"], kind: "attack", rate: 2.2 },
              { path: ["fake", "attacker"], kind: "attack", rate: 1.4 },
            ],
      callout: { node: clickResult === "blocked" ? "mail" : "fake", text: clickResult === "blocked" ? "Blocked at time of click" : "Credentials captured", tone: clickResult === "blocked" ? "safe" : "danger" },
    });
  }

  /* 5 · MFA */
  if (!pageLoaded) {
    steps.push(
      skip(
        "mfa",
        "Sign-in & MFA",
        moneyLost > 0 ? "this lure never asks for a login. MFA can't stop someone from buying gift cards." : "no credentials were captured, so there was nothing to sign in with.",
      ),
    );
  } else {
    steps.push({
      id: "mfa",
      title: "Sign-in & MFA",
      tone: takeover ? "danger" : "safe",
      duration: 4400,
      narration:
        mfa === "none"
          ? "The attacker signs in to sso.northwind.test with Sam's password. No second factor is asked for. They read his mailbox and add a rule that hides replies from him."
          : mfa === "totp"
            ? `The fake page is a real-time proxy that forwards everything to the real sign-in. When sso.northwind.test asks for a code, the page asks Sam, and relays “${TOTP_CODE}” within seconds. The SSO issues a session cookie — to the attacker.`
            : `The proxy forwards Sam's password, and sso.northwind.test asks for his passkey. Sam's browser refuses: the passkey is bound to northwind.test and this page is ${L.host}. There is nothing to relay — the password alone isn't enough.`,
      insight:
        mfa === "totp"
          ? "Adversary-in-the-middle phishing (MITRE T1557, T1539) defeats codes and push approvals. Only origin-bound authenticators like FIDO2 passkeys resist it."
          : mfa === "fido2"
            ? "WebAuthn ties every signature to the site's origin. Phishing-resistant MFA (NIST SP 800-63B) works even when the human is fooled."
            : undefined,
      nodeStates: { ...base(), fake: "compromised", sso: takeover ? "compromised" : "protected", employee: takeover ? "compromised" : "vulnerable" },
      flows: takeover
        ? [
            { path: ["fake", "sso"], kind: "attack", rate: 2 },
            { path: ["sso", "fake", "attacker"], kind: "attack", rate: 1.6 },
          ]
        : [{ path: ["fake", "sso"], kind: "attack", rate: 2, stopAt: "sso", stopTone: "blocked" }],
      callout: {
        node: "sso",
        text: mfa === "none" ? "Password-only sign-in" : mfa === "totp" ? "Code relayed → session stolen" : "Origin mismatch: refused",
        tone: takeover ? "danger" : "safe",
      },
    });
  }

  /* 6 · response */
  const respNarr = !delivered
    ? "Nothing to clean up: the message never reached an inbox."
    : purge.happened
      ? `${purge.by === "sam" ? "Sam's report" : "Two colleagues' reports"} land in the SOC queue. Within ${purge.minutes} minutes an analyst pulls every copy from ${RECIPIENTS} inboxes and blocks ${hasLink ? L.host : `the sender ${email.fromAddr}`}.${takeover ? " Seeing that Sam clicked, they reset his password and revoke his sessions — but the attacker has already been in his mailbox." : ""}`
      : `With no one-click reporting, the campaign sits in ${RECIPIENTS - 1} other inboxes. Over the day, more people ${hasLink ? "click" : "reply"}.`;
  steps.push({
    id: "response",
    title: "Report & response",
    tone: attackSucceeded ? "danger" : legitimateOk ? "safe" : "warn",
    duration: 4400,
    narration: `${respNarr} ${outcome.headline}.`,
    insight: !training && delivered ? "A report button is cheap. Each report turns one employee's suspicion into protection for everyone." : undefined,
    nodeStates: { ...base(), siem: purge.happened ? "active" : base().siem, employee: attackSucceeded ? "compromised" : "protected", sso: takeover ? "compromised" : base().sso },
    flows: purge.happened
      ? [
          { path: ["employee", "siem"], kind: "normal", rate: 1.4 },
          { path: ["siem", "mail"], kind: "normal", rate: 1.4 },
        ]
      : delivered
        ? [{ path: ["attacker", "mail", "employee"], kind: "suspicious", rate: 1 }]
        : [],
    callout: { node: "siem", text: purge.happened ? `Purged from ${RECIPIENTS} inboxes` : delivered ? "Campaign still live" : "Nothing to purge", tone: purge.happened || !delivered ? "safe" : "danger" },
  });

  return {
    steps,
    outcome,
    data: {
      lure,
      sender,
      link,
      behavior,
      dmarc,
      banner,
      scan,
      training,
      mfa,
      email,
      flags,
      delivered,
      bannerShown,
      action,
      clickResult,
      captured,
      mfaResult,
      takeover,
      moneyLost,
      purge,
      payroll: { delivered: payrollDelivered, verdict: payrollVerdict },
    },
  };
}
