import * as THREE from "three/webgpu";
import { color, mix, mx_noise_float, smoothstep, uniform, uv, vec2 } from "three/tsl";
import {
  GROUND_WAVE_ACROSS_SAMPLES,
  GROUND_WAVE_CREST,
  GROUND_WAVE_SEGMENTS_ACROSS,
  GROUND_WAVE_SEGMENTS_ALONG,
} from "@config/skillshot";
import { TOON_SKIP_LAYER } from "@config/toon";
import type { HeightSampler } from "@root/types/terrain";

export class GroundWave {
  public readonly direction: THREE.Vector3;
  public readonly mesh: THREE.Mesh;
  public readonly position: THREE.Vector3;
  public budget = { dust: 0, spray: 0 };
  public travelled = 0;

  private back: number[] = [];
  private front: number[] = [];
  private geometry: THREE.BufferGeometry;
  private material: THREE.MeshBasicNodeMaterial;
  private opacity = uniform(1);
  private point = new THREE.Vector3();
  private rise = 0;
  private side: THREE.Vector3;
  private time = uniform(0);
  private waveColor = uniform(new THREE.Color());

  constructor(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    private width: number,
    private length: number,
    private height: number,
    hex: number,
    coreHex: number,
  ) {
    this.direction = direction.clone().setY(0).normalize();
    this.side = new THREE.Vector3(this.direction.z, 0, -this.direction.x);
    this.position = origin.clone();
    this.waveColor.value.setHex(hex);
    this.geometry = this.createGeometry();
    this.material = this.createMaterial(coreHex);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = "ground-wave";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.layers.enable(TOON_SKIP_LAYER);
  }

  public update(delta: number, speed: number, rise: number, fade: number, ground: HeightSampler): void {
    const step = speed * delta;

    this.travelled += step;
    this.time.value += delta;
    this.position.addScaledVector(this.direction, step);
    this.rise += (rise - this.rise) * (1 - Math.exp(-delta * 14));
    this.opacity.value = fade;
    this.sampleGround(ground);
    this.shape();
  }

  public crestPoint(target: THREE.Vector3, across: number): THREE.Vector3 {
    return this.surfacePoint(target, across, GROUND_WAVE_CREST);
  }

  public groundPoint(target: THREE.Vector3, across: number): THREE.Vector3 {
    return this.surfacePoint(target, across, 1, 0);
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }

  private sampleGround(ground: HeightSampler): void {
    for (let index = 0; index < GROUND_WAVE_ACROSS_SAMPLES; index++) {
      const across = index / (GROUND_WAVE_ACROSS_SAMPLES - 1) - 0.5;
      this.point.copy(this.position).addScaledVector(this.side, across * this.width);
      this.front[index] = ground(this.point.x, this.point.z);
      this.point.addScaledVector(this.direction, -this.length);
      this.back[index] = ground(this.point.x, this.point.z);
    }
  }

  private groundAt(across: number, along: number): number {
    const scaled = THREE.MathUtils.clamp(across, 0, 1) * (GROUND_WAVE_ACROSS_SAMPLES - 1);
    const index = Math.min(Math.floor(scaled), GROUND_WAVE_ACROSS_SAMPLES - 2);
    const t = scaled - index;
    const front = THREE.MathUtils.lerp(this.front[index], this.front[index + 1], t);
    const back = THREE.MathUtils.lerp(this.back[index], this.back[index + 1], t);
    return THREE.MathUtils.lerp(back, front, along);
  }

  private profile(along: number): number {
    const crest = Math.pow(Math.sin(Math.PI * Math.pow(along, 1.6)), 0.8);
    return Math.max(crest, 0);
  }

  private surfacePoint(target: THREE.Vector3, across: number, along: number, lift = 1): THREE.Vector3 {
    const taper = Math.pow(Math.sin(Math.PI * across), 0.45);
    const curl = this.profile(along) * taper * lift;

    target
      .copy(this.position)
      .addScaledVector(this.side, (across - 0.5) * this.width)
      .addScaledVector(this.direction, (along - 1) * this.length + curl * this.height * 0.25 * this.rise);
    target.y = this.groundAt(across, along) + curl * this.height * this.rise;
    return target;
  }

  private shape(): void {
    const position = this.geometry.getAttribute("position") as THREE.BufferAttribute;
    let index = 0;

    for (let row = 0; row <= GROUND_WAVE_SEGMENTS_ALONG; row++) {
      for (let column = 0; column <= GROUND_WAVE_SEGMENTS_ACROSS; column++) {
        this.surfacePoint(this.point, column / GROUND_WAVE_SEGMENTS_ACROSS, row / GROUND_WAVE_SEGMENTS_ALONG);
        position.setXYZ(index++, this.point.x, this.point.y + 0.02, this.point.z);
      }
    }

    position.needsUpdate = true;
  }

  private createGeometry(): THREE.BufferGeometry {
    const columns = GROUND_WAVE_SEGMENTS_ACROSS + 1;
    const positions = new Float32Array(columns * (GROUND_WAVE_SEGMENTS_ALONG + 1) * 3);
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let row = 0; row <= GROUND_WAVE_SEGMENTS_ALONG; row++) {
      for (let column = 0; column <= GROUND_WAVE_SEGMENTS_ACROSS; column++) {
        uvs.push(column / GROUND_WAVE_SEGMENTS_ACROSS, row / GROUND_WAVE_SEGMENTS_ALONG);
        if (row < GROUND_WAVE_SEGMENTS_ALONG && column < GROUND_WAVE_SEGMENTS_ACROSS) {
          const a = row * columns + column;
          indices.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    return geometry;
  }

  private createMaterial(coreHex: number): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: true,
    });
    const coords = uv();
    const across = coords.x;
    const along = coords.y;
    const edges = smoothstep(0, 0.18, across).mul(smoothstep(1, 0.82, across));
    const body = smoothstep(0, 0.6, along).mul(smoothstep(1, 0.82, along));
    const streaks = mx_noise_float(vec2(across.mul(5), along.mul(6).add(this.time.mul(5)))).mul(0.5).add(0.5);
    const crest = smoothstep(GROUND_WAVE_CREST - 0.18, GROUND_WAVE_CREST, along).mul(smoothstep(1, GROUND_WAVE_CREST + 0.05, along));
    const foam = crest.mul(smoothstep(0.35, 0.75, streaks));
    const tint = mix(this.waveColor, color(coreHex), foam);

    material.colorNode = tint
      .mul(body.mul(streaks.mul(0.9).add(0.35)).add(crest.mul(1.2)))
      .mul(edges)
      .mul(this.opacity);

    return material;
  }
}
