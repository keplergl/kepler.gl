// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {easeInOut} from 'popmotion';
import {drawStarsBackground} from '@kepler.gl/deckgl-layers';

export type SwipeEasing = 'linear' | 'ease-in-out';

type StarCamera = Parameters<typeof drawStarsBackground>[3];

const linear = (p: number): number => p;
const EASING_MAP: Record<SwipeEasing, (p: number) => number> = {
  linear,
  'ease-in-out': easeInOut
};

/**
 * Compute the swipe percentage at a given time.
 */
export function getSwipePercentageAtTime(
  timeMs: number,
  durationMs: number,
  startPct: number,
  endPct: number,
  easing: SwipeEasing = 'ease-in-out'
): number {
  const progress = Math.max(0, Math.min(1, timeMs / durationMs));
  const easedProgress = EASING_MAP[easing](progress);
  return startPct + (endPct - startPct) * easedProgress;
}

const HANDLE_RADIUS = 14;
const ARROW_SIZE = 6;

/**
 * Draw a swipe divider (line + circular handle with arrows) onto a 2D canvas context.
 */
function drawSwipeDivider(ctx: CanvasRenderingContext2D, splitX: number, height: number): void {
  ctx.save();

  // Divider line
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.moveTo(splitX, 0);
  ctx.lineTo(splitX, height);
  ctx.stroke();

  // Handle circle
  const cy = height / 2;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(splitX, cy, HANDLE_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = '#29323C';
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Left arrow
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(splitX - ARROW_SIZE - 3, cy);
  ctx.lineTo(splitX - 3, cy - ARROW_SIZE);
  ctx.lineTo(splitX - 3, cy + ARROW_SIZE);
  ctx.closePath();
  ctx.fill();

  // Right arrow
  ctx.beginPath();
  ctx.moveTo(splitX + ARROW_SIZE + 3, cy);
  ctx.lineTo(splitX + 3, cy - ARROW_SIZE);
  ctx.lineTo(splitX + 3, cy + ARROW_SIZE);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * Composite two canvases (left/right map views) with a swipe divider
 * into a single output canvas.
 */
export function compositeSwipeFrame(
  leftCanvas: HTMLCanvasElement,
  rightCanvas: HTMLCanvasElement,
  outputCanvas: HTMLCanvasElement,
  percentage: number,
  showDivider = true,
  backgroundColor?: string,
  showStars?: boolean,
  starCamera?: {longitude?: number; latitude?: number; zoom?: number}
): void {
  const ctx = outputCanvas.getContext('2d');
  if (!ctx) return;

  const w = outputCanvas.width;
  const h = outputCanvas.height;
  const splitX = Math.round((w * percentage) / 100);

  ctx.clearRect(0, 0, w, h);

  // In globe mode the deck canvases are transparent where the globe isn't
  // drawn (clearColor is disabled to keep picking intact), so paint the
  // configured background first. Non-globe swipe passes no color and keeps the
  // previous transparent-clear behavior (the base map is already opaque).
  if (backgroundColor) {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, w, h);
  }

  // Stars are a CSS background on the live globe map, so they must be tiled
  // onto the composite canvas or they won't appear in preview or export.
  if (showStars) {
    drawStarsBackground(ctx, w, h, starCamera);
  }

  // Clip each view to its own side of the divider. A globe canvas is transparent
  // around the planet, so an unclipped right view would show through the left one.
  ctx.save();
  ctx.beginPath();
  ctx.rect(splitX, 0, w - splitX, h);
  ctx.clip();
  ctx.drawImage(rightCanvas, 0, 0, w, h);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, splitX, h);
  ctx.clip();
  ctx.drawImage(leftCanvas, 0, 0, w, h);
  ctx.restore();

  // Draw the divider
  if (showDivider) {
    drawSwipeDivider(ctx, splitX, h);
  }
}

export function compositeDualViewFrame(
  leftCanvas: HTMLCanvasElement,
  rightCanvas: HTMLCanvasElement,
  outputCanvas: HTMLCanvasElement,
  backgroundColor?: string,
  starCameras?: [StarCamera, StarCamera]
): void {
  const ctx = outputCanvas.getContext('2d');
  if (!ctx) return;

  const {width, height} = outputCanvas;
  const leftWidth = Math.ceil(width / 2);
  const rightWidth = width - leftWidth;
  ctx.clearRect(0, 0, width, height);
  if (backgroundColor) {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);
  }
  if (starCameras) {
    drawStarsBackground(ctx, leftWidth, height, starCameras[0]);
    ctx.save();
    ctx.translate(leftWidth, 0);
    drawStarsBackground(ctx, rightWidth, height, starCameras[1]);
    ctx.restore();
  }
  ctx.drawImage(leftCanvas, 0, 0, leftWidth, height);
  ctx.drawImage(rightCanvas, leftWidth, 0, rightWidth, height);
}
