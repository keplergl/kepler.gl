// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useContext, useLayoutEffect, useRef} from 'react';
import classnames from 'classnames';
import styled from 'styled-components';
import {color as parseColor} from 'd3-color';
import {injectIntl, IntlShape} from 'react-intl';
import {
  addAnnotation,
  removeAnnotation,
  updateAnnotation,
  duplicateAnnotation,
  setSelectedAnnotation,
  updateMap,
  ActionHandler
} from '@kepler.gl/actions';
import {visStateLens, mapStateLens} from '@kepler.gl/reducers';
import {
  Annotation,
  RulerAnnotation,
  RulerStyle,
  AnnotationLineStyle,
  AnnotationLineMarker,
  PointAnnotation,
  AnnotationElevation,
  ElevationUnit
} from '@kepler.gl/types';
import {
  AnnotationKind,
  MapSplitMode,
  AnnotationTextSide,
  AnnotationTextVerticalPosition,
  ANNOTATION_KINDS,
  ANNOTATION_LINE_WIDTH_OPTIONS,
  ANNOTATION_TEXT_SIDES,
  ANNOTATION_TEXT_VERTICAL_POSITIONS,
  isAnnotationWithArm
} from '@kepler.gl/constants';
import {VisState} from '@kepler.gl/schemas';
import {getDataTimeTargets} from '../animation/data-time';
import {getAnimationExportDuration} from '../modals/camera-tour-export';
import {MapState} from '@kepler.gl/types';

import {withState} from '../injector';
import {
  Add,
  AnnotationText,
  ArrowDown,
  ArrowDownSmall,
  Base,
  BaseProps,
  Circle,
  Copy,
  DrawPoint,
  EyeSeen,
  EyeUnseen,
  Trash,
  VertThreeDots
} from '../common/icons';
import {StyledPanelHeader, Tooltip, Button, ButtonGroup, Input} from '../common/styled-components';
import Switch from '../common/switch';
import ItemSelector from '../common/item-selector/item-selector';
import Slider from '../common/slider/slider';
import Portaled from '../common/portaled';
import TippyTooltip from '../common/tippy-tooltip';
import InfoHelperFactory from '../common/info-helper';
import SingleColorPalette from '../side-panel/layer-panel/single-color-palette';
import {
  ConfigGroupCollapsibleContent,
  ConfigGroupContent,
  LayerConfigGroupLabelFactory,
  StyledConfigGroupHeader,
  StyledLayerConfigGroup,
  StyledLayerConfigGroupAction
} from '../side-panel/layer-panel/layer-config-group';
import {
  buildAnnotationEditorState,
  getCameraSnapshot,
  getViewportFromMapState,
  hexToRgb,
  rgbToHex,
  DEFAULT_RULER_STYLE,
  DEFAULT_RULER_SMOOTHING,
  DEFAULT_RULER_CURVATURE,
  normalizeRulerSegmentCurvature,
  DEFAULT_ANNOTATION_LINE_STYLE,
  ANNOTATION_LINE_DASH_SCALE_RANGE,
  ANNOTATION_LINE_MARKER_SCALE_RANGE,
  ANNOTATION_LINE_ARROW_RANGES,
  isDefaultAnnotationLineStyle,
  hasAnnotationLineMarker,
  DEFAULT_ANNOTATION_ELEVATION,
  DEFAULT_MAP_HEIGHT_ELEVATION
} from '@kepler.gl/utils';
import {FormattedMessage} from '@kepler.gl/localization';
import {
  angleForTextPlacement,
  getAnnotationTextColor,
  getSwipeAnnotationAnchor,
  isPointNearViewCenter,
  getTextPlacement,
  MapViewport
} from './annotation-utils';
import {DEFAULT_FONT_COLOR} from './lexical-editor/lexical-constants';
import {MapViewStateContext} from '../map-view-state-context';
import {cameraTransition} from '../camera-navigation';
import {
  COORDINATE_LIMITS,
  CoordinateAxis,
  CoordinateParseError,
  formatCoordinate,
  parseCoordinatePair,
  parseCoordinateValue,
  wrapLongitude
} from './annotation-coordinates';

const InfoHelper = InfoHelperFactory();
const LayerConfigGroupLabel = LayerConfigGroupLabelFactory(InfoHelper);

const AnnotationArrowIcon = (props: Partial<BaseProps>) => (
  <Base viewBox="0 0 24 24" {...props}>
    <path d="M5 19 19 5M7 5h12v12" fill="none" stroke="currentColor" strokeWidth="2" />
  </Base>
);

const AnnotationRulerIcon = (props: Partial<BaseProps>) => (
  <Base viewBox="0 0 24 24" {...props}>
    <g fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="7" width="20" height="10" rx="1" />
      <path d="M6 7v5m4-5v3m4-3v5m4-5v3" />
    </g>
  </Base>
);

const ANNOTATION_ICONS = {
  [AnnotationKind.TEXT]: AnnotationText,
  [AnnotationKind.POINT]: DrawPoint,
  [AnnotationKind.ARROW]: AnnotationArrowIcon,
  [AnnotationKind.CIRCLE]: Circle,
  [AnnotationKind.RULER]: AnnotationRulerIcon
};

/** A slow fly-to, so the jump to a typed position far away is easy to follow. */
export const ANNOTATION_REVEAL_DURATION = 2000;

const MIN_LINE_WIDTH = Math.min(...ANNOTATION_LINE_WIDTH_OPTIONS);
const MAX_LINE_WIDTH = Math.max(...ANNOTATION_LINE_WIDTH_OPTIONS);

// Styled components

const StyledAnnotationPanelContainer = styled.div`
  display: flex;
  flex-direction: column;
  pointer-events: none !important;
  flex-grow: 1;
  justify-content: space-between;
  overflow: hidden;
  width: ${({theme}) => theme.effectPanelWidth}px;
  min-width: 0;

  & > * {
    pointer-events: all;
  }
`;

const StyledAnnotationPanel = styled.div`
  top: 0;
  background-color: ${props => props.theme.sidePanelBg};
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  overflow: hidden;
  min-width: 0;
`;

const StyledAnnotationPanelHeader = styled.div`
  padding: ${({theme}) =>
    `${theme.effectPanelPaddingTop || 8}px ${theme.effectPanelPaddingSide || 16}px 4px ${
      theme.effectPanelPaddingSide || 16
    }px`};
  border-bottom: 1px solid ${props => props.theme.borderColor};
`;

const StyledPanelHeaderRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
`;

const StyledPanelTitle = styled.div`
  color: ${props => props.theme.titleTextColor};
  font-size: ${props => props.theme.sidePanelTitleFontsize};
  line-height: ${props => props.theme.sidePanelTitleLineHeight};
  font-weight: 400;
  letter-spacing: 1.25px;
`;

const StyledAddButton = styled.button`
  display: flex;
  align-items: center;
  height: ${props => props.theme.inputBoxHeight};
  width: fit-content;
  padding: 4px 10px;
  background-color: ${props => props.theme.secondaryBtnBgd};
  border-radius: ${props => props.theme.primaryBtnRadius};
  font-size: ${props => props.theme.primaryBtnFontSizeDefault};
  color: ${props => props.theme.secondaryBtnActColor};
  cursor: pointer;
  font-weight: 500;
  letter-spacing: 0.3px;
  border: none;
  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
  &:hover {
    background-color: ${props => props.theme.secondaryBtnBgdHover};
  }
`;

const StyledAddIcon = styled(Add)`
  margin-right: 8px;
  height: 16px;
`;

const StyledAnnotationPanelContent = styled.div`
  ${props => props.theme.sidePanelScrollBar};
  padding: 10px 0;
  overflow-x: hidden;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
`;

const StyledAnnotationItemWrapper = styled.div`
  /* Keep the full row height so a long list scrolls instead of squashing its items. */
  flex-shrink: 0;
  font-size: 12px;
  border-radius: 1px;
  margin: 3px 16px;
  min-width: 0;
  overflow: hidden;
`;

const StyledAnnotationItemHeader = styled(StyledPanelHeader)`
  height: ${props => props.theme.effectPanelHeaderHeight}px;
  position: relative;
  align-items: stretch;
  min-width: 0;
  overflow: hidden;

  &:hover {
    cursor: pointer;
    background-color: ${props => props.theme.panelBackgroundHover};
  }

  border-left: 3px solid ${props => props.theme.panelBackgroundHover};
`;

const HeaderLabelSection = styled.div`
  margin-left: 10px;
  flex-grow: 1;
  flex-shrink: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  overflow: hidden;
  // leave space for eye and collapse icons
  padding-right: 50px;
`;

const StyledAnnotationLabel = styled.div`
  font-size: 12px;
  color: ${props => props.theme.textColor};
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const StyledAnnotationKind = styled.div`
  font-size: 10px;
  color: ${props => props.theme.subtextColor};
  margin-top: 2px;
`;

const HeaderActionSection = styled.div`
  display: flex;
  position: absolute;
  height: 100%;
  align-items: stretch;
  right: 10px;
  &:hover {
    .annotation-panel__header__actions__hidden {
      opacity: 1;
      background-color: ${props => props.theme.panelBackgroundHover};
    }
  }
`;

type StyledHiddenActionsProps = {$isConfigActive: boolean};
const StyledPanelHeaderHiddenActions = styled.div.attrs({
  className: 'annotation-panel__header__actions__hidden'
})<StyledHiddenActionsProps>`
  opacity: 0;
  display: flex;
  align-items: center;
  transition: opacity 0.4s ease, background-color 0.4s ease;
  background-color: ${props =>
    props.$isConfigActive ? props.theme.panelBackgroundHover : props.theme.panelBackground};

  &:hover {
    opacity: 1;
  }
`;

