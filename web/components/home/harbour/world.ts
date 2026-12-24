import {
  BoxGeometry,
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LineSegments,
  MathUtils,
  Matrix4,
  Mesh,
  Object3D,
  Scene,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RisoMaterial } from "@datacrusade1999/riso-tape/three";
import { HarbourMaterial, KeyLineMaterial } from "./material";

type Point = [number, number, number];
type Pair = [ink: string, shade: string];

const INK = "#0a0a0f";
const PAPER = "#ffffff";
const RED = "#ff4326";
const BLUE = "#1a0be0";
const YELLOW = "#ffc400";
const LIT = "#fff0b8";

/** What each ink prints by day and by night. The colours are globals.css's. */
const INKS = {
  red: { day: [RED, INK], night: [RED, INK] },
  body: { day: ["#2b2b33", INK], night: [YELLOW, INK] },
  dark: { day: [INK, "#2b2b33"], night: [INK, "#4a4a5c"] },
  steel: { day: [INK, "#2b2b33"], night: [RED, INK] },
  paper: { day: [PAPER, "#2b2b33"], night: [PAPER, BLUE] },
  accent: { day: [BLUE, INK], night: ["#8b9bff", INK] },
  glass: { day: [INK, INK], night: [LIT, LIT] },
  quay: { day: [PAPER, INK], night: [PAPER, INK] },
} satisfies Record<string, { day: Pair; night: Pair }>;

type Ink = keyof typeof INKS;

/** The line along each ink's edges, by day and by night. */
const LINES: Record<Ink, [day: string, night: string]> = {
  red: [INK, INK],
  body: [PAPER, INK],
  dark: [PAPER, PAPER],
  steel: [PAPER, INK],
  paper: [INK, BLUE],
  accent: [PAPER, INK],
  glass: [PAPER, INK],
  quay: [INK, INK],
};
/** Edges flatter than this, in degrees, are the facets of something round. */
const HARD_EDGE = 50;
/** In CSS pixels. Finer than riso-tape's 2: the harbour is small, and coarse
 * dots eat its shapes. */
const DOT = 1;
const BEAM_DOT = 2;

/** What moves, by its place in the list of matrices. */
const FIXED = 0;
const WHEEL = 1;
const RINGS = [2, 3];
const SHIP = 4;
const BUOYS = [5, 6, 7];
const PART_COUNT = 8;

/** The height of the quay, and where each project's building stands on it. */
const QUAY = 0.7;
const SITE = [-10.4, -3.6, 3.5, 10.3];
const BUOY_X = [-6.6, -1.4, 3.8];
/** How far past its buoy the ship stops. */
const PAST = 3.3;

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new BoxGeometry(w, h, d).translate(x, y + h / 2, z);

const cylinder = (top: number, bottom: number, h: number, x: number, y: number, z: number, n = 20) =>
  new CylinderGeometry(top, bottom, h, n).translate(x, y + h / 2, z);

/** A square bar from one point to another. */
function bar(from: Point, to: Point, thickness: number) {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const at = new Object3D();
  at.position.copy(a).lerp(b, 0.5);
  at.lookAt(b);
  at.updateMatrix();
  const made = new BoxGeometry(thickness, thickness, a.distanceTo(b)).applyMatrix4(at.matrix);
  // Too thin to have lines along it.
  made.userData.plain = true;
  return made;
}

/** An outline given depth, centred on z. */
function prism(outline: [number, number][], depth: number, x: number, y: number, z: number) {
  const shape = new Shape();
  outline.forEach(([a, b], i) => (i ? shape.lineTo(a, b) : shape.moveTo(a, b)));
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(x, y, z - depth / 2);
}

function merge(list: BufferGeometry[]) {
  return mergeGeometries(
    list.map((geometry) => {
      const plain = geometry.index ? geometry.toNonIndexed() : geometry;
      plain.deleteAttribute("uv");
      return plain;
    }),
  );
}

export type Mode = "day" | "night";

export type Pose = {
  time: number;
  /** Turn of the wheel, in radians. */
  spin: number;
  shipX: number;
  /** The mast is the project being looked at. */
  calling: boolean;
};

/** Where the ship stops for each of the three steps. */
export const STOPS = BUOY_X.map((x) => x + PAST);

