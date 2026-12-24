import * as THREE from "three/webgpu";
import { EnemyType, GameAnimationAction, ParticleShape, ParticleStyle } from "@shared/enums";
import { AISettings, EnemyDefinition } from "@shared/types";

export const AI_DEFAULTS: AISettings = {
  alertRadius: 6,
  attackInterval: 0.55,
  attackPatience: 3.5,
  attackerLimit: 2,
  damageMultiplier: 1,
  enabled: true,
  flankWeight: 1.5,
  healthMultiplier: 1,
  patrolPause: 2,
  patrolRadius: 2.5,
  playerMemory: 1.2,
  prediction: 0.65,
  punishWeight: 1.2,
  regenRate: 0.15,
  searchRadius: 2.5,
  searchTime: 6,
  separation: 0.7,
  showStates: false,
  sneakFactor: 0.45,
  spawnRadius: 3.5,
  spawnX: -4,
  spawnZ: 0,
  speedMultiplier: 1,
  telegraphColor: 0xff3b2e,
  telegraphOpacity: 1,
  telegraphs: true,
};
export const AI_PERCEPTION_INTERVAL = 0.12;
export const AI_SETTINGS_STORAGE_KEY = "debug-ai-settings";
export const AI_SIGHT_HEIGHT = 0.75;
export const AI_SIGHT_SAMPLES = 5;
export const CAMERA_ASPECT_RATIO = window.innerWidth / window.innerHeight;
export const CAMERA_AUTO_ROTATE_SPEED = 0;
export const CAMERA_COLLISION_ENABLED = true;
export const CAMERA_COLLISION_PADDING = 0.3;
export const CAMERA_DISTANCE = 12.5;
export const CAMERA_DISTANCE_MAX = 40;
export const CAMERA_DISTANCE_MIN = 3;
export const CAMERA_FAR_VIEW = 1000;
export const CAMERA_FOLLOW_LAG = 0;
export const CAMERA_FOV = 30;
export const CAMERA_NEAR_VIEW = 0.1;
export const CAMERA_ORBIT_SENSITIVITY = 1;
export const CAMERA_PITCH = 26;
export const CAMERA_PITCH_MAX = 85;
export const CAMERA_PITCH_MIN = 5;
export const CAMERA_ROLL = 0;
export const CAMERA_ROTATION_LAG = 0;
export const CAMERA_SETTINGS_STORAGE_KEY = "debug-camera-settings";
export const CAMERA_SHAKE_AMPLITUDE = 0.25;
export const CAMERA_SHAKE_DURATION = 0.4;
export const CAMERA_SHAKE_EVENT = "camera-shake";
export const CAMERA_SHAKE_FREQUENCY = 18;
export const CAMERA_SHOULDER_OFFSET = 0;
export const CAMERA_TARGET_HEIGHT = 0.5;
export const CAMERA_YAW = 26.5;
export const CAMERA_ZOOM = 1;
export const CAMERA_ZOOM_SENSITIVITY = 1;
export const COLLISION_RADIUS_PLAYER = 0.25;
export const COLLISION_RADIUS_S_ENEMY = 0.4;
export const COLLISION_RADIUS_M_ENEMY = 0.65;
export const COLLISION_RADIUS_L_ENEMY = 0.9;
export const COLLISION_RADIUS_PROJECTILE = 0.25;
export const COLLISION_MELEE_RANGE = 1.5;
export const COLLISION_ABILITY_RANGE_SHORT = 4;
export const COLLISION_ABILITY_RANGE_MEDIUM = 8;
export const COLLISION_ABILITY_RANGE_LONG = 12;
export const COLLISION_ABILITY_RANGE_ULTRA = 16;
export const COLLISION_ABILITY_DAMAGE_S_ENEMY = 10;
export const COLLISION_ABILITY_DAMAGE_M_ENEMY = 20;
export const COLLISION_ABILITY_DAMAGE_L_ENEMY = 30;
export const COLLISION_ABILITY_DAMAGE_ULTRA = 40;
export const COLLISION_PROJECTILE_SPEED = 20;
export const COLLISION_WORLD_BOUNDS_MIN_X = -5;
export const COLLISION_WORLD_BOUNDS_MAX_X = 5;
export const COLLISION_WORLD_BOUNDS_MIN_Z = -5;
export const COLLISION_WORLD_BOUNDS_MAX_Z = 5;

