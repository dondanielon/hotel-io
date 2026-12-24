import * as THREE from "three/webgpu";
import type { Enemy } from "@entities/enemy";

export interface CombatStats {
  dps: number;
  dummies: number;
  hits: number;
  lastHit: number;
  taken: number;
  total: number;
}

export type BodyShape = { health: number; radius: number; scale: number };

export type EnemyStrike = {
  arc: number;
  damage: number;
  direction: THREE.Vector3;
  knockback: number;
  origin: THREE.Vector3;
  owner: Enemy;
  range: number;
};

export type SaberSwing = { roots: THREE.Vector3[]; tips: THREE.Vector3[] };
