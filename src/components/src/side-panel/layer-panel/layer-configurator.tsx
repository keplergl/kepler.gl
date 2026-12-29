// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/* eslint-disable complexity */
import {FormattedMessage} from '@kepler.gl/localization';
import React, {Component, useCallback, useEffect, useRef, useState} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {createSelector} from 'reselect';

import ItemSelector from '../../common/item-selector/item-selector';
import FieldSelectorFactory from '../../common/field-selector';
import InfoHelperFactory from '../../common/info-helper';
import TippyTooltip from '../../common/tippy-tooltip';
import Switch from '../../common/switch';
import {getInertAttribute} from '../../common/inert-attribute';
import {
  Button,
  ButtonGroup,
  Input,
  InputLight,
  PanelLabel,
  PanelLabelWrapper,
  SidePanelSection
} from '../../common/styled-components';

import SourceDataSelectorFactory from '../common/source-data-selector';
import AggrScaleSelectorFactory from './aggr-scale-selector';
import ChannelByValueSelectorFactory from './channel-by-value-selector';
import HowToButton from './how-to-button';
import {
  ArcLayerColorSelectorFactory,
  LayerColorRangeSelectorFactory,
  LayerColorSelectorFactory
} from './layer-color-selector';
import LayerColumnModeConfigFactory from './layer-column-mode-config';
import LayerConfigGroupFactory, {ConfigGroupCollapsibleContent} from './layer-config-group';
import LayerErrorMessage from './layer-error-message';
import LayerTypeSelectorFactory from './layer-type-selector';
import TextLabelPanelFactory from './text-label-panel';
import VisConfigSliderFactory from './vis-config-slider';
import RangeSliderFactory from '../../common/range-slider';
import VisConfigSwitchFactory from './vis-config-switch';
import ScenegraphModelSelectorFactory, {
  SCENEGRAPH_3D_MODEL_OPTIONS
} from './scenegraph-model-selector';

import RasterTileLayerConfiguratorFactory from './raster-tile-layer-configurator';
import VectorTileLayerConfiguratorFactory from './vector-tile-layer-configurator';
import LayerApiKeyInput from './layer-api-key-input';
import {FillPatternByValueEditor} from './fill-pattern-by-value-editor';
import {ModelByValueEditor} from './model-by-value-editor';
import ZarrAxisSelector from './zarr-axis-selector';
import DonutLayerConfiguratorFactory from './donut-layer-configurator';

import {ActionHandler, toggleModal, updateDatasetProps} from '@kepler.gl/actions';
import {
  AGGREGATION_TYPE_OPTIONS,
  ALL_FIELD_TYPES,
  LAYER_TYPES,
  BitmapDatasetMetadata,
  Tile3DDatasetMetadata
} from '@kepler.gl/constants';
import {
  AggregationLayer,
  BitmapOverlayLayer,
  Layer,
  LayerBaseConfig,
  VisualChannel,
  COLUMN_MODE_GEOJSON,
  createPointCountLabelField
} from '@kepler.gl/layers';

import {
  matchDatasetType,
  Datasets,
  getZarrAxisDimensions,
  isExplicitZarrAxis,
  formatZarrCoordinate
} from '@kepler.gl/table';
import {ColorUI, Field, LayerVisConfig, MapState, NestedPartial} from '@kepler.gl/types';
import {
  capitalizeFirstLetter,
  clamp,
  colorMaybeToRGB,
  getApplicationConfig,
  getBitmapBoundsFromMapState,
  getNumericStepSize
} from '@kepler.gl/utils';

const FLOW_RENDERING_MODE_LABELS: Record<string, string> = {
  straight: 'Straight',
  curved: 'Curved',
  'animated-straight': 'Animated'
};

const TARGET_ARROW_SHAPE_LABELS: Record<string, string> = {
  triangle: 'Triangle',
  chevron: 'Chevron',
  stealth: 'Stealth'
};

function PulseDurationInput({
  id,
  durationMs,
  onChange
}: {
  id: string;
  durationMs: number;
  onChange: (durationMs: number) => void;
}) {
  const [draft, setDraft] = useState(String(durationMs / 1000));
  useEffect(() => setDraft(String(durationMs / 1000)), [durationMs, id]);

  const commit = () => {
    const value = Number(draft) * 1000;
    if (Number.isFinite(value) && value > 0) {
      setDraft(String(value / 1000));
      if (value !== durationMs) onChange(value);
    } else {
      setDraft(String(durationMs / 1000));
    }
  };

  return (
    <Input
      id={id}
      type="number"
      min={0.001}
      step="any"
      value={draft}
      onChange={event => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

export type LayerConfiguratorProps = {
  layer: Layer;
  datasets: Datasets;
  layerTypeOptions: {
    id: string;
    label: string;
    icon: React.ElementType;
    requireData: boolean;
  }[];
  openModal: ActionHandler<typeof toggleModal>;
  updateLayerConfig: (newConfig: Partial<LayerBaseConfig>) => void;
  updateLayerType: (newType: string) => void;
  updateLayerVisConfig: (newVisConfig: Partial<LayerVisConfig>) => void;
  updateLayerVisualChannelConfig: (
    newConfig: Partial<LayerBaseConfig>,
    channel: string,
    newVisConfig?: Partial<LayerVisConfig>
  ) => void;
  updateLayerColorUI: (prop: string, newConfig: NestedPartial<ColorUI>) => void;
  updateLayerTextLabel: (idx: number | 'all', prop: string, value: any) => void;
  updateDatasetProps?: ActionHandler<typeof updateDatasetProps>;
  disableTypeSelect?: boolean;
  /** Current map view, used to place a bitmap layer in view */
  mapState?: MapState;
};

type AggregationSelectorProps = {
  channel: VisualChannel;
  layer: AggregationLayer;
  onChange: (
    val: Record<
      string,
      string | number | boolean | object | readonly (string | number | boolean | object)[] | null
    >,
    key: string
  ) => void;
};

const StyledLayerConfigurator = styled.div.attrs({
  className: 'layer-panel__config'
})`
  position: relative;
  margin-top: ${props => props.theme.layerConfiguratorMargin};
  padding: ${props => props.theme.layerConfiguratorPadding};
  border-left: ${props => props.theme.layerConfiguratorBorder} dashed
    ${props => props.theme.layerConfiguratorBorderColor};
`;

// Sits between config groups, outside a disabled group, so it stays readable.
const StyledConfigGroupHint = styled.div`
  color: ${props => props.theme.subtextColor};
  font-size: 11px;
  line-height: 1.4;
  padding-left: ${props => props.theme.layerConfigGroupPaddingLeft}px;
  margin-top: -${props => props.theme.layerConfigGroupMarginBottom / 2}px;
  margin-bottom: ${props => props.theme.layerConfigGroupMarginBottom}px;
`;

const StyledLayerVisualConfigurator = styled.div.attrs({
  className: 'layer-panel__config__visualC-config'
})`
  margin-top: 12px;

  .bitmap-bounds-sliders .kg-range-slider__input {
    width: 80px;
  }

  .contour-range-values {
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    color: ${props => props.theme.textColor};
    font-size: ${props => props.theme.sliderInputFontSize};
  }
`;

const ContourOutlineColorRow = styled(SidePanelSection)`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: minmax(${props => props.theme.inputBoxHeight}, auto);
  align-items: center;
  column-gap: 8px;

  > .side-panel-section,
  > .side-panel-section > .color-selector {
    display: contents;
  }

  .color-selector__dropdown {
    grid-column: 1 / -1;
  }
`;

// Keep keyboard behavior scoped to the optional point effects.
const PointVisualControls = styled(ConfigGroupCollapsibleContent)`
  .layer-config-group.collapsed & {
    visibility: hidden;
  }
`;

const PointEffectControls = styled.fieldset`
  border: 0;
  margin: 0;
  padding: 0;
  min-width: 0;

  legend {
    width: 100%;
    padding: 0;
  }

  &:disabled > :not(legend) {
    opacity: 0.3;
    pointer-events: none;
  }
`;

const BitmapDropZone = styled.div<{$isDragging: boolean}>`
  border: 2px dashed
    ${props => (props.$isDragging ? props.theme.activeColor : props.theme.borderColor)};
  border-radius: 4px;
  padding: 12px;
  text-align: center;
  cursor: pointer;
  color: ${props => props.theme.textColorHl};
  font-size: 11px;
  transition: border-color 0.2s;
  margin-top: 8px;

  &:hover {
    border-color: ${props => props.theme.activeColor};
  }
`;

const BitmapDropZoneWrapper = styled.div`
  position: relative;
`;

const BitmapClearButton = styled.button`
  position: absolute;
  top: 2px;
  right: 2px;
  background: ${props => props.theme.panelBackground};
  border: 2px solid ${props => props.theme.borderColor};
  border-radius: 50%;
  color: ${props => props.theme.textColorHl};
  cursor: pointer;
  font-size: 10px;
  line-height: 1;
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  z-index: 1;

  &:hover {
    border-color: ${props => props.theme.activeColor};
  }
`;

const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/tiff'];
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

type BitmapImageSourceProps = {
  dataset: any;
  onChange: (v: Record<string, any>) => void;
};

const BitmapImageSourceSection: React.FC<BitmapImageSourceProps> = ({dataset, onChange}) => {
  const metadata = (dataset?.metadata || {}) as BitmapDatasetMetadata;
  const [url, setUrl] = useState(metadata.isDataUri ? '' : metadata.imageUrl || '');
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateImage = useCallback(
    (imageUrl: string, isDataUri: boolean) => {
      if (dataset?.metadata) {
        (dataset.metadata as BitmapDatasetMetadata).imageUrl = imageUrl;
        (dataset.metadata as BitmapDatasetMetadata).isDataUri = isDataUri;
      }
      // Force a layer re-render by bumping a no-op visConfig change
      onChange({_imageTs: Date.now()});
    },
    [dataset, onChange]
  );

  const onUrlChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setUrl(e.target.value);
    setError(null);
  }, []);

  const onUrlBlur = useCallback(() => {
    const current = dataset?.metadata as BitmapDatasetMetadata | undefined;
    // An emptied field clears the previous URL, but never a loaded local file.
    if (url || (current?.imageUrl && !current.isDataUri)) {
      updateImage(url, false);
    }
  }, [url, dataset, updateImage]);

  const handleFile = useCallback(
    (file: File) => {
      if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
        setError('Unsupported format. Use PNG, JPEG, GIF, WebP, or TIFF.');
        return;
      }
      if (file.size > MAX_IMAGE_SIZE) {
        setError('Image too large (max 10MB).');
        return;
      }
      setError(null);
      const reader = new FileReader();
      reader.onload = () => {
        const dataUri = reader.result as string;
        setUrl('');
        updateImage(dataUri, true);
      };
      reader.onerror = () => setError('Failed to read file.');
      reader.readAsDataURL(file);
    },
    [updateImage]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) handleFile(files[0]);
    },
    [handleFile]
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const onDragLeave = useCallback(() => setIsDragging(false), []);

  const onDropZoneClick = useCallback(() => fileInputRef.current?.click(), []);

  const onFileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) handleFile(files[0]);
      // Browsers fire no change event when the input already holds the selected file.
      e.target.value = '';
    },
    [handleFile]
  );

  const isCurrentDataUri = metadata.isDataUri;

  const onClearLocal = useCallback(() => {
    if (dataset?.metadata) {
      (dataset.metadata as BitmapDatasetMetadata).imageUrl = '';
      (dataset.metadata as BitmapDatasetMetadata).isDataUri = false;
    }
    setUrl('');
    setError(null);
    onChange({_imageTs: Date.now()});
  }, [dataset, onChange]);

  return (
    <div>
      <PanelLabel>
        <FormattedMessage id="layerVisConfigs.imageUrl" />
      </PanelLabel>
      <InputLight
        type="text"
        placeholder="Image URL (PNG, JPEG, etc.)"
        value={url}
        onChange={onUrlChange}
        onBlur={onUrlBlur}
        disabled={isCurrentDataUri}
      />
      <BitmapDropZoneWrapper>
        {isCurrentDataUri && (
          <TippyTooltip
            placement="top"
            delay={[500, 0]}
            render={() => <span role="tooltip">Clear image</span>}
          >
            <BitmapClearButton onClick={onClearLocal} aria-label="Clear image">
              ✕
            </BitmapClearButton>
          </TippyTooltip>
        )}
        <BitmapDropZone
          $isDragging={isDragging}
          onDrop={onDrop}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onClick={onDropZoneClick}
        >
          {isCurrentDataUri
            ? 'Local image loaded. Drop another to replace.'
            : 'Drop image here or click to select'}
        </BitmapDropZone>
      </BitmapDropZoneWrapper>
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES.join(',')}
        style={{display: 'none'}}
        onChange={onFileInputChange}
      />
      {error && <div style={{color: '#ff5a5a', fontSize: '11px', marginTop: '4px'}}>{error}</div>}
    </div>
  );
};

const AlignModeContainer = styled.div`
  padding: 8px 0;
  font-size: 11px;
  color: ${props => props.theme.textColor};
`;

const AlignModeStatus = styled.div<{$highlight?: boolean}>`
  padding: 6px 8px;
  border-radius: 4px;
  background: ${props => (props.$highlight ? props.theme.panelBackgroundHover : 'transparent')};
  margin-bottom: 6px;
  line-height: 1.4;
`;

const AlignModeResetButton = styled.button`
  background: ${props => props.theme.secondaryBtnBgd};
  color: ${props => props.theme.secondaryBtnColor};
  border: 1px solid ${props => props.theme.secondaryBtnBgd};
  border-radius: 4px;
  padding: 4px 10px;
  font-size: 11px;
  cursor: pointer;
  margin-top: 4px;
  &:hover {
    background: ${props => props.theme.secondaryBtnBgdHover};
  }
`;

const BitmapActionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const AlignPointCount = styled.span`
  font-weight: 600;
  color: ${props => props.theme.activeColor};
`;

type BitmapAlignModeUIProps = {
  layer: any;
  onChange: (v: Record<string, any>) => void;
};

const BitmapAlignModeUI: React.FC<BitmapAlignModeUIProps> = ({layer, onChange}) => {
  const pointCount = layer.alignControlPoints?.length || 0;
  const waitingForMap = layer.alignWaitingForMap;

  const onReset = useCallback(() => {
    layer.resetAlignControlPoints();
    onChange({_alignTs: Date.now()});
  }, [layer, onChange]);

  return (
    <AlignModeContainer>
      {waitingForMap ? (
        <AlignModeStatus $highlight>
          Now click the <strong>same point on the map</strong> (where it should be).
        </AlignModeStatus>
      ) : (
        <AlignModeStatus $highlight>
          Click a <strong>recognizable point on the image</strong>.
        </AlignModeStatus>
      )}
      <div style={{marginTop: '4px'}}>
        <AlignPointCount>{pointCount}</AlignPointCount> point pair{pointCount !== 1 ? 's' : ''} set
        {pointCount >= 2 && ' — bounds auto-updated'}
      </div>
      {pointCount > 0 && (
        <AlignModeResetButton onClick={onReset}>Reset Points</AlignModeResetButton>
      )}
    </AlignModeContainer>
  );
};

