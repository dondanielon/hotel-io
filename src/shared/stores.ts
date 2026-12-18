import * as THREE from "three/webgpu";
import { StoreManager } from "@managers/store-manager";
import { CameraSettings, DebugState, GameState, PlayerSettings } from "@shared/types";
import { ConsoleState } from "@shared/types";
import { Action } from "@shared/enums";

import {
  CAMERA_AUTO_ROTATE_SPEED,
  CAMERA_COLLISION_ENABLED,
  CAMERA_COLLISION_PADDING,
  CAMERA_DISTANCE,
  CAMERA_DISTANCE_MAX,
  CAMERA_DISTANCE_MIN,
  CAMERA_FAR_VIEW,
  CAMERA_FOLLOW_LAG,
  CAMERA_FOV,
  CAMERA_NEAR_VIEW,
  CAMERA_ORBIT_SENSITIVITY,
  CAMERA_PITCH,
  CAMERA_PITCH_MAX,
  CAMERA_PITCH_MIN,
  CAMERA_ROLL,
  CAMERA_ROTATION_LAG,
  CAMERA_SETTINGS_STORAGE_KEY,
  CAMERA_SHAKE_AMPLITUDE,
  CAMERA_SHAKE_DURATION,
  CAMERA_SHAKE_FREQUENCY,
  CAMERA_SHOULDER_OFFSET,
  CAMERA_TARGET_HEIGHT,
  CAMERA_YAW,
  CAMERA_ZOOM,
  CAMERA_ZOOM_SENSITIVITY,
  PLAYER_ANIMATION_FADE_DURATION,
  PLAYER_ANIMATION_SPEED,
  PLAYER_ATTACK_ANIMATION_FADE,
  PLAYER_ATTACK_DELAY,
  PLAYER_ATTACK_RELEASE,
  PLAYER_ATTACK_ROTATION_SPEED,
  PLAYER_ATTACK_SPEED,
  PLAYER_COMBO_COOLDOWN,
  PLAYER_COMBO_HIT_SPEEDS,
  PLAYER_COMBO_RELEASES,
  PLAYER_COMBO_SLASH_LIFETIME,
  PLAYER_COMBO_SLASH_SPEED,
  PLAYER_COMBO_SPEED,
  PLAYER_COMBO_TILTS,
  PLAYER_DASH_ANIMATION_FADE,
  PLAYER_DASH_DELAY,
  PLAYER_DASH_DURATION,
  PLAYER_DASH_ROTATION_SPEED,
  PLAYER_DASH_SPEED,
  PLAYER_ROTATION_SPEED,
  PLAYER_RUN_SPEED,
  PLAYER_SCALE,
  PLAYER_SETTINGS_STORAGE_KEY,
  PLAYER_SPEED,
  RENDER_EXPOSURE,
  RENDER_TONE_MAPPING,
  SABER_BASE_WIDTH,
  SABER_BLADE_LENGTH,
  SABER_COLOR,
  SABER_CORE_WIDTH,
  SABER_GLOW,
  SABER_GLOW_INTENSITY,
  SABER_GRIP_OFFSET,
  SABER_GRIP_ROTATION,
  SABER_HILT_SCALE,
  SABER_TIP_LENGTH,
  SABER_TIP_WIDTH,
  SABER_TRAIL_LIFETIME,
  SCENE_FOG_FAR,
  SCENE_FOG_NEAR,
  SLASH_ARC,
  SLASH_COLOR,
  SLASH_CORE_COLOR,
  SLASH_GROW,
  SLASH_HEIGHT,
  SLASH_IMPACT_COUNT,
  SLASH_IMPACT_LIFETIME,
  SLASH_IMPACT_SIZE,
  SLASH_IMPACT_SPEED,
  SLASH_LIFETIME,
  SLASH_RADIUS,
  SLASH_SPAWN_FORWARD,
  SLASH_SPAWN_HEIGHT,
  SLASH_SPEED,
  SLASH_TILT,
  SLASH_TRAIL_RATE,
} from "@shared/constants";

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  autoRotateSpeed: CAMERA_AUTO_ROTATE_SPEED,
  collisionEnabled: CAMERA_COLLISION_ENABLED,
  collisionPadding: CAMERA_COLLISION_PADDING,
  distance: CAMERA_DISTANCE,
  distanceMax: CAMERA_DISTANCE_MAX,
  distanceMin: CAMERA_DISTANCE_MIN,
  exposure: RENDER_EXPOSURE,
  far: CAMERA_FAR_VIEW,
  fogFar: SCENE_FOG_FAR,
  fogNear: SCENE_FOG_NEAR,
  followLag: CAMERA_FOLLOW_LAG,
  fov: CAMERA_FOV,
  near: CAMERA_NEAR_VIEW,
  orbitSensitivity: CAMERA_ORBIT_SENSITIVITY,
  pitch: CAMERA_PITCH,
  pitchMax: CAMERA_PITCH_MAX,
  pitchMin: CAMERA_PITCH_MIN,
  pixelRatio: window.devicePixelRatio || 1,
  roll: CAMERA_ROLL,
  rotationLag: CAMERA_ROTATION_LAG,
  shakeAmplitude: CAMERA_SHAKE_AMPLITUDE,
  shakeDuration: CAMERA_SHAKE_DURATION,
  shakeFrequency: CAMERA_SHAKE_FREQUENCY,
  shoulderOffset: CAMERA_SHOULDER_OFFSET,
  targetHeight: CAMERA_TARGET_HEIGHT,
  toneMapping: RENDER_TONE_MAPPING,
  yaw: CAMERA_YAW,
  zoom: CAMERA_ZOOM,
  zoomSensitivity: CAMERA_ZOOM_SENSITIVITY,
};

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
  animationFade: PLAYER_ANIMATION_FADE_DURATION,
  animationSpeed: PLAYER_ANIMATION_SPEED,
  attackCooldown: PLAYER_ATTACK_DELAY,
  attackFade: PLAYER_ATTACK_ANIMATION_FADE,
  attackRelease: PLAYER_ATTACK_RELEASE,
  attackRotationSpeed: PLAYER_ATTACK_ROTATION_SPEED,
  attackSpeed: PLAYER_ATTACK_SPEED,
  comboCooldown: PLAYER_COMBO_COOLDOWN,
  comboRelease1: PLAYER_COMBO_RELEASES[0],
  comboRelease2: PLAYER_COMBO_RELEASES[1],
  comboRelease3: PLAYER_COMBO_RELEASES[2],
  comboSlashLifetime: PLAYER_COMBO_SLASH_LIFETIME,
  comboSlashSpeed: PLAYER_COMBO_SLASH_SPEED,
  comboSpeed: PLAYER_COMBO_SPEED,
  comboSpeed1: PLAYER_COMBO_HIT_SPEEDS[0],
  comboSpeed2: PLAYER_COMBO_HIT_SPEEDS[1],
  comboSpeed3: PLAYER_COMBO_HIT_SPEEDS[2],
  comboTilt1: PLAYER_COMBO_TILTS[0],
  comboTilt2: PLAYER_COMBO_TILTS[1],
  comboTilt3: PLAYER_COMBO_TILTS[2],
  dashCooldown: PLAYER_DASH_DELAY,
  dashDuration: PLAYER_DASH_DURATION,
  dashFade: PLAYER_DASH_ANIMATION_FADE,
  dashRotationSpeed: PLAYER_DASH_ROTATION_SPEED,
  dashSpeed: PLAYER_DASH_SPEED,
  gripOffsetX: SABER_GRIP_OFFSET.x,
  gripOffsetY: SABER_GRIP_OFFSET.y,
  gripOffsetZ: SABER_GRIP_OFFSET.z,
  gripRotationX: THREE.MathUtils.radToDeg(SABER_GRIP_ROTATION.x),
  gripRotationY: THREE.MathUtils.radToDeg(SABER_GRIP_ROTATION.y),
  gripRotationZ: THREE.MathUtils.radToDeg(SABER_GRIP_ROTATION.z),
  impactCount: SLASH_IMPACT_COUNT,
  impactLifetime: SLASH_IMPACT_LIFETIME,
  impactSize: SLASH_IMPACT_SIZE,
  impactSpeed: SLASH_IMPACT_SPEED,
  rotationSpeed: PLAYER_ROTATION_SPEED,
  runSpeed: PLAYER_RUN_SPEED,
  saberBaseWidth: SABER_BASE_WIDTH,
  saberColor: SABER_COLOR,
  saberCoreWidth: SABER_CORE_WIDTH,
  saberGlow: SABER_GLOW,
  saberGlowIntensity: SABER_GLOW_INTENSITY,
  saberHiltScale: SABER_HILT_SCALE,
  saberLength: SABER_BLADE_LENGTH,
  saberTipLength: SABER_TIP_LENGTH,
  saberTipWidth: SABER_TIP_WIDTH,
  scale: PLAYER_SCALE,
  slashArc: THREE.MathUtils.radToDeg(SLASH_ARC),
  slashColor: SLASH_COLOR,
  slashCoreColor: SLASH_CORE_COLOR,
  slashGrow: SLASH_GROW,
  slashHeight: SLASH_HEIGHT,
  slashLifetime: SLASH_LIFETIME,
  slashRadius: SLASH_RADIUS,
  slashSpawnForward: SLASH_SPAWN_FORWARD,
  slashSpawnHeight: SLASH_SPAWN_HEIGHT,
  slashSpeed: SLASH_SPEED,
  slashTilt: THREE.MathUtils.radToDeg(SLASH_TILT),
  trailLifetime: SABER_TRAIL_LIFETIME,
  trailRate: SLASH_TRAIL_RATE,
  walkSpeed: PLAYER_SPEED,
};