const HeaderActionWrapper = styled.div<{$active?: boolean; $hoverColor?: string}>`
  margin-left: 8px;
  display: flex;
  align-items: center;
  color: ${props =>
    props.$active ? props.theme.panelHeaderIconActive : props.theme.panelHeaderIcon};
  cursor: pointer;

  &:hover {
    color: ${props =>
      props.$hoverColor ? props.theme[props.$hoverColor] : props.theme.panelHeaderIconHover};
  }
`;

const StyledConfigSection = styled.div`
  position: relative;
  margin: ${props => props.theme.effectConfiguratorMargin};
  padding: ${props => props.theme.effectConfiguratorPadding};
`;

const StyledConfigRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: ${props => props.theme.inputBoxHeightSmall};
  margin-bottom: 8px;

  &:last-child {
    margin-bottom: 0;
  }
`;

const StyledAnnotationTypeGroup = styled(ButtonGroup)`
  width: 100%;
  height: ${props => props.theme.inputBoxHeight};
  align-items: stretch;
  margin-bottom: 8px;
`;

const StyledAnnotationTypeButton = styled(Button)<{$active: boolean}>`
  flex: 1;
  min-width: 0;
  height: 100%;
  box-sizing: border-box;
  padding: 0;
  background-color: ${props => props.theme.inputBgd};
  color: ${props => (props.$active ? props.theme.switchTrackBgdActive : props.theme.inputColor)};
  border: 1px solid ${props => (props.$active ? props.theme.switchTrackBgdActive : 'transparent')};

  &:hover,
  &:focus,
  &:active {
    background-color: ${props => props.theme.inputBgdHover};
    color: ${props => (props.$active ? props.theme.switchTrackBgdActive : props.theme.inputColor)};
  }

  &:focus-visible {
    outline: 2px solid ${props => props.theme.switchTrackBgdActive};
    outline-offset: -2px;
  }

  svg {
    margin-right: 0;
  }
`;

const StyledConfigLabel = styled.div`
  font-size: ${props => props.theme.inputFontSize};
  color: ${props => props.theme.effectPanelTextSecondary1};
  text-transform: capitalize;
`;

const StyledSelect = styled(ItemSelector).attrs({size: 'small'})`
  width: 100px;

  .item-selector__dropdown {
    box-sizing: border-box;
  }
`;

type MapPane = 'both' | 'left' | 'right';

function MapPaneSelect({
  value,
  onChange,
  intl
}: {
  value: MapPane;
  onChange: (pane: MapPane) => void;
  intl: IntlShape;
}) {
  const options = (['both', 'left', 'right'] as const).map(id => ({
    id,
    label: intl.formatMessage({id: `annotationManager.pane.${id}`})
  }));
  const label = intl.formatMessage({id: 'annotationManager.mapPane'});
  return (
    <StyledConfigRow role="group" aria-label={label}>
      <StyledConfigLabel>{label}</StyledConfigLabel>
      <StyledSelect
        options={options}
        selectedItems={options.find(option => option.id === value)}
        displayOption="label"
        getOptionValue="id"
        multiSelect={false}
        searchable={false}
        onChange={pane => {
          if (pane === 'both' || pane === 'left' || pane === 'right') onChange(pane);
        }}
      />
    </StyledConfigRow>
  );
}

const StyledCaptionInput = styled(Input)`
  width: 100px;
  height: ${props => props.theme.inputBoxHeightSmall};
