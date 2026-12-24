import * as THREE from "three/webgpu";
import { float, max, smoothstep, uniform, uv } from "three/tsl";
import {
  ENEMY_TELEGRAPH_LIFT,
  ENEMY_TELEGRAPH_RINGS,
  ENEMY_TELEGRAPH_SAMPLES,
  ENEMY_TELEGRAPH_SEGMENTS,
} from "@config/enemy";
import { TOON_SKIP_LAYER } from "@config/toon";
import type { HeightSampler } from "@root/types/terrain";

export class AttackTelegraph {
  public readonly mesh: THREE.Mesh;

  private arc = 360;
  private center = new THREE.Vector2();
  private closed = uniform(1);
  private extent = 0;
  private heights: number[] = [];
  private material: THREE.MeshBasicNodeMaterial;
  private opacity = uniform(0);
  private progress = uniform(0);
  private sectorColor = uniform(new THREE.Color());
  private visibility = 0;

  constructor() {
    this.material = this.createMaterial();
    this.mesh = new THREE.Mesh(this.createGeometry(), this.material);
    this.mesh.name = "attack-telegraph";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    this.mesh.layers.enable(TOON_SKIP_LAYER);
  }

  public setArc(degrees: number): void {
    this.arc = THREE.MathUtils.clamp(degrees, 5, 360);
    this.closed.value = this.arc >= 360 ? 1 : 0;
  }

  public place(origin: THREE.Vector3, heading: number, range: number, ground: HeightSampler): void {
    this.sampleGround(origin, range, ground);
    this.mesh.position.copy(origin);

    const position = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arc = THREE.MathUtils.degToRad(this.arc);

    for (let index = 0, segment = 0; segment <= ENEMY_TELEGRAPH_SEGMENTS; segment++) {
      const angle = heading + (segment / ENEMY_TELEGRAPH_SEGMENTS - 0.5) * arc;
      for (let ring = 0; ring <= ENEMY_TELEGRAPH_RINGS; ring++) {
        const radius = (ring / ENEMY_TELEGRAPH_RINGS) * range;
        const x = Math.sin(angle) * radius;
        const z = Math.cos(angle) * radius;
        position.setXYZ(index++, x, this.heightAt(origin.x + x, origin.z + z) - origin.y + ENEMY_TELEGRAPH_LIFT, z);
      }
    }
    position.needsUpdate = true;
  }

  public update(delta: number, active: boolean, progress: number, color: number, opacity: number): void {
    this.visibility += ((active ? 1 : 0) - this.visibility) * (1 - Math.exp(-delta * (active ? 18 : 12)));
    if (active) this.progress.value = progress;
    this.sectorColor.value.setHex(color);
    this.opacity.value = this.visibility * opacity;
    this.mesh.visible = this.opacity.value > 0.01;
  }

  public hide(): void {
    this.visibility = 0;
    this.opacity.value = 0;
    this.mesh.visible = false;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }

  private sampleGround(origin: THREE.Vector3, range: number, ground: HeightSampler): void {
    const drift = Math.max(Math.abs(origin.x - this.center.x), Math.abs(origin.z - this.center.y));
    if (this.heights.length && drift + range <= this.extent) return;

    this.center.set(origin.x, origin.z);
    this.extent = range + 0.35;
    this.heights = [];
    for (let row = 0; row < ENEMY_TELEGRAPH_SAMPLES; row++) {
      for (let column = 0; column < ENEMY_TELEGRAPH_SAMPLES; column++) {
        const x = (column / (ENEMY_TELEGRAPH_SAMPLES - 1)) * 2 - 1;
        const z = (row / (ENEMY_TELEGRAPH_SAMPLES - 1)) * 2 - 1;
        this.heights.push(ground(origin.x + x * this.extent, origin.z + z * this.extent));
      }
    }
  }

  private heightAt(x: number, z: number): number {
    const last = ENEMY_TELEGRAPH_SAMPLES - 1;
    const column = THREE.MathUtils.clamp(((x - this.center.x) / this.extent + 1) / 2, 0, 1) * last;
    const row = THREE.MathUtils.clamp(((z - this.center.y) / this.extent + 1) / 2, 0, 1) * last;
    const left = Math.min(Math.floor(column), last - 1);
    const top = Math.min(Math.floor(row), last - 1);
    const height = (offsetColumn: number, offsetRow: number) => this.heights[(top + offsetRow) * ENEMY_TELEGRAPH_SAMPLES + left + offsetColumn];

    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(height(0, 0), height(1, 0), column - left),
      THREE.MathUtils.lerp(height(0, 1), height(1, 1), column - left),
      row - top,
    );
  }

  private createGeometry(): THREE.BufferGeometry {
    const columns = ENEMY_TELEGRAPH_RINGS + 1;
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let segment = 0; segment <= ENEMY_TELEGRAPH_SEGMENTS; segment++) {
      for (let ring = 0; ring <= ENEMY_TELEGRAPH_RINGS; ring++) {
        uvs.push(ring / ENEMY_TELEGRAPH_RINGS, segment / ENEMY_TELEGRAPH_SEGMENTS);
        if (segment === ENEMY_TELEGRAPH_SEGMENTS || ring === ENEMY_TELEGRAPH_RINGS) continue;
        const a = segment * columns + ring;
        indices.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
      }
    }

    const geometry = new THREE.BufferGeometry();
    const vertices = new Float32Array(columns * (ENEMY_TELEGRAPH_SEGMENTS + 1) * 3);
    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    return geometry;
  }

  private createMaterial(): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({ depthWrite: false, side: THREE.DoubleSide, toneMapped: false, transparent: true });
    const radial = uv().x;
    const across = uv().y.sub(0.5).abs().mul(2);
    const rim = smoothstep(0.93, 0.97, radial);
    const sides = smoothstep(0.93, 0.98, across).mul(float(1).sub(this.closed));
    const filled = smoothstep(this.progress.add(0.02), this.progress.sub(0.02), radial).mul(0.4);

    material.colorNode = this.sectorColor;
    material.opacityNode = max(max(rim, sides).mul(0.9), filled.add(0.14)).mul(this.opacity).clamp(0, 1);

    return material;
  }
}
