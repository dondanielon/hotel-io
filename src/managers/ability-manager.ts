import * as THREE from "three/webgpu";
import { Player } from "@objects/player";
import { SaberTrail, SaberTrailOptions } from "@objects/saber-trail";
import { GroundSampler, SwordSlash } from "@objects/sword-slash";
import { ParticleManager } from "@managers/particle-manager";
import { TerrainManager } from "@managers/terrain-manager";
import { AttackType, ParticleStyle } from "@shared/enums";
import { calculatePlayerRotationY } from "@shared/utils";
import { GameStore, PlayerStore } from "@shared/stores";
import { SLASH_DUST_LAND_COLORS, SLASH_DUST_WATER_COLORS, SLASH_GROUND_DUST_HEIGHT, SLASH_WATER_LEVEL } from "@shared/constants";

const WAKE_OPTIONS: SaberTrailOptions = { base: { intensity: 0.9, whiteness: 0.6 }, tip: { intensity: 0.08, whiteness: 0 } };

export class AbilityManager {
  private base = new THREE.Vector3();
  private bladeDirection = new THREE.Vector3();
  private edge = new THREE.Vector3();
  private ground: GroundSampler;
  private lastTips = new Map<string, THREE.Vector3>();
  private slashes: SwordSlash[];
  private tip = new THREE.Vector3();
  private trails = new Map<string, SaberTrail>();
  private velocity = new THREE.Vector3();
  private wakeBudgets = new Map<string, number>();
  private wakeParticle = new THREE.Vector3();
  private wakeTip = new THREE.Vector3();
  private wakeVelocity = new THREE.Vector3();
  private wakes = new Map<string, SaberTrail>();

  constructor(
    private scene: THREE.Scene,
    private players: Map<string, Player>,
    private particles: ParticleManager,
    terrain: TerrainManager,
  ) {
    this.slashes = [];
    this.ground = (x, z) => terrain.sampleAt(x, z)?.point.y ?? null;
  }

  public update(delta: number, _elapsed: number): void {
    for (const [_playerId, player] of this.players) {
      this.handlePlayerSwordAttack(player, delta);
    }

    this.handleSlashes(delta * PlayerStore.getState().animationSpeed);
  }

  public lateUpdate(delta: number): void {
    const settings = PlayerStore.getState();
    const { animationSpeed, comboWakeLifetime, saberColor, trailLifetime } = settings;

    for (const [playerId, player] of this.players) {
      if (!player.saber) continue;

      const trail = this.getTrail(this.trails, playerId);
      const wake = this.getTrail(this.wakes, playerId, WAKE_OPTIONS);
      const active = player.isTrailActive() && player.saber.getBladeSegment(this.base, this.tip) > 0.5;
      const lastTip = this.lastTips.get(playerId);

      if (active) {
        trail.push(this.base, this.tip);
        if (player.attackType === AttackType.QuickSword) this.emitWake(playerId, player, wake, delta * animationSpeed);
        if (lastTip) this.emitBladeSparks(lastTip, delta, saberColor);
        this.lastTips.set(playerId, (lastTip ?? new THREE.Vector3()).copy(this.tip));
      } else {
        this.lastTips.delete(playerId);
        this.wakeBudgets.set(playerId, 0);
      }

      trail.update(delta * animationSpeed, trailLifetime, saberColor);
      wake.update(delta * animationSpeed, comboWakeLifetime, saberColor);
    }
  }

