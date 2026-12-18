import * as THREE from "three/webgpu";
import { GameObject } from "@objects/game-object";
import { PlayerStore } from "@shared/stores";
import { PlayerSettings } from "@shared/types";
import { SLASH_RADIAL_SEGMENTS } from "@shared/constants";

export type SwordSlashOptions = {
  color?: number;
  lifetime?: number;
  mirror?: number;
  size?: number;
  speed?: number;
  tilt?: number;
};

export class SwordSlash extends GameObject {
  public direction: THREE.Vector3;
  public elapsed: number;
  public ownerId: string;

  private blade: THREE.Mesh;
  private core: THREE.Mesh;
  private gradient: THREE.CanvasTexture | null = null;
  private lifetime: number;
  private settings: PlayerSettings;
  private size: number;
  private speed: number;

  constructor(ownerId: string, origin: THREE.Vector3, direction: THREE.Vector3, options: SwordSlashOptions = {}) {
    super();
    this.direction = direction.clone().setY(0).normalize();
    this.elapsed = 0;
    this.name = "sword-slash";
    this.ownerId = ownerId;
    this.settings = PlayerStore.getState();
    this.lifetime = options.lifetime ?? this.settings.slashLifetime;
    this.size = options.size ?? 1;
    this.speed = options.speed ?? this.settings.slashSpeed;

    const { slashColor, slashCoreColor, slashHeight, slashRadius, slashTilt } = this.settings;

    this.blade = this.createArc(slashRadius, slashHeight, options.color ?? slashColor, 1);
    this.core = this.createArc(slashRadius * 0.94, slashHeight * 0.52, slashCoreColor, 0.85);

    const group = new THREE.Group();
    group.add(this.blade, this.core);
    group.rotation.z = THREE.MathUtils.degToRad(options.tilt ?? slashTilt) * (options.mirror ?? 1);

    this.mesh = new THREE.Group();
    this.mesh.add(group);
    this.mesh.position.copy(origin);
    this.mesh.rotation.y = Math.atan2(this.direction.x, this.direction.z);
  }

  public update(delta: number): void {
    this.elapsed += delta;

    const life = Math.min(this.elapsed / this.lifetime, 1);
    const spread = 1 + this.settings.slashGrow * life;
    const fade = Math.min(life / 0.12, 1) * (1 - Math.pow(life, 2.2));

    this.mesh.position.addScaledVector(this.direction, this.speed * delta);
    this.mesh.scale.setScalar(spread * this.size);

    (this.blade.material as THREE.MeshBasicMaterial).opacity = fade;
    (this.core.material as THREE.MeshBasicMaterial).opacity = fade * 0.85;
  }

  public isExpired(): boolean {
    return this.elapsed >= this.lifetime;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.blade.geometry.dispose();
    this.core.geometry.dispose();
    (this.blade.material as THREE.Material).dispose();
    (this.core.material as THREE.Material).dispose();
  }

  private createArc(radius: number, height: number, color: number, opacity: number): THREE.Mesh {
    const geometry = new THREE.CylinderGeometry(
      radius,
      radius,
      height,
      SLASH_RADIAL_SEGMENTS,
      1,
      true,
      -THREE.MathUtils.degToRad(this.settings.slashArc) / 2,
      THREE.MathUtils.degToRad(this.settings.slashArc),
    );
    const material = new THREE.MeshBasicMaterial({
      blending: THREE.AdditiveBlending,
      color,
      depthWrite: false,
      map: this.getGradient(),
      opacity,
      side: THREE.DoubleSide,
      transparent: true,
      toneMapped: false,
    });

    return new THREE.Mesh(geometry, material);
  }

  private getGradient(): THREE.CanvasTexture {
    if (this.gradient) return this.gradient;

    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;

    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    const image = context.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;
        const along = Math.pow(Math.sin(Math.PI * u), 1.4);
        const across = Math.pow(Math.sin(Math.PI * v), 0.75);
        const edge = 0.35 + 0.65 * Math.pow(Math.abs(2 * v - 1), 3);
        const index = (y * size + x) * 4;
        const value = Math.round(255 * along * across * edge);

        image.data[index] = value;
        image.data[index + 1] = value;
        image.data[index + 2] = value;
        image.data[index + 3] = 255;
      }
    }

    context.putImageData(image, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.gradient = texture;

    return texture;
  }
}
