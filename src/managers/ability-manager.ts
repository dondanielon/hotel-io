import * as THREE from "three/webgpu";
import { Player, SaberSwing } from "@objects/player";
import { SaberCrescent } from "@objects/saber-crescent";
import { SaberTrail } from "@objects/saber-trail";
import { GroundSampler, SwordSlash } from "@objects/sword-slash";
import { ParticleManager } from "@managers/particle-manager";
import { TerrainManager } from "@managers/terrain-manager";
import { AttackType, ParticleStyle } from "@shared/enums";
import { calculatePlayerRotationY } from "@shared/utils";
import { GameStore, PlayerStore } from "@shared/stores";
import { SABER_CRESCENT_SAMPLES, SLASH_DUST_LAND_COLORS, SLASH_DUST_WATER_COLORS, SLASH_GROUND_DUST_HEIGHT, SLASH_WATER_LEVEL } from "@shared/constants";

export class AbilityManager {
  private activeCrescents = new Map<string, { crescent: SaberCrescent; key: string }>();
  private base = new THREE.Vector3();
  private crescents: SaberCrescent[] = [];
  private edge = new THREE.Vector3();
  private ground: GroundSampler;
  private swing: SaberSwing = {
    roots: Array.from({ length: SABER_CRESCENT_SAMPLES }, () => new THREE.Vector3()),
    tips: Array.from({ length: SABER_CRESCENT_SAMPLES }, () => new THREE.Vector3()),
  };
  private lastTips = new Map<string, THREE.Vector3>();
  private slashes: SwordSlash[];
  private tip = new THREE.Vector3();
  private trails = new Map<string, SaberTrail>();
  private velocity = new THREE.Vector3();
  private wakeBudgets = new Map<string, number>();
  private wakeParticle = new THREE.Vector3();
  private wakeVelocity = new THREE.Vector3();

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

      const trail = this.getTrail(playerId);
      const ignited = player.saber.getBladeSegment(this.base, this.tip) > 0.5;
      const active = ignited && player.isTrailActive();
      const lastTip = this.lastTips.get(playerId);
      const crescentWindow = ignited && player.attackType === AttackType.QuickSword ? player.getCrescentWindow() : null;

      if (active) {
        trail.push(this.base, this.tip);
        if (lastTip) this.emitBladeSparks(lastTip, delta, saberColor);
        this.lastTips.set(playerId, (lastTip ?? new THREE.Vector3()).copy(this.tip));
      } else {
        this.lastTips.delete(playerId);
      }

      if (crescentWindow) this.sweepCrescent(playerId, player, crescentWindow.index, crescentWindow.progress, delta * animationSpeed);
      else this.releaseCrescent(playerId, player);

      trail.update(delta * animationSpeed, trailLifetime, saberColor);
    }

    this.crescents = this.crescents.filter((crescent) => {
      const alive = crescent.update(delta * animationSpeed, comboWakeLifetime);
      if (!alive) crescent.dispose();
      return alive;
    });
  }

  private sweepCrescent(playerId: string, player: Player, windowIndex: number, progress: number, delta: number): void {
    const key = `${player.comboStep}:${windowIndex}`;
    let active = this.activeCrescents.get(playerId);
    if (active && active.key !== key) {
      this.releaseCrescent(playerId, player);
      active = undefined;
    }

    if (!active) {
      const crescent = this.createCrescent(player, windowIndex);
      if (!crescent) return;
      active = { crescent, key };
      this.activeCrescents.set(playerId, active);
      this.wakeBudgets.set(playerId, 0);
      this.scene.add(crescent.mesh);
    }

    active.crescent.setProgress(progress);
    this.emitCrescentParticles(playerId, player, active.crescent, delta);
  }

  private createCrescent(player: Player, windowIndex: number): SaberCrescent | null {
    const swing = player.sampleSwing(windowIndex, this.swing);
    if (!swing) return null;

    const { comboCrescentWidth, comboWakeExtension, saberColor, slashCoreColor } = PlayerStore.getState();

    player.mesh.updateWorldMatrix(true, false);
    const tips = swing.tips.map((tip, index) => {
      const root = player.mesh.localToWorld(swing.roots[index].clone());
      return player.mesh.localToWorld(tip.clone()).sub(root).multiplyScalar(comboWakeExtension).add(root);
    });
    const start = tips[0];
    const end = tips[tips.length - 1];
    const chord = new THREE.Line3(start, end);
    const middle = tips.reduce((best, tip) => {
      const distance = chord.closestPointToPoint(tip, true, this.edge).distanceTo(tip);
      return distance > best.distance ? { distance, tip } : best;
    }, { distance: -1, tip: tips[Math.floor(tips.length / 2)] }).tip;

    return new SaberCrescent(start, middle, end, comboCrescentWidth * player.mesh.scale.y, saberColor, slashCoreColor);
  }

  private releaseCrescent(playerId: string, player: Player): void {
    const crescent = this.activeCrescents.get(playerId)?.crescent;
    if (!crescent) return;

    const direction = player.attackDirection ?? this.wakeVelocity.set(Math.sin(player.mesh.rotation.y), 0, Math.cos(player.mesh.rotation.y));
    crescent.release(this.wakeVelocity.copy(direction).multiplyScalar(PlayerStore.getState().comboWakeSpeed));
    this.activeCrescents.delete(playerId);
    this.crescents.push(crescent);
  }

  private emitCrescentParticles(playerId: string, player: Player, crescent: SaberCrescent, delta: number): void {
    if (!player.attackDirection) return;

    const { comboWakeLifetime, comboWakeParticleSize, comboWakeParticles, comboWakeSpeed, saberColor } = PlayerStore.getState();

    let budget = (this.wakeBudgets.get(playerId) ?? 0) + comboWakeParticles * delta;
    for (; budget >= 1; budget--) {
      crescent.sampleEdge(this.wakeParticle, Math.random());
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

  private getTrail(playerId: string): SaberTrail {
    let trail = this.trails.get(playerId);
    if (!trail) {
      trail = new SaberTrail();
      this.trails.set(playerId, trail);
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
