import * as THREE from "three/webgpu";
import { GLTF } from "three/examples/jsm/Addons.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { GameObject } from "@objects/game-object";
import { Weapon } from "@objects/weapon";
import { BeamSaber } from "@objects/beam-saber";
import { AttackType, GameAnimationAction, WeaponSkin } from "@shared/enums";
import { findBoneByName } from "@shared/utils";
import { loadMixamoClip } from "@shared/mixamo";
import { PlayerStore } from "@shared/stores";
import {
  PLAYER_ANIMATION_CLIP_ALIASES,
  PLAYER_ATTACK_DURATION,
  PLAYER_ATTACK_CRESCENT_WINDOWS,
  PLAYER_ATTACK_TRAIL_WINDOWS,
  PLAYER_COMBO_HITS,
  PLAYER_MIXAMO_ANIMATIONS,
  SABER_RETRACT_DELAY,
  WEAPON_HAND_BONE_NAME,
} from "@shared/constants";

export type SaberSwing = { roots: THREE.Vector3[]; tips: THREE.Vector3[] };

export type AttackWindow = { index: number; progress: number };

type AttackWindows = Partial<Record<GameAnimationAction, Array<[number, number]>>>;

type SwingProbe = { hand: THREE.Object3D; mixer: THREE.AnimationMixer; root: THREE.Object3D };

export class Player extends GameObject {
  public attackAnimation: GameAnimationAction;
  public attackDirection: THREE.Vector3 | null;
  public attackDuration: number;
  public attackTimer: number;
  public attackType: AttackType | null;
  public comboQueued: boolean;
  public comboStep: number;
  public dashDirection: THREE.Vector3 | null;
  public dashTimer: number;
  public dead: boolean;
  public readonly friendly = true;
  public health: number;
  public height: number;
  public id: string;
  public isAttacking: boolean;
  public isDashing: boolean;
  public isMoving: boolean;
  public isRunning: boolean;
  public readonly knockback = new THREE.Vector3();
  public maxHealth: number;
  public model: GLTF;
  public slashPending: boolean;
  public saber: BeamSaber | null;
  public targetPosition: THREE.Vector3 | null;
  public weapon: Weapon | null;

  private baseScale: number;
  private probe: SwingProbe | null = null;
  private probeMatrix = new THREE.Matrix4();
  private queuedDirection = new THREE.Vector3();
  private respawnTimer = 0;
  private saberIdle = 0;
  private sinceHurt = Infinity;
  private wireframe: THREE.Group | null;
  private mixer: THREE.AnimationMixer;
  private actions: Map<string, THREE.AnimationAction>;
  private currentAction: THREE.AnimationAction | null;
  private currentAnimation: GameAnimationAction | null;