`;

function CaptionMarginInput({
  label,
  value,
  max,
  min = 0,
  step = 1,
  precision,
  onChange
}: {
  label: string;
  value: number | null;
  max?: number;
  min?: number;
  step?: number;
  precision?: number;
  onChange: (value: number) => void;
}) {
  const inputValue =
    value !== null && precision !== undefined ? Number(value.toFixed(precision)) : value;
  const [draft, setDraft] = React.useState(String(inputValue ?? ''));
  React.useEffect(() => setDraft(String(inputValue ?? '')), [inputValue]);
  const commit = () => {
    const next = Number(draft);
    if (
      draft.trim() &&
      Number.isFinite(next) &&
      next >= min &&
      (max === undefined || next <= max)
    ) {
      const committedValue = precision === undefined ? next : Number(next.toFixed(precision));
      if (precision !== undefined) setDraft(String(committedValue));
      if (committedValue !== inputValue) onChange(committedValue);
    } else {
      setDraft(String(inputValue ?? ''));
    }
  };
  return (
    <StyledCaptionInput
      aria-label={label}
      type="number"
      min={Number.isFinite(min) ? min : undefined}
      step={step}
      max={max}
      value={draft}
      onChange={event => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

function CaptionDateFormatInput({
  label,
  value,
  onChange
}: {
  label: string;
  value?: string;
  onChange: (value: string | undefined) => void;
}) {
  const [draft, setDraft] = React.useState(value ?? 'YYYY-MM-DD');
  React.useEffect(() => setDraft(value ?? 'YYYY-MM-DD'), [value]);
  const commit = () => {
    if (draft.length > 128) {
      setDraft(value ?? 'YYYY-MM-DD');
      return;
    }
    const next = draft.trim() ? draft : undefined;
    setDraft(next ?? 'YYYY-MM-DD');
    if (next !== value) onChange(next);
  };
  return (
    <StyledCaptionInput
      aria-label={label}
      value={draft}
      maxLength={128}
      onChange={event => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

function RulerSettings({
  annotation,
  intl,
  onChange
}: {
  annotation: RulerAnnotation;
  intl: IntlShape;
  onChange: (changes: Partial<Annotation>) => void;
}) {
  const label = (id: string, fallback: string) =>
    intl.formatMessage({id: `annotationManager.${id}`, defaultMessage: fallback});
  const style = annotation.rulerStyle;
  const patch = (changes: Partial<RulerStyle>) =>
    onChange({rulerStyle: {...DEFAULT_RULER_STYLE, ...style, ...changes}});
  const segmentCount = (annotation.waypoints?.length ?? 0) + 1;
  const curvature = normalizeRulerSegmentCurvature(annotation.segmentCurvature, segmentCount);
  const isSmoothed = Boolean(annotation.smoothing && annotation.waypoints?.length);
  // The panel bends every segment alike; 0 makes the whole path straight.
  const setCurvature = (value: number) =>
    onChange({segmentCurvature: value ? Array(segmentCount).fill(value) : undefined});
  const row = (id: string, fallback: string, control: (name: string) => React.ReactNode) => {
    const name = label(id, fallback);
    return (
      <StyledConfigRow key={id}>
        <StyledConfigLabel as="label" htmlFor={`annotation-${annotation.id}-${id}`}>
          {name}
        </StyledConfigLabel>
        {control(name)}
      </StyledConfigRow>
    );
  };
  const select = (
    id: string,
    fallback: string,
    value: string,
    options: {id: string; label: string}[],
    onSelect: (value: string) => void
  ) =>
    row(id, fallback, () => (
      <StyledSelect
        options={options}
        selectedItems={options.find(option => option.id === value)}
        displayOption="label"
        getOptionValue="id"
        multiSelect={false}
        searchable={false}
        onChange={value => {
          if (typeof value === 'string') onSelect(value);
        }}
      />
    ));
  const lineStyle = annotation.lineStyle ?? DEFAULT_ANNOTATION_LINE_STYLE;
  // A plain solid line drops the field to keep the legacy stroke.
  const patchLineStyle = (changes: Partial<AnnotationLineStyle>) => {
    const next = {...lineStyle, ...changes};
    onChange({lineStyle: isDefaultAnnotationLineStyle(next) ? undefined : next});
  };
  const markerOptions = [
    {id: 'none', label: label('lineMarkerNone', 'None')},
    {id: 'arrow', label: label('lineMarkerArrow', 'Arrow')},
    {id: 'openArrow', label: label('lineMarkerOpenArrow', 'Open arrow')},
    {id: 'tick', label: label('lineMarkerTick', 'Tick')},
    {id: 'dot', label: label('lineMarkerDot', 'Dot')}
  ];
  return (
    <>
      {select(
        'lineDash',
        'Line style',
        lineStyle.dash,
        [
          {id: 'solid', label: label('lineSolid', 'Solid')},
          {id: 'dashed', label: label('lineDashed', 'Dashed')},
          {id: 'dotted', label: label('lineDotted', 'Dotted')},
          {id: 'dashDot', label: label('lineDashDot', 'Dash-dot')},
          {id: 'longDash', label: label('lineLongDash', 'Long dash')},
          {id: 'arrows', label: label('lineArrows', 'Arrows')}
        ],
        dash => patchLineStyle({dash: dash as AnnotationLineStyle['dash']})
      )}
      {lineStyle.dash === 'arrows'
        ? (
            [
              ['arrowScale', 'Arrow size'],
              ['arrowWidth', 'Arrow width'],
              ['arrowSpacing', 'Arrow spacing']
            ] as const
          ).map(([key, fallback]) =>
            row(`line.${key}`, fallback, name => (
              <CaptionMarginInput
                label={name}
                value={lineStyle[key] ?? 1}
                min={ANNOTATION_LINE_ARROW_RANGES[key][0]}
                max={ANNOTATION_LINE_ARROW_RANGES[key][1]}
                step={0.25}
                onChange={value => patchLineStyle({[key]: value})}
              />
            ))
          )
        : null}
      {lineStyle.dash !== 'solid' && lineStyle.dash !== 'arrows' ? (
        <>
          {row('lineDashScale', 'Dash scale', name => (
            <CaptionMarginInput
              label={name}
              value={lineStyle.dashScale}
              min={ANNOTATION_LINE_DASH_SCALE_RANGE[0]}
              max={ANNOTATION_LINE_DASH_SCALE_RANGE[1]}
              step={0.25}
              onChange={dashScale => patchLineStyle({dashScale})}
            />
          ))}
          {select(
            'lineCap',
            'Line ends',
            lineStyle.cap,
            [
              {id: 'round', label: label('lineCapRound', 'Round')},
              {id: 'butt', label: label('lineCapFlat', 'Flat')}
            ],
            cap => patchLineStyle({cap: cap as AnnotationLineStyle['cap']})
          )}
        </>
      ) : null}
      {select(
        'lineStartMarker',
        'Start marker',
        lineStyle.startMarker ?? 'none',
        markerOptions,
        marker => patchLineStyle({startMarker: marker as AnnotationLineMarker})
      )}
      {select('lineEndMarker', 'End marker', lineStyle.endMarker ?? 'none', markerOptions, marker =>
        patchLineStyle({endMarker: marker as AnnotationLineMarker})
      )}
      {hasAnnotationLineMarker(lineStyle)
        ? row('lineMarkerScale', 'Marker size', name => (
            <CaptionMarginInput
              label={name}
              value={lineStyle.markerScale ?? 1}
              min={ANNOTATION_LINE_MARKER_SCALE_RANGE[0]}
              max={ANNOTATION_LINE_MARKER_SCALE_RANGE[1]}
              step={0.25}
              onChange={markerScale => patchLineStyle({markerScale})}
            />
          ))
        : null}
      {row('arc', 'Arc', name => (
        <StyledRulerSwitch
          id={`annotation-${annotation.id}-arc`}
          aria-label={name}
          checked={Boolean(curvature)}
          // Smoothing a path through waypoints takes precedence over its arcs.
          disabled={isSmoothed}
          onChange={event => setCurvature(event.target.checked ? DEFAULT_RULER_CURVATURE : 0)}
        />
      ))}
      {curvature && !isSmoothed
        ? row('curvature', 'Curvature', name => (
            <CaptionMarginInput
              label={name}
              value={curvature.find(Boolean) ?? DEFAULT_RULER_CURVATURE}
              min={-1}
              max={1}
              step={0.05}
              precision={2}
              onChange={setCurvature}
            />
          ))
        : null}
      {/* Only a path with a waypoint has a corner to round. */}
      {annotation.waypoints?.length ? (
        <>
          {row('smoothCurve', 'Smooth curve', name => (
            <StyledRulerSwitch
              id={`annotation-${annotation.id}-smoothCurve`}
              aria-label={name}
              checked={Boolean(annotation.smoothing)}
              onChange={event =>
                onChange({smoothing: event.target.checked ? DEFAULT_RULER_SMOOTHING : undefined})
              }
            />
          ))}
          {annotation.smoothing
            ? row('smoothing', 'Smoothness', name => (
                <CaptionMarginInput
                  label={name}
                  value={annotation.smoothing ?? DEFAULT_RULER_SMOOTHING}
                  min={0.05}
                  max={1}
                  step={0.05}
                  precision={2}
                  onChange={smoothing => onChange({smoothing})}
                />
              ))
            : null}
        </>
      ) : null}
      {row('styledDistance', 'Styled distance', name => (
        <StyledRulerSwitch
          id={`annotation-${annotation.id}-styledDistance`}
          aria-label={name}
          checked={Boolean(style)}
          onChange={event =>
            onChange({rulerStyle: event.target.checked ? {...DEFAULT_RULER_STYLE} : undefined})
          }
        />
      ))}
      {style ? (
        <>
          {select(
            'distanceUnits',
            'Units',
            style.unit,
            [
              {id: 'auto', label: label('automaticMetric', 'Auto (metric)')},
              {id: 'm', label: label('metres', 'Metres')},
              {id: 'km', label: label('kilometres', 'Kilometres')}
            ],
            unit => patch({unit: unit as RulerStyle['unit']})
          )}
          {select(
            'decimalPlaces',
            'Decimals',
            String(style.precision),
            Array.from({length: 7}, (_, i) => ({id: String(i), label: String(i)})),
            value => patch({precision: Number(value)})
          )}
          {(['prefix', 'suffix'] as const).map(key =>
            row(`distance.${key}`, key === 'prefix' ? 'Prefix' : 'Suffix', name => (
              <StyledCaptionInput
                aria-label={name}
                maxLength={128}
                value={style[key]}
                onChange={event => patch({[key]: event.target.value})}
              />
            ))
          )}
          {select(
            'distancePlacement',
            'Label placement',
            style.placement,
            [
              {id: 'above', label: label('above', 'Above')},
              {id: 'below', label: label('below', 'Below')}
            ],
            placement => patch({placement: placement as RulerStyle['placement']})
          )}
          {row('distanceOffset', 'Offset (px)', name => (
            <CaptionMarginInput
              label={name}
              value={style.offset}
              max={1000}
              onChange={offset => patch({offset})}
            />
          ))}
          {/* A dimension line offsets one straight measurement, not a multi-segment path. */}
          {annotation.waypoints?.length
            ? null
            : row('dimensionLine', 'Dimension line', name => (
                <StyledRulerSwitch
                  id={`annotation-${annotation.id}-dimensionLine`}
                  aria-label={name}
                  checked={style.dimensionLine}
                  onChange={event => patch({dimensionLine: event.target.checked})}
                />
              ))}
          {(['startLabel', 'endLabel'] as const).map(key =>
            row(key, key === 'startLabel' ? 'Start name' : 'End name', name => (
              <StyledCaptionInput
                aria-label={name}
                maxLength={128}
                value={style[key]}
                onChange={event => patch({[key]: event.target.value})}
              />
            ))
          )}
        </>
      ) : null}
    </>
  );
}

function AnnotationConfigGroup({
  id,
  label,
  checked,
  onToggle,
  children
}: {
  id: string;
  label: string;
  /** Without onToggle the group only collapses and its settings stay enabled. */
  checked?: boolean;
  onToggle?: (enabled: boolean) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const enabled = checked ?? true;
  return (
    <StyledLayerConfigGroup className={classnames('layer-config-group', {collapsed: !open})}>
      <StyledConfigGroupHeader
        collapsible
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-content`}
        onClick={event => {
          if (event.target instanceof Element && event.target.closest('.kg-checkbox')) return;
          setOpen(!open);
        }}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (!event.repeat) setOpen(!open);
          }
        }}
      >
        <LayerConfigGroupLabel label={label} collapsed={!open} />
        {onToggle ? (
          <StyledLayerConfigGroupAction className="layer-config-group__action">
            <Switch
              id={`${id}-enabled`}
              label={
                <span
                  style={{
                    position: 'absolute',
                    width: 1,
                    height: 1,
                    overflow: 'hidden',
                    clipPath: 'inset(50%)'
                  }}
                >
                  {label}
                </span>
              }
              checked={enabled}
              onChange={event => onToggle(event.target.checked)}
            />
            <VertThreeDots height="18px" />
          </StyledLayerConfigGroupAction>
        ) : null}
      </StyledConfigGroupHeader>
      <ConfigGroupContent
        as="fieldset"
        className={classnames('layer-config-group__content', {disabled: !enabled})}
        id={`${id}-content`}
        disabled={!enabled}
        aria-disabled={!enabled}
        style={{border: 0, margin: 0, padding: 0, minWidth: 0}}
      >
        {open ? <ConfigGroupCollapsibleContent>{children}</ConfigGroupCollapsibleContent> : null}
      </ConfigGroupContent>
    </StyledLayerConfigGroup>
  );
}

function TextColorSettings({
  annotation,
  intl,
  onChange
}: {
  annotation: Annotation;
  intl: IntlShape;
  onChange: (changes: Partial<Annotation>) => void;
}) {
  const label = intl.formatMessage({
    id: 'annotationManager.textColor',
    defaultMessage: 'Text Color'
  });
  // Formatted text can hold any CSS color, such as rgba() from pasted content. The
  // swatch shows it as is, while the palette needs an opaque hex color to start from.
  const cssColor = getAnnotationTextColor(annotation) ?? DEFAULT_FONT_COLOR;
  const hexColor = parseColor(cssColor)?.formatHex() ?? DEFAULT_FONT_COLOR;
  return (
    <StyledConfigRow>
      <StyledConfigLabel>{label}</StyledConfigLabel>
      <InlineColorPicker
        label={label}
        color={hexToRgb(hexColor)}
        swatchColor={cssColor}
        onSetColor={rgb =>
          onChange({
            editorState: buildAnnotationEditorState(annotation, {textColor: rgbToHex(rgb)})
          })
        }
      />
    </StyledConfigRow>
  );
}

function AnnotationBackgroundSettings({
  annotation,
  intl,
  onChange
}: {
  annotation: Annotation;
  intl: IntlShape;
  onChange: (changes: Partial<Annotation>) => void;
}) {
  const enabled = Boolean(annotation.labelBackground);
  const [lastBackground, setLastBackground] = React.useState(
    annotation.labelBackground ?? {color: '#000000', opacity: 0.7, padding: 8}
  );
  React.useEffect(() => {
    if (annotation.labelBackground) setLastBackground(annotation.labelBackground);
  }, [annotation.labelBackground]);
  const background = annotation.labelBackground ?? lastBackground;
  const patch = (changes: Partial<typeof background>) => {
    if (!enabled) return;
    const next = {...background, ...changes};
    setLastBackground(next);
    onChange({labelBackground: next});
  };
  const row = (id: string, fallback: string, control: (name: string) => React.ReactNode) => (
    <StyledConfigRow key={id}>
      <StyledConfigLabel as="label" htmlFor={`annotation-${annotation.id}-${id}`}>
        {intl.formatMessage({id: `annotationManager.${id}`, defaultMessage: fallback})}
      </StyledConfigLabel>
      {control(intl.formatMessage({id: `annotationManager.${id}`, defaultMessage: fallback}))}
    </StyledConfigRow>
  );
  return (
    <AnnotationConfigGroup
      id={`annotation-${annotation.id}-background`}
      label={intl.formatMessage({id: 'annotationManager.background', defaultMessage: 'Background'})}
      checked={enabled}
      onToggle={enabled =>
        onChange({
          labelBackground: enabled ? {...background} : undefined
        })
      }
    >
      {row('backgroundColor', 'Background color', name => (
        <InlineColorPicker
          label={name}
          color={hexToRgb(background.color)}
          disabled={!enabled}
          onSetColor={rgb => patch({color: rgbToHex(rgb)})}
        />
      ))}
      {row('backgroundOpacity', 'Background opacity', name => (
        <CaptionMarginInput
          label={name}
          value={background.opacity}
          max={1}
          step={0.1}
          onChange={opacity => patch({opacity})}
        />
      ))}
      {row('labelPadding', 'Padding (px)', name => (
        <CaptionMarginInput
          label={name}
          value={background.padding}
          max={100}
          onChange={padding => patch({padding})}
        />
      ))}
    </AnnotationConfigGroup>
  );
}

