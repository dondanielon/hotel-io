import * as THREE from "three/webgpu";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";

const MIXAMO_PREFIX = "mixamorig";
const HIPS = "Hips";

const loader = new FBXLoader();

const relativeQuaternion = (object: THREE.Object3D, rootInverse: THREE.Quaternion): THREE.Quaternion =>
  object.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootInverse);

const collectBones = (root: THREE.Object3D): THREE.Bone[] => {
  const bones: THREE.Bone[] = [];
  root.traverse((child) => {
    if (child instanceof THREE.Bone) bones.push(child);
  });
  return bones;
};

export async function loadMixamoClip(url: string, name: string, target: THREE.Object3D, fps = 30): Promise<THREE.AnimationClip> {
  const source = await loader.loadAsync(url);
  const clip = source.animations[0];
  if (!clip) throw new Error(`No animation in ${url}`);

  target.updateMatrixWorld(true);
  source.updateMatrixWorld(true);

  const targetRootInverse = target.getWorldQuaternion(new THREE.Quaternion()).invert();
  const sourceRootInverse = source.getWorldQuaternion(new THREE.Quaternion()).invert();
  const pairs = collectBones(target)
    .map((bone) => ({ bone, source: source.getObjectByName(`${MIXAMO_PREFIX}${bone.name}`) }))
    .filter((pair): pair is { bone: THREE.Bone; source: THREE.Object3D } => pair.source !== undefined)
    .map((pair) => ({
      ...pair,
      parentRest: relativeQuaternion(pair.bone.parent ?? target, targetRootInverse),
      sourceRestInverse: relativeQuaternion(pair.source, sourceRootInverse).invert(),
      targetRest: relativeQuaternion(pair.bone, targetRootInverse),
      values: [] as number[],
    }));

  const targetHips = target.getObjectByName(HIPS);
  const sourceHips = source.getObjectByName(`${MIXAMO_PREFIX}${HIPS}`);
  const hipsScale = targetHips && sourceHips ? targetHips.position.y / sourceHips.position.y : 1;
  const hipsValues: number[] = [];

  const mixer = new THREE.AnimationMixer(source);
  mixer.clipAction(clip).play();

  const frames = Math.max(Math.round(clip.duration * fps), 1) + 1;
  const times = new Float32Array(frames);
  const world = new Map<THREE.Object3D, THREE.Quaternion>();
  const local = new THREE.Quaternion();

  for (let frame = 0; frame < frames; frame++) {
    const time = Math.min(frame / fps, clip.duration);
    times[frame] = time;
    mixer.setTime(time);
    source.updateMatrixWorld(true);
    world.clear();

    for (const pair of pairs) {
      const rotation = relativeQuaternion(pair.source, sourceRootInverse).multiply(pair.sourceRestInverse).multiply(pair.targetRest);
      const parent = (pair.bone.parent && world.get(pair.bone.parent)) ?? pair.parentRest;

      world.set(pair.bone, rotation);
      local.copy(parent).invert().multiply(rotation);
      pair.values.push(local.x, local.y, local.z, local.w);
    }

    if (sourceHips) hipsValues.push(...sourceHips.position.clone().multiplyScalar(hipsScale).toArray());
  }

  mixer.stopAllAction();

  const tracks: THREE.KeyframeTrack[] = pairs.map((pair) => new THREE.QuaternionKeyframeTrack(`${pair.bone.name}.quaternion`, times, pair.values));
  if (targetHips && hipsValues.length) tracks.push(new THREE.VectorKeyframeTrack(`${HIPS}.position`, times, hipsValues));

  return new THREE.AnimationClip(name, clip.duration, tracks);
}
