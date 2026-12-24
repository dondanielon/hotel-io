import * as THREE from "three/webgpu";
import { ParticleShape, ParticleStyle } from "@root/types/enums";

export const PARTICLE_FADE_IN = 0.12;
export const PARTICLE_INK_COLOR = 0x14121c;
export const PARTICLE_INK_WIDTH = 0.07;
export const PARTICLE_STYLES: Record<
  ParticleStyle,
  { blending: THREE.Blending; capacity: number; inked: boolean; renderOrder: number; shape: ParticleShape }
> = {
  [ParticleStyle.Dust]: {
    blending: THREE.NormalBlending,
    capacity: 512,
    inked: false,
    renderOrder: 5,
    shape: ParticleShape.Soft,
  },
  [ParticleStyle.Glow]: {
    blending: THREE.AdditiveBlending,
    capacity: 512,
    inked: false,
    renderOrder: 7,
    shape: ParticleShape.Soft,
  },
  [ParticleStyle.Puff]: {
    blending: THREE.NormalBlending,
    capacity: 512,
    inked: true,
    renderOrder: 6,
    shape: ParticleShape.Disc,
  },
  [ParticleStyle.Spark]: {
    blending: THREE.AdditiveBlending,
    capacity: 1024,
    inked: false,
    renderOrder: 8,
    shape: ParticleShape.Spark,
  },
};
