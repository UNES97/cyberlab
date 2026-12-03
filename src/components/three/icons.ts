/**
 * 3D icon library. Each node kind is a set of flat 2D silhouettes
 * (THREE.Shape) that are extruded with bevels into glossy, chunky icons.
 * Coordinates live roughly in [-0.5, 0.5]. Layers stack front-to-back.
 */
import * as THREE from "three";
import type { NodeKind } from "@/lib/sim/types";

type Drawable = THREE.Path | THREE.Shape;

/* ---------------- primitive builders ---------------- */

function drawRRect(p: Drawable, x: number, y: number, w: number, h: number, r: number) {
  const l = x - w / 2;
  const b = y - h / 2;
  r = Math.min(r, w / 2, h / 2);
  p.moveTo(l + r, b);
  p.lineTo(l + w - r, b);
  p.quadraticCurveTo(l + w, b, l + w, b + r);
  p.lineTo(l + w, b + h - r);
  p.quadraticCurveTo(l + w, b + h, l + w - r, b + h);
  p.lineTo(l + r, b + h);
  p.quadraticCurveTo(l, b + h, l, b + h - r);
  p.lineTo(l, b + r);
  p.quadraticCurveTo(l, b, l + r, b);
  return p;
}
const rrect = (x: number, y: number, w: number, h: number, r: number) => drawRRect(new THREE.Shape(), x, y, w, h, r) as THREE.Shape;

const circle = (x: number, y: number, r: number) => {
  const s = new THREE.Shape();
  s.absarc(x, y, r, 0, Math.PI * 2, false);
  return s;
};
const circleHole = (x: number, y: number, r: number) => {
  const p = new THREE.Path();
  p.absarc(x, y, r, 0, Math.PI * 2, true);
  return p;
};
const ellipse = (x: number, y: number, rx: number, ry: number) => {
  const s = new THREE.Shape();
  s.absellipse(x, y, rx, ry, 0, Math.PI * 2, false, 0);
  return s;
};
const ellipseHole = (x: number, y: number, rx: number, ry: number) => {
  const p = new THREE.Path();
  p.absellipse(x, y, rx, ry, 0, Math.PI * 2, true, 0);
  return p;
};
/** A rounded-end stroke from (x1,y1) to (x2,y2). */
function bar(x1: number, y1: number, x2: number, y2: number, w: number) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const r = w / 2;
  const s = new THREE.Shape();
  s.absarc(x2, y2, r, a - Math.PI / 2, a + Math.PI / 2, false);
  s.absarc(x1, y1, r, a + Math.PI / 2, a + (3 * Math.PI) / 2, false);
  s.closePath();
  return s;
}
function poly(pts: [number, number][]) {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}
function arcBand(cx: number, cy: number, rIn: number, rOut: number, a0: number, a1: number) {
  const s = new THREE.Shape();
  s.absarc(cx, cy, rOut, a0, a1, false);
  s.absarc(cx, cy, rIn, a1, a0, true);
  s.closePath();
  return s;
}
/** Lower-half elliptical ribbon (database bands). */
function ribbon(cy: number, rx: number, ry: number, t: number) {
  const s = new THREE.Shape();
  const n = 28;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const x = rx * Math.cos(a);
    const y = cy + ry * Math.sin(a);
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  for (let i = n; i >= 0; i--) {
    const a = Math.PI + (i / n) * Math.PI;
    s.lineTo(rx * Math.cos(a), cy + ry * Math.sin(a) + t);
  }
  s.closePath();
  return s;
}

/* ---------------- icon definitions ---------------- */

export type Paint = "body" | "body2" | "white" | "dark" | "accent" | "eye" | "flame" | "flame2" | "soft";

export interface IconLayer {
  shapes: THREE.Shape[];
  paint: Paint;
  /** "body" layers are thick; "detail" layers sit on the front face. */
  kind: "body" | "detail" | "recess";
}

export interface IconDef {
  body: string;
  body2?: string;
  layers: IconLayer[];
}