function ElevationSettings({
  annotation,
  intl,
  onChange
}: {
  annotation: PointAnnotation;
  intl: IntlShape;
  onChange: (changes: Partial<Annotation>) => void;
}) {
  const enabled = Boolean(annotation.elevation);
  const [lastElevation, setLastElevation] = React.useState(
    annotation.elevation ?? {...DEFAULT_MAP_HEIGHT_ELEVATION}
  );
  React.useEffect(() => {
    if (annotation.elevation) setLastElevation(annotation.elevation);
  }, [annotation.elevation]);
  const elevation = annotation.elevation ?? lastElevation;
  const patch = (changes: Partial<AnnotationElevation>) => {
    if (!enabled) return;
    const next = {...DEFAULT_ANNOTATION_ELEVATION, ...elevation, ...changes};
    setLastElevation(next);
    onChange({elevation: next});
  };
  const label = (id: string, fallback: string) =>
    intl.formatMessage({id: `annotationManager.elevation.${id}`, defaultMessage: fallback});
  const row = (id: string, fallback: string, control: (name: string) => React.ReactNode) => (
    <StyledConfigRow key={id}>
      <StyledConfigLabel>
        <label htmlFor={`annotation-${annotation.id}-elevation-${id}`}>{label(id, fallback)}</label>
      </StyledConfigLabel>
      {control(label(id, fallback))}
    </StyledConfigRow>
  );
  const select = (
    id: string,
    fallback: string,
    value: string,
    options: {id: string; label: string}[],
    change: (value: string) => void
  ) =>
    row(id, fallback, name => (
      <div role="group" aria-label={name}>
        <StyledSelect
          key={enabled ? 'enabled' : 'disabled'}
          disabled={!enabled}
          options={options}
          selectedItems={options.find(option => option.id === value) ?? {id: value, label: value}}
          displayOption="label"
          getOptionValue="id"
          multiSelect={false}
          searchable={false}
          onChange={value => {
            if (enabled && typeof value === 'string') change(value);
          }}
        />
      </div>
    ));
  const units = ['m', 'km', 'ft'].map(unit => ({id: unit, label: unit}));
  const mapHeight = elevation.source === 'map';
  return (
    <AnnotationConfigGroup
      id={`annotation-${annotation.id}-elevation`}
      label={label('elevation', 'Elevation')}
      checked={enabled}
      onToggle={enabled => onChange({elevation: enabled ? {...elevation} : undefined})}
    >
      {mapHeight
        ? row('mapHeightMeters', 'Map height (m)', name => (
            <CaptionMarginInput
              label={name}
              value={annotation.anchorPoint[2] ?? 0}
              min={-Infinity}
              step={0.001}
              precision={3}
              onChange={z =>
                onChange({
                  anchorPoint: [annotation.anchorPoint[0], annotation.anchorPoint[1], z]
                })
              }
            />
          ))
        : null}
      {select('outputUnits', 'Label units', elevation.outputUnit, units, outputUnit =>
        patch({outputUnit: outputUnit as ElevationUnit})
      )}
      {select(
        'precision',
        'Decimals',
        String(elevation.precision),
        Array.from({length: 4}, (_, i) => ({id: String(i), label: String(i)})),
        value => patch({precision: Number(value)})
      )}
      {select(
        'guide',
        'Vertical guide',
        elevation.guide,
        ['none', 'solid', 'dashed'].map(id => ({id, label: label(id, id)})),
        guide => patch({guide: guide as AnnotationElevation['guide']})
      )}
      {select(
        'marker',
        'Marker style',
        elevation.marker,
        ['none', 'dot', 'ring'].map(id => ({id, label: label(id, id)})),
        marker => patch({marker: marker as AnnotationElevation['marker']})
      )}
    </AnnotationConfigGroup>
  );
}

const StyledCoordinateError = styled.div`
  color: ${props => props.theme.errorColor};
  font-size: 10px;
  margin: -4px 0 8px;
  text-align: right;
`;

const StyledCoordinateInput = styled(StyledCaptionInput)<{$invalid: boolean}>`
  ${props => (props.$invalid ? `border-color: ${props.theme.errorColor};` : '')}
`;

const StyledCoordinatePointLabel = styled(StyledConfigLabel)`
  color: ${props => props.theme.effectPanelTextSecondary2};
  margin-bottom: 4px;
`;

type LngLatPoint = Annotation['anchorPoint'];

function CoordinateInput({
  id,
  label,
  axis,
  value,
  intl,
  onChange,
  onChangePair
}: {
  id: string;
  label: string;
  axis: CoordinateAxis;
  value: number;
  intl: IntlShape;
  onChange: (value: number) => void;
  onChangePair: (lng: number, lat: number) => void;
}) {
  const shown = formatCoordinate(value, axis);
  const [draft, setDraft] = React.useState(shown);
  // `axis` is the coordinate the message is about; a pasted pair can fail on the other one.
  const [error, setError] = React.useState<{
    code: CoordinateParseError;
    axis: CoordinateAxis;
  } | null>(null);
  // Dragging the annotation, or another input's edit, replaces what is shown here.
  React.useEffect(() => {
    setDraft(shown);
    setError(null);
  }, [shown]);
  const commit = () => {
    // An untouched field keeps the stored value, however many decimals it has.
    if (draft.trim() === shown) {
      setDraft(shown);
      setError(null);
      return;
    }
    const single = parseCoordinateValue(draft, axis);
    if (single.error === undefined) {
      setError(null);
      setDraft(formatCoordinate(single.value, axis));
      if (single.value !== value) onChange(single.value);
      return;
    }
    // A pasted pair such as `40.7128, -74.0060` sets both fields at once.
    const pair = parseCoordinatePair(draft);
    if (pair.error === undefined) {
      setError(null);
      // The pair may change only the other field, so this one won't be reset by a new value.
      setDraft(formatCoordinate(axis === 'lng' ? pair.lng : pair.lat, axis));
      onChangePair(pair.lng, pair.lat);
      return;
    }
    setError(
      single.error === 'invalid'
        ? {code: pair.error, axis: pair.axis ?? axis}
        : {code: single.error, axis}
    );
  };
  const errorId = `${id}-error`;
  const errorText =
    error?.code === 'outOfRange'
      ? intl.formatMessage(
          {
            id: `annotationManager.coordinates.outOfRange.${error.axis}`,
            defaultMessage:
              error.axis === 'lng'
                ? 'Longitude must be from -{limit} to {limit}'
                : 'Latitude must be from -{limit} to {limit}'
          },
          {limit: COORDINATE_LIMITS[error.axis]}
        )
      : error?.code === 'wrongHemisphere'
      ? intl.formatMessage({
          id: `annotationManager.coordinates.wrongHemisphere.${error.axis}`,
          defaultMessage:
            error.axis === 'lng' ? 'Use E or W for longitude' : 'Use N or S for latitude'
        })
      : error
      ? intl.formatMessage({
          id: 'annotationManager.coordinates.invalid',
          defaultMessage: 'Enter degrees, e.g. 40.7128 or 40°42\'46"N'
        })
      : null;
  return (
    <>
      <StyledConfigRow>
        <StyledConfigLabel as="label" htmlFor={id}>
          {label}
        </StyledConfigLabel>
        <StyledCoordinateInput
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          $invalid={Boolean(error)}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={event => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              setDraft(shown);
              setError(null);
            }
          }}
        />
      </StyledConfigRow>
      {errorText ? (
        <StyledCoordinateError id={errorId} role="alert">
          {errorText}
        </StyledCoordinateError>
      ) : null}
    </>
  );
}

/** Replace a point's longitude and latitude and keep its altitude. */
function withLngLat(point: LngLatPoint, lng: number, lat: number): LngLatPoint {
  return point.length === 3 ? [lng, lat, point[2]] : [lng, lat];
}

