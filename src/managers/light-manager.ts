import * as THREE from "three/webgpu";
import { createSkyMaterial } from "@shaders/sky-material";
import {
  LIGHT_AMBIENT_COLOR,
  LIGHT_AMBIENT_INTENSITY,
  LIGHT_HEMISPHERE_GROUND_COLOR,
  LIGHT_HEMISPHERE_INTENSITY,
  LIGHT_HEMISPHERE_SKY_COLOR,
  LIGHT_SUN_COLOR,
  LIGHT_SUN_DIRECTION,
  LIGHT_SUN_DISTANCE,
  LIGHT_SUN_INTENSITY,
  SHADOW_AREA_RADIUS,
  SHADOW_BIAS,
  SHADOW_CAMERA_FAR,
  SHADOW_CAMERA_NEAR,
  SHADOW_MAP_SIZE,
  SHADOW_NORMAL_BIAS,
} from "@config/light";
import { SCENE_BACKGROUND_COLOR, SCENE_FOG_COLOR, SCENE_FOG_FAR, SCENE_FOG_NEAR } from "@config/scene";
import { SKY_RADIUS } from "@config/sky";
import { TOON_SKIP_LAYER } from "@config/toon";
import { Player } from "@entities/player";

export class LightManager {
  private sunLight: THREE.DirectionalLight;
  private ambientLight: THREE.AmbientLight;
  private hemisphereLight: THREE.HemisphereLight;
  private sky: THREE.Mesh;
  private toLightSpace: THREE.Quaternion;
  private toWorldSpace: THREE.Quaternion;
  private texelSize: number;
  private snappedFocus: THREE.Vector3;

  constructor(
    private scene: THREE.Scene,
    private mainPlayer: Player,
  ) {
    this.sunLight = new THREE.DirectionalLight(LIGHT_SUN_COLOR, LIGHT_SUN_INTENSITY);
    this.ambientLight = new THREE.AmbientLight(LIGHT_AMBIENT_COLOR, LIGHT_AMBIENT_INTENSITY);
    this.hemisphereLight = new THREE.HemisphereLight(
      LIGHT_HEMISPHERE_SKY_COLOR,
      LIGHT_HEMISPHERE_GROUND_COLOR,
      LIGHT_HEMISPHERE_INTENSITY,
    );
    this.toWorldSpace = new THREE.Quaternion();
    this.toLightSpace = new THREE.Quaternion();
    this.texelSize = (SHADOW_AREA_RADIUS * 2) / SHADOW_MAP_SIZE;
    this.snappedFocus = new THREE.Vector3();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), createSkyMaterial());

    this.setupSceneEnvironment();
    this.setupSunLight();
    this.setupLightSpace();

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.scene.add(this.ambientLight);
    this.scene.add(this.hemisphereLight);

    this.update(0, 0);
  }

  public update(_delta: number, _elapsed: number): void {
    this.snappedFocus.copy(this.mainPlayer.mesh.position).applyQuaternion(this.toLightSpace);
    this.snappedFocus.x = Math.round(this.snappedFocus.x / this.texelSize) * this.texelSize;
    this.snappedFocus.y = Math.round(this.snappedFocus.y / this.texelSize) * this.texelSize;
    this.snappedFocus.applyQuaternion(this.toWorldSpace);

    this.sunLight.target.position.copy(this.snappedFocus);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.copy(LIGHT_SUN_DIRECTION).multiplyScalar(LIGHT_SUN_DISTANCE).add(this.snappedFocus);
    this.sky.position.set(this.mainPlayer.mesh.position.x, 0, this.mainPlayer.mesh.position.z);
  }

  private setupSceneEnvironment(): void {
    this.scene.background = new THREE.Color(SCENE_BACKGROUND_COLOR);
    this.scene.fog = new THREE.Fog(SCENE_FOG_COLOR, SCENE_FOG_NEAR, SCENE_FOG_FAR);
    this.sky.name = "sky";
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.sky.layers.enable(TOON_SKIP_LAYER);
    this.scene.add(this.sky);
  }

  private setupSunLight(): void {
    const shadowCamera = this.sunLight.shadow.camera;

    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = SHADOW_MAP_SIZE;
    this.sunLight.shadow.mapSize.height = SHADOW_MAP_SIZE;
    this.sunLight.shadow.bias = SHADOW_BIAS;
    this.sunLight.shadow.normalBias = SHADOW_NORMAL_BIAS;

    shadowCamera.left = -SHADOW_AREA_RADIUS;
    shadowCamera.right = SHADOW_AREA_RADIUS;
    shadowCamera.bottom = -SHADOW_AREA_RADIUS;
    shadowCamera.top = SHADOW_AREA_RADIUS;
    shadowCamera.near = SHADOW_CAMERA_NEAR;
    shadowCamera.far = SHADOW_CAMERA_FAR;
    shadowCamera.updateProjectionMatrix();
  }

  private setupLightSpace(): void {
    const rotation = new THREE.Matrix4().lookAt(
      LIGHT_SUN_DIRECTION,
      new THREE.Vector3(),
      this.sunLight.shadow.camera.up,
    );

    this.toWorldSpace.setFromRotationMatrix(rotation);
    this.toLightSpace.copy(this.toWorldSpace).invert();
  }
}
