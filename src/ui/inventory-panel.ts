import htmlTemplate from "./inventory-panel.html?raw";
import cssTemplate from "./inventory-panel.css?raw";
import { FloatingPanel } from "@ui/floating-panel";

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

export class UIInventoryPanel extends FloatingPanel {
  constructor() {
    super({ css: cssTemplate, height: 620, html: htmlTemplate, width: 1080 });
  }

  protected onMount(): void {
    this.setupInteractions();
    this.renderVault();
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
}
