// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {FC, useCallback, useId, useMemo, useState, ComponentType} from 'react';
import styled from 'styled-components';
import {rgb} from 'd3-color';
import {format as d3Format} from 'd3-format';
import {useIntl} from 'react-intl';
import ColorLegendFactory, {
  LegendRowFactory,
  LegendRowPattern,
  StyledLegend
} from '../common/color-legend';
import RadiusLegend from '../common/radius-legend';
import {DonutLegend} from './donut-layer-info';
import {FillPatternSwatch} from '../common/fill-pattern-swatch';
import {ALL_FIELD_TYPES, CHANNEL_SCALES, DIMENSIONS, SCALE_TYPES} from '@kepler.gl/constants';
import {FormattedMessage} from '@kepler.gl/localization';
import {
  Layer,
  DonutLayer,
  LayerBaseConfig,
  VisualChannel,
  VisualChannelDescription,
  KeplerGlLayers,
  getSymbolRadiusProps,
  getPatternClasses,
  getPatternsOfLegendClasses,
  LegendClass
} from '@kepler.gl/layers';
import {LayerVisConfig, LayerOrder, MapState, PatternRange, RGBColor} from '@kepler.gl/types';
import {formatNumber, getLayerColorScale} from '@kepler.gl/utils';
import {unitsPerMeter, zoomToScale} from '@math.gl/web-mercator';
import {ArrowDown, ArrowRight, EyeSeen, EyeUnseen} from '../common/icons';
import PanelHeaderActionFactory from '../side-panel/panel-header-action';
import {getFlatLayerOrder, getLayersHiddenByGroup, isLayerShownInLegend} from '@kepler.gl/reducers';

type ContourLayer = InstanceType<typeof KeplerGlLayers.ContourLayer>;

interface StyledMapControlLegendProps {
  width?: number;
  $last?: boolean;
}

export const StyledMapControlLegend = styled.div<StyledMapControlLegendProps>`
  padding: 10px ${props => props.theme.mapControl.padding}px 10px
    ${props => props.theme.mapControl.padding}px;
  font-size: 11px;
  font-family: ${props => props.theme.fontFamily};
  border-bottom-color: ${props => props.theme.panelBorderColor};
  border-bottom-style: solid;
  border-bottom-width: ${props => (props.$last ? 0 : '1px')};
  width: ${props => props.width}px;
  max-width: 100%;
  box-sizing: border-box;
  overflow-x: hidden;

  .legend--layer_name {
    font-size: 12px;
    padding-right: ${props => props.theme.mapControl.padding}px;
    color: ${props => props.theme.textColor};
    font-weight: 500;
  }
  .legend--layer_type {
    color: ${props => props.theme.subtextColor};
    font-weight: 500;
    font-size: 11px;
    padding-right: ${props => props.theme.mapControl.padding}px;
  }

  .legend--layer_size-title-row {
    display: flex;
    margin-top: 4px;
    padding-right: ${props => props.theme.mapControl.padding}px;
    align-items: center;
  }

  .legend--layer__title {
  }

  .legend--layer__item {
    padding-bottom: 4px;
  }
  .legend--layer_by {
    color: ${props => props.theme.subtextColor};
    margin-top: 4px;
  }

  .legend--layer_color_field {
    color: ${props => props.theme.textColorHl};
    font-weight: 500;
  }

  .legend--layer_color-legend {
    margin-top: 6px;
  }

  .legend--layer_image-wrap {
    max-height: 240px;
    overflow: auto;
    background: #fff;
    border-radius: 2px;
  }

  .legend--layer_image {
    display: block;
    max-width: 100%;
    height: auto;
  }
`;

const StyledLegendHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`;

const StyledVisibilityToggle = styled.div<{$isVisible: boolean}>`
  cursor: pointer;
  color: ${props => (props.$isVisible ? props.theme.textColor : props.theme.subtextColor)};
  display: flex;
  align-items: center;
  margin-left: 8px;
  opacity: ${props => (props.$isVisible ? 1 : 0.5)};

  &:not(:disabled):hover {
    color: ${props => props.theme.textColorHl};
    opacity: 1;
  }

  &:disabled {
    cursor: default;
    border: 0;
    padding: 0;
    background: transparent;
  }
`;

const StyledSplitVisibilityControls = styled.div`
  display: flex;
  align-items: center;
  margin-left: 8px;
  gap: 4px;

  ${StyledVisibilityToggle} {
    margin-left: 0;
  }
`;

const StyledSplitSeparator = styled.div<{$isVisible: boolean}>`
  width: 1px;
  height: 12px;
  background: ${props => (props.$isVisible ? props.theme.textColor : props.theme.subtextColor)};
  opacity: 0.3;