function loadSettings<T extends object>(key: string, defaults: T): T {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(defaults).map(([name, value]) => [name, typeof stored[name] === typeof value ? stored[name] : value]),
    ) as T;
  } catch {
    return { ...defaults };
  }
}

function persistSettings<T extends object>(store: StoreManager<T>, key: string, defaults: T): StoreManager<T> {
  store.subscribe((state) => {
    try {
      const changed = Object.entries(state).filter(([name, value]) => value !== defaults[name as keyof T]);
      if (changed.length === 0) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(Object.fromEntries(changed)));
    } catch {}
  });
  return store;
}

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
  lastQuickAttackTime: 0,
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

export const CameraStore = persistSettings(
  new StoreManager<CameraSettings>(loadSettings(CAMERA_SETTINGS_STORAGE_KEY, DEFAULT_CAMERA_SETTINGS)),
  CAMERA_SETTINGS_STORAGE_KEY,
  DEFAULT_CAMERA_SETTINGS,
);

export const PlayerStore = persistSettings(
  new StoreManager<PlayerSettings>(loadSettings(PLAYER_SETTINGS_STORAGE_KEY, DEFAULT_PLAYER_SETTINGS)),
  PLAYER_SETTINGS_STORAGE_KEY,
  DEFAULT_PLAYER_SETTINGS,
);
