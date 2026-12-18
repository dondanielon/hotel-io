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

export type CameraToneMapping = "none" | "linear" | "reinhard" | "cineon" | "aces" | "agx" | "neutral";

export interface CameraSettings {
  autoRotateSpeed: number;
  collisionEnabled: boolean;
  collisionPadding: number;
  distance: number;
  distanceMax: number;
  distanceMin: number;
  exposure: number;
  far: number;
  fogFar: number;
  fogNear: number;
  followLag: number;
  fov: number;
  near: number;
  orbitSensitivity: number;
  pitch: number;
  pitchMax: number;
  pitchMin: number;
  pixelRatio: number;
  roll: number;
  rotationLag: number;
  shakeAmplitude: number;
  shakeDuration: number;
  shakeFrequency: number;
  shoulderOffset: number;
  targetHeight: number;
  toneMapping: CameraToneMapping;
  yaw: number;
  zoom: number;
  zoomSensitivity: number;
}

export interface PlayerSettings {
  animationFade: number;
  animationSpeed: number;
  attackCooldown: number;
  attackFade: number;
  attackRelease: number;
  attackRotationSpeed: number;
  attackSpeed: number;
  comboCooldown: number;
  comboCrescentWidth: number;
  comboRelease1: number;
  comboRelease2: number;
  comboRelease3: number;
  comboSpeed: number;
  comboSpeed1: number;
  comboSpeed2: number;
  comboSpeed3: number;
  comboWakeExtension: number;
  comboWakeLifetime: number;
  comboWakeParticleSize: number;
  comboWakeParticles: number;
  comboWakeSpeed: number;
  dashCooldown: number;
  dashDuration: number;
  dashFade: number;
  dashRotationSpeed: number;
  dashSpeed: number;
  gripOffsetX: number;
  gripOffsetY: number;
  gripOffsetZ: number;
  gripRotationX: number;
  gripRotationY: number;
  gripRotationZ: number;
  impactCount: number;
  impactLifetime: number;
  impactSize: number;
  impactSpeed: number;
  rotationSpeed: number;
  runSpeed: number;
  saberBaseWidth: number;
  saberColor: number;
  saberCoreWidth: number;
  saberGlow: number;
  saberGlowIntensity: number;
  saberHiltScale: number;
  saberLength: number;
  saberTipLength: number;
  saberTipWidth: number;
  scale: number;
  slashArc: number;
  slashColor: number;
  slashCoreColor: number;
  slashDust: number;
  slashGrow: number;
  slashHeight: number;
  slashLifetime: number;
  slashRadius: number;
  slashSpawnForward: number;
  slashSpawnHeight: number;
  slashSparks: number;
  slashSpeed: number;
  slashTilt: number;
  slashUseSaberColor: boolean;
  slashWidth: number;
  trailLifetime: number;
  trailRate: number;
  walkSpeed: number;
}

export interface GameState {
  action: Action;
  camera: THREE.PerspectiveCamera | null;
  dashTargetPosition: THREE.Vector3 | null;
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
    combo: number;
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
