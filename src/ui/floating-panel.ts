import baseCss from "./float-panel.css?raw";
import { makeDraggable } from "@ui/draggable";

export type FloatingPanelOptions = { css: string; height?: number; html: string; width?: number };

export abstract class FloatingPanel extends HTMLElement {
  constructor(private options: FloatingPanelOptions) {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    const { height, width } = this.options;

    this.render();
    if (width && height) this.centerPanel(width, height);
    this.setupDraggable();
    this.onMount();
  }

  protected onMount(): void {}

  protected centerPanel(width: number, height: number): void {
    const panel = this.shadowRoot?.querySelector<HTMLElement>(".float-panel");
    if (!panel) return;
    panel.style.left = `${Math.round(window.innerWidth / 2 - width / 2)}px`;
    panel.style.top = `${Math.round(window.innerHeight / 2 - height / 2)}px`;
  }

  private setupDraggable(): void {
    const panel = this.shadowRoot?.querySelector<HTMLElement>(".float-panel");
    const header = this.shadowRoot?.querySelector<HTMLElement>(".fp-head");
    if (panel && header) makeDraggable(panel, header);
  }

  private render(): void {
    if (!this.shadowRoot) return;

    this.shadowRoot.innerHTML = `
      <style>${baseCss}${this.options.css}</style>
      ${this.options.html}
    `;

    this.shadowRoot.querySelector("#close")?.addEventListener("click", () => this.remove());
  }
}
