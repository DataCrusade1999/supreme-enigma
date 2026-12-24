import {
  BackSide,
  BufferAttribute,
  Color,
  EdgesGeometry,
  FrontSide,
  Group,
  LineSegments,
  Mesh,
  ShaderMaterial,
  type BufferGeometry,
  type Material,
  type Matrix4,
  type Side,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HarbourMaterial, KeyLineMaterial } from "../../home/harbour/material";
import { mark, merge } from "../../home/harbour/shapes";
import type { Mode } from "../../site/keep-scene";

/** Edges flatter than this, in degrees, are the facets of something round. */
const HARD_EDGE = 32;
/** In CSS pixels. Finer than riso-tape's 2: the objects are small. */
const DOT = 1;

const BLACK = "#0a0a0f";

/** What each ink prints: itself and its dots. The colours are globals.css's. */
const INKS = {
  red: ["#ff4326", BLACK],
  yellow: ["#ffc400", BLACK],
  green: ["#00695c", BLACK],
  black: [BLACK, "#4a4a5c"],
  paper: ["#ffffff", "#1a0be0"],
  wood: ["#fff0b8", "#ffc400"],
  day: ["#1a0be0", BLACK],
  night: ["#8b9bff", BLACK],
} as const;

export type Ink = keyof typeof INKS;

/** The same inks without dots, for the door: lit, and turned away from the light. */
const SHADED: Partial<Record<Ink, string>> = {
  red: "#d6321a",
  yellow: "#dfa400",
  green: "#004d44",
  paper: "#dcdce4",
};

/** Draws no lines along a shape: it is round, or too thin. */
export function plain<G extends BufferGeometry>(geometry: G) {
  geometry.userData.plain = true;
  return geometry;
}

/** Flat colour, with each vertex moved by its part's matrix as in HarbourMaterial. */
class SolidMaterial extends ShaderMaterial {
  constructor(parts: Matrix4[], side: Side) {
    super({
      side,
      uniforms: { uParts: { value: parts } },
      vertexShader: `
        attribute float part;
        attribute vec3 tint;
        uniform mat4 uParts[${parts.length}];
        varying vec3 vTint;
        void main() {
          vTint = tint;
          gl_Position = projectionMatrix * modelViewMatrix * uParts[int(part)] * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vTint;
        void main() {
          gl_FragColor = vec4(vTint, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
  }
}

/** Colours each face by the side it looks to. */
function tint(geometry: BufferGeometry, lit: string, shaded: string) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const { normal } = flat.attributes;
  const colors = new Float32Array(normal.count * 3);
  const [bright, dim] = [new Color(lit), new Color(shaded)];
  for (let face = 0; face < normal.count; face += 3) {
    let light = 0;
    for (let i = face; i < face + 3; i++) {
      light += (-0.35 * normal.getX(i) + 0.55 * normal.getY(i) + 0.75 * normal.getZ(i)) / 3;
    }
    for (let i = face; i < face + 3; i++) (light > 0.42 ? bright : dim).toArray(colors, i * 3);
  }
  flat.setAttribute("tint", new BufferAttribute(colors, 3));
  return flat;
}

/**
 * Collects the shapes of a scene and prints them in as few draw calls as it
 * can: one for each ink and one for the lines. What moves is a group; its shapes follow it in the vertex shader.
 */
export class Kit {
  readonly root = new Group();
  private readonly groups = [this.root];
  private readonly shapes = new Map<Ink, BufferGeometry[]>();
  private readonly tinted = new Map<Side, BufferGeometry[]>();
  private readonly edges: BufferGeometry[] = [];

  constructor(readonly mode: Mode) {}

  /** A group of shapes that moves on its own. */
  part(parent = this.root) {
    const group = new Group();
    parent.add(group);
    this.groups.push(group);
    return group;
  }

  add(part: Group, ink: Ink, ...list: BufferGeometry[]) {
    for (const geometry of list) {
      if (!geometry.userData.plain) {
        const lines = new EdgesGeometry(geometry, HARD_EDGE);
        this.mark(lines, part);
        mark(lines, "ink", ink === "black" ? 1 : 0);
        this.edges.push(lines);
      }
      this.mark(geometry, part);
      this.shapes.set(ink, [...(this.shapes.get(ink) ?? []), geometry]);
    }
  }

  /** One colour on every side, with no lines. For `print("solid")` only. */
  flat(part: Group, color: string, geometry: BufferGeometry, side: Side = FrontSide) {
    this.mark(geometry, part);
    this.tinted.set(side, [...(this.tinted.get(side) ?? []), tint(geometry, color, color)]);
  }

  /** A thin black line round something that has no edges. */
  outline(part: Group, geometry: BufferGeometry) {
    this.flat(part, BLACK, geometry, BackSide);
  }

  print(style: "dots" | "solid") {
    this.root.updateMatrixWorld();
    // three keeps these matrices and rewrites them, so the shaders follow.
    const parts = this.groups.map((group) => group.matrixWorld);
    const made: (Mesh | LineSegments)[] = [];
    const dotted: HarbourMaterial[] = [];

    for (const [ink, list] of this.shapes) {
      const [main, shade] = INKS[ink];
      if (style === "solid") {
        const shapes = list.map((geometry) => tint(geometry, main, SHADED[ink] ?? main));
        made.push(new Mesh(merge(shapes), new SolidMaterial(parts, FrontSide)));
        continue;
      }
      const material = new HarbourMaterial(parts, {
        ink: main,
        shade,
        density: ink === "paper" ? 0.55 : 1.05,
        ...(ink === "wood" ? { tone: 0 } : {}),
      });
      dotted.push(material);
      made.push(new Mesh(merge(list), material));
    }
    for (const [side, list] of this.tinted) made.push(new Mesh(merge(list), new SolidMaterial(parts, side)));

    if (this.edges.length > 0) {
      const lineColors = [new Color(BLACK), new Color(this.mode === "night" ? "#ffffff" : "#8a8a96")];
      made.push(new LineSegments(mergeGeometries(this.edges), new KeyLineMaterial(parts, lineColors)));
    }
    // The shaders move the parts, so three can't tell what is in view.
    for (const mesh of made) mesh.frustumCulled = false;

    return {
      made,
      /** Whole device pixels to a dot, or they land unevenly and show as a plaid. */
      setRatio(ratio: number) {
        for (const material of dotted) material.dot = Math.max(1, Math.round(DOT * ratio)) / ratio;
      },
    };
  }

  private mark(geometry: BufferGeometry, part: Group) {
    mark(geometry, "part", this.groups.indexOf(part));
  }
}

export function disposeOf(meshes: Iterable<Mesh | LineSegments>) {
  for (const { geometry, material } of meshes) {
    geometry.dispose();
    (material as Material).dispose();
  }
}
