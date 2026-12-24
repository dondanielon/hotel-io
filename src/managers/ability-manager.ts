import * as THREE from "three/webgpu";
import { ParticleManager } from "@managers/particle-manager";
import { TerrainManager } from "@managers/terrain-manager";
import { SABER_CRESCENT_SAMPLES } from "@config/saber";
import {
  SKILLSHOT_SPAWN_FORWARD,
  SLASH_DUST_LAND_COLORS,
  SLASH_DUST_WATER_COLORS,
  SLASH_WATER_LEVEL,
} from "@config/skillshot";
import { Player } from "@entities/player";
import type { SaberSwing } from "@root/types/combat";
import { AttackType, ParticleStyle } from "@root/types/enums";
import { GameStore } from "@stores/game-store";
import { PlayerStore } from "@stores/player-store";
import { calculatePlayerRotationY } from "@utils/math";
import { GroundWave } from "@vfx/ground-wave";
import { SaberCrescent } from "@vfx/saber-crescent";
import { SaberTrail } from "@vfx/saber-trail";
import { SkillshotTelegraph, TelegraphStyle } from "@vfx/skillshot-telegraph";

type ActiveCrescent = { crescent: SaberCrescent; key: string; step: number };

export type CrescentHitbox = { crescent: SaberCrescent; owner: Player; step: number };

export type WaveHitbox = {
  direction: THREE.Vector3;
  front: number;
  key: object;
  length: number;
  origin: THREE.Vector3;
  owner: Player;
  width: number;
};

export type ShotThreat = {
  direction: THREE.Vector3;
  front: number;
  key: object;
  origin: THREE.Vector3;
  range: number;
  width: number;
};

type Shot = {
  direction: THREE.Vector3;
  finished: boolean;
  owner: Player;
  range: number;
  start: THREE.Vector3;
  telegraph: SkillshotTelegraph;
  wave: GroundWave | null;
};

export class AbilityManager {
  private activeCrescents = new Map<string, ActiveCrescent>();
  private base = new THREE.Vector3();
  private edge = new THREE.Vector3();
  private lastTips = new Map<string, THREE.Vector3>();
  private shots: Shot[] = [];
  private swing: SaberSwing = {
    roots: Array.from({ length: SABER_CRESCENT_SAMPLES }, () => new THREE.Vector3()),
    tips: Array.from({ length: SABER_CRESCENT_SAMPLES }, () => new THREE.Vector3()),
  };
  private tip = new THREE.Vector3();
  private trails = new Map<string, SaberTrail>();
  private velocity = new THREE.Vector3();
  private wakeBudgets = new Map<string, number>();
  private wakeParticle = new THREE.Vector3();
  private wakes: CrescentHitbox[] = [];

  constructor(
    private scene: THREE.Scene,
    private players: Map<string, Player>,
    private particles: ParticleManager,
    private terrain: TerrainManager,
  ) {}

  public update(delta: number, _elapsed: number): void {
    for (const [_playerId, player] of this.players) {
      this.handlePlayerSwordAttack(player, delta);
    }

    this.handleShots(delta * PlayerStore.getState().animationSpeed);
  }

  public lateUpdate(delta: number): void {
    const { animationSpeed, comboWakeLifetime, saberColor, trailLifetime } = PlayerStore.getState();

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

    this.wakes = this.wakes.filter(({ crescent }) => {
      const alive = crescent.update(delta * animationSpeed, comboWakeLifetime);
      if (!alive) crescent.dispose();
      return alive;
    });
  }

  public getActiveSlashCount(): number {
    return this.shots.filter((shot) => shot.wave && !shot.finished).length;
  }

  public getActiveCrescent(playerId: string): SaberCrescent | null {
    return this.activeCrescents.get(playerId)?.crescent ?? null;
  }

  public getCrescentHitboxes(): CrescentHitbox[] {
    return this.wakes;
  }

  public getWaveHitboxes(): WaveHitbox[] {
    const { slashHitWidth, slashWaveLength } = PlayerStore.getState();
    return this.shots.flatMap((shot) =>
      shot.wave && !shot.finished
        ? [{ direction: shot.direction, front: shot.wave.travelled, key: shot, length: slashWaveLength, origin: shot.start, owner: shot.owner, width: slashHitWidth }]
        : [],
    );
  }

  public getShotThreats(): ShotThreat[] {
    const { slashHitWidth } = PlayerStore.getState();
    return this.shots
      .filter((shot) => !shot.finished && (shot.wave || shot.owner.slashPending))
      .map((shot) => ({
        direction: shot.direction,
        front: shot.wave?.travelled ?? 0,
        key: shot,
        origin: shot.start,
        range: shot.range,
        width: slashHitWidth,
      }));
  }

