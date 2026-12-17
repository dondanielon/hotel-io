import * as THREE from "three/webgpu";
import { createToonMaterial, ToonMaterialOptions } from "@shaders/toon-material";
import { TOON_RESCAN_INTERVAL, TOON_SKIP_LAYER } from "@shared/constants";

function isShadeable(material: THREE.Material): boolean {
  const candidate = material as THREE.Material & {
    isMeshLambertMaterial?: boolean;
    isMeshPhongMaterial?: boolean;
    isMeshPhysicalMaterial?: boolean;
    isMeshStandardMaterial?: boolean;
  };

  if (!material.visible) return false;

  return Boolean(
    candidate.isMeshStandardMaterial ||
      candidate.isMeshPhysicalMaterial ||
      candidate.isMeshPhongMaterial ||
      candidate.isMeshLambertMaterial,
  );
}

export class ToonManager {
  private converted: WeakSet<THREE.Mesh>;
  private materials: Map<THREE.Material, THREE.MeshToonNodeMaterial>;
  private overrides: Map<THREE.Object3D, ToonMaterialOptions>;
  private rescanTimer: number;

  constructor(private scene: THREE.Scene) {
    this.converted = new WeakSet();
    this.materials = new Map();
    this.overrides = new Map();
    this.rescanTimer = 0;

    this.apply(this.scene);
  }

  public update(delta: number, _elapsed: number): void {
    this.rescanTimer -= delta;

    if (this.rescanTimer > 0) return;

    this.rescanTimer = TOON_RESCAN_INTERVAL;
    this.apply(this.scene);
  }

  public configure(root: THREE.Object3D, options: ToonMaterialOptions): void {
    this.overrides.set(root, options);
    this.apply(root);
  }

  public apply(root: THREE.Object3D): void {
    const pending: THREE.Mesh[] = [];

    root.traverse((child) => {
      const mesh = child as THREE.Mesh;

      if (!mesh.isMesh || this.converted.has(mesh)) return;
      if (mesh.layers.isEnabled(TOON_SKIP_LAYER)) return;

      pending.push(mesh);
    });

    for (const mesh of pending) {
      this.converted.add(mesh);
      mesh.material = this.toonify(mesh.material, this.resolveOptions(mesh));
    }
  }

  public dispose(): void {
    for (const material of this.materials.values()) {
      material.dispose();
    }

    this.materials.clear();
    this.overrides.clear();
  }

  private resolveOptions(mesh: THREE.Mesh): ToonMaterialOptions {
    const chain: THREE.Object3D[] = [];

    let current: THREE.Object3D | null = mesh;

    while (current) {
      chain.unshift(current);
      current = current.parent;
    }

    let options: ToonMaterialOptions = {};

    for (const node of chain) {
      const override = this.overrides.get(node);
      if (override) options = { ...options, ...override };
    }

    return options;
  }

  private toonify(
    material: THREE.Material | THREE.Material[],
    options: ToonMaterialOptions,
  ): THREE.Material | THREE.Material[] {
    if (Array.isArray(material)) {
      const items = material.map((item) => this.toonify(item, options) as THREE.Material);

      return items.every((item, index) => item === material[index]) ? material : items;
    }

    if (!isShadeable(material)) return material;

    const cached = this.materials.get(material);

    if (cached) return cached;

    const toon = createToonMaterial(material, options);

    this.materials.set(material, toon);

    return toon;
  }
}
