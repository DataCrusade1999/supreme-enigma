import {
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Group,
} from "three";
import type { ToolId } from "../../../lib/route-gate";
import { box, cylinder } from "../../home/harbour/shapes";
import { plain, type Ink, type Kit } from "./kit";

export type ObjectId = Exclude<ToolId, "hub">;
/** Moves what turns by itself, faster while the object is looked at. */
type Turn = (seconds: number, looked: boolean) => void;

const HALF_TURN = Math.PI / 2;

/** A disc facing the viewer, h thick, centred on the point. */
const disc = (r: number, h: number, x: number, y: number, z: number) =>
  new CylinderGeometry(r, r, h, 32).rotateX(HALF_TURN).translate(x, y, z);

const slab = (shape: Shape, depth: number) =>
  new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -depth / 2);

function shield(k: number) {
  const s = new Shape();
  s.moveTo(0, 2.15 * k);
  s.quadraticCurveTo(0.55 * k, 1.9 * k, 0.95 * k, 1.85 * k);
  s.lineTo(0.95 * k, 1.1 * k);
  s.quadraticCurveTo(0.9 * k, 0.35 * k, 0, 0);
  s.quadraticCurveTo(-0.9 * k, 0.35 * k, -0.95 * k, 1.1 * k);
  s.lineTo(-0.95 * k, 1.85 * k);
  s.quadraticCurveTo(-0.55 * k, 1.9 * k, 0, 2.15 * k);
  return s;
}

