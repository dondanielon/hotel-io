import htmlTemplate from "./inventory-panel.html?raw";
import baseCss from "./float-panel.css?raw";
import cssTemplate from "./inventory-panel.css?raw";

const vaultItems = Array.from({ length: 28 }, (_, i) => {
  const rarities = ["common", "rare", "epic", "legendary", "common", "rare"];
  const glyphs = ["REP", "OVR", "KTN", "VSR", "CTL", "PHS", "CHM", "AMM", "ENG", "CRT", "KEY", "PWR"];
  const qtys = [98, 183, 0, 492, 100, 100, 0, 0, 0, 25, 25, 200];
  return {
    glyph: glyphs[i % glyphs.length],
    qty: qtys[i % qtys.length],
    rarity: rarities[i % rarities.length],
  };
});

export class UIInventoryPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    this.render();
    this.centerPanel(1080, 620);
    this.setupDraggable();
    this.setupInteractions();
    this.renderVault();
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
    if (!panel || !header) return;

    let isDragging = false;
    let currentX: number, currentY: number, initialX: number, initialY: number;
    let xOffset = 0, yOffset = 0;

    header.addEventListener("mousedown", (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest(".fp-close")) return;
      initialX = e.clientX - xOffset;
      initialY = e.clientY - yOffset;
      isDragging = true;
    });

    document.addEventListener("mousemove", (e: MouseEvent) => {
      if (!isDragging) return;
      e.preventDefault();
      currentX = e.clientX - initialX;
      currentY = e.clientY - initialY;
      xOffset = currentX;
      yOffset = currentY;
      panel.style.transform = `translate(${currentX}px, ${currentY}px)`;
    });

    document.addEventListener("mouseup", () => { isDragging = false; });
  }

  private setupInteractions(): void {
    const cats = this.shadowRoot?.querySelectorAll<HTMLButtonElement>(".vault-cat");
    cats?.forEach((cat) => {
      cat.addEventListener("click", () => {
        cats.forEach((c) => c.classList.remove("active"));
        cat.classList.add("active");
      });
    });
  }

  private renderVault(): void {
    const grid = this.shadowRoot?.querySelector("#vault-grid");
    if (!grid) return;

    grid.innerHTML = vaultItems.map((item) => {
      if (item.qty === 0) {
        return `<div class="slot empty"></div>`;
      }
      const tone = item.rarity === "epic" ? "gem" : "cy";
      return `<div class="slot filled">
        <span class="rarity-bar ${item.rarity}"></span>
        <span class="qty ${tone}">@${item.qty}</span>
        <span class="glyph">${item.glyph}</span>
      </div>`;
    }).join("");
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
