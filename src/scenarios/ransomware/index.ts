import type { Adjustment, Config, ScenarioModule } from "@/lib/sim/types";
import { runRansomware, type RansomwareData } from "./sim";
import { RansomwareInspector } from "./Inspector";

const SECURE: Config = {
  email: "macros",
  remoteAccess: "mfa",
  patching: true,
  leastPrivilege: true,
  segmentation: true,
  edr: "isolate",
  egress: true,
  backups: "immutable",
  irPlan: true,
};

const VULNERABLE: Config = {
  email: "none",
  remoteAccess: "password",
  patching: false,
  leastPrivilege: false,
  segmentation: false,
  edr: "off",
  egress: false,
  backups: "online",
  irPlan: false,
};

export const ransomware: ScenarioModule<RansomwareData> = {
  meta: {
    id: "ransomware",
    code: "J",
    title: "Ransomware",
    tagline: "Steal it, lock it, then send the invoice.",
    category: "Incident response",
    level: "Expert",
    minutes: 30,
    summary:
      "A fully simulated intrusion at the fictional company Northwind. Follow the kill chain from a phishing macro, a guessed RDP password or an unpatched VPN appliance to domain admin, data theft and encryption of a virtual file system — then build defenses that keep the business recoverable.",
    objectives: [
      "Map a human-operated ransomware attack onto the kill chain, from initial access to impact",
      "Match entry controls to entry vectors: macro blocking, MFA and patching each close a different door",
      "Explain how least privilege and segmentation limit lateral movement and blast radius",
      "Understand why online backups fail, and why immutable backups still don't stop double extortion",
      "Use EDR containment, egress controls and an incident response plan to stay recoverable",
    ],
    standards: [
      "MITRE ATT&CK T1566 Phishing",
      "MITRE ATT&CK T1133 External Remote Services",
      "MITRE ATT&CK T1021 Remote Services",
      "MITRE ATT&CK T1486 Data Encrypted for Impact",
      "MITRE ATT&CK T1490 Inhibit System Recovery",
      "NIST CSF 2.0 (Protect · Detect · Respond · Recover)",
      "CISA #StopRansomware Guide",
    ],
    badge: { id: "incident-responder", name: "Incident Responder" },
    skills: { resilience: 3, network: 1 },
  },
  topology: {
    nodes: [
      { id: "attacker", kind: "attacker", label: "Ransomware crew", position: [-9.4, 0, -1.8], props: { Group: "“Grey Lantern” (fictional)", Model: "Ransomware-as-a-service affiliate", Goal: "Steal data, encrypt, extort" } },
      {
        id: "edge",
        kind: "firewall",
        label: "Edge gateway",
        position: [-5.4, 0, 0.6],
        props: { "Remote access": "SSL VPN + RD Gateway", Email: "Inbound mail filtering", Egress: "Outbound firewall / DLP (when enabled)" },
      },
      { id: "ws", kind: "client", label: "WS-FIN-07 · Dana", position: [-1.8, 0, 2.8], props: { User: "dana.ortiz@northwind.test (Finance)", "Mapped drive": "F: → \\\\fs01\\Finance", Files: "240 documents (virtual)" } },
      { id: "dc", kind: "auth", label: "Domain controller", position: [2.6, 0, -3.2], props: { Host: "dc01.northwind.test", Role: "Active Directory (simulated)" } },
      { id: "fs", kind: "server", label: "File server fs01", position: [3.0, 0, 2.0], props: { Shares: "Finance, HR, Projects", Files: "4,180 (virtual)" } },
      { id: "db", kind: "database", label: "CRM database db01", position: [7.2, 0, 3.8], props: { Records: "48,200 fictional customers", Engine: "Simulated SQL server" } },
      { id: "backup", kind: "backup", label: "Backup vault", position: [8.4, 0, -0.8], props: { Schedule: "Nightly 01:00", Retention: "14 restore points" } },
      { id: "siem", kind: "siem", label: "EDR / SIEM", position: [6.0, 0, -4.4], props: { Telemetry: "Endpoint + server agents", "On call": "Depends on IR plan" } },
    ],
    links: [
      { from: "attacker", to: "edge" },
      { from: "edge", to: "ws" },
      { from: "ws", to: "dc" },
      { from: "ws", to: "fs" },
      { from: "dc", to: "fs" },
      { from: "fs", to: "db" },
      { from: "fs", to: "backup" },
      { from: "db", to: "backup" },
      { from: "ws", to: "siem", dashed: true },
      { from: "fs", to: "siem", dashed: true },
    ],
    zones: [
      { id: "office", label: "Office network", center: [-2.6, 0.6], size: [6.8, 9.6], tone: "neutral" },
      { id: "servers", label: "Server network", center: [5.6, -0.2], size: [8.6, 11.4], tone: "trusted" },
    ],
    camera: { position: [-0.5, 11.5, 14.5], target: [0, 0, 0.2], fov: 42 },
  },
  controls: [
    {
      kind: "select",
      key: "vector",
      label: "Initial access vector",
      description: "How the crew gets its first foothold.",
      group: "attack",
      options: [
        { value: "phishing", label: "Phishing · macro document", description: "“Invoice” Word file that asks to enable content" },
        { value: "rdp", label: "Exposed RDP · weak password", description: "Password spraying the RD Gateway" },
        { value: "vpn", label: "Unpatched VPN appliance", description: "Pre-authentication flaw (fictional)" },
        { value: "broker", label: "Assume breach · access broker", description: "Foothold bought from an infostealer log" },
        { value: "none", label: "No attack · normal business", description: "Staff open documents and work remotely" },
      ],
    },
    {
      kind: "select",
      key: "tempo",
      label: "Attacker tempo",
      description: "How long the crew dwells before detonating.",
      group: "attack",
      options: [
        { value: "patient", label: "Patient (9 days)", description: "Maps the network, steals everything it can read" },
        { value: "rapid", label: "Smash-and-grab (5 h)", description: "Quick Finance grab, then encrypt" },
      ],
    },
    {
      kind: "select",
      key: "email",
      label: "Email attachment controls",
      description: "What happens to Office documents arriving from the Internet.",
      group: "defense",
      options: [
        { value: "none", label: "Allow everything", description: "Users may enable macros" },
        { value: "macros", label: "Block Internet macros", description: "Mark-of-the-Web policy + attachment sandbox" },
        { value: "strip", label: "Strip all Office attachments", description: "Blocks every document — including real invoices" },
      ],
    },
    {
      kind: "select",
      key: "remoteAccess",
      label: "Remote access (VPN + RD Gateway)",
      description: "How remote staff sign in.",
      group: "defense",
      options: [
        { value: "password", label: "Password only" },
        { value: "mfa", label: "MFA required", description: "A guessed password is not enough" },
        { value: "off", label: "Disabled", description: "No remote work at all" },
      ],
    },
    { kind: "toggle", key: "patching", label: "Patch edge devices fast", description: "Critical VPN/gateway fixes applied within 48 h of the advisory.", group: "defense" },
    { kind: "toggle", key: "leastPrivilege", label: "Least privilege (tiered admins)", description: "Admins never sign in to workstations with domain-admin accounts; unique local admin passwords.", group: "defense" },
    { kind: "toggle", key: "segmentation", label: "Network segmentation", description: "Admin protocols (RDP, remote services) to servers only from a hardened jump host. File sharing stays open.", group: "defense" },
    {
      kind: "select",
      key: "edr",
      label: "EDR on endpoints & servers",
      description: "Detects mass-encryption behaviour.",
      group: "defense",
      options: [
        { value: "off", label: "None" },
        { value: "alert", label: "Alert only", description: "A human must isolate the host" },
        { value: "isolate", label: "Auto-isolate", description: "Kills the process and isolates the host" },
      ],
    },
    { kind: "toggle", key: "egress", label: "Egress filtering + DLP", description: "Outbound traffic only to sanctioned destinations; alert on bulk uploads.", group: "defense" },
    {
      kind: "select",
      key: "backups",
      label: "Backups",
      description: "Where restore points live and who can delete them.",
      group: "defense",
      options: [
        { value: "none", label: "None" },
        { value: "online", label: "Online (domain-joined)", description: "Managed with domain credentials" },
        { value: "immutable", label: "Offline / immutable", description: "Separate credentials, retention lock" },
      ],
    },
    { kind: "toggle", key: "irPlan", label: "Incident response plan", description: "On-call rota, pre-approved isolation, rehearsed restores.", group: "defense" },
  ],
  attackPresets: [
    { id: "phishing", label: "Phishing macro", description: "Finance opens an “invoice”; patient crew.", values: { vector: "phishing", tempo: "patient" } },
    { id: "rdp", label: "Weak RDP password", description: "Sprayed password, smash-and-grab.", values: { vector: "rdp", tempo: "rapid" } },
    { id: "vpn", label: "Unpatched VPN", description: "Pre-auth exploit on the edge appliance.", values: { vector: "vpn", tempo: "patient" } },
    { id: "broker", label: "Assume breach", description: "Foothold bought from an access broker.", values: { vector: "broker", tempo: "patient" } },
    { id: "smash", label: "Smash-and-grab phishing", description: "Hours, not days, from click to ransom note.", values: { vector: "phishing", tempo: "rapid" } },
    { id: "normal", label: "Normal business day", description: "No attacker — can staff still work?", values: { vector: "none", tempo: "patient" } },
  ],
  discoveries: [
    { key: "door-closed", label: "Stop the attack at the door", hint: "Match the entry control to the entry vector." },
    { key: "mfa-vs-cve", label: "Find what MFA can't stop", hint: "Some flaws never ask for a password." },
    { key: "no-domain-admin", label: "Deny the attacker domain admin", hint: "Where do your admins sign in?" },
    { key: "segmentation-wall", label: "Keep stolen admin creds off the servers", hint: "A credential needs a network path." },
    { key: "backup-trap", label: "Watch online backups get deleted", hint: "Backups managed with domain credentials…" },
    { key: "immutable-recovery", label: "Recover a domain-wide incident", hint: "Keep a copy the attacker can't touch." },
    { key: "double-extortion", label: "Restore everything — and still get extorted", hint: "Backups don't un-leak data." },
    { key: "edr-contain", label: "Contain encryption automatically", hint: "Let EDR act without waiting for a human." },
  ],
  vulnerable: VULNERABLE,
  secure: SECURE,
  observe: {
    intro:
      "Northwind's Finance team receives an email that looks like a supplier invoice. Follow a fully simulated ransomware crew from one click to a domain-wide ransom note — and watch Northwind's virtual files change state at every stage.",
    attack: { vector: "phishing", tempo: "patient" },
  },
  run: runRansomware,
  defend: {
    brief:
      "Northwind's insurer wants proof it can survive ransomware. You inherit a flat network, password-only remote access, no EDR and backups managed with domain credentials. Five runs will test you — including one where the attacker buys a foothold no perimeter control can stop.",
    objective: "Keep Northwind recoverable within 24 hours with no data leaked, for every entry vector — while staff keep opening documents and working remotely.",
    start: VULNERABLE,
    cases: [
      { id: "normal", label: "Normal business day", description: "Staff open emailed invoices and work remotely.", attack: { vector: "none", tempo: "patient" }, expect: "serve" },
      { id: "phishing", label: "Phishing macro", description: "“Invoice” document with a macro; patient crew.", attack: { vector: "phishing", tempo: "patient" }, expect: "stop" },
      { id: "rdp", label: "Weak RDP password", description: "Password spray, smash-and-grab.", attack: { vector: "rdp", tempo: "rapid" }, expect: "stop" },
      { id: "vpn", label: "Unpatched VPN appliance", description: "Pre-authentication exploit; patient crew.", attack: { vector: "vpn", tempo: "patient" }, expect: "stop" },
      { id: "broker", label: "Assume breach", description: "Foothold bought from a broker — only inner layers help.", attack: { vector: "broker", tempo: "patient" }, expect: "stop" },
    ],
    assess: (c, results) => {
      const out: Adjustment[] = [];
      const broker = results.find((r) => r.case.id === "broker")?.run.data as RansomwareData | undefined;

      if (c.backups === "immutable") out.push({ label: "Immutable backups", delta: 0, detail: "Restore points the attacker cannot delete, even with domain admin. This is what makes every other failure survivable." });
      else if (c.backups === "online")
        out.push({
          label: "Backups one credential away from deletion",
          delta: -15,
          detail: broker?.backupState === "destroyed"
            ? "The attacker deleted the online restore points with stolen domain credentials. Use offline or immutable copies with separate credentials."
            : "Online backups survived only because the attacker never reached the server network. One cached admin login and they're gone.",
        });
      else out.push({ label: "No backups", delta: -20, detail: "Without backups, any encrypted file is lost for good." });

      if (c.edr === "isolate") out.push({ label: "Automatic containment", delta: 0, detail: "EDR isolates encrypting hosts within a minute, keeping the blast radius to a few dozen files." });
      else if (c.edr === "alert") out.push({ label: "Human-speed containment", delta: c.irPlan ? -5 : -10, detail: c.irPlan ? "The on-call responder isolates hosts in about half an hour — after ~40% of targets are locked. Auto-isolation acts in seconds." : "An alert at 02:00 on a Saturday that nobody reads until Monday contains nothing." });
      else out.push({ label: "No EDR", delta: -10, detail: "Nothing detects mass encryption, so it runs to completion on every host it reaches." });

      if (!c.leastPrivilege) out.push({ label: "Domain-admin credentials on workstations", delta: -10, detail: "An admin who signs in to a user's PC leaves a credential the attacker can dump. Use tiered admin accounts and unique local admin passwords." });
      if (!c.segmentation) out.push({ label: "Flat network", delta: -10, detail: "Admin protocols from any workstation to any server: one stolen admin credential reaches everything. Force admin traffic through a jump host." });
      if (!c.egress) out.push({ label: "No egress control", delta: -10, detail: "Stolen data leaves freely — double extortion works even when every file is restored." });
      if (!c.irPlan) out.push({ label: "No incident response plan", delta: -5, detail: "Hours are lost deciding who may isolate servers and in what order to restore. Write it down and rehearse it." });

      if (c.email === "none") out.push({ label: "Macros from the Internet allowed", delta: -10, detail: "The most common ransomware entry point stays open. Block macros in files that came from the Internet." });
      if (c.email === "strip") out.push({ label: "All attachments stripped", delta: -10, detail: "Stops the lure and the invoices alike. Macro blocking stops the attack without stopping Finance." });
      if (c.remoteAccess === "password") out.push({ label: "Password-only remote access", delta: -10, detail: "A sprayed password is a full login. Require MFA — ideally phishing-resistant — on every remote access path." });
      if (c.remoteAccess === "off") out.push({ label: "Remote access disabled", delta: -10, detail: "Safe, but nobody can work from home. MFA plus patching keeps the door open for staff only." });
      if (!c.patching && c.remoteAccess !== "off") out.push({ label: "Unpatched VPN appliance", delta: -10, detail: "Pre-authentication flaws ignore MFA. Patch Internet-facing devices within days, starting with known-exploited vulnerabilities." });
      return out;
    },
  },
  quiz: [
    {
      id: "q1",
      prompt: "Northwind had nightly backups, yet after the attack every restore point was gone. What is the most likely reason?",
      options: [
        "Backups are always encrypted by default",
        "The backups were online and managed with domain credentials the attacker had stolen",
        "Ransomware spreads through backup files automatically",
        "Backups only protect databases, not file shares",
      ],
      answer: 1,
      explanation: "Crews deliberately hunt backups (T1490). If the same domain credentials can delete them, they will. Keep offline or immutable copies with separate credentials — the 3-2-1 rule.",
    },
    {
      id: "q2",
      prompt: "The VPN requires MFA, but the attacker still got in through the VPN appliance. How?",
      options: [
        "MFA codes can be guessed in a few tries",
        "The attacker exploited a pre-authentication flaw, so no login — and no MFA prompt — was involved",
        "VPNs disable MFA at night",
        "MFA only protects email",
      ],
      answer: 1,
      explanation: "MFA protects the login. A vulnerability that runs code before authentication bypasses it entirely; only patching (or taking the device offline) closes it.",
    },
    {
      id: "q3",
      prompt: "Immutable backups restored every file within hours. Why can this still be a serious incident?",
      options: [
        "Restored files are always corrupted",
        "Data was exfiltrated before encryption, and the attacker can publish it (double extortion)",
        "Immutable backups must be paid for per restore",
        "The ransomware stays inside the restored files",
      ],
      answer: 1,
      explanation: "Most ransomware crews steal data first. Backups fix availability, not confidentiality — egress filtering, DLP and limiting what any one identity can read address the leak.",
    },
    {
      id: "q4",
      prompt: "Encryption starts at 02:00 on a Saturday. Which EDR setting limits the damage most?",
      options: [
        "Alert-only, with the alert emailed to the IT mailbox",
        "Weekly full-disk scans",
        "Automatic isolation of hosts showing mass-encryption behaviour",
        "Signature updates once a day",
      ],
      answer: 2,
      explanation: "Ransomware can lock thousands of files in minutes. Automatic containment acts in seconds; an alert only helps if someone is on call and empowered to act.",
    },
    {
      id: "q5",
      prompt: "Why does it matter that an IT admin signed in to Dana's workstation with a domain-admin account?",
      options: [
        "It slows the workstation down",
        "It leaves a credential the attacker can dump from memory and reuse across the domain",
        "Domain admins can't use MFA",
        "It changes Dana's password",
      ],
      answer: 1,
      explanation: "Credentials cached on a machine a user can be phished on are the fastest path to domain admin. Tiered admin accounts that never touch workstations remove that path.",
    },
  ],
  Inspector: RansomwareInspector,
};
