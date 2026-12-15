// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import classnames from 'classnames';
import {createPortal} from 'react-dom';
import React, {
  ComponentType,
  FC,
  forwardRef,
  useCallback,
  useContext,
  useRef,
  PropsWithChildren
} from 'react';
import styled, {withTheme} from 'styled-components';

import {DndContext, useDraggable, type Modifier} from '@dnd-kit/core';
import {CSS} from '@dnd-kit/utilities';
import {useMergeRefs} from '@floating-ui/react';

import {ActionHandler, setMapControlSettings, toggleSplitMapViewport} from '@kepler.gl/actions';
import {Layer} from '@kepler.gl/layers';
import {breakPointValues} from '@kepler.gl/styles';
import {
  LayerVisConfig,
  LayerOrder,
  MapControlMapLegend,
  MapControls,
  MapState
} from '@kepler.gl/types';
import {getApplicationConfig, hasPortableWidth} from '@kepler.gl/utils';
import {MapLegendControlSettings} from '@kepler.gl/types';

import {Legend, HorizontalResizeHandle} from '../common/icons';
import {MAP_CONTROL_BUTTON_SIZE, MapControlButton} from '../common/styled-components';
import {RootContext} from '../context';
import useLegendPosition from '../hooks/use-legend-position';
import MapControlPanelFactory, {MapControlPanelDragContext} from './map-control-panel';
import MapControlTooltipFactory from './map-control-tooltip';
import MapLegendFactory from './map-legend';
import {snapToFloatingWidgets} from './floating-widget-snapping';
import {restrictToWindowEdges} from '@dnd-kit/modifiers';

const DRAG_RESIZE_ID = 'map-legend-resize';
const DRAG_RESIZE_TOP_ID = 'map-legend-resize-top';
const DRAG_MOVE_ID = 'map-legend-move';
const LEGEND_BORDER_WIDTH = 1;
const MAP_TOOLBAR_GAP = 8;

const StyledDraggableLegendContent = styled.div<{
  $contentHeight?: number;
  $maxContentHeight?: number;
}>`
  position: absolute;
  outline: none;
  transition: border-color 0.2s ease-in-out;
  border: ${LEGEND_BORDER_WIDTH}px solid transparent;
  .legend-input-block {
    display: none;
  }
  &.is-dragging .legend-input-block {
    display: block;
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: transparent;
  }
  &:hover,
  &:focus-within,
  &.is-dragging {
    .legend-top-handles,
    .legend-resize-handle {
      opacity: 1;
    }
    .legend-resize-handle {
      pointer-events: auto;
    }
    border-color: ${props => props.theme.activeColor};
  }
  @media (hover: none), (pointer: coarse) {
    .legend-top-handles,
    .legend-resize-handle {
      opacity: 1;
      pointer-events: auto;
    }
  }
  .map-control__panel-content {
    max-height: ${props =>
      props.$maxContentHeight ? `${props.$maxContentHeight}px` : 'calc(100vh - 100px)'};
    ${props => (props.$contentHeight ? `height: ${props.$contentHeight}px;` : '')};
  }
  border-radius: 4px;
  z-index: 2;
  .map-control-panel {
    margin-bottom: 0 !important;
  }
`;

const StyledTopHandles = styled.div`
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease-in-out;
  position: absolute;
  display: flex;
  flex-direction: row;
  align-items: center;
  color: white;
  z-index: 2;
  top: 0;
  left: 50%;
  transform: translate(-50%, -50%);
  height: 12px;
  border-radius: 4px;
  background-color: ${props => props.theme.activeColor};
`;

const StyledTopResizeHandle = styled.div`
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 12px;
  cursor: ns-resize;
  color: #f7f8fa;
`;

const StyledResizeHandle = styled(StyledTopResizeHandle)`
  opacity: 0;
  transition: opacity 0.2s ease-in-out;
  position: absolute;
  z-index: 2;
  bottom: 0;
  left: 50%;
  transform: translate(-50%, 50%);
  border-radius: 4px;
  background-color: ${props => props.theme.activeColor};
`;

const StyledFixedLegendContent = styled.div<{$contentHeight?: number}>`
  .map-control__panel-content {
    max-height: calc(100vh - 100px);
    ${props => (props.$contentHeight ? `height: ${props.$contentHeight}px;` : '')};
  }

  /* Hide scrollbars in export to avoid OS default styling differences */
  .styled-color-legend {
    -ms-overflow-style: none; /* IE and old Edge */
    scrollbar-width: none; /* Firefox */
  }
  .styled-color-legend::-webkit-scrollbar {
    width: 0 !important; /* Chrome, Safari, new Edge */
    height: 0 !important;
  }
`;

