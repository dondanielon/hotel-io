import { GameAnimationAction } from "@root/types/enums";

export const COLLISION_RADIUS_PLAYER = 0.25;
export const PLAYER_ANIMATION_CLIP_ALIASES: Record<string, GameAnimationAction> = {};
export const PLAYER_ATTACK_CRESCENT_WINDOWS: Partial<Record<GameAnimationAction, Array<[number, number]>>> = {
  [GameAnimationAction.InwardSlashAngle]: [[1.25, 1.46]],
  [GameAnimationAction.OutwardSlash]: [[0.48, 0.64]],
  [GameAnimationAction.SwordAttack]: [[0.5, 0.74]],
};
export const PLAYER_ATTACK_DURATION = 1.167;
export const PLAYER_ATTACK_TRAIL_WINDOWS: Partial<Record<GameAnimationAction, Array<[number, number]>>> = {
  [GameAnimationAction.InwardSlashAngle]: [[0.35, 0.85], [1.25, 1.48]],
  [GameAnimationAction.OutwardSlash]: [[0.45, 0.66]],
  [GameAnimationAction.SwordAttack]: [[0.45, 0.8]],
};
export const PLAYER_COMBO_HITS = [GameAnimationAction.InwardSlashAngle, GameAnimationAction.OutwardSlash, GameAnimationAction.SwordAttack];
export const PLAYER_HURT_COLOR = 0xff4a3d;
export const PLAYER_KNOCKBACK_DAMPING = 8;
export const PLAYER_MIXAMO_ANIMATIONS: Partial<Record<GameAnimationAction, string>> = {
  [GameAnimationAction.InwardSlashAngle]: "/models/animations/inward-slash-angle.fbx",
  [GameAnimationAction.OutwardSlash]: "/models/animations/outward-slash.fbx",
};
export const PLAYER_RESPAWN_EVENT = "player-respawn";
export const PLAYER_SANDBOX_INITIAL_POSITION_X = 3;
export const PLAYER_SANDBOX_INITIAL_POSITION_Y = 0;
export const PLAYER_SANDBOX_INITIAL_POSITION_Z = 12;
