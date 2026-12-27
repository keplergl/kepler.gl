// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';
import {getDistanceScales, zoomToScale} from '@math.gl/web-mercator';
import {
  DataContainerInterface,
  ArrowDataContainer,
  isArrowTable,
  getFormatter
} from '@kepler.gl/utils';
import {notNullorUndefined, toArray} from '@kepler.gl/common-utils';
import type {LayerTextLabel} from '@kepler.gl/types';
import {
  ALL_FIELD_TYPES,
  PROJECTED_PIXEL_SIZE_MULTIPLIER,
  TOOLTIP_FORMATS,
  TOOLTIP_KEY
} from '@kepler.gl/constants';
import uniq from 'es-toolkit/compat/uniq';
import {max} from 'd3-array';

/** Horizontal gap in pixels between a feature's edge and a left or right label. */
export const defaultPadding = 20;
/** Vertical gap in pixels between a feature's edge and a label above or below it. */
export const LABEL_FEATURE_GAP = 4;

/**
 * Pixel offset that moves a text label clear of the feature it labels.
 *
 * deck.gl's `top` baseline hangs the text below its anchor and `bottom` stacks it above.
 * Layers store which alignment means "above the feature" (`aboveAlignment`). Point-like
 * layers store `top`, so the text grows back toward the feature and the offset includes
 * the label height. GeoJSON stores `bottom`, so the baseline alone grows the text away and
 * the offset only clears the feature. Either way the label edge sits LABEL_FEATURE_GAP from
 * the feature, whatever the font size.
 */
export function getTextOffsetByRadius(
  radiusScale,
  getRadius,
  mapState,
  radiusMaxPixels?: number,
  radiusUnits: 'pixels' | 'meters' | 'common' = 'meters',
  aboveAlignment: 'top' | 'bottom' = 'top'
) {
  return textLabel => {
    const scale = mapState.scale ?? zoomToScale(mapState.zoom);
    const pixelsPerUnit =
      radiusUnits === 'pixels'
        ? 1
        : radiusUnits === 'common'
        ? scale
        : getDistanceScales(mapState).unitsPerMeter[0] * scale;
    const xMult = textLabel.anchor === 'middle' ? 0 : textLabel.anchor === 'start' ? 1 : -1;
    const yMult =
      textLabel.alignment === 'center' ? 0 : textLabel.alignment === aboveAlignment ? -1 : 1;
    // Count the rendered label height once: only when the baseline grows toward the feature.
    const sizeOffset =
      aboveAlignment === 'top' ? textLabel.size * PROJECTED_PIXEL_SIZE_MULTIPLIER : 0;

    const pixelRadius = radiusScale * pixelsPerUnit;
    const scaleRadius =
      radiusMaxPixels === undefined
        ? radius => radius * pixelRadius
        : radius => Math.min(radius * pixelRadius, radiusMaxPixels);
    const offsetByRadius = radius => {
      const featureRadius = scaleRadius(radius || 0);
      return [
        xMult * (featureRadius + defaultPadding),
        yMult * (featureRadius + LABEL_FEATURE_GAP + sizeOffset)
      ];
    };

    return typeof getRadius === 'function'
      ? d => offsetByRadius(getRadius(d))
      : offsetByRadius(getRadius);
  };
}

/** Lines after the first in a label. deck.gl skips empty lines. */
export function countExtraLines(text: string | null | undefined): number {
  if (!text?.includes('\n')) return 0;
  return Math.max(0, (text.match(/[^\n]+/g)?.length ?? 0) - 1);
}

/**
 * Moves top and bottom labels so extra lines grow away from the feature.
 * `extraLines` maps a row index to its extra line count, or reads it from the datum when the
 * text changes over time (Trip labels).
 */
