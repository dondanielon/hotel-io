import * as THREE from "three/webgpu";

function longestEdge(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): number {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  let longest = 0;

  for (let index = 0; index < position.count; index += 3) {
    a.fromBufferAttribute(position, index);
    b.fromBufferAttribute(position, index + 1);
    c.fromBufferAttribute(position, index + 2);

    longest = Math.max(longest, a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
  }

  return longest;
}

export function subdivideTriangles(
  geometry: THREE.BufferGeometry,
  targetEdge: number,
  maxLevels: number,
): THREE.BufferGeometry {
  let current = geometry.index ? geometry.toNonIndexed() : geometry.clone();

  for (let level = 0; level < maxLevels; level++) {
    const position = current.getAttribute("position");

    if (longestEdge(position) <= targetEdge) break;

    const source = position.array as ArrayLike<number>;
    const target = new Float32Array(position.count * 4 * 3);

    let cursor = 0;

    const push = (index: number, other: number, blend: number): void => {
      target[cursor++] = source[index * 3] * (1 - blend) + source[other * 3] * blend;
      target[cursor++] = source[index * 3 + 1] * (1 - blend) + source[other * 3 + 1] * blend;
      target[cursor++] = source[index * 3 + 2] * (1 - blend) + source[other * 3 + 2] * blend;
    };

    for (let index = 0; index < position.count; index += 3) {
      const a = index;
      const b = index + 1;
      const c = index + 2;

      push(a, a, 0);
      push(a, b, 0.5);
      push(c, a, 0.5);

      push(a, b, 0.5);
      push(b, b, 0);
      push(b, c, 0.5);

      push(c, a, 0.5);
      push(b, c, 0.5);
      push(c, c, 0);

      push(a, b, 0.5);
      push(b, c, 0.5);
      push(c, a, 0.5);
    }

    const next = new THREE.BufferGeometry();

    next.setAttribute("position", new THREE.BufferAttribute(target, 3));
    current.dispose();
    current = next;
  }

  return current;
}

export function findBoundaryEdges(geometry: THREE.BufferGeometry, precision = 4): THREE.Vector2[][] {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const factor = Math.pow(10, precision);

  const ids = new Map<string, number>();
  const points: THREE.Vector2[] = [];
  const welded: number[] = [];

  const vertex = new THREE.Vector3();

  for (let cursor = 0; cursor < count; cursor++) {
    vertex.fromBufferAttribute(position, index ? index.getX(cursor) : cursor);

    const key = `${Math.round(vertex.x * factor)}|${Math.round(vertex.y * factor)}|${Math.round(vertex.z * factor)}`;

    let id = ids.get(key);

    if (id === undefined) {
      id = points.length;
      ids.set(key, id);
      points.push(new THREE.Vector2(vertex.x, vertex.z));
    }

    welded.push(id);
  }

  const usage = new Map<string, { count: number; from: number; to: number }>();

  for (let triangle = 0; triangle < welded.length; triangle += 3) {
    const corners = [welded[triangle], welded[triangle + 1], welded[triangle + 2]];

    for (let corner = 0; corner < 3; corner++) {
      const from = corners[corner];
      const to = corners[(corner + 1) % 3];
      const key = from < to ? `${from}_${to}` : `${to}_${from}`;
      const entry = usage.get(key);

      if (entry) {
        entry.count++;
      } else {
        usage.set(key, { count: 1, from, to });
      }
    }
  }

  const edges: THREE.Vector2[][] = [];

  for (const entry of usage.values()) {
    if (entry.count !== 1) continue;

    edges.push([points[entry.from], points[entry.to]]);
  }

  return edges;
}

export function computeShoreDistances(
  geometry: THREE.BufferGeometry,
  edges: THREE.Vector2[][],
  maxDistance: number,
): Float32Array {
  const position = geometry.getAttribute("position");
  const distances = new Float32Array(position.count);

  if (edges.length === 0) {
    distances.fill(maxDistance);

    return distances;
  }

  const point = new THREE.Vector2();
  const segment = new THREE.Vector2();
  const offset = new THREE.Vector2();

  for (let index = 0; index < position.count; index++) {
    point.set(position.getX(index), position.getZ(index));

    let nearest = maxDistance;

    for (const [start, end] of edges) {
      segment.subVectors(end, start);
      offset.subVectors(point, start);

      const lengthSquared = segment.lengthSq();
      const projection = lengthSquared > 0 ? Math.min(Math.max(offset.dot(segment) / lengthSquared, 0), 1) : 0;
      const distance = offset.distanceTo(segment.multiplyScalar(projection));

      if (distance < nearest) nearest = distance;
      if (nearest === 0) break;
    }

    distances[index] = nearest;
  }

  return distances;
}

export function createRadialGrid(radius: number, innerRadius: number, innerSpacing: number, radialSegments: number): THREE.BufferGeometry {
  const rings: number[] = [];

  for (let ring = 0; ring * innerSpacing <= innerRadius; ring++) rings.push(ring * innerSpacing);
  while (rings[rings.length - 1] < radius) rings.push(Math.min(rings[rings.length - 1] * 1.08, radius));

  const positions = new Float32Array(rings.length * radialSegments * 3);
  const indices: number[] = [];

  rings.forEach((distance, ring) => {
    for (let segment = 0; segment < radialSegments; segment++) {
      const angle = (segment / radialSegments) * Math.PI * 2;
      positions.set([Math.cos(angle) * distance, 0, Math.sin(angle) * distance], (ring * radialSegments + segment) * 3);
    }
  });

  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let segment = 0; segment < radialSegments; segment++) {
      const next = (segment + 1) % radialSegments;
      const a = ring * radialSegments + segment;
      const b = ring * radialSegments + next;
      const c = a + radialSegments;
      const d = b + radialSegments;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.computeBoundingSphere();

  return geometry;
}
