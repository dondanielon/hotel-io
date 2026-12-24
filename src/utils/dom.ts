import { SETTING_SANDBOX_MAIN_CANVAS_ID } from "@config/ui";
import { GameStore } from "@stores/game-store";

export function isTargetingMainCanvas(target: EventTarget | null): boolean {
  if (!target) return false;

  const currentGameMode = GameStore.getState().gameMode;
  if (!currentGameMode) return false;

  const targetId = target instanceof HTMLElement ? target.id : null;
  if (!targetId) return false;

  if (currentGameMode === "sandbox" && targetId === SETTING_SANDBOX_MAIN_CANVAS_ID) return true;

  return false;
}

export function handleActiveInput(): void {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) {
    el = el.shadowRoot.activeElement;
  }
  GameStore.update("isInputFocused", el?.localName === "input");
}
