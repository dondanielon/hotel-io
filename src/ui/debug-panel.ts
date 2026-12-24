import * as THREE from "three/webgpu";
import { StoreManager } from "@managers/store-manager";
import { CameraStore, CombatStore, DEFAULT_CAMERA_SETTINGS, DEFAULT_COMBAT_SETTINGS, DEFAULT_PLAYER_SETTINGS, DebugStore, GameStore, PlayerStore } from "@shared/stores";
import { BoundaryDisplayMode, CameraSettings, CombatSettings, DebugState, PlayerSettings, TerrainBoundaryPoint } from "@shared/types";
import { handleActiveInput, setDebugMode } from "@shared/utils";
import { CAMERA_SHAKE_EVENT, COMBAT_RESET_EVENT, PLAYER_RESPAWN_EVENT } from "@shared/constants";
import { SettingsEditor, SettingsGroup } from "@ui/settings-editor";

type DebugTab = "status" | "camera" | "player" | "combat" | "terrain";

type AnySettings = CameraSettings | PlayerSettings | CombatSettings;

const CAMERA_GROUPS: SettingsGroup<CameraSettings>[] = [
  {
    title: "Lens",
    fields: [
      { key: "fov", label: "Field of view (°)", max: 120, min: 10, step: 1, type: "range" },
      { key: "zoom", label: "Zoom", max: 4, min: 0.25, step: 0.05, type: "range" },
      { key: "roll", label: "Roll / dutch (°)", max: 45, min: -45, step: 0.5, type: "range" },
      { key: "near", label: "Near clip", max: 5, min: 0.01, step: 0.01, type: "range" },
      { key: "far", label: "Far clip", max: 3000, min: 50, step: 10, type: "range" },
    ],
  },
  {
    title: "Rig",
    fields: [
      { key: "distance", label: "Distance", max: 80, min: 1, step: 0.1, type: "range" },
      { key: "pitch", label: "Pitch (°)", max: 89, min: -30, step: 0.5, type: "range" },
      { key: "yaw", label: "Yaw (°)", max: 180, min: -180, step: 0.5, type: "range" },
      { key: "targetHeight", label: "Target height", max: 4, min: -1, step: 0.05, type: "range" },
      { key: "shoulderOffset", label: "Shoulder offset", max: 4, min: -4, step: 0.05, type: "range" },
    ],
  },
  {
    title: "Limits",
    fields: [
      { key: "distanceMin", label: "Min distance", max: 40, min: 0.5, step: 0.1, type: "range" },
      { key: "distanceMax", label: "Max distance", max: 200, min: 2, step: 0.5, type: "range" },
      { key: "pitchMin", label: "Min pitch (°)", max: 89, min: -89, step: 0.5, type: "range" },
      { key: "pitchMax", label: "Max pitch (°)", max: 89, min: -89, step: 0.5, type: "range" },
    ],
  },
  {
    title: "Motion",
    fields: [
      { key: "followLag", label: "Follow lag (s)", max: 1, min: 0, step: 0.01, type: "range" },
      { key: "rotationLag", label: "Rotation lag (s)", max: 1, min: 0, step: 0.01, type: "range" },
      { key: "autoRotateSpeed", label: "Auto rotate (°/s)", max: 90, min: -90, step: 1, type: "range" },
      { key: "orbitSensitivity", label: "Orbit sensitivity", max: 5, min: 0.1, step: 0.1, type: "range" },
      { key: "zoomSensitivity", label: "Zoom sensitivity", max: 5, min: 0.1, step: 0.1, type: "range" },
    ],
  },
  {
    title: "Collision",
    fields: [
      { key: "collisionEnabled", label: "Avoid terrain", type: "toggle" },
      { key: "collisionPadding", label: "Padding", max: 2, min: 0, step: 0.05, type: "range" },
    ],
  },
  {
    title: "Shake",
    fields: [
      { key: "shakeAmplitude", label: "Amplitude", max: 2, min: 0, step: 0.01, type: "range" },
      { key: "shakeFrequency", label: "Frequency (Hz)", max: 40, min: 1, step: 0.5, type: "range" },
      { key: "shakeDuration", label: "Duration (s)", max: 3, min: 0.05, step: 0.05, type: "range" },
    ],
  },
  {
    title: "Render",
    fields: [
      { key: "toneMapping", label: "Tone mapping", options: ["neutral", "aces", "agx", "reinhard", "cineon", "linear", "none"], type: "select" },
      { key: "exposure", label: "Exposure", max: 3, min: 0, step: 0.01, type: "range" },
      { key: "pixelRatio", label: "Pixel ratio", max: 3, min: 0.25, step: 0.05, type: "range" },
      { key: "fogNear", label: "Fog near", max: 1500, min: 0, step: 5, type: "range" },
      { key: "fogFar", label: "Fog far", max: 3000, min: 10, step: 10, type: "range" },
    ],
  },
];

