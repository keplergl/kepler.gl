// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState, useCallback, useContext} from 'react';
import styled from 'styled-components';
import MapPopoverContentFactory from './map-popover-content';
import {Pin, ArrowLeft, ArrowRight, CursorPoint, Pencil} from '../common/icons';
import {injectIntl, IntlShape} from 'react-intl';
import {FormattedMessage} from '@kepler.gl/localization';
import {RootContext} from '../context';
import {parseGeoJsonRawFeature} from '@kepler.gl/layers';
import {generateHashId, idToPolygonGeo} from '@kepler.gl/common-utils';
import {VisStateActions} from '@kepler.gl/actions';
import {LAYER_TYPES} from '@kepler.gl/constants';
import {LayerHoverProp, getLayerHoverPropValue} from '@kepler.gl/reducers';
import {ChartConfig, Feature, FeatureSelectionContext} from '@kepler.gl/types';
import {canMutateDatasetSchema, Datasets, formatCellInput} from '@kepler.gl/table';
import {DataRow, getApplicationConfig, sanitizeEditorFeature} from '@kepler.gl/utils';
import {
  FloatingPortal,
  Placement,
  flip,
  offset,
  useClientPoint,
  useFloating,
  useInteractions
} from '@floating-ui/react';

const SELECTABLE_LAYERS: string[] = [LAYER_TYPES.hexagonId, LAYER_TYPES.geojson];
const MAX_WIDTH = 500;
const MAX_HEIGHT = 600;
// Distance between the hovered or pinned point and the popover's nearest corner, on both axes.
const ANCHOR_OFFSET = 20;

// Positioned by floating-ui. Holds the popover body and, when pinned, the anchor leader,
// which has to sit outside the body because the body scrolls and would clip it.
const StyledPopoverFrame = styled.div`
  z-index: 98; /* should be below 99 which is side pane */
`;

const StyledMapPopover = styled.div`
  display: flex;
  flex-direction: column;

  max-width: ${MAX_WIDTH}px;
  max-height: ${MAX_HEIGHT}px;
  padding: 14px;
  & > * + * {
    margin-top: 6px;
  }
  ${props => props.theme.scrollBar};
  font-family: ${props => props.theme.fontFamily};
  font-size: 11px;
  font-weight: 500;
  background-color: ${props => props.theme.panelBackground};
  color: ${props => props.theme.textColor};
  overflow-x: auto;
  box-shadow: ${props => props.theme.panelBoxShadow};

  &:hover {
    background-color: ${props => `${props.theme.panelBackground}`};
  }

  .primary-label {
    color: ${props => props.theme.notificationColors.success};
    font-size: 10px;
  }

  .map-popover__layer-info,
  .coordingate-hover-info {
    & > * + * {
      margin-top: 7px;
    }
  }

  table {
    width: auto;
    display: grid;
    border-collapse: collapse;
    row-gap: 5px;
    column-gap: 5px;
  }

  .coordingate-hover-info > table {
    grid-template-columns: auto auto auto;
  }
  .map-popover__layer-info > table {
    grid-template-columns: auto auto;
  }
  .map-popover__layer-info > table.comparing,
  .map-popover__layer-info > table.donut {
    grid-template-columns: auto auto auto;
  }

  .map-popover__layer-info > table.donut {
    td[colspan='2'] {
      grid-column: span 2;
    }
    td[colspan='3'] {
      grid-column: 1 / -1;
    }
  }

  tbody,
  tr {
    display: contents;
  }

  td {
    border-color: transparent;
    color: ${props => props.theme.textColor};
  }

  td.row__value {
    text-align: right;
    font-weight: 500;
    color: ${props => props.theme.textColorHl};
  }
`;

const PinnedButtons = styled.div`
  display: flex;
  align-self: center;
  align-items: center;
  justify-items: center;
  & > * + * {
    margin-left: 10px;
  }
`;

const PopoverContent = styled.div`
  display: flex;
  flex-direction: column;
  & > * + * {
    margin-top: 12px;
  }
`;

