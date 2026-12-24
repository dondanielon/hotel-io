import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { AbilityManager } from "@managers/ability-manager";
import { ParticleManager } from "@managers/particle-manager";
import { TerrainManager } from "@managers/terrain-manager";
import { CombatOverlay } from "@ui/combat-overlay";
import { CAMERA_SHAKE_EVENT } from "@config/camera";
import {
  COMBAT_CRESCENT_ACTIVE,
  COMBAT_CRESCENT_SAMPLES,
  COMBAT_DPS_WINDOW,
  COMBAT_DUMMY_LAYOUT_CENTER,
  COMBAT_DUMMY_LAYOUT_SPACING,
  COMBAT_DUMMY_MODEL,
  COMBAT_HEALTH_BAR_OFFSET,
  COMBAT_MELEE_HIT_PROGRESS,
  COMBAT_RESET_EVENT,
} from "@config/combat";
import {
  COLLISION_RADIUS_PLAYER,
  PLAYER_HURT_COLOR,
  PLAYER_RESPAWN_EVENT,
  PLAYER_SANDBOX_INITIAL_POSITION_X,
  PLAYER_SANDBOX_INITIAL_POSITION_Z,
} from "@config/player";
import { CombatBody } from "@entities/combat-body";
import { Player } from "@entities/player";
import { TrainingDummy } from "@entities/training-dummy";
import { EnemyManager } from "@managers/enemy-manager";
import type { CombatStats, EnemyStrike } from "@root/types/combat";
import { AttackType, EnemyCueType, ParticleStyle } from "@root/types/enums";
import { CombatSettings, CombatStore } from "@stores/combat-store";
import { PlayerStore } from "@stores/player-store";
import { BotTemplate, loadBotTemplate } from "@utils/bot-template";
import { SaberCrescent } from "@vfx/saber-crescent";

type MeleeSwing = { hits: Set<CombatBody>; key: string };

type HitRecord = { amount: number; time: number };

