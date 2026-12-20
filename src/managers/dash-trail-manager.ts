import * as THREE from "three/webgpu";
import { color, normalView, uniform } from "three/tsl";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { FootFlame } from "@objects/foot-flame";
import { Player } from "@objects/player";
import { ParticleManager } from "@managers/particle-manager";
import { ParticleStyle } from "@shared/enums";
import { PlayerStore } from "@shared/stores";
import { findBoneByName } from "@shared/utils";
import {
  DASH_FIRE_CORE_COLOR,
  DASH_FIRE_FEET,
  DASH_FIRE_MID_COLOR,
  DASH_GHOST_POOL,
  DASH_SMOKE_COLORS,
  SLASH_DUST_LAND_COLORS,
  TOON_SKIP_LAYER,
} from "@shared/constants";

type Ghost = {
  age: number;
  bones: THREE.Bone[];
  color: ReturnType<typeof uniform<THREE.Color>>;
  opacity: ReturnType<typeof uniform<number>>;
  root: THREE.Object3D;
};

type DashFoot = { bone: THREE.Object3D; budget: { embers: number; fire: number; smoke: number }; flame: FootFlame; toe: THREE.Object3D };

type DashTrail = {
  bones: THREE.Bone[];
  budget: number;
  dashing: boolean;
  direction: THREE.Vector3;
  feet: DashFoot[];
  ghosts: Ghost[];
  last: THREE.Vector3;
  next: number;
  travel: number;
};

const collectBones = (root: THREE.Object3D): THREE.Bone[] => {
  const bones: THREE.Bone[] = [];
  root.traverse((child) => {
    if (child instanceof THREE.Bone) bones.push(child);
  });
  return bones;
};

export class DashTrailManager {
  private backward = new THREE.Vector3();
  private origin = new THREE.Vector3();
  private outward = new THREE.Vector3();
  private trails = new Map<string, DashTrail>();

  constructor(
    private scene: THREE.Scene,
    private players: Map<string, Player>,
    private particles: ParticleManager,
  ) {}

  public update(delta: number, _elapsed: number): void {
    const settings = PlayerStore.getState();
    const step = delta * settings.animationSpeed;

    for (const [playerId, player] of this.players) {
      const trail = this.getTrail(playerId, player);

      if (player.isDashing && !trail.dashing) {
        this.emitDust(player);
        trail.last.copy(player.mesh.position);
        trail.travel = settings.dashGhostSpacing;
      }
      trail.dashing = player.isDashing;

      if (player.isDashing) {
        this.spawnAlongPath(trail, player, settings.dashGhostSpacing);
        this.emitStreaks(trail, player, step);
      }

      if (player.dashDirection) trail.direction.copy(player.dashDirection).setY(0).normalize();
      this.updateFeet(trail, player, step);

      for (const ghost of trail.ghosts) this.updateGhost(ghost, step);
    }
  }

  public prewarm(renderer: THREE.WebGPURenderer, camera: THREE.Camera): void {
    const warmed: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];

    for (const [playerId, player] of this.players) {
      const trail = this.getTrail(playerId, player);
      while (trail.ghosts.length < DASH_GHOST_POOL) trail.ghosts.push(this.createGhost(player));
      warmed.push(...trail.ghosts.map((ghost) => ghost.root), ...trail.feet.map((foot) => foot.flame.mesh));
    }

    for (const object of warmed) {
      object.visible = true;
      object.traverse((child) => {
        if (!child.frustumCulled) return;
        child.frustumCulled = false;
        culled.push(child);
      });
    }

    renderer.render(this.scene, camera);

