import * as THREE from "three/webgpu";
import { fract, smoothstep, uniform, uv } from "three/tsl";
import { SKILLSHOT_TELEGRAPH_LIFT, SKILLSHOT_TELEGRAPH_SEGMENTS } from "@config/skillshot";
import { TOON_SKIP_LAYER } from "@config/toon";
import type { HeightSampler } from "@root/types/terrain";

export type TelegraphStyle = {
  arrowCount: number;
  arrowSpeed: number;
  arrows: number;
  color: number;
  edge: number;
  fill: number;
  opacity: number;
};

export class SkillshotTelegraph {
  public readonly mesh: THREE.Mesh;

  private arrowCount = uniform(9);
  private arrowSpeed = uniform(1.6);
  private arrows = uniform(0.35);
  private edge = uniform(0.2);
  private fill = uniform(0.12);
  private geometry: THREE.BufferGeometry;
  private material: THREE.MeshBasicNodeMaterial;
  private opacity = uniform(0);
  private pathColor = uniform(new THREE.Color());
  private progress = uniform(0);
  private strength = 1;
  private time = uniform(0);
  private visibility = 0;

  constructor(start: THREE.Vector3, direction: THREE.Vector3, range: number, width: number, height: HeightSampler) {
    this.geometry = this.createGeometry(start, direction, range, width, height);
    this.material = this.createMaterial();
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = "skillshot-telegraph";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.layers.enable(TOON_SKIP_LAYER);
  }

  public setStyle(style: TelegraphStyle): void {
    this.arrowCount.value = style.arrowCount;
    this.arrowSpeed.value = style.arrowSpeed;
    this.arrows.value = style.arrows;
    this.edge.value = style.edge;
    this.fill.value = style.fill;
    this.pathColor.value.setHex(style.color);
    this.strength = style.opacity;
  }

  public update(delta: number, progress: number, closing: boolean): boolean {
    const target = closing ? 0 : 1;
    this.visibility += (target - this.visibility) * (1 - Math.exp(-delta * (closing ? 6 : 16)));
    this.time.value += delta;
    this.progress.value = progress;
    this.opacity.value = this.visibility * this.strength;
    return !closing || this.visibility > 0.01;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }

  private createGeometry(start: THREE.Vector3, direction: THREE.Vector3, range: number, width: number, height: HeightSampler): THREE.BufferGeometry {
    const forward = direction.clone().setY(0).normalize();
    const side = new THREE.Vector3(forward.z, 0, -forward.x).multiplyScalar(width / 2);
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const point = new THREE.Vector3();

    for (let segment = 0; segment <= SKILLSHOT_TELEGRAPH_SEGMENTS; segment++) {
      const along = segment / SKILLSHOT_TELEGRAPH_SEGMENTS;
      for (const across of [-1, 1]) {
        point.copy(start).addScaledVector(forward, range * along).addScaledVector(side, across);
        point.y = height(point.x, point.z) + SKILLSHOT_TELEGRAPH_LIFT;
        positions.push(point.x, point.y, point.z);
        uvs.push(along, (across + 1) / 2);
      }
      if (segment < SKILLSHOT_TELEGRAPH_SEGMENTS) {
        const a = segment * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    return geometry;
  }

  private createMaterial(): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: true,
    });
    const coords = uv();
    const along = coords.x;
    const across = coords.y.sub(0.5).abs().mul(2);
    const inner = this.edge.oneMinus();
    const edges = smoothstep(inner.sub(0.05), inner.add(0.05), across).mul(smoothstep(1, 0.97, across));
    const fill = this.fill.mul(across.oneMinus());
    const chevrons = smoothstep(0.55, 0.62, fract(along.mul(this.arrowCount).sub(across.mul(0.35)).sub(this.time.mul(this.arrowSpeed))))
      .mul(this.arrows)
      .mul(across.oneMinus());
    const ends = smoothstep(0, 0.04, along).mul(smoothstep(1, 0.92, along));
    const passed = smoothstep(this.progress.sub(0.02), this.progress.add(0.02), along);

    material.colorNode = this.pathColor.mul(edges.add(fill).add(chevrons)).mul(ends).mul(passed.mul(0.75).add(0.25)).mul(this.opacity);

    return material;
  }
}