`;

const StyledExpandToggle = styled.div`
  cursor: pointer;
  display: flex;
  align-items: center;
  margin-left: 6px;
  color: ${props => props.theme.textColor};
  opacity: 0.7;

  &:hover {
    opacity: 1;
  }
`;

export const VisualChannelMetric = ({name}) => {
  return (
    <div className="legend--layer__title">
      <span className="legend--layer_color_field">
        <FormattedMessage id={name} />
      </span>
    </div>
  );
};

export type LayerSizeLegendProps = {
  label: string;
  name: string | undefined;
};

export const LayerDefaultLegend: React.FC<LayerSizeLegendProps> = ({label, name}) =>
  label ? (
    <div className="legend--layer_size-schema">
      <p>
        <span className="legend--layer_by">{label ? <FormattedMessage id={label} /> : null}</span>
        <span className="legend--layer_by"> by </span>
      </p>
      {name && <VisualChannelMetric name={name} />}
    </div>
  ) : null;

export type SingleColorLegendProps = {
  color: RGBColor;
  label?: string;
};

SingleColorLegendFactory.deps = [LegendRowFactory];

export function SingleColorLegendFactory(LegendRow: ReturnType<typeof LegendRowFactory>) {
  const SingleColorLegend: React.FC<SingleColorLegendProps> = ({color, label}) => (
    <LegendRow
      label={label ?? ''}
      displayLabel={Boolean(label)}
      color={Array.isArray(color) ? rgb(...color).toString() : color}
    />
  );

  SingleColorLegend.displayName = 'SingleColorLegend';

  return React.memo(SingleColorLegend);
}

export type LayerColorLegendProps = {
  description: VisualChannelDescription;
  config: LayerBaseConfig;
  colorChannel: VisualChannel;
  onLayerVisConfigChange?: (oldLayer: Layer, newVisConfig: Partial<LayerVisConfig>) => void;
  layer: Layer;
  disableEdit?: boolean;
  isExport?: boolean;
  mapState?: MapState;
  actionIcons: MapLegendIcons;
  /** Fill pattern of each color class, when the layer's pattern classifies the same field. */
  rowPatterns?: LegendRowPattern[] | null;
};

LayerColorLegendFactory.deps = [
  ColorLegendFactory,
  SingleColorLegendFactory,
  PanelHeaderActionFactory
];
export function LayerColorLegendFactory(
  ColorLegend: ReturnType<typeof ColorLegendFactory>,
  SingleColorLegend: ReturnType<typeof SingleColorLegendFactory>,
  PanelHeaderAction: ReturnType<typeof PanelHeaderActionFactory>
) {
  const LayerColorLegend: React.FC<LayerColorLegendProps> = ({
    description,
    config,
    layer,
    colorChannel,
    disableEdit,
    onLayerVisConfigChange,
    isExport,
    mapState,
    actionIcons,
    rowPatterns
  }) => {
    const intl = useIntl();
    const enableColorBy = description.measure;
    const {scale, field, domain, range, property, fixed} = colorChannel;
    const [colorScale, colorField, colorDomain] = [scale, field, domain].map(k => config[k]);
    const isFixed = fixed && config.visConfig[fixed];

    const colorRange = config.visConfig[range];
    const onUpdateColorLegend = useCallback(
      colorLegends => {
        if (onLayerVisConfigChange) {
          onLayerVisConfigChange(layer, {
            [range]: {
              ...colorRange,
              colorLegends
            }
          });
        }
      },
      [layer, onLayerVisConfigChange, colorRange, range]
    );
    const isHeatmap = layer.type === 'heatmap';
    const [isExpanded, setIsExpanded] = useState(isExport);
    const handleToggleExpanded = () => setIsExpanded(!isExpanded);
    return (
      <div className="legend--layer__item">
        <div className="legend--layer_color-schema">
          <div>
            {enableColorBy ? (
              <div className="legend--layer_size-title-row">
                <VisualChannelMetric name={enableColorBy} />
                {!isExport && !isHeatmap ? (
                  <PanelHeaderAction
                    id="legend-collapse-button"
                    onClick={handleToggleExpanded}
                    IconComponent={isExpanded ? actionIcons.expanded : actionIcons.collapsed}
                  />
                ) : null}
              </div>
            ) : null}
            <div className="legend--layer_color-legend">
              {enableColorBy ? (
                <ColorLegend
                  layer={layer}
                  isExpanded={isExpanded}
                  colorField={colorField}
                  scaleType={colorScale}
                  displayLabel
                  domain={colorDomain}
                  fieldType={(colorField && colorField.type) || 'real'}
                  range={colorRange}
                  onUpdateColorLegend={onUpdateColorLegend}
                  disableEdit={disableEdit || Boolean(isExport)}
                  isFixed={isFixed}
                  mapState={mapState}
                  rowPatterns={rowPatterns}
                  orientation={isHeatmap ? 'horizontal' : 'vertical'}
                  endpointLabels={
                    isHeatmap
                      ? {
                          min: intl.formatMessage({id: 'mapLegend.min', defaultMessage: 'Min'}),
                          max: intl.formatMessage({id: 'mapLegend.max', defaultMessage: 'Max'})
                        }
                      : undefined
                  }
                  labelFormat={
                    colorField?.displayFormat ? d3Format(colorField?.displayFormat) : null
                  }
                />
              ) : (
                <SingleColorLegend
                  color={config.visConfig[property] || config[property] || config.color}
                  label={intl.formatMessage({
                    id: `mapLegend.layers.${layer.type}.singleColor.${colorChannel.key}`,
                    defaultMessage: intl.formatMessage({
                      id: `mapLegend.layers.default.singleColor.${colorChannel.key}`,
                      defaultMessage: ' ' // mustn't be empty string or id will be used
                    })
                  })}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  LayerColorLegend.displayName = 'LayerColorLegend';
  return React.memo(LayerColorLegend);
}

function getLegendRadiusScale(layer: Layer, mapState: MapState) {
  const isGeoJson = layer instanceof KeplerGlLayers.GeojsonLayer;
  const fixedRadius = isGeoJson
    ? !layer.config.radiusField && Boolean(layer.meta.fixedRadius)
    : Boolean(layer.config.visConfig.fixedRadius && layer.config.sizeField);
  const isSymbolLayer =
    isGeoJson ||
    layer instanceof KeplerGlLayers.PointLayer ||
    layer instanceof KeplerGlLayers.IconLayer;
  const zoomRadiusScale = layer.getRadiusScaleByZoom(mapState, fixedRadius);
  const {radiusScale, radiusUnits} = isSymbolLayer
    ? getSymbolRadiusProps(zoomRadiusScale, fixedRadius, mapState, layer.config.visConfig.sizeUnits)
    : {radiusScale: zoomRadiusScale, radiusUnits: 'meters'};
  if (radiusUnits === 'pixels') return radiusScale;
  const scale = mapState.scale ?? zoomToScale(mapState.zoom);
  // Common units ignore latitude. Meter radii use the camera latitude.
  return radiusScale * (radiusUnits === 'common' ? 1 : unitsPerMeter(mapState.latitude)) * scale;
}

export type MapLegendIcons = {
  expanded: ComponentType<any>;
  collapsed: ComponentType<any>;
};

export type LayerRadiusLegendProps = {
  layer: Layer;
  mapState?: MapState;
  width: number;
  isExport?: boolean;
  visualChannel: VisualChannel;
};

export const LayerRadiusLegend: FC<LayerRadiusLegendProps> = React.memo(
  ({layer, width, visualChannel, mapState}) => {
    const description = layer.getVisualChannelDescription(visualChannel.key);
    const config = layer.config;

    const enableSizeBy = description.measure;
    const {scale, field, domain, range} = visualChannel;
    const [sizeScale, sizeField, sizeDomain] = [scale, field, domain].map(k => config[k]);
    let sizeRange = config.visConfig[range];

    if (mapState) {
      const radiusMultiplier = getLegendRadiusScale(layer, mapState);
      sizeRange = sizeRange.map(v => v * radiusMultiplier);
    }

    return (
      <div>
        <div className="legend--layer_size-schema">
          <div>
            {enableSizeBy ? <VisualChannelMetric name={enableSizeBy} /> : null}
            <div className="legend--layer_size-legend">
              {enableSizeBy ? (
                <RadiusLegend
                  scaleType={sizeScale}
                  domain={sizeDomain}
                  fieldType={(sizeField && sizeField.type) || 'real'}
                  range={sizeRange}
                  width={width}
                />
              ) : null}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

const StyledPatternLegend = styled.div`
  margin-top: 6px;

  .legend--pattern-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 18px;
    color: ${props => props.theme.textColor};
  }

  .legend--pattern-swatch {
    flex-shrink: 0;
  }

  .legend--pattern-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

