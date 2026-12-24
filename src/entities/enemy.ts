import * as THREE from "three/webgpu";
import {
  ENEMY_BODY_SINK_DELAY,
  ENEMY_BODY_SINK_TIME,
  ENEMY_CHAIN_WINDUP,
  ENEMY_CHARGE_COLOR,
  ENEMY_KNOCKBACK_SPEED,
  ENEMY_POISE_RECOVERY,
} from "@config/enemy";
import { CombatBody } from "@entities/combat-body";
import { Player } from "@entities/player";
import type { BodyShape } from "@root/types/combat";
import { EnemyAction, EnemyState, EnemyType } from "@root/types/enums";
import { AIStore } from "@stores/ai-store";
import { CombatSettings } from "@stores/combat-store";
import { EnemySettings, EnemyStores } from "@stores/enemy-stores";
import { AttackTelegraph } from "@vfx/attack-telegraph";

type PendingDodge = { direction: THREE.Vector3; timer: number };

export type EnemyBrain = {
  dodge: PendingDodge | null;
  hasToken: boolean;
  judged: WeakSet<object>;
  lastSeen: THREE.Vector3;
  lastVelocity: THREE.Vector3;
  orbitSign: number;
  orbitTimer: number;
  pause: number;
  perception: number;
  point: THREE.Vector3 | null;
  provoked: boolean;
  reaction: number;
  retreated: boolean;
  sinceSeen: number;
  state: EnemyState;
  timer: number;
  tokenTimer: number;
  waiting: number;
};

const createBrain = (): EnemyBrain => ({
  dodge: null,
  hasToken: false,
  judged: new WeakSet(),
  lastSeen: new THREE.Vector3(),
  lastVelocity: new THREE.Vector3(),
  orbitSign: Math.random() < 0.5 ? -1 : 1,
  orbitTimer: 0,
  pause: Math.random() * 2,
  perception: Math.random() * 0.2,
  point: null,
  provoked: false,
  reaction: 0,
  retreated: false,
  sinceSeen: Infinity,
  state: EnemyState.Patrol,
  timer: 0,
  tokenTimer: 0,
  waiting: 0,
});

const toShape = (settings: EnemySettings): BodyShape => ({
  health: Math.max(Math.round(settings.health * AIStore.getState().healthMultiplier), 1),
  radius: settings.radius,
  scale: settings.scale,
});

export class Enemy extends CombatBody {
  public readonly attackOrigin = new THREE.Vector3();
  public readonly home = new THREE.Vector3();
  public readonly knockback = new THREE.Vector3();
  public readonly telegraph = new AttackTelegraph();
  public readonly velocity = new THREE.Vector3();
  public action = EnemyAction.None;
  public actionDuration = 0;
  public actionTimer = 0;
  public aim: THREE.Vector3 | null = null;
  public attackCooldown = 0;
  public attackHeading = 0;
  public brain = createBrain();
  public chainLeft = 0;
  public deadTime = 0;
  public destination: THREE.Vector3 | null = null;
  public dodgeCooldown = 0;
  public heading = Math.random() * Math.PI * 2;
  public impacted = false;
  public label = "";
  public speed = 0;
  public target: Player | null = null;

  private dodgeDirection = new THREE.Vector3();
  private lean = 0;
  private poiseDamage = 0;
  private pose = new THREE.Group();
  private roll = 0;
  private squash = 1;
  private stride = Math.random() * Math.PI * 2;

  constructor(
    public readonly type: EnemyType,
    model: THREE.Object3D,
    baseHeight: number,
    baseScale: number,
  ) {
    super(model, baseHeight, baseScale, toShape(EnemyStores[type].getState()));
    this.pose.rotation.order = "YXZ";
    this.pose.add(model);
    this.pivot.add(this.pose);
    this.root.name = `enemy-${type}`;
    this.chargeColor.value.setHex(ENEMY_CHARGE_COLOR);
  }

  public get settings(): EnemySettings {
    return EnemyStores[this.type].getState();
  }

  public get progress(): number {
    return this.actionDuration > 0 ? THREE.MathUtils.clamp(1 - this.actionTimer / this.actionDuration, 0, 1) : 1;
  }

  public get reach(): number {
    return this.settings.attackRange + this.settings.attackLunge;
  }

  public get sinceDamaged(): number {
    return this.sinceHit;
  }

  public getDodgeDirection(): THREE.Vector3 {
    return this.dodgeDirection;
  }

  public configure(combat: CombatSettings): void {
    this.applyShape(toShape(this.settings), combat);
  }

  public spawn(position: THREE.Vector3): void {
    super.revive();
    this.resetTilt();
    this.root.position.copy(position);
    this.root.visible = true;
    this.pose.position.y = 0;
    this.velocity.set(0, 0, 0);
    this.knockback.set(0, 0, 0);
    this.home.copy(position);
    this.brain = createBrain();
    this.target = null;
    this.aim = null;
    this.destination = null;
    this.attackCooldown = 0;
    this.dodgeCooldown = 0;
    this.poiseDamage = 0;
    this.deadTime = 0;
    this.endAction();
  }

