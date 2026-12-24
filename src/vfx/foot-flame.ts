import * as THREE from "three/webgpu";
import { color, mix, mx_noise_float, normalView, positionLocal, smoothstep, uniform, vec3 } from "three/tsl";
import { DASH_FIRE_CORE_COLOR, DASH_FIRE_LENGTH, DASH_FIRE_RADIUS, DASH_FIRE_RISE } from "@config/dash";
import { TOON_SKIP_LAYER } from "@config/toon";

const FORWARD = new THREE.Vector3(0, 0, 1);

export class FootFlame {
  public readonly mesh: THREE.Mesh;

  private direction = new THREE.Vector3();
  private flameColor = uniform(new THREE.Color());
  private intensity = uniform(0);
  private time = uniform(0);
  private visibility = 0;

  constructor() {
    const geometry = new THREE.SphereGeometry(1, 24, 16);
    const position = geometry.getAttribute("position");
    geometry.translate(0, 0, 1);
    for (let index = 0; index < position.count; index++) {
      const taper = Math.pow(1 - THREE.MathUtils.clamp(position.getZ(index) / 2, 0, 1), 0.85);
      position.setXY(index, position.getX(index) * taper, position.getY(index) * taper);
    }
    geometry.computeVertexNormals();

    this.mesh = new THREE.Mesh(geometry, this.createMaterial());
    this.mesh.name = "foot-flame";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
    this.mesh.layers.enable(TOON_SKIP_LAYER);
  }

  public get strength(): number {
    return this.visibility;
  }

  public update(delta: number, active: boolean, foot: THREE.Vector3, backward: THREE.Vector3, size: number, hex: number, intensity: number): void {
    const target = active ? 1 : 0;

    this.visibility += (target - this.visibility) * (1 - Math.exp(-delta * (active ? 18 : 7)));
    this.time.value += delta;
    this.flameColor.value.setHex(hex);
    this.intensity.value = this.visibility * intensity;
    this.mesh.visible = this.visibility > 0.01;

    if (!this.mesh.visible) return;

    const length = DASH_FIRE_LENGTH * size * (0.85 + 0.15 * Math.sin(this.time.value * 31));
    this.direction.copy(backward).setY(0).normalize();
    this.direction.y = DASH_FIRE_RISE;
    this.direction.normalize();

    this.mesh.position.copy(foot);
    this.mesh.quaternion.setFromUnitVectors(FORWARD, this.direction);
    this.mesh.scale.set(DASH_FIRE_RADIUS * size, DASH_FIRE_RADIUS * size * 1.1, (length * this.visibility) / 2);
  }

  private createMaterial(): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: true,
    });
    const along = positionLocal.z.div(2).clamp(0, 1);
    const flicker = mx_noise_float(vec3(positionLocal.x.mul(2.2), positionLocal.y.mul(2.2), positionLocal.z.mul(1.6).sub(this.time.mul(7))));
    const tongues = flicker.mul(0.5).add(0.5);
    const facing = normalView.z.abs().pow(1.2);
    const body = facing.mul(along.oneMinus().pow(1.4)).mul(smoothstep(along, along.add(0.35), tongues.mul(1.1)));
    const core = facing.pow(3).mul(along.oneMinus().pow(3));
    const tint = mix(color(DASH_FIRE_CORE_COLOR), this.flameColor, along.mul(1.6).add(tongues.mul(0.3)).clamp(0, 1));

    material.colorNode = tint.mul(body.mul(1.6)).add(color(0xffffff).mul(core.mul(0.8))).mul(this.intensity);

    return material;
  }
}
