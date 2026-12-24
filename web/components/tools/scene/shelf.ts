import { Scene, type PerspectiveCamera } from "three";
import type { Mode } from "../../site/keep-scene";
import { disposeOf, Kit } from "./kit";
import { OBJECTS, type ObjectId } from "./objects";
import type { World } from "./world";

/** The width each object gets, in units. The stills have the same. */
const ROOM = 3.3;
/** The camera looks down a little, from far away, so that the objects at the
 * ends of a row are seen from the front like the one in the middle. */
const DISTANCE = 170;
const RISE = 5.32 / 34;
const TURNED = -0.35;

/** One object, or a row of them side by side. */
export function createShelf(tools: ObjectId[], mode: Mode): World {
  const kit = new Kit(mode);
  const objects = tools.map((tool, i) => {
    const at = kit.part();
    at.position.x = (i - (tools.length - 1) / 2) * ROOM;
    at.rotation.y = TURNED;
    return { at, turn: OBJECTS[tool](kit, at) };
  });
  const { made, setRatio } = kit.print("dots");
  const scene = new Scene().add(...made);

  return {
    scene,
    setRatio,
    pose({ seconds, looked, lean }) {
      const ease = 1 - Math.exp(-seconds * 6);
      objects.forEach(({ at, turn }, i) => {
        const on = looked === i;
        at.position.y += ((on ? 0.28 : 0) - at.position.y) * ease;
        at.rotation.y += (TURNED + (on ? 0.45 : 0) + lean * 0.25 - at.rotation.y) * ease;
        turn?.(seconds, on);
      });
      kit.root.updateMatrixWorld();
    },
    aim(camera: PerspectiveCamera, width: number, height: number) {
      const tall = (ROOM * tools.length * height) / width;
      // The objects' feet are on the canvas's lower edge, whatever its size.
      const middle = tall / 2 - 0.12;
      camera.near = 60;
      camera.far = 260;
      camera.fov = (2 * Math.atan(tall / 2 / DISTANCE) * 180) / Math.PI;
      camera.position.set(0, middle + DISTANCE * RISE, DISTANCE);
      camera.lookAt(0, middle, 0);
    },
    dispose: () => disposeOf(made),
  };
}
