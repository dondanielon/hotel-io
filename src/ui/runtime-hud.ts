import { version } from "../../package.json";
import { DebugStore } from "@stores/debug-store";

export class UIRuntimeHud extends HTMLElement {
  private frame: number | null = null;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    this.shadowRoot!.innerHTML = `<style>:host{position:fixed;left:12px;bottom:12px;z-index:40;pointer-events:none;font-family:var(--font-mono,monospace)}.hud{padding:7px 9px;background:oklch(0.07 .005 250 / .88);border:1px solid var(--line,#344);color:var(--text-dim,#c1ccdc);font-size:10px;line-height:1.45}.fps{color:var(--online,#5fffa0);font-weight:700}.version{color:var(--text-mute,#8491a5)}</style><div class="hud"><div class="fps" id="fps">FPS --</div><div class="version">SUMMONERS · v${version}</div></div>`;
    this.refresh();
  }

  disconnectedCallback(): void { if (this.frame !== null) cancelAnimationFrame(this.frame); }

  private refresh(): void {
    let lastUpdate = 0;
    const update = (now: number) => {
      if (now - lastUpdate >= 120) {
        const fps = DebugStore.getState().fps;
        const label = this.shadowRoot?.querySelector("#fps");
        if (label) label.textContent = `FPS ${fps.toFixed(1)}`;
        lastUpdate = now;
      }
      this.frame = requestAnimationFrame(update);
    };
    this.frame = requestAnimationFrame(update);
  }
}