const StyledIcon = styled.div`
  color: ${props => props.theme.activeColor};

  &:hover {
    cursor: pointer;
    color: ${props => props.theme.linkBtnColor};
  }
`;

const StyledIconButton = styled.button<{$active: boolean}>`
  display: flex;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  color: ${props => (props.$active ? props.theme.linkBtnActColor : props.theme.activeColor)};

  &:hover {
    color: ${props => props.theme.linkBtnColor};
  }
`;

const StyledAnchorLeader = styled.svg`
  position: absolute;
  width: ${ANCHOR_OFFSET}px;
  height: ${ANCHOR_OFFSET}px;
  overflow: visible;
  pointer-events: none;

  .map-popover__anchor-line {
    stroke: ${props => props.theme.activeColor};
    stroke-width: 1.5;
  }
  .map-popover__anchor-halo {
    fill: ${props => props.theme.activeColor};
    fill-opacity: 0.25;
  }
  .map-popover__anchor-dot {
    fill: ${props => props.theme.activeColor};
    stroke: ${props => props.theme.panelBackground};
    stroke-width: 1.5;
  }
`;

/**
 * Marks the pinned point on the map and connects it to the popover corner nearest to it,
 * so a pinned tooltip still shows which location it describes once the cursor has left.
 */
export function PinnedAnchor({placement}: {placement: Placement}) {
  const [side, alignment = 'start'] = placement.split('-');
  if (side !== 'left' && side !== 'right') return null;
  const popoverOnLeft = side === 'left';
  const popoverAbove = alignment === 'end';
  const corner = {x: popoverOnLeft ? 0 : ANCHOR_OFFSET, y: popoverAbove ? 0 : ANCHOR_OFFSET};
  const anchor = {x: popoverOnLeft ? ANCHOR_OFFSET : 0, y: popoverAbove ? ANCHOR_OFFSET : 0};
  return (
    <StyledAnchorLeader
      className="map-popover__anchor"
      aria-hidden="true"
      style={{
        [popoverOnLeft ? 'left' : 'right']: '100%',
        [popoverAbove ? 'top' : 'bottom']: '100%'
      }}
    >
      <line
        className="map-popover__anchor-line"
        x1={corner.x}
        y1={corner.y}
        x2={anchor.x}
        y2={anchor.y}
      />
      <circle className="map-popover__anchor-halo" cx={anchor.x} cy={anchor.y} r={7} />
      <circle className="map-popover__anchor-dot" cx={anchor.x} cy={anchor.y} r={3.5} />
    </StyledAnchorLeader>
  );
}

const StyledSelectGeometry = styled.div`
  display: flex;
  align-items: center;
  color: ${props => props.theme.textColorHl};
  svg {
    margin-right: 6px;
  }

  &:hover {
    cursor: pointer;
    color: ${props => props.theme.linkBtnColor};
  }
`;

MapPopoverFactory.deps = [MapPopoverContentFactory];

// AggregationLayer.getHoverData preserves the rendered cell outline from deck.gl.
function getCellRing(data: LayerHoverProp['data'] | undefined): number[][] | null {
  const ring = data && 'cellOutline' in data ? data.cellOutline : undefined;
  if (
    !Array.isArray(ring) ||
    ring.length < 4 ||
    !ring.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))
  ) {
    return null;
  }
  const [first, second] = ring;
  const last = ring[ring.length - 1];
  return first[0] === last[0] &&
    first[1] === last[1] &&
    (first[0] !== second[0] || first[1] !== second[1])
    ? ring
    : null;
}

