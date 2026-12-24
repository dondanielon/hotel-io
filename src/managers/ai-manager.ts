import * as THREE from "three/webgpu";
import { AbilityManager } from "@managers/ability-manager";
import { EnemyManager } from "@managers/enemy-manager";
import { TerrainManager } from "@managers/terrain-manager";
import { AI_PERCEPTION_INTERVAL, AI_SIGHT_HEIGHT, AI_SIGHT_SAMPLES } from "@config/ai";
import { COLLISION_RADIUS_PLAYER } from "@config/player";
import { Enemy } from "@entities/enemy";
import { Player } from "@entities/player";
import { AttackType, EnemyAction, EnemyCueType, EnemyState } from "@root/types/enums";
import { AISettings, AIStore } from "@stores/ai-store";
import { CombatStore } from "@stores/combat-store";
import { EnemySettings } from "@stores/enemy-stores";
import { PlayerStore } from "@stores/player-store";

type PlayerTrack = {
  combo: object | null;
  last: THREE.Vector3;
  noise: number;
  velocity: THREE.Vector3;
};

const COMBAT_STATES = [EnemyState.Chase, EnemyState.Circle, EnemyState.Attack, EnemyState.Retreat];
const LEASH_GRACE = 3;

export class AIManager {
  private direction = new THREE.Vector3();
  private point = new THREE.Vector3();
  private sinceGrant = 0;
  private tracks = new Map<string, PlayerTrack>();

  constructor(
    private players: Map<string, Player>,
    private enemies: EnemyManager,
    private abilities: AbilityManager,
    private terrain: TerrainManager,
  ) {}

  public update(delta: number, _elapsed: number): void {
    const settings = AIStore.getState();
    const enemies = this.enemies.getEnemies().filter((enemy) => !enemy.dead);

    if (delta <= 0) return;
    this.trackPlayers(delta, settings);

    if (!settings.enabled) {
      enemies.forEach((enemy) => this.stop(enemy));
      return;
    }

    for (const enemy of enemies) this.perceive(enemy, enemies, delta, settings);
    this.direct(enemies, delta, settings);
    for (const enemy of enemies) {
      this.evade(enemy, delta);
      this.think(enemy, enemies, delta, settings);
    }
  }

  private trackPlayers(delta: number, settings: AISettings): void {
    const { runSpeed } = PlayerStore.getState();

    for (const player of this.players.values()) {
      const position = player.mesh.position;
      let track = this.tracks.get(player.id);
      if (!track) {
        track = { combo: null, last: position.clone(), noise: 1, velocity: new THREE.Vector3() };
        this.tracks.set(player.id, track);
      }

      this.direction.subVectors(position, track.last).setY(0).divideScalar(delta).clampLength(0, runSpeed);
      track.velocity.lerp(this.direction, 1 - Math.exp(-delta * 10));
      track.last.copy(position);

      const loud = player.isDashing || player.isAttacking || (player.isMoving && player.isRunning);
      track.noise = loud ? 1 : settings.sneakFactor;

      const swinging = player.attackType === AttackType.QuickSword;
      if (!swinging) track.combo = null;
      else if (!track.combo) track.combo = {};
    }
  }

  private perceive(enemy: Enemy, enemies: Enemy[], delta: number, settings: AISettings): void {
    const { brain } = enemy;

    brain.sinceSeen += delta;
    brain.timer += delta;
    brain.perception -= delta;

    if (enemy.target?.dead) {
      enemy.target = null;
      brain.sinceSeen = Infinity;
      if (brain.state !== EnemyState.Patrol) this.enter(enemy, EnemyState.Return);
    }

    if (brain.provoked) {
      brain.provoked = false;
      const attacker = this.nearestPlayer(enemy);
      if (attacker) {
        this.notice(enemy, attacker);
        if (!COMBAT_STATES.includes(brain.state)) {
          this.enemies.addCue(enemy, EnemyCueType.Alert);
          this.alertAllies(enemy, attacker, enemies, settings);
          this.enter(enemy, EnemyState.Chase);
        }
      }
    }

    if (brain.perception <= 0) {
      brain.perception = AI_PERCEPTION_INTERVAL * (0.8 + Math.random() * 0.4);
      const seen = this.findTarget(enemy);
      if (seen) this.notice(enemy, seen);
    }

    if (enemy.target && brain.sinceSeen < settings.playerMemory) {
      brain.lastSeen.copy(enemy.target.mesh.position);
      brain.lastVelocity.copy(this.tracks.get(enemy.target.id)?.velocity ?? brain.lastVelocity);
    }
  }