    for (const object of warmed) object.visible = false;
    for (const child of culled) child.frustumCulled = true;
  }

  private getTrail(playerId: string, player: Player): DashTrail {
    let trail = this.trails.get(playerId);
    if (!trail) {
      trail = {
        bones: collectBones(player.mesh),
        budget: 0,
        dashing: false,
        direction: new THREE.Vector3(0, 0, 1),
        feet: this.createFeet(player),
        ghosts: [],
        last: new THREE.Vector3(),
        next: 0,
        travel: 0,
      };
      this.trails.set(playerId, trail);
    }
    return trail;
  }

  private createFeet(player: Player): DashFoot[] {
    return DASH_FIRE_FEET.flatMap(([footName, toeName]) => {
      const bone = findBoneByName(player.mesh, footName);
      if (!bone) return [];
      const flame = new FootFlame();
      this.scene.add(flame.mesh);
      return [{ bone, budget: { embers: 0, fire: 0, smoke: 0 }, flame, toe: findBoneByName(player.mesh, toeName) ?? bone }];
    });
  }

  private spawnAlongPath(trail: DashTrail, player: Player, spacing: number): void {
    const distance = trail.last.distanceTo(player.mesh.position);
    const gap = Math.max(spacing, 0.02);

    trail.travel += distance;
    while (trail.travel >= gap) {
      trail.travel -= gap;
      const along = distance > 0 ? 1 - trail.travel / distance : 1;
      this.spawnGhost(trail, player, this.origin.lerpVectors(trail.last, player.mesh.position, THREE.MathUtils.clamp(along, 0, 1)));
    }
    trail.last.copy(player.mesh.position);
  }

  private spawnGhost(trail: DashTrail, player: Player, position: THREE.Vector3): void {
    const { dashGhostColor, dashGhostOpacity } = PlayerStore.getState();

    if (trail.ghosts.length < DASH_GHOST_POOL) trail.ghosts.push(this.createGhost(player));
    const ghost = trail.ghosts[trail.next];
    trail.next = (trail.next + 1) % DASH_GHOST_POOL;

    trail.bones.forEach((bone, index) => {
      const target = ghost.bones[index];
      target.position.copy(bone.position);
      target.quaternion.copy(bone.quaternion);
      target.scale.copy(bone.scale);
    });
    ghost.root.position.copy(position);
    ghost.root.quaternion.copy(player.mesh.quaternion);
    ghost.root.scale.copy(player.mesh.scale);
    ghost.root.visible = true;
    ghost.age = 0;
    ghost.color.value.setHex(dashGhostColor);
    ghost.opacity.value = dashGhostOpacity;
  }

  private updateGhost(ghost: Ghost, step: number): void {
    if (!ghost.root.visible) return;

    const { dashGhostLifetime, dashGhostOpacity } = PlayerStore.getState();
    ghost.age += step;

    const life = ghost.age / Math.max(dashGhostLifetime, 0.01);
    ghost.opacity.value = dashGhostOpacity * Math.pow(Math.max(1 - life, 0), 1.6);
    ghost.root.visible = life < 1;
  }

  private createGhost(player: Player): Ghost {
    const root = cloneSkeleton(player.mesh);
    const ghostColor = uniform(new THREE.Color());
    const opacity = uniform(0);
    const material = new THREE.MeshBasicNodeMaterial({
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      transparent: true,
    });
    const rim = normalView.z.abs().oneMinus().pow(1.4);

    material.colorNode = ghostColor.mul(rim.mul(1.3).add(0.25)).mul(opacity).add(color(0xffffff).mul(rim.pow(3).mul(opacity).mul(0.6)));

    root.name = "dash-ghost";
    root.visible = false;
    root.traverse((child) => {
      child.layers.enable(TOON_SKIP_LAYER);
      if (!(child instanceof THREE.Mesh)) return;
      child.material = material;
      child.castShadow = false;
      child.receiveShadow = false;
      child.renderOrder = 5;
    });
    this.scene.add(root);

    return { age: 0, bones: collectBones(root), color: ghostColor, opacity, root };
  }

  private updateFeet(trail: DashTrail, player: Player, step: number): void {
    const settings = PlayerStore.getState();

    this.backward.copy(trail.direction).negate();
    for (const foot of trail.feet) {
      foot.bone.getWorldPosition(this.origin);
      foot.toe.getWorldPosition(this.outward);
      this.origin.lerp(this.outward, 0.5);
      foot.flame.update(step, player.isDashing, this.origin, this.backward, player.mesh.scale.x * settings.dashFireSize, settings.dashFireColor, settings.dashFireIntensity);
      if (foot.flame.strength > 0.3) this.emitFire(foot, step);
    }
  }

  private emitFire(foot: DashFoot, step: number): void {
    const { dashEmbers, dashFireColor, dashFireRate, dashFireSize, dashSmoke } = PlayerStore.getState();
    const strength = foot.flame.strength;
    const { budget } = foot;

    this.outward.copy(this.backward).multiplyScalar(0.5);
    this.outward.y = 1;

    budget.fire += dashFireRate * strength * step;
    for (; budget.fire >= 1; budget.fire--) {
      this.particles.emit({
        color: [DASH_FIRE_CORE_COLOR, DASH_FIRE_MID_COLOR, dashFireColor],
        count: 1,
        direction: this.outward,
        drag: 2.5,
        gravity: 2.5,
        lifetime: 0.3,
        lifetimeVariance: 0.35,
        origin: this.origin,
        radius: 0.07 * dashFireSize,
        size: (0.12 + Math.random() * 0.08) * dashFireSize,
        sizeEnd: 0.01,
        speed: 0.8 + Math.random() * 0.8,
        spread: 0.6,
        style: ParticleStyle.Glow,
        upwardBias: 0.4,
      });
    }

    budget.embers += dashEmbers * strength * step;
    for (; budget.embers >= 1; budget.embers--) {
      this.particles.emit({
        color: [DASH_FIRE_CORE_COLOR, dashFireColor],
        count: 1,
        direction: this.outward,
        drag: 1,
        gravity: 1.2,
        lifetime: 0.7,
        lifetimeVariance: 0.4,
        origin: this.origin,
        radius: 0.08 * dashFireSize,
        size: 0.025 + Math.random() * 0.02,
        sizeEnd: 0.004,
        speed: 1 + Math.random() * 1.5,
        spread: 0.9,
        style: ParticleStyle.Spark,
      });
    }

    budget.smoke += dashSmoke * strength * step;
    for (; budget.smoke >= 1; budget.smoke--) {
      this.particles.emit({
        color: DASH_SMOKE_COLORS,
        count: 1,
        direction: this.outward,
        drag: 2,
        gravity: 0.8,
        lifetime: 0.8,
        lifetimeVariance: 0.3,
        opacity: 0.35,
        origin: this.origin,
        radius: 0.06 * dashFireSize,
        size: 0.12 * dashFireSize,
        sizeEnd: 0.4 * dashFireSize,
        speed: 0.5,
        spread: 0.7,
        style: ParticleStyle.Dust,
      });
    }
  }

  private emitDust(player: Player): void {
    const { dashDust } = PlayerStore.getState();
    if (dashDust <= 0 || !player.dashDirection) return;

    this.backward.copy(player.dashDirection).setY(0).normalize().negate();
    this.particles.emit({
      color: SLASH_DUST_LAND_COLORS,
      count: dashDust,
      direction: this.backward,
      drag: 3,
      gravity: -0.6,
      lifetime: 0.55,
      lifetimeVariance: 0.4,
      opacity: 0.75,
      origin: this.origin.copy(player.mesh.position).setY(player.mesh.position.y + 0.05),
      radius: 0.15,
      size: 0.2,
      sizeEnd: 0.45,
      speed: 1.6,
      spread: Math.PI / 2.2,
      style: ParticleStyle.Dust,
      upwardBias: 0.5,
    });
  }

  private emitStreaks(trail: DashTrail, player: Player, step: number): void {
    const { dashGhostColor, dashStreaks } = PlayerStore.getState();
    if (!player.dashDirection) return;

    this.backward.copy(player.dashDirection).setY(0).normalize().negate();
    trail.budget += dashStreaks * step;

    for (; trail.budget >= 1; trail.budget--) {
      this.origin.copy(player.mesh.position);
      this.origin.y += (0.15 + Math.random() * 0.65) * player.mesh.scale.y;
      this.origin.x += (Math.random() - 0.5) * 0.3;
      this.origin.z += (Math.random() - 0.5) * 0.3;
      this.particles.emit({
        color: [dashGhostColor, 0xffffff],
        count: 1,
        direction: this.backward,
        drag: 2,
        gravity: 0,
        lifetime: 0.25,
        lifetimeVariance: 0.3,
        origin: this.origin,
        size: 0.05,
        sizeEnd: 0.005,
        speed: 3 + Math.random() * 2,
        spread: 0.15,
        style: ParticleStyle.Spark,
      });
    }
  }
}
