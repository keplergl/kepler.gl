// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';

import Window from 'global/window';
import {BrushingExtension} from '@deck.gl/extensions';
import {lruMemoize} from 'reselect';
import {DATA_TYPES} from 'type-analyzer';

import {SvgIconLayer} from '@kepler.gl/deckgl-layers';
import IconLayerIcon from './icon-layer-icon';
import {
  ICON_FIELDS,
  CULL_MODE,
  GEOARROW_METADATA_KEY,
  GEOCODER_LAYER_ID,
  GEOJSON_FIELDS
} from '@kepler.gl/constants';
import IconInfoModalFactory from './icon-info-modal';
import Layer, {LayerBaseConfig, LayerBaseConfigPartial} from '../base-layer';
import {assignPointPairToLayerColumn, FindDefaultLayerPropsReturnValue} from '../layer-utils';
import {getCentroidFromGeometry, parseGeoJsonRawFeature} from '../geojson-layer/geojson-utils';
import {isTest} from '@kepler.gl/utils';
import {getTextOffsetByRadius, formatTextLabelData} from '../layer-text-label';
import {
  getSymbolRadiusProps,
  hasExplicitSizeUnits,
  symbolSizeUnitsVisConfig,
  SymbolSizeUnits
} from '../symbol-radius';
import {getVisualZoom, LayerZoomState} from '../layer-zoom';
import {default as KeplerTable} from '@kepler.gl/table';
import {createDataContainer, getApplicationConfig, DataContainerInterface} from '@kepler.gl/utils';
import type {SvgIcon} from '@kepler.gl/utils';
import GEOCODER_PLACE_ICON from './geocoder-icon';
import {applyDefaultColorField} from '../layer-color-utils';
import {
  ColorRange,
  VisConfigBoolean,
  VisConfigColorRange,
  VisConfigNumber,
  VisConfigRange,
  VisConfigSelection,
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
  geojson?: LayerColumn;
};

type IconGeometry = object | null;

export type IconLayerVisConfigSettings = {
  radius: VisConfigNumber;
  fixedRadius: VisConfigBoolean;
  sizeUnits: VisConfigSelection;
  opacity: VisConfigNumber;
  colorRange: VisConfigColorRange;
  radiusRange: VisConfigRange;
};

