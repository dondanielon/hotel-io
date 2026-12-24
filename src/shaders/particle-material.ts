import * as THREE from "three/webgpu";
import {
  color,
  cos,
  float,
  instancedDynamicBufferAttribute,
  length,
  modelViewMatrix,
  positionGeometry,
  sin,
  smoothstep,
  step,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { ShaderNodeObject } from "three/tsl";
import { PARTICLE_INK_COLOR, PARTICLE_INK_WIDTH } from "@config/particles";
import { ParticleShape } from "@root/types/enums";

export type ParticleAttributes = {
  color: THREE.InstancedBufferAttribute;
  params: THREE.InstancedBufferAttribute;
  position: THREE.InstancedBufferAttribute;
};

type NodeObject = ShaderNodeObject<THREE.Node>;

function buildMask(shape: ParticleShape, distance: NodeObject, coord: NodeObject): NodeObject {
  if (shape === ParticleShape.Disc) {
    return step(distance, float(0.5));
  }

  if (shape === ParticleShape.Soft) {
    return smoothstep(float(0.5), float(0.05), distance);
  }

  if (shape === ParticleShape.Ring) {
    return step(float(0.32), distance).mul(step(distance, float(0.5)));
  }

  const diamond = coord.x.abs().add(coord.y.abs());

  return step(diamond, float(0.5));
}

export function createParticleMaterial(shape: ParticleShape, attributes: ParticleAttributes, inked: boolean) {
  const material = new THREE.NodeMaterial() as THREE.NodeMaterial & {
    setupPositionView: () => NodeObject;
  };

  const instancePosition = instancedDynamicBufferAttribute(attributes.position, "vec3");
  const instanceParams = instancedDynamicBufferAttribute(attributes.params, "vec4");
  const instanceColor = instancedDynamicBufferAttribute(attributes.color, "vec3");

  material.lights = false;
  material.transparent = true;
  material.depthWrite = false;
  material.toneMapped = false;
  material.side = THREE.DoubleSide;

  material.setupPositionView = () => {
    const center = modelViewMatrix.mul(vec4(instancePosition, 1)).xyz;
    const size = instanceParams.x;
    const angle = instanceParams.y;
    const offset = positionGeometry.xy.mul(size);
    const rotated = vec2(
      offset.x.mul(cos(angle)).sub(offset.y.mul(sin(angle))),
      offset.x.mul(sin(angle)).add(offset.y.mul(cos(angle))),
    );

    return center.add(vec3(rotated, 0));
  };

  const coord = uv().sub(0.5);
  const distance = length(coord);
  const mask = buildMask(shape, distance, coord);

  material.opacityNode = mask.mul(instanceParams.z);

  if (inked) {
    const ink = step(float(0.5).sub(PARTICLE_INK_WIDTH), distance);

    material.colorNode = vec3(instanceColor).mix(color(PARTICLE_INK_COLOR), ink);
  } else {
    material.colorNode = vec3(instanceColor);
  }

  return material;
}
