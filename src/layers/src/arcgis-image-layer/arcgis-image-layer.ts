// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {PickingInfo} from '@deck.gl/core';

import {
  ArcGISImageDatasetMetadata,
  ArcGISServiceLayer,
  DatasetType,
  LAYER_TYPES
} from '@kepler.gl/constants';
import {ArcGISImageSource, WMSLayer as DeckWMSLayer} from '@kepler.gl/deckgl-layers';
import {KeplerTable as KeplerDataset} from '@kepler.gl/table';
import {
  AnimationConfig,
  Field,
  LayerBaseConfig,
  VisConfigBoolean,
  VisConfigNumber,
  VisConfigSelection
} from '@kepler.gl/types';
import {DataContainerInterface} from '@kepler.gl/utils';

import {FindDefaultLayerPropsReturnValue} from '../layer-utils';
import AbstractTileLayer, {
  AbstractTileLayerVisConfigSettings,
  LayerData
} from '../vector-tile/abstract-tile-layer';
import TileDataset from '../vector-tile/common-tile/tile-dataset';
import ArcGISImageLayerIcon from './arcgis-image-layer-icon';

export const arcGISImageVisConfigs = {
  opacity: 'opacity' as const,
  transparent: {
    type: 'boolean',
    defaultValue: true,
    label: 'layerVisConfigs.transparentBackground',
    group: '',
    property: 'transparent'
  } as VisConfigBoolean,
  allowHover: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.allowHover',
    description: 'layerVisConfigs.allowHoverDescription',
    group: '',
    property: 'allowHover'
  } as VisConfigBoolean
};

export type ArcGISImageLayerVisConfig = {
  opacity: number;
  transparent: boolean;
  allowHover: boolean;
  /** Selected sublayer or raster function. Null draws the service's default view. */
  arcgisLayer: ArcGISServiceLayer | null;
};

export type ArcGISImageLayerConfig = LayerBaseConfig & {visConfig: ArcGISImageLayerVisConfig};

export type ArcGISImageLayerVisConfigSettings = AbstractTileLayerVisConfigSettings & {
  opacity: VisConfigNumber;
  transparent: VisConfigBoolean;
  allowHover: VisConfigBoolean;
  arcgisLayer: VisConfigSelection;
};

export type ArcGISImageLayerData = LayerData & {metadata?: ArcGISImageDatasetMetadata | null};

type FeatureInfo = Array<{name: string; value: string}>;

/** Images rendered on request by an ArcGIS MapServer or ImageServer. */
export default class ArcGISImageLayer extends AbstractTileLayer<{id: string}, any[]> {
  declare config: ArcGISImageLayerConfig;
  declare visConfigSettings: ArcGISImageLayerVisConfigSettings;

  private _imageSource: ArcGISImageSource | null = null;

  constructor(
    props: ConstructorParameters<typeof AbstractTileLayer>[0] & {
      arcgisLayer?: ArcGISServiceLayer | null;
    }
  ) {
    super(props);
    this.registerVisConfig(arcGISImageVisConfigs);
    this.updateLayerVisConfig({
      opacity: 0.8,
      transparent: true,
      arcgisLayer: props.arcgisLayer ?? null
    });
  }

  get type() {
    return LAYER_TYPES.arcgisImage;
  }

  get name() {
    return 'ArcGIS Image';
  }

  get layerIcon() {
    return ArcGISImageLayerIcon;
  }

  get supportedDatasetTypes(): DatasetType[] {
    return [DatasetType.ARCGIS_IMAGE];
  }

  static findDefaultLayerProps(dataset: KeplerDataset): FindDefaultLayerPropsReturnValue {
    if (dataset.type !== DatasetType.ARCGIS_IMAGE) {
      return {props: []};
    }
    const {
      label,
      layers,
      defaultLayer = ''
    } = (dataset.metadata || {}) as Partial<ArcGISImageDatasetMetadata>;
    return {
      props: [
        {
          label: dataset.label || label || 'ArcGIS Image',
          arcgisLayer: layers?.find(({name}) => name === defaultLayer) ?? null
        } as FindDefaultLayerPropsReturnValue['props'][number]
      ]
    };
  }

  // Rendered images have no fill or stroke encoding to show in the map legend.
  getLegendVisualChannels() {
    return {};
  }

  protected initTileDataset() {
    return new TileDataset<{id: string}, any[]>({
      getIterable: () => [],
      getRowCount: () => 0,
      getRowValue: () => () => null
    });
  }

  accessRowValue() {
    return () => null;
  }

