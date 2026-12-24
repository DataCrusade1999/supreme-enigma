import type { Matrix4 } from "three";
import { RisoMaterial, type RisoMaterialParameters } from "@datacrusade1999/riso-tape/three";

const POSITION = "vec4(position, 1.0)";
const NORMAL = "normalMatrix * normal";

/**
 * A RisoMaterial that moves each vertex by the matrix of the part it belongs
 * to, so everything in one ink is a single draw call although some of it moves.
 * RisoMaterial has no instancing or batching to do this with
 * (DataCrusade1999/riso-tape#440).
 */
export class HarbourMaterial extends RisoMaterial {
  constructor(parts: Matrix4[], parameters: RisoMaterialParameters) {
    super(parameters);
    if (!this.vertexShader.includes(POSITION) || !this.vertexShader.includes(NORMAL)) {
      throw new Error("RisoMaterial's vertex shader has changed; update HarbourMaterial");
    }
    this.uniforms.uParts = { value: parts };
    this.vertexShader = `attribute float part;\nuniform mat4 uParts[${parts.length}];\n${this.vertexShader
      .replace(POSITION, `uParts[int(part)] * ${POSITION}`)
      .replace(NORMAL, "normalMatrix * mat3(uParts[int(part)]) * normal")}`;
  }
}
