import type { Adjustment, ScenarioModule } from "@/lib/sim/types";
import { runPhishing, type PhishData } from "./sim";
import { PhishingInspector } from "./Inspector";

export const phishing: ScenarioModule<PhishData> = {
  meta: {
    id: "phishing",
    code: "F",
    title: "Phishing & Social Engineering",
    tagline: "The attack that targets people, not machines.",
    category: "Human factor",
    level: "Beginner",
    minutes: 20,
    summary:
      "A phishing campaign hits 300 Northwind inboxes. Inspect a simulated message for red flags, see what SPF, DKIM and DMARC can and cannot prove, and find out why only phishing-resistant MFA holds when someone clicks.",
    objectives: [
      "Spot red flags in headers, sender addresses, links and wording",
      "Explain what SPF, DKIM and DMARC prove — and why lookalike domains sidestep them",
      "Understand how real-time phishing proxies relay one-time codes, and why FIDO2 passkeys resist them",
      "Use reporting and campaign purges to protect everyone, not just the person who noticed",
    ],
    standards: ["MITRE ATT&CK T1566.002, T1557, T1656", "RFC 7489 (DMARC)", "NIST SP 800-63B-4 (phishing resistance)", "OWASP A07:2025 Authentication Failures"],
    badge: { id: "phish-spotter", name: "Phish Spotter" },
    skills: { web: 1, network: 1 },
  },
  topology: {
    nodes: [
      { id: "attacker", kind: "attacker", label: "Phishing operator", position: [-8.4, 0, -3.2], props: { Infrastructure: "Lookalike domains, bulk sender (simulated)", Kit: "Real-time reverse-proxy phishing page" } },
      { id: "fake", kind: "server", label: "Lookalike sign-in page", position: [-8, 0, 3], props: { Domains: "n0rthwind-sso.test, northwind.test.account-verify.example", Registered: "2 days ago (fictional)" } },
      { id: "mail", kind: "mail", label: "Mail gateway", position: [-2.2, 0, -2.6], props: { Host: "mx.northwind.test", Checks: "SPF, DKIM, DMARC, banners, link rewriting" } },
      { id: "employee", kind: "client", label: "Sam (accounts payable)", position: [1.8, 0, 2], props: { User: "sam.ortiz@northwind.test", Role: "Accounts payable" } },
      { id: "sso", kind: "auth", label: "sso.northwind.test", position: [6.6, 0, -2.4], props: { Service: "Single sign-on for mail, files, payroll" } },
      { id: "siem", kind: "siem", label: "Security team (SOC)", position: [6.8, 0, 3.6], props: { Receives: "Phishing reports, gateway and sign-in logs", Can: "Purge messages from every inbox" } },
    ],
    links: [
      { from: "attacker", to: "mail" },
      { from: "mail", to: "employee" },
      { from: "employee", to: "fake" },
      { from: "employee", to: "sso" },
      { from: "fake", to: "sso", dashed: true },
      { from: "fake", to: "attacker", dashed: true },
      { from: "employee", to: "siem", dashed: true },
      { from: "mail", to: "siem", dashed: true },
    ],
    zones: [
      { id: "internet", label: "Attacker infrastructure", center: [-8.2, 0], size: [5.6, 11.4], tone: "untrusted" },
      { id: "northwind", label: "Northwind", center: [2.4, 0.4], size: [13.8, 11], tone: "trusted" },
    ],
    camera: { position: [-1, 11, 14.5], target: [-0.6, 0, 0.3], fov: 42 },
  },
  controls: [
    {
      kind: "select",
      key: "lure",
      label: "Lure",
      description: "The story the email tells.",
      group: "attack",
      options: [
        { value: "reset", label: "Urgent password reset", description: "“Your password expires in 2 hours”" },
        { value: "invoice", label: "Overdue invoice", description: "“Supplier payment on hold”" },
        { value: "giftcard", label: "CEO gift-card request", description: "No link — just a request" },
      ],
    },
    {
      kind: "select",
      key: "sender",
      label: "Sender technique",
      description: "How the From line is made to look trustworthy.",
      group: "attack",
      options: [
        { value: "exact", label: "Exact-domain spoof", description: "Forges …@northwind.test" },
        { value: "lookalike", label: "Lookalike domain", description: "…@n0rthwind.test (zero for “o”)" },
        { value: "display", label: "Display-name spoof", description: "Official name, free-mail address" },
      ],
    },
    {
      kind: "select",
      key: "link",
      label: "Link style",
      description: "How the credential-harvesting link is disguised (ignored for the gift-card lure).",
      group: "attack",
      options: [
        { value: "lookalike", label: "Lookalike domain", description: "n0rthwind-sso.test" },
        { value: "subdomain", label: "Subdomain trick", description: "northwind.test.account-verify.example" },
        { value: "shortener", label: "URL shortener", description: "shrt.example/x7Kq2, cloaked redirect" },
      ],
    },
    {
      kind: "select",
      key: "behavior",
      label: "Sam's behaviour",
      description: "The human you can't fully control.",
      group: "attack",
      options: [
        { value: "clicks", label: "Acts immediately", description: "Clicks, signs in, complies" },
        { value: "hesitates", label: "Hesitates", description: "Unsure — acts unless something tips him off" },
        { value: "reports", label: "Spots it", description: "Recognises the phish and reports it" },
      ],
    },
    {
      kind: "select",
      key: "dmarc",
      label: "SPF + DKIM + DMARC",
      description: "Email authentication for northwind.test, enforced by the gateway.",
      group: "defense",
      options: [
        { value: "off", label: "None published" },
        { value: "monitor", label: "p=none (monitor only)", description: "Failures are reported, still delivered" },
        { value: "rushed", label: "p=reject — switched on today", description: "Before reviewing reports or aligning third-party senders" },
        { value: "reject", label: "p=reject — after aligning senders", description: "All legitimate senders authorised first" },
      ],
    },
    { kind: "toggle", key: "banner", label: "External-sender banner", description: "Tag mail from outside domains with [EXTERNAL]. Keys off the From domain.", group: "defense" },
    { kind: "toggle", key: "scan", label: "Link rewriting + time-of-click scan", description: "Rewrite links so each click is checked against reputation and lookalike detection first.", group: "defense" },
    { kind: "toggle", key: "training", label: "Awareness training + report button", description: "Staff know the red flags, and one click sends a report to the SOC, which can purge the campaign everywhere.", group: "defense" },
    {
      kind: "select",
      key: "mfa",
      label: "MFA for sign-in",
      description: "What sso.northwind.test asks for after the password.",
      group: "defense",
      options: [
        { value: "none", label: "None" },
        { value: "totp", label: "Authenticator code (TOTP)" },
        { value: "fido2", label: "FIDO2 passkey", description: "Origin-bound, phishing-resistant" },
      ],
    },
  ],
  attackPresets: [
    { id: "reset-lookalike", label: "Password reset · lookalike", description: "Lookalike sender and link, Sam clicks.", values: { lure: "reset", sender: "lookalike", link: "lookalike", behavior: "clicks" } },
    { id: "reset-exact", label: "Password reset · exact spoof", description: "Forged northwind.test sender.", values: { lure: "reset", sender: "exact", link: "subdomain", behavior: "clicks" } },
    { id: "invoice-short", label: "Invoice · short link", description: "Display-name spoof, cloaked redirect.", values: { lure: "invoice", sender: "display", link: "shortener", behavior: "clicks" } },
    { id: "invoice-hesitate", label: "Invoice · Sam hesitates", description: "Subdomain trick, a cautious Sam.", values: { lure: "invoice", sender: "lookalike", link: "subdomain", behavior: "hesitates" } },
    { id: "gift-exact", label: "CEO gift cards · exact spoof", description: "Forged CEO address, Sam complies.", values: { lure: "giftcard", sender: "exact", link: "lookalike", behavior: "clicks" } },
    { id: "gift-display", label: "CEO gift cards · display name", description: "Free-mail CEO, Sam hesitates.", values: { lure: "giftcard", sender: "display", link: "lookalike", behavior: "hesitates" } },
    { id: "reported", label: "Spotted & reported", description: "Sam recognises it.", values: { lure: "reset", sender: "lookalike", link: "lookalike", behavior: "reports" } },
  ],
  discoveries: [
    { key: "spoof-rejected", label: "Reject an exact-domain spoof", hint: "Forge northwind.test against an enforced DMARC policy." },
    { key: "dmarc-bypass", label: "Walk straight past DMARC", hint: "DMARC protects your exact domain — and only that." },
    { key: "aitm-totp", label: "Relay a one-time code", hint: "A real-time phishing proxy against TOTP." },
    { key: "fido2-saved", label: "Watch a passkey refuse a fake site", hint: "Let Sam type his password into the lookalike — with FIDO2 on." },
    { key: "cloaked-link", label: "Slip a link past the scanner", hint: "Short links can show scanners a harmless page." },
    { key: "campaign-purged", label: "Purge the campaign for everyone", hint: "A report button and someone who uses it." },
    { key: "dmarc-overblock", label: "Block your own payroll mail", hint: "Jump straight to p=reject without reading the reports." },
    { key: "bec-loss", label: "Lose money without a single link", hint: "Gift cards, a convincing CEO and a helpful employee." },
  ],
  vulnerable: { dmarc: "off", banner: false, scan: false, training: false, mfa: "none" },
  secure: { dmarc: "reject", banner: true, scan: true, training: true, mfa: "fido2" },
  observe: {
    intro:
      "Monday morning at Northwind. An email warns Sam that his password expires in two hours. It looks like it came from the IT desk — but the sender domain is one character off. Follow it from the attacker to Sam's inbox and see what happens when he clicks.",
    attack: { lure: "reset", sender: "lookalike", link: "lookalike", behavior: "clicks" },
  },
  run: runPhishing,
  defend: {
    brief:
      "Northwind has no email authentication, no banners, no link checks, no report button and password-only sign-in. Six runs will test you, and in most of them Sam clicks. Meanwhile, Northwind's HR platform sends payroll notices as hr@northwind.test from a third-party service — those must keep arriving.",
    objective: "No account takeover and no money lost in any attack run, and genuine payroll mail must still be delivered.",
    start: { dmarc: "off", banner: false, scan: false, training: false, mfa: "none" },
    cases: [
      { id: "reset-lookalike", label: "Password reset · lookalike", description: "Lookalike sender and link; Sam clicks and signs in.", attack: { lure: "reset", sender: "lookalike", link: "lookalike", behavior: "clicks" }, expect: "stop" },
      { id: "invoice-short", label: "Invoice · cloaked short link", description: "Display-name spoof; the scanner sees a harmless page.", attack: { lure: "invoice", sender: "display", link: "shortener", behavior: "clicks" }, expect: "stop" },
      { id: "reset-exact", label: "Password reset · exact spoof", description: "Forged it-support@northwind.test.", attack: { lure: "reset", sender: "exact", link: "subdomain", behavior: "clicks" }, expect: "stop" },
      { id: "gift-exact", label: "CEO gift cards · exact spoof", description: "Forged CEO address; Sam complies.", attack: { lure: "giftcard", sender: "exact", link: "lookalike", behavior: "clicks" }, expect: "stop" },
      { id: "gift-display", label: "CEO gift cards · Sam hesitates", description: "Free-mail “CEO”; Sam acts unless something tips him off.", attack: { lure: "giftcard", sender: "display", link: "lookalike", behavior: "hesitates" }, expect: "stop" },
      { id: "payroll", label: "Payroll mail still arrives", description: "Genuine hr@northwind.test notices from the HR platform must be delivered.", attack: { lure: "reset", sender: "lookalike", link: "lookalike", behavior: "reports" }, expect: "serve" },
    ],
    assess: (c) => {
      const out: Adjustment[] = [];
      if (c.mfa === "fido2") out.push({ label: "Phishing-resistant MFA", delta: 0, detail: "Passkeys are bound to northwind.test, so a password typed into any lookalike page is useless on its own." });
      if (c.dmarc === "reject") out.push({ label: "DMARC enforced, senders aligned", delta: 0, detail: "Exact-domain spoofs are rejected and every legitimate sender is authorised. Remember it does nothing for lookalikes." });
      if (!c.training) out.push({ label: "No report button", delta: -10, detail: "Even when Sam spots a phish, the SOC never hears about it, so the campaign stays live in 299 other inboxes." });
      if (!c.scan) out.push({ label: "No time-of-click link checks", delta: -5, detail: "Passkeys protect the sign-in, but malicious links can also deliver malware or harvest other data. Scanning is a cheap extra layer." });
      if (!c.banner) out.push({ label: "No external-sender banner", delta: -5, detail: "The banner is the cue a hesitant employee needs when “internal” mail comes from outside." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "Northwind enforces DMARC p=reject. A phish from it-support@n0rthwind.test shows dmarc=pass. Why?",
      options: [
        "DMARC is broken",
        "DMARC checks that mail really comes from the domain in From — and n0rthwind.test is the attacker's own, correctly configured domain",
        "p=reject only applies to attachments",
        "The gateway skipped the check",
      ],
      answer: 1,
      explanation: "DMARC stops forgery of your exact domain. It says nothing about whether a different, lookalike domain is trustworthy.",
    },
    {
      id: "q2",
      prompt: "Sam types his password and a TOTP code into a lookalike page. How can the attacker still sign in?",
      options: [
        "TOTP codes never expire",
        "The page is a real-time proxy that relays the code to the real site within seconds and keeps the session cookie",
        "The attacker guesses the code",
        "TOTP is only checked on mobile",
      ],
      answer: 1,
      explanation: "Adversary-in-the-middle kits forward everything live. A one-time code proves you have the app, not which site you're typing it into.",
    },
    {
      id: "q3",
      prompt: "Why does a FIDO2 passkey defeat the same phishing page?",
      options: [
        "Passkeys are longer than passwords",
        "The browser only uses the passkey for the origin it was registered with, so a lookalike domain can't obtain a valid signature",
        "Passkeys are stored on the server",
        "Phishing pages can't display a login form",
      ],
      answer: 1,
      explanation: "WebAuthn binds every signature to the site's origin and RP ID. On n0rthwind-sso.test, the browser simply has no credential to offer for northwind.test.",
    },
    {
      id: "q4",
      prompt: "What is the real domain in https://northwind.test.account-verify.example/login ?",
      options: ["northwind.test", "test.account-verify", "account-verify.example", "login"],
      answer: 2,
      explanation: "Read the host right to left from the first single slash: the registrable domain is account-verify.example. Everything before it is a subdomain the attacker chose.",
    },
    {
      id: "q5",
      prompt: "Sam recognises a phish. What is the most useful thing he can do?",
      options: [
        "Delete it quietly",
        "Reply to the sender asking if it's real",
        "Report it with the report button so the SOC can pull it from every inbox",
        "Click the link to check where it goes",
      ],
      answer: 2,
      explanation: "One report lets the security team purge the campaign for all recipients and block the domain — turning one person's suspicion into protection for everyone.",
    },
  ],
  Inspector: PhishingInspector,
};
