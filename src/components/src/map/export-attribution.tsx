// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {getGlobeBasemapAttributions, type GlobeAttribution} from '@kepler.gl/deckgl-layers';
import {fontFamily} from '@kepler.gl/styles';
import {getGlobeBasemapProvider, type CustomGlobeBasemap} from './globe-basemap';

const TEXT_COLOR = '#ffffff';
const BACKGROUND_COLOR = 'rgba(0, 0, 0, 0.6)';
const LINE_HEIGHT = 1.4;

/** Sizes in output pixels, so credits occupy the same share of the frame at every resolution. */
function getCreditMetrics(outputHeight: number) {
  const fontSize = Math.max(10, Math.round(outputHeight * 0.018));
  return {
    fontSize,
    lineHeight: fontSize * LINE_HEIGHT,
    paddingX: fontSize * 0.5,
    paddingY: fontSize * 0.2
  };
}

function getCreditText(attributions: GlobeAttribution[]): string {
  return attributions
    .map(({label}) => label?.trim())
    .filter(Boolean)
    .join(' | ');
}

/**
 * Credits for the globe basemap drawn by video exports. The tile provider follows
 * the selected style, matching the live globe and the layers that `getGlobeExportLayers` builds.
 */
export function getVideoExportAttributions(
  mapData: {mapState?: any; mapStyle?: any; customGlobeBasemap?: CustomGlobeBasemap},
  mapboxApiAccessToken?: string
): GlobeAttribution[] {
  return getGlobeBasemapAttributions({
    globe: mapData.mapState?.globe,
    mapStyleType: mapData.mapStyle?.styleType,
    mapboxApiAccessToken,
    basemapProvider: getGlobeBasemapProvider(mapData.mapStyle, mapboxApiAccessToken),
    customAttributions:
      mapData.customGlobeBasemap && (mapData.customGlobeBasemap.attributions ?? [])
  });
}

/** Text credits in the bottom-right corner of an exported image or a video preview. */
export function ExportAttribution({
  attributions,
  outputHeight,
  outputWidth,
  displayWidth = outputWidth
}: {
  attributions: GlobeAttribution[];
  outputWidth: number;
  outputHeight: number;
  /** On-screen width when the output is shown scaled, as in the video preview. */
  displayWidth?: number;
}) {
  const text = getCreditText(attributions);
  if (!text) return null;
  const {fontSize, lineHeight, paddingX, paddingY} = getCreditMetrics(outputHeight);
  return (
    <div
      className="export-attribution"
      style={{
        position: 'absolute',
        right: 0,
        bottom: 0,
        zIndex: 1,
        boxSizing: 'border-box',
        width: 'max-content',
        maxWidth: outputWidth,
        padding: `${paddingY}px ${paddingX}px`,
        transform:
          displayWidth === outputWidth ? undefined : `scale(${displayWidth / outputWidth})`,
        transformOrigin: 'bottom right',
        pointerEvents: 'none',
        textAlign: 'right',
        color: TEXT_COLOR,
        backgroundColor: BACKGROUND_COLOR,
        fontFamily,
        fontSize,
        fontWeight: 400,
        lineHeight: `${lineHeight}px`
      }}
    >
      {text}
    </div>
  );
}

/** Draw the same credits as `ExportAttribution` onto an encoded frame. */
export function drawExportAttribution(
  context: CanvasRenderingContext2D,
  attributions: GlobeAttribution[],
  width: number,
  height: number
) {
  const text = getCreditText(attributions);
  if (!text) return;
  const {fontSize, lineHeight, paddingX, paddingY} = getCreditMetrics(height);
  const maxTextWidth = width - paddingX * 2;

  context.save();
  context.font = `400 ${fontSize}px ${fontFamily}`;
  context.textAlign = 'right';
  context.textBaseline = 'middle';

  // Wrap between words, like the DOM version.
  const lines: string[] = [];
  text.split(/\s+/).forEach(word => {
    const extended = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && context.measureText(extended).width <= maxTextWidth) {
      lines[lines.length - 1] = extended;
    } else {
      lines.push(word);
    }
  });

  const textWidth = Math.max(...lines.map(line => context.measureText(line).width));
  const boxWidth = Math.min(width, textWidth + paddingX * 2);
  const boxHeight = lines.length * lineHeight + paddingY * 2;
  context.fillStyle = BACKGROUND_COLOR;
  context.fillRect(width - boxWidth, height - boxHeight, boxWidth, boxHeight);
  context.fillStyle = TEXT_COLOR;
  lines.forEach((line, index) => {
    const y = height - boxHeight + paddingY + lineHeight * (index + 0.5);
    context.fillText(line, width - paddingX, y, maxTextWidth);
  });
  context.restore();
}
