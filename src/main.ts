import { Sandbox } from "@root/sandbox";
import { UIConsole } from "@ui/console";
import { UIDebugPanel } from "@ui/debug-panel";
import { UIRuntimeHud } from "@ui/runtime-hud";
import { UIObjectContextMenu } from "@ui/object-context-menu";
import { UITopMenu } from "@ui/top-menu";
import { UIBottomRight } from "@ui/bottom-right";
import { UIChatBar } from "@ui/chat-bar";
import { UIContractsPanel } from "./ui/contracts-panel";
import { UIExaminePopup } from "./ui/examine-popup";
import { UIFriendsPanel } from "./ui/friends-panel";
import { UIInventoryPanel } from "./ui/inventory-panel";
import { UILeftNav } from "./ui/left-nav";
import { UIRoomsPanel } from "./ui/rooms-panel";
import { UIStorePanel } from "./ui/store-panel";

import {
  UI_BOTTOM_RIGHT_TAG_NAME,
  UI_CHAT_BAR_TAG_NAME,
  UI_CONSOLE_TAG_NAME,
  UI_DEBUG_PANEL_TAG_NAME,
  UI_CONTRACTS_PANEL_TAG_NAME,
  UI_EXAMINE_POPUP_TAG_NAME,
  UI_FRIENDS_PANEL_TAG_NAME,
  UI_INVENTORY_PANEL_TAG_NAME,
  UI_LEFT_NAV_TAG_NAME,
  UI_OBJECT_CONTEXT_MENU_TAG_NAME,
  UI_ROOMS_PANEL_TAG_NAME,
  UI_STORE_PANEL_TAG_NAME,
  UI_TOP_MENU_TAG_NAME,
  UI_RUNTIME_HUD_TAG_NAME,
} from "@shared/constants";

// Define UI custom elements
customElements.define(UI_BOTTOM_RIGHT_TAG_NAME, UIBottomRight);
customElements.define(UI_CHAT_BAR_TAG_NAME, UIChatBar);
customElements.define(UI_CONSOLE_TAG_NAME, UIConsole);
customElements.define(UI_DEBUG_PANEL_TAG_NAME, UIDebugPanel);
customElements.define(UI_CONTRACTS_PANEL_TAG_NAME, UIContractsPanel);
customElements.define(UI_EXAMINE_POPUP_TAG_NAME, UIExaminePopup);
customElements.define(UI_FRIENDS_PANEL_TAG_NAME, UIFriendsPanel);
customElements.define(UI_INVENTORY_PANEL_TAG_NAME, UIInventoryPanel);
customElements.define(UI_LEFT_NAV_TAG_NAME, UILeftNav);
customElements.define(UI_OBJECT_CONTEXT_MENU_TAG_NAME, UIObjectContextMenu);
customElements.define(UI_ROOMS_PANEL_TAG_NAME, UIRoomsPanel);
customElements.define(UI_STORE_PANEL_TAG_NAME, UIStorePanel);
customElements.define(UI_TOP_MENU_TAG_NAME, UITopMenu);
customElements.define(UI_RUNTIME_HUD_TAG_NAME, UIRuntimeHud);
// customElements.define(UI_CONSOLE_TAG_NAME, UIWebConsole);

// Initialize world
document.body.appendChild(document.createElement(UI_RUNTIME_HUD_TAG_NAME));
const sandbox = new Sandbox();
sandbox
  .init()
  .then(() => console.info("Sandbox initialized"))
  .catch((error) => {
    console.error("Sandbox initialization failed");
    console.error(error);
  });
