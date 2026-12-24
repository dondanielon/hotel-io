import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { ParticleManager } from "@managers/particle-manager";
import { TerrainManager } from "@managers/terrain-manager";
import {
  ENEMY_IMPACT_PROGRESS,
  ENEMY_KNOCKBACK_DAMPING,
  ENEMY_PUSH_SPEED,
  ENEMY_RESET_EVENT,
  ENEMY_TYPES,
} from "@config/enemy";
import { COLLISION_RADIUS_PLAYER } from "@config/player";
import { SLASH_DUST_LAND_COLORS } from "@config/skillshot";
import { Enemy } from "@entities/enemy";
import { Player } from "@entities/player";
import type { EnemyStrike } from "@root/types/combat";
import type { EnemyStats } from "@root/types/enemy";
import { EnemyAction, EnemyCueType, EnemyState, EnemyType, ParticleStyle } from "@root/types/enums";
import { AISettings, AIStore } from "@stores/ai-store";
import { CombatStore } from "@stores/combat-store";
import { EnemySettings, EnemyStores } from "@stores/enemy-stores";
import { BotTemplate, loadBotTemplate } from "@utils/bot-template";
import { calculatePlayerRotationY } from "@utils/math";

export type EnemyCue = { enemy: Enemy; type: EnemyCueType };

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const PASSIVE_STATES = [EnemyState.Patrol, EnemyState.Return, EnemyState.Search];

export class EnemyManager {
  private cues: EnemyCue[] = [];
  private direction = new THREE.Vector3();
  private enemies: Enemy[] = [];
  private next = new THREE.Vector3();
  private steering = new THREE.Vector3();
  private strikes: EnemyStrike[] = [];
  private templates = new Map<EnemyType, BotTemplate>();

  constructor(
    private scene: THREE.Scene,
    private players: Map<string, Player>,
    private particles: ParticleManager,
    private terrain: TerrainManager,
  ) {
    window.addEventListener(ENEMY_RESET_EVENT, () => this.respawnAll());
  }

  public async init(loader: GLTFLoader, reference: Player): Promise<void> {
    await Promise.all(
      Object.values(EnemyType).map(async (type) => {
        this.templates.set(type, await loadBotTemplate(loader, ENEMY_TYPES[type].model, reference.mesh));
      }),
    );
    this.syncEnemies();
  }

  public prewarm(renderer: THREE.WebGPURenderer, camera: THREE.Camera): void {
    this.enemies.forEach((enemy) => (enemy.telegraph.mesh.visible = true));
    renderer.render(this.scene, camera);
    this.enemies.forEach((enemy) => enemy.telegraph.hide());
  }

  public update(delta: number, _elapsed: number): void {
    const settings = AIStore.getState();
    const combat = CombatStore.getState();

    this.syncEnemies();

    for (const enemy of this.enemies) {
      enemy.configure(combat);
      if (enemy.dead) {
        if (enemy.deadTime >= enemy.settings.respawn) this.respawn(enemy);
      } else {
        this.advanceAction(enemy, delta, settings);
        this.move(enemy, delta, settings);
        this.regenerate(enemy, delta, settings);
      }
    }

    this.resolveBodies(delta);

    for (const enemy of this.enemies) {
      this.updateTelegraph(enemy, delta, settings);
      enemy.label = settings.showStates ? this.describe(enemy) : "";
      enemy.update(delta);
    }
  }

  public getEnemies(): Enemy[] {
    return this.enemies;
  }

  public getStats(): EnemyStats {
    const alive = this.enemies.filter((enemy) => !enemy.dead);
    const states = new Map<string, number>();
    alive.forEach((enemy) => states.set(enemy.brain.state, (states.get(enemy.brain.state) ?? 0) + 1));

    return {
      alive: alive.length,
      attacking: alive.filter((enemy) => enemy.brain.hasToken).length,
      engaged: alive.filter((enemy) => !PASSIVE_STATES.includes(enemy.brain.state)).length,
      staggered: alive.filter((enemy) => enemy.action === EnemyAction.Stagger).length,
      states: [...states].map(([state, count]) => `${state} ${count}`).join(" · "),
      total: this.enemies.length,
    };
  }

