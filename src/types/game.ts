import * as THREE from "three/webgpu";
import { Action } from "@root/types/enums";
import type { BoundaryDisplayMode, TerrainBoundaryPoint } from "@root/types/terrain";
import type { GameObject } from "@entities/game-object";

export interface ConsoleState {
  history: string[];
}

export interface GameState {
  action: Action;
  camera: THREE.PerspectiveCamera | null;
  gameMode: "sandbox" | "multiplayer" | null;
  isInputFocused: boolean;
  lastDashTime: number;
  lastQuickAttackTime: number;
  lastSwordAttackTime: number;
  mainPlayerId: string;
  activeBoundaryVertex: number | null;
  terrainBoundary: TerrainBoundaryPoint[];
  boundaryDisplayMode: BoundaryDisplayMode;
  boundaryPreviewPoint: TerrainBoundaryPoint | null;
  debugMode: boolean;
  debugCameraOrbitEnabled: boolean;
  mouseLocation: THREE.Vector2;
  objectToPlace: GameObject | null;
  renderer: THREE.WebGPURenderer | null;
  scene: THREE.Scene | null;
}
