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
import {notNullorUndefined} from '@kepler.gl/common-utils';
import type {Field, LayerTextLabel, LayerTextLabelEntry} from '@kepler.gl/types';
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

type TextLabelField = LayerTextLabel['field'] | undefined;

/** Fields shown by a label: none, one, or several drawn together. */
export function getTextLabelFields(field: TextLabelField): Field[] {
  if (!field) return [];
  return Array.isArray(field) ? field.map(entry => entry.field) : [field];
}

/**
 * Replace the fields of a label. In a grouped label, fields without a replacement are dropped,
 * and a format chosen for another column type is not kept.
 * Returns the same value when nothing changes.
 */
export function mapTextLabelField(
  labelField: TextLabelField,
  replace: (field: Field) => Field | null | undefined
): TextLabelField {
  if (!labelField) return labelField;
  if (!Array.isArray(labelField)) return replace(labelField);

  let changed = false;
  const entries = labelField.flatMap(entry => {
    const field = replace(entry.field);
    if (field === entry.field) return [entry];
    changed = true;
    if (!field) return [];
    return [field.type === entry.field.type ? {...entry, field} : {field}];
  });
  if (!changed) return labelField;
  return entries.length ? entries : null;
}

/** What the text of a label depends on besides the data, for update triggers. */
export function getTextLabelFieldTrigger(field: TextLabelField): {
  name?: string;
  displayFormat?: string;
} {
  if (Array.isArray(field)) {
    // Triggers are compared shallowly. Grouped labels also show the column titles.
    return {
      name: JSON.stringify(
        field.map(entry => [
          entry.field.name,
          entry.field.displayName,
          entry.field.displayFormat,
          entry.format
        ])
      )
    };
  }
  return {name: field?.name, displayFormat: field?.displayFormat};
}

/** Whether labels of a field show a formatted value instead of the raw one. */
const isFormattedLabel = (field: any): boolean =>
  Boolean(field.displayFormat) || field.type === ALL_FIELD_TYPES.timestamp;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const textLabelAccessor = textLabel => dc => d => {
  const {field} = textLabel;
  if (Array.isArray(field) || isFormattedLabel(field)) {
    return getTextLabelValue(field, d);
  }
  const val = field.valueAccessor(d);
  return notNullorUndefined(val) ? String(val) : '';
};

/**
 * Timestamp value accessors return unix milliseconds, so a timestamp label without a
 * display format falls back to the date time format tooltips use for timestamps by default.
 */
const getTextLabelFormat = (field: any, format?: string | null): string | null | undefined => {
  const labelFormat = field.displayFormat ?? format;
  if (!labelFormat && field.type === ALL_FIELD_TYPES.timestamp) {
    return TOOLTIP_FORMATS.DATE_TIME_L_LTS[TOOLTIP_KEY];
  }
  return labelFormat;
};

/** A saved format may not fit the column. Show the plain value then, instead of failing the layer. */
const getTextLabelFormatter = (field: any, format?: string | null) => {
  try {
    return getFormatter(getTextLabelFormat(field, format), field);
  } catch {
    return getFormatter();
  }
};

export const getSingleTextLabelValue = (
  {field, format}: {field: any; format?: string | null},
  datum: {index: number} | any[] | null
): string => {
  const fmt = getTextLabelFormatter(field, format);
  const val = datum ? field.valueAccessor(datum, true) : null;
  return (notNullorUndefined(val) ? fmt(val) : null) ?? '';
};

export const getMultiTextLabelValue = (
  entries: LayerTextLabelEntry[],
  datum: {index: number} | any[] | null
): string => {
  const labelValuePairs = entries.map(entry => [
    entry.field.displayName || entry.field.name,
    getSingleTextLabelValue(entry, datum)
  ]);
  const maxLabelLen = max(labelValuePairs, ([v]) => v.length) ?? 0;
  const maxValLen = max(labelValuePairs, ([, v]) => v.length) ?? 0;
  return labelValuePairs
    .map(([label, val]) => `${label.padEnd(maxLabelLen)} ${val.padStart(maxValLen)}`)
    .join('\n');
};

