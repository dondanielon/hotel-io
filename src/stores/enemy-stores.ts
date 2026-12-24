import { ENEMY_TYPES } from "@config/enemy";
import { EnemyType } from "@root/types/enums";
import { groupControls, SettingsStore } from "@core/settings";

const ENEMY_CONTROLS = {
  count: { group: "Body", label: "Count", min: 0, max: 10, step: 1 },
  scale: { group: "Body", label: "Scale", min: 0.3, max: 4, step: 0.05 },
  radius: { group: "Body", label: "Hitbox radius", min: 0.05, max: 1.5, step: 0.01 },
  health: { group: "Body", label: "Max health", min: 10, max: 5000, step: 10 },
  poise: { group: "Body", label: "Damage to stagger", min: 1, max: 1000, step: 1 },
  staggerTime: { group: "Body", label: "Stagger time (s)", min: 0, max: 3, step: 0.05 },
  knockbackTaken: { group: "Body", label: "Knockback taken (×)", min: 0, max: 5, step: 0.05 },
  respawn: { group: "Body", label: "Respawn (s)", min: 2.5, max: 60, step: 0.5 },

  walkSpeed: { group: "Movement", label: "Patrol speed", min: 0, max: 6, step: 0.05 },
  runSpeed: { group: "Movement", label: "Chase speed", min: 0, max: 8, step: 0.05 },
  strafeSpeed: { group: "Movement", label: "Circling speed", min: 0, max: 6, step: 0.05 },
  orbitDistance: { group: "Movement", label: "Circling distance (m)", min: 0.5, max: 8, step: 0.1 },
  acceleration: { group: "Movement", label: "Acceleration", min: 0.5, max: 40, step: 0.5 },
  turnSpeed: { group: "Movement", label: "Turn speed", min: 0.5, max: 40, step: 0.5 },

  sightRange: { group: "Senses", label: "Sight range (m)", min: 0, max: 30, step: 0.5 },
  sightAngle: { group: "Senses", label: "Sight angle (°)", min: 10, max: 360, step: 5 },
  hearRange: { group: "Senses", label: "Hearing range (m)", min: 0, max: 20, step: 0.5 },
  reactionTime: { group: "Senses", label: "Reaction time (s)", min: 0, max: 3, step: 0.05 },
  leashRange: { group: "Senses", label: "Max distance from home (m)", min: 2, max: 60, step: 0.5 },

  attackDamage: { group: "Attack", label: "Damage", min: 0, max: 500, step: 1 },
  attackRange: { group: "Attack", label: "Range (m)", min: 0.1, max: 6, step: 0.05 },
  attackArc: { group: "Attack", label: "Arc (°, 360 = slam)", min: 10, max: 360, step: 5 },
  attackLunge: { group: "Attack", label: "Lunge distance (m)", min: 0, max: 6, step: 0.05 },
  attackChain: { group: "Attack", label: "Hits in a row", min: 1, max: 6, step: 1 },
  attackWindup: { group: "Attack", label: "Wind-up (s)", min: 0.05, max: 3, step: 0.05 },
  attackTracking: { group: "Attack", label: "Aims during wind-up", min: 0, max: 1, step: 0.05 },
  attackStrike: { group: "Attack", label: "Strike time (s)", min: 0.05, max: 1, step: 0.01 },
  attackRecover: { group: "Attack", label: "Recovery (s)", min: 0, max: 4, step: 0.05 },
  attackCooldown: { group: "Attack", label: "Cooldown (s)", min: 0, max: 10, step: 0.1 },
  attackKnockback: { group: "Attack", label: "Knockback", min: 0, max: 15, step: 0.1 },

  dodgeChance: { group: "Dodge", label: "Chance", min: 0, max: 1, step: 0.05 },
  dodgeReaction: { group: "Dodge", label: "Reaction (s)", min: 0, max: 1, step: 0.01 },
  dodgeDistance: { group: "Dodge", label: "Distance (m)", min: 0, max: 4, step: 0.05 },
  dodgeTime: { group: "Dodge", label: "Duration (s)", min: 0.05, max: 1, step: 0.01 },
  dodgeCooldown: { group: "Dodge", label: "Cooldown (s)", min: 0, max: 15, step: 0.1 },

  retreatHealth: { group: "Retreat", label: "Below health ratio", min: 0, max: 1, step: 0.05 },
  retreatTime: { group: "Retreat", label: "Duration (s)", min: 0, max: 10, step: 0.1 },
};

export type EnemySettings = Record<keyof typeof ENEMY_CONTROLS, number>;

const groups = groupControls<EnemySettings>(ENEMY_CONTROLS);

export const EnemyStores = Object.fromEntries(
  Object.values(EnemyType).map((type) => [
    type,
    new SettingsStore<EnemySettings>(`debug-enemy-settings-${type}`, ENEMY_TYPES[type].settings, groups),
  ]),
) as Record<EnemyType, SettingsStore<EnemySettings>>;