export type LayerPatternLegendProps = {
  layer: Layer;
  visualChannel: VisualChannel;
};

const getPatternRotation = (config: LayerBaseConfig): number =>
  Number.isFinite(config.visConfig.fillPatternAngle) ? config.visConfig.fillPatternAngle : 0;

/** Pattern of values in no pattern class, and of missing values: the layer's own pattern. */
const getOtherValuesPattern = (config: LayerBaseConfig, visualChannel: VisualChannel): string =>
  String(
    (typeof visualChannel.nullValue === 'function'
      ? visualChannel.nullValue(config)
      : visualChannel.nullValue) ?? 'solid'
  );

const isChannelShown = (config: LayerBaseConfig, visualChannel: VisualChannel) =>
  !visualChannel.condition || visualChannel.condition(config);

/** Classes of a color channel, in the order its legend lists them. */
function getColorLegendClasses(layer: Layer, colorChannel: VisualChannel): LegendClass[] | null {
  const {config} = layer;
  const scaleType = config[colorChannel.scale];
  const range = config.visConfig[colorChannel.range];
  const scale = getLayerColorScale({range, domain: config[colorChannel.domain], scaleType, layer});
  if (!scale || scale.byZoom) {
    return null;
  }
  if (scaleType === SCALE_TYPES.customOrdinal && range?.colorMap) {
    return range.colorMap.map(([values]) => ({values: Array.isArray(values) ? values : [values]}));
  }
  if (
    scaleType === SCALE_TYPES.ordinal ||
    scaleType === SCALE_TYPES.customOrdinal ||
    config[colorChannel.field]?.type === ALL_FIELD_TYPES.string
  ) {
    return scale.domain().map(value => ({values: [value]}));
  }
  if (typeof scale.invertExtent !== 'function' || typeof scale.copy !== 'function') {
    return null;
  }
  // Invert bin indices rather than colors, which a color range may repeat.
  const indexed = scale.copy().range(scale.range().map((_, index) => index));
  return scale.range().map((_, index) => ({extent: indexed.invertExtent(index)}));
}

