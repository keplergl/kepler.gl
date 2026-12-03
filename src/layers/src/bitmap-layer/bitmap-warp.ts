// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {lngLatToWorld, worldToLngLat} from '@math.gl/web-mercator';

export type Point = [number, number];
export type Bounds = [number, number, number, number];

// Row-major positions in the unrotated image frame. (0,0) is its top left.
// Using image-relative positions lets bounds and rotation move the whole warp.
export type WarpGrid = {points?: Point[]};

function regularGrid(size: number): Point[] {
  return Array.from({length: size * size}, (_, i) => [
    (i % size) / (size - 1),
    Math.floor(i / size) / (size - 1)
  ]);
}
const DEFAULT_POINTS = regularGrid(3);
const PLACEMENT_HANDLES: Point[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0.5, 0.5]
];

function area(a: Point, b: Point, c: Point) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

export function validGrid(points: unknown): points is Point[] {
  if (!Array.isArray(points) || (points.length !== 9 && points.length !== 25)) return false;
  if (!points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) {
    return false;
  }
  const size = Math.sqrt(points.length);
  // Subdividing a cell into quarters scales its corner areas by 1/4.
  // Measure against the undeformed cell area to keep the same fold margin.
  const minimumArea = 4e-8 / (size - 1) ** 2;
  // A bilinear cell stays upright if its Jacobian is positive at all four corners.
  for (let row = 0; row < size - 1; row++) {
    for (let col = 0; col < size - 1; col++) {
      const i = row * size + col;
      const [a, b, c, d] = [points[i], points[i + 1], points[i + size + 1], points[i + size]];
      const turns = [area(a, b, c), area(b, c, d), area(c, d, a), area(d, a, b)];
      if (!turns.every(turn => Number.isFinite(turn) && turn > minimumArea)) return false;
    }
  }
  // A warped outer edge can also cross a distant cell without flipping a triangle.
  const border: Point[] = [];
  for (let i = 0; i < size - 1; i++) border.push(points[i]);
  for (let i = 0; i < size - 1; i++) border.push(points[i * size + size - 1]);
  for (let i = 0; i < size - 1; i++) border.push(points[points.length - 1 - i]);
  for (let i = size - 1; i > 0; i--) border.push(points[i * size]);
  for (let i = 0; i < border.length; i++) {
    const a = border[i],
      b = border[(i + 1) % border.length];
    for (let j = i + 2; j < border.length; j++) {
      if (i === 0 && j === border.length - 1) continue;
      const c = border[j],
        d = border[(j + 1) % border.length];
      if (
        [0, 1].some(
          k =>
            Math.max(a[k], b[k]) < Math.min(c[k], d[k]) ||
            Math.max(c[k], d[k]) < Math.min(a[k], b[k])
        )
      )
        continue;
      if (area(a, b, c) * area(a, b, d) <= 0 && area(c, d, a) * area(c, d, b) <= 0) return false;
    }
  }
  return true;
}

// Bilinear interpolation lets all four landmarks influence the interior of a cell.
function interpolate(points: Point[], u: number, v: number): Point {
  const cells = Math.sqrt(points.length) - 1;
  const col = Math.min(Math.floor(u * cells), cells - 1);
  const row = Math.min(Math.floor(v * cells), cells - 1);
  const i = row * (cells + 1) + col;
  const x = u * cells - col,
    y = v * cells - row;
  const topLeft = points[i],
    topRight = points[i + 1];
  const bottomLeft = points[i + cells + 1],
    bottomRight = points[i + cells + 2];
  const axis = (k: number) =>
    (1 - y) * ((1 - x) * topLeft[k] + x * topRight[k]) +
    y * ((1 - x) * bottomLeft[k] + x * bottomRight[k]);
  return [axis(0), axis(1)];
}

export function refineWarp(grid: WarpGrid): WarpGrid {
  const points = validGrid(grid?.points) ? grid.points : DEFAULT_POINTS;
  const refined = regularGrid(5).map(([u, v]) => interpolate(points, u, v));
  // Keep the accepted fit if a near-degenerate cell loses precision during subdivision.
  return {points: validGrid(refined) ? refined : points};
}

export class BitmapTransform {
  readonly points: Point[];
  readonly size: number;
  readonly deformed: boolean;
  readonly center: Point;
  readonly width: number;
  readonly height: number;
  readonly cosine: number;
  readonly sine: number;

  constructor(readonly bounds: Bounds, rotation: number, grid: WarpGrid) {
    const nw = lngLatToWorld([bounds[0], bounds[3]]);
    const se = lngLatToWorld([bounds[2], bounds[1]]);
    this.center = [(nw[0] + se[0]) / 2, (nw[1] + se[1]) / 2];
    this.width = se[0] - nw[0];
    this.height = nw[1] - se[1];
    this.cosine = Math.cos((rotation * Math.PI) / 180);
    this.sine = Math.sin((rotation * Math.PI) / 180);
    this.points = validGrid(grid?.points) ? grid.points : DEFAULT_POINTS;
    this.size = Math.sqrt(this.points.length);
    this.deformed = this.points.some(
      ([u, v], i) =>
        u !== (i % this.size) / (this.size - 1) || v !== Math.floor(i / this.size) / (this.size - 1)
    );
  }

  warpedUV([u, v]: Point): Point {
    return interpolate(this.points, u, v);
  }

