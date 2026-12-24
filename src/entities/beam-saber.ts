import * as THREE from "three/webgpu";
import { color, float, mix, normalView, uniform } from "three/tsl";
import { SABER_FIST_CURL, SABER_IGNITE_TIME } from "@config/saber";
import { TOON_SKIP_LAYER } from "@config/toon";
import { GameObject } from "@entities/game-object";
import { PlayerStore } from "@stores/player-store";
import { rotateWorld } from "@utils/bones";

const HILT_TOP = 0.058;
const BLADE_START = HILT_TOP + 0.004;
const BLADE_BODY_SEGMENTS = 8;
const BLADE_CAP_SEGMENTS = 8;
const BLADE_RADIAL_SEGMENTS = 20;
const FINGERS = ["Index", "Middle", "Ring", "Pinky"];

type GlowLayer = { core: boolean; mesh: THREE.Mesh; radius: number };

type GripPose = { bone: THREE.Bone; quaternion: THREE.Quaternion };

export class BeamSaber extends GameObject {
  public ignited = false;

  private blade: THREE.Group;
  private bladeColor = uniform(new THREE.Color());
  private bladeStart = BLADE_START;
  private flicker = uniform(1);
  private glowIntensity = uniform(1);
  private grip: GripPose[] = [];
  private hilt: THREE.Group;
  private ignition = 0;
  private layers: GlowLayer[] = [];
  private length = 0;
  private shape = "";
  private accentMaterial: THREE.MeshBasicMaterial;
  private time = 0;

  constructor() {
    super();
    this.name = "beam-saber";
    this.mesh = new THREE.Group();
    this.mesh.name = "beam-saber";
    this.accentMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.blade = new THREE.Group();
    this.blade.position.y = BLADE_START;
    this.blade.visible = false;
    this.hilt = this.createHilt();

    this.mesh.add(this.hilt, this.blade);
    this.layers = [
      { core: true, mesh: this.createLayer(this.createCoreMaterial()), radius: 0.0055 },
      { core: false, mesh: this.createLayer(this.createGlowMaterial(0.95, 1.6)), radius: 0.014 },
      { core: false, mesh: this.createLayer(this.createGlowMaterial(0.32, 3)), radius: 0.03 },
    ];
    this.layers.forEach((layer, index) => {
      layer.mesh.renderOrder = 10 + index;
      this.blade.add(layer.mesh);
    });
    this.update(0);
  }

  public attachTo(bone: THREE.Bone): void {
    this.grip = this.createGrip(bone);
    bone.add(this.mesh);
    this.update(0);
  }

  public applyGrip(): void {
    for (const { bone, quaternion } of this.grip) bone.quaternion.copy(quaternion);
  }

  public detach(): void {
    this.mesh.removeFromParent();
  }

  public getBladeAxis(target: THREE.Vector3): THREE.Vector3 {
    return target.set(0, 1, 0).applyQuaternion(this.mesh.quaternion);
  }

  public getBladeRange(): [start: number, length: number] {
    return [this.bladeStart, this.length];
  }

  public getBladeSegment(base: THREE.Vector3, tip: THREE.Vector3): number {
    const reach = this.bladeStart + this.length * this.ignition;
    this.mesh.updateWorldMatrix(true, false);
    this.mesh.localToWorld(base.set(0, this.bladeStart + this.length * 0.45 * this.ignition, 0));
    this.mesh.localToWorld(tip.set(0, reach, 0));
    return this.ignition;
  }

  public update(delta: number): void {
    const settings = PlayerStore.getState();
    const target = this.ignited ? 1 : 0;
    const step = delta / SABER_IGNITE_TIME;

    this.time += delta;
    this.ignition = target > this.ignition ? Math.min(this.ignition + step, 1) : Math.max(this.ignition - step * 0.6, 0);
    this.mesh.position.set(settings.gripOffsetX, settings.gripOffsetY, settings.gripOffsetZ);
    this.mesh.rotation.set(
      THREE.MathUtils.degToRad(settings.gripRotationX),
      THREE.MathUtils.degToRad(settings.gripRotationY),
      THREE.MathUtils.degToRad(settings.gripRotationZ),
    );

    const shape = [settings.saberLength, settings.saberBaseWidth, settings.saberTipWidth, settings.saberTipLength, settings.saberCoreWidth, settings.saberGlow].join("|");
    if (shape !== this.shape) this.rebuildBlade(shape);

    this.bladeStart = BLADE_START * settings.saberHiltScale;
    this.hilt.scale.setScalar(settings.saberHiltScale);
    this.blade.position.y = this.bladeStart;
    this.bladeColor.value.setHex(settings.saberColor);
    this.accentMaterial.color.setHex(settings.saberColor);
    this.glowIntensity.value = settings.saberGlowIntensity;
    this.flicker.value = 0.93 + Math.sin(this.time * 61) * 0.03 + Math.sin(this.time * 23.7) * 0.04;
    this.blade.visible = this.ignition > 0;
    this.blade.scale.set(1, this.ignition, 1);
  }

  public dispose(): void {
    this.detach();
    this.grip = [];
    this.mesh.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
  }

