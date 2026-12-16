// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {AnimationConfig, Filter, LayerAnimatableProp, TimeRangeFilter} from '@kepler.gl/types';
import {getAnimatedNumber, getLayerPropertyTransitions} from '@kepler.gl/utils';

export type DataTimeSource = {
  animationConfig?: Partial<AnimationConfig>;
  filters?: readonly Filter[];
  layers?: readonly {type?: string | null}[];
};
export type DataTimeTarget = {
  id: string;
  label: string;
  timezone: string;
  filter?: TimeRangeFilter;
  property: Extract<LayerAnimatableProp, {type?: 'number'}>;
  config: Pick<AnimationConfig, 'propertyTransitions'>;
};

const validDomain = (domain: unknown): domain is [number, number] =>
  Array.isArray(domain) &&
  domain.length === 2 &&
  domain.every(value => typeof value === 'number' && Number.isFinite(new Date(value).getTime())) &&
  domain[0] <= domain[1];

export function getDataTimeTargets({
  animationConfig,
  filters,
  layers
}: DataTimeSource): DataTimeTarget[] {
  const targets: DataTimeTarget[] = [];
  const descriptor = (range: [number, number]): DataTimeTarget['property'] => ({
    name: 'dataTime',
    label: 'Data time',
    range,
    step: 1
  });
  if (validDomain(animationConfig?.domain) && layers?.some(layer => layer.type === 'trip')) {
    targets.push({
      id: 'trips',
      label: 'Shared trip time',
      timezone: animationConfig.timezone || 'UTC',
      config: animationConfig,
      property: descriptor(animationConfig.domain)
    });
  }
  for (const entry of filters ?? []) {
    if (entry.type !== 'timeRange' || !validDomain(entry.domain) || !validDomain(entry.value))
      continue;
    const filter = entry as TimeRangeFilter;
    targets.push({
      id: 'filter:' + filter.id,
      label: [...new Set(filter.name?.filter(Boolean))].join(', ') || filter.id,
      timezone: filter.timezone || 'UTC',
      config: filter,
      filter,
      property: descriptor(entry.domain)
    });
  }
  const counts = new Map<string, number>();
  for (const {label} of targets) counts.set(label, (counts.get(label) ?? 0) + 1);
  return targets.map(target =>
    target.filter && counts.get(target.label)! > 1
      ? {...target, label: `${target.label} (${target.filter.id})`}
      : target
  );
}

export function getDataTimeTracks(source: DataTimeSource) {
  if (
    !source.animationConfig?.propertyTransitions?.dataTime?.length &&
    !source.filters?.some(filter => filter.propertyTransitions?.dataTime?.length)
  )
    return [];
  return getDataTimeTargets(source)
    .filter(target => target.filter?.enabled !== false)
    .map(target => ({
      ...target,
      transitions: getLayerPropertyTransitions(target.config, 'dataTime', target.property)
    }))
    .filter(track => track.transitions.length);
}

export function filterWindowAt(filter: TimeRangeFilter, time: number): [number, number] | null {
  const [start, end] = filter.value;
  const [min, max] = filter.domain;
  if (filter.animationWindow === 'point') return [time, time];
  if (filter.animationWindow === 'incremental') return [start, Math.max(start, time)];
  if (filter.animationWindow === 'interval') {
    const bins = filter.timeBins?.[filter.dataId[0]]?.[filter.plotType?.interval];
    if (bins?.length) {
      const bin = bins.find(
        bin => time >= bin.x0 && (time < bin.x1 || (time === max && time === bin.x1))
      );
      return bin ? [bin.x0, Math.max(bin.x0, bin.x1 - 1)] : null;
    }
    // Match native export when an interval filter has no loaded histogram bins.
  }
  const width = Math.min(max - min, end - start);
  const left = Math.max(
    min,
    Math.min(max - width, filter.syncTimelineMode === 0 ? time : time - width)
  );
  return [left, left + width];
}

export function getDataTimeSettings(source: DataTimeSource, elapsed?: number | null) {
  const changedFilters = new Map<string, TimeRangeFilter>();
  let tripTime: number | null = null;
  if (typeof elapsed === 'number' && Number.isFinite(elapsed)) {
    for (const track of getDataTimeTracks(source)) {
      const valueAtTime = getAnimatedNumber(track.transitions, elapsed);
      if (valueAtTime === null) continue;
      const time = Math.round(valueAtTime);
      if (!track.filter) {
        tripTime = time;
        continue;
      }
      const value = filterWindowAt(track.filter, time);
      if (value && (value[0] !== track.filter.value[0] || value[1] !== track.filter.value[1])) {
        changedFilters.set(track.filter.id, {...track.filter, value});
      }
    }
  }
  return {tripTime, changedFilters};
}
