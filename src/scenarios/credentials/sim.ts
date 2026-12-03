import type { Config, Flow, Impact, NodeVisualState, SimOutcome, SimRun, SimStep, Tone } from "@/lib/sim/types";
import {
  ATTACKER_IP,
  COMBOS,
  HASHES,
  LOCKOUT_HARD,
  PASSWORDS,
  PUSH_PROMPTS,
  RATE_LIMIT_PER_MIN,
  SMART_DAILY_CAP,
  SMART_THRESHOLD,
  SOURCES,
  SPRAY_PASSWORDS,
  VICTIM,
  evaluate,
  fmtBig,
  fmtDuration,
  params,
  type CredParams,
  type Evaluation,
} from "./model";

export interface Detection {
  /** Short label used in narration. */
  label: string;
  text: string;
  tone: Tone;
}

export interface CredData {
  p: CredParams;
  e: Evaluation;
  detections: Detection[];
  /** The user could sign in at the end of the run. */
  userOk: boolean;
}

const n = (v: number) => fmtBig(v);
const techName: Record<CredParams["technique"], string> = {
  brute: "Brute force",
  spray: "Password spraying",
  stuffing: "Credential stuffing",
  offline: "Offline cracking",
};

export function runCredentials(config: Config): SimRun<CredData> {
  const p = params(config);
  const e = evaluate(p);
  const src = SOURCES[p.source];
  const pw = PASSWORDS[e.eff];
  const distributed = p.source !== "single";
  const policyChanged = p.policy && p.password === "common";

  /* ---------------- detections ---------------- */
  const detections: Detection[] = [];
  if (e.online) {
    if (e.rateTrips) detections.push({ label: "a per-IP rate-limit ban", text: `IP ${ATTACKER_IP} exceeded ${RATE_LIMIT_PER_MIN} logins/min — banned for 24 h`, tone: "safe" });
    if (e.botBlocks) detections.push({ label: "a bot-detection block", text: p.source === "single" ? "Bot detection: scripted client from a hosting provider — blocked" : "Bot detection: 2,000-IP campaign, headless fingerprints, 99% failures — blocked", tone: "safe" });
    if (e.lockedOut) detections.push({ label: "an account lockout", text: `${VICTIM} locked after ${LOCKOUT_HARD} failures — helpdesk ticket opened`, tone: "warn" });
    if (e.smartEngaged) detections.push({ label: "smart-lockout throttling", text: `Smart lockout throttling unfamiliar sources for ${VICTIM}`, tone: "safe" });
  }
  if (e.mfaResult === "blocked") detections.push({ label: "a correct password followed by a failed MFA", text: `Correct password + failed MFA for ${VICTIM} → password reset forced`, tone: "safe" });
  if (e.mfaResult === "fatigue") detections.push({ label: "repeated push prompts", text: `${PUSH_PROMPTS} push prompts in 4 minutes for ${VICTIM} — logged, no alert rule`, tone: "warn" });
  if (!e.online) detections.push({ label: "nothing", text: "Nothing logged: cracking runs on the attacker's own hardware", tone: "warn" });
  if (e.takeover) detections.push({ label: "a new-device sign-in", text: "Successful sign-in from a new device — looks routine", tone: "danger" });
  if (e.online && !detections.some((d) => d.tone === "safe") && !e.takeover)
    detections.push({ label: "slightly elevated failures", text: "Failed logins slightly above baseline — no alert fired", tone: "warn" });
  const alerted = detections.some((d) => d.tone === "safe");

  const userOk = !e.takeover && !e.lockedOut;

  /* ---------------- outcome ---------------- */
  const discoveries: string[] = [];
  if (p.technique === "brute" && e.found) discoveries.push("brute-cracked");
  if (p.rateLimit && distributed && e.online && !e.edgeStopped) discoveries.push("rate-limit-bypass");
  if (e.lockedOut) discoveries.push("lockout-dos");
  if (p.technique === "spray" && e.found && p.lockout !== "off") discoveries.push("spray-under-lockout");
  if (p.technique === "stuffing" && e.found) discoveries.push("stuffing-hit");
  if (e.mfaResult === "fatigue") discoveries.push("mfa-fatigue");
  if (e.mfaResult === "blocked") discoveries.push("mfa-saved");
  if (!e.online && !e.cracked && p.hashing !== "plaintext") discoveries.push("hash-held");

  const stoppedBy = e.rateTrips && e.botBlocks ? "per-IP rate limiting and bot detection" : e.rateTrips ? "per-IP rate limiting" : "bot detection";
  let outcome: SimOutcome;
  if (e.takeover) {
    const how =
      e.mfaResult === "fatigue"
        ? `The attacker had the right password, and push approval without number matching let a tired user approve prompt #${PUSH_PROMPTS}.`
        : "Nothing but the password stood between the attacker and the account.";
    const why: Record<CredParams["technique"], string> = {
      brute: `Nothing limited how many guesses one account could take, so ${pw.sample} fell after ${n(e.needed ?? 0)} tries.`,
      spray: `${SPRAY_PASSWORDS[0]} was one of three passwords sprayed across every account — at most 3 tries each, far below any lockout threshold.`,
      stuffing: `The password was reused from the shoplist.example breach, so the leaked combo simply worked${distributed ? ", from IPs that never tripped a per-IP limit" : ""}.`,
      offline: p.hashing === "plaintext" ? "The database stored passwords in plain text — no cracking needed." : `The ${HASHES[p.hashing].label} hash fell in ${fmtDuration(e.crackTime)}.`,
    };
    outcome = {
      status: "compromised",
      headline:
        e.mfaResult === "fatigue"
          ? "MFA fatigue: the user approved the attacker"
          : { brute: "Brute force guessed the password", spray: "Password spray found a seasonal password", stuffing: "A reused password unlocked the account", offline: "Cracked offline, then signed in" }[p.technique],
      summary: `${why[p.technique]} ${how}`,
      attackSucceeded: true,
      legitimateOk: false,
      impacts: [],
      discoveries,
    };
  } else if (e.lockedOut) {
    outcome = {
      status: "degraded",
      headline: "Attacker stopped — and so is the user",
      summary: `Hard lockout froze ${VICTIM} after ${LOCKOUT_HARD} wrong guesses. The attacker never got in, but neither can she until the helpdesk resets it. Anyone who knows a username can now lock people out at will.`,
      attackSucceeded: false,
      legitimateOk: false,
      impacts: [],
      discoveries,
    };
  } else if (e.pwKnown) {
    outcome = {
      status: "mitigated",
      headline: e.online ? "Right password, but MFA said no" : "Password cracked, login blocked by MFA",
      summary: `The attacker ${e.online ? "found" : "cracked"} the correct password, but the ${p.mfa === "passkey" ? "passkey" : "authenticator code"} requirement stopped the sign-in.${e.online ? "" : " The cleartext password is still in the attacker's hands — anywhere it was reused without MFA is exposed."} Treat it as compromised and force a reset.`,
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [],
      discoveries,
    };
  } else if (e.online && e.edgeStopped) {
    outcome = {
      status: "blocked",
      headline: `Stopped at the edge by ${stoppedBy}`,
      summary: e.rateTrips
        ? `Everything came from one IP, which was banned after ${RATE_LIMIT_PER_MIN} attempts. A distributed attacker would not have tripped it.`
        : "Bot detection recognised the automation — headless browsers, proxy reputation, near-100% failure rate — and blocked the campaign before it reached the account.",
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [],
      discoveries,
    };
  } else if (p.technique === "brute" && p.lockout === "smart" && (e.needed ?? 0) <= e.counters.launched) {
    outcome = {
      status: "blocked",
      headline: "Throttled long before the password fell",
      summary: `Smart lockout allows ~${SMART_DAILY_CAP} guesses a day from unfamiliar sources. ${pw.sample} needed ${n(e.needed ?? 0)} — about ${Math.ceil((e.needed ?? 0) / SMART_DAILY_CAP)} days away, with alerts already raised. Her own laptop was never throttled.`,
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [],
      discoveries,
    };
  } else {
    outcome = {
      status: "blocked",
      headline: e.online ? (p.technique === "brute" ? "Password out of reach" : "Password not on the attacker's list") : "The hashes held",
      summary: e.online
        ? p.technique === "brute"
          ? `${pw.sample} is ${n(pw.guesses)} guesses deep. At ${src.rate}/s that is ${fmtDuration(pw.guesses / src.rate)} — online guessing never gets there.`
          : policyChanged
            ? `The breached-password blocklist had already forced ${VICTIM} off ${SPRAY_PASSWORDS[0]}. Her new passphrase isn't on any list.`
            : `${VICTIM}'s Northwind password isn't one the attacker tried${p.technique === "stuffing" ? " — it differs from her shoplist.example password" : ""}.`
        : `${HASHES[p.hashing].label} at ~${n(HASHES[p.hashing].rate)} guesses/s needs ${fmtDuration(e.crackTime)} for this password — far beyond the attacker's 30-day budget.`,
      attackSucceeded: false,
      legitimateOk: true,
      impacts: [],
      discoveries,
    };
  }
  const impacts: Impact[] = [
    { label: "Account", value: e.takeover ? "Taken over" : "Safe", tone: e.takeover ? "danger" : "safe" },
    {
      label: "Password",
      value: e.online ? (e.found ? `Found in ${n(e.counters.onVictim)} tr${e.counters.onVictim === 1 ? "y" : "ies"}` : "Not found") : e.cracked ? `Cracked: ${fmtDuration(e.crackTime)}` : `Holds: ${fmtDuration(e.crackTime)}`,
      tone: e.pwKnown ? "danger" : "safe",
    },
    { label: "Real user", value: e.takeover ? "Lost her account" : e.lockedOut ? "Locked out" : "Signed in", tone: userOk ? "safe" : e.takeover ? "danger" : "warn" },
    { label: "Detection", value: alerted ? "Alerted" : "Silent", tone: alerted ? "safe" : "warn" },
  ];
  outcome.impacts = impacts;

  /* ---------------- scene helpers ---------------- */
  const sources: string[][] = distributed ? [["attacker", "b1", "auth"], ["attacker", "b2", "auth"]] : [["attacker", "auth"]];
  const atkKind = p.source === "stealth" ? "suspicious" : "attack";
  const attackFlows = (rate: number, stop?: { ratio: number }): Flow[] =>
    sources.map((path) => ({
      path,
      kind: atkKind,
      rate: rate / sources.length,
      spread: distributed ? 0.3 : 0,
      ...(stop && stop.ratio > 0.01 ? { stopAt: "auth", stopRatio: Math.min(1, stop.ratio), stopTone: "blocked" as const } : {}),
    }));
  const legit: Flow = { path: ["user", "auth"], kind: "normal", rate: 0.7 };
  const anyOnlineDefense = p.rateLimit || p.botDetection || p.lockout !== "off" || p.mfa !== "none";
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    attacker: "active",
    b1: distributed && e.online ? "compromised" : "idle",
    b2: distributed && e.online ? "compromised" : "idle",
    user: "idle",
    auth: anyOnlineDefense ? "protected" : "vulnerable",
    db: p.hashing === "argon2id" ? "protected" : "vulnerable",
    siem: "idle",
  });
  const skip = (id: string, title: string, why: string, states?: Partial<Record<string, NodeVisualState>>): SimStep => ({
    id,
    title,
    tone: "info",
    duration: 3000,
    skipped: true,
    narration: `Not reached — ${why}`,
    nodeStates: { ...base(), ...states },
    flows: [],
  });

  const sourceText: Record<CredParams["source"], string> = {
    single: "Every request comes from one cloud server, as fast as it can send: 10 attempts per second.",
    botnet: "The traffic is spread over 2,000 hijacked home routers, each sending only 3 attempts a minute — 100 per second in total.",
    stealth: "The traffic is spread over 20,000 residential proxies driving real browsers with a CAPTCHA-solving service, each sending one attempt every 10 minutes.",
  };

  const steps: SimStep[] = [];

  /* 1 · prepare */
  steps.push({
    id: "prepare",
    title: "Attacker prepares",
    tone: "warn",
    duration: 3600,
    narration: {
      brute: `The attacker picks one account — ${VICTIM} — and loads a 10-million-entry password wordlist. ${sourceText[p.source]}`,
      spray: `The attacker scrapes 5,000 staff usernames from Northwind's public directory and picks three seasonal passwords to try against every one: ${SPRAY_PASSWORDS.join(", ")}. ${sourceText[p.source]}`,
      stuffing: `The attacker buys ${COMBOS.toLocaleString("en-US")} email:password pairs leaked from shoplist.example, an unrelated web shop. ${VICTIM} is in the leak. The bet: people reuse passwords. ${sourceText[p.source]}`,
      offline: "A misconfigured backup exposed a copy of Northwind's users table. The attacker downloads it and never needs to touch the login page while cracking — no rate limit, lockout or bot detection applies.",
    }[p.technique],
    insight: {
      brute: "MITRE ATT&CK T1110.001 — Password Guessing. Online guessing is limited only by what the login service allows.",
      spray: "MITRE ATT&CK T1110.003 — Password Spraying. One password across many accounts keeps every account below its lockout threshold.",
      stuffing: "MITRE ATT&CK T1110.004 — Credential Stuffing. A breach anywhere becomes a breach everywhere the password was reused.",
      offline: "MITRE ATT&CK T1110.002 — Password Cracking. Once hashes leak, only the hashing algorithm and the password itself stand in the way.",
    }[p.technique],
    nodeStates: { ...base(), attacker: "compromised", db: e.online ? base().db : "vulnerable" },
    flows: distributed && e.online ? [{ path: ["attacker", "b1"], kind: "suspicious", rate: 1.2 }, { path: ["attacker", "b2"], kind: "suspicious", rate: 1.2 }, legit] : [legit],
    callout: {
      node: "attacker",
      text: { brute: "Wordlist → j.rivera", spray: "3 passwords × 5,000 users", stuffing: "50,000 leaked combos", offline: "Leaked users table" }[p.technique],
      tone: "warn",
    },
  });

  /* 2 · edge / dump */
  if (e.online) {
    const edgeShare = e.counters.launched > 0 ? (e.counters.blockedRate + e.counters.blockedBot) / e.counters.launched : 0;
    const edgeNarr =
      e.rateTrips || e.botBlocks
        ? [
            e.rateTrips
              ? `The single IP blows past ${RATE_LIMIT_PER_MIN} attempts/min within two seconds and is banned for 24 hours — only ${RATE_LIMIT_PER_MIN} of ${n(e.campaign)} attempts get through${p.technique === "brute" ? "" : `, nowhere near ${VICTIM}'s place in the list`}.`
              : "",
            e.botBlocks
              ? `Bot detection scores every request — ${p.source === "single" ? "a scripted client on a hosting-provider IP" : "headless-browser fingerprints, proxy IP reputation and a near-100% failure rate across thousands of usernames"} — and blocks ${e.rateTrips ? "even those" : "the campaign outright"}.`
              : "",
          ]
            .filter(Boolean)
            .join(" ")
        : `Attempts pour into POST /login at ${src.rate} per second. ${
            !p.rateLimit
              ? "No rate limit is configured."
              : `The per-IP rate limit (${RATE_LIMIT_PER_MIN}/min) never trips: each ${p.source === "botnet" ? "bot sends 3 attempts per minute" : "proxy sends one attempt every 10 minutes"}.`
          }${p.botDetection && p.source === "stealth" ? " Bot detection sees real browsers on clean home IPs, solving CAPTCHAs — it lets them through." : !p.botDetection ? " Nothing checks whether the client is a person or a script." : ""}`;
    steps.push({
      id: "edge",
      title: "Login traffic arrives",
      tone: e.botBlocks || e.rateTrips ? "safe" : "danger",
      duration: 3800,
      narration: edgeNarr,
      insight: e.rateTrips
        ? "Per-IP limits stop one noisy machine. They do nothing against a botnet where each IP stays politely under the limit."
        : p.rateLimit && distributed
          ? `${src.ips.toLocaleString("en-US")} IPs × ${src.perIpPerMin} attempts/min each stay under the limit. Rate-limit per account and per credential, not just per IP.`
          : p.botDetection && p.source === "stealth"
            ? "Bot detection raises the attacker's cost, but well-funded campaigns rent residential IPs and real browsers to blend in."
            : undefined,
      nodeStates: { ...base(), auth: e.botBlocks || e.rateTrips ? "blocking" : "active", siem: e.botBlocks || e.rateTrips ? "active" : "idle" },
      nodeNotes: { auth: `${src.rate} attempts/s` },
      flows: [...attackFlows(3.2, { ratio: edgeShare }), legit, ...(e.botBlocks || e.rateTrips ? [{ path: ["auth", "siem"], kind: "suspicious" as const, rate: 1 }] : [])],
      callout: e.botBlocks
        ? { node: "auth", text: "Bot campaign blocked", tone: "safe" }
        : e.rateTrips
          ? { node: "auth", text: `IP banned after ${RATE_LIMIT_PER_MIN} tries`, tone: "safe" }
          : { node: "auth", text: p.rateLimit ? "Per-IP limit never trips" : "No limits configured", tone: "danger" },
    });
  } else {
    steps.push({
      id: "edge",
      title: "Database dump stolen",
      tone: p.hashing === "argon2id" ? "warn" : "danger",
      duration: 3600,
      narration:
        p.hashing === "plaintext"
          ? `The dump holds 5,000 rows of email and password — in plain text. ${VICTIM}'s password, ${pw.sample}, is simply there to read.`
          : p.hashing === "sha256"
            ? "The dump holds 5,000 unsalted SHA-256 hashes. SHA-256 is built to be fast, and with no salt every user with the same password has the same hash — crack it once, crack them all."
            : "The dump holds 5,000 Argon2id hashes, each with its own random salt. Every guess costs real memory and time, and must be repeated for every account.",
      insight: p.hashing === "plaintext" ? "Never store passwords. Store a slow, salted, one-way hash (Argon2id, scrypt or bcrypt) — OWASP Password Storage Cheat Sheet." : undefined,
      nodeStates: { ...base(), db: "compromised", auth: "idle" },
      flows: [{ path: ["db", "attacker"], kind: "attack", rate: 2.6 }, legit],
      callout: { node: "db", text: p.hashing === "plaintext" ? "Stored in plain text" : p.hashing === "sha256" ? "Unsalted SHA-256 hashes" : "Argon2id, unique salts", tone: p.hashing === "argon2id" ? "warn" : "danger" },
    });
  }

  /* 3 · guess / crack */
  if (e.online && e.edgeStopped) {
    steps.push(skip("guess", "Password guessing", `${stoppedBy} stopped the campaign before it reached ${VICTIM}'s password check.`, { auth: "blocking" }));
  } else if (e.online) {
    let narr: string;
    let callout: SimStep["callout"];
    let stopRatio = 0;
    if (p.technique === "brute") {
      if (e.found) {
        narr = `After ${n(e.needed ?? 0)} guesses — ${fmtDuration(e.timeToFind ?? 0)} — "${pw.sample}" matches. Nothing limited how many times one account could be tried.`;
        callout = { node: "auth", text: `Match after ${n(e.needed ?? 0)} guesses`, tone: "danger" };
      } else if (p.lockout === "hard") {
        narr = `After ${LOCKOUT_HARD} wrong guesses the account locks until the helpdesk resets it. The attacker is out of guesses — but ${VICTIM} is now locked out too.`;
        callout = { node: "auth", text: "Account locked", tone: "warn" };
        stopRatio = 0.95;
      } else if (p.lockout === "smart" && (e.needed ?? 0) <= e.counters.launched) {
        narr = `After ${SMART_THRESHOLD} failures, attempts from unfamiliar devices and IPs get growing delays — about ${SMART_DAILY_CAP} guesses a day. ${pw.sample} sits ${n(e.needed ?? 0)} guesses deep: ~${Math.ceil((e.needed ?? 0) / SMART_DAILY_CAP)} days away. Her own laptop is unaffected.`;
        callout = { node: "auth", text: `Throttled: ~${SMART_DAILY_CAP} tries/day`, tone: "safe" };
        stopRatio = 0.9;
      } else {
        narr = `In 24 hours ${n(e.counters.onVictim)} guesses are checked. ${pw.sample === "20 random characters" ? "A random 20-character password" : `"${pw.sample}"`} sits ${n(pw.guesses)} guesses deep — at ${src.rate}/s that is ${fmtDuration(pw.guesses / src.rate)}.${p.lockout === "smart" ? ` Smart lockout also throttles the attempts to ~${SMART_DAILY_CAP} a day.` : ""}`;
        callout = { node: "auth", text: "No match", tone: "safe" };
        stopRatio = p.lockout === "smart" ? 0.9 : 0;
      }
    } else if (p.technique === "spray") {
      narr = e.found
        ? `"${SPRAY_PASSWORDS[0]}" works for ${VICTIM} on the first try. No account saw more than 3 attempts${p.lockout !== "off" ? `, so the ${p.lockout === "hard" ? LOCKOUT_HARD : SMART_THRESHOLD}-failure lockout never triggers` : ""}.`
        : policyChanged
          ? `None of the three sprayed passwords works: the breached-password blocklist forced ${VICTIM} off ${SPRAY_PASSWORDS[0]} months ago, and she chose a 4-word passphrase. Each account still saw only 3 attempts.`
          : `${VICTIM}'s password isn't one of the three sprayed. Each account sees only 3 failures — below any lockout threshold, so nothing notices.`;
      callout = { node: "auth", text: e.found ? `${SPRAY_PASSWORDS[0]} works` : "3 tries per account, no hit", tone: e.found ? "danger" : "safe" };
    } else {
      narr = e.found
        ? `${VICTIM}'s shoplist.example combo works: she reused "${pw.sample}".${p.policy && e.eff === "reused" ? " It passed the breached-password blocklist because this breach hasn't been published yet." : ""} One attempt per account trips no lockout.`
        : policyChanged
          ? `The leaked password is stale: the blocklist forced ${VICTIM} to replace ${SPRAY_PASSWORDS[0]} with a new passphrase. The combo fails.`
          : `Her shoplist.example password differs from her unique Northwind one. The combo fails — one failure, nothing to see.`;
      callout = { node: "auth", text: e.found ? "Leaked combo works" : "Combo fails", tone: e.found ? "danger" : "safe" };
    }
    steps.push({
      id: "guess",
      title: "Password guessing",
      tone: e.found ? "danger" : e.lockedOut ? "warn" : "safe",
      duration: 4200,
      narration: narr,
      insight:
        p.technique === "spray" || p.technique === "stuffing"
          ? "Lockout counts failures per account. Spraying and stuffing make one or three attempts per account, so lockout never fires."
          : e.lockedOut
            ? "Hard lockout turns every known username into a denial-of-service lever. NIST SP 800-63B caps consecutive failures (≤ 100) but favours throttling over permanent locks."
            : undefined,
      nodeStates: { ...base(), auth: e.found ? "vulnerable" : stopRatio > 0 ? "blocking" : "active", db: "active" },
      nodeNotes: { auth: `${n(e.counters.onVictim)} checked on j.rivera` },
      flows: [...attackFlows(3, { ratio: stopRatio }), { path: ["auth", "db"], kind: "normal", rate: 1.6 }, legit],
      callout,
    });
  } else {
    steps.push({
      id: "guess",
      title: "Offline cracking",
      tone: e.cracked ? "danger" : "safe",
      duration: 4200,
      narration:
        p.hashing === "plaintext"
          ? `There is nothing to crack. ${VICTIM}'s password — and every other user's — is readable immediately.`
          : e.cracked
            ? `At ~${n(HASHES[p.hashing].rate)} guesses per second, an 8-GPU rig reaches "${pw.sample}" in ${fmtDuration(e.crackTime)}.${p.hashing === "argon2id" ? " Slow hashing only helps passwords that aren't near the top of every wordlist." : ""}`
            : `At only ~${n(HASHES[p.hashing].rate)} guesses per second against Argon2id, this password needs ${fmtDuration(e.crackTime)}. The attacker's 30-day budget runs out first.`,
      insight:
        p.hashing === "argon2id" && e.cracked
          ? "Hashing and password policy are a pair: Argon2id makes each guess expensive, the blocklist makes sure the first guesses never hit."
          : p.hashing === "sha256"
            ? "General-purpose hashes are designed to be fast — exactly what a cracker wants. Password hashes must be deliberately slow and salted."
            : undefined,
      nodeStates: { ...base(), attacker: e.cracked ? "compromised" : "active", db: "compromised", auth: "idle" },
      nodeNotes: { attacker: p.hashing === "plaintext" ? "no cracking needed" : `${n(HASHES[p.hashing].rate)} guesses/s` },
      flows: [],
      callout: { node: "attacker", text: e.cracked ? (p.hashing === "plaintext" ? "Read directly" : `Cracked in ${fmtDuration(e.crackTime)}`) : e.crackTime > 3.15e13 ? "Out of reach (> 1M years)" : `ETA ${fmtDuration(e.crackTime)}`, tone: e.cracked ? "danger" : "safe" },
    });
  }

  /* 4 · second factor */
  if (!e.pwKnown) {
    steps.push(skip("mfa", "Second factor", "the attacker never had a working password, so there was nothing to log in with.", { auth: e.edgeStopped || e.lockedOut ? "blocking" : base().auth }));
  } else {
    const loginPath = distributed && e.online ? ["attacker", "b1", "auth"] : ["attacker", "auth"];
    const narr =
      e.mfaResult === "none"
        ? `${e.online ? "" : "The attacker tries the cracked password at the real sign-in page. "}The password is all the login asks for. The attacker is inside ${VICTIM}'s account — mail, files and payroll.`
        : e.mfaResult === "fatigue"
          ? `${e.online ? "" : "The attacker tries the cracked password at the real sign-in page. "}A push lands on her phone. The attacker repeats the login ${PUSH_PROMPTS} times after midnight; half-asleep, she taps Approve to make it stop.`
          : p.mfa === "totp"
            ? `${e.online ? "" : "The attacker tries the cracked password at the real sign-in page. "}The service asks for a 6-digit code from her authenticator app. The attacker has the password, not the phone — the sign-in fails.`
            : `${e.online ? "" : "The attacker tries the cracked password at the real sign-in page. "}The service requires her passkey, a private key that never leaves her device. A password alone is worthless — the sign-in fails.`;
    steps.push({
      id: "mfa",
      title: "Second factor",
      tone: e.takeover ? "danger" : "safe",
      duration: 4000,
      narration: narr,
      insight:
        e.mfaResult === "fatigue"
          ? "MITRE ATT&CK T1621 — MFA Request Generation. Use number matching, rate-limit prompts, or better, phishing-resistant passkeys."
          : p.mfa === "totp"
            ? "TOTP stops automated attacks cold. It can still be phished in real time by a proxy page — passkeys can't (see the Phishing lab)."
            : p.mfa === "passkey"
              ? "Passkeys (FIDO2/WebAuthn) are origin-bound and phishing-resistant, the strongest option in NIST SP 800-63B."
              : "Without MFA, a correct password is a correct login. Stolen, guessed or reused, it makes no difference.",
      nodeStates: {
        ...base(),
        auth: e.takeover ? "compromised" : "protected",
        user: e.mfaResult === "fatigue" ? "vulnerable" : "idle",
        db: e.online ? base().db : "compromised",
      },
      flows: [
        { path: loginPath, kind: "attack", rate: 2, ...(e.takeover ? {} : { stopAt: "auth", stopTone: "blocked" as const }) },
        ...(e.mfaResult === "fatigue" ? [{ path: ["auth", "user"], kind: "suspicious" as const, rate: 2.4 }, { path: ["user", "auth"], kind: "normal" as const, rate: 0.6 }] : []),
        ...(e.takeover ? [{ path: ["auth", "attacker"], kind: "attack" as const, rate: 1.6 }] : []),
      ],
      callout: {
        node: "auth",
        text: e.mfaResult === "none" ? "No second factor" : e.mfaResult === "fatigue" ? `Push #${PUSH_PROMPTS}: approved` : p.mfa === "totp" ? "TOTP code required ✗" : "Passkey required ✗",
        tone: e.takeover ? "danger" : "safe",
      },
    });
  }

  /* 5 · detection */
  const detNarr = !e.online
    ? `The SIEM can't see the cracking itself — it happens on the attacker's hardware.${e.pwKnown && !e.takeover ? " The failed MFA after a correct password is the first signal — security forces a reset." : e.takeover ? " The eventual sign-in from a new device looks routine." : ""} Once the leak is discovered, the only safe response is a forced reset for all 5,000 users.`
    : alerted
      ? `The SIEM raises ${detections.filter((d) => d.tone === "safe").length === 1 ? "an alert" : `${detections.filter((d) => d.tone === "safe").length} alerts`}: ${detections.filter((d) => d.tone === "safe").map((d) => d.label).join(", ")}.${e.mfaResult === "blocked" ? " A failed MFA right after a correct password means the password is known to an attacker." : ""}`
      : e.takeover
        ? `Nothing fires. ${p.botDetection || p.lockout !== "off" ? (p.technique === "brute" ? "The guesses came from clean residential IPs driving real browsers" : "The attempts looked like ordinary users, one or three per account") : "Without bot detection, lockout or MFA telemetry there is nothing to alert on"} — and a successful login from a new device is indistinguishable from someone on holiday.`
        : `Nothing fires. ${e.lockedOut ? "The only signal is a helpdesk call from a locked-out user." : "The attempts blend into normal background failures."}`;
  steps.push({
    id: "detect",
    title: "Detection & response",
    tone: e.takeover ? "danger" : alerted ? "safe" : "warn",
    duration: 3600,
    narration: detNarr,
    insight: e.online && !alerted ? "Credential attacks are noisy in aggregate: failure ratios, many usernames per IP, known-breached passwords. Alert on those patterns." : undefined,
    nodeStates: { ...base(), siem: alerted ? "active" : "idle", auth: e.takeover ? "compromised" : e.edgeStopped || e.lockedOut ? "blocking" : base().auth, db: e.online ? base().db : "compromised" },
    flows: [{ path: ["auth", "siem"], kind: alerted ? "suspicious" : "normal", rate: alerted ? 1.8 : 0.6 }, legit],
    callout: { node: "siem", text: alerted ? `${detections.filter((d) => d.tone === "safe").length} alert${detections.filter((d) => d.tone === "safe").length === 1 ? "" : "s"} raised` : "No alert", tone: alerted ? "safe" : "warn" },
  });

  /* 6 · outcome */
  const userNarr = e.takeover
    ? `When ${VICTIM} signs in the next morning, the attacker has already read her mail and set up a forwarding rule.`
    : e.lockedOut
      ? `${VICTIM} mistypes her password once, then gets it right — and is still refused. Her account stays locked until the helpdesk answers.`
      : `${VICTIM} mistypes her password once, then signs in normally from her own laptop.`;
  steps.push({
    id: "outcome",
    title: "Outcome",
    tone: e.takeover ? "danger" : e.lockedOut ? "warn" : "safe",
    duration: 4400,
    narration: `${userNarr} ${outcome.summary}`,
    nodeStates: {
      ...base(),
      user: e.takeover ? "compromised" : e.lockedOut ? "degraded" : "active",
      auth: e.takeover ? "compromised" : e.lockedOut ? "blocking" : "protected",
      siem: alerted ? "active" : "idle",
      db: e.online ? base().db : "compromised",
    },
    flows: [
      e.lockedOut ? { path: ["user", "auth"], kind: "normal", rate: 1.6, stopAt: "auth", stopTone: "dropped" } : { path: ["user", "auth"], kind: "normal", rate: 1.6 },
      ...(e.takeover ? [{ path: ["auth", "attacker"], kind: "attack" as const, rate: 1.4 }] : []),
    ],
    callout: { node: "user", text: e.takeover ? "Account lost" : e.lockedOut ? "Locked out" : "Signed in ✓", tone: e.takeover ? "danger" : e.lockedOut ? "warn" : "safe" },
  });

  return { steps, outcome, data: { p, e, detections, userOk } };
}

export { techName };