// The bitmap layer allows one map editing mode at a time.
const BITMAP_EDIT_MODES = [
  {id: 'off', label: 'layerVisConfigs.bitmapEditOff'},
  {id: 'editBounds', label: 'layerVisConfigs.bitmapEditMove'},
  {id: 'editWarp', label: 'layerVisConfigs.bitmapEditWarp'},
  {id: 'alignMode', label: 'layerVisConfigs.bitmapEditAlign'}
] as const;

type BitmapEditMode = (typeof BITMAP_EDIT_MODES)[number]['id'];

const BitmapEditModeButtons = styled(ButtonGroup)`
  .button {
    flex: 1;
    justify-content: center;
    padding: 7px 3px;
    color: ${props => props.theme.textColor};
    border-radius: 0;
    border-bottom: 2px solid ${props => props.theme.panelBorderColor};
  }
  .button[aria-pressed='true'] {
    color: ${props => props.theme.textColorHl};
    border-bottom-color: ${props => props.theme.activeColor};
  }
`;

const BitmapEditModeSelector: React.FC<{
  layer: BitmapOverlayLayer;
  onChange: (v: Record<string, any>) => void;
}> = ({layer, onChange}) => {
  const {visConfig} = layer.config;
  const active: BitmapEditMode =
    BITMAP_EDIT_MODES.find(({id}) => id !== 'off' && visConfig[id])?.id ?? 'off';
  const intl = useIntl();
  return (
    <SidePanelSection>
      <BitmapEditModeButtons
        role="group"
        aria-label={intl.formatMessage({id: 'layerVisConfigs.bitmapEditMode'})}
      >
        {BITMAP_EDIT_MODES.map(({id, label}) => (
          <Button
            key={id}
            link
            small
            type="button"
            aria-pressed={active === id}
            onClick={() =>
              onChange({
                editBounds: id === 'editBounds',
                alignMode: id === 'alignMode',
                editWarp: id === 'editWarp'
              })
            }
          >
            <FormattedMessage id={label} />
          </Button>
        ))}
      </BitmapEditModeButtons>
    </SidePanelSection>
  );
};

// One zoom level in, the view spans half the width and height around the same center.
const HALF_VIEW_ZOOM_OFFSET = 1;

// Place the image in the current map view, keeping its aspect ratio once its size is known.
const BitmapFitToViewButton: React.FC<{
  imageUrl?: string;
  mapState?: MapState;
  onChange: (v: Record<string, any>) => void;
}> = ({imageUrl, mapState, onChange}) => {
  const imageRef = useRef<HTMLImageElement | null>(null);
  const cancel = useCallback(() => {
    if (imageRef.current) {
      imageRef.current.onload = null;
      imageRef.current.onerror = null;
      imageRef.current = null;
    }
  }, []);
  // A fit still loading the previous image must not move the new one.
  useEffect(() => cancel, [cancel, imageUrl]);

  const canFit = Boolean(imageUrl && getBitmapBoundsFromMapState(mapState));
  const fit = useCallback(
    (zoomOffset: number) => {
      // Unsynced split maps place the image in the first viewport, so zoom that one too.
      const view = mapState && {
        ...mapState,
        zoom: mapState.zoom + zoomOffset,
        splitMapViewports: mapState.splitMapViewports?.map(viewport => ({
          ...viewport,
          zoom: (viewport.zoom ?? mapState.zoom) + zoomOffset
        }))
      };
      const viewBounds = getBitmapBoundsFromMapState(view);
      if (!imageUrl || !viewBounds) return;
      const apply = ([west, south, east, north]: [number, number, number, number]) =>
        onChange({boundsWest: west, boundsSouth: south, boundsEast: east, boundsNorth: north});
      cancel();
      const image = new Image();
      imageRef.current = image;
      image.onload = () => {
        cancel();
        apply(
          getBitmapBoundsFromMapState(view, {
            width: image.naturalWidth,
            height: image.naturalHeight
          }) || viewBounds
        );
      };
      // An image the browser can't decode fills the whole view.
      image.onerror = () => {
        cancel();
        apply(viewBounds);
      };
      image.src = imageUrl;
    },
    [imageUrl, mapState, onChange, cancel]
  );

  return (
    <SidePanelSection>
      <BitmapActionRow>
        <Button secondary small type="button" disabled={!canFit} onClick={() => fit(0)}>
          <FormattedMessage id="layerVisConfigs.bitmapFitToView" />
        </Button>
        <Button
          secondary
          small
          type="button"
          disabled={!canFit}
          onClick={() => fit(HALF_VIEW_ZOOM_OFFSET)}
        >
          <FormattedMessage id="layerVisConfigs.bitmapFitToHalfView" />
        </Button>
      </BitmapActionRow>
    </SidePanelSection>
  );
};

export const getLayerFields = (datasets: Datasets, layer: Layer) =>
  datasets[layer.config?.dataId || ''] ? datasets[layer.config.dataId].fields : [];

/** Return any to be able to customize the Dataset entity */
export const getLayerDataset = (datasets: Datasets, layer: Layer): any =>
  datasets[layer.config?.dataId || ''];

export const getLayerConfiguratorProps = (props: LayerConfiguratorProps) => ({
  layer: props.layer,
  fields: getLayerFields(props.datasets, props.layer),
  onChange: props.updateLayerConfig,
  setColorUI: props.updateLayerColorUI,
  setLayerTextLabel: props.updateLayerTextLabel
});

export const getVisConfiguratorProps = (props: LayerConfiguratorProps) => ({
  layer: props.layer,
  fields: getLayerFields(props.datasets, props.layer),
  dataset: getLayerDataset(props.datasets, props.layer),
  onChange: props.updateLayerVisConfig,
  setLayerVisualChannelConfig: props.updateLayerVisualChannelConfig,
  setColorUI: props.updateLayerColorUI
});

export const getLayerChannelConfigProps = (props: LayerConfiguratorProps) => ({
  layer: props.layer,
  dataset: getLayerDataset(props.datasets, props.layer),
  fields: getLayerFields(props.datasets, props.layer),
  onChange: props.updateLayerVisualChannelConfig,
  setColorUI: props.updateLayerColorUI
});

const CONTOUR_WEIGHT_COLUMN = 'value';
const FLOW_COUNT_COLUMN = 'count';
// These optional columns have their own picker in the layer's visual settings.
const VISUAL_CONFIG_COLUMNS = new Map<string | null, string[]>([
  [LAYER_TYPES.contour, [CONTOUR_WEIGHT_COLUMN]],
  [LAYER_TYPES.flow, [FLOW_COUNT_COLUMN]],
  [LAYER_TYPES.emitter, ['width', 'facing']]
]);

function getSourceColumnModes(layer: Layer) {
  const {supportedColumnModes, requiredLayerColumns, optionalColumns} = layer;
  const visualColumns = VISUAL_CONFIG_COLUMNS.get(layer.type);
  if (!visualColumns) {
    return supportedColumnModes;
  }
  const modes = supportedColumnModes || [
    {key: 'default', label: '', requiredColumns: requiredLayerColumns, optionalColumns}
  ];
  return modes.map(mode => ({
    ...mode,
    optionalColumns: mode.optionalColumns?.filter(key => !visualColumns.includes(key))
  }));
}

// Specialized tooltips use picking metadata or composition rather than dataset fields.
const NON_FIELD_TOOLTIP_LAYERS = new Set<string>([
  LAYER_TYPES.arcgisImage,
  LAYER_TYPES.bitmap,
  LAYER_TYPES.contour,
  LAYER_TYPES.donut,
  LAYER_TYPES.flow,
  LAYER_TYPES.flowField,
  LAYER_TYPES.heatmap,
  LAYER_TYPES.rasterTile,
  LAYER_TYPES.tile3d,
  LAYER_TYPES.wms,
  LAYER_TYPES.zarr
]);

LayerConfiguratorFactory.deps = [
  SourceDataSelectorFactory,
  VisConfigSliderFactory,
  TextLabelPanelFactory,
  LayerConfigGroupFactory,
  ChannelByValueSelectorFactory,
  LayerColumnModeConfigFactory,
  LayerTypeSelectorFactory,
  VisConfigSwitchFactory,
  LayerColorSelectorFactory,
  LayerColorRangeSelectorFactory,
  ArcLayerColorSelectorFactory,
  AggrScaleSelectorFactory,
  VectorTileLayerConfiguratorFactory,
  RasterTileLayerConfiguratorFactory,
  ScenegraphModelSelectorFactory,
  RangeSliderFactory,
  InfoHelperFactory,
  FieldSelectorFactory,
  DonutLayerConfiguratorFactory
];

