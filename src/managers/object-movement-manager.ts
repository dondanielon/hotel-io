import * as THREE from "three/webgpu";
import { Player } from "@objects/player";
import { TerrainManager } from "@managers/terrain-manager";
import { calculatePlayerRotationY } from "@shared/utils";
import { PlayerStore } from "@shared/stores";

export class ObjectMovementManager {
  constructor(
    private players: Map<string, Player>,
    private terrainManager: TerrainManager,
  ) {}

  public update(delta: number, _elapsed: number): void {
    for (const [_playerId, player] of this.players) {
      this.handlePlayerDash(player, delta);
      this.handlePlayerNormalMovement(player, delta);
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
      player.mesh.position.add(step);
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

  private handlePlayerGrounding(player: Player, _delta: number): void {
    const height = this.terrainManager.sampleAt(player.mesh.position.x, player.mesh.position.z)?.point.y;
    if (height === undefined) return;

    // Keep walking and dashing players exactly on the map surface. Smoothing here
    // makes the character visibly float above slopes, especially during a dash.
    player.mesh.position.y = height;
  }
}
