// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import {GeoJsonLayer} from '@deck.gl/layers';
import {PickingInfo} from '@deck.gl/core';
import {GL} from '@luma.gl/constants';
import {Matrix4} from '@math.gl/core';
import {createSelector} from 'reselect';
import {Datasets, KeplerTable} from '@kepler.gl/table';
import {RGBColor, VisConfigNumber} from '@kepler.gl/types';
import {
  colorPaletteToColorRange,
  DEFAULT_COLOR_UI,
  DEFAULT_LAYER_COLOR_PALETTE_STEPS,
  KEPLER_COLOR_PALETTES,
  LAYER_VIS_CONFIGS
} from '@kepler.gl/constants';
import {
  colorMaybeToRGB,
  DataContainerInterface,
  getLayerPropertyTransitions
} from '@kepler.gl/utils';
import Layer, {LayerBaseConfigPartial} from '../base-layer';
import {getFilterDataFunc} from '../aggregation-layer';
import {getCentroidFromGeometry, parseGeoJsonRawFeature} from '../geojson-layer/geojson-utils';
import ContourLayerIcon from './contour-layer-icon';
import {
  buildContourGrid,
  ContourFeature,
  generateContours,
  ScalarGrid,
  ScalarSample,
  smoothScalarGrid
} from './contour-utils';
import {buildContourSurface} from './contour-surface';
import {buildContourMesh} from './contour-mesh';
import ContourMeshLayer from './deck-contour-mesh-layer';

type ContourLayerData = {data: ContourFeature[]; grid?: ScalarGrid | null};

const numberConfig = (
  property: string,
  defaultValue: number,
  range: [number, number],
  step: number
): VisConfigNumber => ({
  type: 'number',
  property,
  defaultValue,
  range,
  step,
  isRanged: false,
  group: 'contour',
  label: `layerVisConfigs.contour.${property}`
});

export const contourVisConfigs = {
  opacity: 'opacity',
  colorRange: {
    ...LAYER_VIS_CONFIGS.colorRange,
    defaultValue: colorPaletteToColorRange(KEPLER_COLOR_PALETTES[0], {
      steps: DEFAULT_LAYER_COLOR_PALETTE_STEPS,
      reversed: false
    })
  },
  colorByLevel: {
    type: 'boolean',
    property: 'colorByLevel',
    defaultValue: true,
    label: 'layerVisConfigs.contour.colorByLevel'
  },
  contourColor: {
    ...LAYER_VIS_CONFIGS.strokeColor,
    property: 'contourColor',
    label: 'layerVisConfigs.contour.customOutlineColor'
  },
  gridResolution: {
    ...numberConfig('gridResolution', 64, [32, 256], 16),
    description: 'layerVisConfigs.contour.gridResolutionDescription'
  },
  levels: numberConfig('levels', 7, [2, 20], 1),
  smoothing: {
    ...numberConfig('smoothing', 3, [0, 6], 0.25),
    description: 'layerVisConfigs.contour.smoothingDescription'
  },
  fillOpacity: numberConfig('fillOpacity', 0.3, [0, 1], 0.005),
  thickness: numberConfig('thickness', 1.5, [0.5, 5], 0.1),
  enable3d: {
    ...LAYER_VIS_CONFIGS.enable3d,
    label: 'layerVisConfigs.contour.enable3d',
    description: 'layerVisConfigs.contour.enable3dDescription'
  },
  elevationScale: {
    ...LAYER_VIS_CONFIGS.elevationScale,
    allowCustomValue: false,
    defaultValue: 1,
    range: [0, 10],
    step: 0.1,
    label: 'layerVisConfigs.contour.elevationScale',
    description: 'layerVisConfigs.contour.elevationScaleDescription'
  },
  filled: {...LAYER_VIS_CONFIGS.filled, defaultValue: true},
  stroked: 'stroked',
  below: {
    type: 'boolean',
    property: 'below',
    // Keep the saved setting for older maps; new contours enclose peaks.
    defaultValue: false,
    label: 'layerVisConfigs.contour.below'
  },
  customRange: {
    type: 'boolean',
    property: 'customRange',
    defaultValue: false,
    label: 'layerVisConfigs.contour.customRange'
  },
  minimum: {...numberConfig('minimum', 0, [-100, 100], 0.1), allowCustomValue: true},
  maximum: {...numberConfig('maximum', 100, [-100, 100], 0.1), allowCustomValue: true}
};

