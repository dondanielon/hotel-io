import * as THREE from "three/webgpu";
import { assert, removeObjectContextMenuIfPresent, isTargetingMainCanvas, removeOrAppendConsole } from "@shared/utils";
import { GameStore, PlayerStore } from "@shared/stores";
import { Player } from "@objects/player";
import { ContextMenuAction, UIObjectContextMenu } from "@ui/object-context-menu";
import { Action, AttackType, KeyPressed } from "@shared/enums";
import { TerrainManager } from "@managers/terrain-manager";

import {
  INPUT_POINTER_COLOR,
  INPUT_POINTER_DURATION,
  INPUT_POINTER_OFFSET,
  INPUT_POINTER_RADIUS,
  INPUT_POINTER_SEGMENTS,
  UI_OBJECT_CONTEXT_MENU_TAG_NAME,
} from "@root/shared/constants";

type PendingInput =
  | {
      type: "move";
      target: THREE.Vector3;
    }
  | {
      attackType: AttackType;
      type: "attack";
      target: THREE.Vector3;
    };

export class InputManager {
  private aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private clickPointer: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial> | null;
  private clickPointerTimer: number;
  private suppressNextTerrainClick: boolean;
  private pendingInput: PendingInput | null;
  private raycaster: THREE.Raycaster;

  constructor(
    private renderer: THREE.WebGPURenderer,
    private camera: THREE.PerspectiveCamera,
    private scene: THREE.Scene,
    private mainPlayer: Player,
    private terrain: THREE.Mesh,
    private terrainManager: TerrainManager,
  ) {
    this.clickPointer = null;
    this.clickPointerTimer = 0;
    this.suppressNextTerrainClick = false;
    this.pendingInput = null;
    this.raycaster = new THREE.Raycaster();

    window.addEventListener("click", this.leftClickHandler.bind(this));
    window.addEventListener("mousedown", this.mouseDownHandler.bind(this));
    window.addEventListener("mouseup", this.mouseUpHandler.bind(this));
    window.addEventListener("contextmenu", this.rightClickHandler.bind(this));
    window.addEventListener("keypress", this.keyPressHandler.bind(this));
    window.addEventListener("mousemove", this.mouseMoveHandler.bind(this));
    window.addEventListener("resize", this.resizeHandler.bind(this));
  }

  public update(delta: number, _elapsed: number): void {
    this.consumePendingInput();
    this.handleClickPointer(delta);
    this.handleObjectEditorLocation();
  }

  private leftClickHandler(event: MouseEvent): void {
    try {
      if (!isTargetingMainCanvas(event.target)) return;
      if (this.suppressNextTerrainClick) {
        this.suppressNextTerrainClick = false;
        return;
      }
      const terrainSample = this.terrainManager.sampleFromCamera(GameStore.getState().mouseLocation, this.camera);
      if (terrainSample && GameStore.getState().debugMode && GameStore.getState().boundaryDisplayMode === "edit") {
        GameStore.update("terrainBoundary", this.terrainManager.addBoundaryPoint(terrainSample.point));
        GameStore.update("boundaryPreviewPoint", null);
        return;
      }
      if (this.mainPlayer.isMoving || this.mainPlayer.isDashing) return;

      const currAction = GameStore.getState().action;

      if (currAction === Action.Default) {
        const sceneIntersectionPoint = this.getSceneIntersection();
        assert(sceneIntersectionPoint, "sceneIntersectionPoint");

        const objectContextMenu = document.createElement(UI_OBJECT_CONTEXT_MENU_TAG_NAME) as UIObjectContextMenu;
        objectContextMenu.setPosition(event.clientX, event.clientY);
        objectContextMenu.onAction((action: ContextMenuAction) => {
          console.log("Action:", action, "on object:", sceneIntersectionPoint.object);
          // handle actions here
        });
        document.body.appendChild(objectContextMenu);
      }

      if (currAction === Action.EditorPlacingItem) {
        GameStore.update("objectToPlace", null);
        GameStore.update("action", Action.Default);
      }
    } catch {} // Silently fail
    return;
  }

  private rightClickHandler(event: MouseEvent): void {
    try {
      event.preventDefault();
      if (!isTargetingMainCanvas(event.target)) return;
      removeObjectContextMenuIfPresent();
      if (this.mainPlayer.dead) return;

      const terrainSample = this.terrainManager.sampleFromCamera(GameStore.getState().mouseLocation, this.camera);
      assert(terrainSample, "terrainSample");
      if (!this.terrainManager.isPointWithinBoundary(terrainSample.point)) return;

      const moveInput: PendingInput = {
        type: "move",
        target: terrainSample.point.clone(),
      };

      if (this.mainPlayer.isDashing) {
        this.pendingInput = moveInput;
      } else {
        this.startMovement(moveInput.target);
      }

      this.showClickPointer(terrainSample.point, terrainSample.normal);
    } catch {} // Silently fail
    return;
  }

