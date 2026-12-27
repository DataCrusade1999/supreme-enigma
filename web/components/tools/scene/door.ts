import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MeshBasicMaterial,
  PlaneGeometry,
  QuadraticBezierCurve3,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { box, cylinder } from "../../home/harbour/shapes";
import type { DoorState } from "../Door";
import { disposeOf, Kit, plain } from "./kit";
import { OBJECTS } from "./objects";
import type { World } from "./world";

type Point = [number, number, number];

/** Half the doorway's width, its height, and the width of its frame. */
const W = 1.05;
const H = 4.1;
const FRAME = 0.2;

const YELLOW = "#ffc400";
const BLACK = "#0a0a0f";

/** How far each door stands open, in radians. The stills have the same. */
const OPEN: Record<DoorState, number> = { ajar: 1.1, chain: 0.62, shut: 0, locked: 0 };
/** An open door when the way in is under the mouse or the keyboard. */
const INVITING = 1.6;

/** The chain: its links, half a link's length and the wire's radius, and how far
 * one link is from the next when they pull on each other. */
const LINKS = 7;
const HALF = 0.135;
const WIRE = 0.026;
const PITCH = 2 * (HALF - WIRE);
/** Where it is fixed to the door, and to the frame. */
const ON_DOOR = new Vector3(2 * W + 0.1, 2.95, 0);
const ON_FRAME = new Vector3(W + FRAME / 2, 2.95, 0.3);
const ALONG = new Vector3(1, 0, 0);
const KNOB = [2 * W - 0.17, 1.98] as const;

const knob = (r: number, z: number) => plain(new SphereGeometry(r, 16, 12).translate(...KNOB, z));
const bulb = (r: number) => new SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.1, 0);

/** A link lying along x: a ring with its two halves pulled apart. */
function link(thick: number) {
  const round = 0.075;
  const made = new TorusGeometry(round, thick, 6, 24);
  const { position } = made.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    if (Math.abs(x) > 1e-6) position.setX(i, x + Math.sign(x) * (HALF - round));
  }
  return plain(made);
}

/** Flat shapes with four corners each, going round. */
function quads(list: Point[][]) {
  const made = new BufferGeometry();
  const corners = list.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  made.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
  made.computeVertexNormals();
  return made;
}