  public startAttack(): void {
    this.chainLeft = Math.max(Math.round(this.settings.attackChain) - 1, 0);
    this.beginAction(EnemyAction.Windup, this.settings.attackWindup);
    this.impacted = false;
  }

  public continueAttack(): void {
    this.chainLeft -= 1;
    this.beginAction(EnemyAction.Windup, this.settings.attackWindup * ENEMY_CHAIN_WINDUP);
    this.impacted = false;
  }

  public startDodge(direction: THREE.Vector3): void {
    this.dodgeDirection.copy(direction).setY(0).normalize();
    this.dodgeCooldown = this.settings.dodgeCooldown;
    this.beginAction(EnemyAction.Dodge, this.settings.dodgeTime);
  }

  public beginAction(action: EnemyAction, duration: number): void {
    this.action = action;
    this.actionDuration = Math.max(duration, 0.01);
    this.actionTimer = this.actionDuration;
    this.destination = null;
  }

  public endAction(): void {
    this.action = EnemyAction.None;
    this.actionDuration = 0;
    this.actionTimer = 0;
  }

  public hit(amount: number, direction: THREE.Vector3, wobble: number): boolean {
    if (this.dead) return false;

    const { knockbackTaken, poise, staggerTime } = this.settings;
    const killed = super.hit(amount, direction, wobble);

    this.knockback.addScaledVector(direction, ENEMY_KNOCKBACK_SPEED * knockbackTaken).setY(0);
    this.brain.provoked = true;
    this.poiseDamage += amount;

    if (killed) {
      this.deadTime = 0;
      this.endAction();
      return true;
    }

    if (this.poiseDamage >= poise) {
      this.poiseDamage = 0;
      if (this.action === EnemyAction.Windup) this.attackCooldown = Math.max(this.attackCooldown, this.settings.attackCooldown * 0.5);
      this.beginAction(EnemyAction.Stagger, staggerTime);
    }
    return false;
  }

  public update(delta: number): void {
    this.updateBody(delta);
    this.poiseDamage = Math.max(this.poiseDamage - this.settings.poise * ENEMY_POISE_RECOVERY * delta, 0);
    this.animate(delta);

    if (!this.dead) return;
    this.deadTime += delta;
    const sink = THREE.MathUtils.clamp((this.deadTime - ENEMY_BODY_SINK_DELAY) / ENEMY_BODY_SINK_TIME, 0, 1);
    this.pose.position.y = -sink * this.height * 0.6;
    this.root.visible = sink < 1;
  }

  public dispose(): void {
    super.dispose();
    this.telegraph.dispose();
  }

  private animate(delta: number): void {
    const { progress } = this;
    const forwardX = Math.sin(this.heading);
    const forwardZ = Math.cos(this.heading);
    const forwardSpeed = this.velocity.x * forwardX + this.velocity.z * forwardZ;
    const sideSpeed = this.velocity.x * forwardZ - this.velocity.z * forwardX;
    const speed = this.velocity.length();

    let charge = 0;
    let lean = THREE.MathUtils.clamp(forwardSpeed * 0.08, -0.2, 0.24);
    let roll = THREE.MathUtils.clamp(-sideSpeed * 0.07, -0.25, 0.25);
    let squash = 1;

    if (this.action === EnemyAction.Windup) {
      charge = progress * progress * 0.9;
      lean = -0.32 * progress;
      squash = 1 - 0.14 * progress;
    } else if (this.action === EnemyAction.Strike) {
      charge = 1 - progress;
      lean = 0.6;
      squash = 1.06;
    } else if (this.action === EnemyAction.Recover) {
      lean = 0.3 * (1 - progress);
    } else if (this.action === EnemyAction.Stagger) {
      lean = -0.22 * (1 - progress);
      roll = Math.sin(progress * Math.PI * 5) * 0.12 * (1 - progress);
    }

    if (this.dead) {
      charge = 0;
      lean = 0;
      roll = 0;
    }

    const blend = 1 - Math.exp(-delta * (this.action === EnemyAction.Strike ? 40 : 14));
    this.lean += (lean - this.lean) * blend;
    this.roll += (roll - this.roll) * blend;
    this.squash += (squash - this.squash) * blend;
    this.stride += speed * delta * (7 / Math.max(this.settings.scale, 0.1));
    this.charge.value = charge;

    this.pose.rotation.set(this.lean, this.heading, this.roll);
    this.pose.scale.set(1, this.squash, 1);
    this.pose.position.y = Math.abs(Math.sin(this.stride)) * Math.min(speed * 0.025, 0.05) * this.settings.scale;
  }
}