export default class ContourLayer extends Layer {
  private getSurface = createSelector(
    (data: ContourLayerData) => data,
    data => {
      const surface = buildContourSurface(data.grid || null, data.data);
      // Globe contours can extend past a pole. Defer Mercator triangulation
      // until the renderer needs it, sharing the cached fill/depth buffers.
      let mesh: ReturnType<typeof buildContourMesh> | undefined;
      const getMesh = () => (mesh ??= buildContourMesh(surface.fills));
      return {
        ...surface,
        depth: surface.fills.slice(0, 1),
        getFillMesh: () => getMesh().fill,
        getDepthMesh: () => getMesh().depth
      };
    }
  );

  constructor(props) {
    super(props);
    this.registerVisConfig(contourVisConfigs);
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const surfaceToggle = {name: 'enable3d', label: '3D surface', type: 'toggle'} as const;
    const switches = getLayerPropertyTransitions(this.config, surfaceToggle.name, surfaceToggle);
    // The first switch's start value is held until its cut; every cut then holds its end value.
    const hasSurface =
      this.config.visConfig.enable3d ||
      (switches[0]?.startTimeMs > 0 && switches[0].startValue === 1) ||
      switches.some(block => block.endValue === 1);
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {name: 'filled', label: 'Fill', type: 'toggle'},
      surfaceToggle,
      {name: 'color', label: 'Fill color', type: 'color'},
      {name: 'contourColor', label: 'Outline color', type: 'color'},
      {
        name: 'fillOpacity',
        label: 'Fill opacity',
        range: this.visConfigSettings.fillOpacity.range,
        step: this.visConfigSettings.fillOpacity.step
      },
      {
        name: 'thickness',
        label: 'Stroke width',
        range: this.visConfigSettings.thickness.range,
        step: this.visConfigSettings.thickness.step
      },
      {
        name: 'elevationScale',
        label: 'Elevation multiplier',
        range: this.visConfigSettings.elevationScale.range,
        step: this.visConfigSettings.elevationScale.step
      }
    ];
    return props.filter(
      prop =>
        (prop.name !== 'color' ||
          (this.config.visConfig.filled && !this.config.visConfig.colorByLevel)) &&
        (prop.name !== 'contourColor' || this.config.visConfig.stroked) &&
        (prop.name !== 'fillOpacity' || this.config.visConfig.filled) &&
        (prop.name !== 'thickness' || this.config.visConfig.stroked) &&
        (prop.name !== 'elevationScale' || hasSurface)
    );
  }

  get type() {
    return 'contour';
  }
  get name() {
    return 'Contour';
  }
  get layerIcon() {
    return ContourLayerIcon;
  }
  get isAggregated() {
    return true;
  }
  get visualChannels() {
    return {};
  }
  getContourLegend(): Array<
    ContourFeature['properties'] & {color: [number, number, number, number]}
  > {
    const {filled, stroked} = this.config.visConfig;
    if (!filled && !stroked) return [];
    const levels: ContourFeature['properties'][] = this.meta.contourLevels || [];
    const colors = this.getContourColors(levels.length);
    return levels
      .map(level => ({
        ...level,
        threshold: this.getContourLabelThreshold(level),
        color: this.getContourLevelColor(level.rank, colors, stroked)
      }))
      .sort((a, b) => a.threshold - b.threshold);
  }

  private getContourLabelThreshold(level: ContourFeature['properties']): number {
    const domain: [number, number] | null = this.meta.contourLabelDomain;
    const count = this.meta.contourLevels?.length || 0;
    if (!domain || !count) return level.threshold;
    const fraction = (level.below ? count - level.rank : level.rank + 1) / (count + 1);
    return domain[0] * (1 - fraction) + domain[1] * fraction;
  }

  private getContourColors(count: number): RGBColor[] {
    const {color, visConfig} = this.config;
    const palette =
      visConfig.colorByLevel && Array.isArray(visConfig.colorRange?.colors)
        ? visConfig.colorRange.colors
            .map(colorMaybeToRGB)
            .filter((value): value is RGBColor => value !== null)
        : [];
    return Array.from({length: count}, (_, rank) => {
      if (!palette.length) return color;
      // Geometry is ordered outside-in. Keep the palette in low-to-high value order
      // regardless of the threshold direction, interpolating to the level count.
      const index = visConfig.below ? count - 1 - rank : rank;
      const position = (index / Math.max(1, count - 1)) * (palette.length - 1);
      const start = Math.floor(position);
      const fraction = position - start;
      const first = palette[start];
      const second = palette[Math.min(start + 1, palette.length - 1)];
      return first.map((value, channel) =>
        Math.round(value + (second[channel] - value) * fraction)
      ) as RGBColor;
    });
  }

  private getContourLevelColor(
    rank: number,
    colors: RGBColor[],
    outlined: boolean
  ): [number, number, number, number] {
    if (outlined) {
      const color = colorMaybeToRGB(this.config.visConfig.contourColor) ?? colors[rank];
      const alpha = 0.3 + (0.7 * rank) / Math.max(1, colors.length - 1);
      return [...color, Math.round(255 * alpha)];
    }
    // Fill-only swatches composite every enclosing region in draw order, using
    // the renderer's byte-rounded alpha, so nested palette colors also match.
    const fillAlpha = Math.round(255 * this.config.visConfig.fillOpacity) / 255;
    const alpha = 1 - (1 - fillAlpha) ** (rank + 1);
    if (!alpha) return [...colors[rank], 0];
    const blended: RGBColor = [0, 0, 0];
    for (let index = 0; index <= rank; index++) {
      for (let channel = 0; channel < 3; channel++) {
        blended[channel] = colors[index][channel] * fillAlpha + blended[channel] * (1 - fillAlpha);
      }
    }
    return [
      ...(blended.map(value => Math.round(value / alpha)) as RGBColor),
      Math.round(255 * alpha)
    ];
  }

  updateColorRangeByColorUI(newConfig, previous, prop) {
    const previousRange = this.config.visConfig.colorRange;
    super.updateColorRangeByColorUI(newConfig, previous, prop);
    if (
      prop === 'colorRange' &&
      this.config.visConfig.colorRange !== previousRange &&
      previousRange.colorLegends
    ) {
      // Contour labels are keyed by threshold, unlike the standard color-keyed labels.
      this.updateLayerVisConfig({
        colorRange: {
          ...this.config.visConfig.colorRange,
          colorLegends: previousRange.colorLegends
        }
      });
    }
  }
  get columnPairs() {
    return this.defaultPointColumnPairs;
  }
  get columnLabels() {
    return {lat: 'contour.lat', lng: 'contour.lng', value: 'contour.weight'};
  }
  get supportedColumnModes() {
    return [
      {key: 'grid', label: 'Points', requiredColumns: ['lat', 'lng'], optionalColumns: ['value']},
      {key: 'geojson', label: 'GeoJSON', requiredColumns: ['geojson'], optionalColumns: ['value']}
    ];
  }
  get noneLayerDataAffectingProps() {
    return [
      ...super.noneLayerDataAffectingProps,
      'color',
      'colorRange',
      'colorByLevel',
      'contourColor',
      'fillOpacity',
      'filled',
      'stroked',
      'enable3d',
      'elevationScale'
    ];
  }
  getDefaultLayerConfig(props: LayerBaseConfigPartial) {
    const config = super.getDefaultLayerConfig(props);
    return {
      ...config,
      color: props.color ?? [36, 218, 211],
      colorUI: {...config.colorUI, contourColor: DEFAULT_COLOR_UI}
    };
  }

  getPositionAccessor(dataContainer?: DataContainerInterface, dataset?: KeplerTable) {
    if (!dataContainer || !this.hasAllColumns()) return () => null;
    const {lat, lng, geojson} = this.config.columns;
    if (this.config.columnMode === 'geojson') {
      const geoArrowEncoding = (
        dataset?.fields[geojson.fieldIdx] ?? dataContainer.getField?.(geojson.fieldIdx)
      )?.metadata?.get('ARROW:extension:name');
      return ({index}: {index: number}) => {
        try {
          const feature = parseGeoJsonRawFeature(
            dataContainer.valueAt(index, geojson.fieldIdx),
            geoArrowEncoding
          );
          // Use the same representative point for polygon filtering and contour generation.
          return getCentroidFromGeometry(feature?.geometry);
        } catch {
          return null;
        }
      };
    }
    return (data: {index: number}) =>
      [lng, lat].map(({fieldIdx}) => {
        const value = dataset
          ? dataset.fields[fieldIdx].valueAccessor(data)
          : dataContainer.valueAt(data.index, fieldIdx);
        // Polygon filtering receives only the container, whose Arrow coordinates may be BigInt.
        return typeof value === 'bigint' ? Number(value) : value;
      });
  }

  formatLayerData(datasets: Datasets): ContourLayerData {
    this.errorMessage = null;
    this.updateMeta({
      contourLevels: [],
      contourDomain: null,
      contourLabelDomain: null,
      bounds: undefined
    });
    const dataset = this.config.dataId ? datasets[this.config.dataId] : null;
    if (!dataset || !this.hasAllColumns()) return {data: []};
    const {dataContainer, gpuFilter, filteredIndex, filteredIndexByLayer} = dataset;
    const {value} = this.config.columns;
    const weighted = Boolean(value.value);
    const weightField = value.value ? dataset.getColumnField(value.value) : null;
    if (weighted && (!weightField || !['integer', 'real'].includes(weightField.type))) {
      throw new Error('Select a numeric contour weight column, or clear it to use point density.');
    }
    const getPosition = this.getPositionAccessor(dataContainer, dataset);
    const selected = new Set(filteredIndexByLayer?.[this.id] ?? filteredIndex);
    let hasFilteredRows = selected.size < dataContainer.numRows();
    let minimumWeight = Infinity;
    let maximumWeight = -Infinity;
    const activeFilter =
      gpuFilter &&
      Object.values(gpuFilter.filterValueUpdateTriggers).some(trigger => trigger !== null);
    const matches = activeFilter
      ? getFilterDataFunc(gpuFilter.filterRange, gpuFilter.filterValueAccessor(dataContainer)())
      : null;
    const samples: ScalarSample[] = [];
    for (const index of selected) {
      if (matches && !matches({index})) {
        hasFilteredRows = true;
        continue;
      }
      const position = getPosition({index});
      if (!position) continue;
      const weight = weightField ? weightField.valueAccessor({index}) : 1;
      samples.push({
        longitude: position[0],
        latitude: position[1],
        value: weight
      });
      if (
        Number.isFinite(weight) &&
        Number.isFinite(position[0]) &&
        Number.isFinite(position[1]) &&
        Math.abs(position[0]) <= 180 &&
        Math.abs(position[1]) < 90
      ) {
        minimumWeight = Math.min(minimumWeight, weight);
        maximumWeight = Math.max(maximumWeight, weight);
      }
    }
    // Let calculateLayerData retain validation errors and manage invalid/recovered state.
    const grid = buildContourGrid(
      samples,
      this.config.visConfig.gridResolution,
      weighted ? 'MEAN' : 'COUNT'
    );
    if (grid) {
      let minimum = Infinity;
      let maximum = -Infinity;
      for (const value of grid.values) {
        minimum = Math.min(minimum, value);
        maximum = Math.max(maximum, value);
      }
      const border = grid.border ?? 0;
      this.updateMeta({
        contourDomain: [minimum, maximum],
        bounds: [
          grid.longitude + border * grid.stepLng,
          grid.latitude + border * grid.stepLat,
          grid.longitude + (grid.width - 1 - border) * grid.stepLng,
          grid.latitude + (grid.height - 1 - border) * grid.stepLat
        ]
      });
    }
    const {smoothing, levels, below, customRange, minimum, maximum} = this.config.visConfig;
    const smoothedGrid = grid && {...grid, values: smoothScalarGrid(grid, smoothing)};
    const data = generateContours(smoothedGrid, {
      smoothing: 0,
      levels,
      below,
      domain: customRange ? [minimum, maximum] : undefined
    });
    this.updateMeta({
      contourLevels: data.map(feature => feature.properties),
      // Keep the zero-filled surface intact. Filtered automatic weighted labels
      // use the retained observations' range as a relative display scale.
      contourLabelDomain:
        weighted && hasFilteredRows && !customRange && Number.isFinite(minimumWeight)
          ? [minimumWeight, maximumWeight]
          : null
    });
    return {data, grid: smoothedGrid};
  }

  getHoverData(object: ContourFeature | null) {
    if (!object) return null;
    const {below} = object.properties;
    const threshold = this.getContourLabelThreshold(object.properties);
    const field = String(this.config.columns.value.value || 'Point count');
    return {
      fieldValues: [
        {
          labelMessage: this.config.columns.value.value
            ? 'columns.contour.value'
            : 'columns.contour.density',
          value: `${field} ${below ? '≤' : '≥'} ${threshold}`
        }
      ]
    };
  }

  isLayerHovered(objectInfo: PickingInfo): boolean {
    const id = objectInfo?.layer?.props?.id;
    return Boolean(
      objectInfo?.picked &&
        (id === this.id ||
          ['fill', 'surface-fill', 'outline'].some(pass => {
            const passId = `${this.id}-${pass}`;
            return id === passId || id?.startsWith(`${passId}-`);
          }))
    );
  }

  renderLayer(opts) {
    const {data} = opts;
    if (!data?.data?.length || !this.config.isVisible || opts.visible === false) return [];
    const {color, visConfig} = this.config;
    const surface = visConfig.enable3d ? this.getSurface(data) : null;
    const elevationScale = Number.isFinite(visConfig.elevationScale)
      ? Math.max(0, visConfig.elevationScale)
      : 1;
    const colors = this.getContourColors(data.data.length);
    const colorTriggers = [
      color,
      visConfig.colorByLevel,
      visConfig.colorRange,
      visConfig.below,
      data.data.length
    ];
    const outlineColors = colors.map((_, rank) => this.getContourLevelColor(rank, colors, true));
    const defaultProps = this.getDefaultDeckLayerProps(opts);
    const shared = {
      ...defaultProps,
      data: data.data,
      extensions: [],
      // Composite nested fills on the same surface, then draw their outlines.
      parameters: {...defaultProps.parameters, depthMask: false},
      autoHighlight: false,
      extruded: false,
      ...(surface ? {modelMatrix: new Matrix4().scale([1, 1, elevationScale])} : {})
    };
    const fillProps = {
      ...shared,
      // Separate IDs prevent deck.gl from reusing the unlit 2D GPU model in 3D.
      id: surface ? `${this.id}-surface-fill` : `${this.id}-fill`,
      data: surface ? surface.fills : data.data,
      filled: true,
      stroked: false,
      getFillColor: visConfig.colorByLevel
        ? (feature: Pick<ContourFeature, 'properties'>): [number, number, number, number] => [
            ...colors[feature.properties.rank],
            Math.round(255 * visConfig.fillOpacity)
          ]
        : ([...color, Math.round(255 * visConfig.fillOpacity)] as [number, number, number, number]),
      updateTriggers: {getFillColor: [...colorTriggers, visConfig.fillOpacity]}
    };
    return [
      // Resolve the visible surface before compositing the same translucent,
      // nested fills as 2D. This prevents the back of a hill showing through it.
      ...(surface && visConfig.filled && visConfig.fillOpacity > 0
        ? [
            new ContourMeshLayer({
              ...shared,
              id: `${this.id}-surface-depth`,
              data: surface.depth,
              getMesh: surface.getDepthMesh,
              pickable: false,
              getFillColor: [0, 0, 0, 255],
              getPolygonOffset: () => [1, 1],
              parameters: {
                ...defaultProps.parameters,
                depthMask: true,
                // Per-layer WebGL masks require RGBA booleans, not a render-pass bitmask.
                [GL.COLOR_WRITEMASK]: [false, false, false, false]
              }
            })
          ]
        : []),
      ...(visConfig.filled
        ? [
            surface
              ? new ContourMeshLayer({
                  ...fillProps,
                  getPolygonOffset: () => [0, 0],
                  getMesh: surface.getFillMesh,
                  getSurfaceNormal: surface.getNormal
                })
              : new GeoJsonLayer<ContourFeature['properties']>(fillProps)
          ]
        : []),
      ...(visConfig.stroked
        ? [
            new GeoJsonLayer<ContourFeature['properties']>({
              ...shared,
              id: `${this.id}-outline`,
              data: surface ? surface.outlines : data.data,
              ...(surface ? {getPolygonOffset: () => [-1, -1]} : {}),
              filled: false,
              stroked: true,
              getLineColor: feature => outlineColors[feature.properties.rank],
              getLineWidth: visConfig.thickness,
              lineWidthUnits: 'pixels',
              lineJointRounded: true,
              lineCapRounded: true,
              updateTriggers: {getLineColor: [...colorTriggers, visConfig.contourColor]}
            })
          ]
        : [])
    ];
  }
}
