import * as THREE from "three/webgpu";
import { Player } from "@objects/player";
import { SaberTrail } from "@objects/saber-trail";
import { SwordSlash } from "@objects/sword-slash";
import { ParticleManager } from "@managers/particle-manager";
import { AttackType, ParticleStyle } from "@shared/enums";
import { calculatePlayerRotationY } from "@shared/utils";
import { GameStore, PlayerStore } from "@shared/stores";
import { SLASH_IMPACT_COLORS, SLASH_TRAIL_COLORS } from "@shared/constants";

export class AbilityManager {
  private base = new THREE.Vector3();
  private lastTips = new Map<string, THREE.Vector3>();
  private slashes: SwordSlash[];
  private tip = new THREE.Vector3();
  private trails = new Map<string, SaberTrail>();
  private velocity = new THREE.Vector3();

  constructor(
    private scene: THREE.Scene,
    private players: Map<string, Player>,
    private particles: ParticleManager,
  ) {
    this.slashes = [];
  }

  public update(delta: number, _elapsed: number): void {
    for (const [_playerId, player] of this.players) {
      this.handlePlayerSwordAttack(player, delta);
    }

    this.handleSlashes(delta);
  }

  public lateUpdate(delta: number): void {
    const { animationSpeed, saberColor, trailLifetime } = PlayerStore.getState();

    for (const [playerId, player] of this.players) {
      if (!player.saber) continue;

      const trail = this.getTrail(playerId);
      const active = player.isTrailActive() && player.saber.getBladeSegment(this.base, this.tip) > 0.5;
      const lastTip = this.lastTips.get(playerId);

      if (active) {
        trail.push(this.base, this.tip);
        if (lastTip) this.emitBladeSparks(lastTip, delta, saberColor);
        this.lastTips.set(playerId, (lastTip ?? new THREE.Vector3()).copy(this.tip));
      } else {
        this.lastTips.delete(playerId);
      }

      trail.update(delta * animationSpeed, trailLifetime, saberColor);
    }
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
      if (combo) this.spawnComboSlash(player);
      else this.spawnSlash(player);
    }

    if (combo && player.comboQueued && !player.slashPending && !player.isComboFinished) player.advanceCombo();
  }

  private spawnComboSlash(player: Player): void {
    if (!player.attackDirection) return;

    const settings = PlayerStore.getState();
    const tilts = [settings.comboTilt1, settings.comboTilt2, settings.comboTilt3];
    const origin = player.getSlashOrigin(settings.slashSpawnForward, player.mesh.position.y + settings.slashSpawnHeight);
    const slash = new SwordSlash(player.id, origin, player.attackDirection, {
      color: settings.saberColor,
      lifetime: settings.comboSlashLifetime,
      speed: settings.comboSlashSpeed,
      tilt: tilts[player.comboStep - 1] ?? settings.slashTilt,
    });

    this.slashes.push(slash);
    this.scene.add(slash.mesh);

    this.particles.emit({
      color: [settings.saberColor, 0xffffff],
      count: Math.round(settings.impactCount * 0.6),
      direction: player.attackDirection,
      gravity: -3,
      lifetime: settings.impactLifetime,
      origin,
      size: settings.impactSize * 0.8,
      speed: settings.impactSpeed * 0.5,
      spread: Math.PI / 3,
      style: ParticleStyle.Spark,
    });
  }

  private spawnSlash(player: Player): void {
    if (!player.attackDirection) return;

    const settings = PlayerStore.getState();
    const origin = player.getSlashOrigin(settings.slashSpawnForward, player.mesh.position.y + settings.slashSpawnHeight);
    const slash = new SwordSlash(player.id, origin, player.attackDirection);

    this.slashes.push(slash);
    this.scene.add(slash.mesh);

    this.particles.emit({
      color: SLASH_IMPACT_COLORS,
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
        color: SLASH_TRAIL_COLORS,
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

  private handleSlashes(delta: number): void {
    for (let index = this.slashes.length - 1; index >= 0; index--) {
      const slash = this.slashes[index];

      slash.update(delta);

      if (slash.isExpired()) {
        slash.dispose();
        this.slashes.splice(index, 1);
      }
    }
  }
}