  private emitWake(playerId: string, player: Player, wake: SaberTrail, delta: number): void {
    if (!player.attackDirection) return;

    const { comboWakeExtension, comboWakeLifetime, comboWakeParticleSize, comboWakeParticles, comboWakeSpeed, saberColor, saberLength } = PlayerStore.getState();

    this.bladeDirection.subVectors(this.tip, this.base).normalize();
    this.wakeTip.copy(this.tip).addScaledVector(this.bladeDirection, saberLength * comboWakeExtension * player.mesh.scale.y);
    this.wakeVelocity.copy(player.attackDirection).multiplyScalar(comboWakeSpeed);
    wake.push(this.tip, this.wakeTip, this.wakeVelocity);

    let budget = (this.wakeBudgets.get(playerId) ?? 0) + comboWakeParticles * delta;
    for (; budget >= 1; budget--) {
      this.wakeParticle.lerpVectors(this.base, this.wakeTip, Math.sqrt(Math.random()));
      this.particles.emit({
        color: [saberColor, 0xffffff],
        count: 1,
        direction: player.attackDirection,
        drag: 1.5,
        gravity: 0,
        lifetime: comboWakeLifetime * 1.6,
        lifetimeVariance: 0.3,
        origin: this.wakeParticle,
        size: comboWakeParticleSize,
        sizeEnd: 0.005,
        speed: comboWakeSpeed * (0.8 + Math.random() * 0.5),
        spread: 0.3,
        style: ParticleStyle.Glow,
        upwardBias: 0,
      });
    }
    this.wakeBudgets.set(playerId, budget);
  }

  public getActiveSlashCount(): number {
    return this.slashes.length;
  }

  private getTrail(trails: Map<string, SaberTrail>, playerId: string, options?: SaberTrailOptions): SaberTrail {
    let trail = trails.get(playerId);
    if (!trail) {
      trail = new SaberTrail(options);
      trails.set(playerId, trail);
      this.scene.add(trail.mesh);
    }
    return trail;
  }

  private emitBladeSparks(lastTip: THREE.Vector3, delta: number, color: number): void {
    this.velocity.subVectors(this.tip, lastTip);
    const speed = this.velocity.length() / Math.max(delta, 1e-4);
    if (speed < 2 || Math.random() > 0.6) return;

    this.particles.emit({
      color: [color, 0xffffff],
      count: 1,
      direction: this.velocity.normalize(),
      drag: 3,
      gravity: -2,
      lifetime: 0.22,
      origin: this.tip,
      size: 0.06,
      sizeEnd: 0.01,
      speed: 1.6,
      spread: Math.PI / 2,
      style: ParticleStyle.Spark,
    });
  }

  private handlePlayerSwordAttack(player: Player, delta: number): void {
    if (!player.isAttacking || !player.attackDirection) return;

    const settings = PlayerStore.getState();
    const { animationSpeed, attackRelease, attackRotationSpeed } = settings;
    const combo = player.attackType === AttackType.QuickSword;
    const comboReleases = [settings.comboRelease1, settings.comboRelease2, settings.comboRelease3];
    const release = combo ? comboReleases[player.comboStep - 1] ?? attackRelease : attackRelease;

    player.attackTimer -= delta * animationSpeed * player.attackSpeed;

    if (player.attackTimer <= 0) {
      if (combo && player.isComboFinished) GameStore.update("lastQuickAttackTime", Date.now());
      player.cancelSwordAttack();
      return;
    }

    player.mesh.rotation.y = calculatePlayerRotationY(
      player.mesh.rotation.y,
      player.attackDirection,
      attackRotationSpeed,
      delta,
    );

    if (player.slashPending && player.attackTimer <= player.attackDuration - release) {
      player.slashPending = false;
      if (!combo) this.spawnSlash(player);
    }

    if (combo && player.comboQueued && !player.slashPending && !player.isComboFinished) player.advanceCombo();
  }

  private spawnSlash(player: Player): void {
    if (!player.attackDirection) return;

    const settings = PlayerStore.getState();
    const color = this.getSlashColor();
    const origin = player.getSlashOrigin(settings.slashSpawnForward, player.mesh.position.y + settings.slashSpawnHeight);
    const slash = new SwordSlash(player.id, origin, player.attackDirection, { color, ground: this.ground });

    this.slashes.push(slash);
    this.scene.add(slash.mesh);

    this.particles.emit({
      color: [color, settings.slashCoreColor],
      count: settings.impactCount,
      direction: player.attackDirection,
      gravity: -3,
      lifetime: settings.impactLifetime,
      origin,
      size: settings.impactSize,
      speed: settings.impactSpeed,
      spread: Math.PI / 3,
      style: ParticleStyle.Spark,
    });

    this.particles.createEmitter({
      burst: {
        color: [color, settings.slashCoreColor],
        count: 1,
        drag: 4,
        gravity: -1,
        lifetime: 0.25,
        origin: slash.mesh.position,
        radius: 0.35,
        size: 0.22,
        sizeEnd: 0.02,
        speed: 1,
        style: ParticleStyle.Glow,
        upwardBias: 0,
      },
      duration: settings.slashLifetime,
      rate: settings.trailRate,
    });
  }

