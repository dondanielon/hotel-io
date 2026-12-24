import * as THREE from "three/webgpu";
import { CAMERA_SHAKE_EVENT } from "@config/camera";
import { COMBAT_RESET_EVENT } from "@config/combat";
import { ENEMY_RESET_EVENT, ENEMY_TYPES } from "@config/enemy";
import { PLAYER_RESPAWN_EVENT } from "@config/player";
import { StoreManager } from "@core/store-manager";
import type { DebugState } from "@root/types/debug";
import { EnemyType } from "@root/types/enums";
import type { BoundaryDisplayMode, TerrainBoundaryPoint } from "@root/types/terrain";
import { AIStore } from "@stores/ai-store";
import { CameraStore } from "@stores/camera-store";
import { CombatStore } from "@stores/combat-store";
import { DebugStore } from "@stores/debug-store";
import { EnemyStores } from "@stores/enemy-stores";
import { GameStore } from "@stores/game-store";
import { PlayerStore } from "@stores/player-store";
import { SettingsEditor } from "@ui/settings-editor";
import { setDebugMode } from "@ui/ui-actions";
import { handleActiveInput } from "@utils/dom";

type DebugTab = "status" | "camera" | "player" | "combat" | "enemies" | "terrain";

type EnemySection = EnemyType | "ai";

