import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  TorusGeometry,
} from "three";
import type { Mode } from "../../site/keep-scene";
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

const LINKS = 7;
const KNOB = [2 * W - 0.17, 1.98] as const;

const knob = (r: number, z: number) => plain(new SphereGeometry(r, 16, 12).translate(...KNOB, z));
const bulb = (r: number) => new SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.1, 0);

/** Flat shapes with four corners each, going round. */
function quads(list: Point[][]) {
  const made = new BufferGeometry();
  const corners = list.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  made.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
  made.computeVertexNormals();
  return made;
}

/** Rays of light that leave the doorway along the wall and the floor, and fade out. */
function rays() {
  const middle = 1.7;
  const wall = Array.from({ length: 15 }, (_, i) => {
    const angle = -0.16 + (Math.PI + 0.32) * (i / 14);
    const reach = i % 2 ? 4.6 : 6.4;
    // From the frame's outer edge, `past` further along the same line.
    const at = (a: number, past: number): Point => {
      const [x, y] = [Math.cos(a), Math.sin(a)];
      const edge = Math.min(
        (W + FRAME) / Math.abs(x || 1e-6),
        (y > 0 ? H + FRAME - middle : middle) / Math.abs(y || 1e-6),
      );
      return [x * (edge + past), Math.max(0, middle + y * (edge + past)), 0.03];
    };
    const half = 0.05;
    return [
      at(angle - half, 0),
      at(angle + half, 0),
      at(angle + half * 1.25, reach),
      at(angle - half * 1.25, reach),
    ];
  });
  const floor = [
    [-1.27, -1.2],
    [-1.04, -0.95],
    [-0.8, -0.7],
    [0.62, 0.72],
    [0.88, 0.97],
    [1.13, 1.2],
  ].map(([a, b]): Point[] => {
    const from = Math.sign(a) * W;
    const at = (angle: number): Point => [from + Math.sin(angle) * 9, 0.012, 0.2 + Math.cos(angle) * 9];
    return [[from - 0.12, 0.012, 0.2], [from + 0.12, 0.012, 0.2], at(b), at(a)];
  });
  const made = quads([...wall, ...floor]);
  const fade = [0.95, 0.95, 0, 0.95, 0, 0];
  const colors = [...wall, ...floor].flatMap(() => fade.flatMap((alpha) => [1, 1, 1, alpha]));
  made.setAttribute("color", new Float32BufferAttribute(colors, 4));
  return made;
}

/** The door to the tools, in flat colours: no dots. */
export function createDoor(state: DoorState, mode: Mode): World {
  const night = mode === "night";
  const kit = new Kit(mode);
  const { root } = kit;
  const opens = OPEN[state] > 0;

  // The wall round the doorway, so that the room shows only through it. By day
  // it is the page itself: drawn to hide what is behind it, in no colour.
  const wallKit = new Kit(mode);
  for (const [w, h, x, y] of [
    [20, 20, -10 - W, 9.9],
    [20, 20, 10 + W, 9.9],
    [2 * W, 16, 0, H + 8],
  ]) {
    wallKit.flat(wallKit.root, BLACK, new PlaneGeometry(w, h).translate(x, y, 0));
  }
  const wall = wallKit.print("solid").made[0];
  wall.renderOrder = -1;
  (wall.material as MeshBasicMaterial).colorWrite = night;

  kit.flat(
    root,
    night ? "#1d1d28" : "#bfbfc9",
    new PlaneGeometry(40, 12).rotateX(-Math.PI / 2).translate(0, -0.03, 6),
  );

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

  const chain = Array.from({ length: state === "chain" ? LINKS : 0 }, () => {
    const link = kit.part();
    kit.add(link, night ? "paper" : "black", plain(new TorusGeometry(0.12, 0.042, 6, 16).scale(1.45, 1, 1)));
    return link;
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
  const glow = new MeshBasicMaterial({
    color: YELLOW,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  if (opens) {
    const beams = new Mesh(rays(), glow);
    scene.add(beams);
    made.push(beams);
  }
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
      const lit = Math.min(1, Math.max(0, open - 0.06) * 1.1);
      glow.opacity = (state === "chain" ? 0.45 : 1) * lit * (0.97 + 0.03 * Math.cos(time * 1.3));
      turn?.(seconds, false);

      // From the door's free edge to the frame, hanging a little.
      const from = [
        -W + Math.cos(open) * (2 * W - 0.12) + Math.sin(open) * 0.1,
        0.32 + Math.sin(open) * (2 * W - 0.12),
      ];
      const end = [W + 0.12, 0.3];
      chain.forEach((link, i) => {
        const along = i / (LINKS - 1);
        link.position.set(
          from[0] + (end[0] - from[0]) * along,
          2.95 - 0.3 * Math.sin(Math.PI * along),
          from[1] + (end[1] - from[1]) * along,
        );
        link.rotation.set(i % 2 ? 1.3 : 0.2, Math.atan2(from[1] - end[1], end[0] - from[0]), 0);
      });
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
      glow.dispose();
    },
  };
}