function PositionSettings({
  annotation,
  intl,
  onChange,
  onMoved
}: {
  annotation: Annotation;
  intl: IntlShape;
  onChange: (changes: Partial<Annotation>) => void;
  /** Called with the typed point after it is moved, e.g. to bring it into view. */
  onMoved?: (point: LngLatPoint) => void;
}) {
  const label = (id: string, defaultMessage: string, values?: Record<string, number>) =>
    intl.formatMessage({id: `annotationManager.coordinates.${id}`, defaultMessage}, values);
  const moveAnchor = (anchorPoint: LngLatPoint): Partial<Annotation> =>
    annotation.kind === AnnotationKind.POINT &&
    annotation.elevation?.source !== 'map' &&
    annotation.elevation?.field
      ? // A value captured from a feature no longer describes the new place, as when dragged off it.
        {anchorPoint, elevation: {...annotation.elevation, value: null}}
      : {anchorPoint};
  const points: {key: string; name?: string; point: LngLatPoint; move: (p: LngLatPoint) => void}[] =
    annotation.kind === AnnotationKind.RULER
      ? [
          {
            key: 'start',
            name: label('start', 'Start'),
            point: annotation.anchorPoint,
            move: p => onChange(moveAnchor(p))
          },
          ...(annotation.waypoints ?? []).map((point, index) => ({
            key: `waypoint-${index}`,
            name: label('waypoint', 'Point {index}', {index: index + 2}),
            point,
            move: (p: LngLatPoint) => {
              const waypoints = [...(annotation.waypoints ?? [])];
              waypoints[index] = p;
              onChange({waypoints});
            }
          })),
          {
            key: 'end',
            name: label('end', 'End'),
            point: annotation.endPoint,
            move: p => onChange({endPoint: p})
          }
        ]
      : [{key: 'anchor', point: annotation.anchorPoint, move: p => onChange(moveAnchor(p))}];
  return (
    <AnnotationConfigGroup
      id={`annotation-${annotation.id}-position`}
      label={label('position', 'Coordinates')}
    >
      {points.map(({key, name, point, move: apply}) => {
        const move = (p: LngLatPoint) => {
          apply(p);
          onMoved?.(p);
        };
        return (
          <div key={key} role={name ? 'group' : undefined} aria-label={name}>
            {name ? <StyledCoordinatePointLabel>{name}</StyledCoordinatePointLabel> : null}
            {(['lng', 'lat'] as const).map(axis => {
              const axisName =
                axis === 'lng' ? label('longitude', 'Longitude') : label('latitude', 'Latitude');
              return (
                <CoordinateInput
                  key={axis}
                  id={`annotation-${annotation.id}-${key}-${axis}`}
                  label={axisName}
                  axis={axis}
                  value={point[axis === 'lng' ? 0 : 1]}
                  intl={intl}
                  onChange={next =>
                    move(
                      axis === 'lng'
                        ? withLngLat(point, next, point[1])
                        : withLngLat(point, point[0], next)
                    )
                  }
                  onChangePair={(lng, lat) => {
                    // Re-entering the same place is not a move, and keeps e.g. a captured elevation.
                    if (wrapLongitude(lng) !== wrapLongitude(point[0]) || lat !== point[1]) {
                      move(withLngLat(point, lng, lat));
                    }
                  }}
                />
              );
            })}
          </div>
        );
      })}
    </AnnotationConfigGroup>
  );
}

function CaptionSettings({
  durationMs,
  layers = [],
  filters = [],
  annotation,
  datasets,
  intl,
  onChange
}: {
  annotation: Annotation;
  datasets: VisState['datasets'];
  layers?: VisState['layers'];
  filters?: VisState['filters'];
  durationMs: number;
  intl: IntlShape;
  onChange: (changes: Partial<Annotation>) => void;
}) {
  const label = (id: string, defaultMessage: string) =>
    intl.formatMessage({id: `annotationManager.${id}`, defaultMessage});
  const locations = [
    {id: 'geographic', label: label('geographic', 'Geographic')},
    {id: 'viewport', label: label('viewport', 'Viewport')}
  ];
  const anchors = [
    ['top-left', 'Top left'],
    ['top', 'Top'],
    ['top-right', 'Top right'],
    ['left', 'Left edge'],
    ['right', 'Right edge'],
    ['bottom-left', 'Bottom left'],
    ['bottom', 'Bottom'],
    ['bottom-right', 'Bottom right']
  ].map(([id, name]) => ({id, label: label(`anchor.${id}`, name)}));
  const datasetOptions = Object.values(datasets || {}).map(dataset => ({
    id: dataset.id,
    label: dataset.label
  }));
  const numeric = Object.values(datasets ?? {}).flatMap(table =>
    table.disableDataOperation
      ? []
      : (table.fields ?? [])
          .filter(field => field.type === 'integer' || field.type === 'real')
          .map(field => ({
            id: JSON.stringify([table.id, field.name]),
            label: `${table.label} / ${field.name}`,
            field: field.name,
            dataId: table.id
          }))
  );
  const metrics = layers.flatMap(layer =>
    (layer.getPresentationMetrics?.() ?? []).map(metric => ({
      id: JSON.stringify([layer.id, metric.id]),
      label: `${layer.config.label} / ${metric.label}`,
      layerId: layer.id,
      metric: metric.id
    }))
  );
  const ranges = getDataTimeTargets({filters}).flatMap(({filter, label, properties}) =>
    filter?.type === 'range'
      ? properties.flatMap(({name, label: bound}) =>
          name === 'rangeMin' || name === 'rangeMax'
            ? [
                {
                  id: JSON.stringify([filter.id, name]),
                  label: `${label} / ${bound}`,
                  readout: {type: 'range', filterId: filter.id, property: name} as const
                }
              ]
            : []
        )
      : []
  );
  const source = annotation.readout;
  const sources = [
    ...(ranges.length || source?.type === 'range'
      ? [{id: 'range', label: label('range', 'Filter bound')}]
      : []),
    ...(numeric.length || source?.type === 'aggregate'
      ? [{id: 'aggregate', label: label('aggregate', 'Statistic')}]
      : []),
    ...(metrics.length || source?.type === 'layer'
      ? [{id: 'layer', label: label('metric', 'Layer value')}]
      : []),
    {id: 'progress', label: label('progress', 'Progress')},
    {id: 'static', label: label('staticText', 'Static text')},
    {id: 'time', label: label('timelineDate', 'Timeline date')},
    ...(datasetOptions.length || annotation.readout?.type === 'count'
      ? [{id: 'count', label: label('filteredCount', 'Filtered count')}]
      : [])
  ];
  const selectProps = {
    displayOption: 'label',
    getOptionValue: 'id',
    multiSelect: false,
    searchable: false
  };
  function choose<T extends string>(
    key: string,
    title: string,
    value: string,
    options: readonly T[],
    patch: (id: T) => void
  ) {
    const id = `${annotation.id}-readout-${key}`;
    return (
      <StyledConfigRow>
        <StyledConfigLabel id={id}>{title}</StyledConfigLabel>
        <StyledSelect
          aria-labelledby={id}
          {...selectProps}
          options={options.map(id => ({id, label: id}))}
          selectedItems={{id: value, label: value}}
          onChange={id => {
            const selected = options.find(item => item === id);
            if (selected) patch(selected);
          }}
        />
      </StyledConfigRow>
    );
  }
  const viewport = annotation.viewport;
  const countDataId = annotation.readout?.type === 'count' ? annotation.readout.dataId : undefined;
  return (
    <>
      {annotation.kind === AnnotationKind.TEXT ? (
        <StyledConfigRow>
          <StyledConfigLabel>{label('position', 'Position')}</StyledConfigLabel>
          <StyledSelect
            {...selectProps}
            options={locations}
            selectedItems={locations[viewport ? 1 : 0]}
            onChange={value => {
              if (value === 'viewport') {
                onChange({viewport: {anchor: 'top-left', margin: [24, 24]}});
              } else if (value === 'geographic') {
                onChange({viewport: undefined});
              }
            }}
          />
        </StyledConfigRow>
      ) : null}
      {viewport ? (
        <>
          <StyledConfigRow>
            <StyledConfigLabel>{label('anchor', 'Anchor')}</StyledConfigLabel>
            <StyledSelect
              {...selectProps}
              options={anchors}
              selectedItems={anchors.find(option => option.id === viewport.anchor)}
              onChange={anchor => {
                if (typeof anchor === 'string' && anchors.some(option => option.id === anchor)) {
                  onChange({viewport: {...viewport, anchor: anchor as typeof viewport.anchor}});
                }
              }}
            />
          </StyledConfigRow>
          {(['horizontalMargin', 'verticalMargin'] as const).map((id, axis) => {
            const marginLabel = label(id, axis === 0 ? 'Horizontal margin' : 'Vertical margin');
            return (
              <StyledConfigRow key={id}>
                <StyledConfigLabel>{marginLabel}</StyledConfigLabel>
                <CaptionMarginInput
                  label={marginLabel}
                  value={viewport.margin[axis]}
                  onChange={value => {
                    const margin: [number, number] = [...viewport.margin];
                    margin[axis] = value;
                    onChange({viewport: {...viewport, margin}});
                  }}
                />
              </StyledConfigRow>
            );
          })}
        </>
      ) : null}
      {annotation.kind !== AnnotationKind.RULER || annotation.showCustomText ? (
        <>
          <StyledConfigRow>
            <StyledConfigLabel id={`${annotation.id}-readout-content`}>
              {label('content', 'Content')}
            </StyledConfigLabel>
            <StyledSelect
              aria-labelledby={`${annotation.id}-readout-content`}
              {...selectProps}
              options={sources}
              selectedItems={sources.find(
                option => option.id === (annotation.readout?.type || 'static')
              )}
              onChange={source => {
                if (source === 'aggregate' && numeric.length)
                  onChange({
                    readout: {
                      type: 'aggregate',
                      dataId: numeric[0].dataId,
                      field: numeric[0].field,
                      operation: 'sum'
                    }
                  });
                if (source === 'range' && ranges.length) onChange({readout: ranges[0].readout});
                if (source === 'layer' && metrics.length)
                  onChange({
                    readout: {type: 'layer', layerId: metrics[0].layerId, metric: metrics[0].metric}
                  });
                if (source === 'progress') onChange({readout: {type: 'progress', durationMs}});
                if (source === 'static') onChange({readout: undefined});
                if (source === 'time') onChange({readout: {type: 'time', format: 'YYYY-MM-DD'}});
                if (source === 'count' && datasetOptions.length) {
                  onChange({readout: {type: 'count', dataId: datasetOptions[0].id}});
                }
              }}
            />
          </StyledConfigRow>
          {source?.type === 'aggregate' ? (
            <>
              <StyledConfigRow>
                <StyledConfigLabel id={`${annotation.id}-readout-field`}>
                  {label('field', 'Field')}
                </StyledConfigLabel>
                <StyledSelect
                  aria-labelledby={`${annotation.id}-readout-field`}
                  {...selectProps}
                  searchable
                  options={numeric}
                  selectedItems={numeric.find(
                    o => o.field === source.field && o.dataId === source.dataId
                  )}
                  onChange={id => {
                    const field = numeric.find(o => o.id === id);
                    if (field)
                      onChange({readout: {...source, dataId: field.dataId, field: field.field}});
                  }}
                />
              </StyledConfigRow>
              {choose(
                'operation',
                label('operation', 'Operation'),
                source.operation,
                ['sum', 'average', 'min', 'max'] as const,
                operation => onChange({readout: {...source, operation}})
              )}
              {choose(
                'scope',
                label('scope', 'Scope'),
                source.scope ?? 'filtered',
                ['filtered', 'all'] as const,
                scope => onChange({readout: {...source, scope}})
              )}
              {choose(
                'format',
                label('format', 'Format'),
                source.format ?? 'number',
                ['number', 'percent', 'usd'] as const,
                format => onChange({readout: {...source, format}})
              )}
            </>
          ) : source?.type === 'range' ? (
            <StyledConfigRow>
              <StyledConfigLabel id={`${annotation.id}-readout-range`}>
                {label('range', 'Filter bound')}
              </StyledConfigLabel>
              <StyledSelect
                aria-labelledby={`${annotation.id}-readout-range`}
                {...selectProps}
                searchable
                options={ranges}
                selectedItems={ranges.find(
                  o =>
                    o.readout.filterId === source.filterId && o.readout.property === source.property
                )}
                onChange={id => {
                  const opt = ranges.find(o => o.id === id);
                  if (opt) onChange({readout: {...source, ...opt.readout}});
                }}
              />
            </StyledConfigRow>
          ) : source?.type === 'layer' ? (
            <StyledConfigRow>
              <StyledConfigLabel id={`${annotation.id}-readout-metric`}>
                {label('metric', 'Layer value')}
              </StyledConfigLabel>
              <StyledSelect
                aria-labelledby={`${annotation.id}-readout-metric`}
                {...selectProps}
                searchable
                options={metrics}
                selectedItems={metrics.find(
                  o => o.layerId === source.layerId && o.metric === source.metric
                )}
                onChange={id => {
                  const opt = metrics.find(o => o.id === id);
                  if (opt)
                    onChange({readout: {type: 'layer', layerId: opt.layerId, metric: opt.metric}});
                }}
              />
            </StyledConfigRow>
          ) : source?.type === 'progress' ? (
            <StyledConfigRow>
              <StyledConfigLabel>{label('duration', 'Duration (s)')}</StyledConfigLabel>
              <CaptionMarginInput
                label={label('duration', 'Duration (s)')}
                value={source.durationMs / 1000}
                min={0.001}
                step={0.1}
                precision={3}
                onChange={value =>
                  onChange({
                    readout: {type: 'progress', durationMs: Math.max(1, Math.round(value * 1000))}
                  })
                }
              />
            </StyledConfigRow>
          ) : null}
          {annotation.readout?.type === 'time' ? (
            <StyledConfigRow>
              <StyledConfigLabel>{label('dateFormat', 'Date format (UTC)')}</StyledConfigLabel>
              <CaptionDateFormatInput
                label={label('dateFormat', 'Date format (UTC)')}
                value={annotation.readout.format}
                onChange={format => onChange({readout: {type: 'time', format}})}
              />
            </StyledConfigRow>
          ) : source?.type === 'count' ? (
            <StyledConfigRow>
              <StyledConfigLabel>{label('dataset', 'Dataset')}</StyledConfigLabel>
              <StyledSelect
                {...selectProps}
                options={datasetOptions}
                selectedItems={datasetOptions.find(option => option.id === countDataId)}
                onChange={dataId => {
                  if (
                    typeof dataId === 'string' &&
                    datasetOptions.some(option => option.id === dataId)
                  ) {
                    onChange({readout: {...source, dataId}});
                  }
                }}
              />
            </StyledConfigRow>
          ) : null}
        </>
      ) : null}
    </>
  );
}

