/**
 * Deterministic model of a ransomware intrusion at the fictional company
 * Northwind. Nothing here touches a real file, host or network: the "file
 * system" is a list of fictional records whose states are pure data.
 *
 * Cause and effect, simplified but faithful:
 * - Entry controls only stop their own vector: macro blocking stops the
 *   phishing document, MFA stops password-based remote access, patching closes
 *   the pre-authentication VPN flaw (which MFA cannot stop).
 * - Domain admin comes from credentials cached on the beachhead workstation,
 *   unless admins use tiered accounts that never sign in there.
 * - Running code on servers needs domain admin AND a network path for admin
 *   protocols. Segmentation removes the path; SMB file sharing stays open
 *   because staff need it, so a stolen identity can still encrypt every share
 *   it can write to, remotely, from the workstation.
 * - Online backups reachable with domain credentials are deleted once the
 *   attacker reaches the server network. Immutable/offline copies survive.
 * - Exfiltration happens before encryption (double extortion). Backups bring
 *   files back but cannot un-leak data; only egress controls stop the upload.
 * - EDR limits how much of the encryption completes: automatic isolation acts
 *   within about a minute, an alert needs a human — at 02:00 on a Saturday that
 *   only works with an incident response plan and someone on call.
 */
import type { Config } from "@/lib/sim/types";

export type Vector = "none" | "phishing" | "rdp" | "vpn" | "broker";
export type Tempo = "rapid" | "patient";
export type EmailControl = "none" | "macros" | "strip";
export type RemoteAccess = "password" | "mfa" | "off";
export type EdrMode = "off" | "alert" | "isolate";
export type BackupMode = "none" | "online" | "immutable";
export type DatasetId = "ws" | "finance" | "hr" | "projects" | "crm";

export interface RwParams {
  vector: Vector;
  tempo: Tempo;
  email: EmailControl;
  remoteAccess: RemoteAccess;
  patching: boolean;
  leastPrivilege: boolean;
  segmentation: boolean;
  edr: EdrMode;
  egress: boolean;
  backups: BackupMode;
  irPlan: boolean;
}

export function params(c: Config): RwParams {
  return {
    vector: (c.vector as Vector) ?? "phishing",
    tempo: (c.tempo as Tempo) ?? "patient",
    email: (c.email as EmailControl) ?? "none",
    remoteAccess: (c.remoteAccess as RemoteAccess) ?? "password",
    patching: !!c.patching,
    leastPrivilege: !!c.leastPrivilege,
    segmentation: !!c.segmentation,
    edr: (c.edr as EdrMode) ?? "off",
    egress: !!c.egress,
    backups: (c.backups as BackupMode) ?? "online",
    irPlan: !!c.irPlan,
  };
}

export interface DatasetInfo {
  id: DatasetId;
  label: string;
  host: string;
  path: string;
  files: number;
  gb: number;
  /** Hours to restore the whole dataset from backup (before the IR-plan multiplier). */
  restoreHours: number;
}

export const DATASETS: DatasetInfo[] = [
  { id: "ws", label: "Dana's documents", host: "WS-FIN-07", path: "C:\\Users\\dana\\Documents", files: 240, gb: 1.2, restoreHours: 2 },
  { id: "finance", label: "Finance share", host: "fs01", path: "\\\\fs01\\Finance", files: 1180, gb: 14, restoreHours: 4 },
  { id: "hr", label: "HR share", host: "fs01", path: "\\\\fs01\\HR", files: 860, gb: 9, restoreHours: 3 },
  { id: "projects", label: "Projects share", host: "fs01", path: "\\\\fs01\\Projects", files: 2140, gb: 38, restoreHours: 6 },
  { id: "crm", label: "CRM database", host: "db01", path: "db01:\\CRM", files: 4, gb: 6, restoreHours: 8 },
];

export const TOTAL_FILES = DATASETS.reduce((a, d) => a + d.files, 0);

