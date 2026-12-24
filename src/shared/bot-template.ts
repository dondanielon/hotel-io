import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import { rotateWorld } from "@shared/skeleton";
import { findBoneByName } from "@shared/utils";
import { COMBAT_ARM_DROP } from "@shared/constants";

export type BotTemplate = { height: number; model: THREE.Object3D };

const DOWN = new THREE.Vector3(0, -1, 0);

const templates = new Map<string, Promise<BotTemplate>>();

export function loadBotTemplate(loader: GLTFLoader, url: string, reference: THREE.Object3D): Promise<BotTemplate> {
  let template = templates.get(url);
  if (!template) {
    template = createTemplate(loader, url, reference);
    templates.set(url, template);
  }
  return template;
}

async function createTemplate(loader: GLTFLoader, url: string, reference: THREE.Object3D): Promise<BotTemplate> {
  const model = (await loader.loadAsync(url)).scene;

  model.updateMatrixWorld(true);
  lowerArms(model);

  const botHead = boneHeight(model, "mixamorig:Head");
  const referenceHead = boneHeight(reference, "Head") - reference.position.y;
  const scale = botHead > 0 && referenceHead > 0 ? referenceHead / botHead : 1;
  const top = boneHeight(model, "mixamorig:HeadTop_End");

  model.scale.multiplyScalar(scale);

  return { height: (top > 0 ? top : new THREE.Box3().setFromObject(model).max.y / scale) * scale, model };
}

function lowerArms(root: THREE.Object3D): void {
  const shoulder = new THREE.Vector3();
  const hand = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const rotation = new THREE.Quaternion();

  for (const side of ["Left", "Right"]) {
    const arm = findBoneByName(root, `mixamorig:${side}Arm`);
    const wrist = findBoneByName(root, `mixamorig:${side}Hand`);
    if (!arm || !wrist) continue;

    arm.getWorldPosition(shoulder);
    wrist.getWorldPosition(hand);
    axis.subVectors(hand, shoulder).normalize().cross(DOWN);
    if (axis.lengthSq() < 1e-6) continue;

    rotateWorld(arm, rotation.setFromAxisAngle(axis.normalize(), COMBAT_ARM_DROP));
  }
  root.updateMatrixWorld(true);
}

function boneHeight(root: THREE.Object3D, name: string): number {
  const bone = findBoneByName(root, name);
  if (!bone) return 0;
  root.updateMatrixWorld(true);
  return bone.getWorldPosition(new THREE.Vector3()).y;
}
