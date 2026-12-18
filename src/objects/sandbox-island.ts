import * as THREE from "three/webgpu";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createGrassMaterial, createTerrainMaterial, GRASS_TIP_ATTRIBUTE, GrassMaterial } from "@shaders/terrain-material";
import { createNoise2D, createRandom, fbm2D, Noise2D } from "@shared/noise";

import {
  ISLAND_BEACH_WIDTH,
  ISLAND_BOUNDARY_HEIGHT,
  ISLAND_BOUNDARY_INSET,
  ISLAND_BOUNDARY_POINTS,
  ISLAND_CHUNKS,
  ISLAND_COLORS,
  ISLAND_GRASS_DENSITY,
  ISLAND_GRASS_HEIGHT_MAX,
  ISLAND_GRASS_HEIGHT_MIN,
  ISLAND_HILL_HEIGHT,
  ISLAND_RADIUS_X,
  ISLAND_RADIUS_Z,
  ISLAND_SEA_DEPTH,
  ISLAND_SEA_SHELF,
  ISLAND_SEED,
  ISLAND_SEGMENTS,
  ISLAND_SIZE,
} from "@shared/constants";

const NOISE_KEYS = ["beach", "coast", "detail", "grass", "hills", "patch", "rock", "warpX", "warpZ"] as const;
const BEACH_SLOPE = 0.18;
const GRASS_BLADES_PER_TUFT = 4;
const GRASS_BLADE_WIDTH = 0.09;

type IslandNoise = Record<(typeof NOISE_KEYS)[number], Noise2D>;

type IslandSample = { beachEdge: number; height: number; land: number };

type RockPlacement = {
  accept: (sample: IslandSample, x: number, z: number) => boolean;
  count: number;
  height: [number, number];
  moss: boolean;
  sink: number;
  spacing: number;
  width: [number, number];
};

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const lerp = THREE.MathUtils.lerp;

export class SandboxIsland {
  public readonly boundary: Array<{ x: number; z: number }>;
  public readonly grass: THREE.Group;
  public readonly grassMaterial: GrassMaterial;
  public readonly heightMap: THREE.DataTexture;
  public readonly terrain: THREE.Group;

  private colors: Record<keyof typeof ISLAND_COLORS, THREE.Color>;
  private noise: IslandNoise;
  private paint = new THREE.Color();
  private random: () => number;
  private rocks: Array<{ radius: number; x: number; z: number }> = [];

  constructor(seed: number = ISLAND_SEED) {
    this.noise = Object.fromEntries(NOISE_KEYS.map((key, index) => [key, createNoise2D(seed * 31 + index * 977)])) as IslandNoise;
    this.random = createRandom(seed);
    this.colors = Object.fromEntries(
      Object.entries(ISLAND_COLORS).map(([key, hex]) => [key, new THREE.Color().setHex(hex)]),
    ) as Record<keyof typeof ISLAND_COLORS, THREE.Color>;

    const heights = this.sampleGrid();

    this.terrain = new THREE.Group();
    this.terrain.name = "sandbox-island";
    this.terrain.add(this.createGround(heights));
    this.terrain.add(this.createRocks());
    this.heightMap = this.createHeightMap(heights);
    this.grassMaterial = createGrassMaterial();
    this.grass = this.createGrass();
    this.boundary = this.createBoundary();
  }