const StyledRulerSwitch = styled(Switch)`
  .kg-checkbox__label {
    /* The track starts in the label margin; align its right edge with the row. */
    padding-left: ${props => props.theme.switchWidth - props.theme.switchLabelMargin}px;
  }
`;

const StyledLineWidthSlider = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
  margin-left: 36px;
  height: ${props => props.theme.inputBoxHeightSmall};
  padding-left: 6px;
  box-sizing: border-box;

  &:focus-visible {
    outline: 2px solid ${props => props.theme.switchTrackBgdActive};
    outline-offset: 2px;
  }

  span.annotation-line-width-value {
    min-width: 28px;
    text-align: right;
    color: ${props => props.theme.effectPanelTextSecondary2};
    font-size: ${props => props.theme.inputFontSize};
  }
`;

const StyledColorButtonWrapper = styled.div`
  width: 100px;
  .button {
    width: 100%;
    height: ${props => props.theme.inputBoxHeightSmall};
    box-sizing: border-box;
    color: ${props => props.theme.effectPanelTextSecondary2};
    display: flex;
    justify-content: space-between;
    gap: 5px;
    border: none;
    transition: background 0.2s;
    background-color: ${props => props.theme.inputBgd};
    padding: 4px 5px 4px 10px;
    &:active {
      color: ${props => props.theme.effectPanelTextMain};
      background-color: ${props => props.theme.inputBgdHover};
    }
    &:hover {
      color: ${props => props.theme.effectPanelTextMain};
      background-color: ${props => props.theme.inputBgdHover};
    }
    &:focus-visible {
      outline: 2px solid ${props => props.theme.textColorHl};
      outline-offset: -2px;
    }
    & > svg {
      margin-right: 0;
    }
  }
`;

const StyledColorDropdown = styled.div`
  ${props => props.theme.panelDropdownScrollBar}
  background-color: ${props => props.theme.panelBackground};
  box-shadow: ${props => props.theme.panelBoxShadow};
  border-radius: ${props => props.theme.panelBorderRadius};
  overflow-y: auto;
  max-height: 500px;
  position: relative;
  z-index: 999;
  width: 220px;
