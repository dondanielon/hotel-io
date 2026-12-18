import * as THREE from "three/webgpu";
import { Player } from "@objects/player";
import { SwordSlash } from "@objects/sword-slash";
import { ParticleManager } from "@managers/particle-manager";
import { AttackType, ParticleStyle } from "@shared/enums";
import { calculatePlayerRotationY } from "@shared/utils";
import { PlayerStore } from "@shared/stores";
import { SLASH_IMPACT_COLORS, SLASH_TRAIL_COLORS } from "@shared/constants";

export class AbilityManager {
  private slashes: SwordSlash[];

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

  public getActiveSlashCount(): number {
    return this.slashes.length;
  }

  private handlePlayerSwordAttack(player: Player, delta: number): void {
    if (!player.isAttacking || !player.attackDirection) return;

    const { attackRelease, attackRotationSpeed, attackSpeed, quickRelease, quickSpeed } = PlayerStore.getState();
    const quick = player.attackType === AttackType.QuickSword;

    player.attackTimer -= delta * (quick ? quickSpeed : attackSpeed);

    if (player.attackTimer <= 0) {
      player.cancelSwordAttack();
      return;
    }

    player.mesh.rotation.y = calculatePlayerRotationY(
      player.mesh.rotation.y,
      player.attackDirection,
      attackRotationSpeed,
      delta,
    );

    if (player.slashPending && player.attackTimer <= player.attackDuration - (quick ? quickRelease : attackRelease)) {
      player.slashPending = false;
      this.spawnSlash(player);
    }
  }

  private spawnSlash(player: Player): void {
    if (!player.attackDirection) return;

    const settings = PlayerStore.getState();
    const quick = player.attackType === AttackType.QuickSword;
    const size = quick ? settings.quickSlashScale : 1;
    const mirror = quick && player.comboIndex % 2 === 0 ? -1 : 1;
    const origin = player.getSlashOrigin(settings.slashSpawnForward * size, player.mesh.position.y + settings.slashSpawnHeight);
    const slash = new SwordSlash(player.id, origin, player.attackDirection, size, mirror);

    this.slashes.push(slash);
    this.scene.add(slash.mesh);

    this.particles.emit({
      color: SLASH_IMPACT_COLORS,
      count: Math.round(settings.impactCount * size),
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
