import htmlTemplate from "./store-panel.html?raw";
import baseCss from "./float-panel.css?raw";
import cssTemplate from "./store-panel.css?raw";
import { makeDraggable } from "@ui/draggable";

export class UIStorePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    this.render();
    this.centerPanel(880, 580);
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
    const cats = this.shadowRoot?.querySelectorAll<HTMLElement>(".store-cat");
    cats?.forEach((cat) => {
      cat.addEventListener("click", () => {
        cats.forEach((c) => c.classList.remove("active"));
        cat.classList.add("active");
      });
    });

    const sortBtns = this.shadowRoot?.querySelectorAll<HTMLElement>(".sort-btn");
    sortBtns?.forEach((btn) => {
      btn.addEventListener("click", () => {
        sortBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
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
