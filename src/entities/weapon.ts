import * as THREE from "three/webgpu";
import { GLTF, GLTFLoader } from "three/examples/jsm/Addons.js";
import { WEAPON_GRIP_OFFSET, WEAPON_GRIP_ROTATION, WEAPON_GRIP_SCALE, WEAPON_MODELS_PATH } from "@config/weapon";
import { GameObject } from "@entities/game-object";
import { WeaponSkin } from "@root/types/enums";

const weaponLoader = new GLTFLoader();
const weaponRequests = new Map<WeaponSkin, Promise<GLTF>>();

export class Weapon extends GameObject {
  public model: GLTF;
  public skin: WeaponSkin;

  constructor(skin: WeaponSkin, model: GLTF, mesh: THREE.Group) {
    super();
    this.mesh = mesh;
    this.model = model;
    this.name = skin;
    this.skin = skin;

    this.mesh.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  public static async load(skin: WeaponSkin): Promise<Weapon> {
    let request = weaponRequests.get(skin);

    if (!request) {
      request = weaponLoader.loadAsync(`${WEAPON_MODELS_PATH}${skin}.glb`);
      weaponRequests.set(skin, request);
    }

    const model = await request;

    return new Weapon(skin, model, model.scene.clone(true));
  }

  public attachTo(bone: THREE.Bone): void {
    this.mesh.position.copy(WEAPON_GRIP_OFFSET);
    this.mesh.rotation.copy(WEAPON_GRIP_ROTATION);
    this.mesh.scale.setScalar(WEAPON_GRIP_SCALE);
    bone.add(this.mesh);
  }

  public detach(): void {
    this.mesh.removeFromParent();
  }

  public setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }
}