  private notice(enemy: Enemy, player: Player): void {
    enemy.target = player;
    enemy.brain.sinceSeen = 0;
    enemy.brain.lastSeen.copy(player.mesh.position);
  }

  private nearestPlayer(enemy: Enemy): Player | null {
    let nearest: Player | null = null;
    let best = Infinity;
    for (const player of this.players.values()) {
      const distance = this.distance(enemy.root.position, player.mesh.position);
      if (player.dead || distance >= best) continue;
      nearest = player;
      best = distance;
    }
    return nearest;
  }

  private findTarget(enemy: Enemy): Player | null {
    const { hearRange, sightAngle, sightRange } = enemy.settings;
    const engaged = COMBAT_STATES.includes(enemy.brain.state) || enemy.brain.state === EnemyState.Alert;
    let best: Player | null = null;
    let bestDistance = Infinity;

    for (const player of this.players.values()) {
      if (player.dead) continue;

      const distance = this.distance(enemy.root.position, player.mesh.position);
      if (distance >= bestDistance) continue;

      const heard = distance <= hearRange * (this.tracks.get(player.id)?.noise ?? 1);
      if (!heard) {
        if (distance > sightRange * (engaged ? 1.3 : 1)) continue;
        if (!engaged && this.angleTo(enemy, player.mesh.position) > THREE.MathUtils.degToRad(sightAngle) / 2) continue;
        if (!this.hasLineOfSight(enemy, player)) continue;
      }

      best = player;
      bestDistance = distance;
    }
    return best;
  }

  private hasLineOfSight(enemy: Enemy, player: Player): boolean {
    const from = enemy.root.position;
    const to = player.mesh.position;
    const fromY = from.y + enemy.height * AI_SIGHT_HEIGHT;
    const toY = to.y + player.height * AI_SIGHT_HEIGHT;

    for (let index = 1; index <= AI_SIGHT_SAMPLES; index++) {
      const along = index / (AI_SIGHT_SAMPLES + 1);
      const x = THREE.MathUtils.lerp(from.x, to.x, along);
      const z = THREE.MathUtils.lerp(from.z, to.z, along);
      if (this.terrain.getHeightAt(x, z, -Infinity) > THREE.MathUtils.lerp(fromY, toY, along)) return false;
    }
    return true;
  }

  private alertAllies(source: Enemy, player: Player, enemies: Enemy[], settings: AISettings): void {
    for (const ally of enemies) {
      if (ally === source || COMBAT_STATES.includes(ally.brain.state) || ally.brain.state === EnemyState.Alert) continue;
      const distance = this.distance(source.root.position, ally.root.position);
      if (distance > settings.alertRadius || this.isBeyondLeash(ally)) continue;

      this.notice(ally, player);
      this.enterAlert(ally, distance * 0.08);
    }
  }

  private enter(enemy: Enemy, state: EnemyState): void {
    const { brain } = enemy;
    if (brain.state === state) return;

    brain.state = state;
    brain.timer = 0;
    brain.point = null;
    brain.pause = 0;
    if (state !== EnemyState.Chase && state !== EnemyState.Attack) this.releaseToken(enemy);
    if (state === EnemyState.Search) this.enemies.addCue(enemy, EnemyCueType.Search);
  }