export type MapLegendPanelFactoryDeps = [
  typeof MapControlTooltipFactory,
  typeof MapControlPanelFactory,
  typeof MapLegendFactory
];

type DraggableLegendContentProps = {
  contentHeight?: number;
  maxContentHeight?: number;
  positionStyles: Record<string, unknown>;
  children: React.ReactNode;
  label: string;
};

const DraggableLegendContent = forwardRef((props: DraggableLegendContentProps, ref) => {
  const {positionStyles, children, contentHeight, maxContentHeight, label} = props;
  const draggableMove = useDraggable({id: DRAG_MOVE_ID});
  const draggableResize = useDraggable({id: DRAG_RESIZE_ID});
  const draggableResizeTop = useDraggable({id: DRAG_RESIZE_TOP_ID});
  const refs = useMergeRefs([draggableMove.setNodeRef, ref]);
  const isDragging =
    draggableMove.isDragging || draggableResize.isDragging || draggableResizeTop.isDragging;
  return (
    <StyledDraggableLegendContent
      ref={refs}
      className={classnames('draggable-legend', {'is-dragging': isDragging})}
      style={{...positionStyles, transform: CSS.Translate.toString(draggableMove.transform)}}
      $contentHeight={contentHeight}
      $maxContentHeight={maxContentHeight}
    >
      <MapControlPanelDragContext.Provider
        value={{
          attributes: draggableMove.attributes,
          listeners: draggableMove.listeners,
          setActivatorNodeRef: draggableMove.setActivatorNodeRef,
          label
        }}
      >
        {children}
      </MapControlPanelDragContext.Provider>
      {isDragging ? <div className="legend-input-block" /> : null}
      <StyledTopHandles className="legend-top-handles">
        <StyledTopResizeHandle
          className="legend-resize-handle legend-resize-handle--top"
          aria-label={`Resize ${label}`}
          ref={draggableResizeTop.setNodeRef}
          {...draggableResizeTop.attributes}
          {...draggableResizeTop.listeners}
        >
          <HorizontalResizeHandle height="12px" />
        </StyledTopResizeHandle>
      </StyledTopHandles>
      <StyledResizeHandle
        className="legend-resize-handle"
        aria-label={`Resize ${label}`}
        ref={draggableResize.setNodeRef}
        {...draggableResize.attributes}
        {...draggableResize.listeners}
      >
        <HorizontalResizeHandle height="12px" />
      </StyledResizeHandle>
    </StyledDraggableLegendContent>
  );
});

type DraggableLegendProps = PropsWithChildren<{
  isSidePanelShown: boolean;
  mapControls: MapControls;
  setMapControlSettings: typeof setMapControlSettings;
  mapState?: MapState;
  controlId?: string;
  label?: string;
  keepClearOfToolbar?: boolean;
}>;

