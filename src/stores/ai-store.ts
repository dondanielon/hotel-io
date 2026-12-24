import { defineSettings, SettingsOf } from "@core/settings";

export const AIStore = defineSettings("debug-ai-settings", {
  enabled: { value: true, group: "Global", label: "AI enabled" },
  showStates: { value: false, group: "Global", label: "Show AI state over enemies" },
  healthMultiplier: { value: 1, group: "Global", label: "Health (×)", min: 0.1, max: 5, step: 0.05 },
  damageMultiplier: { value: 1, group: "Global", label: "Damage (×)", min: 0, max: 5, step: 0.05 },
  speedMultiplier: { value: 1, group: "Global", label: "Move speed (×)", min: 0, max: 3, step: 0.05 },
  regenRate: { value: 0.15, group: "Global", label: "Regen out of combat (max HP/s)", min: 0, max: 2, step: 0.01 },

  attackerLimit: { value: 2, group: "Group tactics", label: "Simultaneous attackers", min: 0, max: 10, step: 1 },
  attackInterval: {
    value: 0.55,
    group: "Group tactics",
    label: "Time between attackers (s)",
    min: 0,
    max: 5,
    step: 0.05,
  },
  attackPatience: { value: 3.5, group: "Group tactics", label: "Give up turn after (s)", min: 0.5, max: 10, step: 0.1 },
  flankWeight: { value: 1.5, group: "Group tactics", label: "Prefer attackers behind you", min: 0, max: 5, step: 0.1 },
  punishWeight: { value: 1.2, group: "Group tactics", label: "Punish your attacks", min: 0, max: 5, step: 0.1 },
  prediction: { value: 0.65, group: "Group tactics", label: "Movement prediction", min: 0, max: 1.5, step: 0.05 },
  separation: { value: 0.7, group: "Group tactics", label: "Spacing between allies (m)", min: 0, max: 3, step: 0.05 },

  alertRadius: { value: 6, group: "Awareness", label: "Ally call radius (m)", min: 0, max: 30, step: 0.5 },
  sneakFactor: { value: 0.45, group: "Awareness", label: "Hearing when you walk (×)", min: 0, max: 1, step: 0.05 },
  playerMemory: { value: 1.2, group: "Awareness", label: "Tracks you unseen for (s)", min: 0.3, max: 10, step: 0.1 },
  searchTime: { value: 6, group: "Awareness", label: "Search time (s)", min: 0, max: 30, step: 0.5 },
  searchRadius: { value: 2.5, group: "Awareness", label: "Search radius (m)", min: 0.5, max: 10, step: 0.1 },

  spawnX: { value: -4, group: "Spawn & patrol", label: "Spawn X", min: -20, max: 20, step: 0.5 },
  spawnZ: { value: 0, group: "Spawn & patrol", label: "Spawn Z", min: -16, max: 16, step: 0.5 },
  spawnRadius: { value: 3.5, group: "Spawn & patrol", label: "Spawn radius (m)", min: 0, max: 15, step: 0.5 },
  patrolRadius: { value: 2.5, group: "Spawn & patrol", label: "Patrol radius (m)", min: 0, max: 10, step: 0.1 },
  patrolPause: { value: 2, group: "Spawn & patrol", label: "Patrol pause (s)", min: 0, max: 10, step: 0.1 },

  telegraphs: { value: true, group: "Attack warning", label: "Show on ground" },
  telegraphColor: { value: 0xff3b2e, group: "Attack warning", label: "Color", color: true },
  telegraphOpacity: { value: 1, group: "Attack warning", label: "Opacity", min: 0, max: 1.5, step: 0.05 },
});

export type AISettings = SettingsOf<typeof AIStore>;
