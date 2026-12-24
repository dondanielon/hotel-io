import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Player } from "@objects/player";
import { SaberCrescent } from "@objects/saber-crescent";
import { TrainingDummy } from "@objects/training-dummy";
import { AbilityManager } from "@managers/ability-manager";
import { ParticleManager } from "@managers/particle-manager";
import { TerrainManager } from "@managers/terrain-manager";
import { CombatOverlay } from "@ui/combat-overlay";
import { AttackType, ParticleStyle } from "@shared/enums";
import { rotateWorld } from "@shared/skeleton";
import { CombatStore, PlayerStore } from "@shared/stores";
import { CombatSettings, CombatStats } from "@shared/types";
import { findBoneByName } from "@shared/utils";
import {
  CAMERA_SHAKE_EVENT,
  COLLISION_RADIUS_PLAYER,
  COMBAT_ARM_DROP,
  COMBAT_CRESCENT_ACTIVE,
  COMBAT_CRESCENT_SAMPLES,
  COMBAT_DPS_WINDOW,
  COMBAT_DUMMY_LAYOUT_CENTER,
  COMBAT_DUMMY_LAYOUT_SPACING,
  COMBAT_DUMMY_MODEL,
  COMBAT_MELEE_HIT_PROGRESS,
  COMBAT_RESET_EVENT,
  PLAYER_SANDBOX_INITIAL_POSITION_X,
  PLAYER_SANDBOX_INITIAL_POSITION_Z,
} from "@shared/constants";

type MeleeSwing = { hits: Set<TrainingDummy>; key: string };

type HitRecord = { amount: number; time: number };

const DOWN = new THREE.Vector3(0, -1, 0);

