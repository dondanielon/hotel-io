import { StoreManager } from "@core/store-manager";
import type { DebugState } from "@root/types/debug";

export const DebugStore = new StoreManager<DebugState>(
  {
    fps: 0,
    frame: 0,
    render: { calls: 0, triangles: 0, geometries: 0, textures: 0 },
    player: null,
    world: {
      action: "default",
      gameMode: "unknown",
      inputFocused: false,
      placingObject: false,
      players: 0,
    },
    activity: { particles: 0, emitters: 0, slashes: 0 },
    combat: { dps: 0, dummies: 0, hits: 0, lastHit: 0, taken: 0, total: 0 },
    enemies: { alive: 0, attacking: 0, engaged: 0, staggered: 0, states: "", total: 0 },
  },
  false,
);