const PLAYER_GROUPS: SettingsGroup<PlayerSettings>[] = [
  {
    title: "Movement",
    fields: [
      { key: "walkSpeed", label: "Walk speed", max: 10, min: 0, step: 0.05, type: "range" },
      { key: "runSpeed", label: "Run speed", max: 20, min: 0, step: 0.05, type: "range" },
      { key: "rotationSpeed", label: "Turn speed", max: 40, min: 0, step: 0.5, type: "range" },
      { key: "scale", label: "Scale", max: 3, min: 0.25, step: 0.05, type: "range" },
    ],
  },
  {
    title: "Animation",
    fields: [
      { key: "animationSpeed", label: "Playback speed", max: 3, min: 0, step: 0.05, type: "range" },
      { key: "animationFade", label: "Blend time (s)", max: 1, min: 0, step: 0.01, type: "range" },
    ],
  },
  {
    title: "Dash (W)",
    fields: [
      { key: "dashSpeed", label: "Speed", max: 30, min: 0, step: 0.1, type: "range" },
      { key: "dashDuration", label: "Duration (s)", max: 2, min: 0.05, step: 0.01, type: "range" },
      { key: "dashCooldown", label: "Cooldown (ms)", max: 5000, min: 0, step: 50, type: "range" },
      { key: "dashRotationSpeed", label: "Turn speed", max: 60, min: 0, step: 0.5, type: "range" },
      { key: "dashFade", label: "Blend time (s)", max: 0.5, min: 0, step: 0.01, type: "range" },
    ],
  },
  {
    title: "Dash trail (W)",
    fields: [
      { key: "dashGhostColor", label: "Dash color", type: "color" },
      { key: "dashGhostOpacity", label: "Afterimage opacity", max: 1.5, min: 0, step: 0.05, type: "range" },
      { key: "dashGhostSpacing", label: "Afterimage spacing (m)", max: 2, min: 0.05, step: 0.01, type: "range" },
      { key: "dashGhostLifetime", label: "Afterimage lifetime (s)", max: 1.5, min: 0.05, step: 0.01, type: "range" },
      { key: "dashStreaks", label: "Speed streaks (/s)", max: 400, min: 0, step: 5, type: "range" },
      { key: "dashDust", label: "Start dust", max: 60, min: 0, step: 1, type: "range" },
      { key: "dashFireColor", label: "Fire color", type: "color" },
      { key: "dashFireSize", label: "Fire size (×)", max: 3, min: 0.2, step: 0.05, type: "range" },
      { key: "dashFireIntensity", label: "Fire intensity", max: 3, min: 0, step: 0.05, type: "range" },
      { key: "dashFireRate", label: "Fire particles (/s)", max: 600, min: 0, step: 10, type: "range" },
      { key: "dashEmbers", label: "Embers (/s)", max: 300, min: 0, step: 5, type: "range" },
      { key: "dashSmoke", label: "Smoke (/s)", max: 150, min: 0, step: 2, type: "range" },
    ],
  },
  {
    title: "Sword attack (Q)",
    fields: [
      { key: "attackSpeed", label: "Attack speed (×)", max: 4, min: 0.1, step: 0.05, type: "range" },
      { key: "attackCooldown", label: "Cooldown (ms)", max: 5000, min: 0, step: 50, type: "range" },
      { key: "attackRotationSpeed", label: "Turn speed", max: 60, min: 0, step: 0.5, type: "range" },
      { key: "attackFade", label: "Blend time (s)", max: 0.5, min: 0, step: 0.01, type: "range" },
    ],
  },
  {
    title: "Saber combo (E)",
    fields: [
      { key: "comboSpeed", label: "Combo speed (×)", max: 4, min: 0.1, step: 0.05, type: "range" },
      { key: "comboSpeed1", label: "Hit 1 speed (×)", max: 8, min: 0.1, step: 0.05, type: "range" },
      { key: "comboSpeed2", label: "Hit 2 speed (×)", max: 8, min: 0.1, step: 0.05, type: "range" },
      { key: "comboSpeed3", label: "Hit 3 speed (×)", max: 8, min: 0.1, step: 0.05, type: "range" },
      { key: "comboCooldown", label: "Cooldown after last (ms)", max: 3000, min: 0, step: 10, type: "range" },
      { key: "comboRelease1", label: "Hit 1 chain point (s)", max: 2.4, min: 0, step: 0.01, type: "range" },
      { key: "comboRelease2", label: "Hit 2 chain point (s)", max: 1.4, min: 0, step: 0.01, type: "range" },
      { key: "comboRelease3", label: "Hit 3 chain point (s)", max: 1.2, min: 0, step: 0.01, type: "range" },
      { key: "comboWakeExtension", label: "Crescent radius (× blade)", max: 4, min: 0.2, step: 0.05, type: "range" },
      { key: "comboCrescentWidth", label: "Crescent width", max: 1, min: 0.01, step: 0.01, type: "range" },
      { key: "comboWakeSpeed", label: "Wake forward speed", max: 20, min: 0, step: 0.1, type: "range" },
      { key: "comboWakeLifetime", label: "Wake lifetime (s)", max: 1, min: 0.02, step: 0.01, type: "range" },
      { key: "comboWakeParticles", label: "Wake particles (/s)", max: 600, min: 0, step: 10, type: "range" },
      { key: "comboWakeParticleSize", label: "Wake particle size", max: 0.4, min: 0.005, step: 0.005, type: "range" },
      { key: "trailLifetime", label: "Saber trail length (s)", max: 0.6, min: 0.02, step: 0.01, type: "range" },
    ],
  },
  {
    title: "Beam saber",
    fields: [
      { key: "saberColor", label: "Beam color", type: "color" },
      { key: "saberLength", label: "Beam length", max: 1.5, min: 0.1, step: 0.01, type: "range" },
      { key: "saberBaseWidth", label: "Base width (×)", max: 4, min: 0.1, step: 0.05, type: "range" },
      { key: "saberTipWidth", label: "Tip width (×)", max: 4, min: 0, step: 0.05, type: "range" },
      { key: "saberTipLength", label: "Tip point length", max: 0.5, min: 0, step: 0.005, type: "range" },
      { key: "saberCoreWidth", label: "Core width (×)", max: 4, min: 0.1, step: 0.05, type: "range" },
      { key: "saberGlow", label: "Glow width (×)", max: 4, min: 0.2, step: 0.05, type: "range" },
      { key: "saberGlowIntensity", label: "Glow intensity (×)", max: 3, min: 0, step: 0.05, type: "range" },
      { key: "saberHiltScale", label: "Hilt size (×)", max: 3, min: 0.3, step: 0.05, type: "range" },
      { key: "gripOffsetX", label: "Grip offset X", max: 0.15, min: -0.15, step: 0.001, type: "range" },
      { key: "gripOffsetY", label: "Grip offset Y", max: 0.15, min: -0.15, step: 0.001, type: "range" },
      { key: "gripOffsetZ", label: "Grip offset Z", max: 0.15, min: -0.15, step: 0.001, type: "range" },
      { key: "gripRotationX", label: "Grip rotation X (°)", max: 180, min: -180, step: 1, type: "range" },
      { key: "gripRotationY", label: "Grip rotation Y (°)", max: 180, min: -180, step: 1, type: "range" },
      { key: "gripRotationZ", label: "Grip rotation Z (°)", max: 180, min: -180, step: 1, type: "range" },
    ],
  },
  {
    title: "Skillshot path (Q)",
    fields: [
      { key: "slashTelegraph", label: "Show path on ground", type: "toggle" },
      { key: "pathUseSlashColor", label: "Use slash color", type: "toggle" },
      { key: "pathColor", label: "Path color", type: "color" },
      { key: "pathOpacity", label: "Intensity", max: 3, min: 0, step: 0.05, type: "range" },
      { key: "pathEdge", label: "Edge thickness", max: 0.6, min: 0, step: 0.01, type: "range" },
      { key: "pathFill", label: "Fill", max: 1, min: 0, step: 0.01, type: "range" },
      { key: "pathArrows", label: "Arrows intensity", max: 1.5, min: 0, step: 0.01, type: "range" },
      { key: "pathArrowSpeed", label: "Arrows speed", max: 8, min: 0, step: 0.1, type: "range" },
      { key: "pathArrowCount", label: "Arrows count", max: 30, min: 1, step: 1, type: "range" },
    ],
  },
  {
    title: "Skillshot (Q)",
    fields: [
      { key: "slashRange", label: "Range (m)", max: 30, min: 1, step: 0.5, type: "range" },
      { key: "slashHitWidth", label: "Width (m)", max: 3, min: 0.1, step: 0.05, type: "range" },
      { key: "slashSpeed", label: "Travel speed", max: 60, min: 1, step: 0.5, type: "range" },
      { key: "slashLaunch", label: "Launch time (s)", max: 1.1, min: 0, step: 0.01, type: "range" },
      { key: "slashWaveHeight", label: "Wave height", max: 3, min: 0.1, step: 0.05, type: "range" },
      { key: "slashWaveLength", label: "Wave length", max: 4, min: 0.2, step: 0.05, type: "range" },
      { key: "slashSparks", label: "Edge sparks (/s)", max: 400, min: 0, step: 5, type: "range" },
      { key: "slashDust", label: "Ground dust (/s)", max: 300, min: 0, step: 5, type: "range" },
      { key: "slashUseSaberColor", label: "Use saber color", type: "toggle" },
      { key: "slashColor", label: "Blade color", type: "color" },
      { key: "slashCoreColor", label: "Core color", type: "color" },
    ],
  },
  {
    title: "Impact & trail",
    fields: [
      { key: "impactCount", label: "Spark count", max: 100, min: 0, step: 1, type: "range" },
      { key: "impactSpeed", label: "Spark speed", max: 30, min: 0, step: 0.5, type: "range" },
      { key: "impactSize", label: "Spark size", max: 1, min: 0.01, step: 0.01, type: "range" },
      { key: "impactLifetime", label: "Spark lifetime (s)", max: 2, min: 0.05, step: 0.05, type: "range" },
    ],
  },
];