export class CombatManager {
  private crescentHits = new WeakMap<SaberCrescent, Set<TrainingDummy>>();
  private dashHits = new Map<string, Set<TrainingDummy>>();
  private direction = new THREE.Vector3();
  private dummies: TrainingDummy[] = [];
  private elapsed = 0;
  private forward = new THREE.Vector3();
  private hitPoint = new THREE.Vector3();
  private melee = new Map<string, MeleeSwing>();
  private overlay = new CombatOverlay();
  private records: HitRecord[] = [];
  private sample = new THREE.Vector3();
  private stats: CombatStats = { dps: 0, dummies: 0, hits: 0, lastHit: 0, total: 0 };
  private template: THREE.Object3D | null = null;
  private templateHeight = 1;
  private waveHits = new WeakMap<object, Set<TrainingDummy>>();

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private players: Map<string, Player>,
    private particles: ParticleManager,
    private terrain: TerrainManager,
    private abilities: AbilityManager,
  ) {
    window.addEventListener(COMBAT_RESET_EVENT, () => this.reset());
  }

  public async init(loader: GLTFLoader, reference: Player): Promise<void> {
    const model = await loader.loadAsync(COMBAT_DUMMY_MODEL);
    const template = model.scene;

    template.updateMatrixWorld(true);
    this.lowerArms(template);

    const dummyHead = this.boneHeight(template, "mixamorig:Head");
    const playerHead = this.boneHeight(reference.mesh, "Head") - reference.mesh.position.y;
    const scale = dummyHead > 0 && playerHead > 0 ? playerHead / dummyHead : 1;
    const top = this.boneHeight(template, "mixamorig:HeadTop_End");

    template.scale.multiplyScalar(scale);
    this.templateHeight = (top > 0 ? top : new THREE.Box3().setFromObject(template).max.y / scale) * scale;
    this.template = template;
    this.syncDummies(CombatStore.getState());
  }

  public update(delta: number, _elapsed: number): void {
    const settings = CombatStore.getState();

    this.elapsed += delta;
    this.syncDummies(settings);

    for (const player of this.players.values()) {
      this.resolveBodies(player, settings);
      this.checkMelee(player, settings);
      this.checkDash(player, settings);
    }
    this.checkWaves(settings);
    this.checkCrescents(settings);

    for (const dummy of this.dummies) dummy.update(delta, settings);
    this.overlay.update(delta, this.camera, this.dummies, settings);
    this.updateStats();
  }

  public getStats(): CombatStats {
    return { ...this.stats };
  }

  private reset(): void {
    this.dummies.forEach((dummy) => dummy.revive());
    this.records = [];
    this.stats = { dps: 0, dummies: this.dummies.length, hits: 0, lastHit: 0, total: 0 };
  }

  private syncDummies(settings: CombatSettings): void {
    if (!this.template) return;

    const count = Math.max(Math.round(settings.dummyCount), 0);
    if (count === this.dummies.length) {
      this.dummies.forEach((dummy) => dummy.configure(settings));
      return;
    }

    while (this.dummies.length > count) this.dummies.pop()!.dispose();
    while (this.dummies.length < count) {
      const dummy = new TrainingDummy(cloneSkeleton(this.template), this.templateHeight, this.template.scale.x, settings);
      this.scene.add(dummy.root);
      this.dummies.push(dummy);
    }

    const [centerX, centerZ] = COMBAT_DUMMY_LAYOUT_CENTER;
    const spawn = new THREE.Vector3(PLAYER_SANDBOX_INITIAL_POSITION_X, 0, PLAYER_SANDBOX_INITIAL_POSITION_Z);

    this.dummies.forEach((dummy, index) => {
      const offset = index - (count - 1) / 2;
      const x = centerX + offset * COMBAT_DUMMY_LAYOUT_SPACING;
      const z = centerZ - Math.abs(offset) * COMBAT_DUMMY_LAYOUT_SPACING * 0.35;
      dummy.root.position.set(x, this.terrain.getHeightAt(x, z, 0), z);
      dummy.face(spawn);
      dummy.configure(settings);
    });
  }

  private resolveBodies(player: Player, settings: CombatSettings): void {
    const position = player.mesh.position;

    for (const dummy of this.dummies) {
      if (dummy.dead) continue;
      const minimum = settings.dummyRadius + COLLISION_RADIUS_PLAYER;
      this.clampTarget(player, dummy, minimum);
      const dx = position.x - dummy.root.position.x;
      const dz = position.z - dummy.root.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= minimum) continue;

      const push = distance > 1e-4 ? (minimum - distance) / distance : minimum;
      position.x += (distance > 1e-4 ? dx : 1) * push;
      position.z += (distance > 1e-4 ? dz : 0) * push;
    }
  }

  private clampTarget(player: Player, dummy: TrainingDummy, minimum: number): void {
    const target = player.targetPosition;
    if (!player.isMoving || !target) return;

    const center = dummy.root.position;
    let dx = target.x - center.x;
    let dz = target.z - center.z;
    let distance = Math.hypot(dx, dz);
    if (distance >= minimum) return;

    if (distance < 1e-4) {
      dx = player.mesh.position.x - center.x;
      dz = player.mesh.position.z - center.z;
      distance = Math.hypot(dx, dz);
      if (distance < 1e-4) {
        dx = 1;
        dz = 0;
        distance = 1;
      }
    }

    target.x = center.x + (dx / distance) * minimum;
    target.z = center.z + (dz / distance) * minimum;
  }

  private checkMelee(player: Player, settings: CombatSettings): void {
    const strike = player.attackType === AttackType.QuickSword && player.attackDirection ? player.getCrescentWindow() : null;
    if (!strike || !player.attackDirection) {
      this.melee.delete(player.id);
      return;
    }

    const key = `${player.comboStep}:${strike.index}`;
    let swing = this.melee.get(player.id);
    if (!swing || swing.key !== key) {
      swing = { hits: new Set(), key };
      this.melee.set(player.id, swing);
    }

    const crescent = this.abilities.getActiveCrescent(player.id);
    if (crescent && !this.crescentHits.has(crescent)) this.crescentHits.set(crescent, swing.hits);
    if (strike.progress < COMBAT_MELEE_HIT_PROGRESS) return;

    const range = settings.meleeRange * player.mesh.scale.x;
    const halfArc = THREE.MathUtils.degToRad(settings.meleeArc) / 2;
    const damage = this.getComboDamage(settings, player.comboStep);
    this.forward.copy(player.attackDirection).setY(0).normalize();

    for (const dummy of this.dummies) {
      if (dummy.dead || swing.hits.has(dummy)) continue;

      this.direction.subVectors(dummy.root.position, player.mesh.position).setY(0);
      const distance = this.direction.length();
      if (distance - dummy.radius > range) continue;
      if (distance > dummy.radius && this.forward.angleTo(this.direction) - Math.atan2(dummy.radius, distance) > halfArc) continue;

      swing.hits.add(dummy);
      this.direction.normalize();
      this.hitPoint.copy(dummy.root.position).addScaledVector(this.direction, -dummy.radius);
      this.hitPoint.y += dummy.height * 0.55;
      this.applyHit(dummy, damage, this.direction, this.hitPoint, PlayerStore.getState().saberColor, player.comboStep === 3 ? 1.5 : 1, settings);
    }
  }

  private checkCrescents(settings: CombatSettings): void {
    if (!settings.crescentHits) return;

    const lifetime = Math.max(PlayerStore.getState().comboWakeLifetime, 0.01);
    const color = PlayerStore.getState().saberColor;

    for (const { crescent, owner, step } of this.abilities.getCrescentHitboxes()) {
      if (!crescent.released || crescent.age / lifetime > COMBAT_CRESCENT_ACTIVE) continue;

      const hits = this.crescentHits.get(crescent) ?? new Set<TrainingDummy>();
      this.crescentHits.set(crescent, hits);

      for (const dummy of this.dummies) {
        if (dummy.dead || hits.has(dummy) || !this.crescentTouches(crescent, dummy)) continue;

        hits.add(dummy);
        this.direction.subVectors(dummy.root.position, owner.mesh.position).setY(0).normalize();
        this.applyHit(dummy, this.getComboDamage(settings, step) * settings.crescentDamage, this.direction, this.hitPoint.copy(this.sample), color, step === 3 ? 1.5 : 1, settings);
      }
    }
  }

  private crescentTouches(crescent: SaberCrescent, dummy: TrainingDummy): boolean {
    const { x, y, z } = dummy.root.position;

    for (let index = 0; index < COMBAT_CRESCENT_SAMPLES; index++) {
      crescent.sampleEdge(this.sample, index / (COMBAT_CRESCENT_SAMPLES - 1));
      if (this.sample.y < y - 0.1 || this.sample.y > y + dummy.height + 0.1) continue;
      if (Math.hypot(this.sample.x - x, this.sample.z - z) <= dummy.radius) return true;
    }
    return false;
  }

  private getComboDamage(settings: CombatSettings, step: number): number {
    return [settings.comboDamage1, settings.comboDamage2, settings.comboDamage3][step - 1] ?? settings.comboDamage1;
  }

  private checkDash(player: Player, settings: CombatSettings): void {
    if (!player.isDashing || !player.dashDirection) {
      this.dashHits.delete(player.id);
      return;
    }

    const hits = this.dashHits.get(player.id) ?? new Set<TrainingDummy>();
    this.dashHits.set(player.id, hits);

    for (const dummy of this.dummies) {
      if (dummy.dead || hits.has(dummy)) continue;
      const reach = settings.dummyRadius + COLLISION_RADIUS_PLAYER + 0.08;
      const distance = Math.hypot(player.mesh.position.x - dummy.root.position.x, player.mesh.position.z - dummy.root.position.z);
      if (distance > reach) continue;

      hits.add(dummy);
      this.direction.copy(player.dashDirection).setY(0).normalize();
      this.hitPoint.copy(dummy.root.position).addScaledVector(this.direction, -dummy.radius);
      this.hitPoint.y += dummy.height * 0.25;
      this.applyHit(dummy, settings.dashDamage, this.direction, this.hitPoint, PlayerStore.getState().dashFireColor, 1.2, settings);
    }
  }

  private checkWaves(settings: CombatSettings): void {
    for (const wave of this.abilities.getWaveHitboxes()) {
      const hits = this.waveHits.get(wave.key) ?? new Set<TrainingDummy>();
      this.waveHits.set(wave.key, hits);

      for (const dummy of this.dummies) {
        if (dummy.dead || hits.has(dummy)) continue;

        const dx = dummy.root.position.x - wave.origin.x;
        const dz = dummy.root.position.z - wave.origin.z;
        const along = dx * wave.direction.x + dz * wave.direction.z;
        const lateral = Math.abs(dx * wave.direction.z - dz * wave.direction.x);
        if (along > wave.front + dummy.radius || along < wave.front - wave.length - dummy.radius) continue;
        if (along < -dummy.radius || lateral > wave.width / 2 + dummy.radius) continue;

        hits.add(dummy);
        this.hitPoint.copy(dummy.root.position).addScaledVector(wave.direction, -dummy.radius);
        this.hitPoint.y += dummy.height * 0.3;
        this.applyHit(dummy, settings.slashDamage, wave.direction, this.hitPoint, this.abilities.getSlashColor(), 1.4, settings);
      }
    }
  }

  private applyHit(
    dummy: TrainingDummy,
    base: number,
    direction: THREE.Vector3,
    point: THREE.Vector3,
    color: number,
    weight: number,
    settings: CombatSettings,
  ): void {
    const crit = Math.random() < settings.critChance;
    const variance = 1 + (Math.random() * 2 - 1) * settings.damageVariance;
    const amount = Math.max(Math.round(base * variance * (crit ? settings.critMultiplier : 1)), 1);
    const impact = weight * (crit ? 1.5 : 1);

    dummy.hit(amount, direction, settings.dummyWobble * impact);
    this.records.push({ amount, time: this.elapsed });
    this.stats.hits += 1;
    this.stats.lastHit = amount;
    this.stats.total += amount;

    if (settings.damageNumbers) this.overlay.spawnNumber(point, amount, crit);
    if (settings.hitShake > 0) window.dispatchEvent(new CustomEvent(CAMERA_SHAKE_EVENT, { detail: settings.hitShake * impact }));
    if (settings.hitSparks <= 0) return;

    this.particles.emit({
      color: [color, 0xffffff],
      count: Math.round(settings.hitSparks * impact),
      direction,
      drag: 2.5,
      gravity: -6,
      lifetime: 0.35,
      lifetimeVariance: 0.4,
      origin: point,
      radius: 0.05,
      size: 0.05,
      sizeEnd: 0.005,
      speed: 3.5,
      spread: Math.PI / 2.4,
      style: ParticleStyle.Spark,
      upwardBias: 0.35,
    });
    this.particles.emit({
      color: [0xffffff, color],
      count: 1,
      gravity: 0,
      lifetime: 0.12,
      lifetimeVariance: 0,
      origin: point,
      radius: 0,
      size: 0.55 * impact,
      sizeEnd: 0.9 * impact,
      speed: 0,
      style: ParticleStyle.Glow,
    });
  }

  private updateStats(): void {
    const since = this.elapsed - COMBAT_DPS_WINDOW;
    while (this.records.length && this.records[0].time < since) this.records.shift();

    const total = this.records.reduce((sum, record) => sum + record.amount, 0);
    const span = this.records.length ? THREE.MathUtils.clamp(this.elapsed - this.records[0].time, 1, COMBAT_DPS_WINDOW) : 1;

    this.stats.dps = total / span;
    this.stats.dummies = this.dummies.filter((dummy) => !dummy.dead).length;
  }

  private lowerArms(root: THREE.Object3D): void {
    const shoulder = new THREE.Vector3();
    const hand = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const rotation = new THREE.Quaternion();

    for (const side of ["Left", "Right"]) {
      const arm = findBoneByName(root, `mixamorig:${side}Arm`);
      const wrist = findBoneByName(root, `mixamorig:${side}Hand`);
      if (!arm || !wrist) continue;

      arm.getWorldPosition(shoulder);
      wrist.getWorldPosition(hand);
      axis.subVectors(hand, shoulder).normalize().cross(DOWN);
      if (axis.lengthSq() < 1e-6) continue;

      rotateWorld(arm, rotation.setFromAxisAngle(axis.normalize(), COMBAT_ARM_DROP));
    }
    root.updateMatrixWorld(true);
  }

  private boneHeight(root: THREE.Object3D, name: string): number {
    const bone = findBoneByName(root, name);
    if (!bone) return 0;
    root.updateMatrixWorld(true);
    return bone.getWorldPosition(new THREE.Vector3()).y;
  }
}