const shieldShape = (s = 1) => {
  const p = new THREE.Shape();
  p.moveTo(0, 0.46 * s);
  p.quadraticCurveTo(0.22 * s, 0.42 * s, 0.4 * s, 0.33 * s);
  p.lineTo(0.38 * s, -0.02 * s);
  p.quadraticCurveTo(0.32 * s, -0.32 * s, 0, -0.48 * s);
  p.quadraticCurveTo(-0.32 * s, -0.32 * s, -0.38 * s, -0.02 * s);
  p.lineTo(-0.4 * s, 0.33 * s);
  p.quadraticCurveTo(-0.22 * s, 0.42 * s, 0, 0.46 * s);
  return p;
};
const boltShape = (k = 1) =>
  poly(
    (
      [
        [0.06, 0.4],
        [-0.22, -0.03],
        [-0.03, -0.03],
        [-0.09, -0.4],
        [0.22, 0.06],
        [0.03, 0.06],
      ] as [number, number][]
    ).map(([x, y]) => [x * k, y * k]),
  );
const cloudShape = () => {
  const s = new THREE.Shape();
  s.moveTo(-0.3, -0.26);
  s.lineTo(0.3, -0.26);
  s.absarc(0.3, -0.06, 0.2, -Math.PI / 2, 1.15, false);
  s.absarc(0.04, 0.06, 0.29, 0.25, 2.8, false);
  s.absarc(-0.3, -0.04, 0.22, 1.7, (3 * Math.PI) / 2, false);
  s.closePath();
  return s;
};
const flameShape = (k = 1, dy = 0) => {
  const f = new THREE.Shape();
  f.moveTo(0, 0.5 * k + dy);
  f.bezierCurveTo(0.14 * k, 0.36 * k + dy, 0.3 * k, 0.28 * k + dy, 0.24 * k, 0.12 * k + dy);
  f.bezierCurveTo(0.19 * k, 0.0 + dy, -0.19 * k, 0.0 + dy, -0.24 * k, 0.12 * k + dy);
  f.bezierCurveTo(-0.3 * k, 0.28 * k + dy, -0.1 * k, 0.34 * k + dy, 0, 0.5 * k + dy);
  return f;
};

function translate(s: THREE.Shape, dx: number, dy: number) {
  const pts = s.getPoints(40).map((p) => new THREE.Vector2(p.x + dx, p.y + dy));
  return new THREE.Shape(pts);
}

