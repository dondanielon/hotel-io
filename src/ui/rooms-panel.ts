import htmlTemplate from "./rooms-panel.html?raw";
import cssTemplate from "./rooms-panel.css?raw";
import { FloatingPanel } from "@ui/floating-panel";

export class UIRoomsPanel extends FloatingPanel {
  constructor() {
    super({ css: cssTemplate, height: 580, html: htmlTemplate, width: 760 });
  }

  protected onMount(): void {
    this.setupInteractions();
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
}
