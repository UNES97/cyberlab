import type { Config, Flow, Impact, NodeVisualState, SimOutcome, SimRun, SimStep, Tone } from "@/lib/sim/types";
import {
  RECOVERY_TARGET_HOURS,
  SAMPLE_FILES,
  TOTAL_FILES,
  evaluate,
  fmtGb,
  fmtHours,
  fmtInt,
  listNames,
  params,
  type DatasetId,
  type DatasetResult,
  type Evaluation,
  type RwParams,
} from "./model";

export type StageStatus = "done" | "limited" | "blocked" | "skipped";

export interface ChainStage {
  stepId: string;
  label: string;
  technique: string;
  status: StageStatus;
  /** The control that blocked or limited this stage. */
  control?: string;
  detail: string;
}

export interface VirtualFile {
  name: string;
  dataset: DatasetId;
  note?: string;
  exfiltrated: boolean;
  encrypted: boolean;
  restored: boolean;
}

export interface RansomwareData extends Evaluation {
  files: VirtualFile[];
  chain: ChainStage[];
}

export const STEP_IDS = ["access", "foothold", "privesc", "lateral", "exfil", "impact", "recovery"] as const;

const SHORT: Record<DatasetId, string> = {
  ws: "Dana's documents",
  finance: "Finance",
  hr: "HR",
  projects: "Projects",
  crm: "the CRM database",
};

const VECTOR_NAME: Record<RwParams["vector"], string> = {
  none: "no attack",
  phishing: "phishing document",
  rdp: "RDP password spray",
  vpn: "VPN exploit",
  broker: "purchased foothold",
};

const ENTRY_TECHNIQUE: Record<RwParams["vector"], string> = {
  none: "—",
  phishing: "T1566.001 Phishing attachment",
  rdp: "T1133 External remote services",
  vpn: "T1190 Exploit public-facing app",
  broker: "T1078 Valid accounts",
};

const pct = (n: number, of: number) => {
  const v = (n / of) * 100;
  return v > 0 && v < 1 ? "<1%" : `${Math.round(v)}%`;
};

/** Which sample files end up exfiltrated / encrypted / restored. */
function sampleFiles(datasets: DatasetResult[]): VirtualFile[] {
  return SAMPLE_FILES.map((f) => {
    const d = datasets.find((x) => x.id === f.dataset)!;
    const samples = SAMPLE_FILES.filter((s) => s.dataset === f.dataset);
    const idx = samples.findIndex((s) => s.name === f.name);
    const share = d.locked / d.files;
    const encryptedSamples = d.locked === 0 ? 0 : Math.max(1, Math.round(samples.length * share));
    const encrypted = idx < encryptedSamples;
    return { name: f.name, dataset: f.dataset, note: f.note, exfiltrated: d.exfiltrated, encrypted, restored: encrypted && d.restored };
  });
}

