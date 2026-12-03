"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Flow } from "@/lib/sim/types";
import { BURST_COLOR, PACKET_COLOR, SCENE_BG } from "./palette";

const BG = new THREE.Color(SCENE_BG);

const MAX = 900;

export type CurveFor = (a: string, b: string) => THREE.QuadraticBezierCurve3 | null;

interface Route {
  curves: THREE.QuadraticBezierCurve3[];
  cum: number[];
  total: number;
}

interface Packet {
  route: Route;
  d: number;
  speed: number;
  color: THREE.Color;
  burst: THREE.Color | null;
  burstT: number;
  offset: THREE.Vector3;
  phase: "travel" | "burst";
}

function makeRoute(path: string[], curveFor: CurveFor): Route | null {
  const curves: THREE.QuadraticBezierCurve3[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const c = curveFor(path[i], path[i + 1]);
    if (c) curves.push(c);
  }
  if (!curves.length) return null;
  const cum: number[] = [];
  let total = 0;
  for (const c of curves) {
    cum.push(total);
    total += c.getLength();
  }
  return { curves, cum, total };
}

export function Packets({ flows, curveFor, reducedMotion }: { flows: Flow[]; curveFor: CurveFor; reducedMotion?: boolean }) {
  const mesh = useMemo(() => {
    const geo = new THREE.SphereGeometry(0.095, 14, 10);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    const m = new THREE.InstancedMesh(geo, mat, MAX);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    m.frustumCulled = false;
    m.count = 0;
    return m;
  }, []);
  const halo = useMemo(() => {
    // Comet trail: two fading beads behind every travelling packet.
    const geo = new THREE.SphereGeometry(0.075, 10, 8);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    const m = new THREE.InstancedMesh(geo, mat, MAX * 2);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2 * 3), 3);
    m.frustumCulled = false;
    m.count = 0;
    return m;
  }, []);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      halo.geometry.dispose();
      (halo.material as THREE.Material).dispose();
    },
    [mesh, halo],
  );

  const packets = useRef<Packet[]>([]);
  const spawnAcc = useRef<number[]>([]);

  const prepared = useMemo(
    () =>
      flows.map((f) => {
        const full = makeRoute(f.path, curveFor);
        const idx = f.stopAt ? f.path.indexOf(f.stopAt) : -1;
        const truncated = idx > 0 ? makeRoute(f.path.slice(0, idx + 1), curveFor) : null;
        return { flow: f, full, truncated, color: new THREE.Color(PACKET_COLOR[f.kind]) };
      }),
    [flows, curveFor],
  );

  useEffect(() => {
    spawnAcc.current = prepared.map(() => Math.random());
  }, [prepared]);

  const tmpM = useMemo(() => new THREE.Matrix4(), []);
  const tmpP = useMemo(() => new THREE.Vector3(), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const tmpS = useMemo(() => new THREE.Vector3(), []);
  const tmpC = useMemo(() => new THREE.Color(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const speedScale = reducedMotion ? 0.5 : 1;
    // spawn
    prepared.forEach((p, i) => {
      if (!p.full) return;
      spawnAcc.current[i] = (spawnAcc.current[i] ?? 0) + p.flow.rate * 0.7 * dt * speedScale;
      while (spawnAcc.current[i] >= 1) {
        spawnAcc.current[i] -= 1;
        if (packets.current.length >= MAX) break;
        const ratio = p.flow.stopAt ? (p.flow.stopRatio ?? 1) : 0;
        const stops = p.truncated && Math.random() < ratio;
        const spread = p.flow.spread ?? 0.06;
        packets.current.push({
          route: stops ? p.truncated! : p.full,
          d: 0,
          speed: (p.flow.speed ?? 4.2) * (0.9 + Math.random() * 0.2),
          color: p.color,
          burst: stops ? new THREE.Color(BURST_COLOR[p.flow.stopTone ?? "blocked"]) : null,
          burstT: 0,
          offset: new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread * 0.6, (Math.random() - 0.5) * spread),
          phase: "travel",
        });
      }
    });

    // advance + write instances
    let n = 0;
    let tn = 0;
    const locate = (route: Route, dist: number, out: THREE.Vector3) => {
      const { curves, cum, total } = route;
      const d = Math.min(Math.max(dist, 0), total - 1e-4);
      let k = curves.length - 1;
      while (k > 0 && cum[k] > d) k--;
      const len = (k + 1 < cum.length ? cum[k + 1] : total) - cum[k];
      return curves[k].getPointAt(Math.min(1, (d - cum[k]) / len), out);
    };
    const list = packets.current;
    for (let i = list.length - 1; i >= 0; i--) {
      const pk = list[i];
      let scale = 1;
      if (pk.phase === "travel") {
        pk.d += pk.speed * dt * speedScale;
        if (pk.d >= pk.route.total) {
          if (pk.burst) {
            pk.phase = "burst";
            pk.d = pk.route.total;
          } else {
            list.splice(i, 1);
            continue;
          }
        }
      }
      if (pk.phase === "burst") {
        pk.burstT += dt * speedScale;
        if (pk.burstT > 0.55) {
          list.splice(i, 1);
          continue;
        }
      }
      locate(pk.route, pk.d, tmpP);
      tmpP.add(pk.offset);
      if (pk.phase === "burst") {
        const t = pk.burstT / 0.55;
        scale = 1 + t * 2.6;
        tmpC.copy(pk.burst!).lerp(BG, t * t);
      } else tmpC.copy(pk.color);
      tmpS.setScalar(scale);
      tmpM.compose(tmpP, tmpQ, tmpS);
      mesh.setMatrixAt(n, tmpM);
      mesh.setColorAt(n, tmpC);
      n++;
      if (pk.phase === "travel") {
        for (let j = 1; j <= 2; j++) {
          if (pk.d - j * 0.17 <= 0) break;
          locate(pk.route, pk.d - j * 0.17, tmpP).add(pk.offset);
          tmpS.setScalar(1 - j * 0.28);
          tmpM.compose(tmpP, tmpQ, tmpS);
          halo.setMatrixAt(tn, tmpM);
          halo.setColorAt(tn, tmpC.copy(pk.color).lerp(BG, j * 0.33));
          tn++;
        }
      }
    }
    mesh.count = n;
    halo.count = tn;
    mesh.instanceMatrix.needsUpdate = true;
    halo.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (halo.instanceColor) halo.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <primitive object={halo} />
      <primitive object={mesh} />
    </>
  );
}
