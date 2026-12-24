import * as THREE from "three/webgpu";
import { SLASH_RADIAL_SEGMENTS } from "@config/skillshot";
import { TOON_SKIP_LAYER } from "@config/toon";
import { getSlashGradientCanvas } from "@vfx/slash-gradient";

type CrescentLayer = { geometry: THREE.BufferGeometry; lift: number; material: THREE.MeshBasicMaterial; opacity: number; width: number };

export class SaberCrescent {
  public readonly mesh: THREE.Group;
  public age = 0;
  public released = false;

  private axisX = new THREE.Vector3();
  private axisY = new THREE.Vector3();
  private head = 0;
  private inward = new THREE.Vector3();
  private layers: CrescentLayer[];
  private point = new THREE.Vector3();
  private radius = 0;
  private sweep = 0;
  private texture: THREE.CanvasTexture;
  private velocity = new THREE.Vector3();

  constructor(start: THREE.Vector3, middle: THREE.Vector3, end: THREE.Vector3, width: number, color: number, coreColor: number) {
    this.texture = new THREE.CanvasTexture(getSlashGradientCanvas());
    this.mesh = new THREE.Group();
    this.mesh.name = "saber-crescent";
    this.mesh.visible = false;
    this.fitArc(start, middle, end);
    this.layers = [
      this.createLayer(color, 0.4, width * 1.5, width * 0.12),
      this.createLayer(color, 1, width, 0),
      this.createLayer(coreColor, 0.9, width * 0.4, -width * 0.04),
    ];
  }

  public setProgress(progress: number): void {
    if (this.released) return;

    const head = THREE.MathUtils.clamp(progress, 0, 1);
    if (head <= this.head) return;

    this.head = head;
    this.mesh.visible = true;
    this.layers.forEach((layer) => this.shape(layer));
  }

  public release(velocity: THREE.Vector3): void {
    this.released = true;
    this.velocity.copy(velocity);
  }

  public update(delta: number, lifetime: number): boolean {
    if (!this.released) return true;

    this.age += delta;
    this.mesh.position.addScaledVector(this.velocity, delta);

    const fade = Math.pow(THREE.MathUtils.clamp(1 - this.age / lifetime, 0, 1), 1.5);
    for (const layer of this.layers) layer.material.opacity = layer.opacity * fade;

    return this.age < lifetime;
  }

  public sampleEdge(target: THREE.Vector3, along: number): THREE.Vector3 {
    this.arcPoint(target, this.head * along);
    this.mesh.updateWorldMatrix(true, false);
    return this.mesh.localToWorld(target);
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    for (const layer of this.layers) {
      layer.geometry.dispose();
      layer.material.dispose();
    }
    this.texture.dispose();
  }

  private createLayer(color: number, opacity: number, width: number, lift: number): CrescentLayer {
    const vertices = (SLASH_RADIAL_SEGMENTS + 1) * 2;
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let segment = 0; segment <= SLASH_RADIAL_SEGMENTS; segment++) {
      const u = segment / SLASH_RADIAL_SEGMENTS;
      uvs.push(u, 0, u, 1);
      if (segment < SLASH_RADIAL_SEGMENTS) {
        const a = segment * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));

    const material = new THREE.MeshBasicMaterial({
      blending: THREE.AdditiveBlending,
      color,
      depthWrite: false,
      map: this.texture,
      opacity,
      side: THREE.DoubleSide,
      transparent: true,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);

    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    mesh.layers.enable(TOON_SKIP_LAYER);
    this.mesh.add(mesh);

    return { geometry, lift, material, opacity, width };
  }

  private shape(layer: CrescentLayer): void {
    const position = layer.geometry.getAttribute("position") as THREE.BufferAttribute;

    for (let segment = 0; segment <= SLASH_RADIAL_SEGMENTS; segment++) {
      const u = segment / SLASH_RADIAL_SEGMENTS;
      const t = this.head * u;
      const taper = Math.sin(Math.PI * u);

      this.arcPoint(this.point, t);
      this.inward.copy(this.point).negate().normalize();
      const reach = this.radius * 0.9;

      this.point.addScaledVector(this.inward, -layer.lift * taper);
      position.setXYZ(segment * 2 + 1, this.point.x, this.point.y, this.point.z);
      this.point.addScaledVector(this.inward, Math.min((layer.width + layer.lift) * taper, reach));
      position.setXYZ(segment * 2, this.point.x, this.point.y, this.point.z);
    }

    position.needsUpdate = true;
  }

  private arcPoint(target: THREE.Vector3, along: number): THREE.Vector3 {
    const angle = this.sweep * along;
    return target
      .set(0, 0, 0)
      .addScaledVector(this.axisX, Math.cos(angle) * this.radius)
      .addScaledVector(this.axisY, Math.sin(angle) * this.radius);
  }

  private fitArc(start: THREE.Vector3, middle: THREE.Vector3, end: THREE.Vector3): void {
    const toMiddle = new THREE.Vector3().subVectors(middle, start);
    const toEnd = new THREE.Vector3().subVectors(end, start);
    const normal = new THREE.Vector3().crossVectors(toMiddle, toEnd);
    const denominator = 2 * normal.lengthSq();

    if (denominator < 1e-10) {
      this.mesh.position.copy(start).lerp(end, 0.5).addScaledVector(new THREE.Vector3(0, -1, 0), toEnd.length());
    } else {
      const offset = new THREE.Vector3()
        .crossVectors(normal, toMiddle)
        .multiplyScalar(toEnd.lengthSq())
        .add(new THREE.Vector3().crossVectors(toEnd, normal).multiplyScalar(toMiddle.lengthSq()))
        .divideScalar(denominator);
      this.mesh.position.copy(start).add(offset);
    }

    this.radius = this.mesh.position.distanceTo(start);
    this.axisX.subVectors(start, this.mesh.position).normalize();
    normal.crossVectors(this.axisX, new THREE.Vector3().subVectors(middle, this.mesh.position)).normalize();
    this.axisY.crossVectors(normal, this.axisX).normalize();

    const angleOf = (point: THREE.Vector3): number => {
      const offset = new THREE.Vector3().subVectors(point, this.mesh.position);
      return THREE.MathUtils.euclideanModulo(Math.atan2(offset.dot(this.axisY), offset.dot(this.axisX)), Math.PI * 2);
    };

    this.sweep = angleOf(end);
    if (angleOf(middle) > this.sweep) {
      this.axisY.negate();
      this.sweep = angleOf(end);
    }
  }
}
