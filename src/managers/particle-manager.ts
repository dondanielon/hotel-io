import * as THREE from "three/webgpu";
import { createParticleMaterial } from "@shaders/particle-material";
import { PARTICLE_FADE_IN, PARTICLE_STYLES } from "@config/particles";
import { TOON_SKIP_LAYER } from "@config/toon";
import { ParticleStyle } from "@root/types/enums";

export type ParticleBurst = {
  color?: THREE.ColorRepresentation | THREE.ColorRepresentation[];
  count?: number;
  direction?: THREE.Vector3;
  drag?: number;
  gravity?: number;
  lifetime?: number;
  lifetimeVariance?: number;
  opacity?: number;
  origin: THREE.Vector3;
  radius?: number;
  size?: number;
  sizeEnd?: number;
  sizeVariance?: number;
  speed?: number;
  speedVariance?: number;
  spin?: number;
  spread?: number;
  style?: ParticleStyle;
  upwardBias?: number;
};

export type ParticleEmitter = {
  burst: ParticleBurst;
  duration: number;
  follow: THREE.Object3D | null;
  rate: number;
  stop: () => void;
};

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const SIDE_AXIS = new THREE.Vector3(1, 0, 0);

const DEFAULTS = {
  count: 12,
  drag: 1.5,
  gravity: -4,
  lifetime: 0.6,
  lifetimeVariance: 0.3,
  opacity: 1,
  radius: 0,
  size: 0.2,
  sizeVariance: 0.35,
  speed: 3,
  speedVariance: 0.4,
  spin: 3,
  spread: Math.PI / 5,
  upwardBias: 0.2,
};

class ParticleBatch {
  public mesh: THREE.Mesh;

  private capacity: number;
  private colorAttribute: THREE.InstancedBufferAttribute;
  private colors: Float32Array;
  private count: number;
  private drags: Float32Array;
  private geometry: THREE.InstancedBufferGeometry;
  private gravities: Float32Array;
  private lives: Float32Array;
  private maxLives: Float32Array;
  private opacities: Float32Array;
  private paramsAttribute: THREE.InstancedBufferAttribute;
  private params: Float32Array;
  private positionAttribute: THREE.InstancedBufferAttribute;
  private positions: Float32Array;
  private sizesEnd: Float32Array;
  private sizesStart: Float32Array;
  private spins: Float32Array;
  private velocities: Float32Array;

  constructor(style: ParticleStyle) {
    const config = PARTICLE_STYLES[style];

    this.capacity = config.capacity;
    this.count = 0;

    this.positions = new Float32Array(this.capacity * 3);
    this.colors = new Float32Array(this.capacity * 3);
    this.params = new Float32Array(this.capacity * 4);
    this.velocities = new Float32Array(this.capacity * 3);
    this.lives = new Float32Array(this.capacity);
    this.maxLives = new Float32Array(this.capacity);
    this.sizesStart = new Float32Array(this.capacity);
    this.sizesEnd = new Float32Array(this.capacity);
    this.spins = new Float32Array(this.capacity);
    this.gravities = new Float32Array(this.capacity);
    this.drags = new Float32Array(this.capacity);
    this.opacities = new Float32Array(this.capacity);

    this.positionAttribute = new THREE.InstancedBufferAttribute(this.positions, 3);
    this.colorAttribute = new THREE.InstancedBufferAttribute(this.colors, 3);
    this.paramsAttribute = new THREE.InstancedBufferAttribute(this.params, 4);

    this.positionAttribute.setUsage(THREE.DynamicDrawUsage);
    this.colorAttribute.setUsage(THREE.DynamicDrawUsage);
    this.paramsAttribute.setUsage(THREE.DynamicDrawUsage);

    const plane = new THREE.PlaneGeometry(1, 1);

    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = plane.index;
    this.geometry.attributes = plane.attributes;
    this.geometry.instanceCount = 0;
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);

    const material = createParticleMaterial(
      config.shape,
      { color: this.colorAttribute, params: this.paramsAttribute, position: this.positionAttribute },
      config.inked,
    );