`;

const InlineColorPicker: React.FC<{
  color: [number, number, number];
  onSetColor: (value: [number, number, number]) => void;
  disabled?: boolean;
  label?: string;
  /** CSS color of the swatch, when it can differ from the palette's color. */
  swatchColor?: string;
}> = ({color, onSetColor, disabled = false, label, swatchColor}) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const hexColor = React.useMemo(() => rgbToHex(color), [color]);
  const colorBlockStyle = React.useMemo(
    () => ({width: 16, height: 16, backgroundColor: swatchColor ?? hexColor, borderRadius: 2}),
    [hexColor, swatchColor]
  );
  const handleSelectColor = React.useCallback(
    (v: any) => {
      onSetColor(v);
    },
    [onSetColor]
  );

  return (
    <StyledColorButtonWrapper>
      <Button
        disabled={disabled}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen && !disabled}
        onClick={() => setIsOpen(!isOpen)}
      >
        <div style={colorBlockStyle} />
        <ArrowDownSmall />
      </Button>
      <Portaled
        top={0}
        left={0}
        isOpened={isOpen && !disabled}
        onClose={() => setIsOpen(false)}
        modalProps={{contentLabel: label}}
      >
        <StyledColorDropdown>
          <SingleColorPalette selectedColor={hexColor} onSelectColor={handleSelectColor} />
        </StyledColorDropdown>
      </Portaled>
    </StyledColorButtonWrapper>
  );
};

/**
 * Scroll `list` just enough to show `row`, unless the row's header is already fully visible.
 * Sets the list's own scroll position because `scrollIntoView` also moves its ancestors.
 */
function scrollRowIntoList(list: HTMLElement, row: HTMLElement, header: HTMLElement) {
  const listRect = list.getBoundingClientRect();
  const headerRect = header.getBoundingClientRect();
  if (headerRect.top >= listRect.top && headerRect.bottom <= listRect.bottom) return;
  const rowRect = row.getBoundingClientRect();
  const toTop = rowRect.top - listRect.top;
  // Scrolling down stops once the whole row fits, or at its top if it is taller than the list.
  list.scrollTop += toTop < 0 ? toTop : Math.min(toTop, rowRect.bottom - listRect.bottom);
}

// Types
export type AnnotationManagerState = {
  visState: VisState;
  mapState: MapState;
  visStateActions: {
    addAnnotation: ActionHandler<typeof addAnnotation>;
    removeAnnotation: ActionHandler<typeof removeAnnotation>;
    updateAnnotation: ActionHandler<typeof updateAnnotation>;
    duplicateAnnotation: ActionHandler<typeof duplicateAnnotation>;
    setSelectedAnnotation: ActionHandler<typeof setSelectedAnnotation>;
  };
  mapStateActions: {
    updateMap: ActionHandler<typeof updateMap>;
  };
};

export type AnnotationManagerProps = {
  intl: IntlShape;
} & AnnotationManagerState;

AnnotationManagerFactory.deps = [];

export default function AnnotationManagerFactory(): React.FC<any> {
  const AnnotationManager: React.FC<AnnotationManagerProps> = ({
    intl,
    visState,
    mapState,
    visStateActions,
    mapStateActions
  }) => {
    const {annotations, selectedAnnotationId} = visState;
    const listRef = useRef<HTMLDivElement>(null);
    const selectedRowRef = useRef<HTMLDivElement>(null);
    const selectedHeaderRef = useRef<HTMLDivElement>(null);
    // Depends on the id alone, so that editing the selected annotation does not scroll the list.
    useLayoutEffect(() => {
      if (listRef.current && selectedRowRef.current && selectedHeaderRef.current) {
        scrollRowIntoList(listRef.current, selectedRowRef.current, selectedHeaderRef.current);
      }
    }, [selectedAnnotationId]);
    const {getInternalViewState} = useContext(MapViewStateContext);
    const addPlacement = React.useMemo((): Pick<Annotation, 'anchorPoint' | 'mapIndex'> | null => {
      const camera =
        getCameraSnapshot(getInternalViewState(0)) ??
        (mapState.isSplit && !mapState.isViewportSynced
          ? {...mapState, ...mapState.splitMapViewports?.[0]}
          : mapState);
      if (mapState.isSplit && mapState.mapSplitMode === MapSplitMode.SWIPE_COMPARE) {
        if (!(mapState.width > 0 && mapState.height > 0)) return null;
        const viewport = getViewportFromMapState({...mapState, ...camera}) as MapViewport;
        const percentage = mapState.swipeComparePercentage ?? 50;
        for (const mapIndex of [0, 1]) {
          const anchorPoint = getSwipeAnnotationAnchor(viewport, mapIndex, percentage);
          if (anchorPoint) return {anchorPoint, mapIndex};
        }
        return null;
      }
      return {
        anchorPoint: [camera.longitude, camera.latitude],
        ...(mapState.isSplit && {mapIndex: 0})
      };
    }, [mapState, getInternalViewState]);

    const durationMs = getAnimationExportDuration(visState) || 20000;

    // Fly to a typed position that is off screen or near the edge of its map pane.
    const revealPoint = useCallback(
      (annotation: Annotation, point: Annotation['anchorPoint']) => {
        if (!mapStateActions?.updateMap || !(mapState.width > 0 && mapState.height > 0)) return;
        const separatePanes = mapState.isSplit && !mapState.isViewportSynced;
        const pane = separatePanes ? annotation.mapIndex ?? 0 : 0;
        const paneState = separatePanes
          ? {...mapState, ...mapState.splitMapViewports?.[pane]}
          : mapState;
        const camera =
          getCameraSnapshot(getInternalViewState(pane)) ?? getCameraSnapshot(paneState);
        if (!camera) return;
        const viewport = getViewportFromMapState({...paneState, ...camera}) as MapViewport;
        if (isPointNearViewCenter(point, viewport, Boolean(mapState.globe?.enabled))) return;
        const reduceMotion =
          typeof window !== 'undefined' &&
          Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
        mapStateActions.updateMap(
          cameraTransition(
            {...camera, longitude: point[0], latitude: point[1]},
            mapState,
            reduceMotion ? 0 : ANNOTATION_REVEAL_DURATION
          ),
          pane
        );
      },
      [mapState, mapStateActions, getInternalViewState]
    );

    const handleAddAnnotation = () => {
      if (addPlacement) visStateActions.addAnnotation(addPlacement);
    };

    const handleSelectAnnotation = useCallback(
      (id: string) => {
        visStateActions.setSelectedAnnotation(id === selectedAnnotationId ? null : id, false);
      },
      [visStateActions, selectedAnnotationId]
    );

    const handleRemoveAnnotation = useCallback(
      (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        visStateActions.removeAnnotation(id);
      },
      [visStateActions]
    );

    const handleDuplicateAnnotation = useCallback(
      (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        visStateActions.duplicateAnnotation(id);
      },
      [visStateActions]
    );

    const handleToggleVisibility = useCallback(
      (e: React.MouseEvent, annotation: Annotation) => {
        e.stopPropagation();
        visStateActions.updateAnnotation(annotation.id, {isVisible: !annotation.isVisible});
      },
      [visStateActions]
    );

    const handleChangeKind = useCallback(
      (id: string, kind: AnnotationKind) => {
        visStateActions.updateAnnotation(id, {kind});
      },
      [visStateActions]
    );

    const handleChangeLineWidth = useCallback(
      (id: string, lineWidth: number) => {
        visStateActions.updateAnnotation(id, {lineWidth});
      },
      [visStateActions]
    );

    const handleLineWidthKeyDown = useCallback(
      (event: React.KeyboardEvent, annotation: Annotation) => {
        const widths: Record<string, number> = {
          ArrowLeft: annotation.lineWidth - 1,
          ArrowDown: annotation.lineWidth - 1,
          ArrowRight: annotation.lineWidth + 1,
          ArrowUp: annotation.lineWidth + 1,
          Home: MIN_LINE_WIDTH,
          End: MAX_LINE_WIDTH
        };
        const width = widths[event.key];
        if (!Number.isFinite(width)) return;
        event.preventDefault();
        event.stopPropagation();
        const lineWidth = Math.min(MAX_LINE_WIDTH, Math.max(MIN_LINE_WIDTH, Math.round(width)));
        if (lineWidth !== annotation.lineWidth) {
          handleChangeLineWidth(annotation.id, lineWidth);
        }
      },
      [handleChangeLineWidth]
    );

    const handleChangeLineColor = useCallback(
      (id: string, rgb: [number, number, number]) => {
        const lineColor = rgbToHex(rgb);
        visStateActions.updateAnnotation(id, {lineColor});
      },
      [visStateActions]
    );

    const handleToggleRulerText = useCallback(
      (id: string, property: 'showCustomText' | 'showDistance', checked: boolean) => {
        visStateActions.updateAnnotation(id, {[property]: checked});
      },
      [visStateActions]
    );

    const handleChangeTextPlacement = useCallback(
      (
        annotation: Annotation,
        next: {
          textSide?: AnnotationTextSide;
          textVerticalPosition?: AnnotationTextVerticalPosition;
        }
      ) => {
        const current = getTextPlacement(annotation);
        const textSide = next.textSide ?? current.side;
        const textVerticalPosition = next.textVerticalPosition ?? current.vertical;
        visStateActions.updateAnnotation(annotation.id, {
          textSide,
          textVerticalPosition,
          ...(isAnnotationWithArm(annotation)
            ? {angle: angleForTextPlacement(textSide, textVerticalPosition)}
            : {})
        });
      },
      [visStateActions]
    );

    return (
      <StyledAnnotationPanelContainer className="annotation-manager">
        <StyledAnnotationPanel>
          <StyledAnnotationPanelHeader>
            <StyledPanelHeaderRow>
              <StyledPanelTitle>
                {intl.formatMessage({id: 'annotationManager.title', defaultMessage: 'Annotations'})}
              </StyledPanelTitle>
              <StyledAddButton type="button" disabled={!addPlacement} onClick={handleAddAnnotation}>
                <StyledAddIcon />
                {intl.formatMessage({id: 'annotationManager.addAnnotation', defaultMessage: 'Add'})}
              </StyledAddButton>
            </StyledPanelHeaderRow>
          </StyledAnnotationPanelHeader>
          <StyledAnnotationPanelContent ref={listRef}>
            {annotations.map(annotation => {
              const isSelected = annotation.id === selectedAnnotationId;
              const textPlacement = getTextPlacement(annotation);
              return (
                <StyledAnnotationItemWrapper
                  key={annotation.id}
                  ref={isSelected ? selectedRowRef : undefined}
                >
                  <StyledAnnotationItemHeader
                    ref={isSelected ? selectedHeaderRef : undefined}
                    $active={isSelected}
                    onClick={() => handleSelectAnnotation(annotation.id)}
                  >
                    <HeaderLabelSection>
                      <StyledAnnotationLabel>{annotation.label}</StyledAnnotationLabel>
                      <StyledAnnotationKind>{annotation.kind}</StyledAnnotationKind>
                    </HeaderLabelSection>

                    <HeaderActionSection className="annotation-panel__header__actions">
                      <StyledPanelHeaderHiddenActions $isConfigActive={isSelected}>
                        <HeaderActionWrapper
                          $hoverColor="negative"
                          data-tip
                          data-for={`remove-annotation_${annotation.id}`}
                          onClick={e => handleRemoveAnnotation(e, annotation.id)}
                        >
                          <Trash height="16px" />
                        </HeaderActionWrapper>
                        <Tooltip
                          id={`remove-annotation_${annotation.id}`}
                          effect="solid"
                          delayShow={500}
                          type="error"
                        >
                          <span>
                            <FormattedMessage id="tooltip.removeAnnotation" />
                          </span>
                        </Tooltip>

                        <HeaderActionWrapper
                          data-tip
                          data-for={`duplicate-annotation_${annotation.id}`}
                          onClick={e => handleDuplicateAnnotation(e, annotation.id)}
                        >
                          <Copy height="16px" />
                        </HeaderActionWrapper>
                        <Tooltip
                          id={`duplicate-annotation_${annotation.id}`}
                          effect="solid"
                          delayShow={500}
                        >
                          <span>
                            <FormattedMessage id="tooltip.duplicateAnnotation" />
                          </span>
                        </Tooltip>
                      </StyledPanelHeaderHiddenActions>

                      <HeaderActionWrapper
                        data-tip
                        data-for={`visibility-annotation_${annotation.id}`}
                        onClick={e => handleToggleVisibility(e, annotation)}
                      >
                        {annotation.isVisible ? (
                          <EyeSeen height="16px" />
                        ) : (
                          <EyeUnseen height="16px" />
                        )}
                      </HeaderActionWrapper>
                      <Tooltip
                        id={`visibility-annotation_${annotation.id}`}
                        effect="solid"
                        delayShow={500}
                      >
                        <span>
                          <FormattedMessage
                            id={
                              annotation.isVisible
                                ? 'tooltip.hideAnnotation'
                                : 'tooltip.showAnnotation'
                            }
                          />
                        </span>
                      </Tooltip>

                      <HeaderActionWrapper
                        $active={isSelected}
                        className={classnames('annotation__enable-config', {
                          'is-open': isSelected
                        })}
                        data-tip
                        data-for={`config-annotation_${annotation.id}`}
                        onClick={() => handleSelectAnnotation(annotation.id)}
                      >
                        <ArrowDown height="16px" />
                      </HeaderActionWrapper>
                      <Tooltip
                        id={`config-annotation_${annotation.id}`}
                        effect="solid"
                        delayShow={500}
                      >
                        <span>
                          <FormattedMessage id="tooltip.annotationSettings" />
                        </span>
                      </Tooltip>
                    </HeaderActionSection>
                  </StyledAnnotationItemHeader>

                  {isSelected ? (
                    <StyledConfigSection>
                      <StyledAnnotationTypeGroup
                        role="group"
                        aria-label={intl.formatMessage({
                          id: 'annotationManager.type',
                          defaultMessage: 'Type'
                        })}
                      >
                        {ANNOTATION_KINDS.map(({id, label}) => {
                          const Icon = ANNOTATION_ICONS[id];
                          return (
                            <TippyTooltip
                              key={id}
                              placement="top"
                              delay={[500, 0]}
                              render={() => <span role="tooltip">{label}</span>}
                            >
                              <StyledAnnotationTypeButton
                                type="button"
                                aria-label={label}
                                aria-pressed={annotation.kind === id}
                                $active={annotation.kind === id}
                                onClick={() => handleChangeKind(annotation.id, id)}
                              >
                                <Icon height="20px" aria-hidden="true" focusable="false" />
                              </StyledAnnotationTypeButton>
                            </TippyTooltip>
                          );
                        })}
                      </StyledAnnotationTypeGroup>
                      {mapState.isSplit && (
                        <MapPaneSelect
                          intl={intl}
                          value={
                            annotation.showOnBothMaps
                              ? 'both'
                              : annotation.mapIndex === 1
                              ? 'right'
                              : 'left'
                          }
                          onChange={pane =>
                            visStateActions.updateAnnotation(annotation.id, {
                              mapIndex: pane === 'right' ? 1 : 0,
                              ...(pane === 'both' && {showOnBothMaps: true})
                            })
                          }
                        />
                      )}
                      {annotation.kind === AnnotationKind.TEXT ? (
                        <CaptionSettings
                          layers={visState.layers}
                          filters={visState.filters}
                          durationMs={durationMs}
                          annotation={annotation}
                          datasets={visState.datasets}
                          intl={intl}
                          onChange={changes =>
                            visStateActions.updateAnnotation(annotation.id, changes)
                          }
                        />
                      ) : null}
                      {annotation.kind !== AnnotationKind.TEXT ? (
                        <>
                          <StyledConfigRow>
                            <StyledConfigLabel>
                              {intl.formatMessage({
                                id: 'annotationManager.lineWidth',
                                defaultMessage: 'Line Width'
                              })}
                            </StyledConfigLabel>
                            <StyledLineWidthSlider
                              role="slider"
                              tabIndex={0}
                              aria-label={intl.formatMessage({
                                id: 'annotationManager.lineWidth',
                                defaultMessage: 'Line Width'
                              })}
                              aria-valuemin={MIN_LINE_WIDTH}
                              aria-valuemax={MAX_LINE_WIDTH}
                              aria-valuenow={annotation.lineWidth}
                              aria-valuetext={`${annotation.lineWidth}px`}
                              onKeyDown={event => handleLineWidthKeyDown(event, annotation)}
                            >
                              <Slider
                                minValue={MIN_LINE_WIDTH}
                                maxValue={MAX_LINE_WIDTH}
                                value0={MIN_LINE_WIDTH}
                                value1={annotation.lineWidth}
                                step={1}
                                isRanged={false}
                                onSlider1Change={width =>
                                  handleChangeLineWidth(annotation.id, width)
                                }
                              />
                              <span className="annotation-line-width-value">
                                {annotation.lineWidth}px
                              </span>
                            </StyledLineWidthSlider>
                          </StyledConfigRow>
                          <StyledConfigRow>
                            <StyledConfigLabel>
                              {intl.formatMessage({
                                id: 'annotationManager.color',
                                defaultMessage: 'Color'
                              })}
                            </StyledConfigLabel>
                            <InlineColorPicker
                              label={intl.formatMessage({
                                id: 'annotationManager.color',
                                defaultMessage: 'Color'
                              })}
                              color={hexToRgb(annotation.lineColor)}
                              onSetColor={rgb => handleChangeLineColor(annotation.id, rgb)}
                            />
                          </StyledConfigRow>
                        </>
                      ) : null}
                      <TextColorSettings
                        annotation={annotation}
                        intl={intl}
                        onChange={changes =>
                          visStateActions.updateAnnotation(annotation.id, changes)
                        }
                      />
                      {annotation.kind === AnnotationKind.RULER ? (
                        <>
                          <StyledConfigRow>
                            <StyledConfigLabel
                              as="label"
                              htmlFor={`annotation-${annotation.id}-show-custom-text`}
                            >
                              {intl.formatMessage({
                                id: 'annotationManager.customText',
                                defaultMessage: 'Custom Text'
                              })}
                            </StyledConfigLabel>
                            <StyledRulerSwitch
                              id={`annotation-${annotation.id}-show-custom-text`}
                              checked={annotation.showCustomText}
                              onChange={event =>
                                handleToggleRulerText(
                                  annotation.id,
                                  'showCustomText',
                                  event.target.checked
                                )
                              }
                            />
                          </StyledConfigRow>
                          <StyledConfigRow>
                            <StyledConfigLabel
                              as="label"
                              htmlFor={`annotation-${annotation.id}-show-distance`}
                            >
                              {intl.formatMessage({
                                id: 'annotationManager.distance',
                                defaultMessage: 'Distance'
                              })}
                            </StyledConfigLabel>
                            <StyledRulerSwitch
                              id={`annotation-${annotation.id}-show-distance`}
                              checked={annotation.showDistance}
                              onChange={event =>
                                handleToggleRulerText(
                                  annotation.id,
                                  'showDistance',
                                  event.target.checked
                                )
                              }
                            />
                          </StyledConfigRow>
                          <RulerSettings
                            annotation={annotation}
                            intl={intl}
                            onChange={changes =>
                              visStateActions.updateAnnotation(annotation.id, changes)
                            }
                          />
                        </>
                      ) : annotation.kind === AnnotationKind.TEXT && annotation.viewport ? null : (
                        <>
                          <StyledConfigRow>
                            <StyledConfigLabel>
                              {intl.formatMessage({
                                id: 'annotationManager.textSide',
                                defaultMessage: 'Text Side'
                              })}
                            </StyledConfigLabel>
                            <StyledSelect
                              selectedItems={ANNOTATION_TEXT_SIDES.find(
                                s => s.id === textPlacement.side
                              )}
                              options={ANNOTATION_TEXT_SIDES}
                              displayOption="label"
                              getOptionValue="id"
                              multiSelect={false}
                              searchable={false}
                              onChange={side => {
                                if (side == null) return;
                                handleChangeTextPlacement(annotation, {
                                  textSide: side as AnnotationTextSide
                                });
                              }}
                            />
                          </StyledConfigRow>
                          <StyledConfigRow>
                            <StyledConfigLabel>
                              {intl.formatMessage({
                                id: 'annotationManager.textPlacement',
                                defaultMessage: 'Placement'
                              })}
                            </StyledConfigLabel>
                            <StyledSelect
                              selectedItems={ANNOTATION_TEXT_VERTICAL_POSITIONS.find(
                                p => p.id === textPlacement.vertical
                              )}
                              options={ANNOTATION_TEXT_VERTICAL_POSITIONS}
                              displayOption="label"
                              getOptionValue="id"
                              multiSelect={false}
                              searchable={false}
                              onChange={position => {
                                if (position == null) return;
                                handleChangeTextPlacement(annotation, {
                                  textVerticalPosition: position as AnnotationTextVerticalPosition
                                });
                              }}
                            />
                          </StyledConfigRow>
                        </>
                      )}
                      {annotation.kind !== AnnotationKind.TEXT ? (
                        <CaptionSettings
                          layers={visState.layers}
                          filters={visState.filters}
                          durationMs={durationMs}
                          annotation={annotation}
                          datasets={visState.datasets}
                          intl={intl}
                          onChange={changes =>
                            visStateActions.updateAnnotation(annotation.id, changes)
                          }
                        />
                      ) : null}
                      {/* A viewport-pinned caption has a screen position, not map coordinates. */}
                      {annotation.kind === AnnotationKind.TEXT && annotation.viewport ? null : (
                        <PositionSettings
                          annotation={annotation}
                          intl={intl}
                          onMoved={point => revealPoint(annotation, point)}
                          onChange={changes =>
                            visStateActions.updateAnnotation(annotation.id, changes)
                          }
                        />
                      )}
                      <AnnotationBackgroundSettings
                        annotation={annotation}
                        intl={intl}
                        onChange={changes =>
                          visStateActions.updateAnnotation(annotation.id, changes)
                        }
                      />
                      {annotation.kind === AnnotationKind.POINT ? (
                        <ElevationSettings
                          annotation={annotation}
                          intl={intl}
                          onChange={changes =>
                            visStateActions.updateAnnotation(annotation.id, changes)
                          }
                        />
                      ) : null}
                    </StyledConfigSection>
                  ) : null}
                </StyledAnnotationItemWrapper>
              );
            })}
          </StyledAnnotationPanelContent>
        </StyledAnnotationPanel>
      </StyledAnnotationPanelContainer>
    );
  };

  return withState([visStateLens, mapStateLens], state => state, {
    visStateActions: {
      addAnnotation,
      removeAnnotation,
      updateAnnotation,
      duplicateAnnotation,
      setSelectedAnnotation
    },
    mapStateActions: {updateMap}
  })(injectIntl(AnnotationManager)) as React.FC<any>;
}