  public getSlashColor(): number {
    const { saberColor, slashColor, slashUseSaberColor } = PlayerStore.getState();
    return slashUseSaberColor ? saberColor : slashColor;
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
      active = { crescent, key, step: player.comboStep };
      this.activeCrescents.set(playerId, active);
      this.wakeBudgets.set(playerId, 0);
      this.scene.add(crescent.mesh);
    }

    active.crescent.setProgress(progress);
    this.emitWakeParticles(playerId, player, active.crescent, delta);
  }

  private createCrescent(player: Player, windowIndex: number): SaberCrescent | null {
    const swing = player.sampleSwing(windowIndex, this.swing);
    if (!swing) return null;

    const settings = PlayerStore.getState();
    const reach = settings.comboWakeExtension;
    const width = settings.comboCrescentWidth * player.mesh.scale.y;
    const color = settings.saberColor;

    player.mesh.updateWorldMatrix(true, false);
    const tips = swing.tips.map((tip, index) => {
      const root = player.mesh.localToWorld(swing.roots[index].clone());
      return player.mesh.localToWorld(tip.clone()).sub(root).multiplyScalar(reach).add(root);
    });
    const start = tips[0];
    const end = tips[tips.length - 1];
    const chord = new THREE.Line3(start, end);
    const middle = tips.reduce(
      (best, tip) => {
        const distance = chord.closestPointToPoint(tip, true, this.edge).distanceTo(tip);
        return distance > best.distance ? { distance, tip } : best;
      },
      { distance: -1, tip: tips[Math.floor(tips.length / 2)] },
    ).tip;

    return new SaberCrescent(start, middle, end, width, color, settings.slashCoreColor);
  }

  private releaseCrescent(playerId: string, player: Player): void {
    const active = this.activeCrescents.get(playerId);
    if (!active) return;

    const direction = (player.attackDirection?.clone() ?? new THREE.Vector3(Math.sin(player.mesh.rotation.y), 0, Math.cos(player.mesh.rotation.y))).setY(0).normalize();
    active.crescent.release(this.velocity.copy(direction).multiplyScalar(PlayerStore.getState().comboWakeSpeed));
    this.activeCrescents.delete(playerId);
    this.wakes.push({ crescent: active.crescent, owner: player, step: active.step });
  }

  private groundAt(x: number, z: number, fallback: number): number {
    return Math.max(this.terrain.sampleAt(x, z)?.point.y ?? fallback, SLASH_WATER_LEVEL);
  }

  private aimShot(player: Player): Shot {
    const { slashHitWidth, slashRange } = PlayerStore.getState();
    const direction = player.attackDirection!.clone().setY(0).normalize();
    const start = player.mesh.position.clone().addScaledVector(direction, SKILLSHOT_SPAWN_FORWARD * player.mesh.scale.x);
    const telegraph = new SkillshotTelegraph(start, direction, slashRange, slashHitWidth, (x, z) => this.groundAt(x, z, start.y));
    const shot: Shot = { direction, finished: false, owner: player, range: slashRange, start, telegraph, wave: null };

    this.scene.add(telegraph.mesh);
    this.shots.push(shot);
    return shot;
  }

  private launchShot(shot: Shot): void {
    const { slashCoreColor, slashHitWidth, slashWaveHeight, slashWaveLength } = PlayerStore.getState();

    shot.wave = new GroundWave(shot.start, shot.direction, slashHitWidth, slashWaveLength, slashWaveHeight, this.getSlashColor(), slashCoreColor);
    this.scene.add(shot.wave.mesh);
    this.emitShotBurst(shot.wave, 1);
  }

  private handleShots(delta: number): void {
    const settings = PlayerStore.getState();
    const style = this.getTelegraphStyle();
    const ground = (x: number, z: number) => this.groundAt(x, z, 0);

    this.shots = this.shots.filter((shot) => {
      const { wave } = shot;

      shot.telegraph.setStyle(style);
      shot.telegraph.mesh.visible = settings.slashTelegraph;

      if (!wave) {
        const waiting = shot.owner.attackType === AttackType.Sword && shot.owner.slashPending;
        return shot.telegraph.update(delta, 0, !waiting) || this.disposeShot(shot);
      }

      if (!shot.finished) {
        const remaining = shot.range - wave.travelled;
        const sinking = remaining < settings.slashWaveLength;
        wave.update(delta, settings.slashSpeed, sinking ? 0 : 1, THREE.MathUtils.clamp(remaining / Math.max(settings.slashWaveLength, 0.01), 0, 1), ground);

        if (wave.travelled >= shot.range) {
          this.emitShotBurst(wave, 0.8);
          wave.mesh.removeFromParent();
          shot.finished = true;
        } else {
          this.emitShotParticles(wave, delta);
        }
      }

      return shot.telegraph.update(delta, Math.min(wave.travelled / shot.range, 1), shot.finished) || this.disposeShot(shot);
    });
  }

  private getTelegraphStyle(): TelegraphStyle {
    const settings = PlayerStore.getState();
    return {
      arrowCount: settings.pathArrowCount,
      arrowSpeed: settings.pathArrowSpeed,
      arrows: settings.pathArrows,
      color: settings.pathUseSlashColor ? this.getSlashColor() : settings.pathColor,
      edge: settings.pathEdge,
      fill: settings.pathFill,
      opacity: settings.pathOpacity,
    };
  }

  private disposeShot(shot: Shot): boolean {
    shot.wave?.dispose();
    shot.telegraph.dispose();
    return false;
  }

  private emitWakeParticles(playerId: string, player: Player, crescent: SaberCrescent, delta: number): void {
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

  private emitShotBurst(wave: GroundWave, scale: number): void {
    const { impactCount, impactLifetime, impactSize, impactSpeed, slashCoreColor } = PlayerStore.getState();

    this.particles.emit({
      color: [this.getSlashColor(), slashCoreColor],
      count: Math.round(impactCount * scale),
      direction: wave.direction,
      gravity: -4,
      lifetime: impactLifetime,
      origin: wave.crestPoint(this.edge, 0.5),
      radius: 0.2,
      size: impactSize,
      speed: impactSpeed * scale,
      spread: Math.PI * 0.6,
      style: ParticleStyle.Spark,
      upwardBias: 0.6,
    });
  }

  private emitShotParticles(wave: GroundWave, delta: number): void {
    const { slashCoreColor, slashDust, slashSparks } = PlayerStore.getState();
    const color = this.getSlashColor();
    const backward = this.velocity.copy(wave.direction).negate();
    backward.y = 1.4;

    wave.budget.spray += slashSparks * delta;
    for (; wave.budget.spray >= 1; wave.budget.spray--) {
      const glow = Math.random() < 0.45;
      this.particles.emit({
        color: [color, slashCoreColor],
        count: 1,
        direction: backward,
        drag: 2,
        gravity: -5,
        lifetime: glow ? 0.3 : 0.45,
        lifetimeVariance: 0.3,
        origin: wave.crestPoint(this.wakeParticle, 0.1 + Math.random() * 0.8),
        size: glow ? 0.1 : 0.035,
        sizeEnd: 0.006,
        speed: 1.2 + Math.random() * 1.6,
        spread: 0.6,
        style: glow ? ParticleStyle.Glow : ParticleStyle.Spark,
      });
    }

    wave.groundPoint(this.wakeParticle, 0.5);
    const water = this.wakeParticle.y <= SLASH_WATER_LEVEL + 0.01;
    wave.budget.dust += slashDust * delta;
    for (; wave.budget.dust >= 1; wave.budget.dust--) {
      wave.groundPoint(this.wakeParticle, Math.random());
      this.particles.emit({
        color: water ? SLASH_DUST_WATER_COLORS : SLASH_DUST_LAND_COLORS,
        count: 1,
        direction: wave.direction,
        drag: 3,
        gravity: water ? -3 : -0.4,
        lifetime: 0.55,
        lifetimeVariance: 0.4,
        opacity: 0.7,
        origin: this.wakeParticle,
        size: water ? 0.12 : 0.2,
        sizeEnd: water ? 0.02 : 0.38,
        speed: water ? 1.8 : 0.9,
        spread: Math.PI / 2.5,
        style: ParticleStyle.Dust,
        upwardBias: water ? 1.2 : 0.5,
      });
    }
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
    const combo = player.attackType === AttackType.QuickSword;

    player.attackTimer -= delta * settings.animationSpeed * player.attackSpeed;

    if (player.attackTimer <= 0) {
      if (combo && player.isComboFinished) GameStore.update("lastQuickAttackTime", Date.now());
      player.cancelSwordAttack();
      return;
    }

    player.mesh.rotation.y = calculatePlayerRotationY(player.mesh.rotation.y, player.attackDirection, settings.attackRotationSpeed, delta);

    if (!combo) {
      this.handleShotCast(player, settings.slashLaunch);
      return;
    }

    const release = [settings.comboRelease1, settings.comboRelease2, settings.comboRelease3][player.comboStep - 1] ?? settings.comboRelease1;
    if (player.slashPending && player.attackTimer <= player.attackDuration - release) player.slashPending = false;
    if (player.comboQueued && !player.slashPending && !player.isComboFinished) player.advanceCombo();
  }

  private handleShotCast(player: Player, launch: number): void {
    if (!player.slashPending) return;

    const shot = this.shots.find((candidate) => candidate.owner === player && !candidate.wave) ?? this.aimShot(player);
    if (player.attackTimer > player.attackDuration - launch) return;

    player.slashPending = false;
    this.launchShot(shot);
  }
}