function build(kind: NodeKind): IconDef {
  switch (kind) {
    case "client": {
      const torso = new THREE.Shape();
      torso.moveTo(-0.4, -0.5);
      torso.lineTo(-0.4, -0.2);
      torso.quadraticCurveTo(-0.4, 0.04, -0.14, 0.04);
      torso.lineTo(0.14, 0.04);
      torso.quadraticCurveTo(0.4, 0.04, 0.4, -0.2);
      torso.lineTo(0.4, -0.5);
      torso.closePath();
      return {
        body: "#3b82f6",
        body2: "#93c5fd",
        layers: [
          { shapes: [torso], paint: "body", kind: "body" },
          { shapes: [circle(0, 0.28, 0.2)], paint: "body2", kind: "body" },
          { shapes: [rrect(0, -0.3, 0.3, 0.05, 0.025)], paint: "accent", kind: "detail" },
        ],
      };
    }
    case "mobile":
      return {
        body: "#1e293b",
        layers: [
          { shapes: [rrect(0, 0, 0.56, 0.96, 0.12)], paint: "body", kind: "body" },
          { shapes: [rrect(0, 0.03, 0.44, 0.72, 0.06)], paint: "accent", kind: "detail" },
          { shapes: [rrect(0, -0.405, 0.14, 0.035, 0.017)], paint: "white", kind: "detail" },
        ],
      };
    case "attacker": {
      /** Hooded figure: pointed hood flowing into broad shoulders. */
      const figure = (k: number, withFace: boolean) => {
        const s = new THREE.Shape();
        const P = (x: number, y: number): [number, number] => [x * k, y * k];
        s.moveTo(...P(-0.5, -0.5));
        s.lineTo(...P(-0.5, -0.3));
        s.quadraticCurveTo(...P(-0.49, -0.13), ...P(-0.29, -0.1));
        s.quadraticCurveTo(...P(-0.35, 0.36), ...P(0, 0.5));
        s.quadraticCurveTo(...P(0.35, 0.36), ...P(0.29, -0.1));
        s.quadraticCurveTo(...P(0.49, -0.13), ...P(0.5, -0.3));
        s.lineTo(...P(0.5, -0.5));
        s.closePath();
        // Face opening stays the same size at any scale so every layer lines up.
        if (withFace) s.holes.push(ellipseHole(0, 0.06, 0.165, 0.2));
        return s;
      };
      return {
        body: "#1e293b",
        // red outline layer around the whole silhouette
        body2: "#e11d48",
        layers: [
          { shapes: [figure(1, true)], paint: "body", kind: "body" },
          { shapes: [figure(1.1, true)], paint: "body2", kind: "recess" },
          { shapes: [ellipse(0, 0.06, 0.18, 0.215)], paint: "dark", kind: "recess" },
          { shapes: [bar(-0.115, 0.1, -0.03, 0.05, 0.075), bar(0.03, 0.05, 0.115, 0.1, 0.075)], paint: "eye", kind: "detail" },
        ],
      };
    }
    case "bot":
      return {
        body: "#64748b",
        layers: [
          {
            shapes: [rrect(0, -0.08, 0.8, 0.62, 0.17), rrect(-0.46, -0.08, 0.1, 0.24, 0.04), rrect(0.46, -0.08, 0.1, 0.24, 0.04), bar(0, 0.24, 0, 0.4, 0.05)],
            paint: "body",
            kind: "body",
          },
          { shapes: [circle(0, 0.44, 0.075)], paint: "accent", kind: "body" },
          { shapes: [rrect(0, -0.06, 0.58, 0.3, 0.13)], paint: "dark", kind: "detail" },
          { shapes: [circle(-0.13, -0.06, 0.065), circle(0.13, -0.06, 0.065)], paint: "eye", kind: "detail" },
        ],
      };
    case "server":
      return {
        body: "#334155",
        layers: [
          { shapes: [rrect(0, 0, 0.78, 1.0, 0.1)], paint: "body", kind: "body" },
          { shapes: [-0.29, 0, 0.29].map((y) => rrect(0, y, 0.62, 0.21, 0.05)), paint: "soft", kind: "detail" },
          { shapes: [-0.29, 0, 0.29].map((y) => circle(0.2, y, 0.04)), paint: "accent", kind: "detail" },
          { shapes: [-0.29, 0, 0.29].map((y) => bar(-0.22, y, -0.02, y, 0.035)), paint: "white", kind: "detail" },
        ],
      };
    case "database": {
      const cyl = new THREE.Shape();
      cyl.moveTo(-0.42, 0.32);
      cyl.lineTo(-0.42, -0.32);
      cyl.absellipse(0, -0.32, 0.42, 0.13, Math.PI, Math.PI * 2, false, 0);
      cyl.lineTo(0.42, 0.32);
      cyl.absellipse(0, 0.32, 0.42, 0.13, 0, Math.PI, false, 0);
      cyl.closePath();
      return {
        body: "#0891b2",
        body2: "#67e8f9",
        layers: [
          { shapes: [cyl], paint: "body", kind: "body" },
          { shapes: [ellipse(0, 0.32, 0.36, 0.09)], paint: "body2", kind: "detail" },
          { shapes: [ribbon(0.08, 0.42, 0.13, 0.045), ribbon(-0.14, 0.42, 0.13, 0.045)], paint: "white", kind: "detail" },
        ],
      };
    }
    case "firewall": {
      const mortar: THREE.Shape[] = [];
      [-0.36, -0.21, -0.06].forEach((y) => mortar.push(rrect(0, y, 0.8, 0.028, 0.012)));
      [
        [-0.13, -0.43, -0.36],
        [0.17, -0.43, -0.36],
        [0.02, -0.36, -0.21],
        [-0.26, -0.36, -0.21],
        [0.3, -0.36, -0.21],
        [-0.13, -0.21, -0.06],
        [0.17, -0.21, -0.06],
        [0.02, -0.06, 0.06],
        [-0.26, -0.06, 0.06],
        [0.3, -0.06, 0.06],
      ].forEach(([x, y0, y1]) => mortar.push(rrect(x, (y0 + y1) / 2, 0.028, y1 - y0 - 0.02, 0.012)));
      return {
        body: "#ea580c",
        body2: "#fed7aa",
        layers: [
          { shapes: [rrect(0, -0.19, 0.92, 0.56, 0.07)], paint: "body", kind: "body" },
          { shapes: [flameShape(0.8, 0.11)], paint: "flame", kind: "body" },
          { shapes: mortar, paint: "body2", kind: "detail" },
          { shapes: [flameShape(0.45, 0.14)], paint: "flame2", kind: "detail" },
        ],
      };
    }
    case "waf":
      return {
        body: "#4f46e5",
        layers: [
          { shapes: [shieldShape(1)], paint: "body", kind: "body" },
          { shapes: [bar(-0.17, 0.0, -0.04, -0.13, 0.08), bar(-0.04, -0.13, 0.2, 0.15, 0.08)], paint: "white", kind: "detail" },
        ],
      };
    case "internet": {
      const lat = 2 * Math.sqrt(0.44 * 0.44 - 0.22 * 0.22);
      const merid = ellipse(0, 0, 0.21, 0.44);
      merid.holes.push(ellipseHole(0, 0, 0.165, 0.395));
      const rim = circle(0, 0, 0.46);
      rim.holes.push(circleHole(0, 0, 0.415));
      return {
        body: "#2563eb",
        layers: [
          { shapes: [circle(0, 0, 0.46)], paint: "body", kind: "body" },
          {
            shapes: [merid, rim, rrect(0, 0, 0.84, 0.045, 0.02), rrect(0, 0.22, lat - 0.04, 0.045, 0.02), rrect(0, -0.22, lat - 0.04, 0.045, 0.02), rrect(0, 0, 0.045, 0.84, 0.02)],
            paint: "white",
            kind: "detail",
          },
        ],
      };
    }
    case "cdn":
      return {
        body: "#38bdf8",
        layers: [
          { shapes: [cloudShape()], paint: "body", kind: "body" },
          { shapes: [translate(boltShape(0.55), 0.02, -0.02)], paint: "white", kind: "detail" },
        ],
      };
    case "router":
      return {
        body: "#0d9488",
        layers: [
          { shapes: [rrect(0, -0.2, 0.92, 0.36, 0.1), bar(-0.28, -0.04, -0.36, 0.38, 0.06), bar(0.28, -0.04, 0.36, 0.38, 0.06)], paint: "body", kind: "body" },
          { shapes: [circle(-0.36, 0.42, 0.06), circle(0.36, 0.42, 0.06)], paint: "accent", kind: "body" },
          { shapes: [-0.27, -0.13, 0.01].map((x) => circle(x, -0.2, 0.04)), paint: "accent", kind: "detail" },
          { shapes: [0.16, 0.22, 0.28].map((x) => rrect(x, -0.2, 0.025, 0.16, 0.012)), paint: "white", kind: "detail" },
        ],
      };
    case "wifi":
      return {
        body: "#0d9488",
        layers: [
          {
            shapes: [arcBand(0, -0.34, 0.2, 0.29, Math.PI / 4, (3 * Math.PI) / 4), arcBand(0, -0.34, 0.42, 0.51, Math.PI / 4, (3 * Math.PI) / 4), arcBand(0, -0.34, 0.64, 0.73, Math.PI / 4, (3 * Math.PI) / 4)],
            paint: "body",
            kind: "body",
          },
          { shapes: [circle(0, -0.34, 0.09)], paint: "accent", kind: "body" },
        ],
      };
    case "loadbalancer":
      return {
        body: "#7c3aed",
        layers: [
          { shapes: [circle(0, 0, 0.47)], paint: "body", kind: "body" },
          {
            shapes: [bar(-0.28, 0, -0.04, 0, 0.065), bar(-0.04, 0, 0.2, 0.2, 0.065), bar(-0.04, 0, 0.24, 0, 0.065), bar(-0.04, 0, 0.2, -0.2, 0.065), circle(0.22, 0.22, 0.07), circle(0.27, 0, 0.07), circle(0.22, -0.22, 0.07), circle(-0.29, 0, 0.07)],
            paint: "white",
            kind: "detail",
          },
        ],
      };
    case "api":
      return {
        body: "#9333ea",
        layers: [
          { shapes: [rrect(0, 0, 0.94, 0.8, 0.18)], paint: "body", kind: "body" },
          {
            shapes: [bar(-0.12, 0.16, -0.3, 0, 0.07), bar(-0.3, 0, -0.12, -0.16, 0.07), bar(0.12, 0.16, 0.3, 0, 0.07), bar(0.3, 0, 0.12, -0.16, 0.07), bar(0.06, 0.2, -0.06, -0.2, 0.06)],
            paint: "white",
            kind: "detail",
          },
        ],
      };
    case "auth":
      return {
        body: "#f59e0b",
        body2: "#94a3b8",
        layers: [
          { shapes: [arcBand(0, 0.1, 0.17, 0.27, 0, Math.PI), rrect(-0.22, 0.04, 0.1, 0.14, 0.02), rrect(0.22, 0.04, 0.1, 0.14, 0.02)], paint: "body2", kind: "body" },
          { shapes: [rrect(0, -0.2, 0.76, 0.58, 0.13)], paint: "body", kind: "body" },
          { shapes: [circle(0, -0.15, 0.07), rrect(0, -0.26, 0.05, 0.16, 0.02)], paint: "dark", kind: "detail" },
        ],
      };
    case "cache":
      return {
        body: "#db2777",
        layers: [
          { shapes: [rrect(0, 0, 0.86, 0.86, 0.2)], paint: "body", kind: "body" },
          { shapes: [boltShape(1.05)], paint: "white", kind: "detail" },
        ],
      };
    case "siem":
      return {
        body: "#1e293b",
        layers: [
          { shapes: [rrect(0, 0.1, 0.96, 0.66, 0.09), rrect(0, -0.32, 0.12, 0.2, 0.02), rrect(0, -0.44, 0.44, 0.07, 0.035)], paint: "body", kind: "body" },
          { shapes: [rrect(0, 0.1, 0.84, 0.54, 0.05)], paint: "dark", kind: "detail" },
          { shapes: [bar(-0.32, -0.04, -0.15, 0.14, 0.05), bar(-0.15, 0.14, 0, 0.02, 0.05), bar(0, 0.02, 0.15, 0.24, 0.05), bar(0.15, 0.24, 0.32, 0.12, 0.05)], paint: "accent", kind: "detail" },
        ],
      };
    case "dns": {
      const pin = new THREE.Shape();
      pin.moveTo(0, -0.5);
      pin.bezierCurveTo(-0.1, -0.32, -0.38, -0.1, -0.38, 0.1);
      pin.absarc(0, 0.1, 0.38, Math.PI, 0, true);
      pin.bezierCurveTo(0.38, -0.1, 0.1, -0.32, 0, -0.5);
      pin.holes.push(circleHole(0, 0.1, 0.15));
      return {
        body: "#8b5cf6",
        layers: [
          { shapes: [pin], paint: "body", kind: "body" },
          { shapes: [circle(0, 0.1, 0.1)], paint: "accent", kind: "recess" },
        ],
      };
    }
    case "mail":
      return {
        body: "#0284c7",
        layers: [
          { shapes: [rrect(0, -0.02, 0.92, 0.64, 0.09)], paint: "body", kind: "body" },
          { shapes: [bar(-0.36, 0.2, 0, -0.06, 0.07), bar(0, -0.06, 0.36, 0.2, 0.07)], paint: "white", kind: "detail" },
          { shapes: [circle(0.36, 0.26, 0.09)], paint: "accent", kind: "detail" },
        ],
      };
    case "backup":
      return {
        body: "#059669",
        body2: "#6ee7b7",
        layers: [
          { shapes: [rrect(0, -0.14, 0.84, 0.56, 0.1)], paint: "body", kind: "body" },
          { shapes: [rrect(0, 0.24, 0.94, 0.17, 0.06)], paint: "body2", kind: "body" },
          { shapes: [arcBand(0, -0.14, 0.11, 0.17, 0.5, 5.3), poly([[0.16, 0.0], [0.26, -0.14], [0.06, -0.14]])], paint: "white", kind: "detail" },
          { shapes: [rrect(0, 0.24, 0.3, 0.04, 0.02)], paint: "accent", kind: "detail" },
        ],
      };
    case "reflector":
      return {
        body: "#f97316",
        layers: [
          { shapes: [poly([[-0.3, 0.13], [0.24, 0.36], [0.24, -0.36], [-0.3, -0.13]]), rrect(-0.36, 0, 0.14, 0.28, 0.04), bar(-0.12, -0.12, -0.05, -0.4, 0.09)], paint: "body", kind: "body" },
          { shapes: [arcBand(0.26, 0, 0.12, 0.17, -0.7, 0.7), arcBand(0.26, 0, 0.24, 0.29, -0.7, 0.7)], paint: "accent", kind: "body" },
        ],
      };
  }
}

