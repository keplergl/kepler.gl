// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {notNullorUndefined} from '@kepler.gl/common-utils';
import type {BitmapLayerPickingInfo} from '@deck.gl/layers';
import type {Feature, Polygon} from 'geojson';
import {DatasetType, WMSDatasetMetadata, LAYER_TYPES} from '@kepler.gl/constants';
import {WMSLayer as DeckWMSLayer} from '@kepler.gl/deckgl-layers';
import {
  KeplerTable as KeplerDataset,
  buildWmsGetLegendGraphicUrl,
  buildWmsGetMapUrl
} from '@kepler.gl/table';
import {
  AnimationConfig,
  Field,
  LayerBaseConfig,
  RGBColor,
  VisConfigBoolean,
  VisConfigNumber,
  VisConfigSelection
} from '@kepler.gl/types';
import {DataContainerInterface, rgbToHex} from '@kepler.gl/utils';

import TileDataset from '../vector-tile/common-tile/tile-dataset';
import WMSLayerIcon from './wms-layer-icon';
import {FindDefaultLayerPropsReturnValue} from '../layer-utils';
import {
  downloadBlob,
  isDownloadableImageBlob,
  polygonBbox,
  polygonToBboxRectangle
} from '../raster-tile/raster-tile-extract';
import {mercatorPixelSizeForBbox} from '../raster-tile/raster-tile-identify';

import AbstractTileLayer, {
  AbstractTileLayerVisConfigSettings,
  LayerData
} from '../vector-tile/abstract-tile-layer';

// Types
export type WMSTile = {
  id: string;
  url: string;
};

export const wmsTileVisConfigs = {
  opacity: 'opacity' as const,
  transparent: 'transparent' as const,
  allowHover: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.allowHover',
    description: 'layerVisConfigs.allowHoverDescription',
    group: '',
    property: 'allowHover'
  } as VisConfigBoolean
};

export type WMSLayerVisConfig = {
  opacity: number;
  transparent?: boolean;
  allowHover: boolean;
  wmsLayer: {
    name: string;
    title: string;
    boundingBox: number[][];
    queryable: boolean;
    legendUrl?: string | null;
  } | null;
};

export type WMSLayerConfig = LayerBaseConfig & {
  visConfig: WMSLayerVisConfig;
};

// Extend visConfigSettings to satisfy AbstractTileLayer
export type WMSLayerVisConfigSettings = AbstractTileLayerVisConfigSettings & {
  opacity: VisConfigNumber;
  transparent: VisConfigBoolean;
  allowHover: VisConfigBoolean;
  wmsLayer: VisConfigSelection;
};

// Extend LayerData for WMS
export type WMSLayerData = LayerData & {
  tilesetDataUrl?: string | null;
  metadata?: any;
};

/** Longest side of a WMS clip image requested for Extract data. */
export const WMS_CLIP_MAX_SIZE = 2048;

type WMSClipRequest = {
  feature: Feature<Polygon>;
  url: string;
  layerName: string;
  width: number;
  height: number;
};

// Class Definition
const NUMERIC_TEXT = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
const IDENTIFIER_NAME = /^(fid|id|gid|objectid|ogc fid|feature id)$/i;

/**
 * Parsed GetFeatureInfo rows that merge attributes from more than one feature.
 * Rows pass by reference from the parser to the pinned tooltip, so marking them
 * here keeps the public row shape unchanged.
 */
const multiFeatureResponses = new WeakSet<object>();

/**
 * Values worth charting from a GetFeatureInfo response: one feature whose
 * attributes are all numeric, such as coverage bands, ignoring identifiers.
 * Responses with text fields or several features are left to the table.
 */
export function getWMSChartValues(
  rows: Array<{name: string; value: string}>
): Array<{name: string; value: number}> {
  if (multiFeatureResponses.has(rows)) return [];
  if (new Set(rows.map(row => row.name)).size !== rows.length) return [];
  // Identifiers such as `coverage.17` are not readings, so they never block a chart.
  const readings = rows.filter(row => !IDENTIFIER_NAME.test(row.name.trim()));
  if (!readings.every(row => NUMERIC_TEXT.test(String(row.value).trim()))) return [];
  const values = readings
    .map(row => ({name: row.name, value: Number(row.value)}))
    .filter(row => Number.isFinite(row.value));
  return values.length > 1 ? values : [];
}

