import * as THREE from "three/webgpu";
import { TERRAIN_RAY_DISTANCE } from "@config/island";
import type { TerrainBoundaryPoint } from "@root/types/terrain";

export type TerrainSample = {
  point: THREE.Vector3;
  normal: THREE.Vector3;
};

export class TerrainManager {
  private raycaster: THREE.Raycaster;
  private groundMeshes: THREE.Mesh[];
  private origin: THREE.Vector3;
  private down: THREE.Vector3;
  private rayOriginHeight: number;
  private boundary: TerrainBoundaryPoint[];

  constructor(
    private map: THREE.Object3D,
  ) {
    this.raycaster = new THREE.Raycaster();
    this.groundMeshes = [];
    this.origin = new THREE.Vector3();
    this.down = new THREE.Vector3(0, -1, 0);
    this.boundary = [];

    this.map.updateMatrixWorld(true);
    this.map.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) this.groundMeshes.push(mesh);
    });

    const bounds = new THREE.Box3().setFromObject(this.map);
    this.rayOriginHeight = bounds.max.y + 1;
  }

  public update(_delta: number, _elapsed: number): void {}

  public sampleAt(x: number, z: number): TerrainSample | null {
    this.origin.set(x, this.rayOriginHeight, z);
    this.raycaster.set(this.origin, this.down);
    this.raycaster.far = TERRAIN_RAY_DISTANCE;

    const intersects = this.raycaster.intersectObjects(this.groundMeshes, false);

    return intersects.length > 0 ? this.toSample(intersects[0]) : null;
  }

  public sampleFromCamera(mouseLocation: THREE.Vector2, camera: THREE.Camera): TerrainSample | null {
    this.raycaster.setFromCamera(mouseLocation, camera);
    this.raycaster.far = Infinity;

    const intersects = this.raycaster.intersectObjects(this.groundMeshes, false);
    return intersects.length > 0 ? this.toSample(intersects[0]) : null;
  }

  public getHeightAt(x: number, z: number, defaultHeight: number = 0): number {
    return this.sampleAt(x, z)?.point.y ?? defaultHeight;
  }

  public setBoundary(points: Array<Pick<TerrainBoundaryPoint, "x" | "z">>): TerrainBoundaryPoint[] {
    this.boundary = points.map((point) => ({
      x: point.x,
      y: this.sampleAt(point.x, point.z)?.point.y ?? 0,
      z: point.z,
    }));
    return this.getBoundary();
  }

  public getBoundary(): TerrainBoundaryPoint[] {
    return this.boundary.map((point) => ({ ...point }));
  }

  public addBoundaryPoint(point: THREE.Vector3): TerrainBoundaryPoint[] {
    return this.setBoundary(this.getBoundaryWithInsertedPoint(point));
  }

  public getBoundaryWithInsertedPoint(point: THREE.Vector3): TerrainBoundaryPoint[] {
    if (this.boundary.length < 2) return [...this.boundary, { x: point.x, y: point.y, z: point.z }];

    let insertAfter = 0;
    let nearestDistance = Infinity;
    for (let index = 0; index < this.boundary.length; index += 1) {
      const start = this.boundary[index];
      const end = this.boundary[(index + 1) % this.boundary.length];
      const distance = this.distanceToSegmentSquared(point.x, point.z, start.x, start.z, end.x, end.z);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        insertAfter = index;
      }
    }

    const next = this.getBoundary();
    next.splice(insertAfter + 1, 0, { x: point.x, y: point.y, z: point.z });
    return next;
  }

  public isPointWithinBoundary(point: THREE.Vector3): boolean {
    if (this.boundary.length < 3) return true;

    let inside = false;
    for (let current = 0, previous = this.boundary.length - 1; current < this.boundary.length; previous = current++) {
      const a = this.boundary[current];
      const b = this.boundary[previous];
      const crosses = (a.z > point.z) !== (b.z > point.z)
        && point.x < ((b.x - a.x) * (point.z - a.z)) / (b.z - a.z) + a.x;
      if (crosses) inside = !inside;
    }

    return inside;
  }

  public isTerrainObject(object: THREE.Object3D): boolean {
    return this.groundMeshes.includes(object as THREE.Mesh);
  }

  private distanceToSegmentSquared(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
    const dx = bx - ax;
    const dz = bz - az;
    const lengthSquared = dx * dx + dz * dz;
    const ratio = lengthSquared === 0 ? 0 : THREE.MathUtils.clamp(((px - ax) * dx + (pz - az) * dz) / lengthSquared, 0, 1);
    const closestX = ax + dx * ratio;
    const closestZ = az + dz * ratio;
    return (px - closestX) ** 2 + (pz - closestZ) ** 2;
  }

  private toSample(intersection: THREE.Intersection): TerrainSample {
    const normal = intersection.normal
      ? intersection.normal.clone().transformDirection(intersection.object.matrixWorld).normalize()
      : new THREE.Vector3(0, 1, 0);

    return { point: intersection.point.clone(), normal };
  }
}
