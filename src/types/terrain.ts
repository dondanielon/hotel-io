export type BoundaryDisplayMode = "hidden" | "view" | "edit";

export interface TerrainBoundaryPoint {
  x: number;
  y: number;
  z: number;
}

export type HeightSampler = (x: number, z: number) => number;