  private keyPressHandler(event: KeyboardEvent): void {
    try {
      const keyPressed = event.key.toLowerCase() as KeyPressed;

      if (keyPressed === KeyPressed.Console) {
        event.preventDefault();
        removeOrAppendConsole();
        return;
      }

      if (GameStore.getState().action !== Action.Default || this.mainPlayer.dead) return;

      if (keyPressed === KeyPressed.PlayerRunToggle) {
        if (GameStore.getState().isInputFocused) return;
        event.preventDefault();
        removeObjectContextMenuIfPresent();

        this.mainPlayer.toggleRun();
        return;
      }

      if (keyPressed === KeyPressed.PlayerSwordAttack || keyPressed === KeyPressed.PlayerQuickAttack) {
        if (GameStore.getState().isInputFocused) return;
        removeObjectContextMenuIfPresent();

        const attackType = keyPressed === KeyPressed.PlayerQuickAttack ? AttackType.QuickSword : AttackType.Sword;
        const intersectionPoint = this.getAimPoint();
        assert(intersectionPoint, "intersectionPoint");

        if (this.mainPlayer.isDashing) {
          this.pendingInput = {
            attackType,
            type: "attack",
            target: intersectionPoint.clone(),
          };
          return;
        }

        this.tryStartSwordAttack(intersectionPoint, attackType);
        return;
      }

      if (keyPressed === KeyPressed.PlayerDash) {
        if (GameStore.getState().isInputFocused) return;
        removeObjectContextMenuIfPresent();

        // Prevent spamming dash and ensure player can only dash again after the delay
        if (this.dashCooldownActive(GameStore.getState().lastDashTime)) return;

        const intersectionPoint = this.getTerrainIntersection();
        assert(intersectionPoint, "intersectionPoint");

        const dashDirection = new THREE.Vector3()
          .subVectors(intersectionPoint, this.mainPlayer.getPosition())
          .setY(0)
          .normalize();
        // Set up dash properties, cancel any ongoing attack and stop normal movement
        this.mainPlayer.cancelSwordAttack();
        this.mainPlayer.isDashing = true;
        this.mainPlayer.dashDirection = dashDirection;
        this.mainPlayer.dashTimer = PlayerStore.getState().dashDuration;
        this.mainPlayer.isMoving = false;
        this.mainPlayer.targetPosition = null;

        GameStore.update("lastDashTime", Date.now());
        return;
      }
    } catch {} // Silently fail
  }