type MergedPatternLegend = {
  colorChannelKey: string;
  patternChannelKey: string;
  rowPatterns: LegendRowPattern[];
};

/**
 * When the fill color and fill pattern classify the same field so that each color class has
 * one pattern, draws the patterns into the color legend instead of a legend of their own.
 */
function getMergedPatternLegend(layer: Layer): MergedPatternLegend | null {
  const {config} = layer;
  const channels = Object.values(layer.getLegendVisualChannels()) as VisualChannel[];
  const patternChannel = channels.find(
    vc => vc.channelScaleType === CHANNEL_SCALES.pattern && isChannelShown(config, vc)
  );
  const colorChannel = channels.find(
    vc => isColorChannel(vc) && vc.accessor === 'getFillColor' && isChannelShown(config, vc)
  );
  const patternField = patternChannel && config[patternChannel.field];
  const colorField = colorChannel && config[colorChannel.field];
  if (!patternChannel || !colorChannel || !patternField || patternField.name !== colorField?.name) {
    return null;
  }
  const legendClasses = getColorLegendClasses(layer, colorChannel);
  const patterns =
    legendClasses &&
    getPatternsOfLegendClasses(
      legendClasses,
      getPatternClasses(
        config[patternChannel.scale],
        config[patternChannel.domain],
        config.visConfig[patternChannel.range]
      ),
      getOtherValuesPattern(config, patternChannel)
    );
  if (!patterns) {
    return null;
  }
  const rotation = getPatternRotation(config);
  const background = Boolean(config.visConfig.fillPatternBackground);
  return {
    colorChannelKey: colorChannel.key,
    patternChannelKey: patternChannel.key,
    rowPatterns: patterns.map(pattern => ({pattern, rotation, background}))
  };
}

/** Fill pattern swatches for each value group or range of a pattern channel. */
export const LayerPatternLegend: FC<LayerPatternLegendProps> = React.memo(
  ({layer, visualChannel}) => {
    const intl = useIntl();
    const {config} = layer;
    const description = layer.getVisualChannelDescription(visualChannel.key);
    const field = config[visualChannel.field];
    const range: PatternRange | undefined = config.visConfig[visualChannel.range];
    const classes = getPatternClasses(
      config[visualChannel.scale],
      config[visualChannel.domain],
      range
    );
    const rotation = getPatternRotation(config);
    const fieldType = field?.type ?? 'real';
    const rows = [
      ...classes.map(({pattern, values, extent}) => ({
        pattern,
        label: extent
          ? `${formatNumber(extent[0], fieldType)} – ${formatNumber(extent[1], fieldType)}`
          : (values ?? []).map(String).join(', ')
      })),
      {
        // Values in no group, and missing values, use the layer's own pattern.
        pattern: getOtherValuesPattern(config, visualChannel),
        label: intl.formatMessage({id: 'layerVisConfigs.fillPatternOtherValues'})
      }
    ];
    return (
      <div className="legend--layer__item">
        {description.measure ? <VisualChannelMetric name={description.measure} /> : null}
        <StyledPatternLegend role="list">
          {rows.map(({pattern, label}, index) => (
            <div className="legend--pattern-row" role="listitem" key={index} title={label}>
              <FillPatternSwatch
                className="legend--pattern-swatch"
                pattern={pattern}
                rotation={rotation}
              />
              <span className="legend--pattern-label">{label}</span>
            </div>
          ))}
        </StyledPatternLegend>
      </div>
    );
  }
);