/** The nine objects, each about two units tall and standing on y = 0. */
export const OBJECTS: Record<ObjectId, (kit: Kit, at: Group) => Turn | void> = {
  "bgm-looper"(kit, at) {
    kit.add(at, "red", box(2.3, 0.5, 1.2, 0, 0, 0));
    kit.add(at, "paper", box(0.34, 0.2, 0.06, 0.75, 0.16, 0.61));
    const record = kit.part(at);
    record.position.y = 1.42;
    kit.add(record, "black", disc(1, 0.1, 0, 0, 0.05));
    kit.add(record, "yellow", disc(0.36, 0.13, 0, 0, 0.065));
    kit.add(record, "paper", plain(box(0.09, 0.42, 0.03, 0, 0.44, 0.13)));
    return (seconds, looked) => {
      record.rotation.z -= seconds * (looked ? 3.5 : 0.7);
    };
  },

  "resume-admin"(kit, at) {
    const add = (ink: Ink, ...list: BufferGeometry[]) =>
      kit.add(at, ink, ...list.map((geometry) => geometry.rotateX(-0.1)));
    add(kit.mode === "night" ? "night" : "yellow", box(1.5, 2, 0.1, 0.2, 0, -0.22));
    add("paper", box(1.5, 2, 0.1, 0, 0, 0));
    add("red", box(0.42, 0.42, 0.05, -0.42, 1.36, 0.06));
    for (const y of [1.62, 1.42]) add("black", plain(box(0.62, 0.08, 0.04, 0.26, y, 0.06)));
    for (const y of [1.05, 0.82, 0.59]) add("black", plain(box(1.1, 0.08, 0.04, 0, y, 0.06)));
    add("black", plain(box(0.7, 0.08, 0.04, -0.2, 0.36, 0.06)));
  },

  "newsletter-admin"(kit, at) {
    const flap = new Shape();
    flap.moveTo(-1.1, 0);
    flap.lineTo(1.1, 0);
    flap.lineTo(0, -0.85);
    flap.closePath();
    kit.add(at, "paper", box(2.2, 1.45, 0.3, 0, 0, 0));
    kit.add(at, kit.mode === "night" ? "night" : "red", slab(flap, 0.06).translate(0, 1.45, 0.19));
    kit.add(at, "yellow", disc(0.24, 0.1, 0, 0.68, 0.27));
  },

  "money-planner"(kit, at) {
    const stacks = [
      [-0.8, 2, 0.2],
      [0, 4, 0],
      [0.8, 7, -0.2],
    ];
    for (const [x, coins, z] of stacks) {
      for (let i = 0; i < coins; i++) {
        const top = coins === 7 && i === 6;
        const off = (((i * 7) % 3) - 1) * 0.025;
        kit.add(at, top ? "red" : "yellow", cylinder(0.38, 0.38, 0.24, x + off, i * 0.26, z, 32));
      }
    }
  },

  "news-desk"(kit, at) {
    for (const x of [-0.5, 0.5]) for (const z of [0.25, -0.25]) kit.add(at, "black", box(0.16, 0.5, 0.16, x, 0, z));
    kit.add(at, "red", box(1.4, 1.6, 0.9, 0, 0.5, 0));
    kit.add(at, "paper", box(1.06, 0.72, 0.06, 0, 1.15, 0.45));
    kit.add(
      at,
      "black",
      plain(box(0.86, 0.1, 0.03, 0, 1.68, 0.49)),
      plain(box(0.36, 0.06, 0.03, 0.24, 1.48, 0.49)),
      plain(box(0.36, 0.06, 0.03, 0.24, 1.3, 0.49)),
    );
    kit.add(at, kit.mode, plain(box(0.38, 0.32, 0.03, -0.24, 1.25, 0.49)));
    kit.add(at, "yellow", box(0.6, 0.1, 0.12, 0, 0.82, 0.48));
  },

  keystatic(kit, at) {
    kit.add(at, "paper", box(1.9, 0.16, 1.3, 0, 0, 0));
    kit.add(
      at,
      "black",
      plain(box(1.1, 0.02, 0.09, -0.2, 0.16, 0.3)),
      plain(box(0.7, 0.02, 0.09, -0.4, 0.16, 0.05)),
    );
    const pencil = (ink: Ink, geometry: BufferGeometry) =>
      kit.add(at, ink, geometry.rotateZ(-0.42).translate(0.2, 0.17, 0.2));
    pencil("wood", new ConeGeometry(0.24, 0.46, 6).rotateX(Math.PI).translate(0, 0.23, 0));
    pencil("black", plain(new ConeGeometry(0.085, 0.16, 6).rotateX(Math.PI).translate(0, 0.075, 0)));
    pencil("yellow", cylinder(0.24, 0.24, 1.35, 0, 0.46, 0, 6));
    pencil("paper", cylinder(0.25, 0.25, 0.14, 0, 1.81, 0, 6));
    pencil("red", cylinder(0.24, 0.24, 0.24, 0, 1.95, 0, 6));
  },

  vpn(kit, at) {
    kit.add(at, "paper", slab(shield(1), 0.3));
    kit.add(at, "green", slab(shield(0.8), 0.16).translate(0, 0.24, 0.16));
    kit.add(at, "yellow", disc(0.24, 0.12, 0, 1.3, 0.3), box(0.2, 0.55, 0.12, 0, 0.72, 0.29));
  },

  dns(kit, at) {
    kit.add(at, "black", cylinder(0.5, 0.62, 0.16, 0, 0, 0, 32), cylinder(0.07, 0.07, 0.3, 0, 0.14, 0, 32));
    const globe = kit.part(at);
    globe.position.y = 1.22;
    globe.rotation.z = 0.35;
    const ring = (r: number) => plain(new TorusGeometry(r, 0.032, 6, 40));
    kit.add(globe, "green", plain(new SphereGeometry(0.84, 40, 24)));
    for (const i of [0, 1, 2]) kit.add(globe, "paper", ring(0.85).rotateY((i * Math.PI) / 3));
    kit.add(globe, "paper", ring(0.85).rotateX(HALF_TURN));
    for (const y of [0.42, -0.42]) kit.add(globe, "paper", ring(0.735).rotateX(HALF_TURN).translate(0, y, 0));
    const orbit = kit.part(at);
    orbit.position.y = 1.22;
    for (const a of [0.5, 2.6, 4.7]) {
      const [x, y, z] = [Math.cos(a) * 1.22, Math.sin(a * 2) * 0.25, Math.sin(a) * 1.22];
      kit.add(orbit, "red", box(0.34, 0.34, 0.34, x, y - 0.17, z));
      kit.add(orbit, "paper", plain(box(0.24, 0.06, 0.02, x, y - 0.03, z + 0.18)));
    }
    return (seconds, looked) => {
      globe.rotation.y += seconds * (looked ? 1.8 : 0.35);
      orbit.rotation.y -= seconds * 0.4;
    };
  },

  "access-admin"(kit, at) {
    const key = kit.part(at);
    kit.add(
      key,
      "yellow",
      plain(new TorusGeometry(0.46, 0.15, 14, 40).translate(0, 1.6, 0)),
      box(0.24, 1.2, 0.24, 0, 0, 0),
      box(0.42, 0.18, 0.2, 0.3, 0.06, 0),
      box(0.3, 0.18, 0.2, 0.26, 0.38, 0),
    );
    return (seconds, looked) => {
      key.rotation.y += seconds * (looked ? 1.8 : 0.35);
    };
  },
};