    material.blending = config.blending;

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.name = `particles-${style}`;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = config.renderOrder;
    this.mesh.layers.enable(TOON_SKIP_LAYER);
  }

  public spawn(
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    color: THREE.Color,
    lifetime: number,
    sizeStart: number,
    sizeEnd: number,
    spin: number,
    gravity: number,
    drag: number,
    opacity: number,
  ): void {
    if (this.count >= this.capacity) return;

    const index = this.count++;

    this.positions[index * 3] = origin.x;
    this.positions[index * 3 + 1] = origin.y;
    this.positions[index * 3 + 2] = origin.z;
    this.velocities[index * 3] = velocity.x;
    this.velocities[index * 3 + 1] = velocity.y;
    this.velocities[index * 3 + 2] = velocity.z;
    this.colors[index * 3] = color.r;
    this.colors[index * 3 + 1] = color.g;
    this.colors[index * 3 + 2] = color.b;
    this.lives[index] = 0;
    this.maxLives[index] = lifetime;
    this.sizesStart[index] = sizeStart;
    this.sizesEnd[index] = sizeEnd;
    this.spins[index] = spin;
    this.gravities[index] = gravity;
    this.drags[index] = drag;
    this.opacities[index] = opacity;
    this.params[index * 4] = sizeStart;
    this.params[index * 4 + 1] = Math.random() * Math.PI * 2;
    this.params[index * 4 + 2] = 0;
    this.params[index * 4 + 3] = 0;
  }

  public update(delta: number): void {
    for (let index = this.count - 1; index >= 0; index--) {
      this.lives[index] += delta;

      if (this.lives[index] >= this.maxLives[index]) {
        this.recycle(index);
        continue;
      }

      const life = this.lives[index] / this.maxLives[index];
      const damping = Math.max(0, 1 - this.drags[index] * delta);
      const base = index * 3;

      this.velocities[base] *= damping;
      this.velocities[base + 1] = this.velocities[base + 1] * damping + this.gravities[index] * delta;
      this.velocities[base + 2] *= damping;

      this.positions[base] += this.velocities[base] * delta;
      this.positions[base + 1] += this.velocities[base + 1] * delta;
      this.positions[base + 2] += this.velocities[base + 2] * delta;

      const fadeIn = Math.min(life / PARTICLE_FADE_IN, 1);
      const fadeOut = 1 - life * life;

      this.params[index * 4] = this.sizesStart[index] + (this.sizesEnd[index] - this.sizesStart[index]) * life;
      this.params[index * 4 + 1] += this.spins[index] * delta;
      this.params[index * 4 + 2] = fadeIn * fadeOut * this.opacities[index];
    }

    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;

    if (this.count === 0) return;

    this.positionAttribute.needsUpdate = true;
    this.colorAttribute.needsUpdate = true;
    this.paramsAttribute.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  public getActiveCount(): number {
    return this.count;
  }

  private recycle(index: number): void {
    const last = --this.count;

    if (index === last) return;

    this.copyValues(this.positions, 3, last, index);
    this.copyValues(this.velocities, 3, last, index);
    this.copyValues(this.colors, 3, last, index);
    this.copyValues(this.params, 4, last, index);
    this.lives[index] = this.lives[last];
    this.maxLives[index] = this.maxLives[last];
    this.sizesStart[index] = this.sizesStart[last];
    this.sizesEnd[index] = this.sizesEnd[last];
    this.spins[index] = this.spins[last];
    this.gravities[index] = this.gravities[last];
    this.drags[index] = this.drags[last];
    this.opacities[index] = this.opacities[last];
  }

  private copyValues(target: Float32Array, stride: number, from: number, to: number): void {
    for (let offset = 0; offset < stride; offset++) {
      target[to * stride + offset] = target[from * stride + offset];
    }
  }
}

export class ParticleManager {
  private batches: Map<ParticleStyle, ParticleBatch>;
  private emitters: ParticleEmitter[];
  private budgets: Map<ParticleEmitter, number>;
  private scratchAxis: THREE.Vector3;
  private scratchColor: THREE.Color;
  private scratchRight: THREE.Vector3;
  private scratchOrigin: THREE.Vector3;
  private scratchVelocity: THREE.Vector3;

  constructor(private scene: THREE.Scene) {
    this.batches = new Map();
    this.emitters = [];
    this.budgets = new Map();
    this.scratchAxis = new THREE.Vector3();
    this.scratchColor = new THREE.Color();
    this.scratchRight = new THREE.Vector3();
    this.scratchOrigin = new THREE.Vector3();
    this.scratchVelocity = new THREE.Vector3();
  }

  public update(delta: number, _elapsed: number): void {
    this.updateEmitters(delta);

    for (const batch of this.batches.values()) {
      batch.update(delta);
    }
  }

  public prewarm(): void {
    for (const style of Object.values(ParticleStyle)) {
      this.emit({ count: 1, lifetime: 0.01, lifetimeVariance: 0, opacity: 0, origin: new THREE.Vector3(), style });
    }
    this.update(0, 0);
  }

  public emit(burst: ParticleBurst): void {
    const style = burst.style ?? ParticleStyle.Spark;
    const batch = this.getBatch(style);
    const count = burst.count ?? DEFAULTS.count;

    for (let index = 0; index < count; index++) {
      this.spawnOne(batch, burst);
    }
  }

