// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';

import * as arrow from 'apache-arrow';

import {BrushingExtension} from '@deck.gl/extensions';
import {ArcLayer as DeckArcLayer} from '@deck.gl/layers';

import {GeoArrowArcLayer} from '@kepler.gl/deckgl-arrow-layers';
import {FilterArrowExtension} from '@kepler.gl/deckgl-layers';
import {EnhancedLineLayer} from '@kepler.gl/deckgl-layers';
import LineLayerIcon from './line-layer-icon';
import {VisualChannel} from '../base-layer';
import ArcLayer, {ArcLayerConfig} from '../arc-layer/arc-layer';
import {LAYER_VIS_CONFIGS, PROJECTED_PIXEL_SIZE_MULTIPLIER} from '@kepler.gl/constants';
import {
  ColorRange,
  Merge,
  RGBColor,
  VisConfigBoolean,
  VisConfigColorRange,
  VisConfigColorSelect,
  VisConfigNumber,
  VisConfigRange,
  VisConfigSelection,
  LayerColumn
} from '@kepler.gl/types';
import {getTileProjectionVisConfigs} from '../tile-projection';
import {createTargetArrowLayers} from '../arc-layer/target-arrow';
import {default as KeplerTable} from '@kepler.gl/table';
import {DataContainerInterface, maybeHexToGeo} from '@kepler.gl/utils';

export type LineLayerVisConfigSettings = {
  opacity: VisConfigNumber;
  sourceOpacity?: VisConfigNumber;
  targetOpacity?: VisConfigNumber;
  thickness: VisConfigNumber;
  colorRange: VisConfigColorRange;
  sizeRange: VisConfigRange;
  targetColor: VisConfigColorSelect;
  elevationScale: VisConfigNumber;
  targetArrowEnabled: VisConfigBoolean;
  targetArrowShape: VisConfigSelection;
  targetArrowSize: VisConfigNumber;
};

export type LineLayerColumnsConfig = {
  // COLUMN_MODE_POINTS required columns
  lat0: LayerColumn;
  lng0: LayerColumn;
  lat1: LayerColumn;
  lng1: LayerColumn;
  alt0?: LayerColumn;
  alt1?: LayerColumn;

  // COLUMN_MODE_NEIGHBORS required columns
  lat: LayerColumn;
  lng: LayerColumn;
  alt: LayerColumn;
  neighbors: LayerColumn;

  // COLUMN_MODE_GEOARROW
  geoarrow0: LayerColumn;
  geoarrow1: LayerColumn;
};

export type LineLayerVisConfig = {
  colorRange: ColorRange;
  opacity: number;
  sourceOpacity?: number;
  targetOpacity?: number;
  sizeRange: [number, number];
  targetColor: RGBColor;
  thickness: number;
  elevationScale: number;
  targetArrowEnabled: boolean;
  targetArrowShape: string;
  targetArrowSize: number;
};

export type LineLayerConfig = Merge<
  ArcLayerConfig,
  {columns: LineLayerColumnsConfig; visConfig: LineLayerVisConfig}
>;

export const lineRequiredColumns: ['lat0', 'lng0', 'lat1', 'lng1'] = [
  'lat0',
  'lng0',
  'lat1',
  'lng1'
];
export const lineOptionalColumns: ['alt0', 'alt1'] = ['alt0', 'alt1'];
export const neighborRequiredColumns = ['lat', 'lng', 'neighbors'];
export const neighborOptionalColumns = ['alt'];
export const geoarrowRequiredColumns = ['geoarrow0', 'geoarrow1'];

export const lineColumnLabels = {
  lat0: 'arc.lat0',
  lng0: 'arc.lng0',
  lat1: 'arc.lat1',
  lng1: 'arc.lng1',
  alt0: 'line.alt0',
  alt1: 'line.alt1'
};

export const lineVisConfigs: {
  opacity: 'opacity';
  thickness: 'thickness';
  colorRange: 'colorRange';
  sizeRange: 'strokeWidthRange';
  targetColor: 'targetColor';
  elevationScale: VisConfigNumber;
} = {
  opacity: 'opacity',
  thickness: 'thickness',
  colorRange: 'colorRange',
  sizeRange: 'strokeWidthRange',
  targetColor: 'targetColor',
  elevationScale: {
    ...LAYER_VIS_CONFIGS.elevationScale,
    defaultValue: 1
  }
};

