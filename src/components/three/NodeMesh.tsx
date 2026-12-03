"use client";

import { Billboard, RoundedBox } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { NodeVisualState, TopologyNode } from "@/lib/sim/types";
import { FRONT_Z, getBadge, getIcon, type Paint } from "./icons";
import { STATE_COLOR } from "./palette";

/** Kept for the scene's label/framing maths; tiles are drawn at their native size. */
export const NODE_SCALE = 1;

/* ---------------- shared materials ---------------- */

const glossyCache = new Map<string, THREE.MeshPhysicalMaterial>();
function glossy(color: string) {
  let m = glossyCache.get(color);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.18, sheen: 0.2 });
    glossyCache.set(color, m);
  }
  return m;
}
const glowCache = new Map<string, THREE.MeshBasicMaterial>();
function glow(color: string) {
  let m = glowCache.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    glowCache.set(color, m);
  }
  return m;
}
const soften = (hex: string, k: number) => "#" + new THREE.Color(hex).lerp(new THREE.Color("#ffffff"), k).getHexString();

const GHOST = new THREE.MeshStandardMaterial({ color: "#94a3b8", transparent: true, opacity: 0.22, depthWrite: false, roughness: 1 });
const TILE = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.4 });

/* ---------------- tile rim shape ---------------- */

const rimCache = new Map<boolean, THREE.ShapeGeometry>();
function roundedSquare(p: THREE.Path, w: number, r: number) {
  const l = -w / 2;
  p.moveTo(l + r, l);
  p.lineTo(-l - r, l);
  p.quadraticCurveTo(-l, l, -l, l + r);
  p.lineTo(-l, -l - r);
  p.quadraticCurveTo(-l, -l, -l - r, -l);
  p.lineTo(l + r, -l);
  p.quadraticCurveTo(l, -l, l, -l - r);
  p.lineTo(l, l + r);
  p.quadraticCurveTo(l, l, l + r, l);
  return p;
}
function getRim(thick: boolean) {
  let g = rimCache.get(thick);
  if (!g) {
    const outer = roundedSquare(new THREE.Shape(), 1.58, 0.12) as THREE.Shape;
    outer.holes.push(roundedSquare(new THREE.Path(), thick ? 1.4 : 1.47, 0.08));
    g = new THREE.ShapeGeometry(outer, 8);
    rimCache.set(thick, g);
  }
  return g;
}

/* ---------------- node ---------------- */

interface NodeProps {
  node: TopologyNode;
  state: NodeVisualState;
  selected: boolean;
  interactive: boolean;
  onSelect?: (id: string) => void;
}