const COLOR_BAND_NAME = /^(red|green|blue|alpha)[ _]band$/i;

/** A GetFeatureInfo row; `color` marks a row that stands for a picked display color. */
type WMSFeatureInfoRow = {name: string; value: string; color?: RGBColor};

/**
 * Detects a GetFeatureInfo response that reports a rendered image's display
 * channels (GeoServer's RED_BAND, GREEN_BAND, BLUE_BAND and optional ALPHA_BAND)
 * rather than data values, and folds it into one color row. A fully transparent
 * pixel has no data. Returns null for any other response.
 */
function getWMSPixelColorRow(rows: Array<{name: string; value: string}>): WMSFeatureInfoRow | null {
  if (multiFeatureResponses.has(rows) || rows.length < 3 || rows.length > 4) return null;
  const channels: Record<string, number> = {};
  for (const row of rows) {
    const match = COLOR_BAND_NAME.exec(row.name.trim());
    const text = String(row.value).trim();
    const value = Number(text);
    if (!match || !NUMERIC_TEXT.test(text) || value < 0 || value > 255) return null;
    const channel = match[1].toLowerCase();
    if (channel in channels) return null;
    channels[channel] = value;
  }
  const {red, green, blue, alpha} = channels;
  if (red === undefined || green === undefined || blue === undefined) return null;
  if (alpha === 0) return {name: 'Color', value: 'No data'};
  const color: RGBColor = [Math.round(red), Math.round(green), Math.round(blue)];
  return {name: 'Color', value: rgbToHex(color), color};
}

export default class WMSLayer extends AbstractTileLayer<WMSTile, any[]> {
  declare config: WMSLayerConfig;
  declare visConfigSettings: WMSLayerVisConfigSettings;

  // Constructor
  constructor(
    props: ConstructorParameters<typeof AbstractTileLayer>[0] & {
      layers?: WMSDatasetMetadata['layers'];
    }
  ) {
    super(props);

    const defaultWmsLayer = props.layers?.[0] ?? null;

    this.registerVisConfig(wmsTileVisConfigs);

    this.updateLayerVisConfig({
      opacity: 0.8, // Default opacity
      wmsLayer: defaultWmsLayer,
      transparent: true
    });
  }

  // Properties
  get type() {
    return LAYER_TYPES.wms;
  }

  get name() {
    return 'WMS Tile';
  }

  get layerIcon() {
    return WMSLayerIcon;
  }

  // Static Methods
  static findDefaultLayerProps(dataset: KeplerDataset): FindDefaultLayerPropsReturnValue {
    if (dataset.type !== DatasetType.WMS_TILE) {
      return {props: []};
    }
    const {label} = dataset.metadata || {};
    const props = {
      label: label || 'WMS Layer',
      layers: dataset.metadata?.layers || []
    };

    return {props: [props]};
  }

  // Instance Methods
  get supportedDatasetTypes(): DatasetType[] {
    return [DatasetType.WMS_TILE];
  }

  // Image overlay has no fill/stroke encoding to show in the map legend
  getLegendVisualChannels() {
    return {};
  }

  getLegendImageUrl(): string | null {
    const serviceLayer = this._getCurrentServiceLayer();
    if (!serviceLayer?.name) {
      return null;
    }
    const refreshedLegendUrl = this._getRefreshedServiceLayer(serviceLayer.name)?.legendUrl;
    const legendUrl = refreshedLegendUrl || serviceLayer.legendUrl;
    if (legendUrl) {
      return legendUrl;
    }
    const tilesetDataUrl = this.meta?.tilesetDataUrl;
    if (typeof tilesetDataUrl === 'string' && tilesetDataUrl) {
      return buildWmsGetLegendGraphicUrl(tilesetDataUrl, serviceLayer.name, {
        version: this.meta?.wmsVersion
      });
    }
    return null;
  }

  protected initTileDataset() {
    // Provide dummy accessors for raster/WMS
    return new TileDataset<WMSTile, any[]>({
      getIterable: _tile => [],
      getRowCount: () => 0,
      getRowValue: () => () => null
    });
  }

