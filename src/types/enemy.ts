import type { EnemySettings } from "@stores/enemy-stores";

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
