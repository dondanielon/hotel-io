import * as THREE from "three/webgpu";
import { GameStore } from "@root/shared/stores";
import { UIConsole } from "@ui/console";
import { version } from "../../package.json";

import {
  SETTING_SANDBOX_MAIN_CANVAS_ID,
  UI_CONSOLE_TAG_NAME,
  UI_DEBUG_PANEL_TAG_NAME,
  UI_OBJECT_CONTEXT_MENU_TAG_NAME,
} from "@shared/constants";

// export function printInfoMessage(): void {
//   console.log(`\x1b[32m
//       ██╗  ██╗ ██████╗ ████████╗███████╗██╗      ██╗ ██████╗
//       ██║  ██║██╔═══██╗╚══██╔══╝██╔════╝██║      ██║██╔═══██╗
//       ███████║██║   ██║   ██║   █████╗  ██║      ██║██║   ██║
//       ██╔══██║██║   ██║   ██║   ██╔══╝  ██║      ██║██║   ██║
//       ██║  ██║╚██████╔╝   ██║   ███████╗███████╗ ██║╚██████╔╝
//       ╚═╝  ╚═╝ ╚═════╝    ╚═╝   ╚══════╝╚══════╝ ╚═╝ ╚═════╝
//                                             Pre-Alpha v${version}
//     \x1b[0m`);
// }

export function printInfoMessage(): void {
  console.log(`\x1b[33m
      ▄▄▄▄▄▄▄▄▄
    ▄█▀▀▀▀▀▀▀▀▀█▄
    █▀         ▀▄
    █▄▄▄▄▄▄▄▄▄▄▄▄
     ▀▀▀▀▀▀▀▀▀▀▄█
              ▄▄▄█
    █▄         ▄▀
    ▀█▄▄▄▄▄▄▄▄▄█▀
      ▀▀▀▀▀▀▀▀▀
     SUMMONERS · Pre-Alpha v${version}
    \x1b[0m`);
}

export function assert<T>(val: T | undefined | null, name: string, logMessage: boolean = false): asserts val is T {
  if (!val) {
    if (logMessage) {
      console.error(`Assertion failed: ${name} is undefined or null`);
    }
    throw new Error(`Assertion failed: ${name} is undefined or null`);
  }
}

export function isTargetingMainCanvas(target: EventTarget | null): boolean {
  if (!target) return false;

  const currentGameMode = GameStore.getState().gameMode;
  if (!currentGameMode) return false;

  const targetId = target instanceof HTMLElement ? target.id : null;
  if (!targetId) return false;

  if (currentGameMode === "sandbox" && targetId === SETTING_SANDBOX_MAIN_CANVAS_ID) return true;

  return false;
}

export function removeOrAppendConsole(): void {
  const collection = document.getElementsByTagName(UI_CONSOLE_TAG_NAME);
  const existing = collection[0];
  if (existing instanceof UIConsole) {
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

export function handleActiveInput(): void {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) {
    el = el.shadowRoot.activeElement;
  }
  GameStore.update("isInputFocused", el?.localName === "input");
}

export function calculatePlayerRotationY(
  currentRotationY: number,
  direction: THREE.Vector3,
  rotationSpeed: number,
  delta: number,
): number {
  const targetRotation = Math.atan2(direction.x, direction.z);
  let rotationDifference = targetRotation - currentRotationY;

  if (rotationDifference > Math.PI) rotationDifference -= Math.PI * 2;
  if (rotationDifference < -Math.PI) rotationDifference += Math.PI * 2;

  const smoothAngle = currentRotationY + rotationDifference * rotationSpeed * delta;

  return THREE.MathUtils.euclideanModulo(smoothAngle + Math.PI, Math.PI * 2) - Math.PI;
}

export function findBoneByName(root: THREE.Object3D, name: string): THREE.Bone | null {
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(name);
  let bone: THREE.Bone | null = null;

  root.traverse((child) => {
    if (bone || !(child as THREE.Bone).isBone) return;
    if (child.name === name || child.name === sanitized) bone = child as THREE.Bone;
  });

  return bone;
}
