import * as THREE from "three/webgpu";

export function calculatePlayerRotationY(
  currentRotationY: number,
  direction: THREE.Vector3,
  rotationSpeed: number,
  delta: number,
): number {
  const targetRotation = Math.atan2(direction.x, direction.z);
  let rotationDifference = targetRotation - currentRotationY;

  if (rotationDifference > Math.PI) rotationDifference -= Math.PI * 2;
  if (rotationDifference < -Math.PI) rotationDifference += Math.PI * 2;

  const smoothAngle = currentRotationY + rotationDifference * rotationSpeed * delta;

  return THREE.MathUtils.euclideanModulo(smoothAngle + Math.PI, Math.PI * 2) - Math.PI;
}
