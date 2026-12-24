import { LineSegments, Matrix4, Mesh, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { RisoMaterial } from "@datacrusade1999/riso-tape/three";
import { HarbourMaterial } from "./material";
import { createWorld, fieldOfView, SHOTS, STOPS } from "./world";
import { projects } from "../../../content/projects";

function drawn(world: ReturnType<typeof createWorld>, view: "harbour" | "voyage") {
  world.show(view);
  const meshes: (Mesh<BufferGeometry> | LineSegments<BufferGeometry>)[] = [];
  world.scene.traverseVisible((object) => {
    if (object instanceof Mesh || object instanceof LineSegments) meshes.push(object);
  });
  return meshes;
}

describe("the harbour", () => {
  it("stays under riso-tape's 30 draw calls with both views showing at night", () => {
    const world = createWorld();
    world.setMode("night");
    expect(drawn(world, "harbour").length + drawn(world, "voyage").length).toBeLessThan(30);
  });

  it("keeps every mesh under 5,000 triangles", () => {
    const world = createWorld();
    for (const mesh of [...drawn(world, "harbour"), ...drawn(world, "voyage")]) {
      const { index, attributes } = mesh.geometry;
      expect((index?.count ?? attributes.position.count) / 3).toBeLessThan(5000);
    }
  });

  it("lights the beam only at night, and only in the harbour's view", () => {
    const world = createWorld();
    const byDay = drawn(world, "harbour").length;
    const atSea = drawn(world, "voyage").length;
    world.setMode("night");
    expect(drawn(world, "harbour")).toHaveLength(byDay + 1);
    expect(drawn(world, "voyage")).toHaveLength(atSea);
  });

  it("has a camera for each project and a stop for each step", () => {
    // The scene goes by position: buildings, cameras and what each one does.
    expect(projects.map(({ slug }) => slug)).toEqual([
      "this-website",
      "riso-tape",
      "private-network",
      "bgm-looper",
    ]);
    expect(SHOTS).toHaveLength(projects.length);
    expect(STOPS).toHaveLength(3);
  });

  it.each([1, 1.25, 1.5, 2])("prints whole device pixels at a ratio of %d", (ratio) => {
    const world = createWorld();
    world.setMode("night");
    world.setRatio(ratio);
    for (const { material } of drawn(world, "harbour")) {
      // A tone of 0 prints no dots.
      if (material instanceof RisoMaterial && material.tone !== 0) expect((material.dot * ratio) % 1).toBeCloseTo(0);
    }
  });

  it("widens the view on a narrower picture", () => {
    expect(fieldOfView(32, 1.6, 2)).toBe(32);
    expect(fieldOfView(32, 1.6, 1.2)).toBeGreaterThan(32);
  });
});

// Fails when a new riso-tape changes the lines HarbourMaterial rewrites.
it("HarbourMaterial moves a vertex and its normal by its part's matrix", () => {
  const parts = [new Matrix4(), new Matrix4()];
  const { vertexShader, uniforms } = new HarbourMaterial(parts, {});
  expect(vertexShader).toContain("uniform mat4 uParts[2];");
  expect(vertexShader).toContain("modelViewMatrix * uParts[int(part)] * vec4(position, 1.0)");
  expect(vertexShader).toContain("normalMatrix * mat3(uParts[int(part)]) * normal");
  expect(uniforms.uParts.value).toBe(parts);
});