  private enterAlert(enemy: Enemy, delay: number): void {
    if (enemy.brain.state === EnemyState.Alert) return;
    this.enter(enemy, EnemyState.Alert);
    enemy.brain.reaction = enemy.settings.reactionTime * (0.8 + Math.random() * 0.4) + delay;
    this.enemies.addCue(enemy, EnemyCueType.Alert);
  }

  private direct(enemies: Enemy[], delta: number, settings: AISettings): void {
    this.sinceGrant += delta;

    let attackers = 0;
    for (const enemy of enemies) {
      const { brain } = enemy;
      const ready = enemy.action === EnemyAction.None && enemy.attackCooldown <= 0;
      const waiting = brain.state === EnemyState.Circle || brain.state === EnemyState.Chase;

      if (brain.hasToken) {
        brain.tokenTimer += delta;
        const finished = enemy.action === EnemyAction.Recover || enemy.action === EnemyAction.Stagger;
        const stalled = enemy.action === EnemyAction.None && brain.tokenTimer > settings.attackPatience;
        if (finished || stalled) this.releaseToken(enemy);
        else attackers += 1;
      } else {
        brain.waiting = ready && waiting ? brain.waiting + delta : 0;
      }
    }

    if (attackers >= Math.round(settings.attackerLimit) || this.sinceGrant < settings.attackInterval) return;

    let best: Enemy | null = null;
    let bestScore = -Infinity;
    for (const enemy of enemies) {
      if (enemy.brain.waiting <= 0 || !enemy.target) continue;
      const score = this.scoreAttacker(enemy, enemy.target, settings);
      if (score <= bestScore) continue;
      best = enemy;
      bestScore = score;
    }
    if (!best) return;

    best.brain.hasToken = true;
    best.brain.tokenTimer = 0;
    best.brain.waiting = 0;
    this.sinceGrant = 0;
  }

  private scoreAttacker(enemy: Enemy, player: Player, settings: AISettings): number {
    const distance = this.distance(enemy.root.position, player.mesh.position);
    const heading = player.mesh.rotation.y;
    this.direction.subVectors(enemy.root.position, player.mesh.position).setY(0).normalize();

    const behind = (1 - (this.direction.x * Math.sin(heading) + this.direction.z * Math.cos(heading))) / 2;
    const punish = player.isAttacking ? settings.punishWeight / (1 + distance) : 0;
    return behind * settings.flankWeight + punish + enemy.brain.waiting * 0.4 - distance * 0.5;
  }

  private releaseToken(enemy: Enemy): void {
    enemy.brain.hasToken = false;
    enemy.brain.tokenTimer = 0;
  }

  private evade(enemy: Enemy, delta: number): void {
    const { brain, settings, target } = enemy;
    if (!target || (!COMBAT_STATES.includes(brain.state) && brain.state !== EnemyState.Alert)) {
      brain.dodge = null;
      return;
    }

    for (const threat of this.abilities.getShotThreats()) {
      if (brain.judged.has(threat.key)) continue;

      const dx = enemy.root.position.x - threat.origin.x;
      const dz = enemy.root.position.z - threat.origin.z;
      const along = dx * threat.direction.x + dz * threat.direction.z;
      const lateral = dx * threat.direction.z - dz * threat.direction.x;
      if (along < threat.front - enemy.radius || along > threat.range + enemy.radius) continue;
      if (Math.abs(lateral) > threat.width / 2 + enemy.radius + 0.1) continue;

      brain.judged.add(threat.key);
      const side = lateral >= 0 ? 1 : -1;
      this.direction.set(threat.direction.z * side, 0, -threat.direction.x * side);
      this.planDodge(enemy, settings.dodgeChance);
    }

    const combo = this.tracks.get(target.id)?.combo;
    if (combo && target.attackDirection && !brain.judged.has(combo)) {
      const range = CombatStore.getState().meleeRange * target.mesh.scale.x + enemy.radius + 0.4;
      const away = this.direction.subVectors(enemy.root.position, target.mesh.position).setY(0);
      const distance = away.length();
      away.normalize();

      if (distance <= range && away.dot(target.attackDirection) > 0.2) {
        brain.judged.add(combo);
        const side = (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.5);
        away.set(away.x + away.z * side, 0, away.z - away.x * side).normalize();
        this.planDodge(enemy, settings.dodgeChance * 0.7);
      }
    }

    if (!brain.dodge) return;
    brain.dodge.timer -= delta;
    if (brain.dodge.timer > 0) return;
    if (enemy.action === EnemyAction.None) enemy.startDodge(brain.dodge.direction);
    brain.dodge = null;
  }