LayerPatternLegend.displayName = 'LayerPatternLegend';

const isColorChannel = visualChannel =>
  [CHANNEL_SCALES.color, CHANNEL_SCALES.colorAggr].includes(visualChannel.channelScaleType);

export type LayerLegendHeaderProps = {
  layer: Layer;
  hiddenByGroup?: boolean;
  options?: {
    showLayerName?: boolean;
  };
  isExport?: boolean;
  /** The legend is read-only. Lets a replacement header offer viewer controls instead. */
  disableEdit?: boolean;
  onToggleLayerVisibility?: (layer: Layer) => void;
  isSplit?: boolean;
  splitMaps?: {layers: {[key: string]: boolean}}[];
  onMapToggleLayer?: (mapIndex: number, layerId: string) => void;
  isExpanded?: boolean;
  onToggleExpanded?: () => void;
};

const isRadiusChannel = visualChannel =>
  [CHANNEL_SCALES.radius].includes(visualChannel.channelScaleType);

export function LayerLegendHeaderFactory() {
  const LayerLegendHeader: React.FC<LayerLegendHeaderProps> = ({
    options,
    layer,
    hiddenByGroup = false,
    isExport,
    onToggleLayerVisibility,
    isSplit,
    splitMaps,
    onMapToggleLayer,
    isExpanded,
    onToggleExpanded
  }) => {
    const isVisible = !hiddenByGroup && layer.config.isVisible;
    const renderVisibilityToggle = (visible: boolean, onClick: () => void) =>
      hiddenByGroup ? (
        <FormattedMessage id="tooltip.layerHiddenByGroup">
          {label => (
            <StyledVisibilityToggle
              as="button"
              type="button"
              $isVisible={false}
              disabled
              aria-label={String(label)}
              aria-pressed={false}
              title={String(label)}
            >
              <EyeUnseen height="12px" />
            </StyledVisibilityToggle>
          )}
        </FormattedMessage>
      ) : (
        <StyledVisibilityToggle $isVisible={visible} onClick={onClick}>
          {visible ? <EyeSeen height="12px" /> : <EyeUnseen height="12px" />}
        </StyledVisibilityToggle>
      );

    const onToggle = useCallback(() => {
      if (onToggleLayerVisibility) {
        onToggleLayerVisibility(layer);
      }
    }, [layer, onToggleLayerVisibility]);

    const onToggleLeft = useCallback(() => {
      if (onMapToggleLayer) {
        onMapToggleLayer(0, layer.id);
      }
    }, [layer, onMapToggleLayer]);

    const onToggleRight = useCallback(() => {
      if (onMapToggleLayer) {
        onMapToggleLayer(1, layer.id);
      }
    }, [layer, onMapToggleLayer]);

    if (options?.showLayerName === false) {
      return null;
    }

    const isLeftVisible =
      isSplit && splitMaps && splitMaps.length > 1
        ? isVisible && Boolean(splitMaps[0]?.layers?.[layer.id])
        : isVisible;
    const isRightVisible =
      isSplit && splitMaps && splitMaps.length > 1
        ? isVisible && Boolean(splitMaps[1]?.layers?.[layer.id])
        : isVisible;
    const isAnyVisible = isLeftVisible || isRightVisible;

    return (
      <StyledLegendHeaderRow>
        <div className="legend--layer_name" style={{opacity: isAnyVisible ? 1 : 0.5, flex: 1}}>
          {layer.config.label}
        </div>
        {onToggleExpanded ? (
          <StyledExpandToggle onClick={onToggleExpanded}>
            {isExpanded ? <ArrowDown height="12px" /> : <ArrowRight height="12px" />}
          </StyledExpandToggle>
        ) : null}
        {!isExport && onMapToggleLayer && isSplit && splitMaps && splitMaps.length > 1 ? (
          <StyledSplitVisibilityControls>
            {renderVisibilityToggle(isLeftVisible, onToggleLeft)}
            <StyledSplitSeparator $isVisible={isAnyVisible} />
            {renderVisibilityToggle(isRightVisible, onToggleRight)}
          </StyledSplitVisibilityControls>
        ) : !isExport && onToggleLayerVisibility ? (
          renderVisibilityToggle(isVisible, onToggle)
        ) : null}
      </StyledLegendHeaderRow>
    );
  };
  return LayerLegendHeader;
}

const defaultActionIcons = {
  expanded: ArrowDown,
  collapsed: ArrowRight
};

const LayerImageLegend: React.FC<{src: string; alt: string}> = ({src, alt}) => {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return null;
  }
  return (
    <div className="legend--layer_image-wrap">
      <img className="legend--layer_image" src={src} alt={alt} onError={() => setFailed(true)} />
    </div>
  );
};