export function getMultilinePointOffset(
  {alignment, anchor, size}: LayerTextLabel,
  pixelOffset: number[] | ((datum: any) => number[]),
  extraLines: ReadonlyMap<number, number> | ((datum: any) => number),
  getAngle?: (datum: {index: number}) => number
) {
  const lineHeight = size * PROJECTED_PIXEL_SIZE_MULTIPLIER;
  const yDirection = alignment === 'center' ? 0 : alignment === 'top' ? -1 : 1;
  const xDirection = anchor === 'middle' ? 0 : anchor === 'start' ? 1 : -1;
  return (datum: any) => {
    const offset = typeof pixelOffset === 'function' ? pixelOffset(datum) : pixelOffset;
    const lines =
      typeof extraLines === 'function' ? extraLines(datum) : extraLines.get(datum.index);
    if (!lines) return offset;

    const radians = getAngle ? (getAngle(datum) * Math.PI) / 180 : 0;
    const height = lines * lineHeight;
    // A centered baseline grows half in each direction. A top or bottom baseline
    // grows from one edge. Move only the portion that rotates toward the point.
    const sideways = Math.sin(radians) * height;
    const towardX = yDirection
      ? Math.max(0, xDirection * yDirection * sideways)
      : Math.abs(sideways) / 2;
    return [
      offset[0] + xDirection * towardX,
      offset[1] + yDirection * Math.max(0, Math.cos(radians)) * height
    ];
  };
}

/** Whether labels of a field show a formatted value instead of the raw one. */
const isFormattedLabel = (field: any): boolean =>
  Boolean(field.displayFormat) || field.type === ALL_FIELD_TYPES.timestamp;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const textLabelAccessor = textLabel => dc => d => {
  const {field} = textLabel;
  if (isFormattedLabel(field)) {
    return getSingleTextLabelValue(textLabel, d);
  }
  const val = field.valueAccessor(d);
  return notNullorUndefined(val) ? String(val) : '';
};

/**
 * Timestamp value accessors return unix milliseconds, so a timestamp label without a
 * display format falls back to the date time format tooltips use for timestamps by default.
 */
const getTextLabelFormat = (field: any, format?: string): string | undefined => {
  const labelFormat = field.displayFormat ?? format;
  if (!labelFormat && field.type === ALL_FIELD_TYPES.timestamp) {
    return TOOLTIP_FORMATS.DATE_TIME_L_LTS[TOOLTIP_KEY];
  }
  return labelFormat;
};

export const getSingleTextLabelValue = (
  {field, format}: {field: any; format?: string},
  datum: {index: number} | any[] | null
): string => {
  const fmt = getFormatter(getTextLabelFormat(field, format), field);
  const val = datum ? field.valueAccessor(datum, true) : null;
  return (notNullorUndefined(val) ? fmt(val) : null) ?? '';
};

export const getMultiTextLabelValue = (
  textLabelField: {field: any; format?: string}[],
  datum: {index: number} | any[] | null
): string => {
  const labelValuePairs = toArray(textLabelField).map(fieldNFormat => {
    const fnf = Array.isArray(fieldNFormat.field) ? fieldNFormat.field[0] : fieldNFormat;
    const strVal = getSingleTextLabelValue(fnf, datum);
    return [fnf?.field.displayName, strVal] as [string, string];
  });
  const maxLabelLen = max(labelValuePairs, ([v]) => v.length) ?? 0;
  const maxValLen = max(labelValuePairs, ([, v]) => v.length) ?? 0;
  return labelValuePairs
    .map(([label, val]) => `${label.padEnd(maxLabelLen)} ${val.padStart(maxValLen)}`)
    .join('\n');
};