  private planDodge(enemy: Enemy, chance: number): void {
    const { brain, settings } = enemy;
    if (brain.dodge || enemy.dodgeCooldown > 0 || enemy.action !== EnemyAction.None || Math.random() >= chance) return;

    const direction = this.direction.clone();
    this.point.copy(enemy.root.position).addScaledVector(direction, settings.dodgeDistance);
    if (!this.terrain.isPointWithinBoundary(this.point)) direction.negate();
    brain.dodge = { direction, timer: settings.dodgeReaction * (0.8 + Math.random() * 0.4) };
  }

  private think(enemy: Enemy, enemies: Enemy[], delta: number, settings: AISettings): void {
    const { brain } = enemy;
    const seen = enemy.target !== null && brain.sinceSeen < AI_PERCEPTION_INTERVAL * 2;

    switch (brain.state) {
      case EnemyState.Patrol:
        if (seen) this.spot(enemy, enemies, settings);
        else this.patrol(enemy, delta, settings);
        return;
      case EnemyState.Alert:
        enemy.destination = null;
        enemy.aim = brain.lastSeen;
        if (brain.timer >= brain.reaction) this.enter(enemy, EnemyState.Chase);
        return;
      case EnemyState.Search:
        if (seen) {
          this.enemies.addCue(enemy, EnemyCueType.Alert);
          this.enter(enemy, EnemyState.Chase);
        } else this.search(enemy, delta, settings);
        return;
      case EnemyState.Return:
        if (seen && this.distance(enemy.root.position, enemy.home) < enemy.settings.leashRange * 0.5) this.spot(enemy, enemies, settings);
        else this.goHome(enemy);
        return;
      default:
        this.fight(enemy, enemies, delta, settings);
    }
  }

  private spot(enemy: Enemy, enemies: Enemy[], settings: AISettings): void {
    this.enterAlert(enemy, 0);
    if (enemy.target) this.alertAllies(enemy, enemy.target, enemies, settings);
  }

  private patrol(enemy: Enemy, delta: number, settings: AISettings): void {
    const { brain } = enemy;

    enemy.speed = enemy.settings.walkSpeed;
    enemy.aim = null;
    brain.pause -= delta;
    if (brain.pause > 0) {
      enemy.destination = null;
      return;
    }

    if (!brain.point) brain.point = this.randomPoint(enemy.home, settings.patrolRadius);
    enemy.destination = brain.point;
    if (!this.arrived(enemy, brain.point) && brain.timer < 8) return;

    brain.point = null;
    brain.timer = 0;
    brain.pause = settings.patrolPause * (0.5 + Math.random());
  }

  private search(enemy: Enemy, delta: number, settings: AISettings): void {
    const { brain } = enemy;

    if (brain.timer > settings.searchTime) {
      enemy.target = null;
      this.enter(enemy, EnemyState.Return);
      return;
    }

    if (!brain.point) {
      brain.point = brain.lastSeen.clone().addScaledVector(brain.lastVelocity, 0.8);
      if (!this.terrain.isPointWithinBoundary(brain.point)) brain.point.copy(brain.lastSeen);
    }

    enemy.aim = null;
    brain.pause -= delta;
    if (brain.pause > 0) {
      enemy.destination = null;
      return;
    }

    enemy.speed = THREE.MathUtils.lerp(enemy.settings.walkSpeed, enemy.settings.runSpeed, 0.6);
    enemy.destination = brain.point;
    if (!this.arrived(enemy, brain.point)) return;

    brain.point = this.randomPoint(brain.lastSeen, settings.searchRadius);
    brain.pause = 0.3 + Math.random() * 0.5;
  }