  public addCue(enemy: Enemy, type: EnemyCueType): void {
    this.cues.push({ enemy, type });
  }

  public takeCues(): EnemyCue[] {
    return this.cues.splice(0);
  }

  public takeStrikes(): EnemyStrike[] {
    return this.strikes.splice(0);
  }

  private syncEnemies(): void {
    for (const type of Object.values(EnemyType)) {
      const template = this.templates.get(type);
      if (!template) continue;

      const count = Math.max(Math.round(EnemyStores[type].getState().count), 0);
      const current = this.enemies.filter((enemy) => enemy.type === type);

      for (const enemy of current.slice(count)) {
        enemy.dispose();
        this.enemies.splice(this.enemies.indexOf(enemy), 1);
      }

      for (let index = current.length; index < count; index++) {
        const enemy = new Enemy(type, cloneSkeleton(template.model), template.height, template.model.scale.x);
        this.enemies.push(enemy);
        this.scene.add(enemy.root, enemy.telegraph.mesh);
        this.respawn(enemy);
      }
    }
  }

  private respawnAll(): void {
    this.strikes = [];
    this.cues = [];
    this.enemies.forEach((enemy) => this.respawn(enemy));
  }

  private respawn(enemy: Enemy): void {
    const { spawnRadius, spawnX, spawnZ } = AIStore.getState();
    const index = this.enemies.indexOf(enemy);
    const angle = index * GOLDEN_ANGLE;
    let radius = spawnRadius * Math.sqrt((index + 0.5) / this.enemies.length);

    do {
      this.next.set(spawnX + Math.cos(angle) * radius, 0, spawnZ + Math.sin(angle) * radius);
      radius *= 0.6;
    } while (radius > 0.1 && !this.terrain.isPointWithinBoundary(this.next));

    this.next.y = this.terrain.getHeightAt(this.next.x, this.next.z, 0);
    enemy.telegraph.hide();
    enemy.spawn(this.next);
  }

  private advanceAction(enemy: Enemy, delta: number, settings: AISettings): void {
    enemy.attackCooldown = Math.max(enemy.attackCooldown - delta, 0);
    enemy.dodgeCooldown = Math.max(enemy.dodgeCooldown - delta, 0);
    if (enemy.action === EnemyAction.None) return;

    const config = enemy.settings;
    enemy.actionTimer -= delta;

    if (enemy.action === EnemyAction.Windup) {
      enemy.attackOrigin.copy(enemy.root.position);
      if (enemy.progress <= config.attackTracking) enemy.attackHeading = enemy.heading;
      if (enemy.actionTimer <= 0) enemy.beginAction(EnemyAction.Strike, config.attackStrike);
      return;
    }

    if (enemy.action === EnemyAction.Strike) {
      if (!enemy.impacted && enemy.progress >= ENEMY_IMPACT_PROGRESS) this.impact(enemy, config, settings);
      if (enemy.actionTimer > 0) return;
      if (enemy.chainLeft > 0 && this.canChain(enemy)) enemy.continueAttack();
      else enemy.beginAction(EnemyAction.Recover, config.attackRecover);
      return;
    }

    if (enemy.actionTimer > 0) return;
    if (enemy.action === EnemyAction.Recover) enemy.attackCooldown = config.attackCooldown * (0.8 + Math.random() * 0.4);
    enemy.endAction();
  }

  private canChain(enemy: Enemy): boolean {
    const { target } = enemy;
    if (!target || target.dead) return false;
    return this.distance(enemy.root.position, target.mesh.position) <= enemy.reach + COLLISION_RADIUS_PLAYER;
  }

