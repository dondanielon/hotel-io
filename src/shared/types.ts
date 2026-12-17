import * as THREE from "three/webgpu";
import { Action } from "@shared/enums";
import { GameObject } from "@root/objects/game-object";

export interface PlayerAnimations {
  idle: THREE.AnimationAction;
  run: THREE.AnimationAction;
  tpose: THREE.AnimationAction;
  walk: THREE.AnimationAction;
  // dash: THREE.AnimationAction;
  // swordAttack: THREE.AnimationAction;
}

export interface ConsoleState {
  history: string[];
}

export type BoundaryDisplayMode = "hidden" | "view" | "edit";

export interface TerrainBoundaryPoint {
  x: number;
  y: number;
  z: number;
}

export interface GameState {
  action: Action;
  camera: THREE.PerspectiveCamera | null;
  dashTargetPosition: THREE.Vector3 | null;
  gameMode: "sandbox" | "multiplayer" | null;
  isInputFocused: boolean;
  lastDashTime: number;
  lastSwordAttackTime: number;
  mainPlayerId: string;
  activeBoundaryVertex: number | null;
  terrainBoundary: TerrainBoundaryPoint[];
  boundaryDisplayMode: BoundaryDisplayMode;
  boundaryPreviewPoint: TerrainBoundaryPoint | null;
  debugMode: boolean;
  debugCameraOrbitEnabled: boolean;
  mappedPlayers: Record<string, number>;
  mouseLocation: THREE.Vector2;
  objectToPlace: GameObject | null;
  renderer: THREE.WebGPURenderer | null;
  scene: THREE.Scene | null;
  targetPosition: THREE.Vector3 | null;
  wireframeMesh: THREE.Group | null;
}

export interface DebugState {
  fps: number;
  frame: number;
  render: {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
  };
  player: {
    animation: string;
    attacking: boolean;
    dashing: boolean;
    moving: boolean;
    position: [number, number, number];
    running: boolean;
  } | null;
  world: {
    action: string;
    gameMode: string;
    inputFocused: boolean;
    placingObject: boolean;
    players: number;
  };
  activity: {
    particles: number;
    emitters: number;
    slashes: number;
  };
}

export type Nullable<T> = T | null;