/** The door to the tools, in flat colours: no dots. The same by day and by night. */
export function createDoor(state: DoorState): World {
  const kit = new Kit("day");
  const { root } = kit;
  const opens = OPEN[state] > 0;

  // The wall round the doorway, so that the room shows only through it. It is
  // the page itself: drawn to hide what is behind it, in no colour.
  const wallKit = new Kit("day");
  for (const [w, h, x, y] of [
    [20, 20, -10 - W, 9.9],
    [20, 20, 10 + W, 9.9],
    [2 * W, 16, 0, H + 8],
  ]) {
    wallKit.flat(wallKit.root, BLACK, new PlaneGeometry(w, h).translate(x, y, 0));
  }
  const wall = wallKit.print("solid").made[0];
  wall.renderOrder = -1;
  (wall.material as MeshBasicMaterial).colorWrite = false;

  // The rays of an open door are the page's (.tool-light), and show where the floor would be.
  if (!opens) kit.flat(root, "#bfbfc9", new PlaneGeometry(40, 12).rotateX(-Math.PI / 2).translate(0, -0.03, 6));

  // The frame, with a thin line round it, and the door on its hinges.
  const sides = FRAME + 0.045;
  for (const x of [-1, 1]) {
    kit.flat(root, BLACK, box(sides, H + sides, 0.26, x * (W + sides / 2), 0, 0.05));
    kit.add(root, "paper", box(FRAME, H + FRAME, 0.3, x * (W + FRAME / 2), 0, 0.05));
  }
  kit.flat(root, BLACK, box(2 * W, sides, 0.26, 0, H, 0.05));
  kit.add(root, "paper", box(2 * W, FRAME, 0.3, 0, H, 0.05));

  const door = kit.part();
  door.position.set(-W, 0, 0.16);
  kit.add(door, "red", box(2 * W, H, 0.13, W, 0.03, 0));
  for (const z of [0.07, -0.07]) {
    kit.add(door, "red", box(1.5, 1.35, 0.06, W, 0.45, z), box(1.5, 1.55, 0.06, W, 2.15, z));
  }
  for (const z of [0.18, -0.18]) {
    kit.add(door, "yellow", knob(0.12, z));
    kit.outline(door, knob(0.145, z));
  }

  // The lamp over the door: lit, off, or red.
  const lamp = kit.part();
  lamp.position.set(0, H + 0.42, 0.12);
  kit.add(lamp, "black", box(0.62, 0.1, 0.24, 0, 0, 0));
  kit.flat(lamp, state === "ajar" ? YELLOW : state === "locked" ? "#ff4326" : "#ffffff", bulb(0.2));
  kit.outline(lamp, bulb(0.228));

  // The light on the floor comes round the door's free edge, so it is wider
  // the further the door is open.
  const light = kit.part();
  light.position.x = W;
  let turn: ReturnType<(typeof OBJECTS)["dns"]>;
  if (opens) {
    kit.flat(
      light,
      YELLOW,
      quads([
        [
          [-2 * W, 0.01, 0.02],
          [-5.2, 0.01, 9],
          [3.6, 0.01, 9],
          [0, 0.01, 0.02],
        ],
      ]),
      DoubleSide,
    );
    // The room behind: a table with the DNS globe on it.
    kit.flat(root, "#fff0b8", new PlaneGeometry(2 * W + 3, H + 2).translate(0, H / 2 + 1, -2.2));
    kit.flat(root, YELLOW, new PlaneGeometry(2 * W + 3, 2.2).rotateX(-Math.PI / 2).translate(0, 0, -1.1));
    kit.add(root, "black", box(1.5, 0.1, 0.7, 0.3, 1.25, -1.5));
    for (const x of [0.95, -0.35]) kit.add(root, "black", box(0.1, 1.25, 0.6, x, 0, -1.5));
    const globe = kit.part();
    globe.scale.setScalar(0.62);
    globe.position.set(0.42, 1.35, -1.5);
    turn = OBJECTS.dns(kit, globe);
  }
  if (state === "shut") {
    kit.flat(root, YELLOW, new BoxGeometry(2 * W, 0.05, 0.5).translate(0, 0.02, 0.35));
  }

  // From a plate on the door's edge to one on the frame.
  if (state === "chain") {
    kit.add(door, "yellow", box(0.04, 0.36, 0.11, 2 * W + 0.02, 2.77, 0));
    kit.add(root, "yellow", box(0.13, 0.36, 0.04, ON_FRAME.x, 2.77, 0.22));
    for (const [part, at] of [[door, ON_DOOR], [root, ON_FRAME]] as const) {
      kit.add(part, "yellow", plain(new SphereGeometry(0.055, 12, 8).translate(at.x, at.y, at.z)));
      kit.outline(part, new SphereGeometry(0.068, 12, 8).translate(at.x, at.y, at.z));
    }
  }
  const chain = Array.from({ length: state === "chain" ? LINKS : 0 }, () => {
    const part = kit.part();
    kit.add(part, "paper", link(WIRE));
    kit.outline(part, link(WIRE + 0.013));
    return part;
  });

  if (state === "locked") {
    const bolt = kit.part();
    bolt.position.set(0, 2.25, 0.36);
    const hoop = (thick: number) => plain(new TorusGeometry(0.24, thick, 10, 24, Math.PI).translate(0.42, 0.12, 0.2));
    kit.add(bolt, "black", box(2.9, 0.34, 0.16, 0, 0, 0));
    kit.add(bolt, "paper", hoop(0.065));
    kit.outline(bolt, hoop(0.09));
    for (const x of [0.18, 0.66]) kit.add(bolt, "paper", plain(cylinder(0.065, 0.065, 0.24, x, -0.1, 0.2, 10)));
    kit.add(bolt, "yellow", box(0.78, 0.62, 0.26, 0.42, -0.66, 0.2));
    kit.add(
      bolt,
      "black",
      plain(cylinder(0.08, 0.08, 0.05, 0, 0, 0).rotateX(Math.PI / 2).translate(0.42, -0.3, 0.34)),
      plain(box(0.07, 0.2, 0.03, 0.42, -0.5, 0.34)),
    );
  }

  const { made, setRatio } = kit.print("solid");
  const scene = new Scene().add(wall, ...made);
  made.push(wall);

  let open = OPEN[state];
  let lean = 0;

  return {
    scene,
    setRatio,
    pose({ time, seconds, looked, lean: to }) {
      const goal = state === "ajar" && looked >= 0 ? INVITING : OPEN[state] + (opens ? 0.04 * Math.sin(time * 0.8) : 0);
      open += (goal - open) * (1 - Math.exp(-seconds * 2.6));
      lean = to;
      door.rotation.y = -open;
      light.scale.x = Math.min(1, 0.02 + open * 0.62);
      turn?.(seconds, false);

      if (chain.length > 0) {
        door.updateMatrix();
        const from = ON_DOOR.clone().applyMatrix4(door.matrix);
        // It keeps its length, so it hangs lower the closer its ends are.
        const apart = from.distanceTo(ON_FRAME);
        const sag = Math.sqrt(0.375 * apart * Math.max(0, LINKS * PITCH - apart));
        const middle = from.clone().lerp(ON_FRAME, 0.5).setY(from.y - 2 * sag);
        const curve = new QuadraticBezierCurve3(from, middle, ON_FRAME);
        chain.forEach((part, i) => {
          const at = (i + 0.5) / LINKS;
          part.position.copy(curve.getPointAt(at));
          part.quaternion.setFromUnitVectors(ALONG, curve.getTangentAt(at));
          // Every other link is turned a quarter, as they hook into each other.
          part.rotateX(0.35 + (i % 2) * (Math.PI / 2));
        });
      }
      root.updateMatrixWorld();
    },
    aim(camera) {
      camera.near = 0.5;
      camera.far = 100;
      camera.fov = 25;
      camera.position.set(1.9 + lean * 0.7, 3, 15.5);
      camera.lookAt(0.2, 2.05, 0.6);
    },
    dispose() {
      disposeOf(made);
    },
  };
}
