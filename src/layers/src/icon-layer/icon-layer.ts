// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';

import Window from 'global/window';
import {BrushingExtension} from '@deck.gl/extensions';
import {MAX_LATITUDE} from '@math.gl/web-mercator';

import {SvgIconLayer} from '@kepler.gl/deckgl-layers';
import IconLayerIcon from './icon-layer-icon';
import {ICON_FIELDS, CULL_MODE, GEOCODER_LAYER_ID} from '@kepler.gl/constants';
import IconInfoModalFactory from './icon-info-modal';
import Layer, {LayerBaseConfig, LayerBaseConfigPartial} from '../base-layer';
import {assignPointPairToLayerColumn, FindDefaultLayerPropsReturnValue} from '../layer-utils';
import {isTest} from '@kepler.gl/utils';
import {getTextOffsetByRadius, formatTextLabelData} from '../layer-text-label';
import {getVisualZoom, LayerZoomState} from '../layer-zoom';
import {default as KeplerTable} from '@kepler.gl/table';
import {getApplicationConfig, DataContainerInterface} from '@kepler.gl/utils';
import type {SvgIcon} from '@kepler.gl/utils';
import GEOCODER_PLACE_ICON from './geocoder-icon';
import {applyDefaultColorField} from '../layer-color-utils';
import {
  ColorRange,
  VisConfigBoolean,
  VisConfigColorRange,
  VisConfigNumber,
  VisConfigRange,
  Merge,
  LayerColumn,
  BindedLayerCallbacks
} from '@kepler.gl/types';

export type IconLayerColumnsConfig = {
  lat: LayerColumn;
  lng: LayerColumn;
  altitude: LayerColumn;
  icon: LayerColumn;
  angle?: LayerColumn;
};

type IconGeometry = object | null;

export type IconLayerVisConfigSettings = {
  radius: VisConfigNumber;
  fixedRadius: VisConfigBoolean;
  opacity: VisConfigNumber;
  colorRange: VisConfigColorRange;
  radiusRange: VisConfigRange;
};

export type IconLayerVisConfig = {
  radius: number;
  fixedRadius: boolean;
  opacity: number;
  colorRange: ColorRange;
  radiusRange: [number, number];
  billboard: boolean;
};

export type IconLayerConfig = Merge<
  LayerBaseConfig,
  {columns: IconLayerColumnsConfig; visConfig: IconLayerVisConfig}
>;

export type IconLayerData = {index: number; icon: string};

const brushingExtension = new BrushingExtension();

export const iconPosAccessor =
  ({lat, lng, altitude}: IconLayerColumnsConfig) =>
  (dc: DataContainerInterface) =>
  d =>
    [
      dc.valueAt(d.index, lng.fieldIdx),
      dc.valueAt(d.index, lat.fieldIdx),
      altitude?.fieldIdx > -1 ? dc.valueAt(d.index, altitude.fieldIdx) : 0
    ];

export const iconAccessor =
  ({icon}: IconLayerColumnsConfig) =>
  (dc: DataContainerInterface) =>
  d =>
    dc.valueAt(d.index, icon.fieldIdx);

export const iconRequiredColumns: ['lat', 'lng', 'icon'] = ['lat', 'lng', 'icon'];
export const iconOptionalColumns: ['altitude', 'angle'] = ['altitude', 'angle'];

/** Raw degrees, counter-clockwise. Do not scale angles by the dataset domain. */
export const iconAngleAccessor =
  ({angle}: IconLayerColumnsConfig) =>
  (dc: DataContainerInterface) => {
    if (!angle || angle.fieldIdx < 0) return 0;
    return (d: {index: number}) => {
      const value = dc.valueAt(d.index, angle.fieldIdx);
      // Arrow integer columns can return bigint. Reduce before converting to avoid precision loss.
      const degrees = typeof value === 'bigint' ? Number(value % BigInt(360)) : value;
      return Number.isFinite(degrees) ? degrees % 360 : 0;
    };
  };

