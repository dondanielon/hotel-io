import * as THREE from "three/webgpu";
import {
  attribute,
  cameraViewMatrix,
  mx_fractal_noise_float,
  mx_noise_float,
  positionLocal,
  positionWorld,
  sin,
  uniform,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from "three/tsl";
import { createToonMaterial } from "@shaders/toon-material";
import { ISLAND_GRASS_WIND_STRENGTH } from "@shared/constants";

export type GrassMaterial = {
  material: THREE.MeshToonNodeMaterial;
  time: ReturnType<typeof uniform<number>>;
};

export const GRASS_TIP_ATTRIBUTE = "tip";

export function createTerrainMaterial(): THREE.MeshToonNodeMaterial {
  const material = createToonMaterial(new THREE.MeshStandardMaterial({ name: "island_ground" }));
  const xz = positionWorld.xz;
  const broad = mx_fractal_noise_float(xz.mul(0.09), 3, 2, 0.5, 1);
  const fine = mx_noise_float(xz.mul(1.8));

  material.colorNode = vertexColor().mul(broad.mul(0.08).add(fine.mul(0.05)).add(1));

  return material;
}

export function createGrassMaterial(): GrassMaterial {
  const material = createToonMaterial(new THREE.MeshStandardMaterial({ name: "island_grass", side: THREE.DoubleSide }));
  const time = uniform(0);
  const tip = attribute(GRASS_TIP_ATTRIBUTE, "float");
  const xz = positionLocal.xz;
  const gust = mx_noise_float(xz.mul(0.05).add(vec2(time.mul(0.18), time.mul(0.07)))).mul(0.5).add(0.5);
  const sway = sin(time.mul(1.7).add(xz.x.mul(0.3)).add(xz.y.mul(0.2))).mul(0.35).add(gust).mul(ISLAND_GRASS_WIND_STRENGTH);
  const bend = tip.mul(tip);

  material.positionNode = positionLocal.add(vec3(sway, sway.abs().mul(-0.3), sway.mul(0.45)).mul(bend));
  material.colorNode = vertexColor();
  material.normalNode = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.normalize();

  return { material, time };
}