export const COLUMN_MODE_POINTS = 'points';
export const COLUMN_MODE_NEIGHBORS = 'neighbors';
export const COLUMN_MODE_GEOARROW = 'geoarrow';
const SUPPORTED_COLUMN_MODES = [
  {
    key: COLUMN_MODE_POINTS,
    label: 'Points',
    requiredColumns: lineRequiredColumns,
    optionalColumns: lineOptionalColumns
  },
  {
    key: COLUMN_MODE_NEIGHBORS,
    label: 'Point and Neighbors',
    requiredColumns: neighborRequiredColumns,
    optionalColumns: neighborOptionalColumns
  },
  {
    key: COLUMN_MODE_GEOARROW,
    label: 'Geoarrow Points',
    requiredColumns: geoarrowRequiredColumns
  }
];

const brushingExtension = new BrushingExtension();
const arrowCPUFilterExtension = new FilterArrowExtension();

export const linePosAccessor =
  (
    {
      lat0,
      lng0,
      lat1,
      lng1,
      alt0,
      alt1,
      lat,
      lng,
      alt,
      geoarrow0,
      geoarrow1
    }: LineLayerColumnsConfig,
    columnMode
  ) =>
  (dc: DataContainerInterface) => {
    switch (columnMode) {
      case COLUMN_MODE_GEOARROW:
        return d => {
          const start = dc.valueAt(d.index, geoarrow0.fieldIdx);
          const end = dc.valueAt(d.index, geoarrow1.fieldIdx);
          return [
            start?.get(0),
            start?.get(1),
            start?.get(2) ?? 0,
            end?.get(0),
            end?.get(1),
            end?.get(2) ?? 0
          ];
        };
      case COLUMN_MODE_NEIGHBORS:
        return d => {
          const startPos = maybeHexToGeo(dc, d, lat, lng);
          // only return source point if columnMode is COLUMN_MODE_NEIGHBORS

          return [
            startPos ? startPos[0] : dc.valueAt(d.index, lng.fieldIdx),
            startPos ? startPos[1] : dc.valueAt(d.index, lat.fieldIdx),
            alt?.fieldIdx > -1 ? dc.valueAt(d.index, alt.fieldIdx) : 0
          ];
        };
      default:
        // COLUMN_MODE_POINTS
        return d => {
          // lat or lng column could be hex column
          // we assume string value is hex and try to convert it to geo lat lng
          const startPos = maybeHexToGeo(dc, d, lat0, lng0);
          const endPos = maybeHexToGeo(dc, d, lat1, lng1);
          return [
            startPos ? startPos[0] : dc.valueAt(d.index, lng0.fieldIdx),
            startPos ? startPos[1] : dc.valueAt(d.index, lat0.fieldIdx),
            alt0 && alt0.fieldIdx > -1 ? dc.valueAt(d.index, alt0.fieldIdx) : 0,
            endPos ? endPos[0] : dc.valueAt(d.index, lng1.fieldIdx),
            endPos ? endPos[1] : dc.valueAt(d.index, lat1.fieldIdx),
            alt1 && alt1?.fieldIdx > -1 ? dc.valueAt(d.index, alt1.fieldIdx) : 0
          ];
        };
    }
  };

export default class LineLayer extends ArcLayer {
  declare visConfigSettings: LineLayerVisConfigSettings;
  declare config: LineLayerConfig;

  constructor(props) {
    super(props);

    this.registerVisConfig({...lineVisConfigs, ...getTileProjectionVisConfigs()});
    this.getPositionAccessor = (dataContainer: DataContainerInterface) =>
      linePosAccessor(this.config.columns, this.config.columnMode)(dataContainer);
  }

