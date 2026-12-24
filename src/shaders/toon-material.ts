import * as THREE from "three/webgpu";
import { cameraPosition, color, float, normalWorld, positionWorld, smoothstep, uniform, vec3 } from "three/tsl";
import { LIGHT_SUN_DIRECTION } from "@config/light";
import {
  TOON_BAND_SOFTNESS,
  TOON_GRADIENT_RESOLUTION,
  TOON_RIM_COLOR,
  TOON_RIM_POWER,
  TOON_RIM_STRENGTH,
  TOON_SHADE_STEPS,
  TOON_SHADOW_TINT,
} from "@config/toon";

const gradientCache = new Map<string, THREE.DataTexture>();

export function createToonGradient(steps = TOON_SHADE_STEPS, shadowFloor = TOON_SHADOW_TINT): THREE.DataTexture {
  const key = `${steps}:${shadowFloor}`;
  const cached = gradientCache.get(key);

  if (cached) return cached;

  const data = new Uint8Array(TOON_GRADIENT_RESOLUTION * 4);
  const bands = Math.max(steps - 1, 1);

  for (let index = 0; index < TOON_GRADIENT_RESOLUTION; index++) {
    const scaled = (index / (TOON_GRADIENT_RESOLUTION - 1)) * steps - 0.5;
    const base = Math.floor(scaled);
    const blend = THREE.MathUtils.smoothstep(scaled - base, 0.5 - TOON_BAND_SOFTNESS, 0.5 + TOON_BAND_SOFTNESS);
    const band = THREE.MathUtils.clamp((base + blend) / bands, 0, 1);
    const level = shadowFloor + (1 - shadowFloor) * band;
    const value = Math.round(level * 255);

    data[index * 4] = value;
    data[index * 4 + 1] = value;
    data[index * 4 + 2] = value;
    data[index * 4 + 3] = 255;
  }

  const texture = new THREE.DataTexture(data, TOON_GRADIENT_RESOLUTION, 1, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  gradientCache.set(key, texture);

  return texture;
}

export type ToonMaterialOptions = {
  rimColor?: number;
  rimPower?: number;
  rimStrength?: number;
  shadowFloor?: number;
  steps?: number;
};

export function createToonMaterial(
  source: THREE.Material,
  options: ToonMaterialOptions = {},
): THREE.MeshToonNodeMaterial {
  const standard = source as THREE.MeshStandardMaterial;
  const material = new THREE.MeshToonNodeMaterial();

  material.name = `${source.name || "material"}-toon`;
  material.color.copy(standard.color ?? new THREE.Color(0xffffff));
  material.map = standard.map ?? null;
  material.alphaMap = standard.alphaMap ?? null;
  material.alphaTest = source.alphaTest;
  material.emissive.copy(standard.emissive ?? new THREE.Color(0x000000));
  material.emissiveMap = standard.emissiveMap ?? null;
  material.normalMap = standard.normalMap ?? null;
  material.opacity = source.opacity;
  material.side = source.side;
  material.transparent = source.transparent;
  material.depthWrite = source.depthWrite;
  material.vertexColors = source.vertexColors;
  material.gradientMap = createToonGradient(options.steps, options.shadowFloor);

  const rimColor = uniform(new THREE.Color(options.rimColor ?? TOON_RIM_COLOR));
  const rimPower = uniform(options.rimPower ?? TOON_RIM_POWER);
  const rimStrength = uniform(options.rimStrength ?? TOON_RIM_STRENGTH);

  const viewDirection = cameraPosition.sub(positionWorld).normalize();
  const normal = normalWorld.normalize();
  const facing = normal.dot(viewDirection).clamp(0, 1);
  const sunFacing = normal.dot(vec3(LIGHT_SUN_DIRECTION)).mul(0.5).add(0.5);
  const rim = smoothstep(float(0), float(1), facing.oneMinus().pow(rimPower)).mul(sunFacing);

  const rimLight = rimColor.mul(rim).mul(rimStrength);

  (material as unknown as { emissiveNode: unknown }).emissiveNode =
    material.emissive.getHex() === 0 ? rimLight : color(material.emissive).add(rimLight);

  return material;
}