  private impact(enemy: Enemy, config: EnemySettings, settings: AISettings): void {
    const direction = new THREE.Vector3(Math.sin(enemy.attackHeading), 0, Math.cos(enemy.attackHeading));
    const slam = config.attackArc >= 360;

    enemy.impacted = true;
    this.strikes.push({
      arc: config.attackArc,
      damage: config.attackDamage * settings.damageMultiplier,
      direction,
      knockback: config.attackKnockback,
      origin: enemy.attackOrigin.clone(),
      owner: enemy,
      range: enemy.reach,
    });

    this.next.copy(enemy.root.position);
    this.next.y += slam ? 0.06 : enemy.height * 0.4;
    if (!slam) this.next.addScaledVector(direction, config.attackRange * 0.6);

    this.particles.emit({
      color: slam ? SLASH_DUST_LAND_COLORS : [settings.telegraphColor, 0xffffff],
      count: slam ? 40 : 14,
      direction: slam ? undefined : direction,
      drag: 3,
      gravity: slam ? -0.6 : -3,
      lifetime: slam ? 0.7 : 0.28,
      origin: this.next,
      radius: slam ? config.attackRange * 0.5 : 0.08,
      size: slam ? 0.28 : 0.05,
      sizeEnd: slam ? 0.5 : 0.005,
      speed: slam ? 2.6 : 4,
      spread: slam ? Math.PI : Math.PI / 3,
      style: slam ? ParticleStyle.Dust : ParticleStyle.Spark,
    });
  }

  private move(enemy: Enemy, delta: number, settings: AISettings): void {
    const config = enemy.settings;
    const position = enemy.root.position;

    this.steering.set(0, 0, 0);

    if (enemy.action === EnemyAction.Dodge) {
      enemy.velocity.copy(enemy.getDodgeDirection()).multiplyScalar(config.dodgeDistance / Math.max(config.dodgeTime, 0.01));
    } else if (enemy.action === EnemyAction.Strike) {
      this.lunge(enemy, config);
    } else {
      if (enemy.action === EnemyAction.None && enemy.destination) {
        this.steering.subVectors(enemy.destination, position).setY(0);
        const distance = this.steering.length();
        const speed = enemy.speed * settings.speedMultiplier * Math.min(distance / 0.35, 1);
        if (distance > 0.03) this.steering.multiplyScalar(speed / distance);
        else this.steering.set(0, 0, 0);
        this.avoidAllies(enemy, settings);
      }
      enemy.velocity.lerp(this.steering, 1 - Math.exp(-config.acceleration * delta));
    }

    this.turn(enemy, delta, config);

    enemy.knockback.multiplyScalar(Math.exp(-ENEMY_KNOCKBACK_DAMPING * delta));
    this.next.copy(enemy.velocity).add(enemy.knockback).multiplyScalar(delta);
    this.advance(position, this.next.x, this.next.z);
    position.y = this.terrain.getHeightAt(position.x, position.z, position.y);
  }

  private lunge(enemy: Enemy, config: EnemySettings): void {
    const { target } = enemy;
    const contact = config.radius + COLLISION_RADIUS_PLAYER + 0.05;
    const blocked = target && this.distance(enemy.root.position, target.mesh.position) <= contact;

    if (blocked || enemy.impacted) {
      enemy.velocity.set(0, 0, 0);
      return;
    }
    enemy.velocity
      .set(Math.sin(enemy.attackHeading), 0, Math.cos(enemy.attackHeading))
      .multiplyScalar(config.attackLunge / Math.max(config.attackStrike * ENEMY_IMPACT_PROGRESS, 0.01));
  }

  private turn(enemy: Enemy, delta: number, config: EnemySettings): void {
    if (enemy.action === EnemyAction.Stagger || enemy.action === EnemyAction.Recover) return;
    if (enemy.action === EnemyAction.Strike || (enemy.action === EnemyAction.Windup && enemy.progress > config.attackTracking)) {
      enemy.heading = enemy.attackHeading;
      return;
    }

    if (enemy.aim) this.direction.subVectors(enemy.aim, enemy.root.position).setY(0);
    else this.direction.copy(enemy.velocity).setY(0);
    if (this.direction.lengthSq() < 1e-3) return;

    enemy.heading = calculatePlayerRotationY(enemy.heading, this.direction, Math.min(config.turnSpeed, 1 / Math.max(delta, 1e-4)), delta);
  }

