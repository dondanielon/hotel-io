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

export function findBoneByName(root: THREE.Object3D, name: string): THREE.Bone | null {
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(name);
  let bone: THREE.Bone | null = null;

  root.traverse((child) => {
    if (bone || !(child as THREE.Bone).isBone) return;
    if (child.name === name || child.name === sanitized) bone = child as THREE.Bone;
  });

  return bone;
}

export function collectBones(root: THREE.Object3D): THREE.Bone[] {
  const bones: THREE.Bone[] = [];
  root.traverse((child) => {
    if (child instanceof THREE.Bone) bones.push(child);
  });
  return bones;
}