  private goHome(enemy: Enemy): void {
    enemy.aim = null;
    enemy.speed = THREE.MathUtils.lerp(enemy.settings.walkSpeed, enemy.settings.runSpeed, 0.5);
    enemy.destination = enemy.home;
    if (!this.arrived(enemy, enemy.home)) return;
    enemy.brain.retreated = false;
    this.enter(enemy, EnemyState.Patrol);
  }

  private fight(enemy: Enemy, enemies: Enemy[], delta: number, settings: AISettings): void {
    const { brain, settings: config, target } = enemy;

    if (!target || (this.isBeyondLeash(enemy) && enemy.sinceDamaged > LEASH_GRACE)) {
      if (enemy.action === EnemyAction.None) this.enter(enemy, EnemyState.Return);
      return;
    }

    enemy.aim = this.predict(enemy, brain.lastSeen, settings, config.attackWindup * (1 - enemy.progress));

    if (enemy.action !== EnemyAction.None) {
      enemy.destination = null;
      if (enemy.action === EnemyAction.Windup) this.enter(enemy, EnemyState.Attack);
      return;
    }

    if (brain.sinceSeen >= settings.playerMemory) {
      this.enter(enemy, EnemyState.Search);
      return;
    }

    if (brain.state === EnemyState.Retreat) {
      if (brain.timer < config.retreatTime) this.retreat(enemy, target);
      else this.enter(enemy, EnemyState.Circle);
      return;
    }

    if (!brain.retreated && config.retreatTime > 0 && enemy.health / enemy.maxHealth < config.retreatHealth) {
      brain.retreated = true;
      this.enter(enemy, EnemyState.Retreat);
      this.retreat(enemy, target);
      return;
    }

    if (brain.hasToken) this.engage(enemy, config, settings);
    else this.circle(enemy, enemies, delta, config);
  }

  private engage(enemy: Enemy, config: EnemySettings, settings: AISettings): void {
    const { brain } = enemy;
    const position = enemy.root.position;
    const reach = enemy.reach + COLLISION_RADIUS_PLAYER;
    const predicted = this.predict(enemy, brain.lastSeen, settings, config.attackWindup);
    const aligned = config.attackArc >= 360 || this.angleTo(enemy, predicted) < 0.5;
    const distance = this.distance(position, brain.lastSeen);

    this.enter(enemy, EnemyState.Chase);
    enemy.aim = predicted;
    enemy.speed = config.runSpeed;

    if (aligned && distance <= reach && this.distance(position, predicted) <= reach * 0.88) {
      this.enter(enemy, EnemyState.Attack);
      enemy.startAttack();
      return;
    }

    const contact = enemy.radius + COLLISION_RADIUS_PLAYER + 0.1;
    enemy.destination = distance <= contact ? null : predicted;
  }

