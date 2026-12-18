import * as THREE from "three/webgpu";

const parentQuaternion = new THREE.Quaternion();
const worldQuaternion = new THREE.Quaternion();

export function setWorldQuaternion(bone: THREE.Object3D, quaternion: THREE.Quaternion): void {
  bone.parent?.getWorldQuaternion(parentQuaternion) ?? parentQuaternion.identity();
  bone.quaternion.copy(parentQuaternion.invert().multiply(quaternion));
  bone.updateMatrixWorld(true);
}

export function rotateWorld(bone: THREE.Object3D, rotation: THREE.Quaternion): void {
  bone.getWorldQuaternion(worldQuaternion);
  setWorldQuaternion(bone, worldQuaternion.premultiply(rotation));
}