  constructor(model: GLTF, mesh: THREE.Group) {
    super();
    this.attackAnimation = GameAnimationAction.SwordAttack;
    this.attackDirection = null;
    this.attackTimer = 0;
    this.attackType = null;
    this.comboQueued = false;
    this.comboStep = 0;
    this.baseScale = mesh.scale.x;
    this.currentAction = null;
    this.currentAnimation = null;
    this.dashDirection = null;
    this.dashTimer = 0;
    this.dead = false;
    this.health = PlayerStore.getState().healthMax;
    this.height = 1;
    this.id = crypto.randomUUID();
    this.isAttacking = false;
    this.isDashing = false;
    this.isMoving = false;
    this.isRunning = false;
    this.maxHealth = this.health;
    this.mesh = mesh;
    this.mixer = new THREE.AnimationMixer(mesh);
    this.model = model;
    this.saber = null;
    this.slashPending = false;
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

  public get speed(): number {
    const { runSpeed, walkSpeed } = PlayerStore.getState();
    return this.isRunning ? runSpeed : walkSpeed;
  }

  public update(delta: number): void {
    const { animationSpeed, scale } = PlayerStore.getState();

    this.mesh.scale.setScalar(this.baseScale * scale);
    this.syncAnimationState();
    this.mixer.update(delta * animationSpeed);
    this.updateSaber(delta * animationSpeed);
    this.updateVitals(delta);
  }

  public get shouldRespawn(): boolean {
    return this.dead && this.respawnTimer <= 0;
  }

  public getBarAnchor(target: THREE.Vector3, offset: number): THREE.Vector3 {
    target.copy(this.mesh.position);
    target.y += this.height * PlayerStore.getState().scale + offset;
    return target;
  }

  public canBeHurt(): boolean {
    const { hurtDashImmune, hurtImmunity } = PlayerStore.getState();
    return !this.dead && this.sinceHurt >= hurtImmunity && !(hurtDashImmune && this.isDashing);
  }

  public hurt(amount: number, direction: THREE.Vector3, knockback: number): boolean {
    this.health = Math.max(this.health - amount, 0);
    this.sinceHurt = 0;
    this.knockback.copy(direction).setY(0).normalize().multiplyScalar(knockback * PlayerStore.getState().hurtKnockback);
    if (this.health > 0) return false;

    this.dead = true;
    this.respawnTimer = PlayerStore.getState().respawnDelay;
    this.halt();
    return true;
  }

  public revive(): void {
    this.dead = false;
    this.health = this.maxHealth;
    this.sinceHurt = Infinity;
    this.knockback.set(0, 0, 0);
    this.halt();
  }

  private halt(): void {
    this.cancelSwordAttack();
    this.isDashing = false;
    this.dashDirection = null;
    this.dashTimer = 0;
    this.isMoving = false;
    this.targetPosition = null;
  }

  private updateVitals(delta: number): void {
    const { healthMax, healthRegenDelay, healthRegenRate } = PlayerStore.getState();

    if (healthMax !== this.maxHealth) {
      this.health = this.health >= this.maxHealth ? healthMax : Math.min(this.health, healthMax);
      this.maxHealth = healthMax;
    }

    this.sinceHurt += delta;
    if (this.dead) this.respawnTimer -= delta;
    else if (this.sinceHurt >= healthRegenDelay) this.health = Math.min(this.health + this.maxHealth * healthRegenRate * delta, this.maxHealth);
  }

  public isTrailActive(): boolean {
    return this.getAttackWindow(PLAYER_ATTACK_TRAIL_WINDOWS) !== null;
  }

  public getCrescentWindow(): AttackWindow | null {
    return this.getAttackWindow(PLAYER_ATTACK_CRESCENT_WINDOWS);
  }

  private getAttackWindow(windows: AttackWindows): AttackWindow | null {
    const animationWindows = windows[this.attackAnimation];
    if (!this.attackType || !animationWindows) return null;

    const clipTime = this.attackDuration - this.attackTimer;
    const index = animationWindows.findIndex(([start, end]) => clipTime >= start && clipTime <= end);
    if (index < 0) return null;

    const [start, end] = animationWindows[index];
    return { index, progress: (clipTime - start) / (end - start) };
  }

  public sampleSwing(windowIndex: number, target: SaberSwing): SaberSwing | null {
    const trailWindow = PLAYER_ATTACK_CRESCENT_WINDOWS[this.attackAnimation]?.[windowIndex];
    const clip = this.actions.get(this.attackAnimation)?.getClip();
    if (!this.saber || !trailWindow || !clip) return null;

    const probe = this.getProbe();
    const [start, end] = trailWindow;
    const [bladeStart, bladeLength] = this.saber.getBladeRange();

    probe.mixer.stopAllAction();
    probe.mixer.clipAction(clip).play();
    this.saber.mesh.updateMatrix();

    target.tips.forEach((tip, index) => {
      probe.mixer.setTime(THREE.MathUtils.lerp(start, end, index / (target.tips.length - 1)));
      probe.root.updateMatrixWorld(true);
      this.probeMatrix.multiplyMatrices(probe.hand.matrixWorld, this.saber!.mesh.matrix);
      target.roots[index].set(0, bladeStart, 0).applyMatrix4(this.probeMatrix);
      tip.set(0, bladeStart + bladeLength, 0).applyMatrix4(this.probeMatrix);
    });

    return target;
  }

  private getProbe(): SwingProbe {
    if (this.probe) return this.probe;

    const root = cloneSkeleton(this.mesh);
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    root.scale.setScalar(1);

    const hand = findBoneByName(root, WEAPON_HAND_BONE_NAME) ?? root;
    this.probe = { hand, mixer: new THREE.AnimationMixer(root), root };

    return this.probe;
  }

  public async loadMixamoAnimations(): Promise<void> {
    await Promise.all(
      Object.entries(PLAYER_MIXAMO_ANIMATIONS).map(async ([name, url]) => {
        const clip = await loadMixamoClip(url, name, this.mesh);
        this.actions.set(name, this.mixer.clipAction(clip));
      }),
    );
  }

  public get attackSpeed(): number {
    const settings = PlayerStore.getState();
    if (this.attackType !== AttackType.QuickSword) return settings.attackSpeed;
    const hitSpeeds = [settings.comboSpeed1, settings.comboSpeed2, settings.comboSpeed3];
    return settings.comboSpeed * (hitSpeeds[this.comboStep - 1] ?? 1);
  }

  public get isComboFinished(): boolean {
    return this.comboStep >= PLAYER_COMBO_HITS.length;
  }

  public startCombo(direction: THREE.Vector3): void {
    this.cancelSwordAttack();
    this.comboStep = 1;
    this.beginAttack(direction, AttackType.QuickSword, PLAYER_COMBO_HITS[0]);
  }

  public queueCombo(direction: THREE.Vector3): void {
    this.comboQueued = true;
    this.queuedDirection.copy(direction).setY(0).normalize();
  }

  public advanceCombo(): void {
    this.comboStep += 1;
    this.beginAttack(this.queuedDirection, AttackType.QuickSword, PLAYER_COMBO_HITS[this.comboStep - 1]);
  }

  public equipSaber(): void {
    const bone = findBoneByName(this.mesh, WEAPON_HAND_BONE_NAME);
    if (!bone) return;

    this.saber?.dispose();
    this.weapon?.detach();
    this.weapon = null;
    this.saber = new BeamSaber();
    this.saber.attachTo(bone);
  }

  private updateSaber(delta: number): void {
    if (!this.saber) return;

    this.saberIdle = this.isAttacking ? 0 : this.saberIdle + delta;
    this.saber.ignited = this.saberIdle < SABER_RETRACT_DELAY;
    this.saber.update(delta);
    this.saber.applyGrip();
  }

  private beginAttack(direction: THREE.Vector3, type: AttackType, animation: GameAnimationAction): void {
    const action = this.actions.get(animation);

    this.attackAnimation = animation;
    this.attackDirection = direction.clone().setY(0).normalize();
    this.attackDuration = action?.getClip().duration ?? PLAYER_ATTACK_DURATION;
    this.attackTimer = this.attackDuration;
    this.attackType = type;
    this.comboQueued = false;
    this.isAttacking = true;
    this.isMoving = false;
    this.slashPending = true;
    this.targetPosition = null;

    if (action && action === this.currentAction) action.reset().play();
    action?.setEffectiveTimeScale(this.attackSpeed);
  }

  public playAnimation(
    name: GameAnimationAction,
    fade = PlayerStore.getState().animationFade,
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
  }

  public async equipWeapon(skin: WeaponSkin): Promise<void> {
    const bone = findBoneByName(this.mesh, WEAPON_HAND_BONE_NAME);

    if (!bone) return;

    const weapon = await Weapon.load(skin);

    this.saber?.dispose();
    this.saber = null;
    this.weapon?.detach();
    weapon.attachTo(bone);
    this.weapon = weapon;
  }

  public startSwordAttack(direction: THREE.Vector3): void {
    this.cancelSwordAttack();
    this.beginAttack(direction, AttackType.Sword, GameAnimationAction.SwordAttack);
  }

  public cancelSwordAttack(): void {
    this.attackDirection = null;
    this.attackTimer = 0;
    this.attackType = null;
    this.comboQueued = false;
    this.comboStep = 0;
    this.isAttacking = false;
    this.slashPending = false;
  }

  private syncAnimationState(): void {
    const { attackFade, dashFade } = PlayerStore.getState();

    if (this.dead) {
      this.playAnimation(GameAnimationAction.Crouch, undefined, THREE.LoopOnce);
      return;
    }

    if (this.isDashing) {
      this.playAnimation(GameAnimationAction.Dash, dashFade, THREE.LoopOnce);
      return;
    }

    if (this.isAttacking) {
      this.playAnimation(this.attackAnimation, attackFade, THREE.LoopOnce);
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