export default function LayerConfiguratorFactory(
  SourceDataSelector: ReturnType<typeof SourceDataSelectorFactory>,
  VisConfigSlider: ReturnType<typeof VisConfigSliderFactory>,
  TextLabelPanel: ReturnType<typeof TextLabelPanelFactory>,
  LayerConfigGroup: ReturnType<typeof LayerConfigGroupFactory>,
  ChannelByValueSelector: ReturnType<typeof ChannelByValueSelectorFactory>,
  LayerColumnModeConfig: ReturnType<typeof LayerColumnModeConfigFactory>,
  LayerTypeSelector: ReturnType<typeof LayerTypeSelectorFactory>,
  VisConfigSwitch: ReturnType<typeof VisConfigSwitchFactory>,
  LayerColorSelector: ReturnType<typeof LayerColorSelectorFactory>,
  LayerColorRangeSelector: ReturnType<typeof LayerColorRangeSelectorFactory>,
  ArcLayerColorSelector: ReturnType<typeof ArcLayerColorSelectorFactory>,
  AggrScaleSelector: ReturnType<typeof AggrScaleSelectorFactory>,
  VectorTileLayerConfigurator: ReturnType<typeof VectorTileLayerConfiguratorFactory>,
  RasterTileLayerConfigurator: ReturnType<typeof RasterTileLayerConfiguratorFactory>,
  ScenegraphModelSelector: ReturnType<typeof ScenegraphModelSelectorFactory>,
  RangeSlider: ReturnType<typeof RangeSliderFactory>,
  InfoHelper: ReturnType<typeof InfoHelperFactory>,
  FieldSelector: ReturnType<typeof FieldSelectorFactory>,
  DonutLayerConfigurator: ReturnType<typeof DonutLayerConfiguratorFactory>
): React.ComponentType<LayerConfiguratorProps> {
  const AggregationTextLabelPanel: React.FC<
    Omit<React.ComponentProps<typeof TextLabelPanel>, 'fields'>
  > = props => {
    const intl = useIntl();
    return (
      <TextLabelPanel
        {...props}
        // Count labels use the text baseline directly, without the point-radius offset.
        aboveAlignment="bottom"
        fields={[createPointCountLabelField(intl.formatMessage({id: 'property.pointCount'}))]}
      />
    );
  };

  const FillPatternSelector: React.FC<{
    layer: Layer;
    disabled: boolean;
    onChange: LayerConfiguratorProps['updateLayerVisConfig'];
  }> = ({layer, disabled, onChange}) => {
    const intl = useIntl();
    // Plain string labels keep the list item titles readable.
    const options = (layer.visConfigSettings.fillPattern?.options || []).map(id => ({
      id,
      label: intl.formatMessage({id: `layerVisConfigs.fillPatternTypes.${id}`})
    }));
    return (
      <ItemSelector
        selectedItems={options.find(
          ({id}) => id === (layer.config.visConfig.fillPattern || 'solid')
        )}
        options={options}
        disabled={disabled}
        displayOption="label"
        getOptionValue="id"
        multiSelect={false}
        searchable={false}
        onChange={value => onChange({fillPattern: value})}
      />
    );
  };

  const ContourRangeSlider: React.FC<{
    layer: Layer;
    range: [number, number];
    onChange: LayerConfiguratorProps['updateLayerVisConfig'];
  }> = ({layer, range, onChange}) => {
    const intl = useIntl();
    const {minimum, maximum} = layer.config.visConfig;
    const low = Number.isFinite(minimum) ? clamp(range, minimum) : range[0];
    const high = Number.isFinite(maximum) ? clamp(range, maximum) : range[1];
    const [value0, value1] = low < high ? [low, high] : range;
    useEffect(() => {
      if (minimum !== value0 || maximum !== value1) {
        onChange({minimum: value0, maximum: value1});
      }
    }, [minimum, maximum, value0, value1, onChange]);
    return (
      <SidePanelSection>
        <RangeSlider
          range={range}
          value0={value0}
          value1={value1}
          step={getNumericStepSize(range[1] - range[0])}
          isRanged
          showInput={false}
          onChange={([nextMinimum, nextMaximum]) => {
            if (
              Number.isFinite(nextMinimum) &&
              Number.isFinite(nextMaximum) &&
              nextMinimum < nextMaximum
            ) {
              onChange({minimum: nextMinimum, maximum: nextMaximum});
            }
          }}
        />
        <div className="contour-range-values">
          <output aria-label={intl.formatMessage({id: 'layerVisConfigs.contour.minimum'})}>
            {value0}
          </output>
          <output aria-label={intl.formatMessage({id: 'layerVisConfigs.contour.maximum'})}>
            {value1}
          </output>
        </div>
      </SidePanelSection>
    );
  };

  const BitmapBoundsSliders: React.FC<{
    layer: BitmapOverlayLayer;
    onChange: LayerConfiguratorProps['updateLayerVisConfig'];
  }> = ({layer, onChange}) => {
    const [longitudeRange, setLongitudeRange] = useState<[number, number]>([-180, 180]);
    const longitudes = [
      layer.config.visConfig.boundsWest,
      layer.config.visConfig.boundsEast
    ].filter(Number.isFinite);
    const minimum = Math.min(
      longitudeRange[0],
      ...longitudes.map(value => Math.floor(value / 180) * 180)
    );
    const maximum = Math.max(
      longitudeRange[1],
      ...longitudes.map(value => Math.ceil(value / 180) * 180)
    );

    // Remember expanded bounds in this control so map edits can grow the range
    // without shrinking it and changing the pointer mapping during slider drags.
    useEffect(() => {
      if (minimum !== longitudeRange[0] || maximum !== longitudeRange[1]) {
        setLongitudeRange([minimum, maximum]);
      }
    }, [minimum, maximum, longitudeRange]);

    return (
      <div className="bitmap-bounds-sliders">
        <VisConfigSlider
          {...layer.visConfigSettings.boundsWest}
          layer={layer}
          onChange={onChange}
          range={[minimum, maximum]}
        />
        <VisConfigSlider
          {...layer.visConfigSettings.boundsEast}
          layer={layer}
          onChange={onChange}
          range={[minimum, maximum]}
        />
        <VisConfigSlider
          {...layer.visConfigSettings.boundsSouth}
          layer={layer}
          onChange={onChange}
        />
        <VisConfigSlider
          {...layer.visConfigSettings.boundsNorth}
          layer={layer}
          onChange={onChange}
        />
      </div>
    );
  };

  class LayerConfigurator extends Component<LayerConfiguratorProps> {
    _renderDonutLayerConfig({visConfiguratorProps}) {
      return (
        <StyledLayerVisualConfigurator>
          <DonutLayerConfigurator {...visConfiguratorProps} />
        </StyledLayerVisualConfigurator>
      );
    }

    _renderPointLayerConfig(props) {
      return this._renderScatterplotLayerConfig(props, true);
    }

    _renderIconLayerConfig(props) {
      return this._renderScatterplotLayerConfig(props, false);
    }

    _renderVectorTileLayerConfig(props) {
      return <VectorTileLayerConfigurator {...props} />;
    }

    _renderRasterTileLayerConfig(props) {
      return <RasterTileLayerConfigurator {...props} />;
    }

    _renderScatterplotLayerConfig(
      {layer, visConfiguratorProps, layerChannelConfigProps, layerConfiguratorProps},
      showInteractionControls
    ) {
      const pulseModeOptions = (layer.visConfigSettings.pulseMode?.options || []).map(mode => ({
        id: mode,
        label: <FormattedMessage id={`layerVisConfigs.point.${mode}`} />
      }));
      const selectedPulseMode = pulseModeOptions.find(
        ({id}) => id === layer.config.visConfig.pulseMode
      );
      const pulseTriggerOptions = ['continuous', 'event'].map(id => ({
        id,
        label: <FormattedMessage id={`layerVisConfigs.point.${id}`} />
      }));
      const numericPointFields =
        layer.type === LAYER_TYPES.point
          ? (visConfiguratorProps.fields || []).filter(
              ({type}) => type === ALL_FIELD_TYPES.integer || type === ALL_FIELD_TYPES.real
            )
          : [];
      const opacityScaleOptions = ['linear', 'identity'].map(id => ({
        id,
        label: (
          <FormattedMessage
            id={`layerVisConfigs.point.${id === 'linear' ? 'fillOpacityLinear' : 'fillOpacityRaw'}`}
          />
        )
      }));
      const timestampFields = (visConfiguratorProps.fields || []).filter(
        f => f.type === 'timestamp'
      );
      return (
        <StyledLayerVisualConfigurator>
          {/* Fill Color */}
          <LayerConfigGroup
            {...(layer.visConfigSettings.filled || {label: 'layer.color'})}
            {...visConfiguratorProps}
            expanded
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.color}
              {...layerChannelConfigProps}
            />
            {layer.config.colorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} />
            ) : (
              <LayerColorSelector {...layerConfiguratorProps} />
            )}

            {numericPointFields.length ? (
              <LayerConfigGroup
                label="layerVisConfigs.opacity"
                collapsible
                disabled={!layer.config.visConfig.filled}
              >
                <VisConfigSlider
                  {...layer.visConfigSettings.opacity}
                  {...visConfiguratorProps}
                  label={false}
                />
                <ConfigGroupCollapsibleContent>
                  <SidePanelSection>
                    <PanelLabel>
                      <FormattedMessage id="layerVisConfigs.point.fillOpacityField" />
                    </PanelLabel>
                    <FieldSelector
                      fields={numericPointFields}
                      value={layer.config.visConfig.fillOpacityField || 'placeholder.selectField'}
                      onSelect={field => {
                        const name = (field as Field | null)?.name;
                        visConfiguratorProps.onChange({
                          fillOpacityField: name,
                          fillOpacityScale: name
                            ? layer.config.visConfig.fillOpacityScale ??
                              (layer.config.visConfig.fillOpacityField ? 'identity' : 'linear')
                            : undefined,
                          fillOpacityRange: name
                            ? layer.config.visConfig.fillOpacityRange ?? [0, 1]
                            : undefined
                        });
                      }}
                      erasable
                    />
                  </SidePanelSection>
                  {layer.config.visConfig.fillOpacityField ? (
                    <SidePanelSection>
                      <PanelLabel>
                        <FormattedMessage id="layerVisConfigs.point.fillOpacityScale" />
                      </PanelLabel>
                      <ItemSelector
                        selectedItems={opacityScaleOptions.find(
                          ({id}) => id === (layer.config.visConfig.fillOpacityScale || 'identity')
                        )}
                        options={opacityScaleOptions}
                        displayOption="label"
                        getOptionValue="id"
                        multiSelect={false}
                        searchable={false}
                        onChange={value => visConfiguratorProps.onChange({fillOpacityScale: value})}
                      />
                    </SidePanelSection>
                  ) : null}
                  {layer.config.visConfig.fillOpacityField &&
                  layer.config.visConfig.fillOpacityScale === 'linear' ? (
                    <SidePanelSection>
                      <PanelLabel>
                        <FormattedMessage id="layerVisConfigs.point.fillOpacityRange" />
                      </PanelLabel>
                      <RangeSlider
                        inputIdPrefix={`${layer.id}-fill-opacity`}
                        range={[0, 100]}
                        value0={(layer.config.visConfig.fillOpacityRange?.[0] ?? 0) * 100}
                        value1={(layer.config.visConfig.fillOpacityRange?.[1] ?? 1) * 100}
                        step={1}
                        isRanged
                        onChange={range =>
                          visConfiguratorProps.onChange({
                            fillOpacityRange: range.map(value => value / 100)
                          })
                        }
                      />
                    </SidePanelSection>
                  ) : null}
                </ConfigGroupCollapsibleContent>
              </LayerConfigGroup>
            ) : (
              <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
            )}
          </LayerConfigGroup>

          {/* outline color */}
          {layer.type === LAYER_TYPES.point ? (
            <LayerConfigGroup
              {...layer.visConfigSettings.outline}
              {...visConfiguratorProps}
              collapsible
            >
              <ChannelByValueSelector
                channel={layer.visualChannels.strokeColor}
                {...layerChannelConfigProps}
              />
              {layer.config.strokeColorField ? (
                <LayerColorRangeSelector {...visConfiguratorProps} property="strokeColorRange" />
              ) : (
                <LayerColorSelector
                  {...visConfiguratorProps}
                  selectedColor={layer.config.visConfig.strokeColor}
                  property="strokeColor"
                />
              )}
              <ConfigGroupCollapsibleContent>
                <VisConfigSlider
                  {...layer.visConfigSettings.thickness}
                  {...visConfiguratorProps}
                  disabled={!layer.config.visConfig.outline}
                />
              </ConfigGroupCollapsibleContent>
            </LayerConfigGroup>
          ) : null}

          {/* Radius */}
          <LayerConfigGroup label={'layer.radius'} collapsible>
            {!layer.config.sizeField ? (
              <VisConfigSlider
                {...layer.visConfigSettings.radius}
                {...visConfiguratorProps}
                label={false}
                disabled={Boolean(layer.config.sizeField)}
              />
            ) : (
              <VisConfigSlider
                {...layer.visConfigSettings.radiusRange}
                {...visConfiguratorProps}
                label={false}
                disabled={!layer.config.sizeField || layer.config.visConfig.fixedRadius}
              />
            )}
            <ConfigGroupCollapsibleContent>
              <ChannelByValueSelector
                channel={layer.visualChannels.size}
                {...layerChannelConfigProps}
              />
              {layer.config.sizeField ? (
                <VisConfigSwitch
                  {...layer.visConfigSettings.fixedRadius}
                  {...visConfiguratorProps}
                />
              ) : null}
              <VisConfigSwitch {...layer.visConfigSettings.billboard} {...visConfiguratorProps} />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {numericPointFields.length > 0 ? (
            <LayerConfigGroup
              {...layer.visConfigSettings.drawOrderEnabled}
              {...visConfiguratorProps}
            >
              {layer.config.visConfig.drawOrderEnabled ? (
                <SidePanelSection>
                  <PanelLabel>
                    <FormattedMessage id="layerVisConfigs.point.drawOrderField" />
                  </PanelLabel>
                  <FieldSelector
                    fields={numericPointFields}
                    value={layer.config.visConfig.drawOrderField || 'placeholder.selectField'}
                    onSelect={field =>
                      visConfiguratorProps.onChange({
                        drawOrderField: (field as Field | null)?.name || ''
                      })
                    }
                    erasable
                  />
                </SidePanelSection>
              ) : null}
            </LayerConfigGroup>
          ) : null}

          {/* text label */}
          <TextLabelPanel
            id={layer.id}
            fields={visConfiguratorProps.fields}
            enableAngleField={layer.type === LAYER_TYPES.point}
            updateLayerTextLabel={this.props.updateLayerTextLabel}
            textLabel={layer.config.textLabel}
          />

          {/* Interaction */}
          {showInteractionControls ? (
            <LayerConfigGroup label={'layer.interaction'} collapsible>
              <VisConfigSwitch {...layer.visConfigSettings.allowHover} {...visConfiguratorProps} />
              <ConfigGroupCollapsibleContent>
                <VisConfigSwitch
                  {...layer.visConfigSettings.showNeighborOnHover}
                  {...visConfiguratorProps}
                />
                <VisConfigSwitch
                  {...layer.visConfigSettings.showHighlightColor}
                  {...visConfiguratorProps}
                />
              </ConfigGroupCollapsibleContent>
            </LayerConfigGroup>
          ) : null}
          {layer.type === LAYER_TYPES.point ? (
            <LayerConfigGroup label="layerVisConfigs.point.visual" collapsible>
              <PointVisualControls>
                <PointEffectControls disabled={!layer.config.visConfig.glowEnabled}>
                  <legend>
                    <VisConfigSwitch
                      {...layer.visConfigSettings.glowEnabled}
                      {...visConfiguratorProps}
                    />
                  </legend>
                  <VisConfigSlider
                    {...layer.visConfigSettings.glowExtent}
                    {...visConfiguratorProps}
                  />
                  <VisConfigSlider
                    {...layer.visConfigSettings.glowStrength}
                    {...visConfiguratorProps}
                  />
                </PointEffectControls>
                <PointEffectControls disabled={!layer.config.visConfig.pulseEnabled}>
                  <legend>
                    <VisConfigSwitch
                      {...layer.visConfigSettings.pulseEnabled}
                      {...visConfiguratorProps}
                    />
                  </legend>
                  <SidePanelSection>
                    <PanelLabel>
                      <FormattedMessage id="layerVisConfigs.point.pulseMode" />
                    </PanelLabel>
                    <ItemSelector
                      selectedItems={selectedPulseMode}
                      options={pulseModeOptions}
                      disabled={!layer.config.visConfig.pulseEnabled}
                      displayOption="label"
                      getOptionValue="id"
                      multiSelect={false}
                      searchable={false}
                      onChange={value => visConfiguratorProps.onChange({pulseMode: value})}
                    />
                  </SidePanelSection>
                  <SidePanelSection>
                    <PanelLabel>
                      <FormattedMessage id="layerVisConfigs.point.pulseTrigger" />
                    </PanelLabel>
                    <ItemSelector
                      selectedItems={pulseTriggerOptions.find(
                        ({id}) => id === (layer.config.visConfig.pulseTrigger || 'continuous')
                      )}
                      options={pulseTriggerOptions}
                      disabled={!layer.config.visConfig.pulseEnabled}
                      displayOption="label"
                      getOptionValue="id"
                      multiSelect={false}
                      searchable={false}
                      onChange={value => visConfiguratorProps.onChange({pulseTrigger: value})}
                    />
                  </SidePanelSection>
                  {layer.config.visConfig.pulseTrigger === 'event' ? (
                    <>
                      <SidePanelSection>
                        <PanelLabelWrapper>
                          <PanelLabel>
                            <FormattedMessage id="layerVisConfigs.point.pulseTimeField" />
                          </PanelLabel>
                          <InfoHelper
                            description="layerVisConfigs.point.pulseFilterMissing"
                            id={`${layer.id}-pulse-time-filter-help`}
                            width={220}
                          />
                        </PanelLabelWrapper>
                        <ItemSelector
                          selectedItems={
                            timestampFields.find(
                              f => f.name === layer.config.visConfig.pulseTimeField
                            ) || null
                          }
                          options={timestampFields}
                          disabled={!layer.config.visConfig.pulseEnabled}
                          displayOption="name"
                          filterOption="name"
                          getOptionValue="name"
                          multiSelect={false}
                          onChange={value =>
                            visConfiguratorProps.onChange({
                              pulseTimeField: value || ''
                            })
                          }
                        />
                      </SidePanelSection>
                      <SidePanelSection>
                        <PanelLabel htmlFor={`${layer.id}-pulse-duration`}>
                          <FormattedMessage id="layerVisConfigs.point.pulseDuration" />
                        </PanelLabel>
                        <PulseDurationInput
                          id={`${layer.id}-pulse-duration`}
                          durationMs={layer.config.visConfig.pulseDurationMs}
                          onChange={duration =>
                            visConfiguratorProps.onChange({pulseDurationMs: duration})
                          }
                        />
                      </SidePanelSection>
                    </>
                  ) : (
                    <VisConfigSlider
                      {...layer.visConfigSettings.pulseSpeed}
                      {...visConfiguratorProps}
                    />
                  )}
                  <VisConfigSlider
                    {...layer.visConfigSettings.pulseExpansion}
                    {...visConfiguratorProps}
                  />
                </PointEffectControls>
              </PointVisualControls>
            </LayerConfigGroup>
          ) : null}
        </StyledLayerVisualConfigurator>
      );
    }

    _renderVoronoiLayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup
            {...layer.visConfigSettings.filled}
            {...visConfiguratorProps}
            label="layer.fillColor"
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.color}
              {...layerChannelConfigProps}
            />
            {layer.config.colorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} />
            ) : (
              <LayerColorSelector {...layerConfiguratorProps} />
            )}
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>
          <LayerConfigGroup
            {...layer.visConfigSettings.stroked}
            {...visConfiguratorProps}
            label="layer.strokeColor"
            collapsible
          >
            <LayerColorSelector
              {...visConfiguratorProps}
              selectedColor={layer.config.visConfig.strokeColor}
              property="strokeColor"
            />
            <VisConfigSlider {...layer.visConfigSettings.thickness} {...visConfiguratorProps} />
          </LayerConfigGroup>
          <LayerConfigGroup
            {...visConfiguratorProps}
            label="layerVisConfigs.voronoi.bounds"
            collapsible
          >
            <VisConfigSlider {...layer.visConfigSettings.boundsPadding} {...visConfiguratorProps} />
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderClusterLayerConfig({layer, visConfiguratorProps, layerChannelConfigProps}) {
      return (
        <StyledLayerVisualConfigurator>
          {/* Color */}
          <LayerConfigGroup label={'layer.color'} collapsible>
            <LayerColorRangeSelector {...visConfiguratorProps} />
            <AggrScaleSelector {...layerChannelConfigProps} channel={layer.visualChannels.color} />
            <ChannelByValueSelector
              channel={layer.visualChannels.color}
              {...layerChannelConfigProps}
            />
            <ConfigGroupCollapsibleContent>
              {layer.visConfigSettings.colorAggregation.condition(layer.config) ? (
                <AggregationTypeSelector
                  {...layer.visConfigSettings.colorAggregation}
                  {...layerChannelConfigProps}
                  channel={layer.visualChannels.color}
                />
              ) : null}
            </ConfigGroupCollapsibleContent>
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>

          {/* Cluster Radius */}
          <LayerConfigGroup label={'layer.radius'} collapsible>
            <VisConfigSwitch
              {...layer.visConfigSettings.clusterRadiusInMeters}
              {...visConfiguratorProps}
            />
            <VisConfigSlider
              key={layer.config.visConfig.clusterRadiusInMeters === true ? 'meters' : 'pixels'}
              {...(layer.config.visConfig.clusterRadiusInMeters === true
                ? layer.visConfigSettings.clusterRadiusMeters
                : layer.visConfigSettings.clusterRadius)}
              {...visConfiguratorProps}
            />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider {...layer.visConfigSettings.radiusRange} {...visConfiguratorProps} />
              <VisConfigSlider
                {...layer.visConfigSettings.minClusterSize}
                {...visConfiguratorProps}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          <AggregationTextLabelPanel
            id={layer.id}
            updateLayerTextLabel={this.props.updateLayerTextLabel}
            textLabel={layer.config.textLabel}
          />
        </StyledLayerVisualConfigurator>
      );
    }

    _renderHeatmapLayerConfig({layer, visConfiguratorProps, layerChannelConfigProps}) {
      const {visConfig} = layer.config;
      const aggregationOptions = (layer.visConfigSettings.aggregation?.options || []).map(key => ({
        id: key,
        label: key.charAt(0) + key.slice(1).toLowerCase()
      }));
      const selectedAggregation = aggregationOptions.find(({id}) => id === visConfig.aggregation);

      return (
        <StyledLayerVisualConfigurator>
          {/* Color */}
          <LayerConfigGroup label={'layer.color'}>
            <LayerColorRangeSelector {...visConfiguratorProps} />
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>
          {/* Radius */}
          <LayerConfigGroup label={'layer.radius'}>
            <VisConfigSlider
              {...layer.visConfigSettings.radius}
              {...visConfiguratorProps}
              label={false}
            />
          </LayerConfigGroup>
          {/* Intensity & Threshold */}
          <LayerConfigGroup label={'layer.heatmap'}>
            <VisConfigSlider {...layer.visConfigSettings.intensity} {...visConfiguratorProps} />
            <VisConfigSlider {...layer.visConfigSettings.threshold} {...visConfiguratorProps} />
          </LayerConfigGroup>
          {/* Weight */}
          <LayerConfigGroup label={'layer.weight'}>
            <ChannelByValueSelector
              channel={layer.visualChannels.weight}
              {...layerChannelConfigProps}
            />
          </LayerConfigGroup>
          {/* Aggregation */}
          <LayerConfigGroup label={'layer.aggregation'}>
            <SidePanelSection>
              <PanelLabel>
                <FormattedMessage id={'layerVisConfigs.weightAggregation'} />
              </PanelLabel>
              <ItemSelector
                selectedItems={selectedAggregation}
                options={aggregationOptions}
                displayOption="label"
                getOptionValue="id"
                multiSelect={false}
                searchable={false}
                onChange={value => visConfiguratorProps.onChange({aggregation: value})}
              />
            </SidePanelSection>
          </LayerConfigGroup>
          {/* 3D Surface */}
          <LayerConfigGroup
            {...layer.visConfigSettings.surfaceEnabled}
            {...visConfiguratorProps}
            collapsible
          >
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider
                {...layer.visConfigSettings.surfaceHeight}
                {...visConfiguratorProps}
                allowCustomValue
              />
              <VisConfigSwitch
                {...layer.visConfigSettings.surfaceLighting}
                {...visConfiguratorProps}
              />
              <VisConfigSwitch
                {...layer.visConfigSettings.surfaceContours}
                {...visConfiguratorProps}
              />
              {visConfig.surfaceContours ? (
                <VisConfigSlider
                  {...layer.visConfigSettings.surfaceContourStep}
                  {...visConfiguratorProps}
                />
              ) : null}
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderGridLayerConfig(props) {
      return this._renderAggregationLayerConfig(props);
    }

    _renderHexagonLayerConfig(props) {
      return this._renderAggregationLayerConfig(props);
    }

    _renderAggregationLayerConfig({layer, visConfiguratorProps, layerChannelConfigProps}) {
      const {config} = layer;
      const {
        visConfig: {enable3d, fixedHeight}
      } = config;
      const elevationByDescription = 'layer.elevationByDescription';
      const colorByDescription = 'layer.colorByDescription';

      return (
        <StyledLayerVisualConfigurator>
          {/* Color */}
          <LayerConfigGroup label={'layer.color'} collapsible>
            <ChannelByValueSelector
              channel={layer.visualChannels.color}
              {...layerChannelConfigProps}
            />
            <AggrScaleSelector {...layerChannelConfigProps} channel={layer.visualChannels.color} />
            <LayerColorRangeSelector {...visConfiguratorProps} />

            <ConfigGroupCollapsibleContent>
              {layer.visConfigSettings.colorAggregation.condition(layer.config) ? (
                <AggregationTypeSelector
                  {...layer.visConfigSettings.colorAggregation}
                  {...layerChannelConfigProps}
                  description={colorByDescription}
                  channel={layer.visualChannels.color}
                />
              ) : null}
              {layer.visConfigSettings.percentile &&
              layer.visConfigSettings.percentile.condition(layer.config) ? (
                <VisConfigSlider
                  {...layer.visConfigSettings.percentile}
                  {...visConfiguratorProps}
                />
              ) : null}
            </ConfigGroupCollapsibleContent>
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>

          {/* Cell size */}
          <LayerConfigGroup label={'layer.radius'} collapsible>
            <VisConfigSlider {...layer.visConfigSettings.worldUnitSize} {...visConfiguratorProps} />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider {...layer.visConfigSettings.coverage} {...visConfiguratorProps} />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {/* Elevation */}
          {layer.visConfigSettings.enable3d ? (
            <LayerConfigGroup
              {...layer.visConfigSettings.enable3d}
              {...visConfiguratorProps}
              collapsible
            >
              <VisConfigSlider
                {...layer.visConfigSettings.elevationScale}
                {...visConfiguratorProps}
                label={'layerVisConfigs.heightMultiplier'}
              />
              <ConfigGroupCollapsibleContent>
                <ChannelByValueSelector
                  {...layerChannelConfigProps}
                  channel={layer.visualChannels.size}
                  description={elevationByDescription}
                  disabled={!enable3d}
                />
                {layer.visConfigSettings.sizeAggregation.condition(layer.config) ? (
                  <AggregationTypeSelector
                    {...layer.visConfigSettings.sizeAggregation}
                    {...layerChannelConfigProps}
                    channel={layer.visualChannels.size}
                  />
                ) : null}
                <AggrScaleSelector
                  {...layerChannelConfigProps}
                  channel={layer.visualChannels.size}
                  label={'Height Scale'}
                />
                <VisConfigSlider
                  {...layer.visConfigSettings.sizeRange}
                  {...visConfiguratorProps}
                  label={'layerVisConfigs.heightRange'}
                  disabled={fixedHeight}
                />
                <VisConfigSwitch
                  {...layer.visConfigSettings.fixedHeight}
                  {...visConfiguratorProps}
                />
                {layer.visConfigSettings.zeroCountHeight?.condition?.(layer.config) ? (
                  <VisConfigSwitch
                    {...layer.visConfigSettings.zeroCountHeight}
                    {...visConfiguratorProps}
                  />
                ) : null}
                {layer.visConfigSettings.elevationPercentile.condition(layer.config) ? (
                  <VisConfigSlider
                    {...layer.visConfigSettings.elevationPercentile}
                    {...visConfiguratorProps}
                  />
                ) : null}
              </ConfigGroupCollapsibleContent>
            </LayerConfigGroup>
          ) : null}

          <AggregationTextLabelPanel
            id={layer.id}
            updateLayerTextLabel={this.props.updateLayerTextLabel}
            textLabel={layer.config.textLabel}
          />
        </StyledLayerVisualConfigurator>
      );
    }

    // TODO: Shan move these into layer class
    _renderElevationOffset({layer, visConfiguratorProps, layerChannelConfigProps}) {
      const {visConfig} = layer.config;
      return (
        <LayerConfigGroup
          label={'layerVisConfigs.elevationOffset'}
          description={'layerVisConfigs.elevationOffsetDescription'}
          collapsible
          disabled={!visConfig.filled}
        >
          {!layer.config.elevationOffsetField ? (
            <VisConfigSlider
              {...layer.visConfigSettings.elevationOffset}
              {...visConfiguratorProps}
              label={false}
            />
          ) : (
            <VisConfigSlider
              {...layer.visConfigSettings.elevationOffsetRange}
              {...visConfiguratorProps}
              label={false}
              disabled={visConfig.fixedElevation}
            />
          )}
          <ConfigGroupCollapsibleContent>
            <ChannelByValueSelector
              channel={layer.visualChannels.elevationOffset}
              {...layerChannelConfigProps}
            />
            {layer.config.elevationOffsetField ? (
              <VisConfigSwitch
                {...layer.visConfigSettings.fixedElevation}
                {...visConfiguratorProps}
              />
            ) : null}
          </ConfigGroupCollapsibleContent>
        </LayerConfigGroup>
      );
    }

    _renderHexagonIdLayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      return (
        <StyledLayerVisualConfigurator>
          {/* Fill */}
          <LayerConfigGroup
            {...layer.visConfigSettings.filled}
            {...visConfiguratorProps}
            label={'layer.fillColor'}
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.color}
              {...layerChannelConfigProps}
            />
            {layer.config.colorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} />
            ) : (
              <LayerColorSelector {...layerConfiguratorProps} />
            )}
            <VisConfigSlider
              {...layer.visConfigSettings.opacity}
              {...visConfiguratorProps}
              disabled={!layer.config.visConfig.filled}
            />
          </LayerConfigGroup>

          {/* Outline */}
          <LayerConfigGroup
            {...layer.visConfigSettings.outline}
            {...visConfiguratorProps}
            collapsible
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.strokeColor}
              {...layerChannelConfigProps}
            />
            {layer.config.strokeColorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} property="strokeColorRange" />
            ) : (
              <LayerColorSelector
                {...visConfiguratorProps}
                selectedColor={layer.config.visConfig.strokeColor}
                property="strokeColor"
              />
            )}
            <VisConfigSlider
              {...layer.visConfigSettings.strokeOpacity}
              {...visConfiguratorProps}
              disabled={!layer.config.visConfig.outline}
            />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider
                {...layer.visConfigSettings.thickness}
                {...visConfiguratorProps}
                disabled={!layer.config.visConfig.outline}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {/* Coverage */}
          <LayerConfigGroup label={'layer.coverage'} collapsible>
            {!layer.config.coverageField ? (
              <VisConfigSlider
                {...layer.visConfigSettings.coverage}
                {...visConfiguratorProps}
                label={false}
              />
            ) : (
              <VisConfigSlider
                {...layer.visConfigSettings.coverageRange}
                {...visConfiguratorProps}
                label={false}
              />
            )}
            <ConfigGroupCollapsibleContent>
              <ChannelByValueSelector
                channel={layer.visualChannels.coverage}
                {...layerChannelConfigProps}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {/* height */}
          <LayerConfigGroup
            {...layer.visConfigSettings.enable3d}
            {...visConfiguratorProps}
            collapsible
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.size}
              {...layerChannelConfigProps}
            />
            <VisConfigSlider
              {...layer.visConfigSettings.elevationScale}
              {...visConfiguratorProps}
              label={'layerVisConfigs.heightMultiplier'}
            />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider
                {...layer.visConfigSettings.sizeRange}
                {...visConfiguratorProps}
                label="layerVisConfigs.heightRange"
                disabled={layer.config.visConfig.fixedHeight}
              />
              <VisConfigSwitch {...layer.visConfigSettings.fixedHeight} {...visConfiguratorProps} />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {this._renderElevationOffset({layer, visConfiguratorProps, layerChannelConfigProps})}

          {/* text label */}
          <TextLabelPanel
            id={layer.id}
            fields={visConfiguratorProps.fields}
            updateLayerTextLabel={this.props.updateLayerTextLabel}
            textLabel={layer.config.textLabel}
          />
        </StyledLayerVisualConfigurator>
      );
    }

    _renderArcLayerConfig(args) {
      return this._renderLineLayerConfig(args);
    }

    _renderLineLayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      const arrowShapeSetting = layer.visConfigSettings.targetArrowShape as
        | {options?: string[]}
        | undefined;
      const arrowShapeOptions = (
        arrowShapeSetting?.options || ['chevron', 'triangle', 'stealth']
      ).map(id => ({
        id,
        label: TARGET_ARROW_SHAPE_LABELS[id] || id
      }));
      const selectedArrowShape =
        arrowShapeOptions.find(({id}) => id === layer.config.visConfig.targetArrowShape) ||
        arrowShapeOptions[0];

      return (
        <StyledLayerVisualConfigurator>
          {/* Color */}
          <LayerConfigGroup
            label={'layer.color'}
            collapsible={Boolean(
              layer.visConfigSettings.sourceOpacity || layer.visConfigSettings.targetOpacity
            )}
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.sourceColor}
              {...layerChannelConfigProps}
            />
            {layer.config.colorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} />
            ) : (
              <ArcLayerColorSelector
                layer={layer}
                setColorUI={layerConfiguratorProps.setColorUI}
                onChangeConfig={layerConfiguratorProps.onChange}
                onChangeVisConfig={visConfiguratorProps.onChange}
              />
            )}
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
            <ConfigGroupCollapsibleContent>
              {layer.visConfigSettings.sourceOpacity && (
                <VisConfigSlider
                  {...layer.visConfigSettings.sourceOpacity}
                  {...visConfiguratorProps}
                />
              )}
              {layer.visConfigSettings.targetOpacity && (
                <VisConfigSlider
                  {...layer.visConfigSettings.targetOpacity}
                  {...visConfiguratorProps}
                />
              )}
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {/* thickness */}
          <LayerConfigGroup label={'layer.stroke'} collapsible>
            {layer.config.sizeField ? (
              <VisConfigSlider
                {...layer.visConfigSettings.sizeRange}
                {...visConfiguratorProps}
                disabled={!layer.config.sizeField}
                label={false}
              />
            ) : (
              <VisConfigSlider
                {...layer.visConfigSettings.thickness}
                {...visConfiguratorProps}
                label={false}
              />
            )}
            <ConfigGroupCollapsibleContent>
              <ChannelByValueSelector
                channel={layer.visualChannels.size}
                {...layerChannelConfigProps}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          <LayerConfigGroup
            {...visConfiguratorProps}
            label="layerVisConfigs.targetArrow"
            description="layerVisConfigs.targetArrowDescription"
            property="targetArrowEnabled"
          >
            <SidePanelSection>
              <PanelLabel>
                <FormattedMessage id="layerVisConfigs.targetArrowShape" />
              </PanelLabel>
              <ItemSelector
                selectedItems={selectedArrowShape}
                options={arrowShapeOptions}
                displayOption="label"
                getOptionValue="id"
                multiSelect={false}
                searchable={false}
                onChange={value => visConfiguratorProps.onChange({targetArrowShape: value})}
              />
            </SidePanelSection>
            <VisConfigSlider
              {...layer.visConfigSettings.targetArrowSize}
              {...visConfiguratorProps}
            />
          </LayerConfigGroup>

          {/* elevation scale */}
          {layer.visConfigSettings.elevationScale ? (
            <LayerConfigGroup label="layerVisConfigs.elevationScale" collapsible>
              <VisConfigSlider
                {...layer.visConfigSettings.elevationScale}
                {...visConfiguratorProps}
              />
            </LayerConfigGroup>
          ) : null}
        </StyledLayerVisualConfigurator>
      );
    }

    _renderTripLayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      const {
        meta: {featureTypes = {}}
      } = layer;

      const handleAngleBasedOnChange = (changes, prop) => {
        layerChannelConfigProps.onChange(changes, prop);
        const angleName = prop.replace('adjust', '');
        visConfiguratorProps.onChange({
          [prop]: 0,
          [`invert${angleName}`]: false
        });
      };

      return (
        <StyledLayerVisualConfigurator>
          {/* Color */}
          <LayerConfigGroup label={'layer.color'}>
            <ChannelByValueSelector
              channel={layer.visualChannels.color}
              {...layerChannelConfigProps}
            />
            {layer.config.colorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} />
            ) : (
              <LayerColorSelector {...layerConfiguratorProps} />
            )}
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>

          {/* Stroke Width */}
          <LayerConfigGroup {...visConfiguratorProps} label="layer.strokeWidth" collapsible>
            {layer.config.sizeField ? (
              <VisConfigSlider
                {...layer.visConfigSettings.sizeRange}
                {...visConfiguratorProps}
                label={false}
              />
            ) : (
              <VisConfigSlider
                {...layer.visConfigSettings.thickness}
                {...visConfiguratorProps}
                label={false}
              />
            )}

            <ConfigGroupCollapsibleContent>
              <VisConfigSwitch {...layer.visConfigSettings.billboard} {...visConfiguratorProps} />
              <ChannelByValueSelector
                channel={layer.visualChannels.size}
                {...layerChannelConfigProps}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {/* Trail Length*/}
          <LayerConfigGroup
            {...visConfiguratorProps}
            {...(featureTypes.polygon ? layer.visConfigSettings.stroked : {})}
            label="layer.trailLength"
            description="layer.trailLengthDescription"
            collapsible
          >
            <VisConfigSlider
              {...layer.visConfigSettings.trailLength}
              {...visConfiguratorProps}
              label={false}
            />
            <ConfigGroupCollapsibleContent>
              <VisConfigSwitch {...layer.visConfigSettings.fadeTrail} {...visConfiguratorProps} />
              <VisConfigSwitch
                {...layer.visConfigSettings.useShortestPath}
                {...visConfiguratorProps}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {/* Text Label */}
          <TextLabelPanel
            id={layer.id}
            fields={visConfiguratorProps.fields}
            updateLayerTextLabel={this.props.updateLayerTextLabel}
            textLabel={layer.config.textLabel}
          />

          {/* 3D Model */}
          <LayerConfigGroup
            {...visConfiguratorProps}
            label={'layer.3DModel'}
            collapsible={true}
            property="scenegraphEnabled"
          >
            <ScenegraphModelSelector
              selected={layer.config.visConfig.scenegraph}
              customModelUrl={layer.config.visConfig.scenegraphCustomModelUrl}
              disabled={!layer.config.visConfig.scenegraphEnabled}
              onChange={visConfiguratorProps.onChange}
            />
            {layer.config.visConfig.scenegraphEnabled ? (
              <>
                <ConfigGroupCollapsibleContent>
                  <VisConfigSwitch
                    {...layer.visConfigSettings.scenegraphColorEnabled}
                    {...visConfiguratorProps}
                  />
                  {layer.config.visConfig.scenegraphColorEnabled ? (
                    <>
                      <VisConfigSwitch
                        {...layer.visConfigSettings.scenegraphUseTrailColor}
                        {...visConfiguratorProps}
                      />
                      {!layer.config.visConfig.scenegraphUseTrailColor ? (
                        <LayerColorSelector
                          {...visConfiguratorProps}
                          selectedColor={layer.config.visConfig.scenegraphColor}
                          property="scenegraphColor"
                        />
                      ) : null}
                    </>
                  ) : null}
                  <VisConfigSlider
                    {...layer.visConfigSettings.sizeScale}
                    {...visConfiguratorProps}
                    disabled={false}
                  />
                  {layer.config.columnMode !== COLUMN_MODE_GEOJSON ? (
                    <ChannelByValueSelector
                      channel={layer.visualChannels.adjustRoll}
                      label={layer.visConfigSettings.fixedRoll?.label}
                      description={layer.visConfigSettings.fixedRoll?.description}
                      {...layerChannelConfigProps}
                      onChange={handleAngleBasedOnChange}
                      showScale={false}
                    />
                  ) : null}
                  {layer.config.rollField ? (
                    <VisConfigSwitch
                      {...layer.visConfigSettings.invertRoll}
                      {...visConfiguratorProps}
                    />
                  ) : null}
                  <VisConfigSlider
                    {...layer.visConfigSettings.adjustRoll}
                    {...visConfiguratorProps}
                    disabled={false}
                  />
                  {layer.config.columnMode !== COLUMN_MODE_GEOJSON ? (
                    <ChannelByValueSelector
                      channel={layer.visualChannels.adjustPitch}
                      label={layer.visConfigSettings.fixedPitch?.label}
                      description={layer.visConfigSettings.fixedPitch?.description}
                      {...layerChannelConfigProps}
                      onChange={handleAngleBasedOnChange}
                      showScale={false}
                    />
                  ) : null}
                  {layer.config.pitchField ? (
                    <VisConfigSwitch
                      {...layer.visConfigSettings.invertPitch}
                      {...visConfiguratorProps}
                    />
                  ) : null}
                  <VisConfigSlider
                    {...layer.visConfigSettings.adjustPitch}
                    {...visConfiguratorProps}
                    disabled={false}
                  />
                  {layer.config.columnMode !== COLUMN_MODE_GEOJSON ? (
                    <ChannelByValueSelector
                      channel={layer.visualChannels.adjustYaw}
                      label={layer.visConfigSettings.fixedYaw?.label}
                      description={layer.visConfigSettings.fixedYaw?.description}
                      {...layerChannelConfigProps}
                      onChange={handleAngleBasedOnChange}
                      showScale={false}
                    />
                  ) : null}
                  {layer.config.yawField ? (
                    <VisConfigSwitch
                      {...layer.visConfigSettings.invertYaw}
                      {...visConfiguratorProps}
                    />
                  ) : null}
                  <VisConfigSlider
                    {...layer.visConfigSettings.adjustYaw}
                    {...visConfiguratorProps}
                    disabled={false}
                  />
                </ConfigGroupCollapsibleContent>
              </>
            ) : null}
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderGeojsonLayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      const {
        meta: {featureTypes = {}},
        config: {visConfig}
      } = layer;
      const hasOutlinesAndLines = featureTypes.line && (featureTypes.point || featureTypes.polygon);
      const pointOutlinesOff = Boolean(
        featureTypes.point && !featureTypes.line && !featureTypes.polygon && !visConfig.stroked
      );
      const elevationOffsetActive = Boolean(
        layer.config.elevationOffsetField || visConfig.elevationOffset > 0
      );

      // Extruded polygons (height or elevation offset, with the fill on) draw no outlines. The
      // elevation offset turns off point outlines too; height keeps them, so the switch still
      // matters for points.
      const polygonOutlinesHidden = Boolean(featureTypes.polygon && layer.isExtruded());
      const outlinesHidden =
        Boolean(elevationOffsetActive && visConfig.filled) ||
        Boolean(polygonOutlinesHidden && !featureTypes.point);
      const polygonStrokeDisabled = Boolean(
        featureTypes.polygon && !featureTypes.line && outlinesHidden
      );
      const hoverOutlineOnly = pointOutlinesOff && visConfig.allowHover && !layer.isExtruded();
      const pointWidthDisabled = pointOutlinesOff && !hoverOutlineOnly;

      return (
        <StyledLayerVisualConfigurator>
          {/* Fill Color */}
          {featureTypes.polygon || featureTypes.point ? (
            <LayerConfigGroup
              {...layer.visConfigSettings.filled}
              {...visConfiguratorProps}
              label="layer.fillColor"
            >
              <ChannelByValueSelector
                channel={layer.visualChannels.color}
                {...layerChannelConfigProps}
              />
              {layer.config.colorField ? (
                <LayerColorRangeSelector {...visConfiguratorProps} />
              ) : (
                <LayerColorSelector {...layerConfiguratorProps} />
              )}
              <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
            </LayerConfigGroup>
          ) : null}

          {/* stroke color */}
          <LayerConfigGroup
            {...(featureTypes.line ? {} : layer.visConfigSettings.stroked)}
            {...visConfiguratorProps}
            label="layer.strokeColor"
            disabled={polygonStrokeDisabled}
          >
            {hasOutlinesAndLines ? (
              <VisConfigSwitch
                {...visConfiguratorProps}
                {...layer.visConfigSettings.stroked}
                label="layer.outline"
                disabled={outlinesHidden}
              />
            ) : null}
            <ChannelByValueSelector
              channel={layer.visualChannels.strokeColor}
              {...layerChannelConfigProps}
            />
            {layer.config.strokeColorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} property="strokeColorRange" />
            ) : (
              <LayerColorSelector
                {...visConfiguratorProps}
                selectedColor={layer.config.visConfig.strokeColor}
                property="strokeColor"
              />
            )}
            <VisConfigSlider {...layer.visConfigSettings.strokeOpacity} {...visConfiguratorProps} />
          </LayerConfigGroup>
          {polygonOutlinesHidden ? (
            <StyledConfigGroupHint>
              <FormattedMessage
                id={
                  visConfig.enable3d
                    ? 'layer.polygonOutlineHeightHint'
                    : 'layer.polygonOutlineElevationOffsetHint'
                }
              />
            </StyledConfigGroupHint>
          ) : null}

          {/* Stroke Width */}
          <LayerConfigGroup
            {...visConfiguratorProps}
            {...(featureTypes.polygon && !featureTypes.line ? layer.visConfigSettings.stroked : {})}
            label={hoverOutlineOnly ? 'layer.hoverOutlineWidth' : 'layer.strokeWidth'}
            collapsible
            disabled={pointWidthDisabled || polygonStrokeDisabled}
          >
            <div inert={getInertAttribute(pointWidthDisabled)}>
              <VisConfigSlider
                {...(layer.config.sizeField
                  ? layer.visConfigSettings.sizeRange
                  : layer.visConfigSettings.thickness)}
                {...visConfiguratorProps}
                label={hoverOutlineOnly ? 'layer.hoverOutlineWidth' : false}
                hideLabel
              />
              <ConfigGroupCollapsibleContent>
                <ChannelByValueSelector
                  channel={layer.visualChannels.size}
                  {...layerChannelConfigProps}
                />
              </ConfigGroupCollapsibleContent>
            </div>
          </LayerConfigGroup>

          {featureTypes.line ? (
            <LayerConfigGroup
              {...layer.visConfigSettings.dashedLines}
              {...visConfiguratorProps}
              collapsible
            >
              <ConfigGroupCollapsibleContent>
                <VisConfigSlider
                  {...layer.visConfigSettings.dashLength}
                  {...visConfiguratorProps}
                />
                <VisConfigSlider {...layer.visConfigSettings.gapLength} {...visConfiguratorProps} />
              </ConfigGroupCollapsibleContent>
            </LayerConfigGroup>
          ) : null}

          {/* Fill pattern */}
          {featureTypes.polygon ? (
            <LayerConfigGroup
              label="layerVisConfigs.fillPattern"
              collapsible
              disabled={!visConfig.filled}
            >
              {/* With a pattern field, the layer's pattern is set as "Other values" below. */}
              {layer.config.fillPatternField ? null : (
                <FillPatternSelector
                  layer={layer}
                  disabled={!visConfig.filled}
                  onChange={visConfiguratorProps.onChange}
                />
              )}
              {/* The group only blocks the mouse; inert also keeps keyboard focus out. */}
              <ConfigGroupCollapsibleContent inert={getInertAttribute(!visConfig.filled)}>
                <ChannelByValueSelector
                  channel={layer.visualChannels.fillPattern}
                  {...layerChannelConfigProps}
                  disabled={!visConfig.filled}
                />
                {layer.config.fillPatternField ? (
                  <FillPatternByValueEditor
                    layer={layer}
                    disabled={!visConfig.filled}
                    onChangeVisConfig={visConfiguratorProps.onChange}
                    onChangeChannel={layerChannelConfigProps.onChange}
                  />
                ) : null}
                {visConfig.fillPattern !== 'solid' || layer.config.fillPatternField ? (
                  <>
                    <VisConfigSlider
                      {...layer.visConfigSettings.fillPatternSpacing}
                      {...visConfiguratorProps}
                      disabled={!visConfig.filled}
                    />
                    <VisConfigSlider
                      {...layer.visConfigSettings.fillPatternThickness}
                      {...visConfiguratorProps}
                      disabled={!visConfig.filled}
                    />
                    <VisConfigSlider
                      {...layer.visConfigSettings.fillPatternAngle}
                      {...visConfiguratorProps}
                      disabled={!visConfig.filled}
                    />
                    <VisConfigSwitch
                      {...layer.visConfigSettings.fillPatternBackground}
                      {...visConfiguratorProps}
                      disabled={!visConfig.filled}
                    />
                  </>
                ) : null}
              </ConfigGroupCollapsibleContent>
            </LayerConfigGroup>
          ) : null}

          {/* Elevation */}
          {featureTypes.polygon ? (
            <LayerConfigGroup
              {...visConfiguratorProps}
              {...layer.visConfigSettings.enable3d}
              disabled={!visConfig.filled}
              collapsible
            >
              <VisConfigSlider
                {...layer.visConfigSettings.elevationScale}
                {...visConfiguratorProps}
                label={false}
              />
              <ConfigGroupCollapsibleContent>
                <ChannelByValueSelector
                  channel={layer.visualChannels.height}
                  {...layerChannelConfigProps}
                />
                <VisConfigSwitch
                  {...layer.visConfigSettings.fixedHeight}
                  {...visConfiguratorProps}
                />
                <VisConfigSwitch
                  {...layer.visConfigSettings.invertHeight}
                  {...visConfiguratorProps}
                />
                <VisConfigSwitch {...visConfiguratorProps} {...layer.visConfigSettings.wireframe} />
              </ConfigGroupCollapsibleContent>
            </LayerConfigGroup>
          ) : null}

          {featureTypes.polygon
            ? this._renderElevationOffset({layer, visConfiguratorProps, layerChannelConfigProps})
            : null}

          {/* Radius */}
          {featureTypes.point ? (
            <LayerConfigGroup label={'layer.radius'} collapsible>
              {!layer.config.radiusField ? (
                <VisConfigSlider
                  {...layer.visConfigSettings.radius}
                  {...visConfiguratorProps}
                  label={false}
                  disabled={Boolean(layer.config.radiusField)}
                />
              ) : (
                <VisConfigSlider
                  {...layer.visConfigSettings.radiusRange}
                  {...visConfiguratorProps}
                  label={false}
                  disabled={!layer.config.radiusField}
                />
              )}
              <ConfigGroupCollapsibleContent>
                <ChannelByValueSelector
                  channel={layer.visualChannels.radius}
                  {...layerChannelConfigProps}
                />
              </ConfigGroupCollapsibleContent>
            </LayerConfigGroup>
          ) : null}

          {/* Interaction */}
          {'allowHover' in layer.visConfigSettings ? (
            <LayerConfigGroup label={'layer.interaction'} collapsible>
              <VisConfigSwitch {...layer.visConfigSettings.allowHover} {...visConfiguratorProps} />
            </LayerConfigGroup>
          ) : null}

          {/* text label */}
          <TextLabelPanel
            id={layer.id}
            aboveAlignment="bottom"
            fields={visConfiguratorProps.fields}
            updateLayerTextLabel={this.props.updateLayerTextLabel}
            textLabel={layer.config.textLabel}
          />
        </StyledLayerVisualConfigurator>
      );
    }

    _render3DLayerConfig({layer, visConfiguratorProps, layerChannelConfigProps}) {
      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup label={'layer.3DModel'} collapsible>
            <ScenegraphModelSelector
              options={SCENEGRAPH_3D_MODEL_OPTIONS}
              selected={layer.config.visConfig.scenegraph}
              customModelUrl={layer.config.visConfig.scenegraphCustomModelUrl}
              onChange={visConfiguratorProps.onChange}
            />
            <ChannelByValueSelector
              channel={layer.visualChannels.model}
              {...layerChannelConfigProps}
            />
            {layer.config.modelField ? (
              <ModelByValueEditor layer={layer} onChange={visConfiguratorProps.onChange} />
            ) : null}
            <VisConfigSwitch
              {...layer.visConfigSettings.scenegraphColorEnabled}
              {...visConfiguratorProps}
            />
            {layer.config.visConfig.scenegraphColorEnabled ? (
              <LayerColorSelector
                {...visConfiguratorProps}
                selectedColor={layer.config.visConfig.scenegraphColor}
                property="scenegraphColor"
              />
            ) : null}
            <VisConfigSlider
              {...layer.visConfigSettings.sizeScale}
              {...visConfiguratorProps}
              disabled={false}
            />
            <VisConfigSlider
              {...layer.visConfigSettings.angleX}
              {...visConfiguratorProps}
              disabled={false}
            />
            <VisConfigSlider
              {...layer.visConfigSettings.angleY}
              {...visConfiguratorProps}
              disabled={false}
            />
            <VisConfigSlider
              {...layer.visConfigSettings.angleZ}
              {...visConfiguratorProps}
              disabled={false}
            />
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderS2LayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      const {
        config: {visConfig}
      } = layer;

      return (
        <StyledLayerVisualConfigurator>
          {/* Color */}
          <LayerConfigGroup
            {...layer.visConfigSettings.filled}
            {...visConfiguratorProps}
            label="layer.fillColor"
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.color}
              {...layerChannelConfigProps}
            />
            {layer.config.colorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} />
            ) : (
              <LayerColorSelector {...layerConfiguratorProps} />
            )}
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>

          {/* Stroke */}
          <LayerConfigGroup
            {...layer.visConfigSettings.stroked}
            {...visConfiguratorProps}
            label="layer.strokeColor"
            collapsible
          >
            {layer.config.strokeColorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} property="strokeColorRange" />
            ) : (
              <LayerColorSelector
                {...visConfiguratorProps}
                selectedColor={layer.config.visConfig.strokeColor}
                property="strokeColor"
              />
            )}
            <ChannelByValueSelector
              channel={layer.visualChannels.strokeColor}
              {...layerChannelConfigProps}
            />
          </LayerConfigGroup>

          {/* Stroke Width */}
          <LayerConfigGroup {...visConfiguratorProps} label="layer.strokeWidth" collapsible>
            {layer.config.sizeField ? (
              <VisConfigSlider
                {...layer.visConfigSettings.sizeRange}
                {...visConfiguratorProps}
                label={false}
              />
            ) : (
              <VisConfigSlider
                {...layer.visConfigSettings.thickness}
                {...visConfiguratorProps}
                label={false}
              />
            )}
            <ConfigGroupCollapsibleContent>
              <ChannelByValueSelector
                channel={layer.visualChannels.size}
                {...layerChannelConfigProps}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {/* Elevation */}
          <LayerConfigGroup
            {...visConfiguratorProps}
            {...layer.visConfigSettings.enable3d}
            disabled={!visConfig.filled}
            collapsible
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.height}
              {...layerChannelConfigProps}
            />
            <VisConfigSlider
              {...layer.visConfigSettings.elevationScale}
              {...visConfiguratorProps}
              label={'layerVisConfigs.heightMultiplier'}
            />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider
                {...layer.visConfigSettings.heightRange}
                {...visConfiguratorProps}
                label="layerVisConfigs.heightRange"
              />
              <VisConfigSwitch {...layer.visConfigSettings.fixedHeight} {...visConfiguratorProps} />
              <VisConfigSwitch {...visConfiguratorProps} {...layer.visConfigSettings.wireframe} />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderGeohashLayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      return this._renderA5LayerConfig({
        layer,
        visConfiguratorProps,
        layerConfiguratorProps,
        layerChannelConfigProps
      });
    }

    _renderA5LayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      const {
        config: {visConfig}
      } = layer;

      return (
        <StyledLayerVisualConfigurator>
          {/* Color */}
          <LayerConfigGroup
            {...layer.visConfigSettings.filled}
            {...visConfiguratorProps}
            label="layer.fillColor"
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.color}
              {...layerChannelConfigProps}
            />
            {layer.config.colorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} />
            ) : (
              <LayerColorSelector {...layerConfiguratorProps} />
            )}
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>

          {/* Stroke */}
          <LayerConfigGroup
            {...layer.visConfigSettings.stroked}
            {...visConfiguratorProps}
            label="layer.strokeColor"
            collapsible
          >
            {layer.config.strokeColorField ? (
              <LayerColorRangeSelector {...visConfiguratorProps} property="strokeColorRange" />
            ) : (
              <LayerColorSelector
                {...visConfiguratorProps}
                selectedColor={layer.config.visConfig.strokeColor}
                property="strokeColor"
              />
            )}
            <ChannelByValueSelector
              channel={layer.visualChannels.strokeColor}
              {...layerChannelConfigProps}
            />
          </LayerConfigGroup>

          {/* Stroke Width */}
          <LayerConfigGroup {...visConfiguratorProps} label="layer.strokeWidth" collapsible>
            {layer.config.sizeField ? (
              <VisConfigSlider
                {...layer.visConfigSettings.sizeRange}
                {...visConfiguratorProps}
                label={false}
              />
            ) : (
              <VisConfigSlider
                {...layer.visConfigSettings.thickness}
                {...visConfiguratorProps}
                label={false}
              />
            )}
            <ConfigGroupCollapsibleContent>
              <ChannelByValueSelector
                channel={layer.visualChannels.size}
                {...layerChannelConfigProps}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>

          {/* Elevation */}
          <LayerConfigGroup
            {...visConfiguratorProps}
            {...layer.visConfigSettings.enable3d}
            disabled={!visConfig.filled}
            collapsible
          >
            <ChannelByValueSelector
              channel={layer.visualChannels.height}
              {...layerChannelConfigProps}
            />
            <VisConfigSlider
              {...layer.visConfigSettings.elevationScale}
              {...visConfiguratorProps}
              label={'layerVisConfigs.heightMultiplier'}
            />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider
                {...layer.visConfigSettings.heightRange}
                {...visConfiguratorProps}
                label="layerVisConfigs.heightRange"
              />
              <VisConfigSwitch {...layer.visConfigSettings.fixedHeight} {...visConfiguratorProps} />
              <VisConfigSwitch {...visConfiguratorProps} {...layer.visConfigSettings.wireframe} />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderTile3dLayerConfig({layer, dataset, visConfiguratorProps, layerConfiguratorProps}) {
      const metadata = (dataset?.metadata || {}) as Tile3DDatasetMetadata;
      const {updateDatasetProps: onUpdateDatasetProps} = this.props;
      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup label={'layer.apiKey'}>
            <LayerApiKeyInput
              accessToken={metadata.tile3dAccessToken}
              loadError={
                (layer as {tilesetLoadError?: 'token' | 'generic' | null}).tilesetLoadError
              }
              onCommit={token => {
                const dataId = layer.config.dataId;
                if (!dataId || !onUpdateDatasetProps) {
                  return;
                }
                onUpdateDatasetProps(dataId, {metadata: {tile3dAccessToken: token}});
              }}
            />
          </LayerConfigGroup>
          <LayerConfigGroup label={'layer.appearance'}>
            <LayerColorSelector {...layerConfiguratorProps} />
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
            <VisConfigSlider {...layer.visConfigSettings.pointSize} {...visConfiguratorProps} />
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderBitmapLayerConfig({layer, dataset, visConfiguratorProps}) {
      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup label={'layer.imageSource'} collapsible>
            {/* The key resets the URL field when the layer switches to another dataset. */}
            <BitmapImageSourceSection
              key={dataset?.id}
              dataset={dataset}
              onChange={visConfiguratorProps.onChange}
            />
          </LayerConfigGroup>
          <LayerConfigGroup label={'layer.appearance'}>
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>
          <LayerConfigGroup label={'layer.placement'}>
            <BitmapEditModeSelector layer={layer} onChange={visConfiguratorProps.onChange} />
            {layer.config.visConfig.editBounds && (
              <AlignModeContainer>
                <AlignModeStatus $highlight>
                  <FormattedMessage id="layerVisConfigs.bitmapMoveHelp" />
                </AlignModeStatus>
              </AlignModeContainer>
            )}
            {layer.config.visConfig.alignMode && (
              <BitmapAlignModeUI layer={layer} onChange={visConfiguratorProps.onChange} />
            )}
            {layer.config.visConfig.editWarp && (
              <AlignModeContainer>
                <AlignModeStatus $highlight>
                  <FormattedMessage id="layerVisConfigs.bitmapWarpHelp" />
                </AlignModeStatus>
                <BitmapActionRow>
                  {layer.config.visConfig.warpGrid?.points?.length !== 25 && (
                    <AlignModeResetButton
                      type="button"
                      onClick={() =>
                        visConfiguratorProps.onChange({warpGrid: layer.refineWarpGrid()})
                      }
                    >
                      <FormattedMessage id="layerVisConfigs.refineBitmapGrid" />
                    </AlignModeResetButton>
                  )}
                  {layer.config.visConfig.warpGrid?.points && (
                    <AlignModeResetButton
                      type="button"
                      onClick={() => visConfiguratorProps.onChange({warpGrid: {}})}
                    >
                      <FormattedMessage id="layerVisConfigs.resetBitmapGrid" />
                    </AlignModeResetButton>
                  )}
                </BitmapActionRow>
              </AlignModeContainer>
            )}
            <VisConfigSlider {...layer.visConfigSettings.rotation} {...visConfiguratorProps} />
            <VisConfigSlider
              {...layer.visConfigSettings.elevationOffset}
              {...visConfiguratorProps}
              description={undefined}
            />
            <BitmapFitToViewButton
              imageUrl={(dataset?.metadata as BitmapDatasetMetadata | undefined)?.imageUrl}
              mapState={this.props.mapState}
              onChange={visConfiguratorProps.onChange}
            />
          </LayerConfigGroup>
          <LayerConfigGroup label={'layer.bounds'} collapsible>
            <VisConfigSwitch {...layer.visConfigSettings.showBounds} {...visConfiguratorProps} />
            {/* Typed coordinates are for fine-tuning; placement usually happens on the map. */}
            <ConfigGroupCollapsibleContent>
              <BitmapBoundsSliders
                key={layer.id}
                layer={layer}
                onChange={visConfiguratorProps.onChange}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderWmsLayerConfig({
      layer,
      visConfiguratorProps,
      layerChannelConfigProps,
      layerConfiguratorProps
    }) {
      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup label={'layer.service'}>
            <PanelLabel>
              <FormattedMessage id={'layer.layer'} />
            </PanelLabel>
            <ItemSelector
              selectedItems={layer.config.visConfig.wmsLayer}
              options={layerChannelConfigProps.dataset.metadata.layers}
              displayOption="title"
              getOptionValue="name"
              multiSelect={false}
              searchable={false}
              onChange={value => {
                if (!value) {
                  return;
                }
                const selectedLayer = layerChannelConfigProps.dataset.metadata.layers.find(
                  l => l.name === value
                );
                if (!selectedLayer) {
                  return;
                }

                layerConfiguratorProps.onChange({
                  visConfig: {
                    ...layer.config.visConfig,
                    wmsLayer: selectedLayer
                  }
                });
              }}
            />
          </LayerConfigGroup>
          <LayerConfigGroup label={'layer.appearance'}>
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
            <VisConfigSwitch
              label={'layerVisConfigs.transparentBackground'}
              {...layer.visConfigSettings.transparent}
              {...visConfiguratorProps}
              property="transparent"
            />
          </LayerConfigGroup>
          <LayerConfigGroup
            {...visConfiguratorProps}
            label={'layer.interaction'}
            collapsible={false}
          >
            <VisConfigSwitch {...visConfiguratorProps} {...layer.visConfigSettings.allowHover} />
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderArcgisImageLayerConfig({layer, dataset, visConfiguratorProps}) {
      const {layers = [], queryable} = dataset?.metadata ?? {};
      const selectedName = layer.config.visConfig.arcgisLayer?.name ?? '';

      return (
        <StyledLayerVisualConfigurator>
          {layers.length > 1 ? (
            <LayerConfigGroup label={'layer.service'}>
              <PanelLabel>
                <FormattedMessage id={'layer.layer'} />
              </PanelLabel>
              <ItemSelector
                selectedItems={layers.find(({name}) => name === selectedName) ?? null}
                options={layers}
                displayOption="title"
                getOptionValue="name"
                multiSelect={false}
                searchable={layers.length > 10}
                onChange={value => {
                  // The default view has an empty name.
                  const arcgisLayer = layers.find(({name}) => name === value);
                  if (arcgisLayer) {
                    visConfiguratorProps.onChange({arcgisLayer});
                  }
                }}
              />
            </LayerConfigGroup>
          ) : null}
          <LayerConfigGroup label={'layer.appearance'}>
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
            <VisConfigSwitch {...layer.visConfigSettings.transparent} {...visConfiguratorProps} />
          </LayerConfigGroup>
          {queryable ? (
            <LayerConfigGroup label={'layer.interaction'}>
              <VisConfigSwitch {...layer.visConfigSettings.allowHover} {...visConfiguratorProps} />
            </LayerConfigGroup>
          ) : null}
        </StyledLayerVisualConfigurator>
      );
    }

    _renderZarrLayerConfig({layer, dataset, visConfiguratorProps}) {
      const {visConfig} = layer.config;
      const metadata = dataset?.metadata ?? {};
      const variables = metadata.variables ?? [];
      const selectedPath = visConfig.zarrVariable ?? metadata.variable;
      const activeVariable = variables.find(v => v.path === selectedPath) ?? variables[0] ?? null;
      const animatedDimensions = isExplicitZarrAxis(visConfig.zarrAxis)
        ? getZarrAxisDimensions(visConfig.zarrAxis)
        : [activeVariable?.timeDimension?.name];
      const pinnableDims = (activeVariable?.nonSpatialDims ?? []).filter(
        dim => !animatedDimensions.includes(dim.name)
      );
      const dimensionIndexes = visConfig.dimensionIndexes ?? {};

      return (
        <StyledLayerVisualConfigurator>
          {variables.length > 1 ? (
            <LayerConfigGroup label={'layer.variable'}>
              <ItemSelector
                className="zarr-variable-selector"
                selectedItems={activeVariable}
                options={variables}
                displayOption="displayName"
                getOptionValue="path"
                multiSelect={false}
                searchable={variables.length > 10}
                onChange={value => {
                  if (typeof value !== 'string') {
                    return;
                  }
                  visConfiguratorProps.onChange({zarrVariable: value, zarrFrame: 0});
                }}
              />
            </LayerConfigGroup>
          ) : null}
          <LayerConfigGroup label={'layer.color'} collapsible>
            <LayerColorRangeSelector {...visConfiguratorProps} />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider
                {...layer.visConfigSettings.rescale}
                {...visConfiguratorProps}
                layer={{
                  ...layer,
                  config: {
                    ...layer.config,
                    visConfig: {
                      ...visConfig,
                      rescale: visConfig.rescale ?? layer.visConfigSettings.rescale.range
                    }
                  }
                }}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
          <LayerConfigGroup label={'layer.appearance'}>
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>
          <LayerConfigGroup label={'layerVisConfigs.zarrAxis'}>
            <ZarrAxisSelector
              variable={activeVariable}
              config={visConfig.zarrAxis}
              pins={dimensionIndexes}
              onChange={visConfiguratorProps.onChange}
            />
          </LayerConfigGroup>
          {pinnableDims.length ? (
            <LayerConfigGroup label={'layer.dimensions'} collapsible>
              {pinnableDims.map(dim => {
                const options = Array.from({length: dim.size}, (_, index) => ({
                  index,
                  label: formatZarrCoordinate(dim, index)
                }));
                const selectedIndex = Math.min(dimensionIndexes[dim.name] ?? 0, dim.size - 1);
                return (
                  <div key={dim.name}>
                    <PanelLabel>{dim.name}</PanelLabel>
                    <ItemSelector
                      className="zarr-dimension-selector"
                      selectedItems={options[selectedIndex] ?? null}
                      options={options}
                      displayOption="label"
                      getOptionValue="index"
                      multiSelect={false}
                      searchable={dim.size > 10}
                      onChange={index =>
                        visConfiguratorProps.onChange({
                          dimensionIndexes: {...dimensionIndexes, [dim.name]: index},
                          zarrFrame: 0
                        })
                      }
                    />
                  </div>
                );
              })}
            </LayerConfigGroup>
          ) : null}
          <LayerConfigGroup
            {...visConfiguratorProps}
            label={'layer.interaction'}
            collapsible={false}
          >
            <VisConfigSwitch {...visConfiguratorProps} {...layer.visConfigSettings.allowHover} />
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _contourValueRange = createSelector(
      (dataContainer: Datasets[string]['dataContainer'] | undefined) => dataContainer,
      (_dataContainer, valueAccessor: Field['valueAccessor'] | undefined) => valueAccessor,
      (_dataContainer, _valueAccessor, dataRevision: number | undefined) => dataRevision,
      (dataContainer, valueAccessor): [number, number] | null => {
        if (!dataContainer || !valueAccessor) return null;
        let minimum = Infinity;
        let maximum = -Infinity;
        for (let index = 0; index < dataContainer.numRows(); index++) {
          const value = valueAccessor({index});
          if (Number.isFinite(value)) {
            minimum = Math.min(minimum, value);
            maximum = Math.max(maximum, value);
          }
        }
        return minimum <= maximum ? [minimum, maximum] : null;
      }
    );

    _renderContourLayerConfig({layer, dataset, visConfiguratorProps, layerConfiguratorProps}) {
      const {visConfigSettings: settings, config} = layer;
      const contourColor = colorMaybeToRGB(config.visConfig.contourColor);
      const valueColumn = config.columns[CONTOUR_WEIGHT_COLUMN].value;
      let valueRange = layer.meta.contourDomain;
      if (valueColumn) {
        const columnRange = this._contourValueRange(
          dataset?.dataContainer,
          dataset?.getColumnField(valueColumn)?.valueAccessor,
          dataset?.dataRevision
        );
        // Empty cells contribute zero, so the surface can extend beyond the raw weights.
        valueRange =
          columnRange && valueRange
            ? [Math.min(columnRange[0], valueRange[0]), Math.max(columnRange[1], valueRange[1])]
            : columnRange;
      }
      const hasValueRange = valueRange && valueRange[0] < valueRange[1];
      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup
            label="columns.contour.weight"
            description="layerVisConfigs.contour.weightDescription"
          >
            <FieldSelector
              fields={layerConfiguratorProps.fields}
              filterFieldTypes={['integer', 'real']}
              value={valueColumn}
              placeholder="columns.contour.density"
              erasable
              onSelect={field =>
                layerConfiguratorProps.onChange({
                  columns: layer.assignColumn(CONTOUR_WEIGHT_COLUMN, field)
                })
              }
            />
          </LayerConfigGroup>
          <LayerConfigGroup label="layer.color" collapsible>
            <VisConfigSwitch {...settings.colorByLevel} {...visConfiguratorProps} />
            {config.visConfig.colorByLevel ? (
              <LayerColorRangeSelector
                {...visConfiguratorProps}
                onChange={({colorRange}) =>
                  visConfiguratorProps.onChange({
                    colorRange: {
                      ...colorRange,
                      colorLegends: config.visConfig.colorRange.colorLegends
                    }
                  })
                }
              />
            ) : (
              <LayerColorSelector {...layerConfiguratorProps} />
            )}
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider {...settings.opacity} {...visConfiguratorProps} />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
          <LayerConfigGroup
            label="layerVisConfigs.contour.levelsGroup"
            collapsible
            expanded={config.visConfig.customRange}
          >
            <VisConfigSlider {...settings.levels} {...visConfiguratorProps} />
            <ConfigGroupCollapsibleContent>
              <VisConfigSwitch
                {...settings.customRange}
                {...visConfiguratorProps}
                onChange={({customRange}) =>
                  visConfiguratorProps.onChange(
                    customRange && hasValueRange
                      ? {customRange, minimum: valueRange[0], maximum: valueRange[1]}
                      : {customRange}
                  )
                }
              />
              {config.visConfig.customRange ? (
                <div className="contour-level-range">
                  {hasValueRange ? (
                    <ContourRangeSlider
                      key={JSON.stringify([config.dataId, valueColumn, valueRange])}
                      {...visConfiguratorProps}
                      range={valueRange}
                    />
                  ) : (
                    <FormattedMessage id="layerVisConfigs.contour.noValueRange" />
                  )}
                </div>
              ) : null}
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
          <LayerConfigGroup label="layerVisConfigs.contour.surface" collapsible>
            <VisConfigSlider {...settings.smoothing} {...visConfiguratorProps} />
            <VisConfigSwitch {...settings.enable3d} {...visConfiguratorProps} />
            {config.visConfig.enable3d ? (
              <VisConfigSlider {...settings.elevationScale} {...visConfiguratorProps} />
            ) : null}
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider {...settings.gridResolution} {...visConfiguratorProps} />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
          <LayerConfigGroup
            {...settings.filled}
            {...visConfiguratorProps}
            label="layerVisConfigs.contour.fillGroup"
          >
            <div inert={getInertAttribute(!config.visConfig.filled)}>
              <VisConfigSlider {...settings.fillOpacity} {...visConfiguratorProps} />
            </div>
          </LayerConfigGroup>
          <LayerConfigGroup {...settings.stroked} {...visConfiguratorProps} label="layer.outline">
            <div inert={getInertAttribute(!config.visConfig.stroked)}>
              <ContourOutlineColorRow>
                <Switch
                  id={`${layer.id}-contourColor-switch`}
                  checked={Boolean(contourColor)}
                  label={<FormattedMessage id={settings.contourColor.label} />}
                  onChange={event =>
                    visConfiguratorProps.onChange({
                      contourColor: event.target.checked ? config.color : null
                    })
                  }
                />
                {contourColor ? (
                  <LayerColorSelector
                    {...visConfiguratorProps}
                    property="contourColor"
                    selectedColor={contourColor}
                  />
                ) : null}
              </ContourOutlineColorRow>
              <VisConfigSlider {...settings.thickness} {...visConfiguratorProps} />
            </div>
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderEmitterLayerConfig({
      layer,
      visConfiguratorProps,
      layerConfiguratorProps,
      layerChannelConfigProps
    }) {
      const {visConfigSettings: settings, visualChannels, config} = layer;
      const effectOptions = (settings.effect.options || []).map(id => ({
        id,
        label: <FormattedMessage id={`layerVisConfigs.emitter.effects.${id}`} />
      }));
      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup label={settings.effect.label}>
            <SidePanelSection>
              <ItemSelector
                selectedItems={effectOptions.find(({id}) => id === config.visConfig.effect)}
                options={effectOptions}
                displayOption="label"
                getOptionValue="id"
                multiSelect={false}
                searchable={false}
                onChange={effect => layerConfiguratorProps.onChange(layer.getEffectConfig(effect))}
              />
            </SidePanelSection>
            <VisConfigSlider {...settings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>
          {layer.effectParts.map(({label, property}, index) => (
            <LayerConfigGroup
              key={label}
              label={label}
              property={property}
              {...visConfiguratorProps}
            >
              {/* The first part is the one that takes the layer color. */}
              {index === 0 ? <LayerColorSelector {...layerConfiguratorProps} /> : null}
            </LayerConfigGroup>
          ))}
          <LayerConfigGroup label="layerVisConfigs.height">
            {config.heightField ? (
              <VisConfigSlider {...settings.emissionHeightRange} {...visConfiguratorProps} />
            ) : (
              <VisConfigSlider {...settings.emissionHeight} {...visConfiguratorProps} />
            )}
            <ChannelByValueSelector channel={visualChannels.height} {...layerChannelConfigProps} />
          </LayerConfigGroup>
          {layer.usesWidth ? (
            <LayerConfigGroup label={`layerVisConfigs.emitter.effects.${config.visConfig.effect}`}>
              {[
                {
                  setting: settings.sourceWidth,
                  column: 'width',
                  name: layer.usesFacing ? 'width' : 'diameter'
                },
                ...(layer.usesFacing
                  ? [{setting: settings.sourceFacing, column: 'facing', name: 'facing'}]
                  : [])
              ].map(({setting, column, name}) => (
                <div key={column}>
                  <VisConfigSlider
                    {...setting}
                    {...visConfiguratorProps}
                    label={`layerVisConfigs.emitter.${name}`}
                  />
                  <SidePanelSection>
                    <PanelLabelWrapper>
                      <PanelLabel>
                        <FormattedMessage id={`layerVisConfigs.emitter.${name}Column`} />
                      </PanelLabel>
                      <InfoHelper
                        description="layerVisConfigs.emitter.columnDescription"
                        id={`${layer.id}-${column}-column`}
                      />
                    </PanelLabelWrapper>
                    <FieldSelector
                      fields={layerConfiguratorProps.fields}
                      filterFieldTypes={['integer', 'real']}
                      value={config.columns[column]?.value}
                      erasable
                      onSelect={field =>
                        layerConfiguratorProps.onChange({
                          columns: layer.assignColumn(column, field)
                        })
                      }
                    />
                  </SidePanelSection>
                </div>
              ))}
            </LayerConfigGroup>
          ) : null}
          <LayerConfigGroup label="layerVisConfigs.emitter.emission">
            {config.intensityField ? (
              <VisConfigSlider {...settings.emissionIntensityRange} {...visConfiguratorProps} />
            ) : (
              <VisConfigSlider {...settings.emissionIntensity} {...visConfiguratorProps} />
            )}
            <ChannelByValueSelector
              channel={visualChannels.intensity}
              {...layerChannelConfigProps}
            />
            <VisConfigSlider {...settings.particlesPerEmitter} {...visConfiguratorProps} />
          </LayerConfigGroup>
          <LayerConfigGroup label="layerVisConfigs.emitter.wind">
            <VisConfigSlider
              {...settings.windDirection}
              {...visConfiguratorProps}
              disabled={!layer.usesWind}
            />
            <VisConfigSlider
              {...settings.windStrength}
              {...visConfiguratorProps}
              disabled={!layer.usesWind}
            />
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderFlowFieldLayerConfig({layer, visConfiguratorProps, layerConfiguratorProps}) {
      const colorBySpeed = Boolean(layer.config.visConfig.colorBySpeed);
      const showTrails = layer.config.visConfig.showTrails !== false;
      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup label="layer.color">
            <VisConfigSwitch {...layer.visConfigSettings.colorBySpeed} {...visConfiguratorProps} />
            {colorBySpeed ? (
              <LayerColorRangeSelector {...visConfiguratorProps} property="colorRange" />
            ) : (
              <LayerColorSelector {...layerConfiguratorProps} />
            )}
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>
          <LayerConfigGroup label="layerVisConfigs.flowField.streamlines" collapsible>
            <VisConfigSlider
              {...layer.visConfigSettings.linesPerScreen}
              {...visConfiguratorProps}
            />
            <VisConfigSwitch {...layer.visConfigSettings.showTrails} {...visConfiguratorProps} />
            <VisConfigSlider
              {...layer.visConfigSettings.strokeWidth}
              {...visConfiguratorProps}
              disabled={!showTrails}
            />
            <VisConfigSlider
              {...layer.visConfigSettings.trailLength}
              {...visConfiguratorProps}
              disabled={!showTrails}
            />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider
                {...layer.visConfigSettings.zoomResponse}
                {...visConfiguratorProps}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
          <LayerConfigGroup label="layerVisConfigs.flowField.animation">
            <VisConfigSlider {...layer.visConfigSettings.cycleSeconds} {...visConfiguratorProps} />
            <VisConfigSlider {...layer.visConfigSettings.lineLifetime} {...visConfiguratorProps} />
            <VisConfigSwitch {...layer.visConfigSettings.seamlessLoop} {...visConfiguratorProps} />
          </LayerConfigGroup>
          <LayerConfigGroup
            {...visConfiguratorProps}
            label="layer.3DModel"
            collapsible
            property="scenegraphEnabled"
          >
            <ScenegraphModelSelector
              selected={layer.config.visConfig.scenegraph}
              customModelUrl={layer.config.visConfig.scenegraphCustomModelUrl}
              disabled={!layer.config.visConfig.scenegraphEnabled}
              onChange={visConfiguratorProps.onChange}
            />
            {layer.config.visConfig.scenegraphEnabled ? (
              <ConfigGroupCollapsibleContent>
                <VisConfigSwitch
                  {...layer.visConfigSettings.scenegraphColorEnabled}
                  {...visConfiguratorProps}
                />
                {layer.config.visConfig.scenegraphColorEnabled ? (
                  <>
                    <VisConfigSwitch
                      {...layer.visConfigSettings.scenegraphUseTrailColor}
                      {...visConfiguratorProps}
                    />
                    {!layer.config.visConfig.scenegraphUseTrailColor ? (
                      <LayerColorSelector
                        {...visConfiguratorProps}
                        selectedColor={layer.config.visConfig.scenegraphColor}
                        property="scenegraphColor"
                      />
                    ) : null}
                  </>
                ) : null}
                <VisConfigSlider {...layer.visConfigSettings.sizeScale} {...visConfiguratorProps} />
                <VisConfigSlider
                  {...layer.visConfigSettings.adjustRoll}
                  {...visConfiguratorProps}
                />
                <VisConfigSlider
                  {...layer.visConfigSettings.adjustPitch}
                  {...visConfiguratorProps}
                />
                <VisConfigSlider {...layer.visConfigSettings.adjustYaw} {...visConfiguratorProps} />
              </ConfigGroupCollapsibleContent>
            ) : null}
          </LayerConfigGroup>
          <LayerConfigGroup label="layerVisConfigs.flowField.field" collapsible>
            <VisConfigSlider {...layer.visConfigSettings.smoothing} {...visConfiguratorProps} />
            <ConfigGroupCollapsibleContent>
              <VisConfigSlider
                {...layer.visConfigSettings.gridResolution}
                {...visConfiguratorProps}
              />
              <VisConfigSlider
                {...layer.visConfigSettings.elevationMultiplier}
                {...visConfiguratorProps}
              />
              <VisConfigSwitch {...layer.visConfigSettings.debugGrid} {...visConfiguratorProps} />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    _renderFlowLayerConfig({layer, visConfiguratorProps, layerConfiguratorProps}) {
      const {visConfig} = layer.config;
      const renderingModeOptions = (
        layer.visConfigSettings.flowLinesRenderingMode?.options || []
      ).map(mode => ({
        id: mode,
        label: FLOW_RENDERING_MODE_LABELS[mode] || mode
      }));
      const selectedRenderingMode = renderingModeOptions.find(
        ({id}) => id === visConfig.flowLinesRenderingMode
      );

      return (
        <StyledLayerVisualConfigurator>
          <LayerConfigGroup label="columns.flow.count">
            <FieldSelector
              fields={layerConfiguratorProps.fields}
              filterFieldTypes={['integer', 'real']}
              value={layer.config.columns[FLOW_COUNT_COLUMN]?.value}
              erasable
              onSelect={field =>
                layerConfiguratorProps.onChange({
                  columns: layer.assignColumn(FLOW_COUNT_COLUMN, field)
                })
              }
            />
          </LayerConfigGroup>
          <LayerConfigGroup label={'layer.color'}>
            <LayerColorRangeSelector {...visConfiguratorProps} property="colorRange" />
            <VisConfigSwitch
              {...layer.visConfigSettings.darkBaseMapEnabled}
              {...visConfiguratorProps}
            />
            <VisConfigSlider {...layer.visConfigSettings.opacity} {...visConfiguratorProps} />
          </LayerConfigGroup>
          <LayerConfigGroup
            {...visConfiguratorProps}
            label={'layerVisConfigs.flow.fade'}
            collapsible={false}
            property="flowFadeEnabled"
          >
            <VisConfigSlider
              {...layer.visConfigSettings.flowFadeAmount}
              {...visConfiguratorProps}
              disabled={!layer.config.visConfig.flowFadeEnabled}
              label={false}
            />
          </LayerConfigGroup>
          <LayerConfigGroup label={'layerVisConfigs.flow.display'} collapsible>
            <SidePanelSection>
              <PanelLabel>
                <FormattedMessage id={'layerVisConfigs.flow.renderingMode'} />
              </PanelLabel>
              <ItemSelector
                selectedItems={selectedRenderingMode}
                options={renderingModeOptions}
                displayOption="label"
                getOptionValue="id"
                multiSelect={false}
                searchable={false}
                onChange={value => visConfiguratorProps.onChange({flowLinesRenderingMode: value})}
              />
            </SidePanelSection>
            <VisConfigSlider
              {...layer.visConfigSettings.flowLineThicknessScale}
              {...visConfiguratorProps}
            />
            {visConfig.flowLinesRenderingMode === 'curved' ? (
              <VisConfigSlider
                {...layer.visConfigSettings.flowLineCurviness}
                {...visConfiguratorProps}
              />
            ) : null}
            <VisConfigSwitch
              {...layer.visConfigSettings.flowClusteringEnabled}
              {...visConfiguratorProps}
            />
            <ConfigGroupCollapsibleContent>
              <VisConfigSwitch
                {...layer.visConfigSettings.flowLocationTotalsEnabled}
                {...visConfiguratorProps}
              />
              <VisConfigSwitch
                {...layer.visConfigSettings.flowAdaptiveScalesEnabled}
                {...visConfiguratorProps}
              />
              <VisConfigSlider
                {...layer.visConfigSettings.maxTopFlowsDisplayNum}
                {...visConfiguratorProps}
                label={'layerVisConfigs.flow.maxTopFlowsDisplayNum'}
              />
            </ConfigGroupCollapsibleContent>
          </LayerConfigGroup>
        </StyledLayerVisualConfigurator>
      );
    }

    handleSelectColumnMode = (key: string) => {
      const {updateLayerConfig} = this.props;
      updateLayerConfig({columnMode: key});
    };

    setTooltipFields = (selected: unknown) => {
      const {updateLayerConfig} = this.props;
      if (Array.isArray(selected)) {
        updateLayerConfig({tooltipFields: selected.map(field => field.name)});
      }
    };

    render() {
      const {
        layer,
        datasets,
        openModal,
        updateLayerConfig,
        layerTypeOptions,
        updateLayerType,
        disableTypeSelect = false
      } = this.props;
      const {fields = [], fieldPairs = undefined} = layer.config.dataId
        ? datasets[layer.config.dataId] || {}
        : {};
      const {config} = layer;

      const visConfiguratorProps = getVisConfiguratorProps(this.props);
      const layerConfiguratorProps = getLayerConfiguratorProps(this.props);
      const layerChannelConfigProps = getLayerChannelConfigProps(this.props);
      const dataset = getLayerDataset(datasets, layer);
      const renderTemplate = layer.type && `_render${capitalizeFirstLetter(layer.type)}LayerConfig`;

      // show only datasets that can be used by the layer
      const sourceDataSelectorOptions = Object.keys(datasets).reduce(
        (acc, id) => (matchDatasetType(datasets[id], layer) ? {...acc, [id]: datasets[id]} : acc),
        {}
      );

      return (
        <StyledLayerConfigurator>
          {layer.layerInfoModal && !layer.supportedColumnModes ? (
            // TODO figure out handler type. String or return type of layer.layerInfoModal ?
            <HowToButton onClick={() => openModal(layer.layerInfoModal as any)} />
          ) : null}
          <LayerConfigGroup
            label={'layer.basic'}
            collapsible
            expanded={!layer.hasAllColumns()}
            expandKey={config.dataId}
          >
            <SourceDataSelector
              datasets={sourceDataSelectorOptions}
              id={layer.id}
              dataId={config.dataId}
              // @ts-ignore
              onSelect={(value: string) => updateLayerConfig({dataId: value})}
            />
            <LayerTypeSelector
              selected={layer.type}
              selectedOption={
                layer.type
                  ? {id: layer.type, label: layer.name || layer.type, icon: layer.layerIcon}
                  : undefined
              }
              disabled={disableTypeSelect}
              options={layerTypeOptions}
              // @ts-ignore
              onSelect={updateLayerType}
            />
            <ConfigGroupCollapsibleContent>
              <LayerColumnModeConfig
                layer={layer}
                supportedColumnModes={getSourceColumnModes(layer)}
                id={layer.id}
                layerConfig={layer.config}
                // TODO figure out handler type. String or return type of layer.layerInfoModal ?
                openModal={openModal as any}
                updateLayerConfig={updateLayerConfig}
                updateLayerType={updateLayerType}
                fields={fields}
                fieldPairs={fieldPairs}
              />
            </ConfigGroupCollapsibleContent>
            {layer.errorMessage ? <LayerErrorMessage errorMessage={layer.errorMessage} /> : null}
          </LayerConfigGroup>
          {renderTemplate &&
            this[renderTemplate] &&
            this[renderTemplate]({
              layer,
              dataset,
              visConfiguratorProps,
              layerChannelConfigProps,
              layerConfiguratorProps
            })}
          {getApplicationConfig().enableLayerTooltipFields &&
          layer.type &&
          fields.length &&
          !NON_FIELD_TOOLTIP_LAYERS.has(layer.type) ? (
            <LayerConfigGroup label="layer.tooltipFields" collapsible>
              <ConfigGroupCollapsibleContent>
                <SidePanelSection>
                  <Switch
                    id={`layer-tooltip-${layer.id}`}
                    label={<FormattedMessage id="layer.customTooltipFields" />}
                    checked={config.tooltipFields !== undefined}
                    onChange={event =>
                      updateLayerConfig({tooltipFields: event.target.checked ? [] : undefined})
                    }
                  />
                </SidePanelSection>
                {config.tooltipFields !== undefined ? (
                  <SidePanelSection>
                    <FieldSelector
                      fields={fields}
                      value={config.tooltipFields}
                      onSelect={this.setTooltipFields}
                      reorderItems={this.setTooltipFields}
                      multiSelect
                      closeOnSelect={false}
                      inputTheme="secondary"
                    />
                  </SidePanelSection>
                ) : null}
              </ConfigGroupCollapsibleContent>
            </LayerConfigGroup>
          ) : null}
        </StyledLayerConfigurator>
      );
    }
  }

  return LayerConfigurator;
}

export const AggregationTypeSelector = ({channel, layer, onChange}: AggregationSelectorProps) => {
  const {field, aggregation, key} = channel;
  const selectedField = layer.config[field];
  const {visConfig} = layer.config;

  // aggregation should only be selectable when field is selected
  const layerAggregationTypes = layer.getAggregationOptions(key);

  const aggregationOptions = AGGREGATION_TYPE_OPTIONS.filter(({id}) =>
    layerAggregationTypes.includes(id)
  );

  const selectedAggregation = aggregation
    ? aggregationOptions.find(({id}) => id === visConfig[aggregation])
    : [];

  return (
    <SidePanelSection>
      <PanelLabel>
        <FormattedMessage
          id={'layer.aggregateBy'}
          values={{
            field: selectedField.displayName
          }}
        />
      </PanelLabel>
      <ItemSelector
        selectedItems={selectedAggregation}
        options={aggregationOptions}
        displayOption="label"
        getOptionValue="id"
        multiSelect={false}
        searchable={false}
        onChange={value =>
          onChange(
            {
              visConfig: {
                ...layer.config.visConfig,
                [aggregation as string]: value
              }
            },
            channel.key
          )
        }
      />
    </SidePanelSection>
  );
};
/* eslint-enable max-params */
