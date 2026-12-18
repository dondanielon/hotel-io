import * as THREE from "three/webgpu";
import { SABER_TRAIL_SAMPLES, TOON_SKIP_LAYER } from "@shared/constants";

const SUBDIVISIONS = 4;

type TrailSample = { age: number; base: THREE.Vector3; tip: THREE.Vector3; velocity: THREE.Vector3 };

export type TrailEdge = { intensity: number; whiteness: number };

export type SaberTrailOptions = { base: TrailEdge; tip: TrailEdge };

const DEFAULT_OPTIONS: SaberTrailOptions = { base: { intensity: 0, whiteness: 0 }, tip: { intensity: 0.95, whiteness: 0.55 } };

const catmullRom = (target: THREE.Vector3, p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number): THREE.Vector3 => {
  const t2 = t * t;
  const t3 = t2 * t;
  return target.set(0, 0, 0)
    .addScaledVector(p0, -0.5 * t3 + t2 - 0.5 * t)
    .addScaledVector(p1, 1.5 * t3 - 2.5 * t2 + 1)
    .addScaledVector(p2, -1.5 * t3 + 2 * t2 + 0.5 * t)
    .addScaledVector(p3, 0.5 * t3 - 0.5 * t2);
};

export class SaberTrail {
  public readonly mesh: THREE.Mesh;

  private colors: Float32Array;
  private geometry: THREE.BufferGeometry;
  private positions: Float32Array;
  private samples: TrailSample[] = [];
  private scratchBase = new THREE.Vector3();
  private scratchTip = new THREE.Vector3();
  private tint = new THREE.Color();
  private white = new THREE.Color(0xffffff);

  constructor(private options: SaberTrailOptions = DEFAULT_OPTIONS) {
    const vertexCount = SABER_TRAIL_SAMPLES * SUBDIVISIONS * 2;
    const indices: number[] = [];

    for (let index = 0; index < SABER_TRAIL_SAMPLES * SUBDIVISIONS - 1; index++) {
      const a = index * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }

    this.positions = new Float32Array(vertexCount * 3);
    this.colors = new Float32Array(vertexCount * 3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setIndex(indices);
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute("color", new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);

    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.MeshBasicMaterial({
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        transparent: true,
        vertexColors: true,
      }),
    );
    this.mesh.name = "saber-trail";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.layers.enable(TOON_SKIP_LAYER);
  }

  public push(base: THREE.Vector3, tip: THREE.Vector3, velocity?: THREE.Vector3): void {
    const sample = this.samples.length >= SABER_TRAIL_SAMPLES
      ? this.samples.shift()!
      : { age: 0, base: new THREE.Vector3(), tip: new THREE.Vector3(), velocity: new THREE.Vector3() };
    sample.age = 0;
    sample.base.copy(base);
    sample.tip.copy(tip);
    if (velocity) sample.velocity.copy(velocity);
    else sample.velocity.set(0, 0, 0);
    this.samples.push(sample);
  }

  public cut(): void {
    this.samples.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  public update(delta: number, lifetime: number, color: number): void {
    for (const sample of this.samples) {
      sample.age += delta;
      sample.base.addScaledVector(sample.velocity, delta);
      sample.tip.addScaledVector(sample.velocity, delta);
    }
    while (this.samples.length > 0 && this.samples[0].age > lifetime) this.samples.shift();

    if (this.samples.length < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    this.tint.setHex(color);

    const count = this.samples.length;
    let vertex = 0;

    for (let index = 0; index < count - 1; index++) {
      const p0 = this.samples[Math.max(index - 1, 0)];
      const p1 = this.samples[index];
      const p2 = this.samples[index + 1];
      const p3 = this.samples[Math.min(index + 2, count - 1)];
      const steps = index === count - 2 ? SUBDIVISIONS + 1 : SUBDIVISIONS;

      for (let step = 0; step < steps; step++) {
        const t = step / SUBDIVISIONS;
        const age = THREE.MathUtils.lerp(p1.age, p2.age, t);
        const fade = Math.pow(THREE.MathUtils.clamp(1 - age / lifetime, 0, 1), 2.2);

        catmullRom(this.scratchBase, p0.base, p1.base, p2.base, p3.base, t);
        catmullRom(this.scratchTip, p0.tip, p1.tip, p2.tip, p3.tip, t);
        this.writeVertex(vertex++, this.scratchBase, this.options.base, fade);
        this.writeVertex(vertex++, this.scratchTip, this.options.tip, fade);
      }
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.geometry.setDrawRange(0, Math.max((vertex / 2 - 1) * 6, 0));
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  private writeVertex(index: number, position: THREE.Vector3, edge: TrailEdge, fade: number): void {
    const intensity = edge.intensity * fade;
    position.toArray(this.positions, index * 3);
    this.colors[index * 3] = THREE.MathUtils.lerp(this.tint.r, this.white.r, edge.whiteness) * intensity;
    this.colors[index * 3 + 1] = THREE.MathUtils.lerp(this.tint.g, this.white.g, edge.whiteness) * intensity;
    this.colors[index * 3 + 2] = THREE.MathUtils.lerp(this.tint.b, this.white.b, edge.whiteness) * intensity;
  }
}
