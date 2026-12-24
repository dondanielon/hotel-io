import type { CombatStats } from "@root/types/combat";
import type { EnemyStats } from "@root/types/enemy";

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