export class CombatManager {
  private crescentHits = new WeakMap<SaberCrescent, Set<CombatBody>>();
  private dashHits = new Map<string, Set<CombatBody>>();
  private direction = new THREE.Vector3();
  private dummies: TrainingDummy[] = [];
  private elapsed = 0;
  private forward = new THREE.Vector3();
  private hitPoint = new THREE.Vector3();
  private melee = new Map<string, MeleeSwing>();
  private overlay = new CombatOverlay();
  private records: HitRecord[] = [];
  private sample = new THREE.Vector3();
  private stats: CombatStats = { dps: 0, dummies: 0, hits: 0, lastHit: 0, taken: 0, total: 0 };
  private targets: CombatBody[] = [];
  private template: BotTemplate | null = null;
  private waveHits = new WeakMap<object, Set<CombatBody>>();

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private players: Map<string, Player>,
    private particles: ParticleManager,
    private terrain: TerrainManager,
    private abilities: AbilityManager,
    private enemies: EnemyManager,
  ) {
    window.addEventListener(COMBAT_RESET_EVENT, () => this.reset());
  }

  public async init(loader: GLTFLoader, reference: Player): Promise<void> {
    this.template = await loadBotTemplate(loader, COMBAT_DUMMY_MODEL, reference.mesh);
    reference.height = this.template.height;
    this.syncDummies(CombatStore.getState());
  }

  public update(delta: number, _elapsed: number): void {
    const settings = CombatStore.getState();

    this.elapsed += delta;
    this.syncDummies(settings);
    this.targets = [...this.dummies, ...this.enemies.getEnemies()];

    for (const player of this.players.values()) {
      this.resolveBodies(player, settings);
      this.checkMelee(player, settings);
      this.checkDash(player, settings);
    }
    this.checkWaves(settings);
    this.checkCrescents(settings);
    this.checkStrikes(settings);
    this.checkRespawns();
    this.showCues();

    for (const dummy of this.dummies) dummy.update(delta, settings);
    this.updateStats();
  }

  public lateUpdate(delta: number): void {
    this.overlay.update(delta, this.camera, [...this.targets, ...this.players.values()], CombatStore.getState());
  }

  public getStats(): CombatStats {
    return { ...this.stats };
  }

  private reset(): void {
    this.dummies.forEach((dummy) => dummy.revive());
    this.records = [];
    this.stats = { dps: 0, dummies: this.dummies.length, hits: 0, lastHit: 0, taken: 0, total: 0 };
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
      const dummy = new TrainingDummy(cloneSkeleton(this.template.model), this.template.height, this.template.model.scale.x, settings);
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

    for (const enemy of this.enemies.getEnemies()) {
      if (!enemy.dead) this.clampTarget(player, enemy, enemy.radius + COLLISION_RADIUS_PLAYER);
    }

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

  private clampTarget(player: Player, body: CombatBody, minimum: number): void {
    const target = player.targetPosition;
    if (!player.isMoving || !target) return;

    const center = body.root.position;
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

    for (const target of this.targets) {
      if (target.dead || swing.hits.has(target)) continue;

      this.direction.subVectors(target.root.position, player.mesh.position).setY(0);
      const distance = this.direction.length();
      if (distance - target.radius > range) continue;
      if (distance > target.radius && this.forward.angleTo(this.direction) - Math.atan2(target.radius, distance) > halfArc) continue;

      swing.hits.add(target);
      this.direction.normalize();
      this.hitPoint.copy(target.root.position).addScaledVector(this.direction, -target.radius);
      this.hitPoint.y += target.height * 0.55;
      this.applyHit(target, damage, this.direction, this.hitPoint, PlayerStore.getState().saberColor, player.comboStep === 3 ? 1.5 : 1, settings);
    }
  }

  private checkCrescents(settings: CombatSettings): void {
    if (!settings.crescentHits) return;

    const lifetime = Math.max(PlayerStore.getState().comboWakeLifetime, 0.01);
    const color = PlayerStore.getState().saberColor;

    for (const { crescent, owner, step } of this.abilities.getCrescentHitboxes()) {
      if (!crescent.released || crescent.age / lifetime > COMBAT_CRESCENT_ACTIVE) continue;

      const hits = this.crescentHits.get(crescent) ?? new Set<CombatBody>();
      this.crescentHits.set(crescent, hits);

      for (const target of this.targets) {
        if (target.dead || hits.has(target) || !this.crescentTouches(crescent, target)) continue;

        hits.add(target);
        this.direction.subVectors(target.root.position, owner.mesh.position).setY(0).normalize();
        this.applyHit(target, this.getComboDamage(settings, step) * settings.crescentDamage, this.direction, this.hitPoint.copy(this.sample), color, step === 3 ? 1.5 : 1, settings);
      }
    }
  }

  private crescentTouches(crescent: SaberCrescent, target: CombatBody): boolean {
    const { x, y, z } = target.root.position;

    for (let index = 0; index < COMBAT_CRESCENT_SAMPLES; index++) {
      crescent.sampleEdge(this.sample, index / (COMBAT_CRESCENT_SAMPLES - 1));
      if (this.sample.y < y - 0.1 || this.sample.y > y + target.height + 0.1) continue;
      if (Math.hypot(this.sample.x - x, this.sample.z - z) <= target.radius) return true;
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

    const hits = this.dashHits.get(player.id) ?? new Set<CombatBody>();
    this.dashHits.set(player.id, hits);

    for (const target of this.targets) {
      if (target.dead || hits.has(target)) continue;
      const reach = target.radius + COLLISION_RADIUS_PLAYER + 0.08;
      const distance = Math.hypot(player.mesh.position.x - target.root.position.x, player.mesh.position.z - target.root.position.z);
      if (distance > reach) continue;

      hits.add(target);
      this.direction.copy(player.dashDirection).setY(0).normalize();
      this.hitPoint.copy(target.root.position).addScaledVector(this.direction, -target.radius);
      this.hitPoint.y += target.height * 0.25;
      this.applyHit(target, settings.dashDamage, this.direction, this.hitPoint, PlayerStore.getState().dashFireColor, 1.2, settings);
    }
  }

  private checkWaves(settings: CombatSettings): void {
    for (const wave of this.abilities.getWaveHitboxes()) {
      const hits = this.waveHits.get(wave.key) ?? new Set<CombatBody>();
      this.waveHits.set(wave.key, hits);

      for (const target of this.targets) {
        if (target.dead || hits.has(target)) continue;

        const dx = target.root.position.x - wave.origin.x;
        const dz = target.root.position.z - wave.origin.z;
        const along = dx * wave.direction.x + dz * wave.direction.z;
        const lateral = Math.abs(dx * wave.direction.z - dz * wave.direction.x);
        if (along > wave.front + target.radius || along < wave.front - wave.length - target.radius) continue;
        if (along < -target.radius || lateral > wave.width / 2 + target.radius) continue;

        hits.add(target);
        this.hitPoint.copy(target.root.position).addScaledVector(wave.direction, -target.radius);
        this.hitPoint.y += target.height * 0.3;
        this.applyHit(target, settings.slashDamage, wave.direction, this.hitPoint, this.abilities.getSlashColor(), 1.4, settings);
      }
    }
  }

  private checkStrikes(settings: CombatSettings): void {
    for (const strike of this.enemies.takeStrikes()) {
      const halfArc = THREE.MathUtils.degToRad(strike.arc) / 2;

      for (const player of this.players.values()) {
        if (player.dead) continue;

        this.direction.subVectors(player.mesh.position, strike.origin).setY(0);
        const distance = this.direction.length();
        if (distance - COLLISION_RADIUS_PLAYER > strike.range) continue;
        if (strike.arc < 360 && distance > COLLISION_RADIUS_PLAYER) {
          if (strike.direction.angleTo(this.direction) - Math.atan2(COLLISION_RADIUS_PLAYER, distance) > halfArc) continue;
        }

        this.hitPoint.copy(player.mesh.position);
        this.hitPoint.y += player.height * 0.6;
        if (!player.canBeHurt()) {
          if (player.isDashing && settings.damageNumbers) this.overlay.spawnText(this.hitPoint, "DODGE", "dodge");
          continue;
        }

        if (distance > 1e-4) this.direction.divideScalar(distance);
        else this.direction.copy(strike.direction);
        this.applyHurt(player, strike, settings);
      }
    }
  }

  private applyHurt(player: Player, strike: EnemyStrike, settings: CombatSettings): void {
    const { hurtShake } = PlayerStore.getState();
    const variance = 1 + (Math.random() * 2 - 1) * settings.damageVariance;
    const amount = Math.round(strike.damage * variance);
    if (amount <= 0) return;

    player.hurt(amount, this.direction, strike.knockback);
    this.stats.taken += amount;

    if (settings.damageNumbers) this.overlay.spawnText(this.hitPoint, `-${amount}`, "hurt");
    if (hurtShake > 0) window.dispatchEvent(new CustomEvent(CAMERA_SHAKE_EVENT, { detail: hurtShake * (0.7 + amount / 100) }));
    if (settings.hitSparks > 0) this.emitImpact(this.hitPoint, this.direction, PLAYER_HURT_COLOR, 1.2, settings);
  }

  private checkRespawns(): void {
    for (const player of this.players.values()) {
      if (player.shouldRespawn) window.dispatchEvent(new Event(PLAYER_RESPAWN_EVENT));
    }
  }

  private showCues(): void {
    for (const { enemy, type } of this.enemies.takeCues()) {
      const alert = type === EnemyCueType.Alert;
      this.overlay.spawnText(enemy.getBarAnchor(this.hitPoint, COMBAT_HEALTH_BAR_OFFSET + 0.1), alert ? "!" : "?", type);
    }
  }

  private applyHit(
    target: CombatBody,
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

    target.hit(amount, direction, settings.dummyWobble * impact);
    this.records.push({ amount, time: this.elapsed });
    this.stats.hits += 1;
    this.stats.lastHit = amount;
    this.stats.total += amount;

    if (settings.damageNumbers) this.overlay.spawnNumber(point, amount, crit);
    if (settings.hitShake > 0) window.dispatchEvent(new CustomEvent(CAMERA_SHAKE_EVENT, { detail: settings.hitShake * impact }));
    if (settings.hitSparks > 0) this.emitImpact(point, direction, color, impact, settings);
  }

  private emitImpact(point: THREE.Vector3, direction: THREE.Vector3, color: number, impact: number, settings: CombatSettings): void {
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
}