  accessRowValue(_field?: Field, _indexKey?: number | null) {
    // WMS layers are raster, so no row access; return a dummy accessor
    return () => null;
  }

  getDataUpdateTriggers(dataset: KeplerDataset) {
    const triggers = super.getDataUpdateTriggers(dataset);
    return {
      ...triggers,
      getMeta: {...triggers.getMeta, wmsLayer: this._getCurrentServiceLayer()?.name ?? null}
    };
  }

  formatLayerData(datasets, oldLayerData, animationConfig): WMSLayerData {
    const {dataId} = this.config;
    if (!notNullorUndefined(dataId) || !datasets[dataId]) {
      return {
        tilesetDataUrl: null,
        metadata: null
      };
    }
    const dataset = datasets[dataId];
    const metadata = dataset?.metadata;

    return {
      ...super.formatLayerData(datasets, oldLayerData, animationConfig),
      tilesetDataUrl: metadata?.tilesetDataUrl || null, // URL for WMS tiles
      metadata: dataset?.metadata
    };
  }

  _getCurrentServiceLayer() {
    const {visConfig} = this.config;
    return visConfig.wmsLayer ?? null;
  }

  _getRefreshedServiceLayer(layerName: string) {
    const layers = this.meta?.layers;
    if (!Array.isArray(layers)) {
      return null;
    }
    return layers.find(layer => layer?.name === layerName) ?? null;
  }

  updateLayerMeta(dataset: KeplerDataset): void {
    if (dataset.type !== DatasetType.WMS_TILE) {
      return;
    }

    const metadata = dataset.metadata as WMSDatasetMetadata | undefined;
    const currentLayer = this._getCurrentServiceLayer();
    const refreshedLayer =
      currentLayer?.name && metadata?.layers
        ? metadata.layers.find(layer => layer.name === currentLayer.name)
        : undefined;

    if (currentLayer && refreshedLayer) {
      this.updateLayerVisConfig({
        wmsLayer: {
          ...currentLayer,
          ...refreshedLayer
        }
      });
    }

    const selectedLayer = this._getCurrentServiceLayer();
    this.updateMeta({bounds: selectedLayer?.boundingBox ?? null});

    if (metadata?.layers) {
      this.updateMeta({
        layers: metadata.layers
      });
    }
    if (metadata?.tilesetDataUrl) {
      this.updateMeta({
        tilesetDataUrl: metadata.tilesetDataUrl,
        wmsVersion: metadata.version
      });
    }
    if (metadata?.attribution) {
      this.updateMeta({
        attribution: {title: metadata.attribution, url: metadata.tilesetDataUrl || ''}
      });
    } else if (metadata?.label) {
      this.updateMeta({
        attribution: {title: metadata.label, url: metadata.tilesetDataUrl || ''}
      });
    }
  }

  /**
   * GetMap request covering the lon/lat bbox of a drawn polygon, in EPSG:3857
   * like the rendered 2D layer, with its longest side capped at WMS_CLIP_MAX_SIZE.
   */
  _getClipRequest(feature: Feature<Polygon> | null): WMSClipRequest | null {
    if (!feature?.geometry) {
      return null;
    }
    const rectangle = polygonToBboxRectangle(feature);
    const bbox = rectangle && polygonBbox(rectangle);
    const layerName = this._getCurrentServiceLayer()?.name;
    const serviceUrl = this.meta?.tilesetDataUrl;
    if (!rectangle || !bbox || !layerName || typeof serviceUrl !== 'string') {
      return null;
    }
    const {width, height} = mercatorPixelSizeForBbox(bbox, WMS_CLIP_MAX_SIZE);
    const url = buildWmsGetMapUrl(serviceUrl, {
      layerName,
      bbox,
      width,
      height,
      version: this.meta?.wmsVersion,
      transparent: this.config.visConfig.transparent !== false
    });
    return url ? {feature: rectangle, url, layerName, width, height} : null;
  }

  /**
   * Properties saved with the clip. The request URL is left out on purpose:
   * WMS service URLs often carry API keys or tokens, and the sidecar is meant
   * to be shared with the image.
   */
  _getClipProperties(request: WMSClipRequest): Record<string, string | number> {
    return {
      layer: this.config.label,
      wms_layer: request.layerName,
      shape: 'Rectangle',
      crs: 'EPSG:3857',
      width: request.width,
      height: request.height
    };
  }