  formatLayerData(datasets, oldLayerData, animationConfig): ArcGISImageLayerData {
    const dataset = datasets[this.config.dataId ?? ''];
    if (!dataset) {
      return {metadata: null};
    }
    return {
      ...super.formatLayerData(datasets, oldLayerData, animationConfig),
      metadata: dataset.metadata
    };
  }

  updateLayerMeta(dataset: KeplerDataset): void {
    if (dataset.type !== DatasetType.ARCGIS_IMAGE) {
      return;
    }
    const metadata = dataset.metadata as ArcGISImageDatasetMetadata;
    this.updateMeta({
      bounds: metadata.bounds ?? null,
      attribution: {
        title: metadata.attribution || metadata.label,
        url: metadata.serviceUrl
      }
    });
  }

  /** deck.gl reloads the image when `data` changes identity, so reuse the source. */
  _getImageSource(metadata: ArcGISImageDatasetMetadata): ArcGISImageSource {
    const {serviceUrl, serviceType, maxImageWidth, maxImageHeight} = metadata;
    const current = this._imageSource?.props;
    if (
      !this._imageSource ||
      current?.serviceUrl !== serviceUrl ||
      current?.serviceType !== serviceType ||
      current?.maxImageWidth !== maxImageWidth ||
      current?.maxImageHeight !== maxImageHeight
    ) {
      this._imageSource = new ArcGISImageSource({
        serviceUrl,
        serviceType,
        maxImageWidth,
        maxImageHeight
      });
    }
    return this._imageSource;
  }

  hasHoveredObject(objectInfo: any) {
    // The image has no features to pick. Clicking asks the service what is there.
    return this.config.visConfig.allowHover && this.isLayerHovered(objectInfo)
      ? {index: 0, ...objectInfo}
      : null;
  }

  getHoverData(
    object: any,
    _dataContainer: DataContainerInterface,
    _fields: Field[],
    _animationConfig: AnimationConfig,
    hoverInfo: {index: number; x?: number; y?: number}
  ) {
    if (!this.config.visConfig.allowHover) {
      return null;
    }
    if (Array.isArray(object?.wmsFeatureInfo)) {
      return {wmsFeatureData: object.wmsFeatureInfo};
    }
    if (hoverInfo?.x === undefined || hoverInfo?.y === undefined) {
      return null;
    }
    return {
      fieldValues: [{labelMessage: 'layer.wms.hover', value: 'Click to query the ArcGIS service'}]
    };
  }

  renderLayer(opts) {
    const {data, interactionConfig, layerCallbacks, mapState} = opts;
    const metadata = data?.metadata as ArcGISImageDatasetMetadata | null;
    if (!metadata?.serviceUrl) {
      return [];
    }
    const {opacity, transparent, allowHover, arcgisLayer} = this.config.visConfig;
    const {idx, visible, parameters} = this.getDefaultDeckLayerProps(opts);
    const pickable = Boolean(
      interactionConfig?.tooltip?.enabled && metadata.queryable && allowHover
    );
    // Remount when switching to the globe so the image gets a curved mesh (see WMSLayer).
    const globeSuffix = mapState?.globe?.enabled ? '-globe' : '';

    return [
      new DeckWMSLayer({
        id: `${this.id}-ArcGISImageLayer${globeSuffix}`,
        idx,
        serviceType: 'arcgis',
        data: this._getImageSource(metadata),
        layers: [arcgisLayer?.name ?? ''],
        opacity,
        transparent,
        visible,
        // Carries the layer blending mode on the globe.
        parameters,
        pickable,
        // @ts-ignore
        onClick: pickable
          ? info => {
              // Let deck propagate the click so the pending selection is recorded.
              void this._onClick(layerCallbacks, info);
            }
          : null
      })
    ];
  }

  async _onClick(
    layerCallbacks,
    {coordinate, layer}: Pick<PickingInfo, 'coordinate' | 'layer'>
  ): Promise<FeatureInfo | null> {
    // The picked deck layer belongs to the clicked panel, so it has the right extent.
    const {lastRequestParameters} = (layer as DeckWMSLayer | null)?.state ?? {};
    if (!coordinate || !lastRequestParameters || !this._imageSource) {
      return null;
    }
    let featureInfo: FeatureInfo | null = null;
    try {
      featureInfo = await this._imageSource.identify({
        coordinate: coordinate as [number, number],
        bbox: lastRequestParameters.bbox,
        srs: lastRequestParameters.srs,
        width: lastRequestParameters.width,
        height: lastRequestParameters.height,
        layer: lastRequestParameters.layers[0] ?? ''
      });
    } catch (error) {
      console.warn('Failed to query the ArcGIS service:', error);
    }
    layerCallbacks?.onWMSFeatureInfo?.({featureInfo, coordinate});
    return featureInfo;
  }
}