const StyledContourLevels = styled(StyledLegend)`
  margin-top: 6px;
`;

const StyledContourExpandToggle = styled(StyledExpandToggle)`
  background: none;
  border: 0;
  padding: 0;
`;

ContourLegendFactory.deps = [LegendRowFactory];

function ContourLegendFactory(LegendRow: ReturnType<typeof LegendRowFactory>) {
  const ContourLegend: React.FC<
    Omit<LayerLegendContentProps, 'layer' | 'containerW' | 'mapState'> & {layer: ContourLayer}
  > = ({layer, isExport, disableEdit, onLayerVisConfigChange, actionIcons}) => {
    const intl = useIntl();
    const listId = useId();
    const [isExpanded, setIsExpanded] = useState(false);
    const levels = layer.getContourLegend();
    const fieldKey = layer.config.columns.value.value ?? null;
    const field = fieldKey || intl.formatMessage({id: 'columns.contour.density'});
    const colorRange = layer.config.visConfig.colorRange;
    const customLabels = colorRange?.colorLegends || {};
    const canEdit = !disableEdit && !isExport && Boolean(onLayerVisConfigChange);
    const ExpandIcon = isExpanded ? actionIcons.expanded : actionIcons.collapsed;
    const updateLabel = (key: string, label?: string) => {
      const colorLegends = {...customLabels};
      if (label === undefined) delete colorLegends[key];
      else colorLegends[key] = label;
      onLayerVisConfigChange?.(layer, {colorRange: {...colorRange, colorLegends}});
    };
    if (!levels.length) return null;
    return (
      <div className="legend--layer__item">
        <div className="legend--layer_color-schema">
          <div className="legend--layer_size-title-row">
            <VisualChannelMetric name={field} />
            {!isExport ? (
              <StyledContourExpandToggle
                as="button"
                type="button"
                aria-label={field}
                aria-expanded={isExpanded}
                aria-controls={listId}
                onClick={() => setIsExpanded(expanded => !expanded)}
              >
                <ExpandIcon height="16px" />
              </StyledContourExpandToggle>
            ) : null}
          </div>
          <StyledContourLevels
            id={listId}
            $isExpanded={Boolean(isExport || isExpanded)}
            $disableEdit={!canEdit}
            role="list"
            tabIndex={isExport ? undefined : 0}
            aria-label={intl.formatMessage({id: 'mapLegend.layers.contour.levels'})}
          >
            {levels.map(({threshold, below, color, rank}) => {
              const defaultLabel = `${below ? '≤' : '≥'} ${intl.formatNumber(threshold, {
                maximumSignificantDigits: 12
              })}`;
              // Labels follow the scalar threshold, not a color that can change or repeat.
              const key = JSON.stringify([fieldKey, below, threshold]);
              const label = customLabels[key] ?? defaultLabel;
              return (
                <div
                  className="legend--contour-level"
                  key={`${key}-${rank}`}
                  role="listitem"
                  title={customLabels[key] ?? `${below ? '≤' : '≥'} ${threshold}`}
                >
                  <LegendRow
                    label={label}
                    displayLabel
                    color={`rgba(${color[0]}, ${color[1]}, ${color[2]}, ${color[3] / 255})`}
                    onUpdateLabel={canEdit ? (_color, value) => updateLabel(key, value) : undefined}
                    onResetLabel={
                      canEdit && customLabels[key] !== undefined
                        ? () => updateLabel(key)
                        : undefined
                    }
                  />
                </div>
              );
            })}
          </StyledContourLevels>
        </div>
      </div>
    );
  };
  return ContourLegend;
}

export type LayerLegendContentProps = {
  layer: Layer;
  containerW: number;
  mapState?: MapState;
  disableEdit?: boolean;
  isExport?: boolean;
  onLayerVisConfigChange?: (oldLayer: Layer, newVisConfig: Partial<LayerVisConfig>) => void;
  actionIcons: MapLegendIcons;
};

LayerLegendContentFactory.deps = [LayerColorLegendFactory, ContourLegendFactory];

