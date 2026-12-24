import * as THREE from "three/webgpu";
import { TerrainManager } from "@managers/terrain-manager";
import type { TerrainBoundaryPoint } from "@root/types/terrain";
import { GameStore } from "@stores/game-store";

const BOUNDARY_OFFSET = 0.12;
const BOUNDARY_WALL_HEIGHT = 0.5;

/** Renders the editable playable area as a half-meter wall over the terrain. */
export class MapBoundsManager {
  private handles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null;
  private wall: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private lastBoundary: TerrainBoundaryPoint[] | null = null;
  private lastMode: string | null = null;
  private lastPreview: TerrainBoundaryPoint | null = null;
  private unsubscribe: () => void;

  constructor(
    private scene: THREE.Scene,
    private terrain: TerrainManager,
  ) {
    this.unsubscribe = GameStore.subscribe(() => this.sync());
    this.sync();
  }

  public dispose(): void {
    this.unsubscribe();
    this.removeWall();
  }

  private sync(): void {
    const { boundaryDisplayMode, boundaryPreviewPoint, terrainBoundary } = GameStore.getState();
    if (this.lastMode === boundaryDisplayMode && this.lastBoundary === terrainBoundary && this.lastPreview === boundaryPreviewPoint) return;
    this.lastMode = boundaryDisplayMode;
    this.lastBoundary = terrainBoundary;
    this.lastPreview = boundaryPreviewPoint;

    if (boundaryDisplayMode === "hidden" || terrainBoundary.length < 2) {
      this.removeWall();
      return;
    }

    const boundary = this.terrain.setBoundary(terrainBoundary);
    if (boundary.some((point, index) => point.y !== terrainBoundary[index]?.y)) {
      GameStore.update("terrainBoundary", boundary);
      return;
    }

    const displayedBoundary = boundaryDisplayMode === "edit" && boundaryPreviewPoint
      ? this.terrain.getBoundaryWithInsertedPoint(new THREE.Vector3(boundaryPreviewPoint.x, boundaryPreviewPoint.y, boundaryPreviewPoint.z))
      : boundary;

    if (!this.wall) {
      const material = new THREE.MeshBasicMaterial({ color: 0x00ff9d, depthTest: false, opacity: 0.38, side: THREE.DoubleSide, transparent: true });
      this.wall = new THREE.Mesh(new THREE.BufferGeometry(), material);
      this.wall.name = "terrain-boundary-debug-wall";
      this.wall.renderOrder = 100;
      this.scene.add(this.wall);
    }

    this.wall.geometry.dispose();
    this.wall.geometry = this.createWallGeometry(displayedBoundary);
    this.wall.material.color.set(boundaryDisplayMode === "edit" ? 0xffbf3f : 0x00ff9d);
    this.syncHandles(boundary, boundaryDisplayMode);
  }

  private createWallGeometry(boundary: TerrainBoundaryPoint[]): THREE.BufferGeometry {
    const positions: number[] = [];
    for (let index = 0; index < boundary.length; index += 1) {
      const start = boundary[index];
      const end = boundary[(index + 1) % boundary.length];
      const startBottom = new THREE.Vector3(start.x, start.y + BOUNDARY_OFFSET, start.z);
      const endBottom = new THREE.Vector3(end.x, end.y + BOUNDARY_OFFSET, end.z);
      const startTop = startBottom.clone().setY(startBottom.y + BOUNDARY_WALL_HEIGHT);
      const endTop = endBottom.clone().setY(endBottom.y + BOUNDARY_WALL_HEIGHT);
      positions.push(
        ...startBottom.toArray(), ...endBottom.toArray(), ...endTop.toArray(),
        ...startBottom.toArray(), ...endTop.toArray(), ...startTop.toArray(),
      );
    }
    return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  }

  private syncHandles(boundary: TerrainBoundaryPoint[], mode: string): void {
    if (!this.handles) {
      this.handles = new THREE.Points(
        new THREE.BufferGeometry(),
        new THREE.PointsMaterial({ color: 0xffffff, depthTest: false, size: 0.24, sizeAttenuation: true }),
      );
      this.handles.name = "terrain-boundary-debug-handles";
      this.handles.renderOrder = 101;
      this.scene.add(this.handles);
    }

    this.handles.geometry.dispose();
    this.handles.geometry = new THREE.BufferGeometry().setFromPoints(
      boundary.map((point) => new THREE.Vector3(point.x, point.y + BOUNDARY_OFFSET + BOUNDARY_WALL_HEIGHT, point.z)),
    );
    this.handles.visible = mode === "edit";
  }

  private removeWall(): void {
    if (!this.wall) return;
    this.wall.removeFromParent();
    this.wall.geometry.dispose();
    this.wall.material.dispose();
    this.wall = null;
    if (this.handles) {
      this.handles.removeFromParent();
      this.handles.geometry.dispose();
      this.handles.material.dispose();
      this.handles = null;
    }
  }
}