export function runRansomware(config: Config): SimRun<RansomwareData> {
  const p = params(config);
  const e = evaluate(p);
  const { vector, tempo } = p;
  const patient = tempo === "patient";
  const ds = (id: DatasetId) => e.datasets.find((d) => d.id === id)!;

  /* ---------------- shared node states ---------------- */
  const backupBase: NodeVisualState = p.backups === "none" ? "disabled" : p.backups === "immutable" ? "protected" : "active";
  const siemBase: NodeVisualState = p.edr === "off" ? "disabled" : "active";
  const base = (): Partial<Record<string, NodeVisualState>> => ({
    attacker: e.attack ? "active" : "idle",
    edge: "active",
    ws: "active",
    dc: "active",
    fs: "active",
    db: "active",
    backup: backupBase,
    siem: siemBase,
  });

  const notReached = (why: string) => `Not reached — ${why}`;
  const skipReason = !e.attack
    ? "no attacker in this run; it's a normal business day."
    : `${e.entryBlockedBy} stopped the ${VECTOR_NAME[vector]} at the door.`;

  const skippedStep = (id: string, title: string): SimStep => ({
    id,
    title,
    tone: "info",
    skipped: true,
    duration: 3000,
    narration: notReached(skipReason),
    nodeStates: { ...base(), ws: e.attack ? "protected" : "active", attacker: e.attack ? "blocking" : "idle" },
    flows: e.attack ? [] : [{ path: ["ws", "fs"], kind: "normal", rate: 1.4 }],
  });

  const steps: SimStep[] = [];

  /* ---------------- 1 · initial access ---------------- */
  {
    let narration: string;
    let insight: string | undefined;
    let tone: Tone;
    let flows: Flow[];
    let states = base();
    let callout: SimStep["callout"];

    if (vector === "none") {
      tone = e.usabilityOk ? "info" : "warn";
      const parts = [
        e.usability.email
          ? "Monday morning at Northwind: Dana in Finance opens a supplier's invoice attached to an email"
          : "Monday morning at Northwind: a supplier emails Dana an invoice, but every Office attachment is stripped at the edge — Finance can't process it",
        e.usability.remote
          ? "while remote staff sign in through the VPN and RD Gateway as usual."
          : "and remote staff can't connect at all, because remote access is switched off.",
      ];
      narration = `${parts[0]}, ${parts[1]}`;
      insight = e.usabilityOk
        ? "Security controls are judged on two things: do they stop attacks, and can people still do their jobs?"
        : "A control that stops the business is not a defense — people will route around it with personal email and unsanctioned tools.";
      flows = [
        { path: ["edge", "ws"], kind: "normal", rate: 1.6, ...(e.usability.email ? {} : { stopAt: "ws", stopTone: "blocked" as const }) },
        { path: ["ws", "fs"], kind: "normal", rate: 1.4 },
      ];
      states = { ...base(), edge: e.usabilityOk ? "active" : "blocking" };
      callout = e.usabilityOk ? { node: "ws", text: "Invoice opened · VPN online", tone: "info" } : { node: "edge", text: e.usability.remote ? "All attachments stripped" : "Remote access off", tone: "warn" };
    } else if (vector === "phishing") {
      if (p.email === "strip") {
        narration = "A “supplier invoice” email arrives for Dana in Finance with a Word document carrying a malicious macro. The edge filter strips every Office attachment, so the lure never lands — but neither does any real invoice.";
        tone = "safe";
        flows = [{ path: ["attacker", "edge", "ws"], kind: "attack", rate: 2, stopAt: "edge", stopTone: "blocked" }];
        states = { ...base(), edge: "blocking", ws: "protected" };
        callout = { node: "edge", text: "Attachment stripped", tone: "safe" };
      } else if (p.email === "macros") {
        narration = "A “supplier invoice” email reaches Dana with a Word document urging her to “Enable content”. The file came from the Internet, so policy blocks its macros: she sees a document, and the hidden code never runs.";
        tone = "safe";
        flows = [{ path: ["attacker", "edge", "ws"], kind: "attack", rate: 2, stopAt: "ws", stopTone: "blocked" }];
        states = { ...base(), ws: "protected" };
        callout = { node: "ws", text: "Macros blocked (from Internet)", tone: "safe" };
      } else {
        narration = "A “supplier invoice” email reaches Dana in Finance. She opens the Word attachment and clicks “Enable content” — the hidden macro runs with her privileges on WS-FIN-07.";
        tone = "danger";
        flows = [{ path: ["attacker", "edge", "ws"], kind: "attack", rate: 2 }];
        states = { ...base(), ws: "compromised", edge: "vulnerable" };
        callout = { node: "ws", text: "Enable content → macro runs", tone: "danger" };
      }
      insight = "Block macros in files from the Internet (Mark of the Web) by policy. Attackers then switch to other containers and links — so this is one layer, not the whole defense.";
    } else if (vector === "rdp") {
      if (p.remoteAccess === "off") {
        narration = "The attacker scans for exposed RDP and finds nothing to log in to: Northwind has switched remote access off. The attack fails — and so does every employee working from home.";
        tone = "safe";
        flows = [{ path: ["attacker", "edge"], kind: "attack", rate: 2, stopAt: "edge", stopTone: "blocked" }];
        states = { ...base(), edge: "blocking" };
        callout = { node: "edge", text: "No remote access exposed", tone: "warn" };
      } else if (p.remoteAccess === "mfa") {
        narration = "Password spraying against Northwind's RD Gateway finds that dana.ortiz uses “Autumn2026!”. The password is right, but the gateway demands a second factor the attacker doesn't have.";
        tone = "safe";
        flows = [{ path: ["attacker", "edge", "ws"], kind: "attack", rate: 2.2, stopAt: "edge", stopTone: "blocked" }];
        states = { ...base(), edge: "blocking", ws: "protected" };
        callout = { node: "edge", text: "Password OK · MFA required", tone: "safe" };
      } else {
        narration = "Password spraying against Northwind's Internet-facing RD Gateway finds that dana.ortiz uses “Autumn2026!”. A password is all the gateway asks for — the attacker is now on Dana's desktop.";
        tone = "danger";
        flows = [{ path: ["attacker", "edge", "ws"], kind: "attack", rate: 2.2 }];
        states = { ...base(), edge: "vulnerable", ws: "compromised" };
        callout = { node: "edge", text: "dana.ortiz: password accepted", tone: "danger" };
      }
      insight = "Never expose RDP without MFA in front of it — ideally phishing-resistant MFA (FIDO2), since push prompts can be spammed until someone taps “Approve”.";
    } else if (vector === "vpn") {
      if (p.remoteAccess === "off") {
        narration = "The attacker fires an exploit for a critical VPN appliance flaw (fictional advisory NW-LAB-2026-01) — but the appliance is switched off. Safe, at the cost of every remote worker.";
        tone = "safe";
        flows = [{ path: ["attacker", "edge"], kind: "attack", rate: 2, stopAt: "edge", stopTone: "blocked" }];
        states = { ...base(), edge: "blocking" };
        callout = { node: "edge", text: "VPN appliance offline", tone: "warn" };
      } else if (p.patching) {
        narration = "The attacker fires an exploit for a critical VPN appliance flaw (fictional advisory NW-LAB-2026-01). Northwind patched it within 48 hours of the advisory, so the request is just an error in the log.";
        tone = "safe";
        flows = [{ path: ["attacker", "edge"], kind: "attack", rate: 2, stopAt: "edge", stopTone: "blocked" }];
        states = { ...base(), edge: "protected" };
        callout = { node: "edge", text: "Patched — exploit fails", tone: "safe" };
      } else {
        narration = `The attacker exploits an unpatched flaw in Northwind's VPN appliance (fictional advisory NW-LAB-2026-01). It needs no login at all${p.remoteAccess === "mfa" ? ", so the MFA prompt is never even reached" : ""} — the attacker can run commands on the appliance.`;
        tone = "danger";
        flows = [{ path: ["attacker", "edge"], kind: "attack", rate: 2.4 }];
        states = { ...base(), edge: "compromised" };
        callout = { node: "edge", text: p.remoteAccess === "mfa" ? "Pre-auth exploit · MFA skipped" : "Pre-auth exploit", tone: "danger" };
      }
      insight = "Edge devices are prime targets. A pre-authentication flaw skips MFA entirely — only patching (or taking the device offline) closes it. Prioritise CISA's Known Exploited Vulnerabilities list.";
    } else {
      narration = "An initial-access broker sells the attacker a working foothold on Dana's workstation, harvested weeks ago by an infostealer. Nothing at the perimeter sees it: this run assumes the breach and tests what happens inside.";
      tone = "danger";
      flows = [{ path: ["attacker", "edge", "ws"], kind: "suspicious", rate: 1.8 }];
      states = { ...base(), ws: "compromised" };
      callout = { node: "ws", text: "Access bought from a broker", tone: "danger" };
      insight = "Assume breach: sooner or later, some entry works. What happens next decides whether it's an incident or a catastrophe.";
    }
    if (e.attack && !e.entry && !e.usabilityOk && tone === "safe") tone = "warn";
    steps.push({ id: "access", title: "Initial access", tone, duration: 4200, narration, insight, nodeStates: states, flows, callout });
  }

  /* ---------------- 2 · execution & persistence ---------------- */
  if (!e.entry) {
    steps.push(skippedStep("foothold", "Execution & persistence"));
  } else {
    const how =
      vector === "phishing"
        ? "The macro drops a small loader, adds a scheduled task so it survives reboots and starts beaconing to the attacker over ordinary-looking HTTPS."
        : vector === "rdp"
          ? "Working interactively on Dana's desktop, the attacker installs a legitimate remote-management tool as a backdoor, so access survives a password reset."
          : vector === "vpn"
            ? "The attacker plants a web shell on the appliance and, since the appliance sits inside the office network, signs in to Dana's workstation WS-FIN-07 with credentials scraped from VPN sessions."
            : "The broker hands over access; the attacker installs its own implant with a scheduled task and starts beaconing out over HTTPS.";
    const pace = patient ? " Then it goes quiet and maps the network for days." : " No time is wasted — it moves on within the hour.";
    steps.push({
      id: "foothold",
      title: "Execution & persistence",
      tone: "danger",
      duration: 3600,
      narration: how + pace,
      insight: "Attackers “live off the land”: legitimate admin tools and normal-looking HTTPS. At this stage, detection depends on behaviour, not on known-bad signatures.",
      nodeStates: { ...base(), ws: "compromised", edge: vector === "vpn" ? "compromised" : "active" },
      flows: [
        ...(vector === "vpn" ? [{ path: ["attacker", "edge", "ws"], kind: "attack" as const, rate: 1.6 }] : []),
        { path: ["ws", "edge", "attacker"], kind: "suspicious", rate: 1.2 },
      ],
      callout: vector === "vpn" ? { node: "edge", text: "Web shell on appliance", tone: "danger" } : { node: "ws", text: "Beacon → C2 every 60 s", tone: "danger" },
    });
  }

  /* ---------------- 3 · privilege escalation & credential theft ---------------- */
  if (!e.entry) {
    steps.push(skippedStep("privesc", "Privilege escalation"));
  } else if (e.domainAdmin) {
    steps.push({
      id: "privesc",
      title: "Privilege escalation & credential theft",
      tone: "danger",
      duration: 4000,
      narration: `The attacker dumps credentials cached in WS-FIN-07's memory${vector === "vpn" ? " and on the VPN appliance" : ""} and finds adm.lee's: a domain admin who signed in last week to fix Dana's printer. That single login handed over the keys to the whole domain.`,
      insight: "Domain admin is the attacker's master key — every server, the backups, and the power to push ransomware everywhere at once. Tiered admin accounts keep it off the machines users click on.",
      nodeStates: { ...base(), ws: "compromised", dc: "vulnerable", edge: vector === "vpn" ? "compromised" : "active" },
      flows: [
        { path: ["ws", "dc"], kind: "suspicious", rate: 1.4 },
        { path: ["ws", "edge", "attacker"], kind: "attack", rate: 1.2 },
      ],
      callout: { node: "ws", text: "Domain admin hash found", tone: "danger" },
    });
  } else {
    steps.push({
      id: "privesc",
      title: "Privilege escalation & credential theft",
      tone: "safe",
      duration: 4000,
      narration:
        "The attacker dumps WS-FIN-07's credential cache and finds only Dana's standard account. Northwind's admins use separate admin accounts that never sign in to workstations, and each machine's local admin password is unique.",
      insight: "Least privilege doesn't stop the intrusion — it caps what the intruder can become. Here, the attacker is stuck with one Finance clerk's rights.",
      nodeStates: { ...base(), ws: "compromised", dc: "protected", edge: vector === "vpn" ? "compromised" : "active" },
      flows: [
        { path: ["ws", "dc"], kind: "suspicious", rate: 1.4, stopAt: "dc", stopTone: "blocked" },
        { path: ["ws", "edge", "attacker"], kind: "suspicious", rate: 1 },
      ],
      callout: { node: "ws", text: "Only a standard user account", tone: "safe" },
    });
  }

  /* ---------------- 4 · lateral movement ---------------- */
  const backupAtRisk: NodeVisualState = p.backups === "online" ? "vulnerable" : backupBase;
  if (!e.entry) {
    steps.push(skippedStep("lateral", "Lateral movement"));
  } else if (e.lateral) {
    steps.push({
      id: "lateral",
      title: "Lateral movement",
      tone: "danger",
      duration: 4200,
      narration: `With domain-admin credentials, the attacker uses RDP and remote admin shares to take over the domain controller, file server fs01, the CRM database db01${p.backups === "none" ? "" : " and the backup console"}. Nothing separates the office network from the servers.`,
      insight: "On a flat network, one stolen credential reaches everything. Segmentation forces admin traffic through a hardened jump host the attacker doesn't control.",
      nodeStates: { ...base(), ws: "compromised", dc: "compromised", fs: "compromised", db: "compromised", backup: backupAtRisk },
      flows: [
        { path: ["ws", "dc"], kind: "attack", rate: 1.8 },
        { path: ["dc", "fs"], kind: "attack", rate: 1.6 },
        { path: ["fs", "db"], kind: "attack", rate: 1.4 },
        ...(p.backups !== "none" ? [{ path: ["fs", "backup"], kind: "attack" as const, rate: 1.2, ...(p.backups === "immutable" ? { stopAt: "backup", stopTone: "blocked" as const } : {}) }] : []),
      ],
      callout: { node: "dc", text: "Domain admin on the DC", tone: "danger" },
    });
  } else if (e.domainAdmin) {
    steps.push({
      id: "lateral",
      title: "Lateral movement",
      tone: "warn",
      duration: 4200,
      narration:
        "The attacker tries RDP and remote service creation against the servers — segmentation blocks admin protocols from the office network, so the DC, db01 and the backups stay out of reach. But file sharing (SMB) is a business port, and a domain admin can write to every share on fs01 from right here.",
      insight: "Segmentation limits where stolen credentials work, but any share users need is a share ransomware can reach over the network. That's why EDR and backups still matter.",
      nodeStates: { ...base(), ws: "compromised", dc: "protected", fs: "vulnerable", db: "protected", backup: p.backups === "none" ? "disabled" : "protected" },
      flows: [
        { path: ["ws", "dc"], kind: "attack", rate: 1.6, stopAt: "dc", stopTone: "blocked" },
        { path: ["ws", "fs"], kind: "suspicious", rate: 1.8 },
      ],
      callout: { node: "dc", text: "Admin protocols blocked", tone: "safe" },
    });
  } else {
    steps.push({
      id: "lateral",
      title: "Lateral movement",
      tone: "warn",
      duration: 4000,
      narration: `With only Dana's account, the attacker has no admin rights on any server: remote logons to the DC and fs01 are refused${p.segmentation ? " (segmentation would have blocked them too)" : ""}. What it can still touch is what Dana touches every day — her own documents and the Finance share.`,
      insight: p.segmentation
        ? "Two independent layers held here: no admin credential, and no network path for admin protocols. Losing one would not have been enough."
        : "The flat network wouldn't have stopped this — the missing credential did. One admin login on the wrong machine and every server is open.",
      nodeStates: { ...base(), ws: "compromised", dc: "protected", fs: "vulnerable", db: "protected" },
      flows: [
        { path: ["ws", "dc"], kind: "attack", rate: 1.4, stopAt: "dc", stopTone: "blocked" },
        { path: ["ws", "fs"], kind: "suspicious", rate: 1.6 },
      ],
      callout: { node: "fs", text: "Admin logon denied", tone: "safe" },
    });
  }

  /* ---------------- 5 · data exfiltration ---------------- */
  const attempted = e.datasets.filter((d) => d.exfilAttempted);
  const attemptedNames = listNames(attempted.map((d) => SHORT[d.id]));
  if (!e.entry) {
    steps.push(skippedStep("exfil", "Data exfiltration"));
  } else {
    const viaDb = attempted.some((d) => d.id === "crm");
    const stage: Flow[] = viaDb ? [{ path: ["db", "fs"], kind: "attack", rate: 1.2 }] : [];
    if (p.egress) {
      steps.push({
        id: "exfil",
        title: "Data exfiltration",
        tone: "safe",
        duration: 3800,
        narration: `The attacker packs ${attemptedNames} into archives (${fmtGb(e.attemptedGb)}) and starts uploading them to a cloud storage service. Egress filtering only allows sanctioned destinations, and DLP flags the bulk transfer: the upload dies at the edge and an alert fires.`,
        insight: "Egress controls make exfiltration slow and noisy. A determined actor may still trickle data out over its command channel, so treat this alert as an incident in progress.",
        nodeStates: { ...base(), ws: "compromised", edge: "blocking", fs: e.lateral ? "compromised" : "vulnerable", dc: e.lateral ? "compromised" : "active", db: e.lateral ? "compromised" : "active" },
        nodeNotes: { edge: "upload blocked" },
        flows: [...stage, { path: ["fs", "ws", "edge", "attacker"], kind: "attack", rate: 2.2, stopAt: "edge", stopTone: "blocked" }],
        callout: { node: "edge", text: "Bulk upload blocked (DLP)", tone: "safe" },
      });
    } else {
      steps.push({
        id: "exfil",
        title: "Data exfiltration",
        tone: "danger",
        duration: 3800,
        narration: patient
          ? `Before encrypting anything, the attacker copies ${attemptedNames} — ${fmtGb(e.leakedGb)} — to attacker-controlled cloud storage. This is the double-extortion lever: pay, or it gets published.`
          : `In a hurry, the attacker grabs just the Finance share (${fmtGb(e.leakedGb)}) and uploads it to cloud storage — enough to threaten a leak of supplier bank details and invoices.`,
        insight: "Encryption is no longer the whole threat. Most ransomware crews steal data first: backups bring files back, but they can't un-leak them.",
        nodeStates: { ...base(), ws: "compromised", edge: "vulnerable", fs: e.lateral ? "compromised" : "vulnerable", dc: e.lateral ? "compromised" : "active", db: e.lateral ? "compromised" : "active" },
        nodeNotes: { edge: `${fmtGb(e.leakedGb)} out` },
        flows: [...stage, { path: ["fs", "ws", "edge", "attacker"], kind: "attack", rate: 2.6 }],
        callout: { node: "edge", text: `${fmtGb(e.leakedGb)} → cloud storage`, tone: "danger" },
      });
    }
  }

  /* ---------------- 6 · encryption & service disruption ---------------- */
  const wsR = ds("ws");
  const shareLocked = ds("finance").locked + ds("hr").locked + ds("projects").locked;
  const crm = ds("crm");
  if (!e.entry) {
    steps.push(skippedStep("impact", "Encryption & disruption"));
  } else {
    const when = patient ? "Nine days in, at 02:00 on a Saturday," : "Five hours after entry, at 02:00 on a Saturday,";
    const scope = e.lateral
      ? `${when} ransomware is pushed from the domain controller to every server and workstation at once, and Windows shadow copies are deleted.`
      : e.domainAdmin
        ? `${when} ransomware starts on WS-FIN-07 and encrypts every share on fs01 remotely over SMB.`
        : `${when} ransomware starts on WS-FIN-07 and encrypts Dana's documents, then the Finance share she has mapped.`;
    const backups = !e.lateral
      ? ""
      : p.backups === "online"
        ? " Using domain credentials, the attacker also signs in to the backup console and deletes every restore point."
        : p.backups === "immutable"
          ? " It tries to delete the backups too — the immutable restore points refuse."
          : " There are no backups to destroy.";
    const edr =
      p.edr === "off"
        ? " No EDR is watching: encryption runs to completion."
        : p.edr === "alert"
          ? p.irPlan
            ? " EDR raises a critical alert; the on-call responder follows the playbook and isolates the hosts by 02:31 — but about 40% of the targets are already locked."
            : " EDR raises a critical alert at 02:04 — but nobody is on call or empowered to pull servers offline. Encryption finishes long before Monday's first coffee."
          : ` EDR recognises mass file encryption, kills the process and isolates the host${e.lateral ? "s" : ""} within about a minute — ${fmtInt(e.lockedFiles)} files locked.`;
    const big = e.lockedFiles / TOTAL_FILES;
    const notes: Partial<Record<string, string>> = {
      ws: `${fmtInt(wsR.locked)} files locked`,
      backup: p.backups === "none" ? "no backups" : e.backupState === "destroyed" ? "restore points deleted" : "restore points intact",
    };
    if (shareLocked > 0) notes.fs = `${fmtInt(shareLocked)} files locked`;
    if (e.lateral) notes.db = crm.locked > 0 ? "CRM encrypted" : "CRM intact";
    if (p.edr !== "off") notes.siem = p.edr === "isolate" ? "host isolated" : p.irPlan ? "isolated 02:31" : "alert unread";
    const contained = p.edr === "isolate" || (p.edr === "alert" && p.irPlan);
    const targets = e.lateral ? ["ws", "fs", "db"] : ["ws", "fs"];
    const encState = (n: number): NodeVisualState => (n === 0 ? (contained ? "protected" : "active") : contained && p.edr === "isolate" ? "degraded" : "compromised");
    steps.push({
      id: "impact",
      title: "Encryption & service disruption",
      tone: big > 0.2 ? "danger" : "warn",
      duration: 4500,
      narration: scope + backups + edr,
      insight:
        p.edr === "isolate"
          ? "Automatic containment acts in seconds. Real crews with domain admin often try to switch EDR off first — tamper protection and least privilege keep it running."
          : "Ransomware crews strike at night and on weekends, when nobody is watching. Automatic isolation acts in seconds; a human-only response depends on someone answering the phone.",
      nodeStates: {
        ...base(),
        attacker: "active",
        ws: encState(wsR.locked),
        fs: encState(shareLocked),
        dc: e.lateral ? "compromised" : "active",
        db: e.lateral ? encState(crm.locked) : "active",
        backup: e.backupState === "destroyed" ? "compromised" : e.lateral && p.backups === "immutable" ? "blocking" : backupBase,
        siem: p.edr === "off" ? "disabled" : contained ? "blocking" : "active",
      },
      nodeNotes: notes,
      flows: [
        ...(e.lateral
          ? [
              { path: ["dc", "ws"], kind: "attack" as const, rate: 1.6 },
              { path: ["dc", "fs"], kind: "attack" as const, rate: 2 },
              { path: ["fs", "db"], kind: "attack" as const, rate: 1.6 },
              ...(p.backups !== "none"
                ? [{ path: ["fs", "backup"], kind: "attack" as const, rate: 1.4, ...(p.backups === "immutable" ? { stopAt: "backup", stopTone: "blocked" as const } : {}) }]
                : []),
            ]
          : [{ path: ["ws", "fs"], kind: "attack" as const, rate: 2.4, ...(p.edr === "isolate" ? { stopAt: "fs", stopTone: "blocked" as const } : {}) }]),
        ...(p.edr !== "off" ? targets.filter((t) => t !== "db").map((t) => ({ path: [t, "siem"], kind: "suspicious" as const, rate: 1 })) : []),
      ],
      callout: { node: e.lateral || shareLocked > 0 ? "fs" : "ws", text: `${pct(e.lockedFiles, TOTAL_FILES)} of files encrypted`, tone: big > 0.2 ? "danger" : "warn" },
    });
  }

  /* ---------------- outcome ---------------- */
  const leaked = e.leakedGb > 0;
  const leakedNames = listNames(e.datasets.filter((d) => d.exfiltrated).map((d) => SHORT[d.id]));
  const discoveries: string[] = [];
  if (e.attack && !e.entry) discoveries.push("door-closed");
  if (vector === "vpn" && p.remoteAccess === "mfa" && !p.patching) discoveries.push("mfa-vs-cve");
  if (e.entry && !e.domainAdmin) discoveries.push("no-domain-admin");
  if (e.domainAdmin && !e.lateral) discoveries.push("segmentation-wall");
  if (e.backupState === "destroyed") discoveries.push("backup-trap");
  if (e.entry && p.backups === "immutable" && e.lateral) discoveries.push("immutable-recovery");
  if (e.entry && e.restorable && leaked) discoveries.push("double-extortion");
  if (e.entry && p.edr === "isolate") discoveries.push("edr-contain");

  let outcome: SimOutcome;
  const dt = fmtHours(e.downtimeHours);
  if (!e.attack) {
    outcome = e.usabilityOk
      ? {
          status: "normal",
          headline: "A normal business day",
          summary: `Staff open emailed documents${p.email === "macros" ? " (macros from the Internet stay blocked)" : ""} and remote workers connect${p.remoteAccess === "mfa" ? " with MFA" : ""}. Nothing in the configuration gets in the way of work.`,
          attackSucceeded: false,
          legitimateOk: true,
          impacts: [],
          discoveries,
        }
      : {
          status: "degraded",
          headline: "Safe — but the business can't work",
          summary: `${!e.usability.email ? "Stripping every Office attachment stops invoices and contracts, not just malware. " : ""}${!e.usability.remote ? "Switching off remote access strands every remote worker. " : ""}Controls must stop attacks while people keep working — use macro blocking and MFA instead.`,
          attackSucceeded: false,
          legitimateOk: false,
          impacts: [],
          discoveries,
        };
  } else if (!e.entry) {
    outcome = {
      status: "blocked",
      headline: `Stopped at the door: ${e.entryBlockedBy}`,
      summary:
        vector === "phishing"
          ? p.email === "strip"
            ? "The lure was stripped at the edge — along with every legitimate attachment. Macro blocking would have stopped the attack without stopping Finance."
            : "The document opened but its macro never ran, because Office blocks macros in files from the Internet. No foothold, no incident."
          : vector === "rdp"
            ? p.remoteAccess === "off"
              ? "Nothing was exposed to attack — and nothing was available to staff. MFA on the gateway stops a guessed password while keeping remote work possible."
              : "The sprayed password was correct, but useless without the second factor. MFA turns a stolen password from a breach into a log entry."
            : p.remoteAccess === "off"
              ? "An offline appliance can't be exploited, but nobody can work remotely. Patching closes the flaw while keeping the VPN running."
              : "The appliance was patched before the attacker arrived. Pre-authentication flaws can only be closed this way — MFA would not have helped.",
      attackSucceeded: false,
      legitimateOk: e.usabilityOk,
      impacts: [],
      discoveries,
    };
  } else {
    const causes: string[] = [];
    causes.push(
      vector === "phishing"
        ? "Macros from the Internet were allowed, so one click gave the attacker a foothold."
        : vector === "rdp"
          ? "A guessed password was enough to sign in remotely."
          : vector === "vpn"
            ? `The unpatched VPN appliance let the attacker in without logging in${p.remoteAccess === "mfa" ? " — MFA never came into play" : ""}.`
            : "The attacker bought its way in, so everything depended on the inner layers.",
    );
    if (e.lateral) causes.push("A cached domain-admin credential and a flat network put every server within reach.");
    else if (e.domainAdmin) causes.push("Domain admin was stolen, but segmentation kept the attacker off the servers; it could still encrypt shares over SMB.");
    else causes.push("Least privilege left the attacker with a single user's rights.");
    if (e.backupState === "destroyed") causes.push("The online backups used domain credentials, so the attacker deleted them before detonating.");
    else if (p.backups === "none" && e.lockedFiles > 0) causes.push("There were no backups, so encrypted files are gone.");
    else if (e.lockedFiles > 0) causes.push(`${p.backups === "immutable" ? "Immutable" : "Untouched online"} backups made a full restore possible.`);
    if (leaked) causes.push(`${leakedNames} (${fmtGb(e.leakedGb)}) left the network before encryption — no restore can undo that.`);
    else causes.push("Egress filtering stopped the data theft.");
    if (e.downtimeHours > RECOVERY_TARGET_HOURS && e.restorable) causes.push(`Restoring took ${dt}, beyond the 24-hour target${p.irPlan ? "" : " — without a rehearsed plan, response stalled"}.`);

    let headline: string;
    let status: SimOutcome["status"];
    if (!e.attackSucceeded) {
      status = "mitigated";
      headline = `Breached, contained, recovered in ${dt}`;
    } else if (e.lostServerData && e.lateral) {
      status = "compromised";
      headline = "Domain-wide encryption, no way back";
    } else if (e.lostFiles > 0) {
      status = "compromised";
      headline = `${fmtInt(e.lostFiles)} files encrypted with no clean copy`;
    } else if (leaked) {
      status = "compromised";
      headline = "Everything restored — and still extorted";
    } else {
      status = "degraded";
      headline = `Recoverable, but down for ${dt}`;
    }
    outcome = { status, headline, summary: causes.join(" "), attackSucceeded: e.attackSucceeded, legitimateOk: e.legitimateOk, impacts: [], discoveries };
  }

  const encPct = e.lockedFiles / TOTAL_FILES;
  const impacts: Impact[] = [
    { label: "Files encrypted", value: e.entry ? `${pct(e.lockedFiles, TOTAL_FILES)} · ${fmtInt(e.lockedFiles)} files` : "None", tone: !e.entry ? "safe" : encPct > 0.2 ? "danger" : "warn" },
    { label: "Data leaked", value: leaked ? fmtGb(e.leakedGb) : "None", tone: leaked ? "danger" : "safe" },
    {
      label: "Downtime",
      value: e.entry ? dt : e.usabilityOk ? "None" : "Ongoing (self-inflicted)",
      tone: !e.entry ? (e.usabilityOk ? "safe" : "warn") : e.downtimeHours > RECOVERY_TARGET_HOURS ? "danger" : e.downtimeHours > 8 ? "warn" : "safe",
    },
    {
      label: "Recovery",
      value: !e.entry ? "Not needed" : e.restorable ? `Full (${p.backups === "immutable" ? "immutable" : "online"} backups)` : e.backupState === "destroyed" ? "None — backups deleted" : "None — no backups",
      tone: !e.entry ? "safe" : e.restorable ? "safe" : "danger",
    },
  ];
  outcome.impacts = impacts;

  /* ---------------- 7 · detection, response & recovery ---------------- */
  if (!e.attack) {
    steps.push({
      id: "recovery",
      title: "End of the day",
      tone: e.usabilityOk ? "safe" : "warn",
      duration: 3400,
      narration: `${outcome.headline}. ${outcome.summary}`,
      nodeStates: { ...base(), edge: e.usabilityOk ? "active" : "blocking" },
      flows: [{ path: ["ws", "fs"], kind: "normal", rate: 1.4 }, ...(p.backups === "none" ? [] : [{ path: ["fs", "backup"], kind: "encrypted" as const, rate: 0.8 }])],
      callout: p.backups === "none" ? undefined : { node: "backup", text: "Nightly backup 01:00 ✓", tone: "info" },
    });
  } else if (!e.entry) {
    steps.push({
      id: "recovery",
      title: "Detection & response",
      tone: e.usabilityOk ? "safe" : "warn",
      duration: 3400,
      narration: `No incident to recover from. The blocked attempt shows up in the logs${p.edr !== "off" ? " and the security console" : ""}; the team blocks the source and checks whether anyone else was targeted.`,
      insight: "A blocked attempt is still intelligence: the same crew will try another door. Feed it into detection rules and user awareness.",
      nodeStates: { ...base(), attacker: "blocking", ws: "protected", siem: p.edr === "off" ? "disabled" : "active" },
      flows: p.edr !== "off" ? [{ path: ["edge", "ws", "siem"], kind: "normal", rate: 1 }] : [],
      callout: { node: "edge", text: "Attempt logged", tone: "safe" },
    });
  } else {
    const restoredFiles = e.restorable ? e.lockedFiles : 0;
    const team = p.irPlan ? "Following the rehearsed plan, the team" : "Without a plan, hours go on deciding who may do what; eventually the team";
    let narration: string;
    if (e.restorable) {
      narration = `${team} ${e.domainAdmin ? "resets every privileged credential, " : ""}${e.lateral ? "rebuilds trust in the domain, " : ""}wipes the affected machines and restores ${fmtInt(restoredFiles)} files from ${p.backups === "immutable" ? "immutable" : "online"} backups (01:00 snapshot). Business is back in ${dt}.${leaked ? ` But ${fmtGb(e.leakedGb)} of stolen data sits on a leak-site countdown.` : ""}`;
    } else {
      narration = `${p.backups === "none" ? "With no backups" : "With every restore point deleted"}, ${fmtInt(e.lostFiles)} encrypted files cannot be restored. Northwind must ${e.lostServerData ? "rebuild from scratch" : "re-image the laptop and recreate Dana's work"} — or pay criminals for a decryptor that may not work.${leaked ? ` The stolen ${fmtGb(e.leakedGb)} is a second ransom on top.` : ""}`;
    }
    const restoreFlows: Flow[] = e.restorable
      ? [
          { path: ["backup", "fs"], kind: "encrypted", rate: 2 },
          ...(e.lateral && crm.locked > 0 ? [{ path: ["backup", "db"], kind: "encrypted" as const, rate: 1.4 }] : []),
          ...(wsR.locked > 0 ? [{ path: ["backup", "fs", "ws"], kind: "encrypted" as const, rate: 1.2 }] : []),
        ]
      : [];
    const recovered = (n: number, fallback: NodeVisualState): NodeVisualState => (n === 0 ? fallback : e.restorable ? "active" : "compromised");
    steps.push({
      id: "recovery",
      title: "Detection, response & recovery",
      tone: e.attackSucceeded ? "danger" : "safe",
      duration: 4500,
      narration,
      insight: e.restorable
        ? "Plan, practise and test restores (NIST CSF “Recover”). An untested backup is a hope, not a plan."
        : "CISA and the FBI advise against paying: it funds the next attack and guarantees neither working decryption nor deletion of stolen data.",
      nodeStates: {
        ...base(),
        attacker: leaked ? "active" : "blocking",
        ws: recovered(wsR.locked, "active"),
        fs: recovered(shareLocked, "active"),
        db: recovered(crm.locked, "active"),
        dc: e.lateral ? (e.restorable ? "active" : "compromised") : "active",
        backup: e.backupState === "destroyed" ? "compromised" : e.restorable ? "active" : backupBase,
        siem: p.edr === "off" ? "disabled" : "active",
      },
      nodeNotes: e.restorable
        ? { backup: `${fmtInt(restoredFiles)} files restored`, ...(leaked ? { attacker: `${fmtGb(e.leakedGb)} on leak site` } : {}) }
        : { fs: shareLocked > 0 ? `${fmtInt(shareLocked)} files lost` : undefined, ws: `${fmtInt(wsR.locked)} files lost`, ...(leaked ? { attacker: `${fmtGb(e.leakedGb)} on leak site` } : {}) },
      flows: [...restoreFlows, ...(leaked ? [{ path: ["attacker", "edge"], kind: "suspicious" as const, rate: 0.8 }] : [])],
      callout: e.restorable
        ? { node: "backup", text: `Restored · back in ${dt}`, tone: e.downtimeHours > RECOVERY_TARGET_HOURS ? "warn" : "safe" }
        : { node: "fs", text: "Ransom note: pay or lose it", tone: "danger" },
    });
  }

  /* ---------------- kill chain ---------------- */
  const chain = buildChain(p, e);

  return {
    steps,
    outcome,
    data: { ...e, files: sampleFiles(e.datasets), chain },
  };
}

