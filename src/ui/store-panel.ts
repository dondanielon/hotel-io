import htmlTemplate from "./store-panel.html?raw";
import cssTemplate from "./store-panel.css?raw";
import { FloatingPanel } from "@ui/floating-panel";

export class UIStorePanel extends FloatingPanel {
  constructor() {
    super({ css: cssTemplate, height: 580, html: htmlTemplate, width: 880 });
  }

  protected onMount(): void {
    this.setupInteractions();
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
}