  // Positive angles rotate clockwise in the Mercator plane (world Y points north).
  position([u, v]: Point): Point {
    const x = (u - 0.5) * this.width,
      y = (0.5 - v) * this.height;
    return worldToLngLat(this.fromLocal([x, y]));
  }

  fromLocal([x, y]: Point): Point {
    return [
      this.center[0] + this.cosine * x + this.sine * y,
      this.center[1] - this.sine * x + this.cosine * y
    ];
  }

  toLocal(world: Point): Point {
    const x = world[0] - this.center[0],
      y = world[1] - this.center[1];
    return [this.cosine * x - this.sine * y, this.sine * x + this.cosine * y];
  }

  extent(): Bounds {
    const positions = this.points.map(p => this.position(p));
    const xs = positions.map(p => p[0]),
      ys = positions.map(p => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  private worldAtHandle([lng, lat]: Point, handle: Point): Point {
    const reference = this.position(handle)[0];
    return lngLatToWorld([lng + 360 * Math.round((reference - lng) / 360), lat]);
  }

  get placementHandles(): Point[] {
    return PLACEMENT_HANDLES.map(uv => this.warpedUV(uv));
  }

  // Solve the bounds in the image's rotated axes. The warp coordinates stay
  // fixed. A corner scales about its opposite; the center translates the image.
  dragPlacement(index: number, geo: Point) {
    const handles = this.placementHandles;
    const handle = handles[index];
    if (!handle || !geo?.every(Number.isFinite) || Math.abs(geo[1]) > 89.9) return null;
    const [x, y] = this.toLocal(this.worldAtHandle(geo, handle));
    const dx = x - (handle[0] - 0.5) * this.width;
    const dy = y - (0.5 - handle[1]) * this.height;
    let width = this.width,
      height = this.height;
    let shift: Point = [dx, dy];
    if (index < 4) {
      const opposite = handles[(index + 2) % 4];
      const du = handle[0] - opposite[0],
        dv = opposite[1] - handle[1];
      // A warped diagonal may lie along one axis; preserve its other dimension.
      if (Math.abs(du) > 1e-12) width += dx / du;
      if (Math.abs(dv) > 1e-12) height += dy / dv;
      shift = [
        (opposite[0] - 0.5) * (this.width - width),
        (0.5 - opposite[1]) * (this.height - height)
      ];
    }
    if (width <= 0 || height <= 0) return null;
    const center = this.fromLocal(shift);
    const [west, south] = worldToLngLat([center[0] - width / 2, center[1] - height / 2]);
    const [east, north] = worldToLngLat([center[0] + width / 2, center[1] + height / 2]);
    if (east - west > 360 + 1e-8 || south < -89.9 || north > 89.9) return null;
    return {boundsWest: west, boundsSouth: south, boundsEast: east, boundsNorth: north};
  }

  get rotationHandle(): Point {
    return [0.5, Math.min(0, ...this.points.map(p => p[1])) - 0.15];
  }

  drag(index: number, geo: Point): {rotation: number} | {warpGrid: WarpGrid} | null {
    if (
      !geo?.every(Number.isFinite) ||
      Math.abs(geo[1]) > 89.9 ||
      this.width <= 0 ||
      this.height <= 0
    )
      return null;
    const rotate = index === this.points.length;
    const handle = rotate ? this.rotationHandle : this.points[index];
    if (!handle) return null;
    const world = this.worldAtHandle(geo, handle);
    const x = world[0] - this.center[0],
      y = world[1] - this.center[1];
    if (rotate) {
      if (Math.hypot(x, y) < 1e-12) return null;
      return {rotation: Math.round((Math.atan2(x, y) * 1800) / Math.PI) / 10};
    }
    const points = this.points.slice();
    const local = this.toLocal(world);
    points[index] = [0.5 + local[0] / this.width, 0.5 - local[1] / this.height];
    return validGrid(points) ? {warpGrid: {points}} : null;
  }

  // Subdivide on the globe so even the interior of a broad image follows the surface.
  subdivisions(resolution?: number): number {
    // Sample the curved interior even in a flat viewport. Refining a 3x3 grid
    // retains these same samples until the user moves one of the new handles.
    const minimum = this.deformed ? 16 / (this.size - 1) : 1;
    if (!resolution) return minimum;
    let span = 0;
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      for (const j of [i % this.size ? i - 1 : i, i >= this.size ? i - this.size : i]) {
        const q = this.points[j];
        span = Math.max(span, Math.hypot((p[0] - q[0]) * this.width, (p[1] - q[1]) * this.height));
      }
    }
    // 512 Mercator world units cover 360 degrees. Latitude varies most at the equator.
    return Math.max(minimum, Math.min(128, Math.ceil((span * 360) / (512 * resolution))));
  }

  lines(steps: number, interior: boolean): Point[][] {
    const cells = this.size - 1,
      count = cells * steps;
    const lines: Point[][] = [];
    for (let line = 0; line <= cells; line++) {
      if (!interior && line > 0 && line < cells) continue;
      const at = line / cells;
      const samples = Array.from({length: count + 1}, (_, i) => i / count);
      lines.push(
        samples.map(u => this.position(this.warpedUV([u, at]))),
        samples.map(v => this.position(this.warpedUV([at, v])))
      );
    }
    return lines;
  }
}