/* ---------------- geometry ---------------- */

export const BODY_DEPTH = 0.2;
const BODY_BEVEL = 0.05;
export const FRONT_Z = BODY_DEPTH + BODY_BEVEL;

export interface BuiltLayer {
  geometry: THREE.BufferGeometry;
  paint: Paint;
  z: number;
}
export interface BuiltIcon {
  def: IconDef;
  layers: BuiltLayer[];
}

const cache = new Map<NodeKind, BuiltIcon>();

export function getIcon(kind: NodeKind): BuiltIcon {
  const hit = cache.get(kind);
  if (hit) return hit;
  const def = build(kind);
  let detailIndex = 0;
  const layers = def.layers.map((l, i) => {
    if (l.kind === "body") {
      const g = new THREE.ExtrudeGeometry(l.shapes, { depth: BODY_DEPTH - i * 0.004, bevelEnabled: true, bevelThickness: BODY_BEVEL, bevelSize: 0.04, bevelSegments: 5, curveSegments: 28 });
      return { geometry: g, paint: l.paint, z: i * 0.002 };
    }
    if (l.kind === "recess") {
      const g = new THREE.ExtrudeGeometry(l.shapes, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.01, bevelSegments: 2, curveSegments: 28 });
      return { geometry: g, paint: l.paint, z: 0.06 };
    }
    detailIndex++;
    const g = new THREE.ExtrudeGeometry(l.shapes, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2, curveSegments: 24 });
    return { geometry: g, paint: l.paint, z: FRONT_Z + 0.004 + detailIndex * 0.03 };
  });
  const built = { def, layers };
  cache.set(kind, built);
  return built;
}

/* ---------------- status badge ---------------- */

let badgeCache: { disc: THREE.BufferGeometry; bang: THREE.BufferGeometry; check: THREE.BufferGeometry } | null = null;
export function getBadge() {
  if (badgeCache) return badgeCache;
  const ex = (shapes: THREE.Shape[], depth: number) => new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 3, curveSegments: 24 });
  badgeCache = {
    disc: ex([circle(0, 0, 0.17)], 0.06),
    bang: ex([rrect(0, 0.035, 0.05, 0.14, 0.025), circle(0, -0.08, 0.03)], 0.015),
    check: ex([bar(-0.08, 0.0, -0.02, -0.06, 0.05), bar(-0.02, -0.06, 0.09, 0.07, 0.05)], 0.015),
  };
  return badgeCache;
}