const COMBAT_GROUPS: SettingsGroup<CombatSettings>[] = [
  {
    title: "Damage",
    fields: [
      { key: "comboDamage1", label: "Combo hit 1 (E)", max: 300, min: 0, step: 1, type: "range" },
      { key: "comboDamage2", label: "Combo hit 2 (E)", max: 300, min: 0, step: 1, type: "range" },
      { key: "comboDamage3", label: "Combo hit 3 (E)", max: 300, min: 0, step: 1, type: "range" },
      { key: "slashDamage", label: "Wave (Q)", max: 600, min: 0, step: 1, type: "range" },
      { key: "dashDamage", label: "Dash (W)", max: 300, min: 0, step: 1, type: "range" },
      { key: "damageVariance", label: "Variance", max: 0.5, min: 0, step: 0.01, type: "range" },
      { key: "critChance", label: "Crit chance", max: 1, min: 0, step: 0.01, type: "range" },
      { key: "critMultiplier", label: "Crit multiplier", max: 4, min: 1, step: 0.05, type: "range" },
    ],
  },
  {
    title: "Melee hitbox (E)",
    fields: [
      { key: "meleeRange", label: "Range", max: 3, min: 0.2, step: 0.05, type: "range" },
      { key: "meleeArc", label: "Arc (°)", max: 360, min: 20, step: 5, type: "range" },
      { key: "crescentHits", label: "Moon deals damage", type: "toggle" },
      { key: "crescentDamage", label: "Moon damage (× hit)", max: 3, min: 0, step: 0.05, type: "range" },
    ],
  },
  {
    title: "Training dummies",
    fields: [
      { key: "dummyCount", label: "Count", max: 8, min: 0, step: 1, type: "range" },
      { key: "dummyHealth", label: "Max health", max: 5000, min: 50, step: 50, type: "range" },
      { key: "dummyRegenDelay", label: "Regen delay (s)", max: 15, min: 0, step: 0.5, type: "range" },
      { key: "dummyRegenRate", label: "Regen (max HP/s)", max: 5, min: 0, step: 0.05, type: "range" },
      { key: "dummyRespawn", label: "Respawn (s)", max: 10, min: 0.5, step: 0.5, type: "range" },
      { key: "dummyScale", label: "Scale", max: 2, min: 0.5, step: 0.05, type: "range" },
      { key: "dummyRadius", label: "Hitbox radius", max: 0.8, min: 0.05, step: 0.01, type: "range" },
    ],
  },
  {
    title: "Hit feedback",
    fields: [
      { key: "dummyWobble", label: "Wobble", max: 5, min: 0, step: 0.05, type: "range" },
      { key: "dummyFlash", label: "Flash intensity", max: 4, min: 0, step: 0.05, type: "range" },
      { key: "dummyFlashColor", label: "Flash color", type: "color" },
      { key: "hitSparks", label: "Sparks", max: 60, min: 0, step: 1, type: "range" },
      { key: "hitShake", label: "Camera shake", max: 1, min: 0, step: 0.01, type: "range" },
    ],
  },
  {
    title: "HUD",
    fields: [
      { key: "healthBars", label: "Health bars", type: "toggle" },
      { key: "healthBarWidth", label: "Bar width (px)", max: 200, min: 40, step: 2, type: "range" },
      { key: "damageNumbers", label: "Damage numbers", type: "toggle" },
      { key: "showHitboxes", label: "Show hitboxes", type: "toggle" },
    ],
  },
];