export function getSelectedFeature(layerHoverProp: LayerHoverProp | null): Feature | null {
  const layer = layerHoverProp?.layer;
  let fieldIdx;
  let selectedFeature;
  switch (layer?.type) {
    case LAYER_TYPES.grid:
    case LAYER_TYPES.hexagon: {
      const ring = getCellRing(layerHoverProp?.data);
      if (ring) {
        selectedFeature = {
          type: 'Feature',
          properties: {},
          geometry: {type: 'Polygon', coordinates: [ring]}
        };
      }
      break;
    }
    case LAYER_TYPES.hexagonId:
      fieldIdx = layer.config?.columns?.hex_id?.fieldIdx;
      selectedFeature = idToPolygonGeo(
        {id: getLayerHoverPropValue(layerHoverProp?.data, fieldIdx)},
        {isClosed: true}
      );
      break;
    case LAYER_TYPES.geojson:
      fieldIdx = layer.config?.columns?.geojson?.fieldIdx;
      selectedFeature = parseGeoJsonRawFeature(
        getLayerHoverPropValue(layerHoverProp?.data, fieldIdx)
      );
      break;
    default:
      selectedFeature = layerHoverProp?.selectionFeature;
      break;
  }

  if (selectedFeature) {
    return sanitizeEditorFeature({
      ...selectedFeature,
      // unique id should be assigned to features in the editor
      id: generateHashId(8)
    });
  } else {
    return null;
  }
}

/** Tooltip fields the user can edit, or null when the tooltip does not describe one editable row. */
function getEditableRow(layerHoverProp: LayerHoverProp | null, datasets?: Datasets) {
  const {layer, data, fields = [], fieldsToShow = []} = layerHoverProp ?? {};
  const rowIndex = layer?.getEditableRowIndex?.(data) ?? null;
  const dataId = layer?.config.dataId;
  const dataset = dataId ? datasets?.[dataId] : null;
  if (
    !getApplicationConfig().enableValueEditing ||
    rowIndex === null ||
    !dataId ||
    !dataset ||
    !(data instanceof DataRow) ||
    // Remote datasets are reloaded from their URL, which would drop the edits.
    !canMutateDatasetSchema(dataset)
  ) {
    return null;
  }
  const shown = new Set(fieldsToShow.map(({name}) => name));
  const fieldNames = fields.flatMap((field, i) =>
    shown.has(field.name) &&
    dataset.canUpdateColumn(field.name) &&
    formatCellInput(data.valueAt(i), field) !== null
      ? [field.name]
      : []
  );
  return fieldNames.length ? {dataId, rowIndex, fieldNames: new Set(fieldNames)} : null;
}

export type MapPopoverProps = {
  x: number;
  y: number;
  frozen?: boolean;
  coordinate: [number, number] | boolean;
  layerHoverProp: LayerHoverProp | null;
  isBase?: boolean;
  zoom: number;
  container?: HTMLElement | null;
  onClose: () => void;
  onSetFeatures: (features: Feature[]) => any;
  setSelectedFeature: (feature: Feature | null, clickContext?: FeatureSelectionContext) => any;
  featureCollection?: {
    type: string;
    features: Feature[];
  };
  charts?: ChartConfig[];
  datasets?: Datasets;
  /** Enables editing values in a pinned tooltip. */
  onUpdateDatasetRows?: typeof VisStateActions.updateDatasetRows;
};

type IntlProps = {
  intl: IntlShape;
};

