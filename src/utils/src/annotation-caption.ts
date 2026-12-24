// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {AnnotationKind} from '@kepler.gl/constants';
import type {
  AnnotationPropsPartial,
  AnnotationReadout,
  ViewportAnnotationPlacement
} from '@kepler.gl/types';

const anchors = new Set([
  'top-left',
  'top',
  'top-right',
  'left',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right'
]);

export function normalizeAnnotationViewport(
  value: unknown
): ViewportAnnotationPlacement | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const {anchor, margin} = value as ViewportAnnotationPlacement;
  if (
    !anchors.has(anchor) ||
    !Array.isArray(margin) ||
    margin.length !== 2 ||
    !margin.every(item => Number.isFinite(item) && item >= 0)
  )
    return undefined;
  return {anchor, margin: [margin[0], margin[1]]};
}

export function normalizeAnnotationReadout(value: unknown): AnnotationReadout | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const readout = value as AnnotationReadout;
  if (
    readout.type === 'progress' &&
    Number.isFinite(readout.durationMs) &&
    readout.durationMs > 0
  ) {
    return {type: 'progress', durationMs: readout.durationMs};
  }
  if (
    readout.type === 'time' &&
    (readout.format === undefined ||
      (typeof readout.format === 'string' &&
        readout.format.length > 0 &&
        readout.format.length <= 128))
  ) {
    return {type: 'time', ...(readout.format !== undefined ? {format: readout.format} : {})};
  }
  const named = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
  if (
    readout.type === 'aggregate' &&
    named(readout.dataId) &&
    named(readout.field) &&
    ['sum', 'average', 'min', 'max'].includes(readout.operation) &&
    (readout.scope === undefined || ['all', 'filtered'].includes(readout.scope)) &&
    (readout.format === undefined || ['number', 'percent', 'usd'].includes(readout.format))
  ) {
    const {dataId, field, operation, scope, format} = readout;
    return {
      type: 'aggregate',
      dataId,
      field,
      operation,
      ...(scope ? {scope} : {}),
      ...(format ? {format} : {})
    };
  }
  if (readout.type === 'range' || readout.type === 'count') {
    const {format, suffix} = readout;
    if (format !== undefined && format !== 'integer') return undefined;
    if (suffix !== undefined && (typeof suffix !== 'string' || suffix.length > 128))
      return undefined;
    const style = {...(format && {format}), ...(suffix !== undefined && {suffix})};
    if (readout.type === 'count')
      return named(readout.dataId) ? {type: 'count', dataId: readout.dataId, ...style} : undefined;
    if (
      named(readout.filterId) &&
      (readout.property === 'rangeMin' || readout.property === 'rangeMax')
    ) {
      return {type: 'range', filterId: readout.filterId, property: readout.property, ...style};
    }
  }
  if (readout.type === 'layer' && named(readout.layerId) && named(readout.metric)) {
    return {type: 'layer', layerId: readout.layerId, metric: readout.metric};
  }
  return undefined;
}

/** Normalize annotation placement and its independent dynamic text source. */
export function normalizeAnnotationCaption(
  config: AnnotationPropsPartial
): Pick<AnnotationPropsPartial, 'viewport' | 'readout'> {
  const viewport =
    config.kind === AnnotationKind.TEXT ? normalizeAnnotationViewport(config.viewport) : undefined;
  const readout = normalizeAnnotationReadout(config.readout);
  return {...(viewport ? {viewport} : {}), ...(readout ? {readout} : {})};
}