/** A representative sample of the virtual file system, shown in the inspector. */
export const SAMPLE_FILES: { name: string; dataset: DatasetId; note?: string }[] = [
  { name: "budget-draft-2027.xlsx", dataset: "ws" },
  { name: "expense-claims-oct.pdf", dataset: "ws" },
  { name: "Q3-forecast.xlsx", dataset: "finance" },
  { name: "invoices-2026.zip", dataset: "finance" },
  { name: "supplier-bank-details.csv", dataset: "finance" },
  { name: "payroll-2026.csv", dataset: "hr" },
  { name: "offer-letters.docx", dataset: "hr" },
  { name: "roadmap.docx", dataset: "projects" },
  { name: "design-specs.pdf", dataset: "projects" },
  { name: "harbour-tender.pptx", dataset: "projects" },
  { name: "crm-data.mdf", dataset: "crm", note: "48,200 customer records" },
  { name: "crm-log.ldf", dataset: "crm" },
];

/** Extra hours to re-establish trust in a domain the attacker controlled (DC rebuild, krbtgt resets). */
export const DOMAIN_REBUILD_HOURS = 6;
export const RECOVERY_TARGET_HOURS = 24;

export interface DatasetResult extends DatasetInfo {
  reachable: boolean;
  exfilAttempted: boolean;
  exfiltrated: boolean;
  locked: number;
  restored: boolean;
}

export interface Evaluation {
  p: RwParams;
  attack: boolean;
  entry: boolean;
  /** Which control stopped initial access, if any. */
  entryBlockedBy: string | null;
  domainAdmin: boolean;
  lateral: boolean;
  /** Fraction of each executor's target files encrypted before containment. */
  encFraction: number;
  containment: string;
  datasets: DatasetResult[];
  backupState: "none" | "intact" | "destroyed" | "immutable";
  restorable: boolean;
  leakedGb: number;
  attemptedGb: number;
  lockedFiles: number;
  lostFiles: number;
  lostServerData: boolean;
  downtimeHours: number;
  usability: { email: boolean; remote: boolean };
  usabilityOk: boolean;
  attackSucceeded: boolean;
  legitimateOk: boolean;
}

const CONTROL_NAMES = {
  strip: "Attachment stripping",
  macros: "Macro blocking",
  remoteOff: "Remote access disabled",
  mfa: "MFA on remote access",
  patching: "Patching",
} as const;

