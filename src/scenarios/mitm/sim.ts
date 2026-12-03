import type { Config, Flow, NodeVisualState, SimOutcome, SimRun, SimStep, Tunnel } from "@/lib/sim/types";

export type Technique = "passive" | "sslstrip" | "fakecert";
export type Channel = "plaintext" | "stripped" | "tls" | "intercepted" | "aborted";
export type Exposure = "exposed" | "protected" | "metadata" | "not-sent";

export interface MitmData {
  technique: Technique;
  https: boolean;
  hsts: "off" | "header" | "preload";
  hstsActive: boolean;
  secureCookie: boolean;
  visit: "first" | "returning";
  userAction: "proceed" | "heed";
  initialHttp: boolean;
  cookieLeak: boolean;
  channel: Channel;
  exposure: { key: string; label: string; value: string; state: Exposure }[];
  tamper: boolean;
}

const SAMPLE = {
  host: "bank.example",
  creds: "user=m.okafor  pass=Blue-Kettle-42",
  cookie: "session=9f2c…e41a",
  content: "Balance: €12,480.22 · IBAN FR76 •••• 0193",
};

export function runMitm(config: Config): SimRun<MitmData> {
  const technique = (config.technique as Technique) ?? "passive";
  const https = !!config.https;
  const hsts = (config.hsts as MitmData["hsts"]) ?? "off";
  const secureCookie = !!config.secureCookie;
  const visit = (config.visit as MitmData["visit"]) ?? "returning";
  const userAction = (config.userAction as MitmData["userAction"]) ?? "proceed";

  // Browsers ignore HSTS delivered over plain HTTP, and preloading requires HTTPS.
  const hstsActive = https && (hsts === "preload" || (hsts === "header" && visit === "returning"));
  const initialHttp = !hstsActive; // user types "bank.example" — browser tries http:// first
  const hasCookie = visit === "returning";
  const cookieLeak = https && initialHttp && hasCookie && !secureCookie;

  let channel: Channel;
  if (!https) channel = "plaintext";
  else if (technique === "passive") channel = "tls";
  else if (technique === "sslstrip") channel = hstsActive ? "tls" : "stripped";
  else channel = hstsActive ? "aborted" : userAction === "proceed" ? "intercepted" : "aborted";

  const readable = channel === "plaintext" || channel === "stripped" || channel === "intercepted";
  const sent = channel !== "aborted";
  const state = (exposed: boolean): Exposure => (!sent ? "not-sent" : exposed ? "exposed" : "protected");

  const exposure: MitmData["exposure"] = [
    { key: "host", label: "Site visited", value: SAMPLE.host, state: "metadata" },
    { key: "creds", label: "Login credentials", value: SAMPLE.creds, state: state(readable) },
    { key: "cookie", label: "Session cookie", value: SAMPLE.cookie, state: readable || cookieLeak ? "exposed" : !sent ? "not-sent" : "protected" },
    { key: "content", label: "Account page", value: SAMPLE.content, state: state(readable) },
  ];
  const tamper = readable;

  /* ---------------- outcome ---------------- */
  const credsExposed = exposure[1].state === "exposed";
  const cookieExposed = exposure[2].state === "exposed";
  const attackSucceeded = credsExposed || cookieExposed;
  const discoveries: string[] = [];
  if (channel === "plaintext") discoveries.push("plaintext");
  if (channel === "stripped") discoveries.push("ssl-stripped");
  if (channel === "intercepted") discoveries.push("cert-clickthrough");
  if (cookieLeak && !readable) discoveries.push("cookie-leak");
  if (hstsActive && technique !== "passive") discoveries.push("hsts-blocked");
  if (https && hsts === "header" && visit === "first" && technique === "sslstrip") discoveries.push("hsts-first-visit");
  if (channel === "aborted" && !hstsActive && userAction === "heed") discoveries.push("warning-heeded");
  if (channel === "tls" && !attackSucceeded) discoveries.push("metadata-only");

  let outcome: SimOutcome;
  if (channel === "plaintext") {
    outcome = {
      status: "compromised",
      headline: "Everything readable — and editable",
      summary: "Without TLS, every byte between the laptop and the bank passes through the attacker in clear text. They read the password, steal the session and can rewrite the page.",
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [],
      discoveries,
    };
  } else if (channel === "stripped") {
    outcome = {
      status: "compromised",
      headline: "HTTPS stripped",
      summary: `The bank supports HTTPS, but the browser's first request was plain HTTP. The attacker swallowed the redirect and kept the victim on HTTP while talking HTTPS to the bank.${https && hsts === "header" && visit === "first" ? " The HSTS header would have prevented this — had the browser ever seen it before." : ""}`,
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [],
      discoveries,
    };
  } else if (channel === "intercepted") {
    outcome = {
      status: "compromised",
      headline: "User clicked through the certificate warning",
      summary: "The browser correctly flagged the forged certificate, but the warning could be bypassed. One click on 'Proceed anyway' handed the attacker a decrypted session.",
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [],
      discoveries,
    };
  } else if (channel === "aborted") {
    outcome = {
      status: cookieLeak ? "compromised" : "blocked",
      headline: hstsActive ? "HSTS made the certificate error fatal" : "User refused the forged certificate",
      summary: hstsActive
        ? "With HSTS active, browsers do not offer 'Proceed anyway' on certificate errors. The connection fails closed — the attacker gets nothing but a failed handshake."
        : "The user heeded the warning and left. Good instinct — but users click through warnings often. HSTS removes the choice.",
      attackSucceeded,
      legitimateOk: !cookieLeak,
      impacts: [],
      discoveries,
    };
  } else {
    outcome = {
      status: cookieLeak ? "compromised" : "blocked",
      headline: cookieLeak ? "Session cookie leaked before the redirect" : "Only metadata visible",
      summary: cookieLeak
        ? "The page itself was encrypted, but the browser's first plain-HTTP request carried the session cookie, because the cookie lacks the Secure flag. The attacker can replay it."
        : "Traffic is end-to-end encrypted with a certificate the browser verified. The attacker sees that you visited bank.example (DNS/SNI), when and how much — nothing more.",
      attackSucceeded,
      legitimateOk: !cookieLeak,
      impacts: [],
      discoveries,
    };
  }
  outcome.impacts = [
    { label: "Credentials", value: exposure[1].state === "exposed" ? "Stolen" : exposure[1].state === "not-sent" ? "Never sent" : "Encrypted", tone: exposure[1].state === "exposed" ? "danger" : "safe" },
    { label: "Session", value: cookieExposed ? "Hijackable" : "Protected", tone: cookieExposed ? "danger" : "safe" },
    { label: "Integrity", value: tamper ? "Page can be modified" : "Tamper-evident", tone: tamper ? "danger" : "safe" },
  ];

  /* ---------------- steps ---------------- */
  const path = ["laptop", "attacker", "wifi", "internet", "bank"];
  const toAttacker = ["laptop", "attacker"];
  const fromAttacker = ["attacker", "wifi", "internet", "bank"];
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    laptop: "active",
    attacker: "active",
    wifi: "active",
    internet: "idle",
    bank: https ? "protected" : "vulnerable",
  });
  const secureTunnel: Tunnel[] = [{ path, tone: "secure" }];
  const splitTunnel: Tunnel[] = [
    { path: toAttacker, tone: "compromised" },
    { path: fromAttacker, tone: "secure" },
  ];
  const stripTunnel: Tunnel[] = [{ path: fromAttacker, tone: "secure" }];

  const tunnelsFor = (): Tunnel[] | undefined =>
    channel === "tls" ? secureTunnel : channel === "intercepted" ? splitTunnel : channel === "stripped" ? stripTunnel : undefined;
  const dataFlows = (rate: number): Flow[] =>
    channel === "tls"
      ? [{ path, kind: "encrypted", rate }]
      : channel === "intercepted" || channel === "stripped"
        ? [
            { path: toAttacker, kind: "attack", rate },
            { path: fromAttacker, kind: "encrypted", rate },
          ]
        : channel === "plaintext"
          ? [{ path, kind: "attack", rate }]
          : [];

  const steps: SimStep[] = [];
  steps.push({
    id: "position",
    title: "Attacker gets on-path",
    tone: "warn",
    duration: 3400,
    narration:
      "In a café, the attacker joins the same Wi-Fi and sends forged ARP replies claiming to be the gateway. The laptop now sends every packet to the attacker, who forwards it on — invisible to the user.",
    insight: "On shared networks, anyone nearby can become the man in the middle. Encryption, not network trust, is what protects you.",
    nodeStates: { ...base(), laptop: "vulnerable", attacker: "compromised" },
    flows: [
      { path: ["attacker", "laptop"], kind: "suspicious", rate: 1.6 },
      { path: ["attacker", "wifi"], kind: "suspicious", rate: 1.2 },
    ],
    callout: { node: "attacker", text: "ARP: gateway is at aa:bb:cc…", tone: "warn" },
  });

  steps.push({
    id: "first-request",
    title: "First request",
    tone: initialHttp ? (https ? (technique === "sslstrip" || cookieLeak ? "danger" : "warn") : "danger") : "safe",
    duration: 3600,
    narration: hstsActive
      ? `The user types "bank.example". The browser ${hsts === "preload" ? "finds the domain on its built-in HSTS preload list" : "remembers the HSTS policy from a previous visit"} and goes straight to https:// — no plain-text request ever leaves the laptop.`
      : !https
        ? 'The user types "bank.example". The site only speaks HTTP, so the request goes out in clear text.'
        : `The user types "bank.example". The browser has no HSTS policy for it${hsts === "header" && visit === "first" ? " yet (first visit)" : ""}, so it sends http://bank.example and waits for the bank's redirect to HTTPS.${cookieLeak ? " That request carries the session cookie in clear text — it has no Secure flag." : ""}`,
    insight: hstsActive
      ? "HSTS tells browsers to never use HTTP for a domain. Preloading ships that rule inside the browser, closing the first-visit gap."
      : https
        ? "A redirect from HTTP to HTTPS is itself sent over HTTP — whoever is on-path can intercept or suppress it."
        : undefined,
    nodeStates: { ...base(), laptop: initialHttp ? "vulnerable" : "protected" },
    flows: initialHttp
      ? technique === "sslstrip" && https && !hstsActive
        ? [
            { path: toAttacker, kind: "attack", rate: 2.4 },
            { path: fromAttacker, kind: "encrypted", rate: 1.6 },
          ]
        : [{ path, kind: cookieLeak || !https ? "attack" : "suspicious", rate: 2.4 }]
      : [{ path, kind: "encrypted", rate: 2.4 }],
    callout: initialHttp
      ? { node: "laptop", text: cookieLeak ? "GET http://bank.example  Cookie: session=…" : "GET http://bank.example", tone: "danger" }
      : { node: "laptop", text: "HSTS → https://bank.example", tone: "safe" },
  });

  const handshakeNarr = !https
    ? "There is no TLS handshake. Nothing authenticates the server, and nothing encrypts the traffic."
    : channel === "stripped"
      ? "The attacker intercepts the bank's 301 redirect to HTTPS. It opens its own HTTPS connection to the bank and keeps serving the victim over plain HTTP. No certificate warning appears — the victim's browser never attempted HTTPS."
      : technique === "fakecert"
        ? hstsActive
          ? "The attacker presents a forged certificate for bank.example. The browser cannot chain it to a trusted CA — and because HSTS is active, the error page has no 'Proceed' button. The handshake fails closed."
          : userAction === "proceed"
            ? "The attacker presents a forged certificate. The browser warns 'Your connection is not private' — the user, in a hurry, clicks 'Proceed anyway'. The browser now encrypts traffic to the attacker."
            : "The attacker presents a forged certificate. The browser warns 'Your connection is not private' and the user backs out."
        : technique === "sslstrip" && hstsActive
          ? "The attacker waits for a plain-HTTP request to strip — but none comes. The browser negotiates TLS directly with the bank and validates its certificate."
          : "The browser and bank negotiate TLS 1.3. The bank's certificate chains to a trusted CA and matches the hostname, so the browser derives session keys only the two ends know.";
  steps.push({
    id: "handshake",
    title: https ? "TLS handshake" : "No handshake",
    tone: channel === "tls" ? "safe" : channel === "aborted" ? "safe" : "danger",
    duration: 4200,
    narration: handshakeNarr,
    insight:
      technique === "fakecert"
        ? "Certificates prove identity. A warning means the identity check failed — clicking through defeats the whole point of TLS."
        : channel === "tls"
          ? "Encryption without authentication is worthless against a MITM. The certificate check is what makes TLS hold."
          : undefined,
    nodeStates: {
      ...base(),
      laptop: channel === "intercepted" || channel === "stripped" || channel === "plaintext" ? "vulnerable" : "protected",
      attacker: channel === "aborted" || channel === "tls" ? "blocking" : "compromised",
    },
    flows:
      channel === "aborted"
        ? [{ path: ["attacker", "laptop"], kind: "suspicious", rate: 2, stopAt: "laptop", stopTone: "blocked" }]
        : channel === "tls"
          ? [{ path, kind: "encrypted", rate: 2 }]
          : dataFlows(2),
    tunnels: channel === "aborted" ? undefined : tunnelsFor(),
    callout:
      technique === "fakecert" && https
        ? { node: "laptop", text: channel === "aborted" ? (hstsActive ? "NET::ERR_CERT_AUTHORITY_INVALID (no bypass)" : "Warning heeded") : "⚠ Proceed anyway (unsafe)", tone: channel === "aborted" ? "safe" : "danger" }
        : channel === "stripped"
          ? { node: "attacker", text: "301 → https:// suppressed", tone: "danger" }
          : channel === "tls"
            ? { node: "bank", text: "Certificate verified ✓", tone: "safe" }
            : undefined,
  });

  if (channel === "aborted") {
    steps.push({
      id: "login",
      title: "Credentials submitted",
      tone: "info",
      duration: 1800,
      skipped: true,
      narration: "Not reached — the connection was never established, so no credentials were sent.",
      nodeStates: { ...base(), laptop: "protected", attacker: "blocking" },
      flows: [],
    });
  } else {
    steps.push({
      id: "login",
      title: "Credentials submitted",
      tone: readable ? "danger" : "safe",
      duration: 3800,
      narration: readable
        ? `The user signs in. The attacker reads "${SAMPLE.creds}" in plain text before forwarding it to the bank, which sees a perfectly normal login.`
        : "The user signs in. The attacker relays opaque ciphertext; without the session keys, it is noise.",
      nodeStates: { ...base(), laptop: readable ? "vulnerable" : "protected", attacker: readable ? "compromised" : "blocking" },
      flows: dataFlows(3),
      tunnels: tunnelsFor(),
      callout: readable ? { node: "attacker", text: "Captured: password", tone: "danger" } : { node: "attacker", text: "Ciphertext only", tone: "safe" },
    });
  }

  steps.push({
    id: "session",
    title: "Session & content",
    tone: cookieExposed || readable ? "danger" : "safe",
    duration: 3800,
    skipped: channel === "aborted" && !cookieLeak,
    narration:
      channel === "aborted" && !cookieLeak
        ? "Not reached — no session was established through the attacker."
        : readable
          ? "The attacker copies the session cookie and the account page, and could inject a fake 'verify your card' form into the response."
          : cookieLeak
            ? "The encrypted session itself is safe — but the cookie already leaked on the initial HTTP request. The attacker replays it from their own laptop and is signed in as the victim."
            : "Account pages, cookies and form posts all travel inside the TLS tunnel. Responses are authenticated, so any modification would be detected.",
    nodeStates: { ...base(), laptop: cookieExposed ? "compromised" : "protected", attacker: cookieExposed ? "compromised" : "blocking", bank: cookieExposed ? "vulnerable" : base().bank },
    flows: cookieLeak && !readable ? [...dataFlows(2.4), { path: ["attacker", "wifi", "internet", "bank"], kind: "attack", rate: 1.4 }] : dataFlows(2.4),
    tunnels: tunnelsFor(),
    callout: cookieExposed ? { node: "attacker", text: "Replaying session cookie", tone: "danger" } : undefined,
  });

  steps.push({
    id: "haul",
    title: "Attacker's haul",
    tone: attackSucceeded ? "danger" : "safe",
    duration: 4200,
    narration: `${outcome.headline}. ${outcome.summary}`,
    nodeStates: { ...base(), laptop: attackSucceeded ? "compromised" : "protected", attacker: attackSucceeded ? "compromised" : "blocking" },
    flows: channel === "aborted" ? [] : dataFlows(1.6),
    tunnels: tunnelsFor(),
    callout: { node: "attacker", text: attackSucceeded ? "Data captured" : "Nothing useful", tone: attackSucceeded ? "danger" : "safe" },
  });

  return {
    steps,
    outcome,
    data: { technique, https, hsts, hstsActive, secureCookie, visit, userAction, initialHttp, cookieLeak, channel, exposure, tamper },
  };
}
