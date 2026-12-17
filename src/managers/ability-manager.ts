import * as THREE from "three/webgpu";
import { Player } from "@objects/player";
import { SwordSlash } from "@objects/sword-slash";
import { ParticleManager } from "@managers/particle-manager";
import { ParticleStyle } from "@shared/enums";
import { calculatePlayerRotationY } from "@shared/utils";

import {
  PLAYER_ATTACK_RELEASE,
  PLAYER_ATTACK_ROTATION_SPEED,
  SLASH_IMPACT_COLORS,
  SLASH_IMPACT_COUNT,
  SLASH_IMPACT_LIFETIME,
  SLASH_IMPACT_SIZE,
  SLASH_IMPACT_SPEED,
  SLASH_LIFETIME,
  SLASH_SPAWN_FORWARD,
  SLASH_SPAWN_HEIGHT,
  SLASH_TRAIL_COLORS,
  SLASH_TRAIL_RATE,
} from "@shared/constants";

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

    player.attackTimer -= delta;

    if (player.attackTimer <= 0) {
      player.isAttacking = false;
      player.attackDirection = null;
      player.attackTimer = 0;
      player.slashPending = false;
      return;
    }

    player.mesh.rotation.y = calculatePlayerRotationY(
      player.mesh.rotation.y,
      player.attackDirection,
      PLAYER_ATTACK_ROTATION_SPEED,
      delta,
    );

    if (player.slashPending && player.attackTimer <= player.attackDuration - PLAYER_ATTACK_RELEASE) {
      player.slashPending = false;
      this.spawnSlash(player);
    }
  }

  private spawnSlash(player: Player): void {
    if (!player.attackDirection) return;

    const origin = player.getSlashOrigin(SLASH_SPAWN_FORWARD, SLASH_SPAWN_HEIGHT);
    const slash = new SwordSlash(player.id, origin, player.attackDirection);

    this.slashes.push(slash);
    this.scene.add(slash.mesh);

    this.particles.emit({
      color: SLASH_IMPACT_COLORS,
      count: SLASH_IMPACT_COUNT,
      direction: player.attackDirection,
      gravity: -3,
      lifetime: SLASH_IMPACT_LIFETIME,
      origin,
      size: SLASH_IMPACT_SIZE,
      speed: SLASH_IMPACT_SPEED,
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
      duration: SLASH_LIFETIME,
      rate: SLASH_TRAIL_RATE,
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
