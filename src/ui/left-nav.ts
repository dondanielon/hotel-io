import htmlTemplate from "./left-nav.html?raw";
import cssTemplate from "./left-nav.css?raw";

export class UILeftNav extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    this.render();
    this.setupNavItems();
  }

  public setActive(id: string | null): void {
    const items = this.shadowRoot?.querySelectorAll<HTMLElement>(".nav-item");
    items?.forEach((item) => {
      item.classList.toggle("active", item.dataset.id === id);
    });
  }

  private setupNavItems(): void {
    const items = this.shadowRoot?.querySelectorAll<HTMLElement>(".nav-item");
    items?.forEach((item) => {
      item.addEventListener("click", () => {
        const id = item.dataset.id;
        if (!id) return;
        this.dispatchEvent(new CustomEvent("nav-open", {
          detail: { id },
          bubbles: true,
          composed: true,
        }));
      });
    });
  }

  private render(): void {
    if (!this.shadowRoot) return;

    this.shadowRoot.innerHTML = `
      <style>${cssTemplate}</style>
      ${htmlTemplate}
    `;
  }
}