export function evaluate(p: RwParams): Evaluation {
  const attack = p.vector !== "none";

  let entryBlockedBy: string | null = null;
  if (p.vector === "phishing") {
    if (p.email === "strip") entryBlockedBy = CONTROL_NAMES.strip;
    else if (p.email === "macros") entryBlockedBy = CONTROL_NAMES.macros;
  } else if (p.vector === "rdp") {
    if (p.remoteAccess === "off") entryBlockedBy = CONTROL_NAMES.remoteOff;
    else if (p.remoteAccess === "mfa") entryBlockedBy = CONTROL_NAMES.mfa;
  } else if (p.vector === "vpn") {
    if (p.remoteAccess === "off") entryBlockedBy = CONTROL_NAMES.remoteOff;
    else if (p.patching) entryBlockedBy = CONTROL_NAMES.patching;
  }
  const entry = attack && !entryBlockedBy;

  const domainAdmin = entry && !p.leastPrivilege;
  const lateral = domainAdmin && !p.segmentation;

  // What the stolen identity can read and write.
  const reach: DatasetId[] = !entry ? [] : lateral ? ["ws", "finance", "hr", "projects", "crm"] : domainAdmin ? ["ws", "finance", "hr", "projects"] : ["ws", "finance"];
  const exfilTargets: DatasetId[] = !entry ? [] : p.tempo === "rapid" ? ["finance"] : reach;

  const encFraction = !entry ? 0 : p.edr === "isolate" ? 0.03 : p.edr === "alert" && p.irPlan ? 0.4 : 1;
  const containment = !entry
    ? "—"
    : p.edr === "isolate"
      ? "≈1 min (automatic)"
      : p.edr === "alert"
        ? p.irPlan
          ? "≈27 min (on-call)"
          : "Monday 08:10 (too late)"
        : "Never (no EDR)";

  // Encryption executors run in parallel; each works through its targets in order.
  const executors: DatasetId[][] = !entry ? [] : lateral ? [["ws"], ["finance", "hr", "projects"], ["crm"]] : [reach];
  const locked: Partial<Record<DatasetId, number>> = {};
  for (const ex of executors) {
    const total = ex.reduce((a, id) => a + DATASETS.find((d) => d.id === id)!.files, 0);
    let budget = Math.round(total * encFraction);
    for (const id of ex) {
      const files = DATASETS.find((d) => d.id === id)!.files;
      const n = Math.min(files, budget);
      locked[id] = n;
      budget -= n;
    }
  }

  const backupState: Evaluation["backupState"] =
    p.backups === "none" ? "none" : p.backups === "immutable" ? "immutable" : lateral ? "destroyed" : "intact";
  const restorable = backupState === "intact" || backupState === "immutable";

  const datasets: DatasetResult[] = DATASETS.map((d) => {
    const n = locked[d.id] ?? 0;
    const exfilAttempted = exfilTargets.includes(d.id);
    return {
      ...d,
      reachable: reach.includes(d.id),
      exfilAttempted,
      exfiltrated: exfilAttempted && !p.egress,
      locked: n,
      restored: n > 0 && restorable,
    };
  });

  const leakedGb = datasets.filter((d) => d.exfiltrated).reduce((a, d) => a + d.gb, 0);
  const attemptedGb = datasets.filter((d) => d.exfilAttempted).reduce((a, d) => a + d.gb, 0);
  const lockedFiles = datasets.reduce((a, d) => a + d.locked, 0);
  const lostFiles = restorable ? 0 : lockedFiles;
  const lostServerData = !restorable && datasets.some((d) => d.id !== "ws" && d.locked > 0);

  let downtimeHours = 0;
  if (entry) {
    const response = domainAdmin ? (p.irPlan ? 10 : 30) : p.irPlan ? 3 : 10;
    const mult = p.irPlan ? 0.75 : 1.5;
    const restore =
      datasets.reduce((a, d) => a + (d.locked > 0 && restorable ? d.restoreHours * (d.locked / d.files) : 0), 0) + (lateral ? DOMAIN_REBUILD_HOURS : 0);
    let rebuild = 0;
    if (!restorable) {
      if (lostServerData) rebuild = lateral ? 480 : 96;
      else if (lockedFiles > 0) rebuild = 6;
    }
    downtimeHours = Math.round(response + restore * mult + rebuild);
  }

  const usability = { email: p.email !== "strip", remote: p.remoteAccess !== "off" };
  const usabilityOk = usability.email && usability.remote;
  const attackSucceeded = entry && (leakedGb > 0 || lostFiles > 0 || downtimeHours > RECOVERY_TARGET_HOURS);
  const legitimateOk = usabilityOk && (!entry || (lostFiles === 0 && downtimeHours <= RECOVERY_TARGET_HOURS));

  return {
    p,
    attack,
    entry,
    entryBlockedBy,
    domainAdmin,
    lateral,
    encFraction,
    containment,
    datasets,
    backupState,
    restorable,
    leakedGb,
    attemptedGb,
    lockedFiles,
    lostFiles,
    lostServerData,
    downtimeHours,
    usability,
    usabilityOk,
    attackSucceeded,
    legitimateOk,
  };
}

export const fmtInt = (n: number) => n.toLocaleString("en-US");
export const fmtGb = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} GB`;
export const fmtHours = (h: number) => (h >= 168 ? `${Math.round(h / 168)}+ weeks` : h >= 48 ? `${Math.round(h / 24)} days` : `~${h} h`);

/** "Finance, HR and Projects" */
export const listNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
