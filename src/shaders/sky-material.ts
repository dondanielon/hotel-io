import * as THREE from "three/webgpu";
import { color, mix, positionLocal, vec3 } from "three/tsl";
import { LIGHT_SUN_DIRECTION } from "@config/light";
import { SKY_HORIZON_COLOR, SKY_SUN_GLOW_COLOR, SKY_ZENITH_COLOR } from "@config/sky";

export function createSkyMaterial(): THREE.NodeMaterial {
  const material = new THREE.NodeMaterial();
  const direction = positionLocal.normalize();
  const sun = direction.dot(vec3(LIGHT_SUN_DIRECTION)).max(0);
  const glow = sun.pow(48).mul(0.55).add(sun.pow(5).mul(0.12));

  material.name = "sky";
  material.colorNode = mix(color(SKY_HORIZON_COLOR), color(SKY_ZENITH_COLOR), direction.y.max(0).pow(0.55)).add(
    color(SKY_SUN_GLOW_COLOR).mul(glow),
  );
  material.side = THREE.BackSide;
  material.depthWrite = false;
  material.fog = false;
  material.lights = false;

  return material;
}