export const COMBAT_ARM_DROP = THREE.MathUtils.degToRad(72);
export const COMBAT_COMBO_DAMAGE = [18, 22, 34] as const;
export const COMBAT_CRESCENT_ACTIVE = 0.75;
export const COMBAT_CRESCENT_DAMAGE = 1;
export const COMBAT_CRESCENT_SAMPLES = 9;
export const COMBAT_CRIT_CHANCE = 0.1;
export const COMBAT_CRIT_MULTIPLIER = 1.75;
export const COMBAT_DAMAGE_NUMBER_LIFETIME = 0.9;
export const COMBAT_DAMAGE_NUMBER_RISE = 46;
export const COMBAT_DAMAGE_VARIANCE = 0.1;
export const COMBAT_DASH_DAMAGE = 10;
export const COMBAT_DPS_WINDOW = 5;
export const COMBAT_DUMMY_COUNT = 3;
export const COMBAT_DUMMY_FALL_ANGLE = 1.35;
export const COMBAT_DUMMY_FLASH = 1.2;
export const COMBAT_DUMMY_FLASH_COLOR = 0xffffff;
export const COMBAT_DUMMY_FLASH_TIME = 0.14;
export const COMBAT_DUMMY_HEALTH = 600;
export const COMBAT_DUMMY_LAYOUT_CENTER = [3, 7.5] as const;
export const COMBAT_DUMMY_LAYOUT_SPACING = 2.6;
export const COMBAT_DUMMY_MODEL = "/models/characters/red_bot.glb";
export const COMBAT_DUMMY_RADIUS = 0.2;
export const COMBAT_DUMMY_REGEN_DELAY = 4;
export const COMBAT_DUMMY_REGEN_RATE = 0.5;
export const COMBAT_DUMMY_RESPAWN = 2.5;
export const COMBAT_DUMMY_SCALE = 1;
export const COMBAT_DUMMY_SPRING_DAMPING = 7;
export const COMBAT_DUMMY_SPRING_STIFFNESS = 80;
export const COMBAT_DUMMY_WOBBLE = 1.6;
export const COMBAT_HEALTH_BAR_CHIP_DELAY = 0.35;
export const COMBAT_HEALTH_BAR_CHIP_SPEED = 0.9;
export const COMBAT_HEALTH_BAR_OFFSET = 0.3;
export const COMBAT_HEALTH_BAR_TICK = 100;
export const COMBAT_HEALTH_BAR_WIDTH = 84;
export const COMBAT_HIT_SHAKE = 0.12;
export const COMBAT_HIT_SPARKS = 14;
export const COMBAT_MELEE_ARC = 160;
export const COMBAT_MELEE_HIT_PROGRESS = 0.35;
export const COMBAT_MELEE_RANGE = 0.95;
export const COMBAT_RESET_EVENT = "combat-reset";
export const COMBAT_SETTINGS_STORAGE_KEY = "debug-combat-settings";
export const COMBAT_SLASH_DAMAGE = 60;
export const ENEMY_BODY_SINK_DELAY = 1.4;
export const ENEMY_BODY_SINK_TIME = 0.8;
export const ENEMY_CHAIN_WINDUP = 0.6;
export const ENEMY_CHARGE_COLOR = 0xff3010;
export const ENEMY_IMPACT_PROGRESS = 0.6;
export const ENEMY_KNOCKBACK_DAMPING = 7;
export const ENEMY_KNOCKBACK_SPEED = 1.8;
export const ENEMY_POISE_RECOVERY = 0.4;
export const ENEMY_PUSH_SPEED = 5;
export const ENEMY_RESET_EVENT = "enemy-reset";
export const ENEMY_SETTINGS_STORAGE_KEY = "debug-enemy-settings";
export const ENEMY_TELEGRAPH_LIFT = 0.09;
export const ENEMY_TELEGRAPH_RINGS = 6;
export const ENEMY_TELEGRAPH_SAMPLES = 9;
export const ENEMY_TELEGRAPH_SEGMENTS = 48;
export const ENEMY_TYPES: Record<EnemyType, EnemyDefinition> = {
  [EnemyType.Scout]: {
    label: "Scout",
    model: "/models/characters/red_bot.glb",
    settings: {
      acceleration: 12,
      attackArc: 60,
      attackChain: 1,
      attackCooldown: 1.6,
      attackDamage: 18,
      attackKnockback: 1.5,
      attackLunge: 1,
      attackRange: 0.45,
      attackRecover: 0.45,
      attackStrike: 0.16,
      attackTracking: 0.55,
      attackWindup: 0.45,
      count: 2,
      dodgeChance: 0.6,
      dodgeCooldown: 2.5,
      dodgeDistance: 1.2,
      dodgeReaction: 0.16,
      dodgeTime: 0.22,
      health: 140,
      hearRange: 4,
      knockbackTaken: 1.3,
      leashRange: 15,
      orbitDistance: 2.2,
      poise: 15,
      radius: 0.17,
      reactionTime: 0.3,
      respawn: 8,
      retreatHealth: 0.35,
      retreatTime: 2.2,
      runSpeed: 2.2,
      scale: 0.75,
      sightAngle: 130,
      sightRange: 7.5,
      staggerTime: 0.4,
      strafeSpeed: 1.3,
      turnSpeed: 14,
      walkSpeed: 0.8,
    },
  },
  [EnemyType.Soldier]: {
    label: "Soldier",
    model: "/models/characters/red_bot.glb",
    settings: {
      acceleration: 9,
      attackArc: 95,
      attackChain: 2,
      attackCooldown: 2,
      attackDamage: 30,
      attackKnockback: 2.2,
      attackLunge: 0.45,
      attackRange: 0.8,
      attackRecover: 0.65,
      attackStrike: 0.16,
      attackTracking: 0.6,
      attackWindup: 0.6,
      count: 2,
      dodgeChance: 0.35,
      dodgeCooldown: 4,
      dodgeDistance: 1,
      dodgeReaction: 0.22,
      dodgeTime: 0.26,
      health: 300,
      hearRange: 3.5,
      knockbackTaken: 1,
      leashRange: 15,
      orbitDistance: 2.6,
      poise: 45,
      radius: 0.2,
      reactionTime: 0.45,
      respawn: 10,
      retreatHealth: 0.2,
      retreatTime: 1.8,
      runSpeed: 1.8,
      scale: 1,
      sightAngle: 115,
      sightRange: 8,
      staggerTime: 0.45,
      strafeSpeed: 0.9,
      turnSpeed: 10,
      walkSpeed: 0.7,
    },
  },
  [EnemyType.Brute]: {
    label: "Brute",
    model: "/models/characters/red_bot.glb",
    settings: {
      acceleration: 5,
      attackArc: 360,
      attackChain: 1,
      attackCooldown: 3,
      attackDamage: 75,
      attackKnockback: 5,
      attackLunge: 0,
      attackRange: 1.6,
      attackRecover: 1.1,
      attackStrike: 0.18,
      attackTracking: 0.5,
      attackWindup: 1,
      count: 1,
      dodgeChance: 0,
      dodgeCooldown: 6,
      dodgeDistance: 0.8,
      dodgeReaction: 0.3,
      dodgeTime: 0.3,
      health: 800,
      hearRange: 3.5,
      knockbackTaken: 0.25,
      leashRange: 15,
      orbitDistance: 3,
      poise: 160,
      radius: 0.34,
      reactionTime: 0.6,
      respawn: 14,
      retreatHealth: 0,
      retreatTime: 0,
      runSpeed: 1.3,
      scale: 1.6,
      sightAngle: 110,
      sightRange: 8,
      staggerTime: 0.6,
      strafeSpeed: 0.5,
      turnSpeed: 5,
      walkSpeed: 0.5,
    },
  },
};
export const INPUT_POINTER_COLOR = 0x00ff00;
export const INPUT_POINTER_DURATION = 1;
export const INPUT_POINTER_OFFSET = 0.05;
export const INPUT_POINTER_RADIUS = 0.075;
export const INPUT_POINTER_SEGMENTS = 15;
export const DASH_DUST = 14;
export const DASH_GHOST_COLOR = 0x4feea9;
export const DASH_GHOST_LIFETIME = 0.28;
export const DASH_GHOST_OPACITY = 0.7;
export const DASH_GHOST_POOL = 10;
export const DASH_GHOST_SPACING = 0.3;
export const DASH_EMBERS = 45;
export const DASH_FIRE_COLOR = 0xff4a12;
export const DASH_FIRE_CORE_COLOR = 0xfff1a6;
export const DASH_FIRE_FEET = [["RightFoot", "RightToeBase"], ["LeftFoot", "LeftToeBase"]];
export const DASH_FIRE_INTENSITY = 1;
export const DASH_FIRE_LENGTH = 0.45;
export const DASH_FIRE_MID_COLOR = 0xff9a2e;
export const DASH_FIRE_RADIUS = 0.09;
export const DASH_FIRE_RATE = 160;
export const DASH_FIRE_RISE = 0.45;
export const DASH_FIRE_SIZE = 1;
export const DASH_SMOKE = 18;
export const DASH_SMOKE_COLORS = [0x4d4844, 0x6b6560];
export const DASH_STREAKS = 90;
export const GROUND_WAVE_ACROSS_SAMPLES = 5;
export const GROUND_WAVE_CREST = 0.65;
export const GROUND_WAVE_SEGMENTS_ACROSS = 16;
export const GROUND_WAVE_SEGMENTS_ALONG = 14;
export const ISLAND_BEACH_WIDTH = 4.5;
export const ISLAND_BOUNDARY_HEIGHT = 0.15;
export const ISLAND_BOUNDARY_INSET = 0.2;
export const ISLAND_BOUNDARY_POINTS = 120;
export const ISLAND_CHUNKS = 6;
export const ISLAND_COLORS = {
  grassDark: 0x4f8f33,
  grassLight: 0x86b844,
  grassWarm: 0xa9b850,
  moss: 0x6f9a3a,
  rockDark: 0x77706a,
  rockLight: 0xb4aca0,
  sand: 0xecdcb0,
  sandDeep: 0xc9b98c,
  sandWet: 0xd2c08f,
};
export const ISLAND_GRASS_DENSITY = 16;
export const ISLAND_GRASS_HEIGHT_MAX = 0.55;
export const ISLAND_GRASS_HEIGHT_MIN = 0.25;
export const ISLAND_GRASS_WIND_STRENGTH = 0.14;
export const ISLAND_HILL_HEIGHT = 2.2;
export const ISLAND_RADIUS_X = 20;
export const ISLAND_RADIUS_Z = 16;
export const ISLAND_SEA_DEPTH = 8;
export const ISLAND_SEA_SHELF = 20;
export const ISLAND_SEED = 1337;
export const ISLAND_SEGMENTS = 180;
export const ISLAND_SIZE = 90;
export const LIGHT_AMBIENT_COLOR = 0xfff1e0;
export const LIGHT_AMBIENT_INTENSITY = 0.3;
export const LIGHT_HEMISPHERE_GROUND_COLOR = 0xc9a87c;
export const LIGHT_HEMISPHERE_INTENSITY = 0.45;
export const LIGHT_HEMISPHERE_SKY_COLOR = 0xe3efff;
export const LIGHT_SUN_COLOR = 0xffeed2;
export const LIGHT_SUN_DIRECTION = new THREE.Vector3(-0.6, 1, 0.45).normalize();
export const LIGHT_SUN_DISTANCE = 120;
export const LIGHT_SUN_INTENSITY = 2.6;
export const TERRAIN_RAY_DISTANCE = 1000;
export const OCEAN_DEEP_COLOR = 0x1d5d96;
export const OCEAN_FOAM_COLOR = 0xffffff;
export const OCEAN_FOAM_DEPTH = 0.3;
export const OCEAN_MID_COLOR = 0x2496b8;
export const OCEAN_RADIUS = 700;
export const OCEAN_RADIAL_SEGMENTS = 256;
export const OCEAN_SHALLOW_COLOR = 0x3fd3c6;
export const OCEAN_SHALLOW_OPACITY = 0.6;
export const OCEAN_SPECULAR_POWER = 180;
export const OCEAN_WAVES = [
  { amplitude: 0.12, direction: [1, 0.4] as [number, number], speed: 1.2, wavelength: 14 },
  { amplitude: 0.06, direction: [-0.45, 1] as [number, number], speed: 1, wavelength: 9.3 },
  { amplitude: 0.035, direction: [0.7, -1] as [number, number], speed: 0.9, wavelength: 5.7 },
  { amplitude: 0.018, direction: [-1, -0.35] as [number, number], speed: 0.8, wavelength: 3.1 },
];
export const RENDER_EXPOSURE = 1;
export const RENDER_TONE_MAPPING = "neutral";
export const SABER_BASE_WIDTH = 2;
export const SABER_BLADE_LENGTH = 0.6;
export const SABER_COLOR = 0x4feea9;
export const SABER_CORE_WIDTH = 1;
export const SABER_CRESCENT_SAMPLES = 9;
export const SABER_FIST_CURL = [1, 1.25, 0.7];
export const SABER_GLOW = 1.2;
export const SABER_GLOW_INTENSITY = 2.5;
export const SABER_GRIP_OFFSET = new THREE.Vector3(0, 0.055, -0.015);
export const SABER_GRIP_ROTATION = new THREE.Euler(0, 0, Math.PI / 2);
export const SABER_HILT_SCALE = 1;
export const SABER_IGNITE_TIME = 0.07;
export const SABER_RETRACT_DELAY = 0.7;
export const SABER_TIP_LENGTH = 0;
export const SABER_TIP_WIDTH = 1;
export const SABER_TRAIL_LIFETIME = 0.02;
export const SABER_TRAIL_SAMPLES = 64;
export const SCENE_BACKGROUND_COLOR = 0xcfe6f2;
export const SCENE_FOG_COLOR = 0xcfe6f2;
export const SCENE_FOG_FAR = 650;
export const SCENE_FOG_NEAR = 140;
export const SHADOW_AREA_RADIUS = 80;
export const SHADOW_BIAS = -0.0005;
export const SHADOW_CAMERA_FAR = 300;
export const SHADOW_CAMERA_NEAR = 1;
export const SHADOW_MAP_SIZE = 4096;
export const SHADOW_NORMAL_BIAS = 0.02;
export const PARTICLE_DEFAULTS = {
  count: 12,
  drag: 1.5,
  gravity: -4,
  lifetime: 0.6,
  lifetimeVariance: 0.3,
  opacity: 1,
  radius: 0,
  size: 0.2,
  sizeVariance: 0.35,
  speed: 3,
  speedVariance: 0.4,
  spin: 3,
  spread: Math.PI / 5,
  upwardBias: 0.2,
};
export const PARTICLE_STYLES: Record<
  ParticleStyle,
  { blending: THREE.Blending; capacity: number; inked: boolean; renderOrder: number; shape: ParticleShape }
