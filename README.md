# CYBERLAB

**Understand the Attack. Master the Defense.**

An interactive 3D cybersecurity training platform. Learners watch attacks unfold on a live 3D model of a system, change its configuration, and immediately see how the outcome changes.

Every simulation is deterministic and runs entirely in the browser against fictional hosts, users and data. Nothing is executed against a real system.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
npm run typecheck
```

Requires Node 20+.

## What's inside

CYBERLAB is a free learning playground: no account, no profile, nothing stored. Open a lab and play.

| Area | Route | Notes |
| --- | --- | --- |
| — | `/` | Redirects to the Attack Library (there is no landing page) |
| Attack Library | `/library` | All ten labs |
| Labs | `/lab/[id]` | Each lab: **Watch → Explore → Defend → Quiz**, plus a **Side by side** replay, with an interactive timeline (play, pause, step, ←/→/Space) |
| Learning Paths | `/paths` | Suggested routes Beginner → Expert and an OWASP Top 10:2025 coverage map |
| Real Attacks | `/cases`, `/cases/[id]` | Ten real, publicly documented incidents (MOVEit, British Airways, GitHub DDoS, Firesheep, Snowflake, Twilio/Cloudflare, Gmail CSRF, Optus, Brazilian bank DNS, Colonial Pipeline) replayed in 3D on the matching lab — "as it happened" vs "with the fix" — with dated timelines, lessons and source links. Data in `src/lib/cases.ts` |
| Documentation | `/docs` | How labs work, 3D controls, reading the scene, defense missions, safety model, a reference for every lab (generated from the scenario modules), searchable glossary, FAQ |

Labs: SQL Injection · Cross-Site Scripting · DDoS · Man-in-the-Middle · Brute Force & Credential Stuffing · Phishing · CSRF · API Security · DNS Spoofing · Ransomware.

Defend missions are puzzles, not graded exams: you inherit a vulnerable system, choose controls, launch an attack suite and get a pass/fail verdict per attack with an explanation of why each defense held or failed. Discovery hints and step checkmarks live only for the current visit.

## Architecture

```
src/lib/sim/types.ts        Engine contract: Topology, SimStep, Flow, SimOutcome, ControlDef, DefendSpec, ScenarioModule
src/lib/sim/defend.ts       Generic defense-mission evaluator and scoring
src/scenarios/<id>/         One folder per scenario: sim (pure, deterministic), index (module), Inspector (React)
src/scenarios/registry.ts   Registered scenario modules
src/components/three/       Generic 3D renderer: nodes, instanced packets, links, tunnels, label layer, camera fit
src/components/lab/         Generic lab shell: modes, timeline/playback, controls, defend, quiz, node inspector
src/lib/store/progress.ts   Session-only Zustand store (not persisted): discoveries and step checkmarks
```

A scenario is a pure function `run(config) → { steps, outcome, data }`. Each step declares node states, packet flows, tunnels and a callout; the renderer, timeline, experiment, defend and compare modes are all generic over that contract.

**Adding a scenario:** create `src/scenarios/<id>/` exporting a `ScenarioModule` (topology, controls, presets, discoveries, `run`, defend cases, quiz, inspector), add it to `registry.ts`, and set `available: true` in `src/lib/sim/library.ts`. No engine or UI changes are needed.

## Not built

No backend, accounts, leaderboard, architecture builder or scenario creator — by design this is a stateless learning playground.
