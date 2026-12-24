import * as THREE from "three/webgpu";
import {
  cameraPosition,
  color,
  cos,
  float,
  Fn,
  mix,
  mx_noise_float,
  mx_noise_vec3,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  vec2,
  vec3,
} from "three/tsl";
import { LIGHT_SUN_DIRECTION } from "@config/light";
import {
  OCEAN_DEEP_COLOR,
  OCEAN_FOAM_COLOR,
  OCEAN_FOAM_DEPTH,
  OCEAN_MID_COLOR,
  OCEAN_SHALLOW_COLOR,
  OCEAN_SHALLOW_OPACITY,
  OCEAN_SPECULAR_POWER,
  OCEAN_WAVES,
} from "@config/ocean";
import { SKY_HORIZON_COLOR } from "@config/sky";

export type OceanMaterial = {
  material: THREE.NodeMaterial;
  time: ReturnType<typeof uniform<number>>;
};

type Vec2Node = ReturnType<typeof vec2>;

export function createOceanMaterial(heightMap: THREE.Texture, extent: number): OceanMaterial {
  const material = new THREE.NodeMaterial();
  const time = uniform(0);
  const sunDirection = uniform(LIGHT_SUN_DIRECTION.clone());

  const waves = OCEAN_WAVES.map((wave) => {
    const length = Math.hypot(wave.direction[0], wave.direction[1]);
    return { ...wave, frequency: (Math.PI * 2) / wave.wavelength, x: wave.direction[0] / length, z: wave.direction[1] / length };
  });

  const phase = (xz: Vec2Node, wave: (typeof waves)[number]) =>
    xz.x.mul(wave.x).add(xz.y.mul(wave.z)).sub(time.mul(wave.speed)).mul(wave.frequency);

  const waveHeight = Fn(([xz]: [Vec2Node]) => {
    const total = float(0).toVar();
    for (const wave of waves) total.addAssign(sin(phase(xz, wave)).mul(wave.amplitude));
    return total;
  });

  const waveSlope = Fn(([xz]: [Vec2Node]) => {
    const total = vec2(0, 0).toVar();
    for (const wave of waves) {
      const slope = cos(phase(xz, wave)).mul(wave.amplitude * wave.frequency);
      total.addAssign(vec2(slope.mul(wave.x), slope.mul(wave.z)));
    }
    return total;
  });

  const xz = positionWorld.xz;
  const distance = cameraPosition.sub(positionWorld).length();
  const calm = smoothstep(220, 30, distance).mul(0.75).add(0.25);
  const ripple = mx_noise_vec3(vec3(xz.mul(0.45), time.mul(0.35))).xy.mul(0.09);
  const swell = mx_noise_vec3(vec3(xz.mul(0.04), time.mul(0.05))).xy.mul(0.05);
  const slope = waveSlope(xz).add(ripple).mul(calm).add(swell);
  const normal = vec3(slope.x.negate(), 1, slope.y.negate()).normalize();
  const viewDirection = cameraPosition.sub(positionWorld).normalize();
  const halfway = sunDirection.add(viewDirection).normalize();

  const seabed = texture(heightMap, xz.add(extent / 2).div(extent)).r;
  const depth = positionWorld.y.sub(seabed).max(0);
  const breakup = mx_noise_float(xz.mul(1.1).add(vec2(time.mul(0.12), 0)));

  const body = mix(
    mix(color(OCEAN_SHALLOW_COLOR), color(OCEAN_MID_COLOR), smoothstep(0.2, 2.5, depth)),
    color(OCEAN_DEEP_COLOR),
    smoothstep(2.5, 8, depth),
  );
  const diffuse = body.mul(normal.dot(sunDirection).clamp(0, 1).mul(0.18).add(0.88));
  const fresnel = normal.dot(viewDirection).clamp(0, 1).oneMinus().pow(4).mul(0.55);
  const reflected = mix(diffuse, color(SKY_HORIZON_COLOR), fresnel);
  const highlight = normal.dot(halfway).clamp(0, 1);
  const glint = highlight.pow(OCEAN_SPECULAR_POWER).mul(1.4).add(step(0.995, highlight).mul(0.5));

  const shoreFoam = smoothstep(OCEAN_FOAM_DEPTH, OCEAN_FOAM_DEPTH * 0.35, depth.add(breakup.mul(0.08)));
  const surge = depth.sub(sin(time.mul(1.1).add(breakup.mul(1.5))).mul(0.22).add(0.6)).abs();
  const surgeFoam = smoothstep(0.045, 0.015, surge).mul(smoothstep(0.95, 0.5, depth)).mul(smoothstep(-0.1, 0.3, breakup));
  const foam = shoreFoam.max(surgeFoam.mul(0.45));

  material.name = "ocean";
  material.positionNode = positionLocal.add(vec3(0, waveHeight(positionLocal.xz), 0));
  material.colorNode = mix(reflected.add(glint), color(OCEAN_FOAM_COLOR), foam);
  material.opacityNode = mix(float(OCEAN_SHALLOW_OPACITY), float(1), smoothstep(0, 3.5, depth)).max(foam);
  material.transparent = true;
  material.depthWrite = false;
  material.lights = false;

  return { material, time };
}