export const DraggableLegend = withTheme(
  ({
    isSidePanelShown,
    children,
    mapControls,
    setMapControlSettings,
    mapState,
    controlId = 'mapLegend',
    label = 'legend',
    keepClearOfToolbar = false,
    theme
  }: DraggableLegendProps & {theme: any}) => {
    const settings = (mapControls?.[controlId] as MapControlMapLegend)?.settings;

    const legendContentRef = useRef<HTMLElement>(null);
    const onChangeSettings = useCallback(
      newSettings => setMapControlSettings(controlId, newSettings),
      [setMapControlSettings, controlId]
    );
    const {positionStyles, updatePosition, startResize, resize, contentHeight, maxContentHeight} =
      useLegendPosition({
        legendContentRef,
        isSidePanelShown,
        theme,
        settings,
        onChangeSettings,
        mapHeight: mapState?.height,
        mapWidth: mapState?.width
      });

    const displayPosition = {...positionStyles};
    if (keepClearOfToolbar) {
      // Leave the button rail clear while preserving the saved anchor on resize.
      const toolbarInset = theme.mapControl.padding + MAP_CONTROL_BUTTON_SIZE + MAP_TOOLBAR_GAP;
      if (typeof displayPosition.right === 'number') {
        displayPosition.right = Math.max(displayPosition.right, toolbarInset);
      } else if (typeof displayPosition.left === 'number') {
        const panelWidth = theme.mapControl.width + 2 * LEGEND_BORDER_WIDTH;
        displayPosition.left = `min(${displayPosition.left}px, max(0px, calc(100% - ${
          toolbarInset + panelWidth
        }px)))`;
      }
    }

    const handleDragStart = useCallback(
      event => {
        switch (event.active.id) {
          case DRAG_RESIZE_ID:
          case DRAG_RESIZE_TOP_ID:
            startResize();
            break;
          default:
            updatePosition();
        }
      },
      [updatePosition, startResize]
    );
    const handleDragEnd = useCallback(updatePosition, [updatePosition]);
    const handleDragMove = useCallback(
      event => {
        switch (event.active.id) {
          case DRAG_RESIZE_ID:
            resize(event.delta.y, 'bottom');
            break;
          case DRAG_RESIZE_TOP_ID:
            resize(event.delta.y, 'top');
            break;
        }
      },
      [resize]
    );
    const snapToWidgets = useCallback<Modifier>(
      ({active, draggingNodeRect, transform}) => {
        const element = legendContentRef.current;
        if (
          !getApplicationConfig().enableFloatingWidgetSnapping ||
          active?.id !== DRAG_MOVE_ID ||
          !element ||
          !draggingNodeRect ||
          (transform.x === 0 && transform.y === 0)
        ) {
          return transform;
        }
        return snapToFloatingWidgets(
          element,
          draggingNodeRect,
          transform,
          isSidePanelShown ? theme.sidePanel?.width || 0 : 0
        );
      },
      [isSidePanelShown, theme.sidePanel?.width]
    );

    return (
      <DndContext
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        modifiers={[snapToWidgets, restrictToWindowEdges]}
      >
        <DraggableLegendContent
          ref={legendContentRef}
          label={label}
          positionStyles={displayPosition}
          contentHeight={contentHeight}
          maxContentHeight={maxContentHeight}
        >
          {children}
        </DraggableLegendContent>
      </DndContext>
    );
  }
) as FC<DraggableLegendProps>;

type ImageExportLegendProps = {
  settings?: MapLegendControlSettings;
  isSidePanelShown: boolean;
  children: React.ReactNode;
};

const ImageExportLegend = withTheme(({settings, isSidePanelShown, theme, children}) => {
  const containerRef: React.MutableRefObject<HTMLDivElement | null> = useRef(null);
  const legendContentRef: React.MutableRefObject<HTMLDivElement | null> = useRef(null);

  const {positionStyles, contentHeight} = useLegendPosition({
    legendContentRef,
    isSidePanelShown,
    theme,
    settings,
    onChangeSettings: () => {
      // do nothing by default
    }
  });

  const portalRoot = containerRef.current
    ?.closest('.export-map-instance')
    ?.querySelector('#default-deckgl-overlay-wrapper');

  return (
    <div ref={containerRef}>
      {portalRoot
        ? createPortal(
            <div
              className="fixed-legend"
              ref={legendContentRef}
              style={{...positionStyles, position: 'absolute'}}
            >
              <StyledFixedLegendContent $contentHeight={contentHeight}>
                {children}
              </StyledFixedLegendContent>
            </div>,
            portalRoot
          )
        : null}
    </div>
  );
}) as React.FC<ImageExportLegendProps>;

MapLegendPanelFactory.deps = [MapControlTooltipFactory, MapControlPanelFactory, MapLegendFactory];

interface MapLegendPanelIcons {
  legend: ComponentType<any>;
}

export type MapLegendPanelProps = {
  theme: any;
  layers: ReadonlyArray<Layer>;
  layerOrder?: LayerOrder;
  scale: number;
  onToggleMapControl: (control: string) => void;
  isExport: boolean;
  logoComponent: Element;
  actionIcons: MapLegendPanelIcons;
  mapControls: MapControls;
  mapState?: MapState;
  onLayerVisConfigChange?: (oldLayer: Layer, newVisConfig: Partial<LayerVisConfig>) => void;
  onToggleLayerVisibility?: (layer: Layer) => void;
  hideInvisibleLayers?: boolean;
  onToggleSplitMapViewport?: ActionHandler<typeof toggleSplitMapViewport>;
  isViewportUnsyncAllowed?: boolean;
  onClickControlBtn?: (e?: MouseEvent) => void;
  className: string;
  settings: MapLegendControlSettings;
  isSidePanelShown: boolean;
  activeSidePanel: string | null;
  setMapControlSettings: any;
  isSplit?: boolean;
  splitMaps?: {layers: {[key: string]: boolean}}[];
  onToggleLayerForMap?: (mapIndex: number, layerId: string) => void;
  mapIndex?: number;
};