  private avoidAllies(enemy: Enemy, settings: AISettings): void {
    for (const other of this.enemies) {
      if (other === enemy || other.dead) continue;
      this.direction.subVectors(enemy.root.position, other.root.position).setY(0);
      const distance = this.direction.length();
      const gap = settings.separation + enemy.radius + other.radius;
      if (distance >= gap || distance < 1e-4) continue;
      this.steering.addScaledVector(this.direction, ((1 - distance / gap) * enemy.speed) / distance);
    }
  }

  private advance(position: THREE.Vector3, x: number, z: number): void {
    const startX = position.x;
    const startZ = position.z;
    const inside = this.terrain.isPointWithinBoundary(position);

    position.x += x;
    position.z += z;
    if (!inside || this.terrain.isPointWithinBoundary(position)) return;

    position.z = startZ;
    if (this.terrain.isPointWithinBoundary(position)) return;

    position.x = startX;
    position.z = startZ + z;
    if (!this.terrain.isPointWithinBoundary(position)) position.z = startZ;
  }

  private resolveBodies(delta: number): void {
    const limit = ENEMY_PUSH_SPEED * delta;

    this.enemies.forEach((enemy, index) => {
      if (enemy.dead) return;

      for (const other of this.enemies.slice(index + 1)) {
        if (other.dead) continue;
        const share = other.settings.scale / Math.max(enemy.settings.scale + other.settings.scale, 0.01);
        this.pushApart(enemy.root.position, other.root.position, enemy.radius + other.radius, share, limit);
      }

      for (const player of this.players.values()) {
        if (player.dead || player.isDashing) continue;
        const share = 1 / (1 + enemy.settings.scale * 2);
        this.pushApart(enemy.root.position, player.mesh.position, enemy.radius + COLLISION_RADIUS_PLAYER, share, limit);
      }
    });
  }

  private pushApart(first: THREE.Vector3, second: THREE.Vector3, minimum: number, share: number, limit: number): void {
    this.direction.subVectors(first, second).setY(0);
    const distance = this.direction.length();
    if (distance >= minimum) return;

    if (distance > 1e-4) this.direction.divideScalar(distance);
    else this.direction.set(1, 0, 0);

    const push = Math.min(minimum - distance, limit);
    this.advance(first, this.direction.x * push * share, this.direction.z * push * share);
    this.advance(second, -this.direction.x * push * (1 - share), -this.direction.z * push * (1 - share));
  }

  private regenerate(enemy: Enemy, delta: number, settings: AISettings): void {
    if (enemy.health >= enemy.maxHealth) return;
    if (enemy.brain.state !== EnemyState.Patrol && enemy.brain.state !== EnemyState.Return) return;
    enemy.health = Math.min(enemy.health + enemy.maxHealth * settings.regenRate * delta, enemy.maxHealth);
  }

  private updateTelegraph(enemy: Enemy, delta: number, settings: AISettings): void {
    const winding = enemy.action === EnemyAction.Windup;
    const active = !enemy.dead && (winding || (enemy.action === EnemyAction.Strike && !enemy.impacted));

    if (winding && !enemy.dead) {
      enemy.telegraph.setArc(enemy.settings.attackArc);
      enemy.telegraph.place(enemy.root.position, enemy.attackHeading, enemy.reach, (x, z) => this.terrain.getHeightAt(x, z, enemy.root.position.y));
    }
    enemy.telegraph.update(delta, active, winding ? enemy.progress : 1, settings.telegraphColor, settings.telegraphs ? settings.telegraphOpacity : 0);
  }

  private describe(enemy: Enemy): string {
    const action = enemy.action === EnemyAction.None ? "" : ` / ${enemy.action}`;
    return `${ENEMY_TYPES[enemy.type].label}: ${enemy.brain.state}${action}${enemy.brain.hasToken ? " *" : ""}`;
  }

  private distance(first: THREE.Vector3, second: THREE.Vector3): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
  }
}
