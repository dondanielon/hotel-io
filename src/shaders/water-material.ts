import * as THREE from "three/webgpu";
import {
  attribute,
  cameraPosition,
  color,
  cos,
  dFdx,
  dFdy,
  float,
  Fn,
  mix,
  positionLocal,
  positionWorld,
  sin,
  step,
  uniform,
  varying,
  vec3,
} from "three/tsl";
import { LIGHT_SUN_DIRECTION } from "@config/light";
import {
  WATER_CREST_FOAM_THRESHOLD,
  WATER_DEEP_COLOR,
  WATER_DEPTH_FADE,
  WATER_FOAM_COLOR,
  WATER_FOAM_RIPPLE,
  WATER_FOAM_RIPPLE_FREQUENCY,
  WATER_FOAM_RIPPLE_SPEED,
  WATER_FOAM_WIDTH,
  WATER_FRESNEL_EDGE,
  WATER_FRESNEL_POWER,
  WATER_FRESNEL_STRENGTH,
  WATER_HIGHLIGHT_COLOR,
  WATER_OPACITY,
  WATER_SHADE_STEPS,
  WATER_SHADOW_TINT,
  WATER_SHALLOW_COLOR,
  WATER_SPECULAR_EDGE,
  WATER_SPECULAR_POWER,
  WATER_WAVES,
} from "@config/water";

export const SHORE_ATTRIBUTE = "shore";

export type WaterMaterial = {
  material: THREE.NodeMaterial;
  time: ReturnType<typeof uniform>;
};

export function getWaveAmplitude(): number {
  return WATER_WAVES.reduce((total, wave) => total + wave.amplitude, 0);
}

export function createWaterMaterial(): WaterMaterial {
  const material = new THREE.NodeMaterial();
  const time = uniform(0);
  const sunDirection = uniform(LIGHT_SUN_DIRECTION.clone());
  const totalAmplitude = getWaveAmplitude();

  const gerstner = Fn(([origin]: [ReturnType<typeof vec3>]) => {
    const displacement = vec3(0).toVar();

    for (const wave of WATER_WAVES) {
      const length = Math.hypot(wave.direction[0], wave.direction[1]);
      const dirX = wave.direction[0] / length;
      const dirZ = wave.direction[1] / length;
      const frequency = (Math.PI * 2) / wave.wavelength;
      const steepness = wave.steepness / (frequency * wave.amplitude * WATER_WAVES.length);
      const phase = origin.x
        .mul(dirX * frequency)
        .add(origin.z.mul(dirZ * frequency))
        .add(time.mul(wave.speed * frequency));

      displacement.addAssign(
        vec3(
          cos(phase).mul(steepness * wave.amplitude * dirX),
          sin(phase).mul(wave.amplitude),
          cos(phase).mul(steepness * wave.amplitude * dirZ),
        ),
      );
    }

    return displacement;
  });

  const displacement = gerstner(positionLocal);
  const crest = varying(displacement.y.div(totalAmplitude).mul(0.5).add(0.5));
  const shore = attribute(SHORE_ATTRIBUTE, "float");

  const surfaceNormal = dFdy(positionWorld).cross(dFdx(positionWorld)).normalize().toVar();
  const normal = surfaceNormal.mul(surfaceNormal.y.sign());
  const viewDirection = cameraPosition.sub(positionWorld).normalize();
  const halfway = sunDirection.add(viewDirection).normalize();

  const shade = normal
    .dot(sunDirection)
    .clamp(0, 1)
    .mul(WATER_SHADE_STEPS)
    .floor()
    .div(WATER_SHADE_STEPS - 1)
    .clamp(0, 1);
  const fresnel = normal.dot(viewDirection).clamp(0, 1).oneMinus().pow(WATER_FRESNEL_POWER);
  const specular = normal.dot(halfway).clamp(0, 1).pow(WATER_SPECULAR_POWER);

  const ripple = sin(shore.mul(WATER_FOAM_RIPPLE_FREQUENCY).sub(time.mul(WATER_FOAM_RIPPLE_SPEED))).mul(
    WATER_FOAM_RIPPLE,
  );
  const shoreFoam = step(shore.add(ripple), float(WATER_FOAM_WIDTH));
  const crestFoam = step(float(WATER_CREST_FOAM_THRESHOLD), crest);
  const foam = shoreFoam.max(crestFoam);

  const depth = shore.div(WATER_DEPTH_FADE).clamp(0, 1);
  const body = mix(color(WATER_SHALLOW_COLOR), color(WATER_DEEP_COLOR), depth);
  const lit = body.mul(mix(float(WATER_SHADOW_TINT), float(1), shade));
  const rimmed = mix(lit, color(WATER_HIGHLIGHT_COLOR), step(float(WATER_FRESNEL_EDGE), fresnel).mul(WATER_FRESNEL_STRENGTH));
  const glinted = mix(rimmed, color(WATER_FOAM_COLOR), step(float(WATER_SPECULAR_EDGE), specular));

  material.name = "toon-water";
  material.positionNode = positionLocal.add(displacement);
  material.colorNode = mix(glinted, color(WATER_FOAM_COLOR), foam);
  material.opacityNode = mix(float(WATER_OPACITY), float(1), foam);
  material.transparent = true;
  material.depthWrite = false;
  material.lights = false;
  material.side = THREE.DoubleSide;

  return { material, time };
}