export default function MapPopoverFactory(
  MapPopoverContent: ReturnType<typeof MapPopoverContentFactory>
) {
  const MapPopover: React.FC<MapPopoverProps & IntlProps> = ({
    x,
    y,
    frozen,
    coordinate,
    layerHoverProp,
    isBase,
    zoom,
    container,
    onClose,
    onSetFeatures,
    setSelectedFeature,
    featureCollection,
    charts,
    datasets,
    onUpdateDatasetRows,
    intl
  }) => {
    const [horizontalPlacement, setHorizontalPlacement] = useState('start');
    const moveLeft = () => setHorizontalPlacement('end');
    const moveRight = () => setHorizontalPlacement('start');
    const [isEditing, setIsEditing] = useState(false);
    const editableRow =
      frozen && onUpdateDatasetRows ? getEditableRow(layerHoverProp, datasets) : null;
    const editing =
      isEditing && editableRow && onUpdateDatasetRows
        ? {
            rowKey: `${editableRow.dataId}:${editableRow.rowIndex}`,
            fieldNames: editableRow.fieldNames,
            isAccepted: (fieldName: string, value: unknown) =>
              Boolean(datasets?.[editableRow.dataId]?.canUpdateColumn(fieldName, value)),
            onChange: (fieldName: string, value: unknown) =>
              onUpdateDatasetRows(editableRow.dataId, {
                index: editableRow.rowIndex,
                values: {[fieldName]: value}
              })
          }
        : null;
    const rootContext = useContext(RootContext);
    const {refs, context, floatingStyles, placement} = useFloating({
      placement: `${horizontalPlacement == 'end' ? 'left' : 'right'}-start`,
      middleware: [offset({mainAxis: ANCHOR_OFFSET, alignmentAxis: ANCHOR_OFFSET}), flip()]
    });
    const onSetSelectedFeature = useCallback(() => {
      const clickContext = {
        mapIndex: 0,
        rightClick: true,
        position: {x, y}
      };
      const selectedFeature = getSelectedFeature(layerHoverProp);
      if (selectedFeature) {
        setSelectedFeature(selectedFeature, clickContext);
        const updatedFeatures = featureCollection
          ? [...featureCollection.features, selectedFeature]
          : [selectedFeature];
        onSetFeatures(updatedFeatures);
      }
      onClose();
    }, [onClose, onSetFeatures, x, y, setSelectedFeature, layerHoverProp, featureCollection]);

    const containerBounds = container?.getBoundingClientRect();
    const clientPoint = useClientPoint(context, {
      x: (containerBounds?.left || 0) + x,
      y: (containerBounds?.top || 0) + y
    });
    const {getFloatingProps} = useInteractions([clientPoint]);

    return (
      <FloatingPortal root={rootContext?.current}>
        <StyledPopoverFrame
          className="map-popover"
          ref={refs.setFloating}
          style={floatingStyles}
          {...getFloatingProps()}
        >
          {frozen ? <PinnedAnchor placement={placement} /> : null}
          <StyledMapPopover className="map-popover__body">
            {frozen ? (
              <PinnedButtons>
                {horizontalPlacement === 'start' && (
                  <StyledIcon className="popover-arrow-left" onClick={moveLeft}>
                    <ArrowLeft />
                  </StyledIcon>
                )}
                <StyledIcon className="popover-pin" onClick={onClose}>
                  <Pin height="16px" />
                </StyledIcon>
                {editableRow ? (
                  <StyledIconButton
                    type="button"
                    className="popover-edit"
                    $active={isEditing}
                    aria-pressed={isEditing}
                    aria-label={intl.formatMessage({id: 'mapPopover.editValues'})}
                    title={intl.formatMessage({id: 'mapPopover.editValues'})}
                    onClick={() => setIsEditing(!isEditing)}
                  >
                    <Pencil height="16px" />
                  </StyledIconButton>
                ) : null}
                {horizontalPlacement === 'end' && (
                  <StyledIcon className="popover-arrow-right" onClick={moveRight}>
                    <ArrowRight />
                  </StyledIcon>
                )}
                {isBase && (
                  <div className="primary-label">
                    <FormattedMessage id="mapPopover.primary" />
                  </div>
                )}
              </PinnedButtons>
            ) : null}
            <PopoverContent>
              <MapPopoverContent
                frozen={frozen}
                coordinate={coordinate}
                zoom={zoom}
                layerHoverProp={layerHoverProp}
                charts={charts}
                datasets={datasets}
                editing={editing}
              />
            </PopoverContent>
            {frozen &&
            (layerHoverProp?.selectionFeature ||
              (layerHoverProp?.layer?.type === LAYER_TYPES.grid ||
              layerHoverProp?.layer?.type === LAYER_TYPES.hexagon
                ? getCellRing(layerHoverProp.data)
                : SELECTABLE_LAYERS.includes(layerHoverProp?.layer?.type ?? ''))) ? (
              <StyledSelectGeometry className="select-geometry" onClick={onSetSelectedFeature}>
                <CursorPoint />
                Select Geometry
              </StyledSelectGeometry>
            ) : null}
          </StyledMapPopover>
        </StyledPopoverFrame>
      </FloatingPortal>
    );
  };
  return injectIntl(MapPopover);
}