  public createEmitter(options: {
    burst: ParticleBurst;
    duration?: number;
    follow?: THREE.Object3D;
    rate: number;
  }): ParticleEmitter {
    const emitter: ParticleEmitter = {
      burst: options.burst,
      duration: options.duration ?? Infinity,
      follow: options.follow ?? null,
      rate: options.rate,
      stop: () => this.removeEmitter(emitter),
    };

    this.emitters.push(emitter);
    this.budgets.set(emitter, 0);

    return emitter;
  }

  public clear(): void {
    for (const batch of this.batches.values()) {
      batch.dispose();
    }

    this.batches.clear();
    this.emitters.length = 0;
    this.budgets.clear();
  }

  public getDebugStats(): { emitters: number; particles: number } {
    let particles = 0;
    for (const batch of this.batches.values()) {
      particles += batch.getActiveCount();
    }

    return { emitters: this.emitters.length, particles };
  }

  private removeEmitter(emitter: ParticleEmitter): void {
    const index = this.emitters.indexOf(emitter);

    if (index === -1) return;

    this.emitters.splice(index, 1);
    this.budgets.delete(emitter);
  }

  private updateEmitters(delta: number): void {
    for (let index = this.emitters.length - 1; index >= 0; index--) {
      const emitter = this.emitters[index];
      const budget = (this.budgets.get(emitter) ?? 0) + emitter.rate * delta;
      const spawns = Math.floor(budget);
      const batch = this.getBatch(emitter.burst.style ?? ParticleStyle.Spark);

      this.budgets.set(emitter, budget - spawns);

      if (emitter.follow) {
        emitter.follow.getWorldPosition(emitter.burst.origin);
      }

      for (let spawn = 0; spawn < spawns; spawn++) {
        this.spawnOne(batch, emitter.burst);
      }

      emitter.duration -= delta;

      if (emitter.duration <= 0) this.removeEmitter(emitter);
    }
  }

  private spawnOne(batch: ParticleBatch, burst: ParticleBurst): void {
    const spread = burst.spread ?? DEFAULTS.spread;
    const speed = (burst.speed ?? DEFAULTS.speed) * this.vary(burst.speedVariance ?? DEFAULTS.speedVariance);
    const lifetime =
      (burst.lifetime ?? DEFAULTS.lifetime) * this.vary(burst.lifetimeVariance ?? DEFAULTS.lifetimeVariance);
    const size = (burst.size ?? DEFAULTS.size) * this.vary(burst.sizeVariance ?? DEFAULTS.sizeVariance);
    const radius = burst.radius ?? DEFAULTS.radius;

    this.scratchOrigin.copy(burst.origin);

    if (radius > 0) {
      this.scratchOrigin.x += (Math.random() * 2 - 1) * radius;
      this.scratchOrigin.y += (Math.random() * 2 - 1) * radius;
      this.scratchOrigin.z += (Math.random() * 2 - 1) * radius;
    }

    this.randomCone(burst.direction, spread);
    this.scratchVelocity.multiplyScalar(speed);
    this.scratchVelocity.y += (burst.upwardBias ?? DEFAULTS.upwardBias) * speed;

    this.pickColor(burst.color);

    batch.spawn(
      this.scratchOrigin,
      this.scratchVelocity,
      this.scratchColor,
      lifetime,
      size,
      burst.sizeEnd ?? size * 0.2,
      (Math.random() * 2 - 1) * (burst.spin ?? DEFAULTS.spin),
      burst.gravity ?? DEFAULTS.gravity,
      burst.drag ?? DEFAULTS.drag,
      burst.opacity ?? DEFAULTS.opacity,
    );
  }

  private pickColor(color?: THREE.ColorRepresentation | THREE.ColorRepresentation[]): void {
    if (Array.isArray(color)) {
      this.scratchColor.set(color[Math.floor(Math.random() * color.length)]);
    } else {
      this.scratchColor.set(color ?? 0xffffff);
    }

    this.scratchColor.convertSRGBToLinear();
  }

  private randomCone(direction: THREE.Vector3 | undefined, spread: number): void {
    if (!direction) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);

      this.scratchVelocity.set(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));

      return;
    }

    const axis = this.scratchAxis.copy(direction).normalize();
    const angle = Math.random() * spread;
    const roll = Math.random() * Math.PI * 2;
    const reference = Math.abs(axis.y) > 0.9 ? SIDE_AXIS : UP_AXIS;
    const right = this.scratchRight.crossVectors(axis, reference).normalize();

    this.scratchVelocity.copy(axis).applyAxisAngle(right, angle).applyAxisAngle(axis, roll).normalize();
  }

  private vary(amount: number): number {
    return 1 + (Math.random() * 2 - 1) * amount;
  }

  private getBatch(style: ParticleStyle): ParticleBatch {
    let batch = this.batches.get(style);

    if (!batch) {
      batch = new ParticleBatch(style);
      this.batches.set(style, batch);
      this.scene.add(batch.mesh);
    }

    return batch;
  }
}
