"use client";

import { ContactShadows, Grid, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { Callout, Flow, NodeVisualState, PacketKind, Topology, Tunnel, Zone } from "@/lib/sim/types";
import { NODE_SCALE, NodeMesh } from "./NodeMesh";
import { Packets, type CurveFor } from "./Packets";
import { PACKET_COLOR, SCENE_BG, STATE_COLOR, TONE_COLOR } from "./palette";

export interface SceneState {
  nodeStates: Partial<Record<string, NodeVisualState>>;
  nodeNotes?: Partial<Record<string, string>>;
  flows: Flow[];
  tunnels?: Tunnel[];
  callout?: Callout;
}

export interface NetworkSceneProps {
  topology: Topology;
  state: SceneState;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  showLabels?: boolean;
  interactive?: boolean;
  autoRotate?: boolean;
  resetKey?: number;
  focusId?: string | null;
  className?: string;
  ariaLabel?: string;
}

const LIFT = 0.75;
const KIND_RANK: Record<PacketKind, number> = { normal: 0, encrypted: 1, suspicious: 2, attack: 3 };

/* ------------------------------------------------------------------ */
/* Label layer: plain DOM labels positioned by projecting 3D anchors.   */
/* Lives in the normal React tree (no nested roots), so mounting and    */
/* unmounting a Canvas is safe and labels stay inside its stacking box. */
/* ------------------------------------------------------------------ */

interface Anchor {
  key: string;
  pos: THREE.Vector3;
  center: boolean;
}
type LabelRegistry = RefObject<Map<string, HTMLElement>>;

function LabelProjector({ anchors, registry }: { anchors: Anchor[]; registry: LabelRegistry }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const map = registry.current;
    if (!map) return;
    for (const a of anchors) {
      const el = map.get(a.key);
      if (!el) continue;
      v.copy(a.pos).project(camera);
      if (v.z > 1 || v.z < -1) {
        el.style.opacity = "0";
        continue;
      }
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      const dist = camera.position.distanceTo(a.pos);
      const s = Math.min(1.1, Math.max(0.78, 22 / dist));
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) ${a.center ? "translate(-50%, -100%)" : ""} scale(${s.toFixed(3)})`;
      el.style.transformOrigin = a.center ? "50% 100%" : "0 0";
      el.style.opacity = "1";
    }
  });
  return null;
}

function useReducedMotion() {
  return useMemo(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
}

const ZONE_COLOR = { untrusted: "#e11d48", trusted: "#2563eb", neutral: "#64748b" } as const;

function ZonePlate({ zone }: { zone: Zone }) {
  const color = ZONE_COLOR[zone.tone];
  const [w, d] = zone.size;
  const shape = useMemo(() => {
    const r = 0.6;
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -d / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + d - r);
    s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    s.lineTo(x + r, y + d);
    s.quadraticCurveTo(x, y + d, x, y + d - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }, [w, d]);
  const outline = useMemo(() => shape.getPoints(12).map((p) => new THREE.Vector3(p.x, 0, p.y)), [shape]);
  return (
    <group position={[zone.center[0], 0.005, zone.center[1]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <shapeGeometry args={[shape]} />
        <meshBasicMaterial color={color} transparent opacity={0.045} depthWrite={false} />
      </mesh>
      <Line points={[...outline, outline[0]]} color={color} transparent opacity={0.45} lineWidth={1.4} dashed dashSize={0.35} gapSize={0.25} />
    </group>
  );
}

/** Frames the whole topology for the current viewport aspect, along the authored view direction. */
function CameraRig({ topology, resetKey, focusId, controls }: { topology: Topology; resetKey?: number; focusId?: string | null; controls: RefObject<OrbitControlsImpl | null> }) {
  const { camera, size } = useThree();
  const goal = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    const cam = topology.camera ?? { position: [0, 12, 16] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
    const dir = new THREE.Vector3(...cam.position).sub(new THREE.Vector3(...cam.target)).normalize();
    // Keep a slightly lower, more cinematic angle so characters read from the side.
    // Keep a slightly lower, more cinematic angle so characters read from the side.
    if (dir.y > 0.55) {
      const flat = Math.hypot(dir.x, dir.z) || 1;
      dir.set((dir.x / flat) * 0.835, 0.55, (dir.z / flat) * 0.835).normalize();
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const n of topology.nodes) {
      minX = Math.min(minX, n.position[0]);
      maxX = Math.max(maxX, n.position[0]);
      minZ = Math.min(minZ, n.position[2]);
      maxZ = Math.max(maxZ, n.position[2]);
    }
    const target = new THREE.Vector3((minX + maxX) / 2, 0.6, (minZ + maxZ) / 2);
    // Points that must stay on screen: each node's footprint and label height.
    const pts: THREE.Vector3[] = [];
    for (const n of topology.nodes) {
      const [x, , z] = n.position;
      const r = 1.1 * NODE_SCALE;
      for (const [dx, dz] of [[-r, 0], [r, 0], [0, -r], [0, r]]) pts.push(new THREE.Vector3(x + dx, 0, z + dz));
      pts.push(new THREE.Vector3(x, 2.3 * NODE_SCALE, z));
    }
    const persp = camera as THREE.PerspectiveCamera;
    persp.aspect = Math.max(0.3, size.width / Math.max(1, size.height));
    persp.updateProjectionMatrix();
    const v = new THREE.Vector3();
    const fits = (d: number) => {
      persp.position.copy(target).addScaledVector(dir, d);
      persp.lookAt(target);
      persp.updateMatrixWorld();
      return pts.every((p) => {
        v.copy(p).project(persp);
        return Math.abs(v.x) <= 0.8 && v.y <= 0.78 && v.y >= -0.9;
      });
    };
    let lo = 5;
    let hi = 140;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    persp.position.copy(target).addScaledVector(dir, hi);
    persp.lookAt(target);
    if (controls.current) {
      controls.current.target.copy(target);
      controls.current.update();
    }
    goal.current = null;
  }, [resetKey, topology, size.width, size.height, camera, controls]);

  useEffect(() => {
    if (!focusId) return;
    const n = topology.nodes.find((x) => x.id === focusId);
    if (n) goal.current = new THREE.Vector3(n.position[0], 0.5, n.position[2]);
  }, [focusId, topology]);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c || !goal.current) return;
    const delta = goal.current.clone().sub(c.target).multiplyScalar(Math.min(1, dt * 4));
    c.target.add(delta);
    camera.position.add(delta);
    c.update();
    if (delta.lengthSq() < 1e-6) goal.current = null;
  });
  return null;
}

function SceneContent(props: NetworkSceneProps & { reducedMotion: boolean; anchors: Anchor[]; registry: LabelRegistry }) {
  const { topology, state, selectedId, onSelect, interactive = true, autoRotate, resetKey, focusId, reducedMotion, anchors, registry } = props;
  const controls = useRef<OrbitControlsImpl | null>(null);
  const pos = useMemo(() => Object.fromEntries(topology.nodes.map((n) => [n.id, new THREE.Vector3(...n.position)])), [topology]);

  const curveCache = useRef(new Map<string, THREE.QuadraticBezierCurve3>());
  useEffect(() => curveCache.current.clear(), [topology]);
  const curveFor = useCallback<CurveFor>(
    (a, b) => {
      const key = `${a}|${b}`;
      const hit = curveCache.current.get(key);
      if (hit) return hit;
      const pa = pos[a];
      const pb = pos[b];
      if (!pa || !pb) return null;
      const s = new THREE.Vector3(pa.x, LIFT, pa.z);
      const e = new THREE.Vector3(pb.x, LIFT, pb.z);
      const mid = s.clone().add(e).multiplyScalar(0.5);
      mid.y += 0.3 + s.distanceTo(e) * 0.07;
      const c = new THREE.QuadraticBezierCurve3(s, mid, e);
      curveCache.current.set(key, c);
      return c;
    },
    [pos],
  );

  const active = useMemo(() => {
    const m = new Map<string, PacketKind>();
    for (const f of state.flows) {
      const end = f.stopAt && (f.stopRatio ?? 1) >= 1 ? f.path.indexOf(f.stopAt) : f.path.length - 1;
      for (let i = 0; i < Math.max(0, end); i++) {
        const k = [f.path[i], f.path[i + 1]].sort().join("|");
        const prev = m.get(k);
        if (!prev || KIND_RANK[f.kind] > KIND_RANK[prev]) m.set(k, f.kind);
      }
    }
    return m;
  }, [state.flows]);

  const linkSet = useMemo(() => {
    const seen = new Set<string>();
    const list: { a: string; b: string; dashed?: boolean; implicit?: boolean }[] = [];
    for (const l of topology.links) {
      seen.add([l.from, l.to].sort().join("|"));
      list.push({ a: l.from, b: l.to, dashed: l.dashed });
    }
    for (const k of active.keys()) {
      if (!seen.has(k)) {
        const [a, b] = k.split("|");
        list.push({ a, b, implicit: true });
      }
    }
    return list;
  }, [topology.links, active]);

  const tunnels = useMemo(
    () =>
      (state.tunnels ?? []).map((t) => {
        const path = new THREE.CurvePath<THREE.Vector3>();
        for (let i = 0; i < t.path.length - 1; i++) {
          const c = curveFor(t.path[i], t.path[i + 1]);
          if (c) path.add(c);
        }
        return { tone: t.tone, geo: path.curves.length ? new THREE.TubeGeometry(path, 24 * path.curves.length, 0.16, 10, false) : null, key: t.path.join(">") + t.tone };
      }),
    [state.tunnels, curveFor],
  );
  useEffect(() => () => tunnels.forEach((t) => t.geo?.dispose()), [tunnels]);

  return (
    <>
      <color attach="background" args={[SCENE_BG]} />
      <fog attach="fog" args={[SCENE_BG, 34, 80]} />
      <ambientLight intensity={0.9} />
      <hemisphereLight args={["#ffffff", "#c9d4e4", 0.9]} />
      <directionalLight
        position={[9, 18, 12]}
        intensity={1.9}
        color="#fffaf0"
        castShadow
        shadow-mapSize={[1536, 1536]}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-camera-near={1}
        shadow-camera-far={60}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      <directionalLight position={[-12, 8, -6]} intensity={0.45} color="#dbe7ff" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial color="#edf1f7" roughness={1} metalness={0} />
      </mesh>
      <Grid args={[80, 80]} cellSize={1} cellThickness={0.6} cellColor="#d9e0eb" sectionSize={5} sectionThickness={1} sectionColor="#c5cfdd" fadeDistance={60} fadeStrength={1.6} infiniteGrid />
      <ContactShadows position={[0, 0.002, 0]} scale={60} far={4} blur={2.4} opacity={0.35} resolution={1024} frames={1} color="#1e293b" />

      {topology.zones?.map((z) => <ZonePlate key={z.id} zone={z} />)}

      {linkSet.map((l) => {
        const c = curveFor(l.a, l.b);
        if (!c) return null;
        const kind = active.get([l.a, l.b].sort().join("|"));
        return (
          <Line
            key={`${l.a}-${l.b}`}
            points={c.getPoints(28)}
            color={kind ? PACKET_COLOR[kind] : "#b3c0d3"}
            transparent
            opacity={kind ? (l.implicit ? 0.4 : 0.75) : l.dashed ? 0.35 : 0.55}
            lineWidth={kind ? 2.2 : 1.3}
            dashed={l.dashed || l.implicit}
            dashSize={0.25}
            gapSize={0.18}
          />
        );
      })}

      {tunnels.map(
        (t) =>
          t.geo && (
            <mesh key={t.key} geometry={t.geo}>
              <meshBasicMaterial color={t.tone === "secure" ? "#6366f1" : "#e11d48"} transparent opacity={0.16} depthWrite={false} toneMapped={false} />
            </mesh>
          ),
      )}

      <Packets flows={state.flows} curveFor={curveFor} reducedMotion={reducedMotion} />

      {topology.nodes.map((n) => (
        <NodeMesh
          key={n.id}
          node={n}
          state={state.nodeStates[n.id] ?? "idle"}
          selected={selectedId === n.id}
          interactive={interactive}
          onSelect={onSelect ? (id) => onSelect(id === selectedId ? null : id) : undefined}
        />
      ))}

      <LabelProjector anchors={anchors} registry={registry} />

      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={interactive}
        enableZoom={interactive}
        enableRotate={interactive || !!autoRotate}
        autoRotate={!!autoRotate && !reducedMotion}
        autoRotateSpeed={0.35}
        minDistance={5}
        maxDistance={90}
        maxPolarAngle={Math.PI * 0.44}
        minPolarAngle={Math.PI * 0.08}
      />
      <CameraRig topology={topology} resetKey={resetKey} focusId={focusId} controls={controls} />

    </>
  );
}

export default function NetworkScene(props: NetworkSceneProps) {
  const reducedMotion = useReducedMotion();
  const { topology, state, showLabels = true, selectedId } = props;
  const registry = useRef(new Map<string, HTMLElement>());
  const bind = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) registry.current.set(key, el);
      else registry.current.delete(key);
    },
    [],
  );

  const anchors = useMemo<Anchor[]>(() => {
    if (!showLabels) return [];
    const a: Anchor[] = topology.nodes.map((n) => ({ key: `n:${n.id}`, pos: new THREE.Vector3(n.position[0], 2.05 * (n.scale ?? 1) * NODE_SCALE, n.position[2]), center: true }));
    for (const z of topology.zones ?? []) a.push({ key: `z:${z.id}`, pos: new THREE.Vector3(z.center[0] - z.size[0] / 2 + 0.3, 0, z.center[1] - z.size[1] / 2 + 0.3), center: false });
    return a;
  }, [topology, showLabels]);

  return (
    <div className={`${props.className ?? "absolute inset-0"} isolate overflow-hidden`} role="img" aria-label={props.ariaLabel ?? "Interactive 3D network visualization"}>
      <Canvas
        dpr={[1, 1.75]}
        shadows="percentage"
        gl={{ antialias: true, powerPreference: "high-performance", toneMapping: THREE.NeutralToneMapping }}
        camera={{ position: topology.camera?.position ?? [0, 12, 16], fov: topology.camera?.fov ?? 42, near: 0.1, far: 200 }}
        onPointerMissed={() => props.onSelect?.(null)}
      >
        <Suspense fallback={null}>
          <SceneContent {...props} reducedMotion={reducedMotion} anchors={anchors} registry={registry} />
        </Suspense>
      </Canvas>

      {showLabels && (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {topology.zones?.map((z) => {
            const color = ZONE_COLOR[z.tone];
            return (
              <div key={z.id} ref={bind(`z:${z.id}`)} className="absolute left-0 top-0 will-change-transform" style={{ opacity: 0 }}>
                <div className="cl-zone-label" style={{ color }}>{z.label}</div>
              </div>
            );
          })}
          {topology.nodes.map((n) => {
            const st = state.nodeStates[n.id] ?? "idle";
            const note = state.nodeNotes?.[n.id];
            const callout = state.callout?.node === n.id ? state.callout : undefined;
            if (n.quiet && selectedId !== n.id && !callout) return null;
            return (
              <div key={n.id} ref={bind(`n:${n.id}`)} className="absolute left-0 top-0 will-change-transform" style={{ opacity: 0 }}>
                <div className="flex flex-col items-center gap-1">
                  {callout && (
                    <div key={callout.text} className="cl-callout" style={{ ["--c" as string]: TONE_COLOR[callout.tone] }}>
                      {callout.text}
                    </div>
                  )}
                  <div className={`cl-node-label ${selectedId === n.id ? "is-selected" : ""} ${st === "disabled" ? "is-dim" : ""}`}>
                    <span className="cl-node-dot" style={{ background: STATE_COLOR[st] }} />
                    {n.label}
                    {note && <span className="cl-node-note">{note}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