type MapLegendPanelComponents = {
  MapControlTooltip: ReturnType<typeof MapControlTooltipFactory>;
  MapControlPanel: ReturnType<typeof MapControlPanelFactory>;
  MapLegend: ReturnType<typeof MapLegendFactory>;
};

type MapLegendPanelComponentType = React.FC<MapLegendPanelProps>;

const defaultActionIcons = {
  legend: props => <Legend {...props} height="18px" />
};

const MapLegendPanelComponent = ({
  layers,
  layerOrder,
  mapControls,
  scale,
  onToggleMapControl,
  isExport,
  logoComponent,
  actionIcons = defaultActionIcons,
  mapState,
  onLayerVisConfigChange,
  onToggleLayerVisibility,
  hideInvisibleLayers,
  onToggleSplitMapViewport,
  onClickControlBtn,
  activeSidePanel,
  setMapControlSettings,
  isViewportUnsyncAllowed = true,
  className,
  isSplit,
  splitMaps,
  onToggleLayerForMap,
  MapControlTooltip,
  MapControlPanel,
  MapLegend
}: MapLegendPanelProps & MapLegendPanelComponents) => {
  const isSidePanelShown = Boolean(activeSidePanel);
  const settings = mapControls?.mapLegend?.settings;

  const mapLegend = mapControls?.mapLegend || ({} as MapControlMapLegend);
  const {active, disableEdit} = mapLegend || {};
  const rootContext = useContext(RootContext);

  const onClick = useCallback(() => {
    onClickControlBtn?.();
    if (mapControls?.mapDraw?.active) {
      onToggleMapControl('mapDraw');
    }
    onToggleMapControl('mapLegend');
  }, [onClickControlBtn, onToggleMapControl, mapControls]);
  const onCloseClick = useCallback(
    e => {
      e.preventDefault();
      onToggleMapControl('mapLegend');
    },
    [onToggleMapControl]
  );

  // In split view the map controls (and therefore this legend) are only
  // rendered once, on the right-side / primary map. That gating happens in
  // MapContainer, so no per-index suppression is needed here anymore.

  if (!mapLegend.show) {
    return null;
  }

  const legendPanel = active ? (
    <MapControlPanel
      scale={scale}
      header="header.layerLegend"
      {...{onClick: onCloseClick, pinnable: false, disableClose: false}}
      isExport={isExport}
      logoComponent={logoComponent}
      mapState={mapState}
      onToggleSplitMapViewport={onToggleSplitMapViewport}
      isViewportUnsyncAllowed={isViewportUnsyncAllowed}
      className={className}
    >
      <MapLegend
        layers={layers}
        layerOrder={layerOrder}
        mapState={mapState}
        disableEdit={disableEdit}
        isExport={isExport}
        onLayerVisConfigChange={onLayerVisConfigChange}
        onToggleLayerVisibility={onToggleLayerVisibility}
        hideInvisibleLayers={hideInvisibleLayers}
        isSplit={isSplit}
        splitMaps={splitMaps}
        onMapToggleLayer={onToggleLayerForMap}
      />
    </MapControlPanel>
  ) : null;

  return (
    <>
      {active ? (
        hasPortableWidth(breakPointValues) ? (
          legendPanel
        ) : isExport ? (
          <ImageExportLegend isSidePanelShown={isSidePanelShown} settings={settings}>
            {legendPanel}
          </ImageExportLegend>
        ) : (
          createPortal(
            <DraggableLegend
              keepClearOfToolbar
              isSidePanelShown={isSidePanelShown}
              mapControls={mapControls}
              setMapControlSettings={setMapControlSettings}
              mapState={mapState}
            >
              {legendPanel}
            </DraggableLegend>,
            rootContext?.current ?? document.body
          )
        )
      ) : null}
      {!isExport ? (
        <MapControlTooltip id="show-legend" message="tooltip.showLegend">
          <MapControlButton className="map-control-button show-legend" onClick={onClick}>
            <actionIcons.legend height="22px" />
          </MapControlButton>
        </MapControlTooltip>
      ) : null}
    </>
  );
};

function MapLegendPanelFactory(
  MapControlTooltip: ReturnType<typeof MapControlTooltipFactory>,
  MapControlPanel: ReturnType<typeof MapControlPanelFactory>,
  MapLegend: ReturnType<typeof MapLegendFactory>
): MapLegendPanelComponentType {
  return (props: MapLegendPanelProps) => (
    <MapLegendPanelComponent
      {...props}
      MapControlTooltip={MapControlTooltip}
      MapControlPanel={MapControlPanel}
      MapLegend={MapLegend}
    />
  );
}

export default MapLegendPanelFactory;
