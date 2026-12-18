import * as THREE from "three/webgpu";
import { GameObject } from "@objects/game-object";
import { PlayerStore } from "@shared/stores";
import { PlayerSettings } from "@shared/types";
import { getSlashGradientCanvas } from "@shared/slash-gradient";
import {
  SLASH_GROUND_LOOKAHEAD,
  SLASH_INK_DARKNESS,
  SLASH_INK_OPACITY,
  SLASH_RADIAL_SEGMENTS,
  SLASH_RENDER_ORDER,
  SLASH_WATER_LEVEL,
} from "@shared/constants";

export type GroundSampler = (x: number, z: number) => number | null;

export type SwordSlashOptions = {
  color?: number;
  ground?: GroundSampler;
  groundOffset?: number;
  lifetime?: number;
  mirror?: number;
  size?: number;
  speed?: number;
  tilt?: number;
};

type SlashLayer = { material: THREE.MeshBasicMaterial; mesh: THREE.Group; opacity: number };

export class SwordSlash extends GameObject {
  public budget = { dust: 0, sparks: 0 };
  public direction: THREE.Vector3;
  public elapsed: number;
  public groundHeight: number | null = null;
  public ownerId: string;

  private arc: THREE.Group;
  private gradient: THREE.CanvasTexture;
  private ground: GroundSampler | null;
  private groundOffset: number;
  private layers: SlashLayer[];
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
    this.ground = options.ground ?? null;
    this.groundOffset = options.groundOffset ?? this.settings.slashSpawnHeight;
    this.lifetime = options.lifetime ?? this.settings.slashLifetime;
    this.size = options.size ?? 1;
    this.speed = options.speed ?? this.settings.slashSpeed;
    this.gradient = new THREE.CanvasTexture(getSlashGradientCanvas());

    const { slashCoreColor, slashHeight, slashRadius, slashTilt, slashWidth } = this.settings;
    const color = options.color ?? this.settings.slashColor;

    this.layers = [
      this.createLayer(this.createInkMaterial(color), SLASH_INK_OPACITY, slashRadius * 1.01, slashHeight * 1.12, slashWidth * 1.1),
      this.createLayer(this.createGlowMaterial(color), 0.35, slashRadius * 1.05, slashHeight * 1.45, slashWidth * 1.4),
      this.createLayer(this.createGlowMaterial(color), 1, slashRadius, slashHeight, slashWidth),
      this.createLayer(this.createGlowMaterial(slashCoreColor), 0.85, slashRadius * 0.97, slashHeight * 0.52, slashWidth * 0.45),
    ];
    this.layers.forEach((layer, index) => layer.mesh.traverse((child) => (child.renderOrder = SLASH_RENDER_ORDER + index)));

    this.arc = new THREE.Group();
    this.arc.add(...this.layers.map((layer) => layer.mesh));
    this.arc.rotation.z = THREE.MathUtils.degToRad(options.tilt ?? slashTilt) * (options.mirror ?? 1);

    this.mesh = new THREE.Group();
    this.mesh.add(this.arc);
    this.mesh.position.copy(origin);
    this.mesh.rotation.order = "YXZ";
    this.mesh.rotation.y = Math.atan2(this.direction.x, this.direction.z);
    this.followGround(1);
  }

  public get life(): number {
    return Math.min(this.elapsed / this.lifetime, 1);
  }

  public update(delta: number): void {
    this.elapsed += delta;

    const life = this.life;
    const spread = 1 + this.settings.slashGrow * life;
    const fade = Math.min(life / 0.12, 1) * (1 - Math.pow(life, 2.2));

    this.mesh.position.addScaledVector(this.direction, this.speed * delta);
    this.mesh.scale.setScalar(spread * this.size);
    this.followGround(1 - Math.exp(-delta * 22));

    for (const layer of this.layers) layer.material.opacity = fade * layer.opacity;
  }

  public sampleEdge(target: THREE.Vector3, along: number, across: number): THREE.Vector3 {
    const { slashArc, slashHeight, slashRadius } = this.settings;
    const angle = (along * THREE.MathUtils.degToRad(slashArc)) / 2;
    target.set(Math.sin(angle) * slashRadius, across * slashHeight * 0.5, Math.cos(angle) * slashRadius);
    this.arc.updateWorldMatrix(true, false);
    return this.arc.localToWorld(target);
  }

  public isExpired(): boolean {
    return this.elapsed >= this.lifetime;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    for (const layer of this.layers) {
      layer.mesh.traverse((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      layer.material.dispose();
    }
    this.gradient.dispose();
  }

  private followGround(blend: number): void {
    if (!this.ground) return;

    const { x, z } = this.mesh.position;
    const lookahead = SLASH_GROUND_LOOKAHEAD * this.mesh.scale.x;
    const here = Math.max(this.ground(x, z) ?? this.groundHeight ?? this.mesh.position.y - this.groundOffset, SLASH_WATER_LEVEL);
    const ahead = Math.max(this.ground(x + this.direction.x * lookahead, z + this.direction.z * lookahead) ?? here, SLASH_WATER_LEVEL);
    const target = Math.max(here, ahead) + this.groundOffset;
    const pitch = Math.atan2(ahead - here, lookahead);

    this.groundHeight = here;
    this.mesh.position.y = THREE.MathUtils.lerp(this.mesh.position.y, target, blend);
    this.mesh.rotation.x = THREE.MathUtils.lerp(this.mesh.rotation.x, -pitch, blend);
  }

  private createLayer(material: THREE.MeshBasicMaterial, opacity: number, radius: number, height: number, width: number): SlashLayer {
    const mesh = new THREE.Group();
    const arc = THREE.MathUtils.degToRad(this.settings.slashArc);

    mesh.add(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, SLASH_RADIAL_SEGMENTS, 1, true, -arc / 2, arc), material));
    if (width > 0) mesh.add(new THREE.Mesh(createCrescentGeometry(radius, width, arc), material));

    return { material, mesh, opacity };
  }

  private createInkMaterial(color: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      alphaMap: this.gradient,
      color: new THREE.Color(color).multiplyScalar(SLASH_INK_DARKNESS),
      depthWrite: false,
      opacity: SLASH_INK_OPACITY,
      side: THREE.DoubleSide,
      transparent: true,
      toneMapped: false,
    });
  }

  private createGlowMaterial(color: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      blending: THREE.AdditiveBlending,
      color,
      depthWrite: false,
      map: this.gradient,
      side: THREE.DoubleSide,
      transparent: true,
      toneMapped: false,
    });
  }
}

function createCrescentGeometry(radius: number, width: number, arc: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const inner = Math.max(radius - width, 0);

  for (let segment = 0; segment <= SLASH_RADIAL_SEGMENTS; segment++) {
    const u = segment / SLASH_RADIAL_SEGMENTS;
    const angle = -arc / 2 + arc * u;
    const taper = Math.sin(Math.PI * u);
    const edge = radius - (radius - inner) * taper;

    positions.push(Math.sin(angle) * edge, 0, Math.cos(angle) * edge, Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
    uvs.push(u, 0, u, 1);

    if (segment < SLASH_RADIAL_SEGMENTS) {
      const a = segment * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}
