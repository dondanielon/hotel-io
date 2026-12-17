import { DebugStore, GameStore } from "@shared/stores";
import { BoundaryDisplayMode, DebugState, TerrainBoundaryPoint } from "@shared/types";
import { handleActiveInput, setDebugMode } from "@shared/utils";

type DebugTab = "status" | "terrain";

export class UIDebugPanel extends HTMLElement {
  private metrics: HTMLDivElement | null = null;
  private lastBoundary: TerrainBoundaryPoint[] | null = null;
  private lastBoundaryMode: BoundaryDisplayMode | null = null;
  private refreshFrame: number | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    this.render();
    this.setupEvents();
    this.unsubscribe = GameStore.subscribe(() => this.renderBoundaryEditor());
    this.scheduleRefresh();
  }

  disconnectedCallback(): void {
    if (this.refreshFrame !== null) cancelAnimationFrame(this.refreshFrame);
    this.unsubscribe?.();
  }

  private render(): void {
    if (!this.shadowRoot) return;
    this.shadowRoot.innerHTML = `<style>
      :host{position:fixed;top:14px;right:14px;z-index:45;color:var(--text,#eef3ff);font-family:var(--font-mono,monospace)}*{box-sizing:border-box}.panel{width:min(460px,calc(100vw - 28px));background:oklch(.07 .005 250 / .96);border:1px solid var(--redmagenta,#ff4e9b);box-shadow:0 8px 32px oklch(0 0 0 / .5)}header,.tabs,.actions{display:flex;align-items:center}header{justify-content:space-between;padding:9px 10px;border-bottom:1px solid var(--line,#344);font-size:11px;letter-spacing:.08em;text-transform:uppercase}.live{color:var(--online,#5fffa0)}button{cursor:pointer;border:1px solid var(--line,#344);background:var(--panel-inset,#121821);color:var(--text-dim,#c1ccdc);font:inherit;font-size:10px;padding:6px 8px;text-transform:uppercase}button:hover,button.active{border-color:var(--redmagenta,#ff4e9b);color:var(--text,#fff)}button.active{background:var(--redmagenta,#ff4e9b);color:#1a0711;font-weight:700}.tabs{gap:4px;padding:8px 10px;border-bottom:1px solid var(--line,#344)}.content{padding:10px;max-height:min(60vh,560px);overflow:auto}.tab-panel{display:none}.tab-panel.active{display:block}.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.metric{min-width:0;padding:7px;border:1px solid var(--line,#344);background:var(--panel-inset,#121821)}.metric span{display:block;overflow:hidden;color:var(--text-mute,#8491a5);font-size:9px;text-overflow:ellipsis;white-space:nowrap}.metric strong{display:block;overflow:hidden;margin-top:4px;color:var(--text,#fff);font-size:11px;text-overflow:ellipsis;white-space:nowrap}.hint,.mode{margin:0 0 10px;color:var(--text-mute,#8491a5);font-size:10px;line-height:1.5}.mode{color:var(--text-dim,#c1ccdc)}.actions{flex-wrap:wrap;gap:6px;margin-bottom:10px}.vertices{display:grid;gap:6px}.vertex{display:grid;grid-template-columns:28px 1fr 1fr 1fr auto;gap:5px;align-items:end;padding:6px;border:1px solid var(--line,#344);background:var(--panel-inset,#121821)}.vertex-index{color:var(--text-mute,#8491a5);font-size:10px;padding-bottom:8px}label{color:var(--text-mute,#8491a5);font-size:9px}input{display:block;width:100%;margin-top:3px;padding:6px;border:1px solid var(--line,#344);background:#0d1118;color:var(--text,#fff);font:inherit;font-size:11px}
    </style><section class="panel"><header><span><span class="live">●</span> Debug / editor mode</span><button id="close">×</button></header><nav class="tabs"><button class="tab active" data-tab="status">Status</button><button class="tab" data-tab="terrain">Terrain boundary</button></nav><div class="content"><section class="tab-panel active" data-panel="status"><div class="actions"><button type="button" id="camera-orbit"></button></div><p class="hint">Enable camera orbit, then hold the mouse wheel and drag on the game view.</p><div class="metrics" id="metrics"></div></section><section class="tab-panel" data-panel="terrain"><p class="hint">In Edit mode, drag an existing vertex to move it. Left-click away from a vertex to insert a point on the closest edge. Every vertex uses terrain Y height.</p><div class="actions"><button type="button" id="view-boundary">View</button><button type="button" id="edit-boundary">Edit</button><button type="button" id="hide-boundary">Hide</button></div><p class="mode" id="mode"></p><div class="vertices" id="vertices"></div></section></div></section>`;
    this.metrics = this.shadowRoot.querySelector("#metrics");
    this.renderMetrics(DebugStore.getState());
    this.renderCameraOrbitButton();
    this.renderBoundaryEditor();
  }

  private setupEvents(): void {
    if (!this.shadowRoot) return;
    this.shadowRoot.addEventListener("focusin", () => handleActiveInput());
    this.shadowRoot.querySelector("#close")?.addEventListener("click", () => setDebugMode(false));
    this.shadowRoot.querySelector("#camera-orbit")?.addEventListener("click", () => {
      GameStore.update("debugCameraOrbitEnabled", !GameStore.getState().debugCameraOrbitEnabled);
      this.renderCameraOrbitButton();
    });
    this.shadowRoot.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => tab.addEventListener("click", () => this.setTab(tab.dataset.tab as DebugTab)));
    this.shadowRoot.querySelector("#view-boundary")?.addEventListener("click", () => this.setBoundaryMode("view"));
    this.shadowRoot.querySelector("#edit-boundary")?.addEventListener("click", () => this.setBoundaryMode("edit"));
    this.shadowRoot.querySelector("#hide-boundary")?.addEventListener("click", () => this.setBoundaryMode("hidden"));
  }

  private setTab(tab: DebugTab): void {
    this.shadowRoot?.querySelectorAll<HTMLButtonElement>(".tab").forEach((item) => item.classList.toggle("active", item.dataset.tab === tab));
    this.shadowRoot?.querySelectorAll<HTMLElement>(".tab-panel").forEach((item) => item.classList.toggle("active", item.dataset.panel === tab));
  }

  private renderCameraOrbitButton(): void {
    const button = this.shadowRoot?.querySelector<HTMLButtonElement>("#camera-orbit");
    if (!button) return;
    const enabled = GameStore.getState().debugCameraOrbitEnabled;
    button.textContent = `Camera orbit: ${enabled ? "on" : "off"}`;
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
    const refresh = (now: number) => { if (now - lastUpdate >= 120) { this.renderMetrics(DebugStore.getState()); lastUpdate = now; } this.refreshFrame = requestAnimationFrame(refresh); };
    this.refreshFrame = requestAnimationFrame(refresh);
  }

  private renderMetrics(snapshot: DebugState): void {
    if (!this.metrics) return;
    const player = snapshot.player;
    const data: Array<[string, string]> = [["Frame", snapshot.frame.toLocaleString()], ["Draw calls", String(snapshot.render.calls)], ["Triangles", snapshot.render.triangles.toLocaleString()], ["Geometries", String(snapshot.render.geometries)], ["Textures", String(snapshot.render.textures)], ["Mode", snapshot.world.gameMode], ["Action", snapshot.world.action], ["Players", String(snapshot.world.players)], ["Input", snapshot.world.inputFocused ? "focused" : "game"], ["Animation", player?.animation ?? "unavailable"], ["Position", player ? player.position.map((value) => value.toFixed(2)).join(", ") : "unavailable"], ["Moving", player?.moving ? "yes" : "no"], ["Running", player?.running ? "yes" : "no"], ["Dashing", player?.dashing ? "yes" : "no"], ["Attacking", player?.attacking ? "yes" : "no"], ["Slashes", String(snapshot.activity.slashes)], ["Emitters", String(snapshot.activity.emitters)], ["Particles", String(snapshot.activity.particles)]];
    this.metrics.replaceChildren(...data.map(([label, value]) => { const item = document.createElement("div"); item.className = "metric"; item.innerHTML = `<span>${label}</span><strong>${value}</strong>`; return item; }));
  }
}
