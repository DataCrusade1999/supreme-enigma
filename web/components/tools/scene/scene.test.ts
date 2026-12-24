import { LineSegments, Mesh, PerspectiveCamera, Vector3, type Group } from "three";
import { describe, expect, it } from "vitest";
import { TOOLS } from "../../../lib/route-gate";
import { createWorld, type View } from "./mount";
import type { ObjectId } from "./objects";
import type { World } from "./world";

const ids = TOOLS.map(({ id }) => id as ObjectId);
const views: [string, View][] = [
  ["the row of every tool", { tools: ids }],
  ...(["ajar", "shut", "chain", "locked"] as const).map((door): [string, View] => [`the door ${door}`, { door }]),
];

const drawn = ({ scene }: World) => scene.children as (Mesh | LineSegments)[];

describe.each(views)("%s", (_, view) => {
  it.each(["day", "night"] as const)("stays under riso-tape's 30 draw calls and 5,000 triangles a mesh by %s", (mode) => {
    const world = createWorld(view, mode);
    const meshes = drawn(world);
    expect(meshes.length).toBeLessThan(30);
    for (const { geometry } of meshes) {
      expect((geometry.index?.count ?? geometry.attributes.position.count) / 3).toBeLessThan(5000);
    }
  });
});

it.each(ids)("%s stands on the floor and fits its place", (id) => {
  const world = createWorld({ tools: [id] }, "day");
  world.pose({ time: 0, seconds: 0, looked: -1, lean: 0 });
  const camera = new PerspectiveCamera();
  camera.aspect = 270 / 250;
  world.aim(camera, 270, 250);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const point = new Vector3();
  let low = 1;
  for (const mesh of drawn(world)) {
    const { position, part } = mesh.geometry.attributes;
    const parts = (mesh.material as unknown as { uniforms: { uParts: { value: Group["matrix"][] } } }).uniforms.uParts.value;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(parts[part.getX(i)]).project(camera);
      expect(Math.abs(point.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(1);
      low = Math.min(low, point.y);
    }
  }
  expect(low).toBeLessThan(-0.8);
});

it("lifts the object that is looked at, and only that one", () => {
  const world = createWorld({ tools: ["vpn", "news-desk"] }, "day");
  const { value } = (drawn(world)[0].material as unknown as { uniforms: { uParts: { value: Group["matrix"][] } } })
    .uniforms.uParts;
  for (let i = 0; i < 60; i++) world.pose({ time: i / 30, seconds: 1 / 30, looked: 1, lean: 0 });
  const [, vpn, news] = value.map((matrix) => new Vector3().setFromMatrixPosition(matrix).y);
  expect(vpn).toBeCloseTo(0);
  expect(news).toBeGreaterThan(0.25);
});