  private createGrip(hand: THREE.Bone): GripPose[] {
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion()));
    const curl = new THREE.Quaternion();
    const rest = new Map<THREE.Bone, THREE.Quaternion>();
    const curled = (name: string, amount: number): GripPose | null => {
      const bone = hand.getObjectByName(name);
      if (!(bone instanceof THREE.Bone)) return null;
      rest.set(bone, bone.quaternion.clone());
      rotateWorld(bone, curl.setFromAxisAngle(axis, -amount));
      return { bone, quaternion: bone.quaternion.clone() };
    };
    const poses = [
      ...FINGERS.flatMap((finger) => SABER_FIST_CURL.map((amount, joint) => curled(`RightHand${finger}${joint + 1}`, amount))),
      curled("RightHandThumb1", 0.5),
    ].filter((pose): pose is GripPose => pose !== null);

    rest.forEach((quaternion, bone) => bone.quaternion.copy(quaternion));
    hand.updateMatrixWorld(true);

    return poses;
  }

  private rebuildBlade(shape: string): void {
    const { saberBaseWidth, saberCoreWidth, saberGlow, saberLength, saberTipLength, saberTipWidth } = PlayerStore.getState();

    this.shape = shape;
    this.length = saberLength;
    for (const layer of this.layers) {
      const radius = layer.radius * (layer.core ? saberCoreWidth : saberGlow);
      layer.mesh.geometry.dispose();
      layer.mesh.geometry = this.createBladeGeometry(radius * saberBaseWidth, radius * saberTipWidth, saberLength, saberTipLength);
    }
  }

  private createBladeGeometry(baseRadius: number, tipRadius: number, length: number, tipLength: number): THREE.BufferGeometry {
    const cap = THREE.MathUtils.clamp(Math.max(tipLength, tipRadius), 0.0001, length);
    const body = length - cap;
    const points = [new THREE.Vector2(0, 0), new THREE.Vector2(baseRadius, 0)];

    for (let segment = 1; segment <= BLADE_BODY_SEGMENTS; segment++) {
      const t = segment / BLADE_BODY_SEGMENTS;
      points.push(new THREE.Vector2(THREE.MathUtils.lerp(baseRadius, tipRadius, t), body * t));
    }
    for (let segment = 1; segment <= BLADE_CAP_SEGMENTS; segment++) {
      const angle = (segment / BLADE_CAP_SEGMENTS) * (Math.PI / 2);
      points.push(new THREE.Vector2(segment === BLADE_CAP_SEGMENTS ? 0 : tipRadius * Math.cos(angle), body + cap * Math.sin(angle)));
    }

    return new THREE.LatheGeometry(points, BLADE_RADIAL_SEGMENTS);
  }

  private createLayer(material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.layers.enable(TOON_SKIP_LAYER);
    return mesh;
  }

  private createCoreMaterial(): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({ toneMapped: false });
    material.colorNode = mix(color(0xffffff), this.bladeColor, float(0.12)).mul(this.flicker.mul(0.15).add(0.9));
    return material;
  }

  private createGlowMaterial(strength: number, falloff: number): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      transparent: true,
    });
    const facing = normalView.z.abs().pow(falloff);
    material.colorNode = this.bladeColor.mul(facing.mul(strength).mul(this.flicker).mul(this.glowIntensity));
    return material;
  }

  private createHilt(): THREE.Group {
    const hilt = new THREE.Group();
    const body = new THREE.MeshStandardMaterial({ color: 0x2b2f3a, metalness: 0.55, roughness: 0.42, name: "saber_body" });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xc3cad6, metalness: 0.85, roughness: 0.22, name: "saber_chrome" });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x15171d, metalness: 0.1, roughness: 0.8, name: "saber_grip" });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = y;
      mesh.castShadow = true;
      hilt.add(mesh);
      return mesh;
    };

    add(new THREE.CylinderGeometry(0.0105, 0.0105, 0.07, 20), body, 0);
    for (let ring = 0; ring < 5; ring++) {
      add(new THREE.TorusGeometry(0.0108, 0.0022, 6, 20), rubber, -0.026 + ring * 0.011).rotation.x = Math.PI / 2;
    }
    add(new THREE.CylinderGeometry(0.0125, 0.0112, 0.008, 20), chrome, -0.039);
    add(new THREE.CylinderGeometry(0.0085, 0.0125, 0.01, 20), body, -0.048);
    add(new THREE.SphereGeometry(0.0085, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), chrome, -0.053);
    add(new THREE.TorusGeometry(0.0115, 0.0016, 6, 24), this.accentMaterial, -0.0335).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.0145, 0.011, 0.018, 20), chrome, 0.044);
    add(new THREE.CylinderGeometry(0.0158, 0.0145, 0.005, 20), body, 0.0555);
    add(new THREE.TorusGeometry(0.0128, 0.0015, 6, 24), this.accentMaterial, 0.036).rotation.x = Math.PI / 2;
    add(new THREE.CircleGeometry(0.0105, 20), this.accentMaterial, HILT_TOP + 0.0001).rotation.x = -Math.PI / 2;
    add(new THREE.BoxGeometry(0.006, 0.012, 0.005), this.accentMaterial, 0.022).position.z = 0.0115;
    add(new THREE.BoxGeometry(0.004, 0.02, 0.004), chrome, 0.044).position.x = 0.0145;

    return hilt;
  }
}