  private circle(enemy: Enemy, enemies: Enemy[], delta: number, config: EnemySettings): void {
    const { brain } = enemy;
    const center = brain.lastSeen;
    const position = enemy.root.position;
    const distance = this.distance(position, center);
    const angle = Math.atan2(position.x - center.x, position.z - center.z);
    const offset = Math.abs(distance - config.orbitDistance);

    this.enter(enemy, distance > config.orbitDistance * 1.6 ? EnemyState.Chase : EnemyState.Circle);

    brain.orbitTimer -= delta;
    if (brain.orbitTimer <= 0) {
      brain.orbitTimer = 1.2 + Math.random() * 2.2;
      const roll = Math.random();
      brain.orbitSign = roll < 0.2 ? 0 : roll < 0.6 ? 1 : -1;
    }

    const crowd = this.crowding(enemy, enemies, center, angle);
    const turn = Math.abs(crowd) > 0.12 ? Math.sign(crowd) : brain.orbitSign;
    const step = Math.min(0.6, 1.2 / Math.max(config.orbitDistance, 0.5));

    if (!this.placeOnRing(center, angle + turn * step, config.orbitDistance)) {
      brain.orbitSign = turn === 0 ? 1 : -turn;
      this.placeOnRing(center, angle + brain.orbitSign * step, config.orbitDistance);
    }

    enemy.destination = this.point.clone();
    enemy.speed = THREE.MathUtils.lerp(config.strafeSpeed, config.runSpeed, THREE.MathUtils.clamp(offset - 0.3, 0, 1));
  }

  private crowding(enemy: Enemy, enemies: Enemy[], center: THREE.Vector3, angle: number): number {
    const rivals = enemies.filter((other) => other !== enemy && other.target === enemy.target && COMBAT_STATES.includes(other.brain.state));
    if (!rivals.length) return 0;

    const spacing = Math.min((Math.PI * 2) / (rivals.length + 1), 1.8);
    return rivals.reduce((push, other) => {
      const otherAngle = Math.atan2(other.root.position.x - center.x, other.root.position.z - center.z);
      const difference = Math.atan2(Math.sin(angle - otherAngle), Math.cos(angle - otherAngle));
      if (Math.abs(difference) >= spacing) return push;
      return push + (difference >= 0 ? 1 : -1) * (1 - Math.abs(difference) / spacing);
    }, 0);
  }

  private placeOnRing(center: THREE.Vector3, angle: number, radius: number): boolean {
    this.point.set(center.x + Math.sin(angle) * radius, center.y, center.z + Math.cos(angle) * radius);
    return this.terrain.isPointWithinBoundary(this.point);
  }

  private retreat(enemy: Enemy, target: Player): void {
    const position = enemy.root.position;
    const away = Math.atan2(position.x - target.mesh.position.x, position.z - target.mesh.position.z);

    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      if (this.placeOnRing(position, away + turn * enemy.brain.orbitSign, 1.5)) break;
    }
    enemy.destination = this.point.clone();
    enemy.speed = enemy.settings.runSpeed;
  }

  private predict(enemy: Enemy, from: THREE.Vector3, settings: AISettings, time: number): THREE.Vector3 {
    return from.clone().addScaledVector(enemy.brain.lastVelocity, Math.max(time, 0) * settings.prediction);
  }

  private stop(enemy: Enemy): void {
    enemy.destination = null;
    enemy.brain.dodge = null;
    enemy.brain.provoked = false;
    enemy.target = null;
    this.enter(enemy, EnemyState.Return);
  }

  private isBeyondLeash(enemy: Enemy): boolean {
    return this.distance(enemy.root.position, enemy.home) > enemy.settings.leashRange;
  }

  private randomPoint(center: THREE.Vector3, radius: number): THREE.Vector3 {
    const point = center.clone();
    for (let attempt = 0; attempt < 6; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.sqrt(Math.random()) * radius;
      point.set(center.x + Math.cos(angle) * distance, center.y, center.z + Math.sin(angle) * distance);
      if (this.terrain.isPointWithinBoundary(point)) return point;
    }
    return point.copy(center);
  }

  private arrived(enemy: Enemy, point: THREE.Vector3): boolean {
    return this.distance(enemy.root.position, point) < 0.3;
  }

  private angleTo(enemy: Enemy, point: THREE.Vector3): number {
    const angle = Math.atan2(point.x - enemy.root.position.x, point.z - enemy.root.position.z) - enemy.heading;
    return Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
  }

  private distance(first: THREE.Vector3, second: THREE.Vector3): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
  }
}
