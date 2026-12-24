import { UI_CONSOLE_TAG_NAME, UI_DEBUG_PANEL_TAG_NAME, UI_OBJECT_CONTEXT_MENU_TAG_NAME } from "@config/ui";
import { GameStore } from "@stores/game-store";
import type { UIConsole } from "@ui/console";

export function removeOrAppendConsole(): void {
  const collection = document.getElementsByTagName(UI_CONSOLE_TAG_NAME);
  const existing = collection[0] as UIConsole | undefined;
  if (existing) {
    existing.close();
  } else {
    const console = document.createElement(UI_CONSOLE_TAG_NAME);
    document.body.appendChild(console);
  }
}

export function setDebugMode(enabled?: boolean): boolean {
  const nextEnabled = enabled ?? !GameStore.getState().debugMode;
  GameStore.setState(
    nextEnabled
      ? { debugMode: true }
      : { boundaryDisplayMode: "hidden", boundaryPreviewPoint: null, debugCameraOrbitEnabled: false, debugMode: false },
  );

  const panel = document.getElementsByTagName(UI_DEBUG_PANEL_TAG_NAME)[0];
  if (nextEnabled && !panel) {
    document.body.appendChild(document.createElement(UI_DEBUG_PANEL_TAG_NAME));
  } else if (!nextEnabled) {
    panel?.remove();
  }

  return nextEnabled;
}

export function removeObjectContextMenuIfPresent(): void {
  const collection = document.getElementsByTagName(UI_OBJECT_CONTEXT_MENU_TAG_NAME);
  if (collection.length) {
    for (const element of collection) {
      element.remove();
    }
  }
}
