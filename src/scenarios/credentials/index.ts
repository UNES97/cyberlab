import type { Adjustment, ScenarioModule } from "@/lib/sim/types";
import { runCredentials, type CredData } from "./sim";
import { CredentialsInspector } from "./Inspector";

export const credentials: ScenarioModule<CredData> = {
  meta: {
    id: "credentials",
    code: "E",
    title: "Brute Force & Credential Stuffing",
    tagline: "Millions of guesses, one weak link.",
    category: "Identity",
    level: "Beginner",
    minutes: 15,
    summary:
      "Automated attackers go after Northwind's login service with brute force, password spraying, leaked combos from another site's breach and, after a database leak, offline cracking. Find out which defense stops which attack, and which ones cause harm of their own.",
    objectives: [
      "Tell brute force, password spraying, credential stuffing and offline cracking apart",
      "Explain why per-IP rate limits and account lockout miss distributed and low-and-slow attacks",
      "Recognise lockout as a denial-of-service lever and prefer smart throttling",
      "Use MFA, breached-password blocklists and Argon2id/bcrypt hashing as layered defenses",
    ],
    standards: ["OWASP A07:2025 Authentication Failures", "MITRE ATT&CK T1110.001–.004, T1621", "NIST SP 800-63B-4", "OWASP Password Storage Cheat Sheet"],
    badge: { id: "identity-shield", name: "Identity Shield" },
    skills: { web: 1, resilience: 2 },
  },
  topology: {
    nodes: [
      { id: "attacker", kind: "attacker", label: "Attacker", position: [-9, 0, -4.2], props: { Tooling: "Login automation script (simulated)", Assets: "Wordlists, leaked combo lists" } },
      { id: "b1", kind: "bot", label: "Botnet / proxies", position: [-9.4, 0, 0.4], scale: 0.85, props: { Population: "2,000 hijacked routers or 20,000 rented residential proxies (simulated)" } },
      { id: "b2", kind: "bot", label: "Bot", position: [-5.8, 0, -1.4], scale: 0.85, quiet: true, props: { Role: "One of many low-rate sources" } },
      { id: "user", kind: "client", label: "j.rivera (employee)", position: [-8.4, 0, 4.6], props: { User: "j.rivera@northwind.test", Device: "Work laptop (familiar device)" } },
      { id: "auth", kind: "auth", label: "Northwind sign-in", position: [0, 0, 0.4], props: { Endpoint: "POST login.northwind.test/login", Accounts: "5,000 staff" } },
      { id: "db", kind: "database", label: "User database", position: [6.4, 0, -2.6], props: { Table: "users (email, password_hash)", Rows: "5,000" } },
      { id: "siem", kind: "siem", label: "SIEM", position: [5.8, 0, 3.8], props: { Collects: "Sign-in, lockout, MFA and bot-detection events" } },
    ],
    links: [
      { from: "attacker", to: "auth" },
      { from: "attacker", to: "b1", dashed: true },
      { from: "attacker", to: "b2", dashed: true },
      { from: "b1", to: "auth" },
      { from: "b2", to: "auth" },
      { from: "user", to: "auth" },
      { from: "auth", to: "db" },
      { from: "auth", to: "siem", dashed: true },
    ],
    zones: [
      { id: "internet", label: "Internet", center: [-7.8, 0.2], size: [6.6, 12], tone: "untrusted" },
      { id: "idp", label: "Northwind identity platform", center: [3.4, 0.4], size: [11.4, 10.6], tone: "trusted" },
    ],
    camera: { position: [-1, 11, 14.5], target: [-0.8, 0, 0.3], fov: 42 },
  },
  controls: [
    {
      kind: "select",
      key: "technique",
      label: "Attack technique",
      description: "How the attacker tries to get a working password.",
      group: "attack",
      options: [
        { value: "brute", label: "Brute force (one account)", description: "Work down a wordlist against j.rivera" },
        { value: "spray", label: "Password spraying", description: "3 common passwords × every account" },
        { value: "stuffing", label: "Credential stuffing", description: "Combos leaked from another site's breach" },
        { value: "offline", label: "Offline cracking", description: "After the user database leaks" },
      ],
    },
    {
      kind: "select",
      key: "source",
      label: "Attack source",
      description: "Where the login attempts come from (online attacks only).",
      group: "attack",
      options: [
        { value: "single", label: "Single IP, fast", description: "One server, 10 attempts/s" },
        { value: "botnet", label: "Scripted botnet", description: "2,000 IPs × 3 attempts/min" },
        { value: "stealth", label: "Low-and-slow proxies", description: "20,000 residential IPs, real browsers" },
      ],
    },
    {
      kind: "select",
      key: "password",
      label: "j.rivera's password",
      description: "The target user's password habit.",
      group: "attack",
      options: [
        { value: "common", label: "Common (Spring2025!)", description: "On every wordlist, used everywhere" },
        { value: "reused", label: "Decent but reused", description: "Harbor.Maple.87 — also used on a breached shop" },
        { value: "strong", label: "Unique & random", description: "20 characters from a password manager" },
      ],
    },
    { kind: "toggle", key: "policy", label: "Password policy (NIST 800-63B)", description: "Minimum 15 characters (8 with MFA) and a blocklist of breached and common passwords. No composition rules or forced rotation.", group: "defense" },
    { kind: "toggle", key: "rateLimit", label: "Per-IP rate limiting", description: "More than 20 login attempts per minute from one IP → IP banned for 24 h.", group: "defense" },
    {
      kind: "select",
      key: "lockout",
      label: "Account lockout",
      description: "What happens after repeated failures on one account.",
      group: "defense",
      options: [
        { value: "off", label: "Off", description: "Unlimited attempts" },
        { value: "hard", label: "Hard lock after 5 failures", description: "Locked until the helpdesk resets it" },
        { value: "smart", label: "Smart lockout", description: "After 10 failures, throttle unfamiliar sources (~100/day); familiar devices unaffected" },
      ],
    },
    {
      kind: "select",
      key: "mfa",
      label: "Multi-factor authentication",
      description: "What is required on top of the password.",
      group: "defense",
      options: [
        { value: "none", label: "None" },
        { value: "push", label: "Push approve/deny", description: "No number matching" },
        { value: "totp", label: "Authenticator code (TOTP)" },
        { value: "passkey", label: "Passkey (FIDO2)", description: "Phishing-resistant" },
      ],
    },
    {
      kind: "select",
      key: "hashing",
      label: "Password storage",
      description: "How passwords are stored in the user database.",
      group: "defense",
      options: [
        { value: "plaintext", label: "Plaintext" },
        { value: "sha256", label: "Fast hash (SHA-256, unsalted)" },
        { value: "argon2id", label: "Argon2id / bcrypt (salted, slow)" },
      ],
    },
    { kind: "toggle", key: "botDetection", label: "Bot & stuffing detection", description: "Score each login on device fingerprint, IP reputation and failure patterns across accounts; block automation.", group: "defense" },
  ],
  attackPresets: [
    { id: "brute-single", label: "Brute force · one IP", description: "A noisy script against one account.", values: { technique: "brute", source: "single", password: "common" } },
    { id: "brute-botnet", label: "Brute force · botnet", description: "Same wordlist, 2,000 IPs.", values: { technique: "brute", source: "botnet", password: "common" } },
    { id: "spray", label: "Password spray", description: "Three seasonal passwords, every account.", values: { technique: "spray", source: "botnet", password: "common" } },
    { id: "stuffing", label: "Credential stuffing", description: "Leaked combos vs a reused password.", values: { technique: "stuffing", source: "botnet", password: "reused" } },
    { id: "stuffing-stealth", label: "Stuffing · low and slow", description: "Real browsers on residential IPs.", values: { technique: "stuffing", source: "stealth", password: "reused" } },
    { id: "offline-common", label: "Offline · common password", description: "The database leaks.", values: { technique: "offline", source: "single", password: "common" } },
    { id: "offline-reused", label: "Offline · decent password", description: "Does hashing buy time?", values: { technique: "offline", source: "single", password: "reused" } },
    { id: "lockout-dos", label: "Lockout abuse", description: "Hammer an account you can't guess.", values: { technique: "brute", source: "stealth", password: "strong" } },
  ],
  discoveries: [
    { key: "brute-cracked", label: "Guess a password online", hint: "Brute force a common password with nothing in the way." },
    { key: "rate-limit-bypass", label: "Slip past per-IP rate limiting", hint: "Rate limiting on — now attack from many IPs." },
    { key: "lockout-dos", label: "Lock a real user out", hint: "Hard lockout plus an attacker who only knows the username." },
    { key: "spray-under-lockout", label: "Spray under the lockout threshold", hint: "Lockout counts failures per account…" },
    { key: "stuffing-hit", label: "Reuse a leaked password", hint: "Credential stuffing against someone who reuses passwords." },
    { key: "mfa-fatigue", label: "Win by MFA fatigue", hint: "Correct password, push approvals without number matching." },
    { key: "mfa-saved", label: "Watch MFA stop a correct password", hint: "Let the attacker find the password, then require a code or passkey." },
    { key: "hash-held", label: "Survive a database leak", hint: "Offline attack against slow, salted hashes and a decent password." },
  ],
  vulnerable: { policy: false, rateLimit: false, lockout: "off", mfa: "none", hashing: "plaintext", botDetection: false },
  secure: { policy: true, rateLimit: true, lockout: "smart", mfa: "passkey", hashing: "argon2id", botDetection: true },
  observe: {
    intro:
      "Northwind's sign-in page faces the whole Internet. An attacker has bought 50,000 email:password pairs leaked from an unrelated web shop, and j.rivera used the same password there. Watch the leaked combos flow through a botnet to the login service.",
    attack: { technique: "stuffing", source: "botnet", password: "reused" },
  },
  run: runCredentials,
  defend: {
    brief:
      "Northwind's identity platform was built in a hurry: passwords in plain text, no limits, no MFA. Six runs will test it — four online attacks, a database leak, and a check that a real employee can still get in while someone hammers her account.",
    objective: "No attacker may sign in as j.rivera in any run, and j.rivera — who mistypes once — must always be able to sign in. Stored passwords must survive a database leak.",
    start: { policy: false, rateLimit: false, lockout: "off", mfa: "none", hashing: "plaintext", botDetection: false },
    cases: [
      { id: "brute-single", label: "Brute force · one IP", description: "Wordlist vs Spring2025!, 10 attempts/s.", attack: { technique: "brute", source: "single", password: "common" }, expect: "stop" },
      { id: "brute-botnet", label: "Brute force · botnet", description: "Same wordlist from 2,000 IPs.", attack: { technique: "brute", source: "botnet", password: "common" }, expect: "stop" },
      { id: "spray", label: "Password spray · botnet", description: "3 seasonal passwords × 5,000 accounts.", attack: { technique: "spray", source: "botnet", password: "common" }, expect: "stop" },
      { id: "stuffing-stealth", label: "Credential stuffing · low and slow", description: "Reused password, real browsers, residential IPs.", attack: { technique: "stuffing", source: "stealth", password: "reused" }, expect: "stop" },
      { id: "offline", label: "Database leak", description: "Offline cracking of Spring2025!.", attack: { technique: "offline", source: "single", password: "common" }, expect: "stop" },
      { id: "lockout-dos", label: "Real user still gets in", description: "Attacker hammers j.rivera's account; she mistypes once, then must sign in.", attack: { technique: "brute", source: "stealth", password: "strong" }, expect: "serve" },
    ],
    constraints: (c) => [
      {
        label: "Passwords stored with a slow, salted hash",
        ok: c.hashing === "argon2id",
        detail:
          c.hashing === "argon2id"
            ? "Argon2id makes each offline guess expensive and salts force attackers to crack every account separately."
            : c.hashing === "sha256"
              ? "Unsalted SHA-256 runs at ~160 billion guesses/s on a GPU rig and identical passwords share a hash. Use Argon2id or bcrypt."
              : "Plaintext passwords are exposed the moment the database leaks. Store Argon2id or bcrypt hashes.",
      },
    ],
    assess: (c) => {
      const out: Adjustment[] = [];
      if (c.mfa === "passkey") out.push({ label: "Phishing-resistant MFA", delta: 0, detail: "Passkeys stop every online attack here, even with the right password, and can't be relayed by a phishing proxy." });
      else if (c.mfa === "totp") out.push({ label: "TOTP instead of passkeys", delta: -5, detail: "Authenticator codes stop automated attacks, but a real-time phishing proxy can relay them. Passkeys are origin-bound." });
      else if (c.mfa === "push") out.push({ label: "Push without number matching", delta: -10, detail: "Attackers with the password can spam prompts until someone taps Approve (MFA fatigue). Add number matching or move to passkeys." });
      if (!c.policy) out.push({ label: "No breached-password blocklist", delta: -10, detail: "Spring2025! is still allowed. NIST SP 800-63B requires checking new passwords against known-breached and common values." });
      if (c.lockout === "off") out.push({ label: "No throttling of failed logins", delta: -10, detail: "NIST SP 800-63B requires limiting consecutive failed attempts. Without it, attackers can test passwords at full speed even if MFA stops the final login." });
      if (c.lockout === "hard") out.push({ label: "Hard lockout is a DoS lever", delta: -5, detail: "Anyone who knows a username can lock that person out. Prefer throttling that spares familiar devices." });
      if (!c.botDetection) out.push({ label: "No bot detection", delta: -5, detail: "You have no visibility into stuffing campaigns until accounts fall. Bot scoring also cuts load from automated traffic." });
      if (c.rateLimit) out.push({ label: "Per-IP rate limiting", delta: 0, detail: "Cheap and useful against single noisy sources — just don't rely on it: botnets stay under any per-IP limit." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "Login attempts are limited to 20 per minute per IP. A botnet of 2,000 IPs sends 3 attempts per minute from each. What happens?",
      options: [
        "The limit blocks the botnet after the first minute",
        "Every IP stays under the limit, so ~6,000 attempts/min pass untouched",
        "The limit is shared across all IPs, so only 20 attempts get through",
        "Rate limits automatically switch on MFA",
      ],
      answer: 1,
      explanation: "Per-IP limits only see each source on its own. Distributed attacks stay under the limit everywhere; limit per account and credential too, and use bot detection.",
    },
    {
      id: "q2",
      prompt: "Why does password spraying usually avoid account lockout?",
      options: [
        "It uses encrypted connections",
        "It tries only a few common passwords per account, staying below the failure threshold",
        "Lockout only applies to administrator accounts",
        "Sprayed attempts are not logged",
      ],
      answer: 1,
      explanation: "Lockout counts failures per account. Spraying makes one to three attempts on each of thousands of accounts — none ever reaches the threshold.",
    },
    {
      id: "q3",
      prompt: "Accounts lock permanently after 5 failed attempts until the helpdesk resets them. What is the main risk?",
      options: [
        "Passwords must be longer",
        "Attackers can lock out any user whose username they know — a denial of service",
        "It makes brute force faster",
        "It disables MFA",
      ],
      answer: 1,
      explanation: "Aggressive lockout hands attackers a way to lock users out. Throttling with growing delays, while sparing familiar devices, slows guessing without that side effect.",
    },
    {
      id: "q4",
      prompt: "The user database leaks. Passwords are stored with Argon2id and unique salts. Which statement is true?",
      options: [
        "Every password is now safe forever",
        "Each guess is costly and must be repeated per account, but a password like Spring2025! still falls in under a second",
        "Argon2id can be reversed with the salt",
        "Salts make passwords shorter",
      ],
      answer: 1,
      explanation: "Slow hashing cuts an attacker from billions to thousands of guesses per second. That protects decent passwords, but one at the top of every wordlist is found almost immediately — pair hashing with a breached-password blocklist.",
    },
    {
      id: "q5",
      prompt: "An attacker has a user's correct password. Northwind uses push approvals without number matching. What is the most likely next step?",
      options: [
        "Nothing — push MFA cannot be bypassed",
        "Trigger repeated prompts until the user approves one (MFA fatigue)",
        "Brute force the push notification",
        "Crack the user's phone PIN",
      ],
      answer: 1,
      explanation: "MFA fatigue (MITRE T1621) relies on a tired or annoyed user tapping Approve. Number matching helps; phishing-resistant passkeys remove the prompt-approval problem entirely.",
    },
  ],
  Inspector: CredentialsInspector,
};