  public sample(x: number, z: number): IslandSample {
    const { beach, coast, hills, warpX, warpZ } = this.noise;
    const wx = x + fbm2D(warpX, x * 0.04, z * 0.04, 2) * 3.5;
    const wz = z + fbm2D(warpZ, x * 0.04, z * 0.04, 2) * 3.5;
    const land = (1 - Math.hypot(wx / ISLAND_RADIUS_X, wz / ISLAND_RADIUS_Z)) * ISLAND_RADIUS_Z + fbm2D(coast, x * 0.09, z * 0.09, 3) * 1.1;
    const beachEdge = ISLAND_BEACH_WIDTH + fbm2D(beach, x * 0.06, z * 0.06, 2) * 2;

    if (land < 0) {
      const offshore = -land;
      const ripples = fbm2D(this.noise.detail, x * 0.15, z * 0.15, 2) * 0.12 * smoothstep(1, 4, offshore);
      return { beachEdge, height: -BEACH_SLOPE * offshore - ISLAND_SEA_DEPTH * smoothstep(4, ISLAND_SEA_SHELF, offshore) + ripples, land };
    }

    const inland = Math.max(land - beachEdge, 0);
    const shelf = smoothstep(0, 6, inland);
    const rolling = 0.9 + fbm2D(hills, x * 0.06, z * 0.06, 3) * 0.7;
    const mainHill = ISLAND_HILL_HEIGHT * Math.exp(-((x + 3) ** 2 + (z + 3) ** 2) / 50);
    const sideHill = 0.7 * Math.exp(-((x - 7) ** 2 + (z - 4) ** 2) / 25);
    const height = BEACH_SLOPE * Math.min(land, beachEdge) + shelf * (rolling + mainHill + sideHill);

    return { beachEdge, height, land };
  }

  public sampleHeight(x: number, z: number): number {
    return this.sample(x, z).height;
  }

  private sampleGrid(): Float32Array {
    const stride = ISLAND_SEGMENTS + 1;
    const spacing = ISLAND_SIZE / ISLAND_SEGMENTS;
    const heights = new Float32Array(stride * stride);

    for (let j = 0; j < stride; j++) {
      for (let i = 0; i < stride; i++) {
        heights[j * stride + i] = this.sampleHeight(-ISLAND_SIZE / 2 + i * spacing, -ISLAND_SIZE / 2 + j * spacing);
      }
    }

    return heights;
  }

  private paintGround(target: THREE.Color, x: number, z: number, sample: IslandSample, ny: number): THREE.Color {
    const { colors, noise } = this;
    const patch = fbm2D(noise.patch, x * 0.04, z * 0.04, 3) * 0.5 + 0.5;
    const fringe = fbm2D(noise.detail, x * 0.35, z * 0.35, 2);
    const inland = sample.land - sample.beachEdge;
    const grassWeight = smoothstep(-0.2, 0.5, inland + fringe * 0.5);
    const warmth = smoothstep(2.5, 0, inland) * 0.55 + smoothstep(2.6, 3.8, sample.height) * 0.3;

    target.copy(colors.grassDark).lerp(colors.grassLight, smoothstep(0.2, 0.8, patch));
    target.lerp(colors.grassWarm, THREE.MathUtils.clamp(warmth, 0, 1));

    if (grassWeight < 1) {
      const sand = this.paint.copy(colors.sand).lerp(colors.sandWet, smoothstep(0.35, 0, sample.height));
      sand.lerp(colors.sandDeep, smoothstep(0, -3, sample.height));
      target.lerp(sand, 1 - grassWeight);
    }

    return target.lerp(colors.rockLight, smoothstep(0.75, 0.6, ny));
  }

  private createGround(heights: Float32Array): THREE.Group {
    const stride = ISLAND_SEGMENTS + 1;
    const spacing = ISLAND_SIZE / ISLAND_SEGMENTS;
    const half = ISLAND_SIZE / 2;
    const positions = new Float32Array(stride * stride * 3);
    const normals = new Float32Array(stride * stride * 3);
    const colors = new Float32Array(stride * stride * 3);
    const normal = new THREE.Vector3();
    const color = new THREE.Color();
    const at = (i: number, j: number): number =>
      heights[THREE.MathUtils.clamp(j, 0, ISLAND_SEGMENTS) * stride + THREE.MathUtils.clamp(i, 0, ISLAND_SEGMENTS)];

    for (let j = 0; j < stride; j++) {
      for (let i = 0; i < stride; i++) {
        const index = j * stride + i;
        const x = -half + i * spacing;
        const z = -half + j * spacing;

        normal.set(at(i - 1, j) - at(i + 1, j), 2 * spacing, at(i, j - 1) - at(i, j + 1)).normalize();
        normal.toArray(normals, index * 3);
        positions.set([x, heights[index], z], index * 3);
        this.paintGround(color, x, z, this.sample(x, z), normal.y).toArray(colors, index * 3);
      }
    }

    const ground = new THREE.Group();
    const material = createTerrainMaterial();
    const cells = ISLAND_SEGMENTS / ISLAND_CHUNKS;

    ground.name = "Ground";

    for (let cz = 0; cz < ISLAND_CHUNKS; cz++) {
      for (let cx = 0; cx < ISLAND_CHUNKS; cx++) {
        const mesh = new THREE.Mesh(this.createChunk(cx * cells, cz * cells, cells, positions, normals, colors), material);
        mesh.name = `Ground_${cx}_${cz}`;
        ground.add(mesh);
      }
    }

    return ground;
  }