  private getSlashColor(): number {
    const { saberColor, slashColor, slashUseSaberColor } = PlayerStore.getState();
    return slashUseSaberColor ? saberColor : slashColor;
  }

  private handleSlashes(delta: number): void {
    for (let index = this.slashes.length - 1; index >= 0; index--) {
      const slash = this.slashes[index];

      slash.update(delta);
      this.emitSlashParticles(slash, delta);

      if (slash.isExpired()) {
        this.emitSlashEnd(slash);
        slash.dispose();
        this.slashes.splice(index, 1);
      }
    }
  }

  private emitSlashParticles(slash: SwordSlash, delta: number): void {
    const { slashCoreColor, slashDust, slashSparks } = PlayerStore.getState();
    const color = this.getSlashColor();
    const strength = 1 - slash.life;

    slash.budget.sparks += slashSparks * strength * delta;
    for (; slash.budget.sparks >= 1; slash.budget.sparks--) {
      this.particles.emit({
        color: [color, slashCoreColor],
        count: 1,
        direction: slash.direction,
        drag: 2,
        gravity: -1.5,
        lifetime: 0.35,
        lifetimeVariance: 0.4,
        origin: slash.sampleEdge(this.edge, Math.random() * 2 - 1, Math.random() * 1.2 - 0.6),
        size: 0.07,
        sizeEnd: 0.01,
        speed: 2.5 + Math.random() * 2,
        spread: Math.PI / 4,
        style: ParticleStyle.Spark,
      });
    }

    const groundHeight = slash.groundHeight;
    if (groundHeight === null || slash.mesh.position.y - groundHeight > SLASH_GROUND_DUST_HEIGHT) return;

    const water = groundHeight <= SLASH_WATER_LEVEL;
    slash.budget.dust += slashDust * strength * delta;
    for (; slash.budget.dust >= 1; slash.budget.dust--) {
      this.edge.copy(slash.mesh.position).setY(groundHeight + 0.02);
      this.edge.x += (Math.random() - 0.5) * 0.6;
      this.edge.z += (Math.random() - 0.5) * 0.6;
      this.particles.emit({
        color: water ? SLASH_DUST_WATER_COLORS : SLASH_DUST_LAND_COLORS,
        count: 1,
        direction: slash.direction,
        drag: 3,
        gravity: water ? -3 : -0.4,
        lifetime: 0.55,
        lifetimeVariance: 0.4,
        opacity: 0.7,
        origin: this.edge,
        size: water ? 0.12 : 0.22,
        sizeEnd: water ? 0.02 : 0.4,
        speed: water ? 1.8 : 0.9,
        spread: Math.PI / 2.5,
        style: ParticleStyle.Dust,
        upwardBias: water ? 1.2 : 0.5,
      });
    }
  }

  private emitSlashEnd(slash: SwordSlash): void {
    const { impactCount, impactLifetime, impactSize, impactSpeed, slashCoreColor } = PlayerStore.getState();

    this.particles.emit({
      color: [this.getSlashColor(), slashCoreColor],
      count: Math.round(impactCount * 0.8),
      direction: slash.direction,
      gravity: -2,
      lifetime: impactLifetime,
      origin: slash.sampleEdge(this.edge, 0, 0),
      size: impactSize * 0.8,
      speed: impactSpeed * 0.6,
      spread: Math.PI * 0.7,
      style: ParticleStyle.Glow,
    });
  }
}