/** The harbour: one mesh for each ink, whatever moves. */
export function createWorld() {
  const pieces = Object.fromEntries(Object.keys(INKS).map((ink) => [ink, []])) as unknown as Record<
    Ink,
    BufferGeometry[]
  >;
  const inks = Object.keys(INKS) as Ink[];
  const edges: BufferGeometry[] = [];
  const mark = (geometry: BufferGeometry, name: string, value: number) => {
    const { count } = geometry.attributes.position;
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(count).fill(value), 1));
  };
  const add = (ink: Ink, part: number, ...list: BufferGeometry[]) => {
    for (const piece of list) {
      if (!piece.userData.plain) {
        const lines = new EdgesGeometry(piece, HARD_EDGE);
        mark(lines, "part", part);
        mark(lines, "ink", inks.indexOf(ink));
        if (lines.attributes.position.count > 0) edges.push(lines);
      }
      mark(piece, "part", part);
      pieces[ink].push(piece);
    }
  };

  // The quay, with a round pier for the lighthouse, and its bollards.
  add("quay", FIXED, box(29, QUAY, 8.4, 0, 0, -4.2), cylinder(2.7, 2.7, QUAY, SITE[0], 0, 0.3, 36));
  for (let x = -7; x <= 14; x += 2.1) add("dark", FIXED, cylinder(0.13, 0.17, 0.4, x, QUAY, -0.35, 10));

  // This website: a lighthouse and its keeper's house.
  const light: Point = [SITE[0], QUAY, 0.2];
  const [lx, , lz] = light;
  const radius = (h: number) => 0.95 - h * 0.085;
  const stripes: [Ink, number, number][] = [
    ["red", 0, 1.2],
    ["dark", 1.2, 1],
    ["red", 2.2, 1.1],
    ["dark", 3.3, 0.8],
    ["red", 4.1, 0.7],
  ];
  for (const [ink, y, h] of stripes) {
    add(ink, FIXED, cylinder(radius(y + h), radius(y), h, lx, QUAY + y, lz, 28));
  }
  add("dark", FIXED, cylinder(0.95, 0.8, 0.18, lx, QUAY + 4.8, lz, 28));
  add("glass", FIXED, cylinder(0.42, 0.42, 0.75, lx, QUAY + 4.98, lz, 16));
  add(
    "body",
    FIXED,
    new SphereGeometry(0.62, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(lx, QUAY + 5.7, lz),
    box(2.5, 1.4, 1.8, lx + 0.6, QUAY, -4),
  );
  add("dark", FIXED, cylinder(0.04, 0.07, 0.6, lx, QUAY + 6.25, lz, 8));
  add("paper", FIXED, box(0.5, 0.9, 0.12, lx, QUAY, lz + 0.92));
  add(
    "dark",
    FIXED,
    prism([[-1.5, 0], [1.5, 0], [0.8, 0.95], [-0.8, 0.95]], 2.2, lx + 0.6, QUAY + 1.4, -4),
  );
  for (const x of [lx, lx + 1.2]) add("glass", FIXED, box(0.42, 0.46, 0.06, x, QUAY + 0.55, -3.08));

  // riso-tape: a print works.
  const px = SITE[1];
  const pz = -4.2;
  add(
    "body",
    FIXED,
    prism(
      [[-2.3, 0], [2.3, 0], [2.3, 3.2], [0.77, 2.1], [0.77, 3.2], [-0.77, 2.1], [-0.77, 3.2], [-2.3, 2.1]],
      3,
      px,
      QUAY,
      pz,
    ),
  );
  for (const x of [-1.55, 0, 1.55]) add("glass", FIXED, box(0.95, 0.6, 0.06, px + x, QUAY + 1.15, pz + 1.52));
  add("paper", FIXED, box(1.1, 0.95, 0.08, px, QUAY, pz + 1.52));
  add("red", FIXED, cylinder(0.36, 0.46, 5, px + 3.1, QUAY, pz - 0.6));
  add(
    "dark",
    FIXED,
    cylinder(0.46, 0.46, 0.35, px + 3.1, QUAY + 5, pz - 0.6),
    cylinder(0.41, 0.42, 0.35, px + 3.1, QUAY + 4, pz - 0.6),
  );
  add("paper", FIXED, box(0.8, 0.5, 0.6, px - 1.6, QUAY, -1.4), box(0.8, 0.14, 0.6, px - 1.6, QUAY + 0.62, -1.4));
  add("red", FIXED, box(0.8, 0.12, 0.6, px - 1.6, QUAY + 0.5, -1.4));

  // The private network: a radio mast and its hut.
  const mast: Point = [SITE[2] - 0.6, QUAY + 6.6, -4.2];
  const [mx, top, mz] = mast;
  const half = (y: number) => 1.15 * (1 - y / 6.6) + 0.07;
  const levels = [0, 1.6, 3, 4.2, 5.2, 6];
  for (const a of [1, -1]) {
    for (const b of [1, -1]) {
      add("steel", FIXED, bar([mx + a * half(0), QUAY, mz + b * half(0)], [mx + a * 0.07, top, mz + b * 0.07], 0.13));
    }
  }
  levels.forEach((y, i) => {
    const s = half(y);
    const next = levels[i + 1];
    for (const e of [1, -1]) {
      add(
        "steel",
        FIXED,
        bar([mx - s, QUAY + y, mz + e * s], [mx + s, QUAY + y, mz + e * s], 0.08),
        bar([mx + e * s, QUAY + y, mz - s], [mx + e * s, QUAY + y, mz + s], 0.08),
      );
      if (next === undefined) continue;
      const t = half(next);
      add(
        "steel",
        FIXED,
        bar([mx - s, QUAY + y, mz + e * s], [mx + t, QUAY + next, mz + e * t], 0.07),
        bar([mx + s, QUAY + y, mz + e * s], [mx - t, QUAY + next, mz + e * t], 0.07),
      );
    }
  });
  add("red", FIXED, new SphereGeometry(0.3, 16, 12).translate(mx, top + 0.2, mz));
  add("body", FIXED, box(2, 1.4, 1.8, mx + 2.5, QUAY, -3.4));
  add("dark", FIXED, box(2.3, 0.28, 2.1, mx + 2.5, QUAY + 1.4, -3.4));
  add(
    "glass",
    FIXED,
    box(0.45, 0.45, 0.06, mx + 2.1, QUAY + 0.6, -2.48),
    box(0.45, 0.95, 0.06, mx + 2.95, QUAY, -2.48),
  );
  [0.75, 1.25].forEach((r, i) => {
    const arcs = [0, Math.PI].map((side) => new TorusGeometry(r, 0.075, 8, 16, 1.3).rotateZ(side - 0.65));
    add("red", RINGS[i], ...arcs);
  });

  // BGM Looper: a ferris wheel.
  const wheel: Point = [SITE[3], QUAY + 3.3, -4];
  const [wx, wy, wz] = wheel;
  for (const z of [-0.75, 0.75]) {
    for (const x of [-1.6, 1.6]) add("steel", FIXED, bar([wx, wy, wz + z], [wx + x, QUAY, wz + z * 1.5], 0.2));
  }
  add("dark", FIXED, new CylinderGeometry(0.28, 0.28, 1.8, 16).rotateX(Math.PI / 2).translate(wx, wy, wz));
  add("paper", FIXED, box(4.2, 0.25, 2.8, wx, QUAY, wz));
  const rim = 2.75;
  for (const z of [-0.45, 0.45]) add("body", WHEEL, new TorusGeometry(rim, 0.1, 8, 48).translate(0, 0, z));
  for (let i = 0; i < 8; i++) {
    const x = Math.cos((i * Math.PI) / 4) * rim;
    const y = Math.sin((i * Math.PI) / 4) * rim;
    for (const z of [-0.45, 0.45]) add("body", WHEEL, bar([0, 0, z], [x, y, z], 0.07));
    add("red", WHEEL, new CylinderGeometry(0.4, 0.4, 0.8, 16).rotateX(Math.PI / 2).translate(x, y, 0));
  }

  // Containers waiting on the quay, and trees behind.
  const containers: [Ink, number, number][] = [
    ["red", -0.7, 0],
    ["accent", 0.85, 0],
    ["body", 0.1, 0.62],
    ["accent", 6.8, 0],
    ["red", 6.8, 0.62],
  ];
  for (const [ink, x, y] of containers) add(ink, FIXED, box(1.35, 0.6, 0.62, x, QUAY + y, -1.3));
  [-13.2, -7.6, -6.9, 0.3, 7, 13.6].forEach((x, i) => {
    add("dark", FIXED, cylinder(0.08, 0.08, 0.5, x, QUAY, -6.8, 6));
    add(
      i % 2 ? "accent" : "body",
      FIXED,
      new ConeGeometry(0.65, 1.9 - (i % 3) * 0.3, 10).translate(x, QUAY + 1.35, -6.8),
    );
  });

  // The ship and its load.
  const hull = (y: number, h: number, a: number, b: number) =>
    prism([[-2.3 + a, 0], [2.2 - a, 0], [2.6 - b, h], [-2.3 + b, h]], 1.3, 0, y, 0);
  add("dark", SHIP, hull(-0.35, 0.6, 0.15, 0.05), box(4.9, 0.12, 1.42, 0.1, 0.5, 0));
  add("red", SHIP, hull(0.25, 0.25, 0.05, 0), cylinder(0.17, 0.2, 0.6, -1.85, 1.85, 0, 14));
  add("paper", SHIP, box(0.75, 1.25, 1.05, -1.75, 0.6, 0));
  add("glass", SHIP, box(0.06, 0.26, 0.85, -1.35, 1.4, 0), box(0.5, 0.26, 0.06, -1.75, 1.4, 0.53));
  const load: [Ink, number, number][] = [
    ["red", 0, 0],
    ["paper", 0, 1],
    ["accent", 1, 0],
    ["red", 1, 1],
    ["paper", 2, 0],
  ];
  for (const [ink, column, row] of load) {
    add(ink, SHIP, box(0.98, 0.5, 1.02, -0.7 + column * 1.04, 0.62 + row * 0.53, 0));
  }

  // The three buoys, one for each step: a hull, an open tower and a lamp.
  for (const part of BUOYS) {
    add("red", part, cylinder(0.66, 0.54, 0.34, 0, -0.14, 0, 24), cylinder(0.24, 0.24, 0.07, 0, 1.2, 0, 14));
    add("red", part, cylinder(0.52, 0.56, 0.07, 0, 0.33, 0, 24));
    add("paper", part, cylinder(0.6, 0.66, 0.13, 0, 0.2, 0, 24));
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      add(
        "red",
        part,
        bar([a * 0.32, 0.3, b * 0.32], [a * 0.13, 1.22, b * 0.13], 0.075),
        bar([a * 0.23, 0.74, b * 0.23], [a * -b * 0.23, 0.74, a * b * 0.23], 0.06),
      );
    }
    add("glass", part, cylinder(0.12, 0.12, 0.2, 0, 1.27, 0, 12));
    add("red", part, new ConeGeometry(0.19, 0.14, 14).translate(0, 1.54, 0));
  }

  const parts = Array.from({ length: PART_COUNT }, () => new Matrix4());
  const materials = {} as Record<Ink, HarbourMaterial>;
  const scene = new Scene();
  const mesh = (geometry: BufferGeometry, material: RisoMaterial) => {
    const made = new Mesh(geometry, material);
    // The vertex shader moves the parts, so three can't tell what is in view.
    made.frustumCulled = false;
    return made;
  };
  for (const ink of inks) {
    materials[ink] = new HarbourMaterial(parts, { density: 1.15 });
    scene.add(mesh(merge(pieces[ink]), materials[ink]));
  }
  const lineColors = inks.map((ink) => new Color(LINES[ink][0]));
  const keyLines = new LineSegments(mergeGeometries(edges), new KeyLineMaterial(parts, lineColors));
  keyLines.frustumCulled = false;
  scene.add(keyLines);
  materials.quay.density = 0.42;
  materials.paper.density = 0.6;
  materials.glass.tone = 0;

  // The sea ends behind the quay in the harbour view, and goes to the horizon
  // in the ship's.
  const water = new RisoMaterial({ ink: "#00695c", shade: "#003f38", tone: 0.16 });
  const near = mesh(new BoxGeometry(140, 1, 60).translate(20, -0.5, 16), water);
  const open = mesh(new BoxGeometry(900, 1, 900).translate(0, -0.52, 0), water);
  const waves: BufferGeometry[] = [];
  for (let i = 0; i < 80; i++) {
    const w = 0.4 + ((i * 7) % 5) * 0.22;
    const x = -20 + ((i * 0.618034) % 1) * 62;
    const z = 1.6 + ((i * 0.754877) % 1) * 12;
    // None on the lighthouse's pier.
    if (z < 3.23 && x + w / 2 > lx - 3 && x - w / 2 < lx + 3) continue;
    waves.push(box(w, 0.03, 0.06, x, 0, z));
  }
  const foam = mesh(merge(waves), new RisoMaterial({ ink: PAPER, tone: 0 }));
  scene.add(near, open, foam);

  const beam = new Group();
  beam.position.set(lx, QUAY + 5.35, lz);
  const rays = [1, -1].map((side) =>
    new CylinderGeometry(0.2, 5.4, 70, 24, 1, true).rotateZ((side * Math.PI) / 2).translate(side * 35.3, 0, 0),
  );
  const ray = new RisoMaterial({ ink: PAPER, halftone: true, tone: 0.32 });
  ray.depthWrite = false;
  beam.add(mesh(merge(rays), ray));
  scene.add(beam);

  let night = false;
  const at = new Object3D();
  const place = (part: number, x: number, y: number, z: number, rx = 0, rz = 0, scale = 1) => {
    at.position.set(x, y, z);
    at.rotation.set(rx, 0, rz);
    at.scale.setScalar(scale);
    at.updateMatrix();
    parts[part].copy(at.matrix);
  };

  return {
    scene,
    /** Points the words above must stay clear of. */
    tall: [
      [lx, QUAY + 6.9, lz],
      [mx - 1.3, top + 1.2, mz],
      [mx + 1.3, top + 1.2, mz],
      [px + 3.1, QUAY + 5.4, pz],
      ...[0.8, 1.2, 1.57, 1.94, 2.34].map((a) => [wx + 3.2 * Math.cos(a), wy + 3.2 * Math.sin(a), wz]),
    ].map(([x, y, z]) => new Vector3(x, y, z)),
    setMode(mode: Mode) {
      night = mode === "night";
      inks.forEach((ink, i) => lineColors[i].set(LINES[ink][night ? 1 : 0]));
      for (const ink of inks) {
        const [main, shade] = INKS[ink][mode];
        materials[ink].ink.set(main);
        materials[ink].shade = shade;
      }
    },
    /** Shows what one view needs. */
    show(view: "harbour" | "voyage") {
      near.visible = view === "harbour";
      open.visible = view === "voyage";
      beam.visible = night && view === "harbour";
    },
    /** Whole device pixels to a dot: at a screen scale such as 125%, anything
     * else lands unevenly and shows as a plaid. */
    setRatio(ratio: number) {
      const whole = (dot: number) => Math.max(1, Math.round(dot * ratio)) / ratio;
      for (const material of [...Object.values(materials), water]) material.dot = whole(DOT);
      ray.dot = whole(BEAM_DOT);
    },
    /** Turns the harbour's sea with the camera, so its far edge stays level. */
    face(yaw: number) {
      near.rotation.y = yaw;
    },
    pose({ time, spin, shipX, calling }: Pose) {
      place(WHEEL, wx, wy, wz, 0, -spin);
      RINGS.forEach((part, i) => {
        place(part, mx, top + 0.2, mz, 0, 0, 1 + 0.12 * Math.sin(time * (calling ? 6 : 2) - i));
      });
      place(SHIP, shipX, 0.06 * Math.sin(time * 1.3), 5.4, 0.02 * Math.sin(time * 1.1), 0.015 * Math.sin(time * 0.9));
      BUOYS.forEach((part, i) => {
        place(part, BUOY_X[i], 0.05 * Math.sin(time * 1.7 + i), 3.1, 0, 0.09 * Math.sin(time * 1.4 + i * 2));
      });
      // Sways behind the quay, never over the words.
      beam.rotation.y = 0.2 + 0.17 * Math.sin(time * 0.4);
    },
    dispose() {
      scene.traverse((object) => {
        if (!(object instanceof Mesh || object instanceof LineSegments)) return;
        object.geometry.dispose();
        object.material.dispose();
      });
    },
  };
}

/** The camera for each project: a push towards its building. */
export const SHOTS = SITE.map((x) => ({
  position: new Vector3(x * 0.72, 8, 21),
  target: new Vector3(x * 0.86, 3.9, -1),
}));
export const WIDE = { position: new Vector3(0, 10, 27), target: new Vector3(0, 4.15, 0) };

/** The field of view that keeps the whole width in the picture when it is narrower than `aspect`. */
export function fieldOfView(base: number, aspect: number, actual: number) {
  if (actual >= aspect) return base;
  return 2 * MathUtils.RAD2DEG * Math.atan((Math.tan((base * MathUtils.DEG2RAD) / 2) * aspect) / actual);
}
