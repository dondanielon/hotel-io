export enum Action {
  Default = "",
  EditorPlacingItem = "editor-placing-item",
}

export enum CollisionLayer {
  TERRAIN = 1,
  PLAYER = 2,
  ENEMY = 4,
  PROJECTILE = 8,
  WALLS = 16,
  ABILITIES = 32,
}

export enum CollisionShape2D {
  CIRCLE = "circle",
  BOX = "box",
  LINE = "line",
}

export enum GameAnimationAction {
  TPose = "tpose",
  Walk = "walk",
  Run = "run",
  Dash = "dash",
  SwordAttack = "sword-attack",
  Idle = "idle",
  Crouch = "crouch",
  InwardSlashAngle = "inward-slash-angle",
  OutwardSlash = "outward-slash",
}

export enum ParticleShape {
  Disc = "disc",
  Ring = "ring",
  Soft = "soft",
  Spark = "spark",
}

export enum ParticleStyle {
  Dust = "dust",
  Glow = "glow",
  Puff = "puff",
  Spark = "spark",
}

export enum KeyPressed {
  PlayerDash = "w",
  PlayerQuickAttack = "e",
  PlayerRunToggle = " ",
  PlayerSwordAttack = "q",
  Console = "`",
}

export enum AttackType {
  QuickSword = "quick-sword",
  Sword = "sword",
}

export enum WeaponSkin {
  BasicSword = "basic-sword",
}
