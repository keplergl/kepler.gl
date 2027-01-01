// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useMemo} from 'react';
import styled from 'styled-components';

import SourceDataCatalogFactory from '../common/source-data-catalog';
import LayerListFactory from './layer-list';
import {Layer, LayerClassesType} from '@kepler.gl/layers';
import {UIStateActions, ActionHandler, VisStateActions, MapStateActions} from '@kepler.gl/actions';
import {KeplerTable, Datasets} from '@kepler.gl/table';
import {getApplicationConfig} from '@kepler.gl/utils';
import {LayerOrder, MapState} from '@kepler.gl/types';

type DatasetLayerSectionProps = {
  datasets: Datasets;
  dataset: KeplerTable;
  layers: Layer[];
  layerOrder: LayerOrder;
  layerClasses: LayerClassesType;
  showDeleteDataset: boolean;
  showDatasetTable: ActionHandler<typeof VisStateActions.showDatasetTable>;
  updateTableColor: ActionHandler<typeof VisStateActions.updateTableColor>;
  removeDataset: ActionHandler<typeof UIStateActions.openDeleteModal>;
  uiStateActions: typeof UIStateActions;
  visStateActions: typeof VisStateActions;
  mapStateActions: typeof MapStateActions;
  mapState?: MapState;
};

const DatasetLayerSectionWrapper = styled.div.attrs({
  className: 'dataset-layer-section'
})`
  margin-bottom: 16px;
`;

DatasetLayerSectionFactory.deps = [SourceDataCatalogFactory, LayerListFactory];

function DatasetLayerSectionFactory(
  SourceDataCatalog: ReturnType<typeof SourceDataCatalogFactory>,
  LayerList: ReturnType<typeof LayerListFactory>
) {
  const DatasetLayerSection: React.FC<DatasetLayerSectionProps> = props => {
    const {
      dataset,
      datasets,
      showDatasetTable,
      layers,
      updateTableColor,
      showDeleteDataset,
      removeDataset,
      layerOrder,
      layerClasses,
      uiStateActions,
      visStateActions,
      mapStateActions,
      mapState
    } = props;

    const datasetCatalog = useMemo(() => {
      return {[dataset.id]: dataset};
    }, [dataset]);

    // temp patch to hide layers that are in development
    const enableRasterTileLayer = getApplicationConfig().enableRasterTileLayer;
    const enableWMSLayer = getApplicationConfig().enableWMSLayer;
    const enableArcGISLayer = getApplicationConfig().enableArcGISLayer;
    const enableFlowLayer = getApplicationConfig().enableFlowLayer;
    const enableBitmapLayer = getApplicationConfig().enableBitmapLayer;
    const enableA5Layer = getApplicationConfig().enableA5Layer;
    const enableGeohashLayer = getApplicationConfig().enableGeohashLayer;
    const enableFlowFieldLayer = getApplicationConfig().enableFlowFieldLayer;
    const enableEmitterLayer = getApplicationConfig().enableEmitterLayer;
    const enableZarrLayer = getApplicationConfig().enableZarrLayer;

    const filteredLayerClasses = useMemo(() => {
      let filteredClasses = layerClasses;
      if (!enableRasterTileLayer) {
        const {rasterTile: _rasterTile, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableWMSLayer) {
        const {wms: _wms, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableArcGISLayer) {
        const {arcgisImage: _arcgisImage, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableFlowLayer) {
        const {flow: _flow, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableBitmapLayer) {
        const {bitmap: _bitmap, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableA5Layer) {
        const {a5: _a5, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableGeohashLayer) {
        const {geohash: _geohash, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableFlowFieldLayer) {
        const {flowField: _flowField, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableEmitterLayer) {
        const {emitter: _emitter, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      if (!enableZarrLayer) {
        const {zarr: _zarr, ...rest} = filteredClasses;
        filteredClasses = rest as LayerClassesType;
      }
      return filteredClasses as LayerClassesType;
    }, [
      enableRasterTileLayer,
      enableWMSLayer,
      enableArcGISLayer,
      enableFlowLayer,
      enableBitmapLayer,
      enableA5Layer,
      enableGeohashLayer,
      enableFlowFieldLayer,
      enableEmitterLayer,
      enableZarrLayer,
      layerClasses
    ]);

    return (
      <DatasetLayerSectionWrapper>
        <SourceDataCatalog
          datasets={datasetCatalog}
          showDatasetTable={showDatasetTable}
          updateTableColor={updateTableColor}
          removeDataset={removeDataset}
          renameDataset={visStateActions.renameDataset}
          replaceDataset={uiStateActions.openReplaceDatasetModal}
          showDeleteDataset={showDeleteDataset}
          refreshDataset={visStateActions.refreshDataset}
          updateDatasetProps={visStateActions.updateDatasetProps}
          addGroupBy={visStateActions.addGroupBy}
          addJoin={visStateActions.addJoin}
          addSpatialJoin={visStateActions.addSpatialJoin}
          addSuitability={visStateActions.addSuitability}
          addCentroids={visStateActions.addCentroids}
        />
        <LayerList
          datasets={datasets}
          layerOrder={layerOrder}
          layers={layers}
          layerClasses={filteredLayerClasses}
          uiStateActions={uiStateActions}
          visStateActions={visStateActions}
          mapStateActions={mapStateActions}
          mapState={mapState}
          isSortable={false}
        />
      </DatasetLayerSectionWrapper>
    );
  };

  return DatasetLayerSection;
}

export default DatasetLayerSectionFactory;