export class UIDebugPanel extends HTMLElement {
  private cameraMetrics: HTMLDivElement | null = null;
  private combatMetrics: HTMLDivElement | null = null;
  private editors: Array<{ dispose(): void }> = [];
  private enemyMetrics: HTMLDivElement | null = null;
  private enemySection: EnemySection = "ai";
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
      :host{position:fixed;top:14px;right:14px;z-index:45;color:var(--text,#eef3ff);font-family:var(--font-mono,monospace)}*{box-sizing:border-box}.panel{width:min(460px,calc(100vw - 28px));background:oklch(.07 .005 250 / .96);border:1px solid var(--redmagenta,#ff4e9b);box-shadow:0 8px 32px oklch(0 0 0 / .5)}header,.tabs,.actions{display:flex;align-items:center}header{justify-content:space-between;padding:9px 10px;border-bottom:1px solid var(--line,#344);font-size:11px;letter-spacing:.08em;text-transform:uppercase}.live{color:var(--online,#5fffa0)}button{cursor:pointer;border:1px solid var(--line,#344);background:var(--panel-inset,#121821);color:var(--text-dim,#c1ccdc);font:inherit;font-size:10px;padding:6px 8px;text-transform:uppercase}button:hover,button.active{border-color:var(--redmagenta,#ff4e9b);color:var(--text,#fff)}button.active{background:var(--redmagenta,#ff4e9b);color:#1a0711;font-weight:700}.tabs{gap:4px;padding:8px 10px;border-bottom:1px solid var(--line,#344)}.content{padding:10px;max-height:min(70vh,640px);overflow:auto}.tab-panel{display:none}.tab-panel.active{display:block}.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.metric{min-width:0;padding:7px;border:1px solid var(--line,#344);background:var(--panel-inset,#121821)}.metric span{display:block;overflow:hidden;color:var(--text-mute,#8491a5);font-size:9px;text-overflow:ellipsis;white-space:nowrap}.metric strong{display:block;overflow:hidden;margin-top:4px;color:var(--text,#fff);font-size:11px;text-overflow:ellipsis;white-space:nowrap}.hint,.mode{margin:0 0 10px;color:var(--text-mute,#8491a5);font-size:10px;line-height:1.5}.mode{color:var(--text-dim,#c1ccdc)}.actions{flex-wrap:wrap;gap:6px;margin-bottom:10px}.vertices{display:grid;gap:6px}.vertex{display:grid;grid-template-columns:28px 1fr 1fr 1fr auto;gap:5px;align-items:end;padding:6px;border:1px solid var(--line,#344);background:var(--panel-inset,#121821)}.vertex-index{color:var(--text-mute,#8491a5);font-size:10px;padding-bottom:8px}label{color:var(--text-mute,#8491a5);font-size:9px}input,select{display:block;width:100%;margin-top:3px;padding:6px;border:1px solid var(--line,#344);background:#0d1118;color:var(--text,#fff);font:inherit;font-size:11px}.sections{margin:10px 0 0}.settings{margin-top:10px}.settings[hidden]{display:none}.group{margin:0 0 10px;padding:6px 8px 8px;border:1px solid var(--line,#344);background:var(--panel-inset,#121821)}legend{padding:0 4px;color:var(--text-dim,#c1ccdc);font-size:10px;letter-spacing:.08em;text-transform:uppercase}.field{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr) 64px;gap:8px;align-items:center;margin:4px 0;font-size:10px}.field span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.field input,.field select{margin:0;padding:4px 6px}.field-toggle,.field-color,.field-select{grid-template-columns:minmax(0,1fr) 140px}.field input[type=range]{padding:0;border:0;background:none;accent-color:var(--redmagenta,#ff4e9b)}.field input[type=checkbox]{justify-self:end;width:16px;height:16px;accent-color:var(--redmagenta,#ff4e9b)}.field input[type=color]{height:24px;padding:2px}
    </style><section class="panel"><header><span><span class="live">●</span> Debug / editor mode</span><button id="close">×</button></header><nav class="tabs"><button class="tab active" data-tab="status">Status</button><button class="tab" data-tab="camera">Camera</button><button class="tab" data-tab="player">Player</button><button class="tab" data-tab="combat">Combat</button><button class="tab" data-tab="enemies">Enemies</button><button class="tab" data-tab="terrain">Terrain boundary</button></nav><div class="content"><section class="tab-panel active" data-panel="status"><div class="metrics" id="metrics"></div></section><section class="tab-panel" data-panel="camera"><div class="actions"><button type="button" id="camera-orbit"></button><button type="button" id="camera-shake">Test shake</button><button type="button" id="camera-copy">Copy JSON</button><button type="button" id="camera-reset">Reset</button></div><p class="hint">With orbit on, hold the mouse wheel and drag on the game view to rotate, scroll to zoom. Changes persist in this browser until reset.</p><div class="metrics" id="camera-metrics"></div></section><section class="tab-panel" data-panel="player"><div class="actions"><button type="button" id="player-respawn">Respawn</button><button type="button" id="player-copy">Copy JSON</button><button type="button" id="player-reset">Reset</button></div><p class="hint">Q sword attack · W dash · E saber combo (press again after each slash to chain) · Space walk/run. Values apply live to the local player. Changes persist in this browser until reset.</p><div class="metrics" id="player-metrics"></div></section><section class="tab-panel" data-panel="combat"><div class="actions"><button type="button" id="combat-revive">Revive dummies</button><button type="button" id="combat-copy">Copy JSON</button><button type="button" id="combat-reset">Reset</button></div><p class="hint">E combo (blade and its moon, once per target per swing), Q wave and W dash damage enemies and training dummies. Dummies regenerate after the regen delay without hits and stand back up after the respawn time. Changes persist in this browser until reset.</p><div class="metrics" id="combat-metrics"></div></section><section class="tab-panel" data-panel="enemies"><div class="actions"><button type="button" id="enemies-respawn">Respawn all</button><button type="button" id="enemies-copy">Copy JSON</button><button type="button" id="enemies-reset">Reset</button></div><p class="hint">Copy and Reset act on the selected section only. Spawn position applies on the next respawn. Changes persist in this browser until reset.</p><div class="metrics" id="enemies-metrics"></div><div class="actions sections" id="enemy-sections"></div></section><section class="tab-panel" data-panel="terrain"><p class="hint">In Edit mode, drag an existing vertex to move it. Left-click away from a vertex to insert a point on the closest edge. Every vertex uses terrain Y height.</p><div class="actions"><button type="button" id="view-boundary">View</button><button type="button" id="edit-boundary">Edit</button><button type="button" id="hide-boundary">Hide</button></div><p class="mode" id="mode"></p><div class="vertices" id="vertices"></div></section></div></section>`;
    this.metrics = this.shadowRoot.querySelector("#metrics");
    this.cameraMetrics = this.shadowRoot.querySelector("#camera-metrics");
    this.playerMetrics = this.shadowRoot.querySelector("#player-metrics");
    this.combatMetrics = this.shadowRoot.querySelector("#combat-metrics");
    this.enemyMetrics = this.shadowRoot.querySelector("#enemies-metrics");
    this.mountEditor("camera", new SettingsEditor(CameraStore));
    this.mountEditor("player", new SettingsEditor(PlayerStore));
    this.mountEditor("combat", new SettingsEditor(CombatStore));
    this.mountEnemySections();
    this.renderMetrics(DebugStore.getState());
    this.renderCameraOrbitButton();
    this.renderBoundaryEditor();
  }

  private mountEditor<T extends object>(tab: DebugTab, editor: SettingsEditor<T>): void {
    this.shadowRoot?.querySelector(`[data-panel="${tab}"]`)?.append(editor.element);
    this.editors.push(editor);
  }

  private mountEnemySections(): void {
    this.mountEnemySection("ai", "AI", new SettingsEditor(AIStore));
    for (const type of Object.values(EnemyType)) {
      this.mountEnemySection(type, ENEMY_TYPES[type].label, new SettingsEditor(EnemyStores[type]));
    }
    this.setEnemySection(this.enemySection);
  }

  private mountEnemySection<T extends object>(section: EnemySection, label: string, editor: SettingsEditor<T>): void {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.dataset.section = section;
    button.addEventListener("click", () => this.setEnemySection(section));
    this.shadowRoot?.querySelector("#enemy-sections")?.append(button);
    editor.element.dataset.section = section;
    this.mountEditor("enemies", editor);
  }

  private setEnemySection(section: EnemySection): void {
    this.enemySection = section;
    this.shadowRoot?.querySelectorAll<HTMLButtonElement>("#enemy-sections button").forEach((button) => button.classList.toggle("active", button.dataset.section === section));
    this.shadowRoot?.querySelectorAll<HTMLElement>('[data-panel="enemies"] .settings').forEach((element) => (element.hidden = element.dataset.section !== section));
  }

  private copyEnemySection(button: HTMLButtonElement): void {
    if (this.enemySection === "ai") this.copySettings(AIStore, button);
    else this.copySettings(EnemyStores[this.enemySection], button);
  }

  private resetEnemySection(): void {
    if (this.enemySection === "ai") AIStore.restoreDefaults();
    else EnemyStores[this.enemySection].restoreDefaults();
  }

  private setupEvents(): void {
    if (!this.shadowRoot) return;
    this.shadowRoot.addEventListener("focusin", () => handleActiveInput());
    this.shadowRoot.querySelector("#close")?.addEventListener("click", () => setDebugMode(false));
    this.shadowRoot.querySelector("#camera-orbit")?.addEventListener("click", () => GameStore.update("debugCameraOrbitEnabled", !GameStore.getState().debugCameraOrbitEnabled));
    this.shadowRoot.querySelector("#camera-shake")?.addEventListener("click", () => window.dispatchEvent(new Event(CAMERA_SHAKE_EVENT)));
    this.shadowRoot.querySelector("#camera-copy")?.addEventListener("click", (event) => this.copySettings(CameraStore, event.currentTarget as HTMLButtonElement));
    this.shadowRoot.querySelector("#camera-reset")?.addEventListener("click", () => CameraStore.restoreDefaults());
    this.shadowRoot.querySelector("#player-respawn")?.addEventListener("click", () => window.dispatchEvent(new Event(PLAYER_RESPAWN_EVENT)));
    this.shadowRoot.querySelector("#player-copy")?.addEventListener("click", (event) => this.copySettings(PlayerStore, event.currentTarget as HTMLButtonElement));
    this.shadowRoot.querySelector("#player-reset")?.addEventListener("click", () => PlayerStore.restoreDefaults());
    this.shadowRoot.querySelector("#combat-revive")?.addEventListener("click", () => window.dispatchEvent(new Event(COMBAT_RESET_EVENT)));
    this.shadowRoot.querySelector("#combat-copy")?.addEventListener("click", (event) => this.copySettings(CombatStore, event.currentTarget as HTMLButtonElement));
    this.shadowRoot.querySelector("#combat-reset")?.addEventListener("click", () => CombatStore.restoreDefaults());
    this.shadowRoot.querySelector("#enemies-respawn")?.addEventListener("click", () => window.dispatchEvent(new Event(ENEMY_RESET_EVENT)));
    this.shadowRoot.querySelector("#enemies-copy")?.addEventListener("click", (event) => this.copyEnemySection(event.currentTarget as HTMLButtonElement));
    this.shadowRoot.querySelector("#enemies-reset")?.addEventListener("click", () => this.resetEnemySection());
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
        this.renderEnemyMetrics(snapshot);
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
    const state = !player ? "unavailable" : player.dead ? "dead" : player.dashing ? "dashing" : player.attacking ? "attacking" : player.moving ? (player.running ? "running" : "walking") : "idle";
    this.renderMetricList(this.playerMetrics, [["Position", player ? player.position.map((value) => value.toFixed(2)).join(", ") : "unavailable"], ["State", state], ["Health", player ? `${Math.ceil(player.health)} / ${PlayerStore.getState().healthMax}` : "unavailable"], ["Animation", player?.animation ?? "unavailable"], ["Speed", (player?.running ? runSpeed : walkSpeed).toFixed(2)], ["Dash", cooldown(lastDashTime, dashCooldown)], ["Attack (Q)", cooldown(lastSwordAttackTime, attackCooldown)], ["Combo (E)", cooldown(lastQuickAttackTime, comboCooldown)], ["Combo hit", String(snapshot.player?.combo ?? 0)]]);
  }

  private renderCombatMetrics(snapshot: DebugState): void {
    const { combat } = snapshot;
    this.renderMetricList(this.combatMetrics, [["DPS (5s)", combat.dps.toFixed(1)], ["Total damage", combat.total.toLocaleString()], ["Hits", String(combat.hits)], ["Last hit", String(combat.lastHit)], ["Dummies up", String(combat.dummies)], ["Dummy HP", String(CombatStore.getState().dummyHealth)], ["Damage taken", combat.taken.toLocaleString()]]);
  }

  private renderEnemyMetrics(snapshot: DebugState): void {
    const { enemies } = snapshot;
    this.renderMetricList(this.enemyMetrics, [["Alive", `${enemies.alive} / ${enemies.total}`], ["In combat", String(enemies.engaged)], ["Attack turns", `${enemies.attacking} / ${AIStore.getState().attackerLimit}`], ["Staggered", String(enemies.staggered)], ["Damage taken", snapshot.combat.taken.toLocaleString()], ["States", enemies.states || "none"]]);
  }
}
