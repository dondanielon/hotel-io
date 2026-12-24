import * as THREE from "three/webgpu";
import { StoreManager } from "@core/store-manager";
import { Action } from "@root/types/enums";
import type { ConsoleState, GameState } from "@root/types/game";

export const GameStore = new StoreManager<GameState>({
  action: Action.Default,
  activeBoundaryVertex: null,
  boundaryDisplayMode: "hidden",
  boundaryPreviewPoint: null,
  camera: null,
  debugMode: false,
  debugCameraOrbitEnabled: false,
  gameMode: null,
  isInputFocused: false,
  lastDashTime: 0,
  lastQuickAttackTime: 0,
  lastSwordAttackTime: 0,
  mainPlayerId: "",
  terrainBoundary: [],
  mouseLocation: new THREE.Vector2(-1, 1), // top left corner
  objectToPlace: null,
  renderer: null,
  scene: null,
});

export const ConsoleStore = new StoreManager<ConsoleState>({
  history: [],
});