  private createChunk(
    startX: number,
    startZ: number,
    cells: number,
    positions: Float32Array,
    normals: Float32Array,
    colors: Float32Array,
  ): THREE.BufferGeometry {
    const stride = ISLAND_SEGMENTS + 1;
    const side = cells + 1;
    const chunkPositions = new Float32Array(side * side * 3);
    const chunkNormals = new Float32Array(side * side * 3);
    const chunkColors = new Float32Array(side * side * 3);
    const indices: number[] = [];

    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const source = ((startZ + j) * stride + startX + i) * 3;
        const target = (j * side + i) * 3;

        chunkPositions.set(positions.subarray(source, source + 3), target);
        chunkNormals.set(normals.subarray(source, source + 3), target);
        chunkColors.set(colors.subarray(source, source + 3), target);
      }
    }

    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const a = j * side + i;
        const b = a + 1;
        const c = a + side;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.BufferAttribute(chunkPositions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(chunkNormals, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(chunkColors, 3));
    geometry.computeBoundingSphere();

    return geometry;
  }

  private createHeightMap(heights: Float32Array): THREE.DataTexture {
    const stride = ISLAND_SEGMENTS + 1;
    const data = new Uint16Array(stride * stride * 4);

    for (let index = 0; index < heights.length; index++) {
      data[index * 4] = THREE.DataUtils.toHalfFloat(heights[index]);
      data[index * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
    }

    const texture = new THREE.DataTexture(data, stride, stride, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;

    return texture;
  }

  private createGrass(): THREE.Group {
    const group = new THREE.Group();
    const spacing = 1 / Math.sqrt(ISLAND_GRASS_DENSITY);
    const cellSize = ISLAND_SIZE / ISLAND_CHUNKS;
    const half = ISLAND_SIZE / 2;
    const color = new THREE.Color();
    const tint = new THREE.Color();

    group.name = "island-grass";

    for (let cz = 0; cz < ISLAND_CHUNKS; cz++) {
      for (let cx = 0; cx < ISLAND_CHUNKS; cx++) {
        const positions: number[] = [];
        const colors: number[] = [];
        const tips: number[] = [];

        for (let z = -half + cz * cellSize; z < -half + (cz + 1) * cellSize; z += spacing) {
          for (let x = -half + cx * cellSize; x < -half + (cx + 1) * cellSize; x += spacing) {
            const px = x + (this.random() - 0.5) * spacing;
            const pz = z + (this.random() - 0.5) * spacing;
            const sample = this.sample(px, pz);
            const inland = sample.land - sample.beachEdge;
            const clumping = fbm2D(this.noise.grass, px * 0.12, pz * 0.12, 2) * 0.5 + 0.5;

            if (inland < 0.8 || this.random() > 0.35 + clumping * 0.65) continue;
            if (this.rocks.some((rock) => Math.hypot(rock.x - px, rock.z - pz) < rock.radius * 0.9)) continue;

            const height = lerp(ISLAND_GRASS_HEIGHT_MIN, ISLAND_GRASS_HEIGHT_MAX, clumping) * smoothstep(0.8, 2.5, inland);
            this.paintGround(color, px, pz, sample, 1);
            this.pushTuft(positions, colors, tips, px, sample.height - 0.04, pz, height, color, tint);
          }
        }

        if (positions.length === 0) continue;

        const geometry = new THREE.BufferGeometry();
        const normals = new Float32Array(positions.length);
        for (let index = 1; index < normals.length; index += 3) normals[index] = 1;

        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
        geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geometry.setAttribute(GRASS_TIP_ATTRIBUTE, new THREE.Float32BufferAttribute(tips, 1));
        geometry.computeBoundingSphere();

        const mesh = new THREE.Mesh(geometry, this.grassMaterial.material);
        mesh.name = `Grass_${cx}_${cz}`;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }

    return group;
  }

  private pushTuft(
    positions: number[],
    colors: number[],
    tips: number[],
    x: number,
    y: number,
    z: number,
    height: number,
    ground: THREE.Color,
    tint: THREE.Color,
  ): void {
    for (let blade = 0; blade < GRASS_BLADES_PER_TUFT; blade++) {
      const yaw = this.random() * Math.PI * 2;
      const lean = 0.15 + this.random() * 0.35;
      const tall = height * lerp(0.65, 1, this.random());
      const width = GRASS_BLADE_WIDTH * lerp(0.8, 1.2, this.random());
      const ox = x + (this.random() - 0.5) * 0.18;
      const oz = z + (this.random() - 0.5) * 0.18;
      const sideX = Math.cos(yaw) * width * 0.5;
      const sideZ = -Math.sin(yaw) * width * 0.5;
      const leanX = Math.sin(yaw) * lean * tall;
      const leanZ = Math.cos(yaw) * lean * tall;

      const point = (t: number, side: number): number[] => {
        const narrow = 1 - t * 0.75;
        return [ox + sideX * side * narrow + leanX * t * t, y + tall * t, oz + sideZ * side * narrow + leanZ * t * t];
      };

      const shade = (t: number): number[] => {
        tint.copy(ground).multiplyScalar(lerp(0.62, 1.12, t)).lerp(this.colors.grassWarm, t * 0.18);
        return [tint.r, tint.g, tint.b];
      };

      const vertices: Array<[number[], number]> = [
        [point(0, -1), 0], [point(0, 1), 0], [point(0.5, -1), 0.5],
        [point(0, 1), 0], [point(0.5, 1), 0.5], [point(0.5, -1), 0.5],
        [point(0.5, -1), 0.5], [point(0.5, 1), 0.5], [point(1, 0), 1],
      ];

      for (const [position, t] of vertices) {
        positions.push(...position);
        colors.push(...shade(t));
        tips.push(t);
      }
    }
  }

  private createRocks(): THREE.Mesh {
    const pieces: THREE.BufferGeometry[] = [];
    const placements: RockPlacement[] = [
      {
        accept: (sample, x, z) => sample.land > 0.5 && sample.land < 2.5 && x > 5 && z < -4,
        count: 2,
        height: [1.3, 2.4],
        moss: true,
        sink: 0.4,
        spacing: 0.4,
        width: [1.4, 2.4],
      },
      {
        accept: (sample) => sample.land < -4 && sample.land > -8,
        count: 2,
        height: [1.5, 2.6],
        moss: true,
        sink: 0.6,
        spacing: 10,
        width: [1, 1.8],
      },
      {
        accept: (sample) => sample.land - sample.beachEdge > 2.5 && sample.height > 1,
        count: 4,
        height: [0.6, 1.2],
        moss: true,
        sink: 0.25,
        spacing: 6,
        width: [0.5, 1.1],
      },
      {
        accept: (sample) => sample.land > -1.5 && sample.land < sample.beachEdge - 1,
        count: 4,
        height: [0.3, 0.6],
        moss: false,
        sink: 0.12,
        spacing: 4,
        width: [0.35, 0.8],
      },
    ];

    for (const placement of placements) {
      let remaining = placement.count;

      for (let attempt = 0; attempt < placement.count * 200 && remaining > 0; attempt++) {
        const x = (this.random() * 2 - 1) * (ISLAND_RADIUS_X + 10);
        const z = (this.random() * 2 - 1) * (ISLAND_RADIUS_Z + 10);
        const sample = this.sample(x, z);

        if (!placement.accept(sample, x, z)) continue;

        const width = lerp(placement.width[0], placement.width[1], this.random());
        if (this.rocks.some((rock) => Math.hypot(rock.x - x, rock.z - z) < rock.radius + width + placement.spacing)) continue;

        const tall = lerp(placement.height[0], placement.height[1], this.random());
        const base = Math.min(
          sample.height,
          this.sampleHeight(x + width, z),
          this.sampleHeight(x - width, z),
          this.sampleHeight(x, z + width),
          this.sampleHeight(x, z - width),
        );

        pieces.push(this.createRock(x, base - placement.sink, z, width, tall, placement.moss));
        this.rocks.push({ radius: width, x, z });
        remaining--;
      }
    }

    const material = new THREE.MeshStandardMaterial({ name: "island_rock", roughness: 1, vertexColors: true });
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material);

    pieces.forEach((piece) => piece.dispose());
    mesh.name = "Rocks";

    return mesh;
  }

  private createRock(x: number, y: number, z: number, width: number, height: number, moss: boolean): THREE.BufferGeometry {
    const source = new THREE.IcosahedronGeometry(1, 3);
    source.deleteAttribute("normal");
    source.deleteAttribute("uv");

    const geometry = mergeVertices(source);
    const position = geometry.getAttribute("position");
    const vertex = new THREE.Vector3();
    const offset = this.random() * 100;

    source.dispose();

    for (let index = 0; index < position.count; index++) {
      vertex.fromBufferAttribute(position, index);

      const lumps = fbm2D(this.noise.rock, vertex.x * 0.9 + vertex.z * 0.5 + offset, vertex.y * 0.9 - vertex.z * 0.4 + offset, 3);
      const facets = Math.abs(this.noise.rock(vertex.x * 2.2 + offset, vertex.z * 2.2 + vertex.y * 1.4));
      vertex.multiplyScalar(1 + lumps * 0.22 - facets * 0.08);
      vertex.y = vertex.y > 0.35 ? 0.35 + (vertex.y - 0.35) * 0.55 : Math.max(vertex.y, -0.6);

      position.setXYZ(index, vertex.x, vertex.y + 0.6, vertex.z);
    }

    const transform = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler((this.random() - 0.5) * 0.2, this.random() * Math.PI * 2, (this.random() - 0.5) * 0.2)),
      new THREE.Vector3(width, height / 1.6, width * lerp(0.7, 1.1, this.random())),
    );

    geometry.applyMatrix4(transform);
    geometry.computeVertexNormals();

    const normals = geometry.getAttribute("normal");
    const colors = new Float32Array(position.count * 3);
    const color = new THREE.Color();
    const tint = lerp(0.92, 1.06, this.random());

    for (let index = 0; index < position.count; index++) {
      const up = normals.getY(index);
      const grain = fbm2D(this.noise.detail, position.getX(index) * 0.8 + position.getY(index), position.getZ(index) * 0.8, 2);

      color.copy(this.colors.rockDark).lerp(this.colors.rockLight, smoothstep(-0.3, 0.6, up + grain * 0.35));
      if (moss) color.lerp(this.colors.moss, smoothstep(0.7, 0.88, up + grain * 0.1));
      color.multiplyScalar(tint).toArray(colors, index * 3);
    }

    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    return geometry;
  }

  private createBoundary(): Array<{ x: number; z: number }> {
    const points: Array<{ x: number; z: number }> = [];
    const step = 0.25;

    for (let index = 0; index < ISLAND_BOUNDARY_POINTS; index++) {
      const angle = (index / ISLAND_BOUNDARY_POINTS) * Math.PI * 2;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);

      let radius = 0;
      while (radius < ISLAND_SIZE / 2 && this.sampleHeight(dx * (radius + step), dz * (radius + step)) > ISLAND_BOUNDARY_HEIGHT) {
        radius += step;
      }

      const inset = Math.max(radius - ISLAND_BOUNDARY_INSET, 0);
      points.push({ x: dx * inset, z: dz * inset });
    }

    return points;
  }
}