export class UIDebugPanel extends HTMLElement {
  private cameraMetrics: HTMLDivElement | null = null;
  private combatMetrics: HTMLDivElement | null = null;
  private editors: SettingsEditor<AnySettings>[] = [];
  private metrics: HTMLDivElement | null = null;
  private lastBoundary: TerrainBoundaryPoint[] | null = null;
  private lastBoundaryMode: BoundaryDisplayMode | null = null;
  private playerMetrics: HTMLDivElement | null = null;
  private refreshFrame: number | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    this.render();
    this.setupEvents();
    this.unsubscribe = GameStore.subscribe(() => {
      this.renderBoundaryEditor();
      this.renderCameraOrbitButton();
    });
    this.scheduleRefresh();
  }

  disconnectedCallback(): void {
    if (this.refreshFrame !== null) cancelAnimationFrame(this.refreshFrame);
    this.unsubscribe?.();
    this.editors.forEach((editor) => editor.dispose());
    this.editors = [];
  }

  private render(): void {
    if (!this.shadowRoot) return;
    this.shadowRoot.innerHTML = `<style>
      :host{position:fixed;top:14px;right:14px;z-index:45;color:var(--text,#eef3ff);font-family:var(--font-mono,monospace)}*{box-sizing:border-box}.panel{width:min(460px,calc(100vw - 28px));background:oklch(.07 .005 250 / .96);border:1px solid var(--redmagenta,#ff4e9b);box-shadow:0 8px 32px oklch(0 0 0 / .5)}header,.tabs,.actions{display:flex;align-items:center}header{justify-content:space-between;padding:9px 10px;border-bottom:1px solid var(--line,#344);font-size:11px;letter-spacing:.08em;text-transform:uppercase}.live{color:var(--online,#5fffa0)}button{cursor:pointer;border:1px solid var(--line,#344);background:var(--panel-inset,#121821);color:var(--text-dim,#c1ccdc);font:inherit;font-size:10px;padding:6px 8px;text-transform:uppercase}button:hover,button.active{border-color:var(--redmagenta,#ff4e9b);color:var(--text,#fff)}button.active{background:var(--redmagenta,#ff4e9b);color:#1a0711;font-weight:700}.tabs{gap:4px;padding:8px 10px;border-bottom:1px solid var(--line,#344)}.content{padding:10px;max-height:min(70vh,640px);overflow:auto}.tab-panel{display:none}.tab-panel.active{display:block}.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.metric{min-width:0;padding:7px;border:1px solid var(--line,#344);background:var(--panel-inset,#121821)}.metric span{display:block;overflow:hidden;color:var(--text-mute,#8491a5);font-size:9px;text-overflow:ellipsis;white-space:nowrap}.metric strong{display:block;overflow:hidden;margin-top:4px;color:var(--text,#fff);font-size:11px;text-overflow:ellipsis;white-space:nowrap}.hint,.mode{margin:0 0 10px;color:var(--text-mute,#8491a5);font-size:10px;line-height:1.5}.mode{color:var(--text-dim,#c1ccdc)}.actions{flex-wrap:wrap;gap:6px;margin-bottom:10px}.vertices{display:grid;gap:6px}.vertex{display:grid;grid-template-columns:28px 1fr 1fr 1fr auto;gap:5px;align-items:end;padding:6px;border:1px solid var(--line,#344);background:var(--panel-inset,#121821)}.vertex-index{color:var(--text-mute,#8491a5);font-size:10px;padding-bottom:8px}label{color:var(--text-mute,#8491a5);font-size:9px}input,select{display:block;width:100%;margin-top:3px;padding:6px;border:1px solid var(--line,#344);background:#0d1118;color:var(--text,#fff);font:inherit;font-size:11px}.settings{margin-top:10px}.group{margin:0 0 10px;padding:6px 8px 8px;border:1px solid var(--line,#344);background:var(--panel-inset,#121821)}legend{padding:0 4px;color:var(--text-dim,#c1ccdc);font-size:10px;letter-spacing:.08em;text-transform:uppercase}.field{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr) 64px;gap:8px;align-items:center;margin:4px 0;font-size:10px}.field span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.field input,.field select{margin:0;padding:4px 6px}.field-toggle,.field-color,.field-select{grid-template-columns:minmax(0,1fr) 140px}.field input[type=range]{padding:0;border:0;background:none;accent-color:var(--redmagenta,#ff4e9b)}.field input[type=checkbox]{justify-self:end;width:16px;height:16px;accent-color:var(--redmagenta,#ff4e9b)}.field input[type=color]{height:24px;padding:2px}
    </style><section class="panel"><header><span><span class="live">●</span> Debug / editor mode</span><button id="close">×</button></header><nav class="tabs"><button class="tab active" data-tab="status">Status</button><button class="tab" data-tab="camera">Camera</button><button class="tab" data-tab="player">Player</button><button class="tab" data-tab="combat">Combat</button><button class="tab" data-tab="terrain">Terrain boundary</button></nav><div class="content"><section class="tab-panel active" data-panel="status"><div class="metrics" id="metrics"></div></section><section class="tab-panel" data-panel="camera"><div class="actions"><button type="button" id="camera-orbit"></button><button type="button" id="camera-shake">Test shake</button><button type="button" id="camera-copy">Copy JSON</button><button type="button" id="camera-reset">Reset</button></div><p class="hint">With orbit on, hold the mouse wheel and drag on the game view to rotate, scroll to zoom. Changes persist in this browser until reset.</p><div class="metrics" id="camera-metrics"></div></section><section class="tab-panel" data-panel="player"><div class="actions"><button type="button" id="player-respawn">Respawn</button><button type="button" id="player-copy">Copy JSON</button><button type="button" id="player-reset">Reset</button></div><p class="hint">Q sword attack · W dash · E saber combo (press again after each slash to chain) · Space walk/run. Values apply live to the local player. Changes persist in this browser until reset.</p><div class="metrics" id="player-metrics"></div></section><section class="tab-panel" data-panel="combat"><div class="actions"><button type="button" id="combat-revive">Revive dummies</button><button type="button" id="combat-copy">Copy JSON</button><button type="button" id="combat-reset">Reset</button></div><p class="hint">E combo (blade and its moon, once per dummy per swing), Q wave and W dash damage the training dummies. They regenerate after the regen delay without hits and stand back up after the respawn time. Changes persist in this browser until reset.</p><div class="metrics" id="combat-metrics"></div></section><section class="tab-panel" data-panel="terrain"><p class="hint">In Edit mode, drag an existing vertex to move it. Left-click away from a vertex to insert a point on the closest edge. Every vertex uses terrain Y height.</p><div class="actions"><button type="button" id="view-boundary">View</button><button type="button" id="edit-boundary">Edit</button><button type="button" id="hide-boundary">Hide</button></div><p class="mode" id="mode"></p><div class="vertices" id="vertices"></div></section></div></section>`;
    this.metrics = this.shadowRoot.querySelector("#metrics");
    this.cameraMetrics = this.shadowRoot.querySelector("#camera-metrics");
    this.playerMetrics = this.shadowRoot.querySelector("#player-metrics");
    this.combatMetrics = this.shadowRoot.querySelector("#combat-metrics");
    this.mountEditor("camera", new SettingsEditor(CameraStore, CAMERA_GROUPS));
    this.mountEditor("player", new SettingsEditor(PlayerStore, PLAYER_GROUPS));
    this.mountEditor("combat", new SettingsEditor(CombatStore, COMBAT_GROUPS));
    this.renderMetrics(DebugStore.getState());
    this.renderCameraOrbitButton();
    this.renderBoundaryEditor();
  }

  private mountEditor(tab: DebugTab, editor: SettingsEditor<CameraSettings> | SettingsEditor<PlayerSettings> | SettingsEditor<CombatSettings>): void {
    this.shadowRoot?.querySelector(`[data-panel="${tab}"]`)?.append(editor.element);
    this.editors.push(editor as SettingsEditor<AnySettings>);
  }

  private setupEvents(): void {
    if (!this.shadowRoot) return;
    this.shadowRoot.addEventListener("focusin", () => handleActiveInput());
    this.shadowRoot.querySelector("#close")?.addEventListener("click", () => setDebugMode(false));
    this.shadowRoot.querySelector("#camera-orbit")?.addEventListener("click", () => GameStore.update("debugCameraOrbitEnabled", !GameStore.getState().debugCameraOrbitEnabled));
    this.shadowRoot.querySelector("#camera-shake")?.addEventListener("click", () => window.dispatchEvent(new Event(CAMERA_SHAKE_EVENT)));
    this.shadowRoot.querySelector("#camera-copy")?.addEventListener("click", (event) => this.copySettings(CameraStore, event.currentTarget as HTMLButtonElement));
    this.shadowRoot.querySelector("#camera-reset")?.addEventListener("click", () => CameraStore.reset({ ...DEFAULT_CAMERA_SETTINGS }));
    this.shadowRoot.querySelector("#player-respawn")?.addEventListener("click", () => window.dispatchEvent(new Event(PLAYER_RESPAWN_EVENT)));
    this.shadowRoot.querySelector("#player-copy")?.addEventListener("click", (event) => this.copySettings(PlayerStore, event.currentTarget as HTMLButtonElement));
    this.shadowRoot.querySelector("#player-reset")?.addEventListener("click", () => PlayerStore.reset({ ...DEFAULT_PLAYER_SETTINGS }));
    this.shadowRoot.querySelector("#combat-revive")?.addEventListener("click", () => window.dispatchEvent(new Event(COMBAT_RESET_EVENT)));
    this.shadowRoot.querySelector("#combat-copy")?.addEventListener("click", (event) => this.copySettings(CombatStore, event.currentTarget as HTMLButtonElement));
    this.shadowRoot.querySelector("#combat-reset")?.addEventListener("click", () => CombatStore.reset({ ...DEFAULT_COMBAT_SETTINGS }));
    this.shadowRoot.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => tab.addEventListener("click", () => this.setTab(tab.dataset.tab as DebugTab)));
    this.shadowRoot.querySelector("#view-boundary")?.addEventListener("click", () => this.setBoundaryMode("view"));
    this.shadowRoot.querySelector("#edit-boundary")?.addEventListener("click", () => this.setBoundaryMode("edit"));
    this.shadowRoot.querySelector("#hide-boundary")?.addEventListener("click", () => this.setBoundaryMode("hidden"));
  }

  private setTab(tab: DebugTab): void {
    this.shadowRoot?.querySelectorAll<HTMLButtonElement>(".tab").forEach((item) => item.classList.toggle("active", item.dataset.tab === tab));
    this.shadowRoot?.querySelectorAll<HTMLElement>(".tab-panel").forEach((item) => item.classList.toggle("active", item.dataset.panel === tab));
  }

  private async copySettings<T extends object>(store: StoreManager<T>, button: HTMLButtonElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(JSON.stringify(store.getState(), null, 2));
      button.textContent = "Copied";
    } catch {
      button.textContent = "Copy failed";
    }
    setTimeout(() => (button.textContent = "Copy JSON"), 1200);
  }

  private renderCameraOrbitButton(): void {
    const button = this.shadowRoot?.querySelector<HTMLButtonElement>("#camera-orbit");
    if (!button) return;
    const enabled = GameStore.getState().debugCameraOrbitEnabled;
    button.textContent = `Orbit: ${enabled ? "on" : "off"}`;
    button.classList.toggle("active", enabled);
  }

  private renderBoundaryEditor(): void {
    const { boundaryDisplayMode: mode, terrainBoundary } = GameStore.getState();
    if (this.lastBoundary === terrainBoundary && this.lastBoundaryMode === mode) return;
    this.lastBoundary = terrainBoundary;
    this.lastBoundaryMode = mode;
    const modeEl = this.shadowRoot?.querySelector("#mode");
    if (modeEl) modeEl.textContent = `Boundary visualization: ${mode}.${mode === "edit" ? " Left-click terrain to add a point." : ""}`;
    const container = this.shadowRoot?.querySelector("#vertices");
    if (!container) return;
    container.replaceChildren(...terrainBoundary.map((point, index) => this.createVertexEditor(point, index)));
  }

  private createVertexEditor(point: TerrainBoundaryPoint, index: number): HTMLElement {
    const row = document.createElement("div");
    row.className = "vertex";
    row.innerHTML = `<span class="vertex-index">#${index + 1}</span><label>X<input data-axis="x" type="number" step="0.1" value="${point.x}" /></label><label>Y<input type="number" value="${point.y}" disabled /></label><label>Z<input data-axis="z" type="number" step="0.1" value="${point.z}" /></label><button type="button">Remove</button>`;
    row.querySelectorAll<HTMLInputElement>("input[data-axis]").forEach((input) => input.addEventListener("change", () => this.updateVertex(index, row)));
    row.querySelector("button")?.addEventListener("click", () => GameStore.update("terrainBoundary", GameStore.getState().terrainBoundary.filter((_, pointIndex) => pointIndex !== index)));
    return row;
  }

  private updateVertex(index: number, row: HTMLElement): void {
    const x = Number((row.querySelector('[data-axis="x"]') as HTMLInputElement).value);
    const z = Number((row.querySelector('[data-axis="z"]') as HTMLInputElement).value);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    GameStore.update("terrainBoundary", GameStore.getState().terrainBoundary.map((point, pointIndex) => pointIndex === index ? { ...point, x, z } : point));
  }

  private setBoundaryMode(mode: BoundaryDisplayMode): void {
    GameStore.setState({ boundaryDisplayMode: mode, boundaryPreviewPoint: mode === "edit" ? GameStore.getState().boundaryPreviewPoint : null });
  }

  private scheduleRefresh(): void {
    let lastUpdate = 0;
    const refresh = (now: number) => {
      if (now - lastUpdate >= 120) {
        const snapshot = DebugStore.getState();
        this.renderMetrics(snapshot);
        this.renderCameraMetrics();
        this.renderPlayerMetrics(snapshot);
        this.renderCombatMetrics(snapshot);
        lastUpdate = now;
      }
      this.refreshFrame = requestAnimationFrame(refresh);
    };
    this.refreshFrame = requestAnimationFrame(refresh);
  }

  private renderMetricList(container: HTMLDivElement | null, data: Array<[string, string]>): void {
    if (!container?.closest(".tab-panel")?.classList.contains("active")) return;
    container.replaceChildren(...data.map(([label, value]) => { const item = document.createElement("div"); item.className = "metric"; item.innerHTML = `<span>${label}</span><strong>${value}</strong>`; return item; }));
  }

  private renderMetrics(snapshot: DebugState): void {
    const player = snapshot.player;
    this.renderMetricList(this.metrics, [["Frame", snapshot.frame.toLocaleString()], ["Draw calls", String(snapshot.render.calls)], ["Triangles", snapshot.render.triangles.toLocaleString()], ["Geometries", String(snapshot.render.geometries)], ["Textures", String(snapshot.render.textures)], ["Mode", snapshot.world.gameMode], ["Action", snapshot.world.action], ["Players", String(snapshot.world.players)], ["Input", snapshot.world.inputFocused ? "focused" : "game"], ["Animation", player?.animation ?? "unavailable"], ["Position", player ? player.position.map((value) => value.toFixed(2)).join(", ") : "unavailable"], ["Moving", player?.moving ? "yes" : "no"], ["Running", player?.running ? "yes" : "no"], ["Dashing", player?.dashing ? "yes" : "no"], ["Attacking", player?.attacking ? "yes" : "no"], ["Slashes", String(snapshot.activity.slashes)], ["Emitters", String(snapshot.activity.emitters)], ["Particles", String(snapshot.activity.particles)]]);
  }

  private renderCameraMetrics(): void {
    const camera = GameStore.getState().camera;
    if (!camera) return;
    const rotation = [camera.rotation.x, camera.rotation.y, camera.rotation.z].map((value) => THREE.MathUtils.radToDeg(value).toFixed(1)).join(", ");
    const player = DebugStore.getState().player;
    const distance = player ? camera.position.distanceTo(new THREE.Vector3(...player.position)).toFixed(2) : "unavailable";
    this.renderMetricList(this.cameraMetrics, [["Position", camera.position.toArray().map((value) => value.toFixed(2)).join(", ")], ["Rotation (°)", rotation], ["To player", distance], ["Aspect", camera.aspect.toFixed(3)], ["Effective FOV", `${camera.getEffectiveFOV().toFixed(1)}°`], ["Clip", `${camera.near} – ${camera.far}`]]);
  }

  private renderPlayerMetrics(snapshot: DebugState): void {
    const player = snapshot.player;
    const { lastDashTime, lastQuickAttackTime, lastSwordAttackTime } = GameStore.getState();
    const { attackCooldown, comboCooldown, dashCooldown, runSpeed, walkSpeed } = PlayerStore.getState();
    const cooldown = (last: number, duration: number) => { const remaining = last + duration - Date.now(); return remaining > 0 ? `${(remaining / 1000).toFixed(2)}s` : "ready"; };
    const state = !player ? "unavailable" : player.dashing ? "dashing" : player.attacking ? "attacking" : player.moving ? (player.running ? "running" : "walking") : "idle";
    this.renderMetricList(this.playerMetrics, [["Position", player ? player.position.map((value) => value.toFixed(2)).join(", ") : "unavailable"], ["State", state], ["Animation", player?.animation ?? "unavailable"], ["Speed", (player?.running ? runSpeed : walkSpeed).toFixed(2)], ["Dash", cooldown(lastDashTime, dashCooldown)], ["Attack (Q)", cooldown(lastSwordAttackTime, attackCooldown)], ["Combo (E)", cooldown(lastQuickAttackTime, comboCooldown)], ["Combo hit", String(snapshot.player?.combo ?? 0)]]);
  }

  private renderCombatMetrics(snapshot: DebugState): void {
    const { combat } = snapshot;
    this.renderMetricList(this.combatMetrics, [["DPS (5s)", combat.dps.toFixed(1)], ["Total damage", combat.total.toLocaleString()], ["Hits", String(combat.hits)], ["Last hit", String(combat.lastHit)], ["Dummies up", String(combat.dummies)], ["Dummy HP", String(CombatStore.getState().dummyHealth)]]);
  }
}