export function LayerLegendContentFactory(
  LayerColorLegend: ReturnType<typeof LayerColorLegendFactory>,
  ContourLegend: ReturnType<typeof ContourLegendFactory>
) {
  const LayerLegendContent: React.FC<LayerLegendContentProps> = ({
    layer,
    containerW,
    mapState,
    disableEdit,
    isExport,
    onLayerVisConfigChange,
    actionIcons
  }) => {
    // Layer updates may keep the instance and replace its config.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const mergedPattern = useMemo(() => getMergedPatternLegend(layer), [layer, layer.config]);
    if (layer.type === 'donut') {
      return (
        <DonutLegend
          layer={layer as DonutLayer}
          width={containerW - 2 * DIMENSIONS.mapControl.padding}
        />
      );
    }
    if (layer.type === 'contour') {
      return (
        <ContourLegend
          layer={layer as ContourLayer}
          isExport={isExport}
          disableEdit={disableEdit}
          onLayerVisConfigChange={onLayerVisConfigChange}
          actionIcons={actionIcons}
        />
      );
    }
    const visualChannels = layer.getLegendVisualChannels();
    const legendImageUrl = layer.getLegendImageUrl();
    const channelKeys = Object.values(visualChannels);
    const colorChannels = channelKeys.filter(isColorChannel) as VisualChannel[];
    const nonColorChannels = channelKeys.filter(vc => !isColorChannel(vc));
    const width = containerW - 2 * DIMENSIONS.mapControl.padding;

    // render color by chanel only
    let colorChannelToRender = colorChannels.filter(
      cc =>
        (!cc.condition || cc.condition(layer.config)) &&
        layer.getVisualChannelDescription(cc.key)?.measure
    );
    // if no color by chanel, render rest
    if (!colorChannelToRender.length) {
      colorChannelToRender = colorChannels.filter(
        cc => !cc.condition || cc.condition(layer.config)
      );
    }
    return (
      <>
        {legendImageUrl ? (
          <LayerImageLegend
            key={legendImageUrl}
            src={legendImageUrl}
            alt={layer.config.label || 'Layer legend'}
          />
        ) : null}
        {colorChannelToRender.map(colorChannel => (
          <LayerColorLegend
            key={colorChannel.key}
            colorChannel={colorChannel}
            config={layer.config}
            description={layer.getVisualChannelDescription(colorChannel.key)}
            layer={layer}
            isExport={isExport}
            disableEdit={disableEdit}
            mapState={mapState}
            onLayerVisConfigChange={onLayerVisConfigChange}
            actionIcons={actionIcons}
            rowPatterns={
              mergedPattern?.colorChannelKey === colorChannel.key
                ? mergedPattern.rowPatterns
                : undefined
            }
          />
        ))}
        {nonColorChannels.map((visualChannel: VisualChannel) => {
          if (mergedPattern?.patternChannelKey === visualChannel.key) {
            // Shown in the color legend.
            return null;
          }
          const matchCondition = !visualChannel.condition || visualChannel.condition(layer.config);
          const enabled = layer.config[visualChannel.field] || visualChannel.defaultMeasure;

          if (matchCondition && enabled) {
            const description = layer.getVisualChannelDescription(visualChannel.key);
            if (visualChannel.channelScaleType === CHANNEL_SCALES.pattern) {
              return (
                <LayerPatternLegend
                  key={visualChannel.key}
                  layer={layer}
                  visualChannel={visualChannel}
                />
              );
            }
            if (isRadiusChannel(visualChannel)) {
              return (
                <LayerRadiusLegend
                  key={visualChannel.key}
                  layer={layer}
                  mapState={mapState}
                  width={width}
                  visualChannel={visualChannel}
                />
              );
            }
            return (
              <LayerDefaultLegend
                key={visualChannel.key}
                label={description.label}
                name={description.measure}
              />
            );
          }
          return null;
        })}
      </>
    );
  };

  return LayerLegendContent;
}

export type MapLegendProps = {
  layers?: ReadonlyArray<Layer>;
  layerOrder?: LayerOrder;
  width?: number;
  mapState?: MapState;
  options?: {
    showLayerName?: boolean;
  };
  disableEdit?: boolean;
  isExport?: boolean;
  onLayerVisConfigChange?: (oldLayer: Layer, newVisConfig: Partial<LayerVisConfig>) => void;
  onToggleLayerVisibility?: (layer: Layer) => void;
  hideInvisibleLayers?: boolean;
  onMapToggleLayer?: (mapIndex: number, layerId: string) => void;
  isSplit?: boolean;
  splitMaps?: {layers: {[key: string]: boolean}}[];
  actionIcons?: MapLegendIcons;
};

MapLegendFactory.deps = [LayerLegendHeaderFactory, LayerLegendContentFactory];

