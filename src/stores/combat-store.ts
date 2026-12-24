import { defineSettings, SettingsOf } from "@core/settings";

export const CombatStore = defineSettings("debug-combat-settings", {
  comboDamage1: { value: 18, group: "Damage", label: "Combo hit 1 (E)", min: 0, max: 300, step: 1 },
  comboDamage2: { value: 22, group: "Damage", label: "Combo hit 2 (E)", min: 0, max: 300, step: 1 },
  comboDamage3: { value: 34, group: "Damage", label: "Combo hit 3 (E)", min: 0, max: 300, step: 1 },
  slashDamage: { value: 60, group: "Damage", label: "Wave (Q)", min: 0, max: 600, step: 1 },
  dashDamage: { value: 10, group: "Damage", label: "Dash (W)", min: 0, max: 300, step: 1 },
  damageVariance: { value: 0.1, group: "Damage", label: "Variance", min: 0, max: 0.5, step: 0.01 },
  critChance: { value: 0.1, group: "Damage", label: "Crit chance", min: 0, max: 1, step: 0.01 },
  critMultiplier: { value: 1.75, group: "Damage", label: "Crit multiplier", min: 1, max: 4, step: 0.05 },

  meleeRange: { value: 0.95, group: "Melee hitbox (E)", label: "Range", min: 0.2, max: 3, step: 0.05 },
  meleeArc: { value: 160, group: "Melee hitbox (E)", label: "Arc (°)", min: 20, max: 360, step: 5 },
  crescentHits: { value: true, group: "Melee hitbox (E)", label: "Moon deals damage" },
  crescentDamage: { value: 1, group: "Melee hitbox (E)", label: "Moon damage (× hit)", min: 0, max: 3, step: 0.05 },

  dummyCount: { value: 3, group: "Training dummies", label: "Count", min: 0, max: 8, step: 1 },
  dummyHealth: { value: 600, group: "Training dummies", label: "Max health", min: 50, max: 5000, step: 50 },
  dummyRegenDelay: { value: 4, group: "Training dummies", label: "Regen delay (s)", min: 0, max: 15, step: 0.5 },
  dummyRegenRate: { value: 0.5, group: "Training dummies", label: "Regen (max HP/s)", min: 0, max: 5, step: 0.05 },
  dummyRespawn: { value: 2.5, group: "Training dummies", label: "Respawn (s)", min: 0.5, max: 10, step: 0.5 },
  dummyScale: { value: 1, group: "Training dummies", label: "Scale", min: 0.5, max: 2, step: 0.05 },
  dummyRadius: { value: 0.2, group: "Training dummies", label: "Hitbox radius", min: 0.05, max: 0.8, step: 0.01 },

  dummyWobble: { value: 1.6, group: "Hit feedback", label: "Wobble", min: 0, max: 5, step: 0.05 },
  dummyFlash: { value: 1.2, group: "Hit feedback", label: "Flash intensity", min: 0, max: 4, step: 0.05 },
  dummyFlashColor: { value: 0xffffff, group: "Hit feedback", label: "Flash color", color: true },
  hitSparks: { value: 14, group: "Hit feedback", label: "Sparks", min: 0, max: 60, step: 1 },
  hitShake: { value: 0.12, group: "Hit feedback", label: "Camera shake", min: 0, max: 1, step: 0.01 },

  healthBars: { value: true, group: "HUD", label: "Health bars" },
  healthBarWidth: { value: 84, group: "HUD", label: "Bar width (px)", min: 40, max: 200, step: 2 },
  damageNumbers: { value: true, group: "HUD", label: "Damage numbers" },
  showHitboxes: { value: false, group: "HUD", label: "Show hitboxes" },
});

export type CombatSettings = SettingsOf<typeof CombatStore>;