  get type() {
    return 'line';
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    // Globe lines use the target color only when target arrows are enabled.
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {
        name: 'elevationScale',
        label: 'Elevation scale',
        range: this.visConfigSettings.elevationScale.range,
        step: this.visConfigSettings.elevationScale.step
      }
    ];
    return props.filter(
      prop => prop.name !== 'targetColor' || this.config.visConfig.targetArrowEnabled
    );
  }

  get layerIcon() {
    return LineLayerIcon;
  }

  get columnLabels() {
    return lineColumnLabels;
  }

  get columnPairs() {
    return this.defaultLinkColumnPairs;
  }

  get supportedColumnModes() {
    return SUPPORTED_COLUMN_MODES;
  }

  get visualChannels() {
    const visualChannels = super.visualChannels;
    return {
      ...visualChannels,
      sourceColor: {
        ...visualChannels.sourceColor,
        accessor: 'getColor'
      }
    };
  }

  isLayerHovered(objectInfo): boolean {
    return (
      super.isLayerHovered(objectInfo) ||
      Boolean(
        this.config.visConfig.targetArrowEnabled &&
          objectInfo?.picked &&
          objectInfo?.layer?.props?.id === `${this.id}-globe`
      )
    );
  }

  static findDefaultLayerProps({fieldPairs = []}: KeplerTable): {
    props: {color?: RGBColor; columns: LineLayerColumnsConfig; label: string}[];
  } {
    if (fieldPairs.length < 2) {
      return {props: []};
    }

    const defaultAltColumn = {value: null, fieldIdx: -1, optional: true};
    const props: {columns: LineLayerColumnsConfig; label: string} = {
      // connect the first two point layer with line
      // TODO: fill default columns by parsing supported_column_modes
      columns: {
        lat0: fieldPairs[0].pair.lat,
        lng0: fieldPairs[0].pair.lng,
        alt0: fieldPairs[0].pair.altitude
          ? {...defaultAltColumn, ...fieldPairs[0].pair.altitude}
          : {...defaultAltColumn},
        lat1: fieldPairs[1].pair.lat,
        lng1: fieldPairs[1].pair.lng,
        alt1: fieldPairs[1].pair.altitude
          ? {...defaultAltColumn, ...fieldPairs[1].pair.altitude}
          : {...defaultAltColumn},
        lat: {...defaultAltColumn},
        lng: {...defaultAltColumn},
        alt: {...defaultAltColumn},
        neighbors: {...defaultAltColumn},
        geoarrow0: {...defaultAltColumn},
        geoarrow1: {...defaultAltColumn}
      },
      label: `${fieldPairs[0].defaultName} -> ${fieldPairs[1].defaultName} line`
    };

    return {props: [props]};
  }

  renderLayer(opts) {
    opts = this.getAgeStyledLayerProps(opts);
    const {data, gpuFilter, objectHovered, interactionConfig, dataset, mapState} = opts;
    const globeMode = mapState?.globe?.enabled;
    const useSourceColorAtTarget = globeMode && !this.config.visConfig.targetArrowEnabled;
    const {sourceOpacity, targetOpacity, getSourceColor, getTargetColor} =
      this.getEndpointOpacityProps(
        data.getColor,
        useSourceColorAtTarget ? data.getColor : data.getTargetColor
      );

    const layerProps = {
      widthScale: this.config.visConfig.thickness * PROJECTED_PIXEL_SIZE_MULTIPLIER,
      elevationScale: this.config.visConfig.elevationScale
    };

    const colorTriggers = this.getVisualChannelUpdateTriggers(opts);
    const sourceColorTrigger = {...colorTriggers.getColor, sourceOpacity};
    const updateTriggers = {
      getPosition: this.config.columns,
      getFilterValue: gpuFilter.filterValueUpdateTriggers,
      getFiltered: this.filteredIndexTrigger,
      ...colorTriggers,
      getColor: sourceColorTrigger,
      ...(globeMode ? {getSourceColor: sourceColorTrigger} : {}),
      getTargetColor: {
        ...(useSourceColorAtTarget ? colorTriggers.getColor : colorTriggers.getTargetColor),
        targetOpacity
      }
    };
    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const hoveredObject = this.hasHoveredObject(objectHovered);

    const blendingParameters = mapState?.layerParameters ?? {};
    const arrowLayers = createTargetArrowLayers({
      layer: this,
      formattedData: data,
      defaultLayerProps,
      mapState,
      interactionConfig,
      // On a globe the line is a flat great-circle arc. On a map it is a straight
      // segment, so the head follows the projected endpoints rather than a paraboloid.
      greatCircle: Boolean(globeMode),
      height: 0,
      elevationScale: globeMode ? 1 : this.config.visConfig.elevationScale,
      getColor: getTargetColor,
      hoveredObject,
      highlightColor: opts.ageStyleHighlightColor ?? this.config.highlightColor
    });

    const useArrowLayer = Boolean(this.geoArrowVector0);

    let experimentalPropOverrides: {
      data?: arrow.Table;
      getSourcePosition?: arrow.Vector;
      getTargetPosition?: arrow.Vector;
    } = {};

    if (useArrowLayer) {
      experimentalPropOverrides = {
        data: dataset.dataContainer.getTable(),
        getSourcePosition: this.geoArrowVector0,
        getTargetPosition: this.geoArrowVector1
      };
    }

    if (globeMode) {
      const GlobeLineLayerClass = useArrowLayer ? GeoArrowArcLayer : DeckArcLayer;
      const id = `${defaultLayerProps.id}-globe`;
      return [
        // @ts-expect-error Arc and GeoArrow Arc have incompatible constructor signatures.
        new GlobeLineLayerClass({
          ...defaultLayerProps,
          ...this.getBrushingExtensionProps(interactionConfig, 'source_target'),
          ...data,
          ...experimentalPropOverrides,
          ...layerProps,
          id,
          updateTriggers,
          extensions: [
            ...defaultLayerProps.extensions,
            brushingExtension,
            ...(useArrowLayer ? [arrowCPUFilterExtension] : [])
          ],
          // On a globe a "line" is drawn as a flat ArcLayer: getHeight 0 keeps the
          // geometry on the sphere surface (no raised paraboloid arc, which would
          // otherwise pop up as spikes sticking out perpendicular to the surface).
          // Match the ArcLayer's globe params exactly (disable both legacy cull
          // and the view's modern cullMode so the whole ribbon renders, and
          // otherwise deck.gl defaults: depth test on + depth write on, so the
          // depth disk occludes segments on the far side of the globe).
          getHeight: 0,
          parameters: {cull: false, cullMode: 'none', ...blendingParameters},
          // The target end, including the arrowhead, uses the target color.
          getSourceColor,
          getTargetColor,
          widthUnits: 'pixels' as const
        }),
        ...(hoveredObject
          ? [
              new DeckArcLayer({
                ...this.getDefaultHoverLayerProps(),
                ...layerProps,
                id: `${id}-hovered`,
                visible: defaultLayerProps.visible,
                data: [hoveredObject],
                getHeight: 0,
                parameters: {cull: false, cullMode: 'none', ...blendingParameters},
                getSourceColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
                getTargetColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
                getWidth: data.getWidth,
                widthUnits: 'pixels' as const
              })
            ]
          : []),
        ...arrowLayers
      ];
    }

    const LineLayerClass = useArrowLayer ? GeoArrowArcLayer : EnhancedLineLayer;

    return [
      // base layer
      new LineLayerClass({
        ...defaultLayerProps,
        ...this.getBrushingExtensionProps(interactionConfig, 'source_target'),
        ...data,
        ...(getSourceColor ? {getColor: getSourceColor} : {}),
        ...(getTargetColor ? {getTargetColor} : {}),
        ...experimentalPropOverrides,
        ...layerProps,
        updateTriggers,
        extensions: [
          ...defaultLayerProps.extensions,
          brushingExtension,
          ...(useArrowLayer ? [arrowCPUFilterExtension] : [])
        ],
        _subLayerProps: {
          'geo-arrow-arc-layer': {
            type: EnhancedLineLayer
          }
        }
      }),
      // hover layer
      ...(hoveredObject
        ? [
            new EnhancedLineLayer({
              ...this.getDefaultHoverLayerProps(),
              ...layerProps,
              visible: defaultLayerProps.visible,
              data: [hoveredObject],
              getColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
              getTargetColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
              getWidth: data.getWidth
            })
          ]
        : []),
      ...arrowLayers
    ];
  }

  getLegendVisualChannels() {
    let channels: {[key: string]: VisualChannel} = this.visualChannels;
    if (channels.sourceColor?.field && this.config[channels.sourceColor.field]) {
      // Remove targetColor to avoid duplicate legend
      channels = {...channels};
      delete channels.targetColor;
    }
    return channels;
  }
}
