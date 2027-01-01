// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Layer} from '@kepler.gl/layers';
import type {VisState} from '@kepler.gl/schemas';
import {calculateLayerData} from '@kepler.gl/reducers';
import {copyTable} from '@kepler.gl/table';
import {applyFiltersToDatasets} from '@kepler.gl/utils';
import {getDataTimeSettings} from './data-time';

/** Evaluate a render frame without dispatching or changing the editor's tables and layer caches. */
export function projectDataTimeFrame(source: VisState, elapsed?: number | null): VisState {
  if (!source || typeof elapsed !== 'number') return source;
  const {tripTime, changedFilters} = getDataTimeSettings(source, elapsed);
  if (!changedFilters.size && tripTime === null) return source;
  const animationConfig =
    tripTime === null ? source.animationConfig : {...source.animationConfig, currentTime: tripTime};
  if (!changedFilters.size) return {...source, animationConfig};

  const filters = source.filters.map(filter => changedFilters.get(filter.id) ?? filter);
  const changed = [...changedFilters.values()];
  const affected = new Set(
    changed.flatMap(filter => filter.dataId).filter(id => source.datasets[id])
  );
  const tables = {...source.datasets};
  for (const id of affected) tables[id] = copyTable(source.datasets[id]);
  // Polygon predicates read geometry cached on the initialized source layers.
  const datasets = applyFiltersToDatasets([...affected], tables, filters, source.layers);
  const layers = source.layers.map(layer => {
    if (!layer.config.dataId || !affected.has(layer.config.dataId)) return layer;
    const config = {...layer.config, visConfig: {...layer.config.visConfig}};
    const LayerClass = layer.constructor as new (props: any) => Layer;
    const copy = new LayerClass({...config, id: layer.id});
    copy.config = config;
    copy.meta = {...layer.meta};
    return copy;
  });
  const frame = {
    ...source,
    animationConfig,
    filters,
    datasets,
    layers,
    layerData: [...source.layerData]
  };
  for (const [index, layer] of layers.entries()) {
    if (layer === source.layers[index]) continue;
    const domainFilter = changed.find(
      filter =>
        !filter.fixedDomain && layer.config.dataId && filter.dataId.includes(layer.config.dataId)
    );
    if (domainFilter) layer.updateLayerDomain(datasets, domainFilter);
    const rendered = calculateLayerData(layer, frame);
    layers[index] = rendered.layer;
    frame.layerData[index] = rendered.layerData;
  }
  return frame;
}
