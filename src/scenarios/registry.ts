import type { ScenarioModule } from "@/lib/sim/types";
import { sqli } from "./sqli";
import { ddos } from "./ddos";
import { mitm } from "./mitm";
import { xss } from "./xss";
import { csrf } from "./csrf";
import { credentials } from "./credentials";
import { phishing } from "./phishing";
import { api } from "./api";
import { dns } from "./dns";
import { ransomware } from "./ransomware";

/**
 * Adding a scenario: create src/scenarios/<id>/ exporting a ScenarioModule,
 * register it here, and flip `available` in src/lib/sim/library.ts.
 * The lab shell, 3D renderer, timeline, defend and compare modes need no changes.
 */
export const SCENARIOS: ScenarioModule[] = [sqli, xss, ddos, mitm, credentials, phishing, csrf, api, dns, ransomware];

export const getScenario = (id: string) => SCENARIOS.find((s) => s.meta.id === id);
