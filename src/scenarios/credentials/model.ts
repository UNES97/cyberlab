/**
 * Deterministic model for the credential-attack lab. Numbers are rounded but
 * grounded in reality:
 *  - online guessing is bounded by request rate, per-IP rate limits, bot
 *    detection and per-account lockout;
 *  - offline cracking is bounded only by the attacker's hardware and the
 *    password-hashing algorithm (an 8-GPU rig does roughly 160 billion
 *    unsalted SHA-256 guesses/s, but only ~10,000 Argon2id / bcrypt-12 guesses/s);
 *  - "guesses needed" is the position of the password in a realistic
 *    attacker guessing order (wordlists first, then rules, then brute force).
 */
import type { Config } from "@/lib/sim/types";

export type Technique = "brute" | "spray" | "stuffing" | "offline";
export type Source = "single" | "botnet" | "stealth";
export type PasswordClass = "common" | "reused" | "strong";
/** What the victim's password effectively is once the password policy has applied. */
export type Effective = PasswordClass | "passphrase";
export type Lockout = "off" | "hard" | "smart";
export type Mfa = "none" | "push" | "totp" | "passkey";
export type Hashing = "plaintext" | "sha256" | "argon2id";

export const VICTIM = "j.rivera@northwind.test";
export const ACCOUNTS = 5000;
export const WINDOW_S = 86_400; // online attacks are judged over 24 h
export const CRACK_WINDOW_S = 30 * 86_400; // offline cracking: attacker has a month
export const WORDLIST = 10_000_000;
export const SPRAY_PASSWORDS = ["Spring2025!", "Northwind2025!", "Welcome123!"];
export const SPRAY_ATTEMPTS = ACCOUNTS * SPRAY_PASSWORDS.length;
export const COMBOS = 50_000;
export const RATE_LIMIT_PER_MIN = 20;
export const LOCKOUT_HARD = 5;
export const SMART_THRESHOLD = 10;
export const SMART_DAILY_CAP = 100;
export const PUSH_PROMPTS = 9;
export const ATTACKER_IP = "203.0.113.50";

export const SOURCES: Record<Source, { label: string; ips: number; perIpPerMin: number; rate: number }> = {
  single: { label: "One cloud server", ips: 1, perIpPerMin: 600, rate: 10 },
  botnet: { label: "Botnet · 2,000 hijacked routers", ips: 2000, perIpPerMin: 3, rate: 100 },
  stealth: { label: "20,000 residential proxies + real browsers", ips: 20_000, perIpPerMin: 0.1, rate: 33 },
};

export const PASSWORDS: Record<Effective, { label: string; sample: string; guesses: number; note: string }> = {
  common: { label: "Common", sample: "Spring2025!", guesses: 1_000, note: "Top of every wordlist" },
  reused: { label: "Reused", sample: "Harbor.Maple.87", guesses: 4e11, note: "Two words + digits, found by rule-based attacks" },
  passphrase: { label: "Passphrase", sample: "lantern-oyster-quill-tundra", guesses: 1.8e15, note: "4 random words (half of 7,776⁴)" },
  strong: { label: "Random 20", sample: "20 random characters", guesses: 1.45e39, note: "Password manager (half of 94²⁰)" },
};

export const HASHES: Record<Hashing, { label: string; rate: number; salted: boolean; stored: string }> = {
  plaintext: { label: "Plaintext", rate: Infinity, salted: false, stored: "Spring2025!" },
  sha256: { label: "SHA-256, unsalted", rate: 1.6e11, salted: false, stored: "5e8f3c…a91d" },
  argon2id: { label: "Argon2id (salted)", rate: 1e4, salted: true, stored: "$argon2id$v=19$m=19456,t=2,p=1$…" },
};

export interface CredParams {
  technique: Technique;
  source: Source;
  password: PasswordClass;
  policy: boolean;
  rateLimit: boolean;
  lockout: Lockout;
  mfa: Mfa;
  hashing: Hashing;
  botDetection: boolean;
}

export function params(c: Config): CredParams {
  return {
    technique: (c.technique as Technique) ?? "stuffing",
    source: (c.source as Source) ?? "botnet",
    password: (c.password as PasswordClass) ?? "reused",
    policy: !!c.policy,
    rateLimit: !!c.rateLimit,
    lockout: (c.lockout as Lockout) ?? "off",
    mfa: (c.mfa as Mfa) ?? "none",
    hashing: (c.hashing as Hashing) ?? "plaintext",
    botDetection: !!c.botDetection,
  };
}

/** Seconds to crack one account's stored password offline. */
export const crackSeconds = (eff: Effective, h: Hashing) => (h === "plaintext" ? 0 : PASSWORDS[eff].guesses / HASHES[h].rate);

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
export function fmtBig(n: number): string {
  if (!isFinite(n)) return "∞";
  if (n < 1e12) return Math.round(n).toLocaleString("en-US");
  const exp = Math.floor(Math.log10(n));
  const mant = n / 10 ** exp;
  return `${mant.toFixed(1)}×10${String(exp)
    .split("")
    .map((d) => SUP[Number(d)])
    .join("")}`;
}