export const formatTextLabelData = ({
  textLabel,
  triggerChanged,
  oldLayerData,
  data,
  dataContainer,
  filteredIndex,
  collectLineCounts = false,
  textLabelAccessor: customTextLabelAccessor
}: {
  textLabel: any;
  triggerChanged?: boolean | {[key: string]: boolean};
  oldLayerData: any;
  data: any;
  dataContainer: DataContainerInterface;
  filteredIndex?: Uint8ClampedArray | null;
  collectLineCounts?: boolean;
  textLabelAccessor?: (tl: any) => (dc: DataContainerInterface) => (d: any) => string;
}) => {
  return textLabel.map((tl, i) => {
    if (!tl.field) {
      // if no field selected,
      return {
        getText: null,
        characterSet: []
      };
    }

    const accessor = customTextLabelAccessor || textLabelAccessor;
    const getTextAccessor: (d: {index: number}) => string = accessor(tl)(dataContainer);
    let characterSet;
    let extraLines: Map<number, number> | undefined;
    let getText: typeof getTextAccessor | arrow.Vector = getTextAccessor;

    let rebuildArrowTextVector = true;
    if (
      !triggerChanged?.['getData'] &&
      !triggerChanged?.[`getLabelCharacterSet-${i}`] &&
      oldLayerData &&
      oldLayerData.textLabels &&
      oldLayerData.textLabels[i]
    ) {
      characterSet = oldLayerData.textLabels[i].characterSet;
      getText = oldLayerData.textLabels[i].getText;
      extraLines = oldLayerData.textLabels[i].extraLines;
      rebuildArrowTextVector = false;
    } else {
      // Measure during the existing glyph scan. Keys are dataset row indices, even after filtering.
      const readLabel = collectLineCounts
        ? (datum: {index: number}) => {
            const text = getTextAccessor(datum);
            // The radius offset accounts for the first line.
            const lines = countExtraLines(text);
            if (lines) (extraLines ??= new Map()).set(datum.index, lines);
            return text;
          }
        : getTextAccessor;
      if (isArrowTable(data)) {
        // we don't filter out arrow tables,
        // so we use filteredIndex array instead
        const allLabels: string[] = [];
        if (tl.field) {
          if (filteredIndex) {
            filteredIndex.forEach((value, index) => {
              if (value > 0) allLabels.push(readLabel({index}));
            });
          } else {
            for (let index = 0; index < dataContainer.numRows(); ++index) {
              allLabels.push(readLabel({index}));
            }
          }
        }
        characterSet = uniq(allLabels.join(''));
      } else {
        const allLabels = tl.field ? data.map(readLabel) : [];
        characterSet = uniq(allLabels.join(''));
      }
    }

    // For Arrow Layers getText has to be an arrow vector.
    // For now check here for ArrowTable, not ArrowDataContainer.
    if (
      rebuildArrowTextVector &&
      isArrowTable(data) &&
      dataContainer instanceof ArrowDataContainer
    ) {
      const column = dataContainer.getColumn(tl.field.fieldIdx);
      // A text column holds the raw values, so formatted labels cannot reuse it.
      const reuseTextVector = !isFormattedLabel(tl.field);
      try {
        getText = getArrowTextVector(column, getTextAccessor, reuseTextVector);
      } catch (error) {
        // empty text labels
        getText = getArrowTextVector(column, () => ' ', reuseTextVector);
      }
    }

    return {
      characterSet,
      getText,
      ...(extraLines ? {extraLines} : {})
    };
  });
};

/**
 * Get an arrow vector suitable to render text labels with arrow layers.
 * @param getText A candidate arrow vector to use for text labels.
 * @param getTextAccessor Text label accessor.
 * @param reuseTextVector Whether a candidate that already holds text can be returned as is.
 */
export const getArrowTextVector = (
  candidateTextVector: arrow.Vector,
  getTextAccessor: ({index}: {index: number}) => string,
  reuseTextVector = true
): arrow.Vector => {
  // if the passed vector is suitable for text labels
  if (reuseTextVector && arrow.DataType.isUtf8(candidateTextVector?.type)) {
    return candidateTextVector;
  }

  // create utf8 vector from source vector with the same number of batches.
  // @ts-expect-error
  const offsets = candidateTextVector._offsets;
  const numOffsets = offsets.length;
  const batchVectors: arrow.Vector[] = [];
  const datum = {index: 0};
  for (let batchIndex = 0; batchIndex < numOffsets - 1; batchIndex++) {
    const batchStart = offsets[batchIndex];
    const batchEnd = offsets[batchIndex + 1];

    const batchLabels: string[] = [];
    for (let rowIndex = batchStart; rowIndex < batchEnd; ++rowIndex) {
      datum.index = rowIndex;
      batchLabels.push(getTextAccessor(datum));
    }

    batchVectors.push(arrow.vectorFromArray(batchLabels, new arrow.Utf8()));
  }

  const input = batchVectors.flatMap(x => x.data).flat(Number.POSITIVE_INFINITY);

  return new arrow.Vector(input);
};

/**
 * deck.gl layer id for one text label. A repeated field name gets the label
 * index so CollisionTextLayer's -background and -characters sublayers stay unique.
 */
export function textLabelDeckLayerId(
  layerId: string,
  textLabel: {field?: {name?: string} | null}[],
  index: number,
  collisionEnabled: boolean
): string {
  const fieldName = textLabel[index]?.field?.name;
  const duplicateFieldName =
    Boolean(fieldName) && textLabel.filter(label => label.field?.name === fieldName).length > 1;
  return `${layerId}-label-${fieldName}${duplicateFieldName ? `-${index}` : ''}${
    collisionEnabled ? '-collision' : ''
  }`;
}
