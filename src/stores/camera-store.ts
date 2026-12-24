import { CAMERA_FAR_VIEW, CAMERA_FOV, CAMERA_NEAR_VIEW } from "@config/camera";
import { SCENE_FOG_FAR, SCENE_FOG_NEAR } from "@config/scene";
import type { CameraToneMapping } from "@root/types/camera";
import { defineSettings, SettingsOf } from "@core/settings";

export const CameraStore = defineSettings("debug-camera-settings", {
  fov: { value: CAMERA_FOV, group: "Lens", label: "Field of view (°)", min: 10, max: 120, step: 1 },
  zoom: { value: 1, group: "Lens", label: "Zoom", min: 0.25, max: 4, step: 0.05 },
  roll: { value: 0, group: "Lens", label: "Roll / dutch (°)", min: -45, max: 45, step: 0.5 },
  near: { value: CAMERA_NEAR_VIEW, group: "Lens", label: "Near clip", min: 0.01, max: 5, step: 0.01 },
  far: { value: CAMERA_FAR_VIEW, group: "Lens", label: "Far clip", min: 50, max: 3000, step: 10 },

  distance: { value: 12.5, group: "Rig", label: "Distance", min: 1, max: 80, step: 0.1 },
  pitch: { value: 26, group: "Rig", label: "Pitch (°)", min: -30, max: 89, step: 0.5 },
  yaw: { value: 26.5, group: "Rig", label: "Yaw (°)", min: -180, max: 180, step: 0.5 },
  targetHeight: { value: 0.5, group: "Rig", label: "Target height", min: -1, max: 4, step: 0.05 },
  shoulderOffset: { value: 0, group: "Rig", label: "Shoulder offset", min: -4, max: 4, step: 0.05 },

  distanceMin: { value: 3, group: "Limits", label: "Min distance", min: 0.5, max: 40, step: 0.1 },
  distanceMax: { value: 40, group: "Limits", label: "Max distance", min: 2, max: 200, step: 0.5 },
  pitchMin: { value: 5, group: "Limits", label: "Min pitch (°)", min: -89, max: 89, step: 0.5 },
  pitchMax: { value: 85, group: "Limits", label: "Max pitch (°)", min: -89, max: 89, step: 0.5 },

  followLag: { value: 0, group: "Motion", label: "Follow lag (s)", min: 0, max: 1, step: 0.01 },
  rotationLag: { value: 0, group: "Motion", label: "Rotation lag (s)", min: 0, max: 1, step: 0.01 },
  autoRotateSpeed: { value: 0, group: "Motion", label: "Auto rotate (°/s)", min: -90, max: 90, step: 1 },
  orbitSensitivity: { value: 1, group: "Motion", label: "Orbit sensitivity", min: 0.1, max: 5, step: 0.1 },
  zoomSensitivity: { value: 1, group: "Motion", label: "Zoom sensitivity", min: 0.1, max: 5, step: 0.1 },

  collisionEnabled: { value: true, group: "Collision", label: "Avoid terrain" },
  collisionPadding: { value: 0.3, group: "Collision", label: "Padding", min: 0, max: 2, step: 0.05 },

  shakeAmplitude: { value: 0.25, group: "Shake", label: "Amplitude", min: 0, max: 2, step: 0.01 },
  shakeFrequency: { value: 18, group: "Shake", label: "Frequency (Hz)", min: 1, max: 40, step: 0.5 },
  shakeDuration: { value: 0.4, group: "Shake", label: "Duration (s)", min: 0.05, max: 3, step: 0.05 },

  toneMapping: {
    value: "neutral" as CameraToneMapping,
    group: "Render",
    label: "Tone mapping",
    options: ["neutral", "aces", "agx", "reinhard", "cineon", "linear", "none"],
  },
  exposure: { value: 1, group: "Render", label: "Exposure", min: 0, max: 3, step: 0.01 },
  pixelRatio: {
    value: window.devicePixelRatio || 1,
    group: "Render",
    label: "Pixel ratio",
    min: 0.25,
    max: 3,
    step: 0.05,
  },
  fogNear: { value: SCENE_FOG_NEAR, group: "Render", label: "Fog near", min: 0, max: 1500, step: 5 },
  fogFar: { value: SCENE_FOG_FAR, group: "Render", label: "Fog far", min: 10, max: 3000, step: 10 },
});

export type CameraSettings = SettingsOf<typeof CameraStore>;