/** Formatted text of a label. Several fields are drawn one per line, each after its title. */
export const getTextLabelValue = (
  field: Field | LayerTextLabelEntry[],
  datum: {index: number} | any[] | null
): string => {
  if (!Array.isArray(field)) return getSingleTextLabelValue({field}, datum);
  return field.length === 1
    ? getSingleTextLabelValue(field[0], datum)
    : getMultiTextLabelValue(field, datum);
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
    const fields = getTextLabelFields(tl.field);
    if (!fields.length) {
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
      const column = dataContainer.getColumn(fields[0].fieldIdx);
      // A text column holds the raw values, so grouped and formatted labels cannot reuse it.
      const reuseTextVector = !Array.isArray(tl.field) && !isFormattedLabel(tl.field);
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
  textLabel: {field?: {name?: string} | {field: {name?: string}}[] | null}[],
  index: number,
  collisionEnabled: boolean
): string {
  const getFieldName = ({field}: (typeof textLabel)[number]) =>
    Array.isArray(field) ? field.map(entry => entry.field.name).join('+') : field?.name;
  const fieldName = getFieldName(textLabel[index]);
  const duplicateFieldName =
    Boolean(fieldName) && textLabel.filter(label => getFieldName(label) === fieldName).length > 1;
  return `${layerId}-label-${fieldName}${duplicateFieldName ? `-${index}` : ''}${
    collisionEnabled ? '-collision' : ''
  }`;
}

// Below this size, laying out every label once is cheaper than a new layout per filter change.
const MIN_ROWS_TO_SELECT = 10000;
// Largest share of rows worth laying out again whenever the filter changes.
const MAX_SELECTED_SHARE = 0.1;
// Largest number of rows to lay out again, so that filter playback on very large tables stays smooth.
const MAX_SELECTED_ROWS = 5000;

type TextLabelRowsCache = {
  rows: unknown[];
  // Filter values of every row, one group of channels after another, and what they depend on.
  values: Float32Array;
  valuesKey: unknown;
  rangeKey: string;
  visibleRows: unknown[];
};

/**
 * Read the filter values of every row as the GPU filter gets them: 32-bit floats, with 0 in place
 * of NaN and infinite values. NaN marks a value that varies within a row, such as trip timestamps.
 */
function readFilterValues(
  rows: unknown[],
  getFilterValue: (row: any) => unknown,
  channels: number
): Float32Array {
  const result = new Float32Array(rows.length * channels);
  rows.forEach((row, index) => {
    const values = getFilterValue(row);
    for (let channel = 0; channel < channels; channel++) {
      const value = Array.isArray(values) ? values[channel] : channel === 0 ? values : 0;
      result[index * channels + channel] =
        typeof value !== 'number' ? NaN : Number.isFinite(value) ? value : 0;
    }
  });
  return result;
}

/**
 * Create a function that returns the label rows inside the GPU filter range.
 *
 * TextLayer lays out every character of every row it receives, and the GPU filter hides glyphs
 * only when they are drawn. Passing the visible rows avoids laying out labels nobody can see.
 * This is limited to large tables with few visible rows. Otherwise the original array is
 * returned, and the GPU applies filter changes without a new layout.
 *
 * The last result is reused, because a new array makes deck.gl lay the labels out again. The filter
 * values are read again only when the rows or `filterValueTrigger` change, as in deck.gl, because
 * reading them for a large table on every step of filter playback is slow.
 */
export function createTextLabelRowSelector() {
  let cache: TextLabelRowsCache | null = null;

  return <T>(
    rows: T,
    getFilterValue: unknown,
    filterRange: unknown,
    filterValueTrigger?: unknown
  ): T => {
    if (
      !Array.isArray(rows) ||
      rows.length <= MIN_ROWS_TO_SELECT ||
      typeof getFilterValue !== 'function' ||
      !Array.isArray(filterRange) ||
      !filterRange.length
    ) {
      cache = null;
      return rows;
    }

    const rangeKey = JSON.stringify(filterRange);
    // Layers create a new filter accessor on every update, so prefer the trigger.
    const valuesKey = filterValueTrigger ? JSON.stringify(filterValueTrigger) : getFilterValue;
    const previous = cache?.rows === rows ? cache : null;
    const sameValues = previous?.valuesKey === valuesKey;
    if (previous && sameValues && previous.rangeKey === rangeKey) {
      return previous.visibleRows as T & unknown[];
    }

    const channels = filterRange.length;
    const values =
      previous && sameValues
        ? previous.values
        : readFilterValues(rows, getFilterValue as (row: any) => unknown, channels);
    const bounds: number[][] = filterRange.map(range => range.map(Math.fround));
    const isVisible = (index: number) => {
      for (let channel = 0; channel < channels; channel++) {
        const value = values[index * channels + channel];
        // Comparisons with NaN are false, so values that vary within a row are left to the GPU.
        if (value < bounds[channel][0] || value > bounds[channel][1]) return false;
      }
      return true;
    };

    // Going back to a subset takes half as many rows, so that playback near the limit does not
    // alternate between the subset and a layout of the whole table.
    const limit = Math.min(rows.length * MAX_SELECTED_SHARE, MAX_SELECTED_ROWS);
    const maxSubsetSize = Math.floor(previous?.visibleRows === rows ? limit / 2 : limit);
    let visibleRows: unknown[] = [];
    for (let index = 0; index < rows.length; index++) {
      if (!isVisible(index)) continue;
      if (visibleRows.length === maxSubsetSize) {
        visibleRows = rows;
        break;
      }
      visibleRows.push(rows[index]);
    }

    // The same rows can pass after a small filter step.
    const previousRows = previous?.visibleRows;
    if (
      visibleRows !== rows &&
      previousRows?.length === visibleRows.length &&
      visibleRows.every((row, index) => row === previousRows[index])
    ) {
      visibleRows = previousRows;
    }

    cache = {rows, values, valuesKey, rangeKey, visibleRows};
    return visibleRows as T & unknown[];
  };
}