export const pointVisConfigs: {
  radius: 'radius';
  fixedRadius: 'fixedRadius';
  opacity: 'opacity';
  colorRange: 'colorRange';
  radiusRange: 'radiusRange';
  billboard: 'billboard';
} = {
  radius: 'radius',
  fixedRadius: 'fixedRadius',
  opacity: 'opacity',
  colorRange: 'colorRange',
  radiusRange: 'radiusRange',
  billboard: 'billboard'
};

const BOTTOM_ANCHOR_ICONS = ['place'];

function flatterIconPositions(icon) {
  // had to flip y, since @luma modal has changed
  return icon.mesh.cells.reduce((prev, cell) => {
    cell.forEach(p => {
      prev.push(
        ...[icon.mesh.positions[p][0], -icon.mesh.positions[p][1], icon.mesh.positions[p][2]]
      );
    });
    return prev;
  }, []);
}

/**
 * Anchors icon geometry at its bottom tip and normalizes it to fit within the
 * ScatterplotLayer unit circle (radius ≤ 1). After shifting the tip to y=0,
 * computes a uniform scale so the farthest vertex stays within the unit disk.
 * GEOCODER_ICON_SIZE must compensate for this scale (original_size / scale).
 */
function anchorIconAtBottom(positions: number[]): number[] {
  const anchored = positions.slice();
  let minY = Infinity;
  for (let i = 1; i < anchored.length; i += 3) {
    if (anchored[i] < minY) minY = anchored[i];
  }
  // Shift tip to y=0
  for (let i = 1; i < anchored.length; i += 3) {
    anchored[i] -= minY;
  }
  // Compute the maximum distance from origin across all vertices
  let maxDist = 0;
  for (let i = 0; i < anchored.length; i += 3) {
    const x = anchored[i];
    const y = anchored[i + 1];
    const dist = Math.sqrt(x * x + y * y);
    if (dist > maxDist) maxDist = dist;
  }
  // Normalize so all vertices fit within the unit circle
  if (maxDist > 1) {
    const scale = 1 / maxDist;
    for (let i = 0; i < anchored.length; i += 3) {
      anchored[i] *= scale;
      anchored[i + 1] *= scale;
    }
  }
  return anchored;
}

export default class IconLayer extends Layer {
  getIconAccessor: (dataContainer: DataContainerInterface) => (d: any) => any;
  _layerInfoModal: () => JSX.Element;
  iconGeometry: IconGeometry;
  iconGeometryVersion: number;

  onRedrawNeeded: BindedLayerCallbacks['onRedrawNeeded'];

  declare visConfigSettings: IconLayerVisConfigSettings;
  declare config: IconLayerConfig;

  constructor(
    props: {
      id?: string;
      iconGeometry?: IconGeometry;
      svgIcons?: SvgIcon[];
    } & LayerBaseConfigPartial
  ) {
    super(props);

    this.registerVisConfig(pointVisConfigs);
    this.getPositionAccessor = (dataContainer: DataContainerInterface) =>
      iconPosAccessor(this.config.columns)(dataContainer);
    this.getIconAccessor = dataContainer => iconAccessor(this.config.columns)(dataContainer);

    this._layerInfoModal = IconInfoModalFactory(props.svgIcons);
    this.iconGeometry = props.iconGeometry || null;
    this.iconGeometryVersion = 0;

    const fallbackIcons = props.id === GEOCODER_LAYER_ID ? [GEOCODER_PLACE_ICON] : [];
    if (fallbackIcons.length) {
      this.setSvgIcons(
        props.svgIcons ? this.mergeIcons(fallbackIcons, props.svgIcons) : fallbackIcons
      );
      if (props.svgIcons) {
        return;
      }
    }

    if (isTest()) {
      return;
    }
    if (props.svgIcons) {
      // if svg icons are passed in then bypass fetching of remote svg icons
      this.setSvgIcons(props.svgIcons);
    } else {
      // prepare layer info modal and fetch remote svg icons
      this.getSvgIcons(fallbackIcons);
    }
  }

