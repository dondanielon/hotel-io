import * as THREE from "three/webgpu";
import { Action } from "@shared/enums";
import { GameObject } from "@root/objects/game-object";

export interface AISettings {
  alertRadius: number;
  attackInterval: number;
  attackPatience: number;
  attackerLimit: number;
  damageMultiplier: number;
  enabled: boolean;
  flankWeight: number;
  healthMultiplier: number;
  patrolPause: number;
  patrolRadius: number;
  playerMemory: number;
  prediction: number;
  punishWeight: number;
  regenRate: number;
  searchRadius: number;
  searchTime: number;
  separation: number;
  showStates: boolean;
  sneakFactor: number;
  spawnRadius: number;
  spawnX: number;
  spawnZ: number;
  speedMultiplier: number;
  telegraphColor: number;
  telegraphOpacity: number;
  telegraphs: boolean;
}

export interface EnemySettings {
  acceleration: number;
  attackArc: number;
  attackChain: number;
  attackCooldown: number;
  attackDamage: number;
  attackKnockback: number;
  attackLunge: number;
  attackRange: number;
  attackRecover: number;
  attackStrike: number;
  attackTracking: number;
  attackWindup: number;
  count: number;
  dodgeChance: number;
  dodgeCooldown: number;
  dodgeDistance: number;
  dodgeReaction: number;
  dodgeTime: number;
  health: number;
  hearRange: number;
  knockbackTaken: number;
  leashRange: number;
  orbitDistance: number;
  poise: number;
  radius: number;
  reactionTime: number;
  respawn: number;
  retreatHealth: number;
  retreatTime: number;
  runSpeed: number;
  scale: number;
  sightAngle: number;
  sightRange: number;
  staggerTime: number;
  strafeSpeed: number;
  turnSpeed: number;
  walkSpeed: number;
}

export interface EnemyDefinition {
  label: string;
  model: string;
  settings: EnemySettings;
}

export interface EnemyStats {
  alive: number;
  attacking: number;
  engaged: number;
  staggered: number;
  states: string;
  total: number;
}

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
  dashDust: number;
  dashEmbers: number;
  dashFireColor: number;
  dashFireIntensity: number;
  dashFireRate: number;
  dashFireSize: number;
  dashDuration: number;
  dashFade: number;
  dashGhostColor: number;
  dashGhostSpacing: number;
  dashGhostLifetime: number;
  dashGhostOpacity: number;
  dashRotationSpeed: number;
  dashSmoke: number;
  dashSpeed: number;
  dashStreaks: number;
  gripOffsetX: number;
  gripOffsetY: number;
  gripOffsetZ: number;
  gripRotationX: number;
  gripRotationY: number;
  gripRotationZ: number;
  healthMax: number;
  healthRegenDelay: number;
  healthRegenRate: number;
  hurtDashImmune: boolean;
  hurtImmunity: number;
  hurtKnockback: number;
  hurtShake: number;
  impactCount: number;
  impactLifetime: number;
  impactSize: number;
  impactSpeed: number;
  pathArrowCount: number;
  pathArrowSpeed: number;
  pathArrows: number;
  pathColor: number;
  pathEdge: number;
  pathFill: number;
  pathOpacity: number;
  pathUseSlashColor: boolean;
  respawnDelay: number;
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
  slashColor: number;
  slashCoreColor: number;
  slashDust: number;
  slashHitWidth: number;
  slashLaunch: number;
  slashRange: number;
  slashSparks: number;
  slashSpeed: number;
  slashTelegraph: boolean;
  slashUseSaberColor: boolean;
  slashWaveHeight: number;
  slashWaveLength: number;
  trailLifetime: number;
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
    dead: boolean;
    health: number;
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
  combat: CombatStats;
  enemies: EnemyStats;
}

export interface CombatStats {
  dps: number;
  dummies: number;
  hits: number;
  lastHit: number;
  taken: number;
  total: number;
}

export interface CombatSettings {
  comboDamage1: number;
  comboDamage2: number;
  comboDamage3: number;
  crescentDamage: number;
  crescentHits: boolean;
  critChance: number;
  critMultiplier: number;
  damageNumbers: boolean;
  damageVariance: number;
  dashDamage: number;
  dummyCount: number;
  dummyFlash: number;
  dummyFlashColor: number;
  dummyHealth: number;
  dummyRadius: number;
  dummyRegenDelay: number;
  dummyRegenRate: number;
  dummyRespawn: number;
  dummyScale: number;
  dummyWobble: number;
  healthBarWidth: number;
  healthBars: boolean;
  hitShake: number;
  hitSparks: number;
  meleeArc: number;
  meleeRange: number;
  showHitboxes: boolean;
  slashDamage: number;
}

export type Nullable<T> = T | null;
