import * as THREE from "three/webgpu";
import { CAMERA_SHAKE_EVENT } from "@config/camera";
import { SETTING_SANDBOX_MAIN_CANVAS_ID } from "@config/ui";
import { Player } from "@entities/player";
import type { CameraToneMapping } from "@root/types/camera";
import { CameraSettings, CameraStore } from "@stores/camera-store";
import { GameStore } from "@stores/game-store";

const TONE_MAPPINGS: Record<CameraToneMapping, THREE.ToneMapping> = {
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
  cineon: THREE.CineonToneMapping,
  linear: THREE.LinearToneMapping,
  neutral: THREE.NeutralToneMapping,
  none: THREE.NoToneMapping,
  reinhard: THREE.ReinhardToneMapping,
};

const damp = (lag: number, delta: number): number => (lag <= 0 ? 1 : 1 - Math.exp(-delta / lag));

const wrapDegrees = (angle: number): number => THREE.MathUtils.euclideanModulo(angle + 180, 360) - 180;

export class CameraManager {
  private autoYaw = 0;
  private direction = new THREE.Vector3();
  private orbiting = false;
  private pitch: number;
  private pivot = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private right = new THREE.Vector3();
  private settings: CameraSettings;
  private shakeOffset = new THREE.Vector3();
  private shakeTime = 0;
  private shakeTrauma = 0;
  private smoothedPivot: THREE.Vector3 | null = null;
  private target = new THREE.Vector3();
  private yaw: number;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private mainPlayer: Player,
    private renderer: THREE.WebGPURenderer,
    private scene: THREE.Scene,
    private obstacles: THREE.Object3D,
  ) {
    this.settings = CameraStore.getState();
    this.pitch = this.settings.pitch;
    this.yaw = this.settings.yaw;
    this.applySettings(this.settings);

    CameraStore.subscribe((settings) => {
      this.settings = settings;
      this.applySettings(settings);
    });

    window.addEventListener("mousedown", this.handleMouseDown.bind(this));
    window.addEventListener("mousemove", this.handleMouseMove.bind(this));
    window.addEventListener("mouseup", this.handleMouseUp.bind(this));
    window.addEventListener("wheel", this.handleWheel.bind(this), { passive: true });
    window.addEventListener(CAMERA_SHAKE_EVENT, (event) => this.shake(event instanceof CustomEvent && typeof event.detail === "number" ? event.detail : 1));
  }

  public shake(intensity: number): void {
    this.shakeTrauma = Math.min(this.shakeTrauma + intensity, 1);
  }

  public update(delta: number, _elapsed: number): void {
    const settings = this.settings;
    const rotationAlpha = damp(settings.rotationLag, delta);

    if (!this.orbiting) this.autoYaw = wrapDegrees(this.autoYaw + settings.autoRotateSpeed * delta);

    const targetYaw = settings.yaw + this.autoYaw;
    const targetPitch = THREE.MathUtils.clamp(settings.pitch, settings.pitchMin, settings.pitchMax);
    this.yaw += wrapDegrees(targetYaw - this.yaw) * rotationAlpha;
    this.pitch += (targetPitch - this.pitch) * rotationAlpha;

    this.pivot.copy(this.mainPlayer.mesh.position);
    this.pivot.y += settings.targetHeight;

    if (this.smoothedPivot) this.smoothedPivot.lerp(this.pivot, damp(settings.followLag, delta));
    else this.smoothedPivot = this.pivot.clone();

    const yaw = THREE.MathUtils.degToRad(this.yaw);
    const pitch = THREE.MathUtils.degToRad(this.pitch);

    this.direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    this.right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this.target.copy(this.smoothedPivot).addScaledVector(this.right, settings.shoulderOffset);

    const distance = this.resolveDistance(THREE.MathUtils.clamp(settings.distance, settings.distanceMin, settings.distanceMax));

    this.camera.position.copy(this.target).addScaledVector(this.direction, distance);
    this.camera.position.add(this.updateShake(delta));
    this.camera.lookAt(this.target);
    this.camera.rotateZ(THREE.MathUtils.degToRad(settings.roll));
  }

  private resolveDistance(distance: number): number {
    if (!this.settings.collisionEnabled) return distance;

    this.raycaster.set(this.target, this.direction);
    this.raycaster.far = distance + this.settings.collisionPadding;

    const hit = this.raycaster.intersectObject(this.obstacles, true)[0];
    if (!hit) return distance;

    return Math.max(Math.min(distance, hit.distance - this.settings.collisionPadding), this.settings.near * 2);
  }

  private updateShake(delta: number): THREE.Vector3 {
    if (this.shakeTrauma <= 0) return this.shakeOffset.set(0, 0, 0);

    const { shakeAmplitude, shakeDuration, shakeFrequency } = this.settings;
    const power = this.shakeTrauma * this.shakeTrauma * shakeAmplitude;
    const phase = this.shakeTime * shakeFrequency * Math.PI * 2;

    this.shakeTime += delta;
    this.shakeTrauma = Math.max(this.shakeTrauma - delta / Math.max(shakeDuration, 0.01), 0);

    return this.shakeOffset
      .set(Math.sin(phase) + Math.sin(phase * 2.3) * 0.5, Math.sin(phase * 1.7 + 1) + Math.sin(phase * 3.1) * 0.4, Math.sin(phase * 1.3 + 2))
      .multiplyScalar(power * 0.6);
  }

  private applySettings(settings: CameraSettings): void {
    this.camera.fov = settings.fov;
    this.camera.near = settings.near;
    this.camera.far = settings.far;
    this.camera.zoom = settings.zoom;
    this.camera.updateProjectionMatrix();

    this.renderer.toneMapping = TONE_MAPPINGS[settings.toneMapping];
    this.renderer.toneMappingExposure = settings.exposure;
    if (this.renderer.getPixelRatio() !== settings.pixelRatio) this.renderer.setPixelRatio(settings.pixelRatio);

    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = settings.fogNear;
      this.scene.fog.far = settings.fogFar;
    }
  }

  private canOrbit(event: MouseEvent | WheelEvent): boolean {
    const isCanvas = event.target instanceof HTMLElement && event.target.id === SETTING_SANDBOX_MAIN_CANVAS_ID;
    const { debugCameraOrbitEnabled, debugMode } = GameStore.getState();
    return isCanvas && debugMode && debugCameraOrbitEnabled;
  }

  private handleMouseDown(event: MouseEvent): void {
    if (event.button !== 1 || !this.canOrbit(event)) return;
    event.preventDefault();
    this.orbiting = true;
    CameraStore.update("yaw", wrapDegrees(this.settings.yaw + this.autoYaw));
    this.autoYaw = 0;
  }

  private handleMouseMove(event: MouseEvent): void {
    if (!this.orbiting) return;
    const { orbitSensitivity, pitch, pitchMax, pitchMin, yaw } = this.settings;
    CameraStore.setState({
      pitch: THREE.MathUtils.clamp(pitch + event.movementY * 0.25 * orbitSensitivity, pitchMin, pitchMax),
      yaw: wrapDegrees(yaw - event.movementX * 0.5 * orbitSensitivity),
    });
  }

  private handleMouseUp(event: MouseEvent): void {
    if (event.button === 1) this.orbiting = false;
  }

  private handleWheel(event: WheelEvent): void {
    if (!this.canOrbit(event)) return;
    const { distance, distanceMax, distanceMin, zoomSensitivity } = this.settings;
    const scale = 1 + Math.sign(event.deltaY) * 0.08 * zoomSensitivity;
    CameraStore.update("distance", Number(THREE.MathUtils.clamp(distance * scale, distanceMin, distanceMax).toFixed(2)));
  }
}
