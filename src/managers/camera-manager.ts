import * as THREE from "three/webgpu";
import { Player } from "@objects/player";
import { CAMERA_X_POSITION_ADD, CAMERA_Y_POSITION_ADD, CAMERA_Z_POSITION_ADD } from "@root/shared/constants";
import { GameStore } from "@shared/stores";
import { SETTING_SANDBOX_MAIN_CANVAS_ID } from "@shared/constants";

export class CameraManager {
  private height = CAMERA_Y_POSITION_ADD;
  private orbiting = false;
  private yaw = Math.atan2(CAMERA_X_POSITION_ADD, CAMERA_Z_POSITION_ADD);

  constructor(
    private camera: THREE.PerspectiveCamera,
    private mainPlayer: Player,
  ) {
    window.addEventListener("mousedown", this.handleMouseDown.bind(this));
    window.addEventListener("mousemove", this.handleMouseMove.bind(this));
    window.addEventListener("mouseup", this.handleMouseUp.bind(this));
  }

  public update(_delta: number, _elapsed: number): void {
    const distance = Math.hypot(CAMERA_X_POSITION_ADD, CAMERA_Z_POSITION_ADD);
    this.camera.position.set(
      this.mainPlayer.mesh.position.x + Math.sin(this.yaw) * distance,
      this.mainPlayer.mesh.position.y + this.height,
      this.mainPlayer.mesh.position.z + Math.cos(this.yaw) * distance,
    );
    const targetPosition = this.mainPlayer.mesh.position.clone();
    // Adjust the target position to be slightly above to avoid looking at the player's feet
    targetPosition.y += 0.5;

    this.camera.lookAt(targetPosition);
  }

  private handleMouseDown(event: MouseEvent): void {
    const isCanvas = event.target instanceof HTMLElement && event.target.id === SETTING_SANDBOX_MAIN_CANVAS_ID;
    if (event.button !== 1 || !isCanvas || !GameStore.getState().debugMode || !GameStore.getState().debugCameraOrbitEnabled) return;
    event.preventDefault();
    this.orbiting = true;
  }

  private handleMouseMove(event: MouseEvent): void {
    if (!this.orbiting) return;
    this.yaw -= event.movementX * 0.01;
    this.height = THREE.MathUtils.clamp(this.height + event.movementY * 0.035, 2, 20);
  }

  private handleMouseUp(event: MouseEvent): void {
    if (event.button === 1) this.orbiting = false;
  }
}