export function fmtDuration(s: number): string {
  if (s <= 0) return "instant";
  if (s < 1) return "under 1 second";
  if (s < 90) return `${Math.round(s)} seconds`;
  if (s < 5400) return `${Math.round(s / 60)} minutes`;
  if (s < 2 * 86_400) return `${Math.round(s / 3600)} hours`;
  const days = s / 86_400;
  if (days < 365) return `${Math.round(days)} days`;
  const years = days / 365;
  if (years < 10) return `${years.toFixed(1)} years`;
  if (years < 1e6) return `${Math.round(years).toLocaleString("en-US")} years`;
  if (years < 1.4e10) return "millions of years";
  return "longer than the universe's age";
}

export interface Counters {
  /** Attempts the attacker sent in the window (until success for brute force). */
  launched: number;
  blockedRate: number;
  blockedBot: number;
  refusedLockout: number;
  /** Attempts that reached the password check. */
  verified: number;
  /** Attempts aimed at the victim's account that were actually checked. */
  onVictim: number;
}

export interface Evaluation {
  eff: Effective;
  online: boolean;
  campaign: number;
  counters: Counters;
  rateTrips: boolean;
  botBlocks: boolean;
  /** The campaign never reached the victim's account. */
  edgeStopped: boolean;
  victimInList: boolean;
  /** Guesses the attacker needs against this account (null = not on their list at all). */
  needed: number | null;
  /** Guesses the defenses allow against this account in the window. */
  allowed: number;
  found: boolean;
  timeToFind: number | null;
  lockedOut: boolean;
  smartEngaged: boolean;
  crackTime: number;
  cracked: boolean;
  pwKnown: boolean;
  mfaResult: "n/a" | "none" | "fatigue" | "blocked";
  takeover: boolean;
}

export function evaluate(p: CredParams): Evaluation {
  const eff: Effective = p.policy && p.password === "common" ? "passphrase" : p.password;
  const online = p.technique !== "offline";
  const src = SOURCES[p.source];
  const campaign = !online
    ? 0
    : p.technique === "brute"
      ? Math.min(WORDLIST, src.rate * WINDOW_S)
      : p.technique === "spray"
        ? SPRAY_ATTEMPTS
        : COMBOS;

  const rateTrips = online && p.rateLimit && p.source === "single";
  const botBlocks = online && p.botDetection && p.source !== "stealth";
  const passRate = rateTrips ? Math.min(campaign, RATE_LIMIT_PER_MIN) : campaign;
  const passBot = botBlocks ? 0 : passRate;
  const victimInList = p.technique === "stuffing" ? eff === "common" || eff === "reused" : p.technique === "spray" ? eff === "common" : true;

  const counters: Counters = { launched: campaign, blockedRate: campaign - passRate, blockedBot: passRate - passBot, refusedLockout: 0, verified: passBot, onVictim: 0 };
  let needed: number | null = null;
  let allowed = 0;
  let found = false;
  let timeToFind: number | null = null;
  let lockedOut = false;
  let smartEngaged = false;
  let edgeStopped = false;

  if (p.technique === "brute") {
    needed = PASSWORDS[eff].guesses;
    const lockCap = p.lockout === "hard" ? LOCKOUT_HARD : p.lockout === "smart" ? SMART_DAILY_CAP : Infinity;
    allowed = Math.min(passBot, lockCap);
    edgeStopped = passBot === 0;
    found = needed <= allowed;
    if (found) {
      counters.launched = needed;
      counters.blockedRate = 0;
      counters.blockedBot = 0;
      counters.verified = needed;
      counters.onVictim = needed;
      timeToFind = needed / src.rate;
    } else {
      counters.onVictim = allowed;
      counters.verified = allowed;
      counters.refusedLockout = passBot - allowed;
      lockedOut = p.lockout === "hard" && allowed >= LOCKOUT_HARD;
      smartEngaged = p.lockout === "smart" && allowed >= SMART_THRESHOLD;
    }
  } else if (online) {
    // Spraying and stuffing walk a list of accounts: the victim sits deep in it,
    // so the campaign only reaches her if it isn't stopped at the edge.
    const reached = passBot >= campaign;
    edgeStopped = !reached;
    const perAccount = p.technique === "spray" ? SPRAY_PASSWORDS.length : 1;
    allowed = reached ? perAccount : 0;
    needed = victimInList ? 1 : null;
    found = reached && victimInList;
    counters.onVictim = reached ? (found ? 1 : perAccount) : 0;
    timeToFind = found ? campaign / src.rate : null;
  }

  const crackTime = crackSeconds(eff, p.hashing);
  const cracked = !online && crackTime <= CRACK_WINDOW_S;
  const pwKnown = online ? found : cracked;
  const mfaResult: Evaluation["mfaResult"] = !pwKnown ? "n/a" : p.mfa === "none" ? "none" : p.mfa === "push" ? "fatigue" : "blocked";
  const takeover = mfaResult === "none" || mfaResult === "fatigue";

  return { eff, online, campaign, counters, rateTrips, botBlocks, edgeStopped, victimInList, needed, allowed, found, timeToFind, lockedOut, smartEngaged, crackTime, cracked, pwKnown, mfaResult, takeover };
}
