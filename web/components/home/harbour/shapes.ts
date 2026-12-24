import { BoxGeometry, BufferAttribute, CylinderGeometry, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** A box standing on y. */
export const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new BoxGeometry(w, h, d).translate(x, y + h / 2, z);

export const cylinder = (top: number, bottom: number, h: number, x: number, y: number, z: number, n = 20) =>
  new CylinderGeometry(top, bottom, h, n).translate(x, y + h / 2, z);

/** Gives every vertex of a shape the same number: its part, or its ink. */
export const mark = (geometry: BufferGeometry, name: string, value: number) => {
  const { count } = geometry.attributes.position;
  geometry.setAttribute(name, new BufferAttribute(new Float32Array(count).fill(value), 1));
};

/** One shape out of many, for one draw call. */
export function merge(list: BufferGeometry[]) {
  return mergeGeometries(
    list.map((geometry) => {
      const plain = geometry.index ? geometry.toNonIndexed() : geometry;
      plain.deleteAttribute("uv");
      return plain;
    }),
  );
}
