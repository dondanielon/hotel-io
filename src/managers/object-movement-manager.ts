import * as THREE from "three/webgpu";
import { TerrainManager } from "@managers/terrain-manager";
import { PLAYER_KNOCKBACK_DAMPING } from "@config/player";
import { Player } from "@entities/player";
import { PlayerStore } from "@stores/player-store";
import { calculatePlayerRotationY } from "@utils/math";

export class ObjectMovementManager {
  constructor(
    private players: Map<string, Player>,
    private terrainManager: TerrainManager,
  ) {}

  public update(delta: number, _elapsed: number): void {
    for (const [_playerId, player] of this.players) {
      this.handlePlayerDash(player, delta);
      this.handlePlayerNormalMovement(player, delta);
      this.handlePlayerKnockback(player, delta);
      this.handlePlayerGrounding(player, delta);
    }
  }

  private handlePlayerDash(player: Player, delta: number): void {
    if (!player.isDashing || !player.dashDirection) return;

    player.dashTimer -= delta;

    if (player.dashTimer <= 0) {
      player.isDashing = false;
      player.dashDirection = null;
      player.dashTimer = 0;
    } else {
      const { dashRotationSpeed, dashSpeed } = PlayerStore.getState();
      const step = player.dashDirection.clone().setY(0).normalize().multiplyScalar(dashSpeed * delta);
      const next = player.mesh.position.clone().add(step);
      const leavesBoundary =
        this.terrainManager.isPointWithinBoundary(player.mesh.position) && !this.terrainManager.isPointWithinBoundary(next);
      if (!leavesBoundary) player.mesh.position.copy(next);
      player.mesh.rotation.y = calculatePlayerRotationY(
        player.mesh.rotation.y,
        player.dashDirection,
        dashRotationSpeed,
        delta,
      );
    }
  }

  private handlePlayerNormalMovement(player: Player, delta: number): void {
    if (!player.isMoving || !player.targetPosition) return;
    if (player.isAttacking) player.cancelSwordAttack();

    const distance = player.speed * delta;
    const target = player.targetPosition.clone().setY(player.mesh.position.y);
    const direction = new THREE.Vector3().subVectors(target, player.mesh.position).setY(0).normalize();
    const step = direction.clone().multiplyScalar(distance);

    if (player.mesh.position.distanceTo(target) > distance) {
      player.mesh.position.add(step);
    } else {
      player.mesh.position.set(target.x, player.mesh.position.y, target.z);
      player.isMoving = false;
      player.targetPosition = null;
    }

    player.mesh.rotation.y = calculatePlayerRotationY(player.mesh.rotation.y, direction, PlayerStore.getState().rotationSpeed, delta);
  }

  private handlePlayerKnockback(player: Player, delta: number): void {
    if (player.knockback.lengthSq() < 1e-4) return;

    const step = player.knockback.clone().multiplyScalar(delta);
    const next = player.mesh.position.clone().add(step);
    if (!player.isDashing && this.terrainManager.isPointWithinBoundary(next)) player.mesh.position.copy(next);
    player.knockback.multiplyScalar(Math.exp(-PLAYER_KNOCKBACK_DAMPING * delta));
  }

  private handlePlayerGrounding(player: Player, _delta: number): void {
    const height = this.terrainManager.sampleAt(player.mesh.position.x, player.mesh.position.z)?.point.y;
    if (height === undefined) return;

    // Keep walking and dashing players exactly on the map surface. Smoothing here
    // makes the character visibly float above slopes, especially during a dash.
    player.mesh.position.y = height;
  }
}
