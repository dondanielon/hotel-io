import * as THREE from "three/webgpu";
import { GLTF } from "three/examples/jsm/Addons.js";
import { GameObject } from "@objects/game-object";
import { Weapon } from "@objects/weapon";
import { GameAnimationAction, WeaponSkin } from "@shared/enums";
import { findBoneByName } from "@shared/utils";
import {
  PLAYER_ANIMATION_CLIP_ALIASES,
  PLAYER_ANIMATION_FADE_DURATION,
  PLAYER_ATTACK_ANIMATION_FADE,
  PLAYER_ATTACK_DURATION,
  PLAYER_DASH_ANIMATION_FADE,
  PLAYER_RUN_SPEED,
  PLAYER_SPEED,
  WEAPON_HAND_BONE_NAME,
} from "@shared/constants";

export class Player extends GameObject {
  public attackDirection: THREE.Vector3 | null;
  public readonly attackDuration: number;
  public attackTimer: number;
  public dashDirection: THREE.Vector3 | null;
  public dashTimer: number;
  public id: string;
  public isAttacking: boolean;
  public isDashing: boolean;
  public isMoving: boolean;
  public isRunning: boolean;
  public model: GLTF;
  public slashPending: boolean;
  public speed: number;
  public targetPosition: THREE.Vector3 | null;
  public weapon: Weapon | null;

  private wireframe: THREE.Group | null;
  private mixer: THREE.AnimationMixer;
  private actions: Map<string, THREE.AnimationAction>;
  private currentAction: THREE.AnimationAction | null;
  private currentAnimation: GameAnimationAction | null;

  constructor(model: GLTF, mesh: THREE.Group) {
    super();
    this.attackDirection = null;
    this.attackTimer = 0;
    this.currentAction = null;
    this.currentAnimation = null;
    this.dashDirection = null;
    this.dashTimer = 0;
    this.id = crypto.randomUUID();
    this.isAttacking = false;
    this.isDashing = false;
    this.isMoving = false;
    this.isRunning = false;
    this.mesh = mesh;
    this.mixer = new THREE.AnimationMixer(mesh);
    this.model = model;
    this.slashPending = false;
    this.speed = PLAYER_SPEED;
    this.targetPosition = null;
    this.weapon = null;
    this.wireframe = null;

    this.actions = new Map(
      model.animations.map((clip) => [
        PLAYER_ANIMATION_CLIP_ALIASES[clip.name] ?? clip.name,
        this.mixer.clipAction(clip),
      ]),
    );
    this.attackDuration =
      this.actions.get(GameAnimationAction.SwordAttack)?.getClip().duration ?? PLAYER_ATTACK_DURATION;
    this.mesh.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  public update(delta: number): void {
    this.syncAnimationState();
    this.mixer.update(delta);
  }

  public playAnimation(
    name: GameAnimationAction,
    fade = PLAYER_ANIMATION_FADE_DURATION,
    loop: THREE.AnimationActionLoopStyles = THREE.LoopRepeat,
  ): void {
    const next = this.actions.get(name);

    if (!next) {
      this.currentAction?.fadeOut(fade);
      this.currentAction = null;
      this.currentAnimation = null;
      return;
    }

    if (next === this.currentAction) {
      return;
    }

    const once = loop === THREE.LoopOnce;
    const previous = this.currentAction;

    next.reset().setLoop(loop, once ? 1 : Infinity);
    next.clampWhenFinished = once;

    if (!once && previous) {
      const phase = (previous.time / previous.getClip().duration) % 1;
      next.time = phase * next.getClip().duration;
    }

    next.fadeIn(fade).play();
    previous?.fadeOut(fade);
    this.currentAction = next;
    this.currentAnimation = name;
  }

  public toggleRun(): void {
    this.isRunning = !this.isRunning;
    this.updateSpeed(this.isRunning ? PLAYER_RUN_SPEED : PLAYER_SPEED);
  }

  public async equipWeapon(skin: WeaponSkin): Promise<void> {
    const bone = findBoneByName(this.mesh, WEAPON_HAND_BONE_NAME);

    if (!bone) return;

    const weapon = await this.weapon?.load(skin);

    this.weapon?.detach();
    weapon?.attachTo(bone);
    this.weapon = weapon ?? null;
  }

  public startSwordAttack(direction: THREE.Vector3): void {
    this.attackDirection = direction.clone().setY(0).normalize();
    this.attackTimer = this.attackDuration;
    this.isAttacking = true;
    this.isMoving = false;
    this.slashPending = true;
    this.targetPosition = null;
  }

  public cancelSwordAttack(): void {
    this.attackDirection = null;
    this.attackTimer = 0;
    this.isAttacking = false;
    this.slashPending = false;
  }

  public getSlashOrigin(forward: number, height: number): THREE.Vector3 {
    const direction = this.attackDirection ?? new THREE.Vector3(0, 0, 1);

    return this.mesh.position.clone().addScaledVector(direction, forward).setY(height);
  }

  private syncAnimationState(): void {
    if (this.isDashing) {
      this.playAnimation(GameAnimationAction.Dash, PLAYER_DASH_ANIMATION_FADE, THREE.LoopOnce);
      return;
    }

    if (this.isAttacking) {
      this.playAnimation(GameAnimationAction.SwordAttack, PLAYER_ATTACK_ANIMATION_FADE, THREE.LoopOnce);
      return;
    }

    if (!this.isMoving) {
      this.playAnimation(GameAnimationAction.Idle);
      return;
    }

    this.playAnimation(this.isRunning ? GameAnimationAction.Run : GameAnimationAction.Walk);
  }

  public updatePosition(newPosition: THREE.Vector3Like): void {
    this.mesh.position.copy(newPosition);
  }

  public updateSpeed(newSpeed: number): void {
    this.speed = newSpeed;
  }

  public getWireframe(): THREE.Group {
    if (this.wireframe) {
      return this.wireframe;
    }

    const groupMesh = new THREE.Group();
    this.mesh.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const wireframeGeometry = new THREE.WireframeGeometry(child.geometry);
        const wireframeMaterial = new THREE.LineBasicMaterial({ color: 0xff6600 });
        const wireframeMesh = new THREE.LineSegments(wireframeGeometry, wireframeMaterial);
        wireframeMesh.position.copy(child.position);
        wireframeMesh.rotation.copy(child.rotation);
        wireframeMesh.scale.copy(child.scale);
        groupMesh.add(wireframeMesh);
      }
    });

    groupMesh.visible = false;

    return groupMesh;
  }

  public getActiveAnimation(): string {
    return this.currentAnimation ?? "none";
  }
}
