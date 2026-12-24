import htmlTemplate from "./rooms-panel.html?raw";
import baseCss from "./float-panel.css?raw";
import cssTemplate from "./rooms-panel.css?raw";
import { makeDraggable } from "@ui/draggable";

export class UIRoomsPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    this.render();
    this.centerPanel(760, 580);
    this.setupDraggable();
    this.setupInteractions();
  }

  private centerPanel(width: number, height: number): void {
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

  private setupInteractions(): void {
    const chips = this.shadowRoot?.querySelectorAll<HTMLButtonElement>(".filter-chip");
    chips?.forEach((chip) => {
      chip.addEventListener("click", () => {
        chips.forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
      });
    });
  }

  private render(): void {
    if (!this.shadowRoot) return;

    this.shadowRoot.innerHTML = `
      <style>${baseCss}${cssTemplate}</style>
      ${htmlTemplate}
    `;

    this.shadowRoot.querySelector("#close")?.addEventListener("click", () => this.remove());
  }
}