  private resizeHandler(_event: UIEvent): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.updateProjectionMatrix();
  }

  private mouseMoveHandler(event: MouseEvent): void {
    const positionX = (event.clientX / window.innerWidth) * 2 - 1;
    const positionY = -(event.clientY / window.innerHeight) * 2 + 1;

    const mouseVec = new THREE.Vector2(positionX, positionY);
    // Update global store and expose to window for editor raycasting convenience
    GameStore.update("mouseLocation", mouseVec);
    (window as any).mouseLocation = mouseVec;

    if (!isTargetingMainCanvas(event.target) || !GameStore.getState().debugMode || GameStore.getState().boundaryDisplayMode !== "edit") return;
    const sample = this.terrainManager.sampleFromCamera(mouseVec, this.camera);
    const activeVertex = GameStore.getState().activeBoundaryVertex;
    if (activeVertex !== null && sample) {
      GameStore.update(
        "terrainBoundary",
        GameStore.getState().terrainBoundary.map((point, index) => index === activeVertex ? { x: sample.point.x, y: sample.point.y, z: sample.point.z } : point),
      );
      return;
    }
    GameStore.update(
      "boundaryPreviewPoint",
      sample ? { x: sample.point.x, y: sample.point.y, z: sample.point.z } : null,
    );
  }

  private mouseDownHandler(event: MouseEvent): void {
    if (event.button !== 0 || !isTargetingMainCanvas(event.target)) return;
    if (!GameStore.getState().debugMode || GameStore.getState().boundaryDisplayMode !== "edit") return;

    const sample = this.terrainManager.sampleFromCamera(GameStore.getState().mouseLocation, this.camera);
    if (!sample) return;
    const vertex = this.getNearestBoundaryVertex(sample.point);
    if (vertex === null) return;

    event.preventDefault();
    GameStore.setState({ activeBoundaryVertex: vertex, boundaryPreviewPoint: null });
  }

  private mouseUpHandler(event: MouseEvent): void {
    if (event.button !== 0 || GameStore.getState().activeBoundaryVertex === null) return;
    GameStore.update("activeBoundaryVertex", null);
    this.suppressNextTerrainClick = true;
  }

  private getNearestBoundaryVertex(point: THREE.Vector3): number | null {
    const MAX_VERTEX_PICK_DISTANCE = 0.45;
    let closestIndex: number | null = null;
    let closestDistance = MAX_VERTEX_PICK_DISTANCE;
    GameStore.getState().terrainBoundary.forEach((vertex, index) => {
      const distance = Math.hypot(vertex.x - point.x, vertex.z - point.z);
      if (distance <= closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });
    return closestIndex;
  }

  private getAimPoint(): THREE.Vector3 | null {
    const { mouseLocation } = GameStore.getState();
    const sample = this.terrainManager.sampleFromCamera(mouseLocation, this.camera)?.point;
    if (sample) return sample;

    this.raycaster.setFromCamera(mouseLocation, this.camera);
    this.aimPlane.constant = -this.mainPlayer.getPosition().y;
    return this.raycaster.ray.intersectPlane(this.aimPlane, new THREE.Vector3());
  }

  private getTerrainIntersection(): THREE.Vector3 | null {
    const point = this.terrainManager.sampleFromCamera(GameStore.getState().mouseLocation, this.camera)?.point ?? null;
    return point && this.terrainManager.isPointWithinBoundary(point) ? point : null;
  }

  private getSceneIntersection(): THREE.Intersection | null {
    const mouseLocation = GameStore.getState().mouseLocation;
    this.raycaster.setFromCamera(mouseLocation, this.camera);
    const intersects = this.raycaster.intersectObjects(this.scene.children, true);

    return intersects.find((i) => i.object !== this.terrain && i.object !== this.clickPointer && !this.terrainManager.isTerrainObject(i.object)) ?? null;
  }

  private dashCooldownActive(timestamp: number): boolean {
    return timestamp > Date.now() - PlayerStore.getState().dashCooldown;
  }

  private swordAttackCooldownActive(type: AttackType): boolean {
    const { lastQuickAttackTime, lastSwordAttackTime } = GameStore.getState();
    const { attackCooldown, comboCooldown } = PlayerStore.getState();

    return type === AttackType.QuickSword
      ? lastQuickAttackTime > Date.now() - comboCooldown
      : lastSwordAttackTime > Date.now() - attackCooldown;
  }

  private consumePendingInput(): void {
    if (this.mainPlayer.dead) this.pendingInput = null;
    if (this.mainPlayer.isDashing || !this.pendingInput) return;

    if (this.pendingInput.type === "move") {
      this.startMovement(this.pendingInput.target);
      this.pendingInput = null;
      return;
    }

    if (this.tryStartSwordAttack(this.pendingInput.target, this.pendingInput.attackType)) {
      this.pendingInput = null;
    }
  }

  private startMovement(target: THREE.Vector3): void {
    this.mainPlayer.targetPosition = target.clone();
    this.mainPlayer.isMoving = true;
  }

  private tryStartSwordAttack(target: THREE.Vector3, type: AttackType): boolean {
    const player = this.mainPlayer;
    const attackDirection = new THREE.Vector3()
      .subVectors(target, player.getPosition())
      .setY(0)
      .normalize();

    if (type === AttackType.QuickSword && player.attackType === AttackType.QuickSword) {
      player.queueCombo(attackDirection);
      return true;
    }

    if (player.isAttacking || this.swordAttackCooldownActive(type)) return false;

    if (type === AttackType.QuickSword) {
      player.startCombo(attackDirection);
      return true;
    }

    player.startSwordAttack(attackDirection);
    GameStore.update("lastSwordAttackTime", Date.now());

    return true;
  }

  private showClickPointer(point: THREE.Vector3, normal: THREE.Vector3): void {
    this.disposeClickPointer();

    const geometry = new THREE.CircleGeometry(INPUT_POINTER_RADIUS, INPUT_POINTER_SEGMENTS);
    const material = new THREE.MeshBasicMaterial({
      color: INPUT_POINTER_COLOR,
      opacity: 1,
      transparent: true,
      side: 2,
    });

    this.clickPointer = new THREE.Mesh(geometry, material);
    this.clickPointer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    this.clickPointer.position.copy(point).addScaledVector(normal, INPUT_POINTER_OFFSET);
    this.clickPointerTimer = Math.max(INPUT_POINTER_DURATION, this.mainPlayer.dashTimer + INPUT_POINTER_DURATION);

    this.scene.add(this.clickPointer);
  }

  private disposeClickPointer(): void {
    if (!this.clickPointer) return;

    this.clickPointer.removeFromParent();
    this.clickPointer.geometry.dispose();
    this.clickPointer.material.dispose();
    this.clickPointer = null;
    this.clickPointerTimer = 0;
  }

  private handleClickPointer(delta: number): void {
    if (this.clickPointer) {
      this.clickPointerTimer -= delta;

      if (this.clickPointerTimer <= 0) {
        this.disposeClickPointer();
      } else {
        const opacity = Math.min(1, Math.max(0, this.clickPointerTimer / INPUT_POINTER_DURATION));
        this.clickPointer.material.opacity = opacity;
      }
    }
  }

  private handleObjectEditorLocation(): void {
    try {
      const { objectToPlace, action } = GameStore.getState();
      if (objectToPlace && action === Action.EditorPlacingItem) {
        const intersectionPoint = this.getTerrainIntersection();
        assert(intersectionPoint, "intersectionPoint");

        objectToPlace.mesh.position.copy(intersectionPoint);
        objectToPlace.mesh.position.y = intersectionPoint.y + 0.5;
      }
    } catch {} // Silently fail
    return;
  }
}