export type IconLayerVisConfig = {
  radius: number;
  fixedRadius: boolean;
  sizeUnits?: SymbolSizeUnits;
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
export const iconGeojsonRequiredColumns: ['geojson', 'icon'] = ['geojson', 'icon'];
export const iconGeojsonOptionalColumns: ['angle'] = ['angle'];

export const COLUMN_MODE_POINTS = 'points';
export const COLUMN_MODE_GEOJSON = 'geojson';

const SUPPORTED_COLUMN_MODES = [
  {
    key: COLUMN_MODE_POINTS,
    label: 'Point Columns',
    requiredColumns: iconRequiredColumns,
    optionalColumns: iconOptionalColumns
  },
  {
    key: COLUMN_MODE_GEOJSON,
    label: 'GeoJSON',
    requiredColumns: iconGeojsonRequiredColumns,
    optionalColumns: iconGeojsonOptionalColumns
  }
];

const SUPPORTED_ANALYZER_TYPES = [
  DATA_TYPES.GEOMETRY,
  DATA_TYPES.GEOMETRY_FROM_STRING,
  DATA_TYPES.PAIR_GEOMETRY_FROM_STRING
];

/** Points keep their altitude; other geometries use their centroid at ground level. */
export const iconGeojsonPosAccessor =
  ({geojson}: Pick<IconLayerColumnsConfig, 'geojson'>) =>
  (dc: DataContainerInterface) => {
    const fieldIdx = geojson?.fieldIdx ?? -1;
    if (fieldIdx < 0) return () => [NaN, NaN, 0];
    const encoding = dc.getField?.(fieldIdx)?.metadata?.get?.(GEOARROW_METADATA_KEY);
    return (d: {index: number}): number[] => {
      const geometry = parseGeoJsonRawFeature(dc.valueAt(d.index, fieldIdx), encoding)?.geometry;
      const centroid = getCentroidFromGeometry(geometry);
      if (!centroid) return [NaN, NaN, 0];
      const altitude = geometry?.type === 'Point' ? geometry.coordinates[2] : 0;
      return [centroid[0], centroid[1], Number.isFinite(altitude) ? altitude : 0];
    };
  };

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
  sizeUnits: VisConfigSelection;
  opacity: 'opacity';
  colorRange: 'colorRange';
  radiusRange: 'radiusRange';
  billboard: 'billboard';
} = {
  radius: 'radius',
  fixedRadius: 'fixedRadius',
  sizeUnits: symbolSizeUnitsVisConfig,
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
  // Icon position per source row in GeoJSON mode. Polygon filters read it too.
  dataToFeature: (number[] | null)[] = [];

  // Whether any GeoJSON point is above the ground, so icons need depth testing.
  private hasGeojsonAltitude = false;

  // Parse geometries once per data source, not on every filter change. Keep only
  // the latest result, as live data can revise the same container many times.
  private getGeojsonPositions = lruMemoize(
    (dataContainer: DataContainerInterface, geojson?: LayerColumn, _dataRevision?: number) => {
      const positions = dataContainer
        .mapIndex(iconGeojsonPosAccessor({geojson})(dataContainer))
        .map(position => (position.every(Number.isFinite) ? position : null));
      const valid = positions.filter((position): position is number[] => position !== null);
      return {
        positions,
        bounds: this.getPointsBounds(createDataContainer(valid), ({index}, dc) =>
          dc.rowAsArray(index)
        ),
        hasAltitude: valid.some(position => position[2] !== 0)
      };
    }
  );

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
      this.config.columnMode === COLUMN_MODE_GEOJSON
        ? iconGeojsonPosAccessor(this.config.columns)(dataContainer)
        : iconPosAccessor(this.config.columns)(dataContainer);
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

  get svgIconUrl(): string | null {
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

  get supportedColumnModes() {
    return SUPPORTED_COLUMN_MODES;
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

  assignConfigToLayer(
    ...args: Parameters<Layer['assignConfigToLayer']>
  ): ReturnType<Layer['assignConfigToLayer']> {
    const [configToCopy, visConfigSettings, datasets, defaultLayerProps] = args;
    // Other layers have no icon column. Fill it in, so that the position columns
    // are kept instead of being replaced with the default ones of the dataset.
    const defaultColumns = [
      ...(defaultLayerProps?.props || []),
      ...(defaultLayerProps?.altProps || [])
    ][0]?.columns;
    const columns = configToCopy.columns || {};
    const icon = columns.icon?.value ? columns.icon : defaultColumns?.icon;
    super.assignConfigToLayer(
      icon ? {...configToCopy, columns: {...columns, icon}} : configToCopy,
      visConfigSettings,
      datasets,
      defaultLayerProps
    );
    // The previous layer can use a column mode that icons do not have.
    if (!SUPPORTED_COLUMN_MODES.some(({key}) => key === this.config.columnMode)) {
      this.updateLayerConfig({columnMode: COLUMN_MODE_POINTS});
    }
  }

  get layerInfoModal() {
    const modal = {
      id: 'iconInfo',
      template: this._layerInfoModal,
      modalProps: {
        title: 'modal.iconInfo.title'
      }
    };
    return {
      [COLUMN_MODE_POINTS]: modal,
      [COLUMN_MODE_GEOJSON]: modal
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
    const iconFields = fields.filter(({name}) =>
      name
        .replace(/[_,.]+/g, ' ')
        .trim()
        .split(' ')
        .some(seg => ICON_FIELDS.icon.includes(seg))
    );

    if (!iconFields.length) {
      return {props: []};
    }

    const createProps = (columns, columnMode: string) =>
      iconFields.map(iconField => ({
        label: iconField.name.replace(/[_,.]+/g, ' ').trim(),
        columns: {
          ...columns,
          icon: {
            value: iconField.name,
            fieldIdx: iconField.fieldIdx
          }
        },
        columnMode,
        isVisible: true
      }));

    const geometryFields = fields.filter(f => f.type === 'geojson' || f.type === 'geoarrow');
    const analyzedNames = geometryFields
      .filter(f => SUPPORTED_ANALYZER_TYPES.includes(f.analyzerType))
      .map(f => f.name);
    const geojsonColumns: {geojson: LayerColumn}[] =
      this.findDefaultColumnField(
        {geojson: [...GEOJSON_FIELDS.geojson, ...analyzedNames]},
        geometryFields
      ) || [];

    return {
      // create icon layers for first point pair
      props: fieldPairs.length
        ? createProps(assignPointPairToLayerColumn(fieldPairs[0], true), COLUMN_MODE_POINTS)
        : [],
      // offered when changing layer type, not created on import
      altProps: geojsonColumns.flatMap(columns => createProps(columns, COLUMN_MODE_GEOJSON))
    };
  }

  getDataUpdateTriggers(dataset: KeplerTable) {
    const triggers = super.getDataUpdateTriggers(dataset);
    const {columnMode} = this.config;
    return {
      ...triggers,
      getData: {...triggers.getData, columnMode},
      getMeta: {...triggers.getMeta, columnMode}
    };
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
    const isGeojsonMode = this.config.columnMode === COLUMN_MODE_GEOJSON;
    const data: IconLayerData[] = [];

    for (let i = 0; i < filteredIndex.length; i++) {
      const index = filteredIndex[i];
      const rowIndex = {index};
      const pos = isGeojsonMode ? this.dataToFeature[index] : getPosition(rowIndex);
      const icon = getIcon(rowIndex);

      // if doesn't have point lat or lng, do not add the point
      // deck.gl can't handle position = null
      if (pos?.every(Number.isFinite) && typeof icon === 'string') {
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

    const {data, triggerChanged} = this.updateData(datasets, oldLayerData);

    const positions = this.dataToFeature;
    const getPosition =
      this.config.columnMode === COLUMN_MODE_GEOJSON
        ? (d: {index: number}) => positions[d.index]
        : this.getPositionAccessor(dataContainer);

    // get all distinct characters in the text labels
    const textLabels = formatTextLabelData({
      textLabel,
      triggerChanged,
      oldLayerData,
      data,
      dataContainer,
      // Multi-line labels above or below the feature grow away from it.
      collectLineCounts: true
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
    const {dataContainer, dataRevision} = dataset;
    if (this.config.columnMode === COLUMN_MODE_GEOJSON) {
      const {positions, bounds, hasAltitude} = this.getGeojsonPositions(
        dataContainer,
        this.config.columns.geojson,
        dataRevision
      );
      this.dataToFeature = positions;
      this.hasGeojsonAltitude = hasAltitude;
      this.updateMeta({bounds});
      return;
    }
    this.dataToFeature = [];
    this.updateMeta({bounds: this.getPointsBounds(dataContainer, getPosition)});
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

    const {radiusScale, radiusUnits} = getSymbolRadiusProps(
      this.getRadiusScaleByZoom(mapState),
      this.config.visConfig.fixedRadius,
      mapState,
      this.config.visConfig.sizeUnits
    );

    const layerProps = {
      radiusScale,
      radiusUnits,
      billboard: this.config.visConfig.billboard,
      ...(this.config.visConfig.fixedRadius || hasExplicitSizeUnits(this.config.visConfig.sizeUnits)
        ? {}
        : {radiusMaxPixels: 500})
    };

    const updateTriggers = {
      getPosition: this.config.columns,
      getAngle: this.config.columns.angle,
      getFilterValue: gpuFilter.filterValueUpdateTriggers,
      ...this.getVisualChannelUpdateTriggers(opts)
    };

    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const brushingProps = this.getBrushingExtensionProps(interactionConfig);
    const getPixelOffset = getTextOffsetByRadius(
      radiusScale,
      data.getRadius,
      mapState,
      undefined,
      radiusUnits
    );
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
    // A pinned icon can lose its position when the columns or column mode change.
    const pickedObject = this.hasHoveredObject(objectHovered);
    const hoveredObject =
      pickedObject && data.getPosition(pickedObject)?.every(Number.isFinite) ? pickedObject : null;

    const parameters = {
      // icons will be flat on the map when there is no altitude
      depthTest:
        this.config.columnMode === COLUMN_MODE_GEOJSON
          ? this.hasGeojsonAltitude
          : this.config.columns.altitude?.fieldIdx > -1,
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
              getRadius: data.getRadius,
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