> = {
  [ParticleStyle.Dust]: {
    blending: THREE.NormalBlending,
    capacity: 512,
    inked: false,
    renderOrder: 5,
    shape: ParticleShape.Soft,
  },
  [ParticleStyle.Glow]: {
    blending: THREE.AdditiveBlending,
    capacity: 512,
    inked: false,
    renderOrder: 7,
    shape: ParticleShape.Soft,
  },
  [ParticleStyle.Puff]: {
    blending: THREE.NormalBlending,
    capacity: 512,
    inked: true,
    renderOrder: 6,
    shape: ParticleShape.Disc,
  },
  [ParticleStyle.Spark]: {
    blending: THREE.AdditiveBlending,
    capacity: 1024,
    inked: false,
    renderOrder: 8,
    shape: ParticleShape.Spark,
  },
};
export const PLAYER_ANIMATION_CLIP_ALIASES: Record<string, GameAnimationAction> = {};
export const PLAYER_ANIMATION_FADE_DURATION = 0.2;
export const PLAYER_ANIMATION_SPEED = 1;
export const PLAYER_ATTACK_ANIMATION_FADE = 0.06;
export const PLAYER_ATTACK_DELAY = 1300;
export const PLAYER_ATTACK_DURATION = 1.167;
export const PLAYER_ATTACK_ROTATION_SPEED = 18;
export const PLAYER_ATTACK_SPEED = 1.5;
export const PLAYER_COMBO_COOLDOWN = 450;
export const PLAYER_COMBO_CRESCENT_WIDTH = 0.22;
export const PLAYER_COMBO_HIT_SPEEDS = [5.95, 3, 2];
export const PLAYER_COMBO_HITS = [GameAnimationAction.InwardSlashAngle, GameAnimationAction.OutwardSlash, GameAnimationAction.SwordAttack];
export const PLAYER_COMBO_RELEASES = [1.9, 0.8, 0.7];
export const PLAYER_COMBO_SPEED = 1;
export const PLAYER_COMBO_WAKE_EXTENSION = 1;
export const PLAYER_COMBO_WAKE_LIFETIME = 0.25;
export const PLAYER_COMBO_WAKE_PARTICLE_SIZE = 0.06;
export const PLAYER_COMBO_WAKE_PARTICLES = 140;
export const PLAYER_COMBO_WAKE_SPEED = 4;
export const PLAYER_ATTACK_CRESCENT_WINDOWS: Partial<Record<GameAnimationAction, Array<[number, number]>>> = {
  [GameAnimationAction.InwardSlashAngle]: [[1.25, 1.46]],
  [GameAnimationAction.OutwardSlash]: [[0.48, 0.64]],
  [GameAnimationAction.SwordAttack]: [[0.5, 0.74]],
};
export const PLAYER_ATTACK_TRAIL_WINDOWS: Partial<Record<GameAnimationAction, Array<[number, number]>>> = {
  [GameAnimationAction.InwardSlashAngle]: [[0.35, 0.85], [1.25, 1.48]],
  [GameAnimationAction.OutwardSlash]: [[0.45, 0.66]],
  [GameAnimationAction.SwordAttack]: [[0.45, 0.8]],
};
export const PLAYER_DASH_ANIMATION_FADE = 0.05;
export const PLAYER_DASH_DELAY = 600;
export const PLAYER_DASH_DURATION = 0.25;
export const PLAYER_DASH_ROTATION_SPEED = 20;
export const PLAYER_DASH_SPEED = 10;
export const PLAYER_HEALTH = 500;
export const PLAYER_HEALTH_REGEN_DELAY = 6;
export const PLAYER_HEALTH_REGEN_RATE = 0.08;
export const PLAYER_HURT_COLOR = 0xff4a3d;
export const PLAYER_HURT_DASH_IMMUNE = true;
export const PLAYER_HURT_IMMUNITY = 0.15;
export const PLAYER_HURT_KNOCKBACK = 1;
export const PLAYER_HURT_SHAKE = 0.35;
export const PLAYER_KNOCKBACK_DAMPING = 8;
export const PLAYER_RESPAWN_DELAY = 2.5;
export const PLAYER_ROTATION_SPEED = 10;
export const PLAYER_MIXAMO_ANIMATIONS: Partial<Record<GameAnimationAction, string>> = {
  [GameAnimationAction.InwardSlashAngle]: "/models/animations/inward-slash-angle.fbx",
  [GameAnimationAction.OutwardSlash]: "/models/animations/outward-slash.fbx",
};
export const PLAYER_RESPAWN_EVENT = "player-respawn";
export const PLAYER_RUN_SPEED = 2.5;
export const PLAYER_SANDBOX_INITIAL_POSITION_X = 3;
export const PLAYER_SANDBOX_INITIAL_POSITION_Y = 0;
export const PLAYER_SANDBOX_INITIAL_POSITION_Z = 12;
export const PLAYER_SCALE = 1;
export const PLAYER_SETTINGS_STORAGE_KEY = "debug-player-settings";
export const PLAYER_SPEED = 1.1;
export const PATH_ARROW_COUNT = 9;
export const PATH_ARROW_SPEED = 1.6;
export const PATH_ARROWS = 0.35;
export const PATH_COLOR = 0xffffff;
export const PATH_EDGE = 0.2;
export const PATH_FILL = 0.12;
export const PATH_OPACITY = 1;
export const PATH_USE_SLASH_COLOR = true;
export const SLASH_COLOR = 0xbfe9ff;
export const SLASH_CORE_COLOR = 0xffffff;
export const SKILLSHOT_SPAWN_FORWARD = 0.5;
export const SKILLSHOT_TELEGRAPH_LIFT = 0.04;
export const SKILLSHOT_TELEGRAPH_SEGMENTS = 48;
export const SLASH_DUST_LAND_COLORS = [0xe9dcbc, 0xd8cba6];
export const SLASH_DUST_RATE = 70;
export const SLASH_DUST_WATER_COLORS = [0xffffff, 0xd9f4ff];
export const SLASH_HIT_WIDTH = 0.7;
export const SLASH_LAUNCH = 0.58;
export const SLASH_RADIAL_SEGMENTS = 48;
export const SLASH_RANGE = 9;
export const SLASH_SPARK_RATE = 60;
export const SLASH_SPEED = 14;
export const SLASH_TELEGRAPH = true;
export const SLASH_USE_SABER_COLOR = true;
export const SLASH_WAVE_HEIGHT = 0.6;
export const SLASH_WAVE_LENGTH = 1.2;
export const SLASH_WATER_LEVEL = 0;
export const PARTICLE_FADE_IN = 0.12;
export const PARTICLE_INK_COLOR = 0x14121c;
export const PARTICLE_INK_WIDTH = 0.07;
export const SLASH_IMPACT_COUNT = 61;
export const SLASH_IMPACT_LIFETIME = 0.2;
export const SLASH_IMPACT_SIZE = 0.08;
export const SLASH_IMPACT_SPEED = 10.5;
export const SKY_HORIZON_COLOR = 0xcfe6f2;
export const SKY_RADIUS = 800;
export const SKY_SUN_GLOW_COLOR = 0xfff3d6;
export const SKY_ZENITH_COLOR = 0x4f97d8;
export const SETTING_SANDBOX_MAIN_CANVAS_ID = "sandbox-main";
export const TERRAIN_DEFAULT_SANDBOX_SHAPE_POINTS = [
  new THREE.Vector2(0, 0),
  new THREE.Vector2(40, 0),
  new THREE.Vector2(40, 40),
  new THREE.Vector2(0, 40),
  new THREE.Vector2(0, 0),
];
export const TOON_BAND_SOFTNESS = 0.12;
export const TOON_GRADIENT_RESOLUTION = 64;
export const TOON_RESCAN_INTERVAL = 0.5;
export const TOON_RIM_COLOR = 0xfff4e2;
export const TOON_RIM_POWER = 4;
export const TOON_RIM_STRENGTH = 0.2;
export const TOON_SHADE_STEPS = 3;
export const TOON_SHADOW_TINT = 0.55;
export const TOON_SKIP_LAYER = 5;
export const UI_BOTTOM_RIGHT_TAG_NAME = "bottom-right";
export const UI_CHAT_BAR_TAG_NAME = "chat-bar";
export const UI_CONSOLE_TAG_NAME = "cx-console";
export const UI_DEBUG_PANEL_TAG_NAME = "cx-debug-panel";
export const UI_CONTRACTS_PANEL_TAG_NAME = "contracts-panel";
export const UI_EXAMINE_POPUP_TAG_NAME = "examine-popup";
export const UI_FRIENDS_PANEL_TAG_NAME = "friends-panel";
export const UI_INVENTORY_PANEL_TAG_NAME = "inventory-panel";
export const UI_LEFT_NAV_TAG_NAME = "left-nav";
export const UI_OBJECT_CONTEXT_MENU_TAG_NAME = "object-context-menu";
export const UI_ROOMS_PANEL_TAG_NAME = "rooms-panel";
export const UI_STORE_PANEL_TAG_NAME = "store-panel";
export const UI_TOP_MENU_TAG_NAME = "top-menu";
export const UI_RUNTIME_HUD_TAG_NAME = "runtime-hud";
export const WEAPON_GRIP_OFFSET = new THREE.Vector3(0, 0.06, 0);
export const WEAPON_GRIP_ROTATION = new THREE.Euler(0, 0, 0);
export const WEAPON_GRIP_SCALE = 1;
export const WEAPON_HAND_BONE_NAME = "RightHand";
export const WEAPON_MODELS_PATH = "/models/weapons/";
export const WATER_CREST_FOAM_THRESHOLD = 0.93;
export const WATER_DEEP_COLOR = 0x0e4f73;
export const WATER_DEPTH_FADE = 1.6;
export const WATER_FOAM_COLOR = 0xf4fdff;
export const WATER_FOAM_RIPPLE = 0.06;
export const WATER_FOAM_RIPPLE_FREQUENCY = 5.5;
export const WATER_FOAM_RIPPLE_SPEED = 1.8;
export const WATER_FOAM_WIDTH = 0.22;
export const WATER_FRESNEL_EDGE = 0.55;
export const WATER_FRESNEL_POWER = 3;
export const WATER_FRESNEL_STRENGTH = 0.45;
export const WATER_HIGHLIGHT_COLOR = 0x9fe8ff;
export const WATER_MATERIAL_NAMES = ["water_surf"];
export const WATER_MAX_SUBDIVISIONS = 3;
export const WATER_OPACITY = 0.86;
export const WATER_SHADE_STEPS = 2;
export const WATER_SHADOW_TINT = 0.7;
export const WATER_SHALLOW_COLOR = 0x3fc4d8;
export const WATER_SPECULAR_EDGE = 0.72;
export const WATER_SPECULAR_POWER = 48;
export const WATER_TARGET_EDGE = 0.35;
export const WATER_TIME_SCALE = 1;
export const WATER_WAVES = [
  { amplitude: 0.082, direction: [1, 0.35] as [number, number], speed: 0.75, steepness: 0.55, wavelength: 2.6 },
  { amplitude: 0.048, direction: [-0.6, 1] as [number, number], speed: 1.1, steepness: 0.5, wavelength: 1.6 },
  { amplitude: 0.028, direction: [0.35, -1] as [number, number], speed: 1.55, steepness: 0.45, wavelength: 1 },
];
