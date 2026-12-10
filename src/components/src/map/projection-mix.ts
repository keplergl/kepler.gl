// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Viewport, WebMercatorViewport} from '@deck.gl/core';

type Vertex = {x: number; y: number; dx: number; dy: number; depth: number};
type Triangle = [Vertex, Vertex, Vertex];

// A displacement field varies smoothly over the ground. Its resolution is independent of
// device pixel ratio and dataset size. The browser resamples the original, full-size images.
const FIELD_SIZE = 96;
const INTERVALS = 12;

export function buildProjectionMesh(flat: WebMercatorViewport, globe: Viewport) {
  const {width, height} = flat;
  if (width <= 1 || height <= 1 || width !== globe.width || height !== globe.height) return null;
  const step = Math.max(width, height) / FIELD_SIZE;
  const cols = Math.max(2, Math.round(width / step));
  const rows = Math.max(2, Math.round(height / step));
  const nx = Math.ceil(cols / 2);
  const ny = Math.ceil(rows / 2);
  const grid: (Vertex | null)[][] = [];
  const triangles: Triangle[] = [];
  let maxDelta = 1;

  for (let j = 0; j <= ny; j++) {
    const row: (Vertex | null)[] = [];
    for (let i = 0; i <= nx; i++) {
      const x = (i / nx) * width;
      const y = (j / ny) * height;
      const [lon, lat] = flat.unproject([x, y]);
      const location = [lon, lat, 0];
      const [gx, gy, depth] = globe.project(location);
      // Discard sky above a pitched Mercator horizon and secondary world copies.
      if (
        Math.abs(lon - flat.longitude) > 180 ||
        Math.abs(lat) > 85.051129 ||
        flat.project(location)[2] > 1 ||
        ![gx, gy, depth].every(Number.isFinite)
      ) {
        row.push(null);
        continue;
      }
      const dx = gx - x;
      const dy = gy - y;
      row.push({x, y, dx, dy, depth});
      maxDelta = Math.max(maxDelta, Math.abs(dx), Math.abs(dy));
    }
    grid.push(row);
    if (!j) continue;
    const prev = grid[j - 1];
    for (let i = 0; i < nx; i++) {
      const a = prev[i],
        b = prev[i + 1],
        c = row[i + 1],
        d = row[i];
      if (a && b && c) triangles.push([a, b, c]);
      if (a && c && d) triangles.push([a, c, d]);
    }
  }
  if (!triangles.length) return null;
  // In a fold, the near surface owns the pixel. Far faces reverse winding as the
  // sheet closes and are discarded during rasterization.
  const depth = ([a, b, c]: Triangle) => a.depth + b.depth + c.depth;
  triangles.sort((a, b) => depth(b) - depth(a));
  return {
    width,
    height,
    cols,
    rows,
    triangles,
    maxDelta: Math.min(maxDelta, Math.max(width, height))
  };
}

type Mesh = NonNullable<ReturnType<typeof buildProjectionMesh>>;

// Rasterize the inverse map at p = flat + t * (globe - flat). Red and green encode
// the same geographic displacement for both images: sample flat at p - t*d and
// globe at p + (1-t)*d. Blue marks where flat-map ground still covers the screen.
export function projectionField(mesh: Mesh, t: number, pixels: Uint8ClampedArray) {
  const {width, height, cols, rows, maxDelta, triangles} = mesh;
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = pixels[i + 1] = 128;
    pixels[i + 2] = 0;
    pixels[i + 3] = 255;
  }
  const sx = cols / width;
  const sy = rows / height;
  for (const [a, b, c] of triangles) {
    const ax = (a.x + t * a.dx) * sx,
      ay = (a.y + t * a.dy) * sy;
    const bx = (b.x + t * b.dx) * sx,
      by = (b.y + t * b.dy) * sy;
    const cx = (c.x + t * c.dx) * sx,
      cy = (c.y + t * c.dy) * sy;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area <= 1e-8) continue;
    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
    const right = Math.min(cols - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const bottom = Math.min(rows - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const px = x + 0.5 - ax,
          py = y + 0.5 - ay;
        const u = (px * (cy - ay) - py * (cx - ax)) / area;
        const v = ((bx - ax) * py - (by - ay) * px) / area;
        if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
        const offset = (y * cols + x) * 4;
        pixels[offset] =
          127.5 + (127.5 / maxDelta) * (a.dx + u * (b.dx - a.dx) + v * (c.dx - a.dx));
        pixels[offset + 1] =
          127.5 + (127.5 / maxDelta) * (a.dy + u * (b.dy - a.dy) + v * (c.dy - a.dy));
        pixels[offset + 2] = 255;
      }
    }
  }
}

export function createProjectionFields(doc: Document, flat: WebMercatorViewport, globe: Viewport) {
  const mesh = buildProjectionMesh(flat, globe);
  if (!mesh) return null;
  // Pack the fields in one small texture. Both SVG filters can sample successive
  // fields without allocating or decoding an image on each animation frame.
  const atlasCols = Math.ceil(Math.sqrt(INTERVALS + 1));
  const atlasRows = Math.ceil((INTERVALS + 1) / atlasCols);
  const canvas = doc.createElement('canvas');
  canvas.width = mesh.cols * atlasCols;
  canvas.height = mesh.rows * atlasRows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const image = ctx.createImageData(mesh.cols, mesh.rows);
  for (let i = 0; i <= INTERVALS; i++) {
    projectionField(mesh, i / INTERVALS, image.data);
    ctx.putImageData(image, (i % atlasCols) * mesh.cols, Math.floor(i / atlasCols) * mesh.rows);
  }
  return {
    width: flat.width,
    height: flat.height,
    scale: 2 * mesh.maxDelta,
    atlasCols,
    atlasRows,
    intervals: INTERVALS,
    url: canvas.toDataURL()
  };
}
