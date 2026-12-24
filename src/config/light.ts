import * as THREE from "three/webgpu";

export const LIGHT_AMBIENT_COLOR = 0xfff1e0;
export const LIGHT_AMBIENT_INTENSITY = 0.3;
export const LIGHT_HEMISPHERE_GROUND_COLOR = 0xc9a87c;
export const LIGHT_HEMISPHERE_INTENSITY = 0.45;
export const LIGHT_HEMISPHERE_SKY_COLOR = 0xe3efff;
export const LIGHT_SUN_COLOR = 0xffeed2;
export const LIGHT_SUN_DIRECTION = new THREE.Vector3(-0.6, 1, 0.45).normalize();
export const LIGHT_SUN_DISTANCE = 120;
export const LIGHT_SUN_INTENSITY = 2.6;
export const SHADOW_AREA_RADIUS = 80;
export const SHADOW_BIAS = -0.0005;
export const SHADOW_CAMERA_FAR = 300;
export const SHADOW_CAMERA_NEAR = 1;
export const SHADOW_MAP_SIZE = 4096;
export const SHADOW_NORMAL_BIAS = 0.02;