  get svgIconUrl() {
    return `${getApplicationConfig().cdnUrl}/icons/svg-icons.json`;
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {name: 'color', label: 'Color', type: 'color'},
      {
        name: 'radius',
        label: 'Radius',
        range: this.visConfigSettings.radius.range,
        step: this.visConfigSettings.radius.step
      }
    ];
    return props.filter(
      prop =>
        (prop.name !== 'color' || !this.config[this.visualChannels.color.field]) &&
        (prop.name !== 'radius' ||
          (!this.config[this.visualChannels.size.field] && !this.config.visConfig.fixedRadius))
    );
  }

  get type(): 'icon' {
    return 'icon';
  }

  get requiredLayerColumns() {
    return iconRequiredColumns;
  }

  get optionalColumns() {
    return iconOptionalColumns;
  }

  get columnPairs() {
    return this.defaultPointColumnPairs;
  }

  get layerIcon() {
    return IconLayerIcon;
  }

  get visualChannels() {
    return {
      color: {
        ...super.visualChannels.color,
        accessor: 'getFillColor',
        defaultValue: config => config.color
      },
      size: {
        ...super.visualChannels.size,
        property: 'radius',
        range: 'radiusRange',
        channelScaleType: 'radius',
        accessor: 'getRadius',
        defaultValue: 1
      }
    };
  }

  setInitialLayerConfig(dataset: KeplerTable) {
    applyDefaultColorField(this, dataset);
    return this;
  }

  get layerInfoModal() {
    return {
      id: 'iconInfo',
      template: this._layerInfoModal,
      modalProps: {
        title: 'modal.iconInfo.title'
      }
    };
  }

  getZoomFactor(mapState: LayerZoomState) {
    return Math.pow(2, 14 - getVisualZoom(mapState) + (mapState.zoomOffset ?? 0));
  }

  getSvgIcons(fallbackIcons: SvgIcon[] = []) {
    const fetchConfig = {
      method: 'GET',
      mode: 'cors',
      cache: 'no-cache'
    };

    const appConfig = getApplicationConfig();
    const customIconUrl = appConfig.customIconUrl;

    const cdnPromise =
      Window.fetch && this.svgIconUrl
        ? Window.fetch(this.svgIconUrl, fetchConfig)
            .then(response => {
              if (!response.ok) {
                throw new Error(`Failed to load svg-icons.json: ${response.status}`);
              }
              return response.json();
            })
            .then((parsed: {svgIcons?: SvgIcon[]} = {}) => parsed.svgIcons || [])
            .catch(err => {
              console.error('Error fetching or parsing svg-icons.json:', err);
              return [] as SvgIcon[];
            })
        : Promise.resolve([] as SvgIcon[]);

    const customUrlPromise =
      Window.fetch && customIconUrl
        ? Window.fetch(customIconUrl, fetchConfig)
            .then(response => {
              if (!response.ok) {
                throw new Error(
                  `Failed to load custom icons from ${customIconUrl}: ${response.status}`
                );
              }
              return response.json();
            })
            .then((parsed: {svgIcons?: SvgIcon[]} = {}) => parsed.svgIcons || [])
            .catch(err => {
              console.error(`Error fetching custom icons from ${customIconUrl}:`, err);
              return [] as SvgIcon[];
            })
        : Promise.resolve([] as SvgIcon[]);

    return Promise.all([cdnPromise, customUrlPromise])
      .then(([cdnIcons, remoteCustomIcons]) => {
        const iconsWithFallback = this.mergeIcons(fallbackIcons, cdnIcons);
        const mergedCdnAndRemote = this.mergeIcons(iconsWithFallback, remoteCustomIcons);
        this.setSvgIcons(mergedCdnAndRemote);
      })
      .catch(() => {
        this.setSvgIcons(fallbackIcons);
      });
  }

  setSvgIcons(svgIcons: SvgIcon[] = []) {
    const customIcons = getApplicationConfig().customIcons || [];
    const allIcons = this.mergeIcons(svgIcons, customIcons);

    this.iconGeometry = allIcons.reduce(
      (accu, curr) => ({
        ...accu,
        [curr.id]: flatterIconPositions(curr)
      }),
      {}
    );

    // Increment version when SVG icons are loaded to trigger layer re-render
    this.iconGeometryVersion += 1;

    this._layerInfoModal = IconInfoModalFactory(allIcons);

    // Trigger a map redraw so deck.gl picks up the new geometry
    this.onRedrawNeeded?.();
  }

  /**
   * Merge default icons with custom icons. Custom icons with the same id
   * as a default icon will override the default.
   */
  mergeIcons(defaultIcons: SvgIcon[], customIcons: SvgIcon[]): SvgIcon[] {
    if (!customIcons.length) return defaultIcons;

    const iconMap = new Map<string, SvgIcon>();
    for (const icon of defaultIcons) {
      iconMap.set(icon.id, icon);
    }
    for (const icon of customIcons) {
      iconMap.set(icon.id, icon);
    }
    return Array.from(iconMap.values());
  }

  static findDefaultLayerProps({
    fieldPairs = [],
    fields = []
  }: KeplerTable): FindDefaultLayerPropsReturnValue {
    const notFound: FindDefaultLayerPropsReturnValue = {props: []};
    if (!fieldPairs.length || !fields.length) {
      return notFound;
    }

    const iconFields = fields.filter(({name}) =>
      name
        .replace(/[_,.]+/g, ' ')
        .trim()
        .split(' ')
        .some(seg => ICON_FIELDS.icon.includes(seg))
    );

    if (!iconFields.length) {
      return notFound;
    }

    // create icon layers for first point pair
    const ptPair = fieldPairs[0];
    const columns = assignPointPairToLayerColumn(ptPair, true);

    const props = iconFields.map(iconField => ({
      label: iconField.name.replace(/[_,.]+/g, ' ').trim(),
      columns: {
        ...columns,
        icon: {
          value: iconField.name,
          fieldIdx: iconField.fieldIdx
        }
      },
      isVisible: true
    }));

    return {props};
  }

  getFilteredItemCount() {
    // use total
    if (Object.keys(this.filteredItemCount).length) {
      return Object.values(this.filteredItemCount).reduce(
        (total, curr) => (Number.isFinite(curr) ? total + curr : total),
        0
      );
    }

    return null;
  }

  calculateDataAttribute({dataContainer, filteredIndex}: KeplerTable, getPosition) {
    const getIcon = this.getIconAccessor(dataContainer);
    const data: IconLayerData[] = [];

    for (let i = 0; i < filteredIndex.length; i++) {
      const index = filteredIndex[i];
      const rowIndex = {index};
      const pos = getPosition(rowIndex);
      const icon = getIcon(rowIndex);

      // if doesn't have point lat or lng, do not add the point
      // deck.gl can't handle position = null
      if (pos.every(Number.isFinite) && typeof icon === 'string') {
        data.push({
          index,
          icon
        });
      }
    }

    return data;
  }

  formatLayerData(datasets, oldLayerData) {
    if (this.config.dataId === null) {
      return {};
    }
    const {textLabel} = this.config;
    const {gpuFilter, dataContainer} = datasets[this.config.dataId];

    const getPosition = this.getPositionAccessor(dataContainer);

    const {data, triggerChanged} = this.updateData(datasets, oldLayerData);

    // get all distinct characters in the text labels
    const textLabels = formatTextLabelData({
      textLabel,
      triggerChanged,
      oldLayerData,
      data,
      dataContainer
    });

    const accessors = this.getAttributeAccessors({dataContainer});

    return {
      data,
      getPosition,
      getAngle: iconAngleAccessor(this.config.columns)(dataContainer),
      getFilterValue: gpuFilter.filterValueAccessor(dataContainer)(),
      textLabels,
      ...accessors
    };
  }

  updateLayerMeta(dataset: KeplerTable, getPosition) {
    const {dataContainer} = dataset;
    const bounds = this.getPointsBounds(dataContainer, getPosition);
    this.updateMeta({bounds});
  }

  isLayerHovered(objectInfo): boolean {
    if (super.isLayerHovered(objectInfo)) return true;
    const layerId = objectInfo?.layer?.props?.id;
    // Picks can retain a previous geometry version after custom icons finish loading.
    return Boolean(
      objectInfo?.picked &&
        layerId?.startsWith(`${this.id}_`) &&
        /^\d+$/.test(layerId.slice(this.id.length + 1))
    );
  }

  renderLayer(opts) {
    opts = this.getAgeStyledLayerProps(opts);
    const {data, gpuFilter, objectHovered, mapState, interactionConfig, layerCallbacks} = opts;

    // Store callback to trigger map redraw when icon geometry loads asynchronously
    this.onRedrawNeeded = layerCallbacks?.onRedrawNeeded;

    const radiusScale = this.getRadiusScaleByZoom(mapState);
    const scaleByIconLatitude = mapState.globe?.enabled && !this.config.visConfig.fixedRadius;
    // Mercator enlarges a meter by sec(latitude). Match that scale for zoom-sized
    // icons using the icon's latitude, which stays constant during globe rotation.
    const getRadius = scaleByIconLatitude
      ? (d: IconLayerData) => {
          const latitude = Math.min(Math.abs(data.getPosition(d)[1]), MAX_LATITUDE);
          const radius = typeof data.getRadius === 'function' ? data.getRadius(d) : data.getRadius;
          return radius / Math.cos((latitude * Math.PI) / 180);
        }
      : data.getRadius;

    const layerProps = {
      radiusScale,
      billboard: this.config.visConfig.billboard,
      ...(this.config.visConfig.fixedRadius ? {} : {radiusMaxPixels: 500})
    };

    const visualTriggers = this.getVisualChannelUpdateTriggers(opts);
    const updateTriggers = {
      getPosition: this.config.columns,
      getAngle: this.config.columns.angle,
      getFilterValue: gpuFilter.filterValueUpdateTriggers,
      ...visualTriggers,
      getRadius: {
        ...visualTriggers.getRadius,
        latitudeColumn: scaleByIconLatitude ? this.config.columns.lat : null
      }
    };

    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const brushingProps = this.getBrushingExtensionProps(interactionConfig);
    const getPixelOffset = getTextOffsetByRadius(radiusScale, getRadius, mapState);
    const extensions = [...defaultLayerProps.extensions, brushingExtension];

    // shared Props between layer and label layer
    const sharedProps = {
      getFilterValue: data.getFilterValue,
      extensions,
      filterRange: defaultLayerProps.filterRange,
      ...brushingProps
    };

    const labelLayers = [
      ...this.renderTextLabelLayer(
        {
          getPosition: data.getPosition,
          sharedProps,
          getPixelOffset,
          updateTriggers
        },
        opts
      )
    ];
    const hoveredObject = this.hasHoveredObject(objectHovered);

    const parameters = {
      // icons will be flat on the map when the altitude column is not used
      depthTest: this.config.columns.altitude?.fieldIdx > -1,
      cullMode: CULL_MODE.FRONT
    };

    // Append geometry version to layer id so deck.gl treats it as new layer when geometry changes
    const baseLayerId = defaultLayerProps.id || this.id;
    const layerIdWithVersion = `${baseLayerId}_${this.iconGeometryVersion}`;

    const isGeocoderLayer = this.id === GEOCODER_LAYER_ID;
    const getIconGeometry = isGeocoderLayer
      ? (id: string) => {
          const geo = this.iconGeometry?.[id];
          return geo && BOTTOM_ANCHOR_ICONS.includes(id) ? anchorIconAtBottom(geo) : geo;
        }
      : (id: string) => this.iconGeometry?.[id];

    return [
      new SvgIconLayer({
        ...defaultLayerProps,
        id: layerIdWithVersion,
        ...brushingProps,
        ...layerProps,
        ...data,
        getRadius,
        parameters,
        getIconGeometry,

        // update triggers
        updateTriggers,
        extensions
      }),

      // hover layer
      ...(hoveredObject
        ? [
            new SvgIconLayer({
              ...this.getDefaultHoverLayerProps(),
              id: `${layerIdWithVersion}-hover`,
              ...layerProps,
              visible: defaultLayerProps.visible,
              data: [hoveredObject],
              parameters,
              getPosition: data.getPosition,
              getRadius,
              getAngle: data.getAngle,
              updateTriggers,
              getFillColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
              getIconGeometry
            })
          ]
        : []),

      // text label layer
      ...labelLayers
    ];
  }
}