function MapLegendFactory(
  LayerLegendHeader: ReturnType<typeof LayerLegendHeaderFactory>,
  LayerLegendContent: ReturnType<typeof LayerLegendContentFactory>
) {
  const LayerLegendItem: React.FC<{
    layer: Layer;
    containerW: number;
    isLast: boolean;
    isLayerVisible: boolean;
    hiddenByGroup: boolean;
    isExport?: boolean;
    options?: {showLayerName?: boolean};
    mapState?: MapState;
    disableEdit?: boolean;
    onLayerVisConfigChange?: (oldLayer: Layer, newVisConfig: Partial<LayerVisConfig>) => void;
    onToggleLayerVisibility?: (layer: Layer) => void;
    onMapToggleLayer?: (mapIndex: number, layerId: string) => void;
    isSplit?: boolean;
    splitMaps?: {layers: {[key: string]: boolean}}[];
    actionIcons: MapLegendIcons;
  }> = ({
    layer,
    containerW,
    isLast,
    isLayerVisible,
    hiddenByGroup,
    isExport,
    options,
    mapState,
    disableEdit,
    onLayerVisConfigChange,
    onToggleLayerVisibility,
    onMapToggleLayer,
    isSplit,
    splitMaps,
    actionIcons
  }) => {
    const [isExpanded, setIsExpanded] = useState(true);
    const handleToggleExpanded = useCallback(() => setIsExpanded(prev => !prev), []);

    return (
      <StyledMapControlLegend className="legend--layer" $last={isLast} width={containerW}>
        <LayerLegendHeader
          isExport={isExport}
          options={options}
          layer={layer}
          hiddenByGroup={hiddenByGroup}
          disableEdit={disableEdit}
          onToggleLayerVisibility={disableEdit ? undefined : onToggleLayerVisibility}
          isSplit={isSplit}
          splitMaps={splitMaps}
          onMapToggleLayer={disableEdit ? undefined : onMapToggleLayer}
          isExpanded={isExpanded}
          onToggleExpanded={isExport ? undefined : handleToggleExpanded}
        />
        {isExpanded ? (
          <div style={{opacity: isLayerVisible ? 1 : 0.5}}>
            <LayerLegendContent
              containerW={containerW}
              layer={layer}
              mapState={mapState}
              disableEdit={disableEdit}
              isExport={isExport}
              onLayerVisConfigChange={onLayerVisConfigChange}
              actionIcons={actionIcons}
            />
          </div>
        ) : null}
      </StyledMapControlLegend>
    );
  };

  const MapLegend: React.FC<MapLegendProps> = ({
    layers = [],
    layerOrder,
    width,
    mapState,
    options,
    disableEdit,
    isExport,
    onLayerVisConfigChange,
    onToggleLayerVisibility,
    hideInvisibleLayers,
    onMapToggleLayer,
    isSplit,
    splitMaps,
    actionIcons = defaultActionIcons
  }) => {
    const orderedLayers = layerOrder
      ? getFlatLayerOrder(layerOrder).reduce<Layer[]>((acc, id) => {
          const layer = layers.find(l => l.id === id);
          if (layer) acc.push(layer);
          return acc;
        }, [])
      : layers;

    const hiddenLayerIds = getLayersHiddenByGroup(layerOrder ?? []);
    const legendLayers = orderedLayers.filter(layer => {
      if (
        !layer.isValidToSave() ||
        layer.config.hidden ||
        !isLayerShownInLegend(layer, layerOrder) ||
        (hideInvisibleLayers && hiddenLayerIds.has(layer.id))
      ) {
        return false;
      }
      if (!hideInvisibleLayers) {
        return true;
      }
      if (isSplit && splitMaps && splitMaps.length > 1) {
        return (
          layer.config.isVisible &&
          (Boolean(splitMaps[0]?.layers?.[layer.id]) || Boolean(splitMaps[1]?.layers?.[layer.id]))
        );
      }
      return layer.config.isVisible;
    });

    return (
      <div className="map-legend">
        {legendLayers.map((layer, index) => {
          const containerW = width || DIMENSIONS.mapControl.width;

          const hiddenByGroup = hiddenLayerIds.has(layer.id);
          const isLayerVisible =
            isSplit && splitMaps && splitMaps.length > 1
              ? layer.config.isVisible &&
                (Boolean(splitMaps[0]?.layers?.[layer.id]) ||
                  Boolean(splitMaps[1]?.layers?.[layer.id]))
              : layer.config.isVisible;

          return (
            <LayerLegendItem
              key={layer.id}
              layer={layer}
              containerW={containerW}
              isLast={index === legendLayers.length - 1}
              isLayerVisible={isLayerVisible && !hiddenByGroup}
              hiddenByGroup={hiddenByGroup}
              isExport={isExport}
              options={options}
              mapState={mapState}
              disableEdit={disableEdit}
              onLayerVisConfigChange={onLayerVisConfigChange}
              onToggleLayerVisibility={onToggleLayerVisibility}
              onMapToggleLayer={onMapToggleLayer}
              isSplit={isSplit}
              splitMaps={splitMaps}
              actionIcons={actionIcons}
            />
          );
        })}
      </div>
    );
  };

  MapLegend.displayName = 'MapLegend';

  return MapLegend;
}

export default MapLegendFactory;
