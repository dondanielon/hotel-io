import * as THREE from "three/webgpu";
import { createWaterMaterial, SHORE_ATTRIBUTE, WaterMaterial } from "@shaders/water-material";
import { TOON_SKIP_LAYER } from "@config/toon";
import {
  WATER_DEPTH_FADE,
  WATER_MATERIAL_NAMES,
  WATER_MAX_SUBDIVISIONS,
  WATER_TARGET_EDGE,
  WATER_TIME_SCALE,
} from "@config/water";
import { computeShoreDistances, findBoundaryEdges, subdivideTriangles } from "@utils/geometry";

function isWaterMaterial(material: THREE.Material | THREE.Material[]): boolean {
  if (Array.isArray(material)) return material.some(isWaterMaterial);

  return WATER_MATERIAL_NAMES.includes(material.name);
}

export class WaterManager {
  private elapsed: number;
  private surfaces: THREE.Mesh[];
  private water: WaterMaterial;

  constructor(private scene: THREE.Scene) {
    this.elapsed = 0;
    this.surfaces = [];
    this.water = createWaterMaterial();

    this.apply(this.scene);
  }

  public update(delta: number, _elapsed: number): void {
    this.elapsed += delta * WATER_TIME_SCALE;
    this.water.time.value = this.elapsed;
  }

  public apply(root: THREE.Object3D): void {
    const pending: THREE.Mesh[] = [];

    root.traverse((child) => {
      const mesh = child as THREE.Mesh;

      if (!mesh.isMesh || this.surfaces.includes(mesh)) return;
      if (!isWaterMaterial(mesh.material)) return;

      pending.push(mesh);
    });

    for (const mesh of pending) {
      this.convert(mesh);
    }
  }

  public dispose(): void {
    for (const surface of this.surfaces) {
      surface.geometry.dispose();
    }

    this.water.material.dispose();
    this.surfaces.length = 0;
  }

  private convert(mesh: THREE.Mesh): void {
    const source = mesh.geometry;
    const edges = findBoundaryEdges(source);
    const geometry = subdivideTriangles(source, WATER_TARGET_EDGE, WATER_MAX_SUBDIVISIONS);
    const distances = computeShoreDistances(geometry, edges, WATER_DEPTH_FADE);

    geometry.setAttribute(SHORE_ATTRIBUTE, new THREE.BufferAttribute(distances, 1));
    geometry.computeBoundingSphere();

    mesh.geometry = geometry;
    mesh.material = this.water.material;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 1;
    mesh.layers.enable(TOON_SKIP_LAYER);

    source.dispose();
    this.surfaces.push(mesh);
  }
}
