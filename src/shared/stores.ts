import * as THREE from "three/webgpu";
import { StoreManager } from "@managers/store-manager";
import { DebugState, GameState } from "@shared/types";
import { ConsoleState } from "@shared/types";
import { Action } from "@shared/enums";

export const GameStore = new StoreManager<GameState>({
  action: Action.Default,
  activeBoundaryVertex: null,
  boundaryDisplayMode: "hidden",
  boundaryPreviewPoint: null,
  camera: null,
  dashTargetPosition: null,
  debugMode: false,
  debugCameraOrbitEnabled: false,
  gameMode: null,
  isInputFocused: false,
  lastDashTime: 0,
  lastSwordAttackTime: 0,
  mainPlayerId: "",
  terrainBoundary: [],
  mappedPlayers: {},
  mouseLocation: new THREE.Vector2(-1, 1), // top left corner
  objectToPlace: null,
  renderer: null,
  scene: null,
  targetPosition: null,
  wireframeMesh: null,
});

export const ConsoleStore = new StoreManager<ConsoleState>({
  history: [],
});

export const DebugStore = new StoreManager<DebugState>(
  {
    fps: 0,
    frame: 0,
    render: { calls: 0, triangles: 0, geometries: 0, textures: 0 },
    player: null,
    world: {
      action: "default",
      gameMode: "unknown",
      inputFocused: false,
      placingObject: false,
      players: 0,
    },
    activity: { particles: 0, emitters: 0, slashes: 0 },
  },
  false,
);
