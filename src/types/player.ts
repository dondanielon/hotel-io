import * as THREE from "three/webgpu";

export interface PlayerAnimations {
  idle: THREE.AnimationAction;
  run: THREE.AnimationAction;
  tpose: THREE.AnimationAction;
  walk: THREE.AnimationAction;
  // dash: THREE.AnimationAction;
  // swordAttack: THREE.AnimationAction;
}
