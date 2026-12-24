import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";
import { createToonMaterial } from "@shaders/toon-material";
import {
  COMBAT_DUMMY_FALL_ANGLE,
  COMBAT_DUMMY_FLASH_TIME,
  COMBAT_DUMMY_SPRING_DAMPING,
  COMBAT_DUMMY_SPRING_STIFFNESS,
} from "@config/combat";
import { TOON_SKIP_LAYER } from "@config/toon";
import type { BodyShape } from "@root/types/combat";
import { CombatSettings } from "@stores/combat-store";

const UP = new THREE.Vector3(0, 1, 0);
const MAX_TILT = Math.PI / 2 - 0.05;
const MAX_STEP = 1 / 60;

export abstract class CombatBody {
  public readonly root = new THREE.Group();
  public dead = false;
  public health: number;
  public height: number;
  public maxHealth: number;
  public radius: number;

  protected charge = uniform(0);
  protected chargeColor = uniform(new THREE.Color());
  protected pivot = new THREE.Group();
  protected sinceHit = Infinity;

  private axis = new THREE.Vector3();
  private fall = new THREE.Vector2();
  private flash = uniform(0);
  private flashColor = uniform(new THREE.Color());
  private flashStrength = uniform(1);
  private hitbox: THREE.Mesh;
  private materials: THREE.Material[] = [];
  private tilt = new THREE.Vector2();
  private tiltVelocity = new THREE.Vector2();

  constructor(
    protected model: THREE.Object3D,
    private baseHeight: number,
    private baseScale: number,
    shape: BodyShape,
  ) {
    this.maxHealth = shape.health;
    this.health = shape.health;
    this.height = baseHeight * shape.scale;
    this.radius = shape.radius;

    model.traverse((child) => {
      child.layers.enable(TOON_SKIP_LAYER);
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      child.receiveShadow = true;
      child.material = this.createMaterial(child.material as THREE.Material);
    });

    this.hitbox = new THREE.Mesh(
      this.createHitboxGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xff4e9b, depthTest: false, transparent: true, opacity: 0.6, wireframe: true }),
    );
    this.hitbox.layers.enable(TOON_SKIP_LAYER);
    this.hitbox.renderOrder = 20;
    this.hitbox.visible = false;

    this.model.scale.setScalar(baseScale * shape.scale);
    this.pivot.add(model, this.hitbox);
    this.root.add(this.pivot);
  }

  public getBarAnchor(target: THREE.Vector3, offset: number): THREE.Vector3 {
    return target.copy(this.root.position).addScaledVector(UP, this.height + offset);
  }

  public hit(amount: number, direction: THREE.Vector3, wobble: number): boolean {
    if (this.dead) return false;

    this.health = Math.max(this.health - amount, 0);
    this.sinceHit = 0;
    this.flash.value = 1;
    this.push(direction, wobble);

    if (this.health > 0) return false;

    this.dead = true;
    this.fall.set(direction.x, direction.z);
    if (this.fall.lengthSq() < 1e-6) this.fall.set(0, 1);
    this.fall.normalize().multiplyScalar(COMBAT_DUMMY_FALL_ANGLE);
    return true;
  }

  public revive(): void {
    this.dead = false;
    this.health = this.maxHealth;
    this.sinceHit = Infinity;
    this.fall.set(0, 0);
  }

  public dispose(): void {
    this.root.removeFromParent();
    this.materials.forEach((material) => material.dispose());
    this.hitbox.geometry.dispose();
    (this.hitbox.material as THREE.Material).dispose();
  }

  protected applyShape(shape: BodyShape, combat: CombatSettings): void {
    const height = this.baseHeight * shape.scale;

    if (shape.health !== this.maxHealth) {
      this.health = Math.min(this.health, shape.health);
      if (this.sinceHit === Infinity) this.health = shape.health;
      this.maxHealth = shape.health;
    }

    if (height !== this.height || shape.radius !== this.radius) {
      this.height = height;
      this.radius = shape.radius;
      this.model.scale.setScalar(this.baseScale * shape.scale);
      this.hitbox.geometry.dispose();
      this.hitbox.geometry = this.createHitboxGeometry();
    }

    this.hitbox.visible = combat.showHitboxes;
    this.flashColor.value.setHex(combat.dummyFlashColor);
    this.flashStrength.value = combat.dummyFlash;
  }

  protected updateBody(delta: number): void {
    this.sinceHit += delta;
    this.flash.value = Math.max(this.flash.value - delta / COMBAT_DUMMY_FLASH_TIME, 0);

    for (let remaining = delta; remaining > 0; remaining -= MAX_STEP) this.integrate(Math.min(remaining, MAX_STEP));

    const angle = this.tilt.length();
    if (angle < 1e-5) {
      this.pivot.quaternion.identity();
    } else {
      this.axis.set(this.tilt.y, 0, -this.tilt.x).divideScalar(angle);
      this.pivot.quaternion.setFromAxisAngle(this.axis, angle);
    }
  }

  protected resetTilt(): void {
    this.tilt.set(0, 0);
    this.tiltVelocity.set(0, 0);
    this.pivot.quaternion.identity();
  }

  private push(direction: THREE.Vector3, wobble: number): void {
    const length = Math.hypot(direction.x, direction.z);
    if (length < 1e-6) return;
    this.tiltVelocity.x += (direction.x / length) * wobble;
    this.tiltVelocity.y += (direction.z / length) * wobble;
  }

  private integrate(step: number): void {
    const targetX = this.dead ? this.fall.x : 0;
    const targetY = this.dead ? this.fall.y : 0;

    this.tiltVelocity.x += ((targetX - this.tilt.x) * COMBAT_DUMMY_SPRING_STIFFNESS - this.tiltVelocity.x * COMBAT_DUMMY_SPRING_DAMPING) * step;
    this.tiltVelocity.y += ((targetY - this.tilt.y) * COMBAT_DUMMY_SPRING_STIFFNESS - this.tiltVelocity.y * COMBAT_DUMMY_SPRING_DAMPING) * step;
    this.tilt.addScaledVector(this.tiltVelocity, step);

    if (this.tilt.length() > MAX_TILT) {
      this.tilt.setLength(MAX_TILT);
      this.tiltVelocity.multiplyScalar(-0.25);
    }
  }

  private createMaterial(source: THREE.Material): THREE.Material {
    const material = createToonMaterial(source);
    const glow = this.flashColor.mul(this.flash.mul(this.flashStrength)).add(this.chargeColor.mul(this.charge));

    const target = material as unknown as { emissiveNode: THREE.Node | null };

    target.emissiveNode = target.emissiveNode ? glow.add(target.emissiveNode) : glow;
    this.materials.push(material);
    return material;
  }

  private createHitboxGeometry(): THREE.BufferGeometry {
    const length = Math.max(this.height - this.radius * 2, 0.01);
    return new THREE.CapsuleGeometry(this.radius, length, 4, 12).translate(0, length / 2 + this.radius, 0);
  }
}