function NodeMeshImpl({ node, state, selected, interactive, onSelect }: NodeProps) {
  const group = useRef<THREE.Group>(null);
  const icon = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const target = useMemo(() => new THREE.Color(STATE_COLOR[state]), [state]);
  const ghost = state === "disabled";
  const built = useMemo(() => getIcon(node.kind), [node.kind]);

  const accent = useMemo(() => new THREE.MeshBasicMaterial({ color: STATE_COLOR.idle, toneMapped: false }), []);
  const rim = useMemo(() => new THREE.MeshBasicMaterial({ color: STATE_COLOR.idle, toneMapped: false }), []);
  const halo = useMemo(() => new THREE.MeshBasicMaterial({ color: STATE_COLOR.idle, transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }), []);
  useEffect(
    () => () => {
      accent.dispose();
      rim.dispose();
      halo.dispose();
    },
    [accent, rim, halo],
  );

  const paintMat = (p: Paint): THREE.Material => {
    if (ghost) return GHOST;
    const def = built.def;
    switch (p) {
      case "body":
        return glossy(def.body);
      case "body2":
        return glossy(def.body2 ?? soften(def.body, 0.45));
      case "soft":
        return glossy(soften(def.body, 0.22));
      case "white":
        return glossy("#ffffff");
      case "dark":
        return glossy("#0b1220");
      case "accent":
        return accent;
      case "eye":
        return glow("#ff2d55");
      case "flame":
        return glow("#ff7a1a");
      case "flame2":
        return glow("#ffd23f");
    }
  };

  const badge =
    state === "compromised" || state === "vulnerable"
      ? { color: "#e11d48", symbol: "bang" as const }
      : state === "overloaded" || state === "degraded"
        ? { color: "#f59e0b", symbol: "bang" as const }
        : state === "protected" || state === "blocking"
          ? { color: "#10b981", symbol: "check" as const }
          : null;
  const badgeGeo = getBadge();
  const alarming = state === "compromised" || state === "vulnerable" || state === "overloaded";

  useFrame((frame, dt) => {
    const t = frame.clock.elapsedTime;
    rim.color.lerp(target, Math.min(1, dt * 6));
    accent.color.copy(rim.color);
    halo.color.copy(rim.color);
    let o = 0.1;
    if (state === "vulnerable") o = 0.14 + 0.14 * (0.5 + 0.5 * Math.sin(t * 4));
    if (state === "compromised") o = 0.26 + 0.1 * Math.sin(t * 8);
    if (state === "overloaded") o = 0.18 + 0.14 * Math.abs(Math.sin(t * 8));
    if (state === "protected" || state === "blocking") o = 0.18;
    if (state === "disabled") o = 0.04;
    if (selected) o = Math.max(o, 0.28);
    else if (hovered) o = Math.max(o, 0.2);
    halo.opacity = o;
    if (group.current) {
      const j = state === "overloaded" ? 0.02 : 0;
      group.current.position.set(node.position[0] + (Math.random() - 0.5) * j, node.position[1], node.position[2] + (Math.random() - 0.5) * j);
    }
    if (icon.current) {
      const s = icon.current.scale.x + ((hovered || selected ? 1.08 : 1) - icon.current.scale.x) * Math.min(1, dt * 10);
      icon.current.scale.setScalar(s);
      icon.current.position.y = Math.sin(t * 1.6 + node.position[0] * 0.7) * 0.04;
    }
  });

  const handle = interactive
    ? {
        onClick: (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onSelect?.(node.id);
        },
        onPointerOver: (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        },
        onPointerOut: () => {
          setHovered(false);
          document.body.style.cursor = "";
        },
      }
    : {};

  return (
    <group ref={group} position={node.position} scale={node.scale ?? 1}>
      {/* tile */}
      <RoundedBox args={[1.7, 0.2, 1.7]} radius={0.09} smoothness={4} position={[0, 0.1, 0]} material={TILE} receiveShadow castShadow />
      <mesh material={rim} geometry={getRim(alarming || selected)} position={[0, 0.202, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh material={halo} position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.7, 48]} />
      </mesh>

      {/* icon */}
      <Billboard position={[0, 0.98, 0]} lockX lockZ>
        <group ref={icon}>
          <group scale={1.32} position={[0, 0, -FRONT_Z * 0.66]}>
            {built.layers.map((l, i) => (
              <mesh key={i} geometry={l.geometry} material={paintMat(l.paint)} position={[0, 0, l.z]} castShadow={!ghost} />
            ))}
          </group>
          {badge && !ghost && (
            <group position={[0.6, 0.58, FRONT_Z * 0.7]}>
              <mesh geometry={badgeGeo.disc} material={glossy(badge.color)} castShadow />
              <mesh geometry={badge.symbol === "bang" ? badgeGeo.bang : badgeGeo.check} material={glossy("#ffffff")} position={[0, 0, 0.075]} />
            </group>
          )}
        </group>
      </Billboard>

      {/* generous invisible hit area */}
      <mesh {...handle} position={[0, 0.9, 0]}>
        <cylinderGeometry args={[0.95, 0.95, 1.9, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

export const NodeMesh = memo(NodeMeshImpl);
