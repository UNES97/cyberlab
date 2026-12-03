import type { Config, NodeVisualState, SimOutcome, SimRun, SimStep } from "@/lib/sim/types";

export type Technique = "none" | "migrated" | "poison" | "rogue" | "registrar";

export interface DnsAnswer {
  from: string;
  ip: string;
  txidMatch: boolean;
  signed: "valid" | "missing" | "unsigned-zone";
  accepted: boolean;
  reason: string;
}

export interface DnsData {
  technique: Technique;
  persistence: "burst" | "sustained";
  resolverUsed: string;
  query: { name: string; txid: string; port: string };
  answers: DnsAnswer[];
  finalIp: string;
  forged: boolean;
  usedHosts: boolean;
  cert: "valid" | "invalid" | "attacker-valid" | "none";
  reachedReal: boolean;
}

export const IPS = { real: "192.0.2.10", moved: "192.0.2.20", fake: "203.0.113.66" };

export function runDns(config: Config): SimRun<DnsData> {
  const technique = (config.technique as Technique) ?? "poison";
  const persistence = (config.persistence as "burst" | "sustained") ?? "burst";
  const d = {
    dnssec: !!config.dnssec,
    randomization: !!config.randomization,
    encryptedDns: !!config.encryptedDns,
    https: !!config.https,
    registrarLock: !!config.registrarLock,
    staticHosts: !!config.staticHosts,
  };
  const attack = technique === "poison" || technique === "rogue" || technique === "registrar";
  const realIp = technique === "migrated" ? IPS.moved : IPS.real;

  /* ---------- resolution model ---------- */
  let forged = false;
  let resolverUsed = d.encryptedDns ? "Trusted resolver via DNS-over-HTTPS" : technique === "rogue" ? "Rogue resolver (pushed by the hijacked router)" : "ISP recursive resolver";
  const answers: DnsAnswer[] = [];

  if (d.staticHosts) {
    resolverUsed = "Local hosts file (DNS bypassed)";
  } else if (technique === "poison") {
    const raceWon = !d.randomization || persistence === "sustained";
    if (raceWon) {
      answers.push({
        from: "Attacker (spoofed as ns1.bank.example)",
        ip: IPS.fake,
        txidMatch: true,
        signed: "missing",
        accepted: !d.dnssec,
        reason: d.dnssec ? "Rejected — no valid RRSIG for a signed zone." : d.randomization ? "Matched after a weeks-long flood of guesses." : "Matched the predictable transaction ID and port.",
      });
    } else {
      answers.push({ from: "Attacker (spoofed)", ip: IPS.fake, txidMatch: false, signed: "missing", accepted: false, reason: "Dropped — wrong port/transaction ID (≈1 in 4 billion guess)." });
    }
    forged = raceWon && !d.dnssec;
    answers.push({ from: "ns1.bank.example", ip: IPS.real, txidMatch: true, signed: "valid", accepted: !forged, reason: forged ? "Arrived too late — the forged answer is already cached." : "Genuine, signed answer." });
  } else if (technique === "rogue") {
    forged = !d.encryptedDns;
    answers.push(
      forged
        ? { from: "Rogue resolver", ip: IPS.fake, txidMatch: true, signed: "missing", accepted: true, reason: "The laptop trusts whatever resolver DHCP handed it; your validating resolver is never asked." }
        : { from: "Trusted resolver (DoH)", ip: IPS.real, txidMatch: true, signed: d.dnssec ? "valid" : "valid", accepted: true, reason: "Encrypted, authenticated channel — the router can't redirect it." },
    );
  } else if (technique === "registrar") {
    forged = !d.registrarLock;
    answers.push(
      forged
        ? { from: "Attacker's name server (now delegated)", ip: IPS.fake, txidMatch: true, signed: "unsigned-zone", accepted: true, reason: "The attacker changed the NS records and removed the DS record — the zone is now 'insecure', so validation passes." }
        : { from: "ns1.bank.example", ip: IPS.real, txidMatch: true, signed: "valid", accepted: true, reason: "Registry lock refused the NS change." },
    );
  } else {
    answers.push({ from: "ns1.bank.example", ip: realIp, txidMatch: true, signed: d.dnssec ? "valid" : "valid", accepted: true, reason: technique === "migrated" ? "Updated record — the bank moved servers yesterday." : "Genuine answer." });
  }

  const usedHosts = d.staticHosts;
  const finalIp = usedHosts ? IPS.real : forged ? IPS.fake : realIp;
  const atFake = finalIp === IPS.fake;
  const cert: DnsData["cert"] = !d.https ? "none" : atFake ? (technique === "registrar" ? "attacker-valid" : "invalid") : "valid";
  const reachedReal = finalIp === realIp && (!d.https || cert === "valid");
  const harmed = atFake && (cert === "none" || cert === "attacker-valid");
  // Any redirect to the attacker counts: even when HTTPS saves the password, customers are cut off.
  const attackSucceeded = attack && atFake;
  const legitimateOk = reachedReal;

  /* ---------- outcome ---------- */
  const discoveries: string[] = [];
  if (harmed) discoveries.push("poisoned");
  if (technique === "poison" && !d.dnssec && d.randomization && persistence === "burst" && !usedHosts) discoveries.push("randomization-buys-time");
  if (technique === "poison" && d.dnssec && !usedHosts && (!d.randomization || persistence === "sustained")) discoveries.push("dnssec-rejects");
  if (technique === "rogue" && forged) discoveries.push("rogue-resolver");
  if (technique === "rogue" && d.encryptedDns && !usedHosts) discoveries.push("encrypted-dns");
  if (atFake && cert === "invalid") discoveries.push("cert-safety-net");
  if (technique === "registrar" && forged && d.https) discoveries.push("registrar-cert");
  if (technique === "migrated" && usedHosts) discoveries.push("hosts-breakage");

  let outcome: SimOutcome;
  if (!attack) {
    outcome = reachedReal
      ? { status: "normal", headline: "Resolved and connected to the real bank", summary: technique === "migrated" ? "The bank moved to a new server; DNS delivered the new address and the certificate checked out." : "A normal lookup and a verified connection.", attackSucceeded: false, legitimateOk: true, impacts: [{ label: "Answer", value: finalIp, tone: "safe" }, { label: "Certificate", value: d.https ? "Valid" : "Not checked", tone: d.https ? "safe" : "warn" }], discoveries }
      : { status: "degraded", headline: "Customers can't reach the bank", summary: "The hard-coded hosts entry still points at the old server. Pinning addresses blocks attacks — and every legitimate change too.", attackSucceeded: false, legitimateOk: false, impacts: [{ label: "Used", value: `${IPS.real} (stale)`, tone: "danger" }, { label: "Real server", value: realIp, tone: "info" }], discoveries };
  } else if (harmed) {
    outcome = {
      status: "compromised",
      headline: technique === "registrar" ? "Hijacked at the registrar — with a valid certificate" : "Victim sent to the fake bank",
      summary:
        technique === "registrar"
          ? `The attacker controls the domain's DNS, so a certificate authority happily issued them a domain-validated certificate. ${d.https ? "HTTPS shows a padlock on the fake site. " : ""}Only registrar security (lock + MFA) and CAA/CT monitoring help here.`
          : `The laptop received ${IPS.fake} for bank.example and connected without ${d.https ? "complaint" : "any certificate check"}. The login page that loads belongs to the attacker.`,
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [
        { label: "Answer", value: IPS.fake, tone: "danger" },
        { label: "Certificate", value: cert === "attacker-valid" ? "Valid (attacker's!)" : "Not checked", tone: "danger" },
        { label: "Credentials", value: "Exposed", tone: "danger" },
      ],
      discoveries,
    };
  } else if (atFake) {
    outcome = {
      status: "degraded",
      headline: "Redirected — but HTTPS refused the fake site",
      summary: "DNS was fooled, yet the fake server couldn't present a valid certificate for bank.example, so the browser stopped. No password leaked — but customers can't reach the bank until DNS is fixed. Fix the DNS layer too.",
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [
        { label: "Answer", value: IPS.fake, tone: "warn" },
        { label: "Certificate", value: "Invalid — blocked", tone: "safe" },
        { label: "Availability", value: "Disrupted", tone: "warn" },
      ],
      discoveries,
    };
  } else {
    outcome = {
      status: "blocked",
      headline: usedHosts ? "Hosts file bypassed DNS entirely" : "Forgery rejected — real bank reached",
      summary: usedHosts
        ? "The pinned address ignored DNS, so the attack had no effect. (It will also ignore legitimate changes.)"
        : technique === "poison"
          ? d.dnssec
            ? "The forged answer had no valid DNSSEC signature, so the validating resolver discarded it."
            : "With randomised ports and transaction IDs, the short burst of forged answers never matched."
          : technique === "rogue"
            ? "Encrypted DNS to a trusted resolver meant the rogue router's resolver was never used."
            : "The registry lock refused the attacker's delegation change.",
      attackSucceeded: false,
      legitimateOk: reachedReal,
      impacts: [
        { label: "Answer", value: finalIp, tone: "safe" },
        { label: "Certificate", value: d.https ? "Valid" : "Not checked", tone: d.https ? "safe" : "warn" },
      ],
      discoveries,
    };
  }

  /* ---------- steps ---------- */
  const resolverNode = technique === "rogue" && !d.encryptedDns && !usedHosts ? "router" : "resolver";
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    laptop: "active",
    router: technique === "rogue" ? (d.encryptedDns ? "blocking" : "compromised") : "idle",
    resolver: d.dnssec ? "protected" : "active",
    authns: "active",
    registrar: technique === "registrar" ? (d.registrarLock ? "protected" : "compromised") : d.registrarLock ? "protected" : "idle",
    attacker: attack ? "active" : "idle",
    bank: d.https ? "protected" : "active",
    fake: attack ? "vulnerable" : "disabled",
  });
  const txid = d.randomization ? "0x9f3a · port 51 873 (random)" : "0x0002 · port 53 (predictable)";

  const steps: SimStep[] = [];
  steps.push({
    id: "lookup",
    title: "Name lookup",
    tone: usedHosts ? "info" : technique === "rogue" && !d.encryptedDns ? "danger" : "info",
    duration: 3400,
    narration: usedHosts
      ? "The laptop finds bank.example in its local hosts file and skips DNS altogether."
      : d.encryptedDns
        ? "The browser asks for bank.example over DNS-over-HTTPS to a trusted, validating resolver."
        : technique === "rogue"
          ? "The home router was compromised and hands out the attacker's resolver via DHCP. The laptop sends its lookup there."
          : "The laptop asks its ISP's recursive resolver for the address of bank.example — in plain, unauthenticated UDP.",
    insight: "Every connection starts with a DNS question. Whoever answers it decides where you go.",
    nodeStates: base(),
    flows: usedHosts ? [] : [{ path: resolverNode === "router" ? ["laptop", "router"] : ["laptop", "resolver"], kind: d.encryptedDns ? "encrypted" : technique === "rogue" ? "attack" : "normal", rate: 3 }],
    callout: { node: "laptop", text: usedHosts ? "hosts: bank.example" : "A? bank.example", tone: "info" },
  });

  const skip = (id: string, title: string, why: string): SimStep => ({ id, title, tone: "info", duration: 1600, skipped: true, narration: `Not reached — ${why}`, nodeStates: base(), flows: [] });

  if (usedHosts || technique === "rogue") steps.push(skip("recursion", "Recursive resolution", usedHosts ? "the hosts file answered locally." : d.encryptedDns ? "the trusted DoH resolver answered from a validated cache." : "the rogue resolver answers on its own."));
  else
    steps.push({
      id: "recursion",
      title: "Recursive resolution",
      tone: "info",
      duration: 3400,
      narration: `The resolver asks the bank's authoritative server, ns1.bank.example, using transaction ID and source port ${txid}.`,
      insight: d.randomization ? "Random ports plus random IDs give ~32 bits an off-path attacker must guess." : "A predictable port leaves only a 16-bit transaction ID to guess — trivially brute-forced.",
      nodeStates: base(),
      flows: [{ path: ["resolver", technique === "registrar" && forged ? "attacker" : "authns"], kind: "normal", rate: 3 }],
      callout: { node: "resolver", text: d.randomization ? "Random port + TXID" : "Fixed port 53", tone: d.randomization ? "safe" : "warn" },
    });

  if (!attack || usedHosts)
    steps.push(skip("attack", "Attack window", usedHosts ? "DNS was never consulted." : "no attacker in this run."));
  else
    steps.push({
      id: "attack",
      title: technique === "poison" ? "Forged answers race in" : technique === "rogue" ? "Rogue resolver answers" : "Registrar account hijacked",
      tone: forged ? "danger" : "safe",
      duration: 4200,
      narration:
        technique === "poison"
          ? `Off-path, the attacker floods the resolver with forged replies claiming bank.example is ${IPS.fake}. ${answers[0].reason}`
          : technique === "rogue"
            ? forged
              ? `The rogue resolver simply answers ${IPS.fake}. There is nothing to race — the attacker owns the resolver.`
              : "The router tries to intercept DNS, but the browser's encrypted DoH session goes straight to the trusted resolver."
            : forged
              ? "With a phished password and no MFA, the attacker logs into the DNS provider, delegates bank.example to their own name server and deletes the DS record."
              : "The attacker has the password but the registrar demands MFA, and the registry lock blocks delegation changes anyway.",
      insight: technique === "registrar" ? "DNSSEC protects answers in transit. It can't help when the attacker legitimately controls the zone." : undefined,
      nodeStates: { ...base(), attacker: forged ? "compromised" : "blocking", resolver: technique === "poison" && !forged && d.dnssec ? "blocking" : forged && technique === "poison" ? "compromised" : base().resolver },
      flows:
        technique === "poison"
          ? [{ path: ["attacker", "resolver"], kind: "attack", rate: d.randomization && persistence === "burst" ? 8 : 6, spread: 0.3, ...(forged ? {} : { stopAt: "resolver", stopTone: "blocked" as const }) }]
          : technique === "rogue"
            ? forged
              ? [{ path: ["router", "laptop"], kind: "attack", rate: 3 }]
              : [{ path: ["laptop", "resolver"], kind: "encrypted", rate: 3 }]
            : [{ path: ["attacker", "registrar"], kind: "attack", rate: 3, ...(forged ? {} : { stopAt: "registrar", stopTone: "blocked" as const }) }],
      callout: forged ? { node: technique === "registrar" ? "registrar" : "attacker", text: technique === "registrar" ? "NS → attacker, DS removed" : `bank.example → ${IPS.fake}`, tone: "danger" } : { node: technique === "registrar" ? "registrar" : "resolver", text: "Forgery stopped", tone: "safe" },
    });

  steps.push({
    id: "answer",
    title: "Answer delivered",
    tone: atFake ? "danger" : "safe",
    duration: 3600,
    narration: usedHosts
      ? `The hosts file returns ${IPS.real}${technique === "migrated" ? " — the bank's old address." : "."}`
      : `The laptop receives ${finalIp}. ${answers.find((a) => a.accepted)?.reason ?? ""}`,
    nodeStates: { ...base(), laptop: atFake ? "vulnerable" : "active" },
    nodeNotes: { laptop: finalIp },
    flows: usedHosts ? [] : [{ path: resolverNode === "router" ? ["router", "laptop"] : ["resolver", "laptop"], kind: atFake ? "attack" : d.encryptedDns ? "encrypted" : "normal", rate: 3 }],
    callout: { node: "laptop", text: `bank.example = ${finalIp}`, tone: atFake ? "danger" : "safe" },
  });

  const target = atFake ? "fake" : "bank";
  steps.push({
    id: "connect",
    title: "Connection & certificate",
    tone: cert === "invalid" ? "safe" : harmed ? "danger" : !legitimateOk ? "warn" : "safe",
    duration: 4200,
    narration:
      cert === "none"
        ? `The browser connects to ${finalIp} without checking a certificate. ${atFake ? "It has no way to notice the server is fake." : ""}`
        : cert === "invalid"
          ? "The fake server presents a certificate that doesn't chain to a trusted CA for bank.example. With HSTS the browser refuses to continue — no password is typed."
          : cert === "attacker-valid"
            ? "The fake server presents a perfectly valid certificate: the attacker obtained it from a CA by passing domain validation through the hijacked DNS."
            : finalIp !== realIp
              ? "The old address no longer hosts the bank. The connection times out."
              : "The real bank presents a valid certificate for bank.example. Connection secured.",
    insight: cert === "attacker-valid" ? "Publish CAA records to restrict which CAs may issue, and monitor Certificate Transparency logs for unexpected certificates." : cert === "invalid" ? "HTTPS is a powerful safety net against DNS tampering — as long as users can't click through warnings." : undefined,
    nodeStates: { ...base(), [target]: cert === "invalid" ? "blocking" : harmed ? "compromised" : finalIp !== realIp && !atFake ? "degraded" : "protected", laptop: harmed ? "compromised" : "active" },
    flows: [{ path: ["laptop", target], kind: d.https ? "encrypted" : atFake ? "attack" : "normal", rate: 3, ...(cert === "invalid" ? { stopAt: target, stopTone: "blocked" as const } : {}) }],
    tunnels: d.https && (cert === "valid" || cert === "attacker-valid") ? [{ path: ["laptop", target], tone: cert === "valid" ? "secure" : "compromised" }] : undefined,
    callout: { node: target, text: cert === "invalid" ? "Certificate rejected" : cert === "attacker-valid" ? "Valid cert — attacker's" : cert === "valid" ? "Certificate verified ✓" : "No certificate check", tone: cert === "invalid" || cert === "valid" ? "safe" : "danger" },
  });

  steps.push({
    id: "result",
    title: "Result",
    tone: attackSucceeded ? "danger" : legitimateOk ? "safe" : "warn",
    duration: 4200,
    narration: `${outcome.headline}. ${outcome.summary}`,
    nodeStates: { ...base(), laptop: attackSucceeded ? "compromised" : "active", [target]: attackSucceeded ? "compromised" : base()[target] },
    flows: legitimateOk ? [{ path: ["bank", "laptop"], kind: d.https ? "encrypted" : "normal", rate: 2 }] : attackSucceeded ? [{ path: ["laptop", "fake"], kind: "attack", rate: 2 }] : [],
    callout: { node: "laptop", text: attackSucceeded ? "Password sent to fake site" : legitimateOk ? "Banking safely" : "Bank unreachable", tone: attackSucceeded ? "danger" : legitimateOk ? "safe" : "warn" },
  });

  return {
    steps,
    outcome,
    data: { technique, persistence, resolverUsed, query: { name: "bank.example A", txid: d.randomization ? "0x9f3a" : "0x0002", port: d.randomization ? "51873 (random)" : "53 (fixed)" }, answers, finalIp, forged, usedHosts, cert, reachedReal },
  };
}