function buildChain(p: RwParams, e: Evaluation): ChainStage[] {
  const notReached = (stepId: string, label: string, technique: string): ChainStage => ({ stepId, label, technique, status: "skipped", detail: "Not reached" });
  const stages: ChainStage[] = [];
  if (!e.attack) {
    return [
      { stepId: "access", label: "Initial access", technique: "—", status: "skipped", detail: "No attack in this run" },
      notReached("foothold", "Execution & persistence", "T1053 Scheduled task"),
      notReached("privesc", "Credential theft", "T1003 Credential dumping"),
      notReached("lateral", "Lateral movement", "T1021 Remote services"),
      notReached("exfil", "Exfiltration", "T1567 Exfil to web service"),
      notReached("impact", "Encryption", "T1486 · T1490"),
      { stepId: "recovery", label: "Response & recovery", technique: "NIST CSF RS/RC", status: "skipped", detail: "Nothing to recover" },
    ];
  }
  stages.push(
    e.entry
      ? { stepId: "access", label: "Initial access", technique: ENTRY_TECHNIQUE[p.vector], status: "done", detail: VECTOR_NAME[p.vector] }
      : { stepId: "access", label: "Initial access", technique: ENTRY_TECHNIQUE[p.vector], status: "blocked", control: e.entryBlockedBy ?? undefined, detail: VECTOR_NAME[p.vector] },
  );
  if (!e.entry) {
    stages.push(
      notReached("foothold", "Execution & persistence", "T1053 Scheduled task"),
      notReached("privesc", "Credential theft", "T1003 Credential dumping"),
      notReached("lateral", "Lateral movement", "T1021 Remote services"),
      notReached("exfil", "Exfiltration", "T1567 Exfil to web service"),
      notReached("impact", "Encryption", "T1486 · T1490"),
      { stepId: "recovery", label: "Response & recovery", technique: "NIST CSF RS/RC", status: "done", detail: "Attempt logged, nothing to restore" },
    );
    return stages;
  }
  const persistence = p.vector === "rdp" ? "T1219 Remote access software" : p.vector === "vpn" ? "T1505.003 Web shell" : "T1053 Scheduled task";
  stages.push({ stepId: "foothold", label: "Execution & persistence", technique: persistence, status: "done", detail: "C2 beacon over HTTPS" });
  stages.push(
    e.domainAdmin
      ? { stepId: "privesc", label: "Credential theft", technique: "T1003 Credential dumping", status: "done", detail: "Domain admin stolen" }
      : { stepId: "privesc", label: "Credential theft", technique: "T1003 Credential dumping", status: "blocked", control: "Least privilege", detail: "Standard user only" },
  );
  stages.push(
    e.lateral
      ? { stepId: "lateral", label: "Lateral movement", technique: "T1021 Remote services", status: "done", detail: "DC, fs01, db01, backups" }
      : e.domainAdmin
        ? { stepId: "lateral", label: "Lateral movement", technique: "T1021 Remote services", status: "limited", control: "Segmentation", detail: "Servers blocked; shares via SMB" }
        : { stepId: "lateral", label: "Lateral movement", technique: "T1021 Remote services", status: "limited", control: "Least privilege", detail: "Only Dana's Finance share" },
  );
  stages.push(
    p.egress
      ? { stepId: "exfil", label: "Exfiltration", technique: "T1567 Exfil to web service", status: "blocked", control: "Egress filtering / DLP", detail: `${fmtGb(e.attemptedGb)} attempted` }
      : { stepId: "exfil", label: "Exfiltration", technique: "T1567 Exfil to web service", status: "done", detail: `${fmtGb(e.leakedGb)} stolen` },
  );
  stages.push(
    p.edr === "isolate"
      ? { stepId: "impact", label: "Encryption", technique: "T1486 · T1490", status: "limited", control: "EDR auto-isolation", detail: `${fmtInt(e.lockedFiles)} files before isolation` }
      : p.edr === "alert" && p.irPlan
        ? { stepId: "impact", label: "Encryption", technique: "T1486 · T1490", status: "limited", control: "EDR alert + IR plan", detail: `${fmtInt(e.lockedFiles)} files before isolation` }
        : { stepId: "impact", label: "Encryption", technique: "T1486 · T1490", status: "done", detail: `${fmtInt(e.lockedFiles)} files${e.backupState === "destroyed" ? " + backups deleted" : ""}` },
  );
  stages.push(
    e.restorable
      ? {
          stepId: "recovery",
          label: "Response & recovery",
          technique: "NIST CSF RS/RC",
          status: e.downtimeHours > RECOVERY_TARGET_HOURS ? "limited" : "blocked",
          control: p.backups === "immutable" ? "Immutable backups" : "Online backups (survived)",
          detail: `Back in ${fmtHours(e.downtimeHours)}`,
        }
      : { stepId: "recovery", label: "Response & recovery", technique: "NIST CSF RS/RC", status: "done", detail: `${fmtInt(e.lostFiles)} files unrecoverable` },
  );
  return stages;
}
