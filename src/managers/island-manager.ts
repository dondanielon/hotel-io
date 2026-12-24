import * as THREE from "three/webgpu";
import { createOceanMaterial, OceanMaterial } from "@shaders/ocean-material";
import { ISLAND_SIZE } from "@config/island";
import { OCEAN_RADIAL_SEGMENTS, OCEAN_RADIUS } from "@config/ocean";
import { TOON_SKIP_LAYER } from "@config/toon";
import { SandboxIsland } from "@entities/sandbox-island";
import { createRadialGrid } from "@utils/geometry";

export class IslandManager {
  private ocean: OceanMaterial;
  private oceanMesh: THREE.Mesh;

  constructor(
    private scene: THREE.Scene,
    private island: SandboxIsland,
  ) {
    this.ocean = createOceanMaterial(this.island.heightMap, ISLAND_SIZE);
    this.oceanMesh = new THREE.Mesh(createRadialGrid(OCEAN_RADIUS, ISLAND_SIZE * 0.7, 0.8, OCEAN_RADIAL_SEGMENTS), this.ocean.material);
    this.oceanMesh.name = "ocean";
    this.oceanMesh.renderOrder = 1;
    this.oceanMesh.layers.enable(TOON_SKIP_LAYER);
    this.island.grass.traverse((child) => child.layers.enable(TOON_SKIP_LAYER));

    this.scene.add(this.island.grass);
    this.scene.add(this.oceanMesh);
  }

  public update(_delta: number, elapsed: number): void {
    this.ocean.time.value = elapsed;
    this.island.grassMaterial.time.value = elapsed;
  }

  public dispose(): void {
    this.oceanMesh.removeFromParent();
    this.oceanMesh.geometry.dispose();
    this.ocean.material.dispose();
  }
}