  /**
   * Describe the GetMap clip Extract data would download for a drawn polygon.
   * WMS serves rendered images, so there are no rows to copy into a dataset.
   */
  extractInsideFeature(feature: Feature<Polygon> | null): {
    kind: 'geojson';
    features: Array<{type: 'Feature'; geometry: any; properties: Record<string, string | number>}>;
    rowCount: number;
  } | null {
    if (!feature?.geometry) {
      return null;
    }
    const request = this._getClipRequest(feature);
    if (!request) {
      return {kind: 'geojson', features: [], rowCount: 0};
    }
    return {
      kind: 'geojson',
      features: [
        {
          type: 'Feature',
          geometry: request.feature.geometry,
          properties: this._getClipProperties(request)
        }
      ],
      rowCount: 1
    };
  }

  /**
   * Download a GetMap PNG for the polygon's lon/lat bbox plus a GeoJSON sidecar
   * with the bbox rectangle, WMS layer name and image size. The sidecar is only written when
   * the server returns an image.
   */
  async downloadClip(feature: Feature<Polygon> | null): Promise<{png: boolean; json: boolean}> {
    const request = this._getClipRequest(feature);
    if (!request) {
      return {png: false, json: false};
    }
    const response = await fetch(request.url);
    if (!response.ok) {
      return {png: false, json: false};
    }
    const blob = await response.blob();
    // Servers report errors as XML with a 200 status.
    if (!isDownloadableImageBlob(blob)) {
      return {png: false, json: false};
    }
    const fileBase = (this.config.label || 'wms').replace(/[^\w.-]+/g, '_');
    downloadBlob(blob, `${fileBase}-clip.png`);
    const sidecar = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: this._getClipProperties(request),
          geometry: request.feature.geometry
        }
      ]
    };
    downloadBlob(
      new Blob([JSON.stringify(sidecar, null, 2)], {type: 'application/json'}),
      `${fileBase}-clip.json`
    );
    return {png: true, json: true};
  }

  hasHoveredObject(objectInfo: any) {
    if (!this.config.visConfig.allowHover) {
      return null;
    }
    // For WMS layers, we consider it hovered if the layer is picked
    // The actual feature info will be retrieved via getHoverData
    if (this.isLayerHovered(objectInfo)) {
      return {
        index: 0, // WMS layers don't have discrete data points, so we use index 0
        ...objectInfo
      };
    }
    return null;
  }

  getHoverData(
    object: any,
    dataContainer: DataContainerInterface,
    fields: Field[],
    animationConfig: AnimationConfig,
    hoverInfo: {index: number; x?: number; y?: number}
  ) {
    if (!this.config.visConfig.allowHover) {
      return null;
    }
    // Check if this is a WMS feature info object from clicked state
    if (object?.wmsFeatureInfo) {
      if (Array.isArray(object.wmsFeatureInfo)) {
        const colorRow = getWMSPixelColorRow(object.wmsFeatureInfo);
        return {
          wmsFeatureData: colorRow ? [colorRow] : object.wmsFeatureInfo,
          wmsValues: getWMSChartValues(object.wmsFeatureInfo)
        };
      }

      return {
        wmsFeatureData: [
          {
            name: 'WMS Feature Info',
            value: object.wmsFeatureInfo
          }
        ]
      };
    }

    if (hoverInfo.x !== undefined && hoverInfo.y !== undefined) {
      return {
        fieldValues: [
          {
            labelMessage: 'layer.wms.hover',
            value: 'Click to query WMS feature info'
          }
        ]
      };
    }

    return null;
  }

  renderLayer(opts) {
    const {visConfig} = this.config;
    const {data, interactionConfig, layerCallbacks, mapState} = opts;
    const wmsLayer = this._getCurrentServiceLayer();
    if (!wmsLayer) {
      return [];
    }
    const {name: wmsLayerName, queryable} = wmsLayer;
    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const pickable = Boolean(
      interactionConfig?.tooltip?.enabled && queryable && visConfig.allowHover
    );

    // Append `-globe` to the id in globe mode so switching view modes remounts the
    // deck layer. deck.gl's BitmapLayer only re-tessellates its mesh when `bounds`
    // change, so without a remount a WMS image loaded in 2D keeps its flat quad and
    // cuts straight through the sphere until the next image happens to load.
    const globeSuffix = mapState?.globe?.enabled ? '-globe' : '';

    const deckLayer = new DeckWMSLayer({
      id: `${this.id}-WMSLayer${globeSuffix}` as string,
      idx: defaultLayerProps.idx,
      serviceType: 'wms',
      data: data.tilesetDataUrl,
      layers: [wmsLayerName],
      opacity: visConfig.opacity,
      transparent: visConfig.transparent,
      // layer should be visible and, if splitMap, shown in one of the panels
      visible: defaultLayerProps.visible,
      pickable,
      // @ts-ignore
      onClick: pickable
        ? info => {
            // Let deck propagate the click so the pending selection is recorded.
            void this._onClick(layerCallbacks, info);
          }
        : null
    });

    return [deckLayer];
  }

  protected async _onClick(
    layerCallbacks,
    {
      bitmap,
      coordinate,
      layer
    }: Omit<BitmapLayerPickingInfo, 'bitmap'> & {
      bitmap?: BitmapLayerPickingInfo['bitmap'];
    }
  ) {
    if (!bitmap) return null;

    const x = bitmap.pixel[0];
    const y = bitmap.pixel[1];
    // PickingInfo carries the actual composite layer for the clicked panel.
    const featureInfo = await this.getWMSFeatureInfo(x, y, layer as DeckWMSLayer | null);

    if (layerCallbacks?.onWMSFeatureInfo) {
      layerCallbacks.onWMSFeatureInfo({featureInfo, coordinate});
    }

    return featureInfo;
  }

  // Method to retrieve WMS feature info asynchronously
  protected async getWMSFeatureInfo(
    x: number,
    y: number,
    deckLayer?: DeckWMSLayer | null
  ): Promise<Array<{name: string; value: string}> | null> {
    try {
      if (deckLayer && typeof deckLayer.getFeatureInfoText === 'function') {
        const featureInfoXml = await deckLayer.getFeatureInfoText(x, y);
        if (featureInfoXml) {
          // Parse the XML response to extract attributes
          const parsedAttributes = this.parseWMSFeatureInfo(featureInfoXml);
          return parsedAttributes.length > 0 ? parsedAttributes : null;
        }
      }
      return null;
    } catch (error) {
      console.warn('Failed to get WMS feature info:', error);
      return null;
    }
  }

  // Helper method to parse WMS XML response
  protected parseWMSFeatureInfo(xmlString: string): Array<{name: string; value: string}> {
    try {
      // Simple XML parsing to extract feature attributes
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlString, 'text/xml');

      const attributes: Array<{name: string; value: string}> = [];
      let featureCount = 0;

      // Look for feature members
      const featureMembers = xmlDoc.getElementsByTagName('gml:featureMember');

      for (let i = 0; i < featureMembers.length; i++) {
        const featureMember = featureMembers[i];

        // Get all child elements that contain attribute data
        const children = featureMember.children;

        for (let j = 0; j < children.length; j++) {
          const feature = children[j];
          const featureChildren = feature.children;
          const before = attributes.length;

          // Extract attribute name-value pairs
          for (let k = 0; k < featureChildren.length; k++) {
            const attr = featureChildren[k];
            const tagName = attr.tagName;
            const value = attr.textContent || '';

            // Clean up the tag name (remove namespace prefix)
            const cleanName = tagName.includes(':') ? tagName.split(':')[1] : tagName;

            // Skip empty values and geometry elements
            if (value.trim() && !cleanName.toLowerCase().includes('geom')) {
              attributes.push({
                name: cleanName.replace(/_/g, ' ').toUpperCase(),
                value: value.trim()
              });
            }
          }
          if (attributes.length > before) featureCount++;
        }
      }

      if (featureCount > 1) multiFeatureResponses.add(attributes);
      return attributes;
    } catch (error) {
      console.warn('Error parsing WMS feature info XML:', error);
      return [];
    }
  }
}
