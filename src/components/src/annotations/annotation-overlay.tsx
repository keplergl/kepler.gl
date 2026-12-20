// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {FC, useCallback, useMemo} from 'react';
import styled from 'styled-components';
import {
  ClientRect,
  DndContext,
  DragMoveEvent,
  DragStartEvent,
  DragEndEvent,
  PointerSensor,
  getClientRect,
  useSensor,
  useSensors
} from '@dnd-kit/core';
import {Annotation, RulerAnnotation} from '@kepler.gl/types';
import {AnnotationKind} from '@kepler.gl/constants';
import {getLayerOpacityFactor, getAnimatedVisibility} from '@kepler.gl/utils';
import {ActionHandler, updateAnnotation, setSelectedAnnotation} from '@kepler.gl/actions';
import AnnotationNode, {RulerEndpointHandles} from './annotation-node';
import AnnotationText from './annotation-text';
import {
  MapViewport,
  PickWorldPosition,
  PickElevation,
  isAnnotationVisibleOnGlobe,
  movePoint,
  moveRulerEndpoint,
  moveRulerVertex,
  insertRulerVertex,
  moveText,
  resizeCircle
} from './annotation-utils';

const AnnotationOverlayContainer = styled.div<{$isInteractive: boolean}>`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: hidden;
  z-index: 0;
  ${props => (props.$isInteractive ? '' : '& * { pointer-events: none !important; }')}
`;

const AnnotationSvgContainer = styled.svg`
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
`;

const AnnotationTextContainer = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
`;

export type AnnotationOverlayProps = {
  annotations: Annotation[];
  readoutValues?: Record<string, string>;
  getAnnotationOpacity?: (annotationId: string) => number;
  /** Elapsed presentation time; omitted outside animation preview or export. */
  animationTimeMs?: number | null;
  /** Preview the first fade values on a map with a tour before playback starts. */
  showOpeningOpacity?: boolean;
  selectedAnnotationId: string | null;
  isEditingAnnotationText: boolean;
  isAnnotationMode: boolean;
  /** False lets every pointer event through to the map, links included. Defaults to true. */
  isInteractive?: boolean;
  mapIndex: number;
  viewport: MapViewport;
  isGlobeEnabled?: boolean;
  pickWorldPosition?: PickWorldPosition;
  pickElevation?: PickElevation;
  updateAnnotation: ActionHandler<typeof updateAnnotation>;
  setSelectedAnnotation: ActionHandler<typeof setSelectedAnnotation>;
};

const AnnotationOverlay: FC<AnnotationOverlayProps> = ({
  annotations,
  readoutValues,
  getAnnotationOpacity = () => 1,
  animationTimeMs,
  showOpeningOpacity = false,
  selectedAnnotationId,
  isEditingAnnotationText,
  isAnnotationMode,
  isInteractive = true,
  mapIndex,
  viewport,
  isGlobeEnabled,
  pickWorldPosition,
  pickElevation,
  updateAnnotation: onUpdateAnnotation,
  setSelectedAnnotation: onSetSelectedAnnotation
}) => {
  // Before playback, overlapping captions should match the opening frame.
  // Keep faded annotations selectable while authoring outside a preview.
  const opacityTime =
    animationTimeMs ??
    (showOpeningOpacity && !isAnnotationMode && !isEditingAnnotationText ? 0 : null);
  const getOpacity = useCallback(
    (annotation: Annotation) =>
      getAnnotationOpacity(annotation.id) * getLayerOpacityFactor(annotation, opacityTime),
    [getAnnotationOpacity, opacityTime]
  );
  const annotationsToRender = useMemo(
    () =>
      annotations
        .filter(
          ann =>
            (ann.showOnBothMaps === true || (ann.mapIndex ?? 0) === mapIndex) &&
            getAnimatedVisibility(ann, animationTimeMs) &&
            // Hide annotations on the far side of the globe (occluded by the planet)
            (!isGlobeEnabled || isAnnotationVisibleOnGlobe(ann, viewport))
        )
        .reverse(),
    [annotations, mapIndex, isGlobeEnabled, viewport, animationTimeMs]
  );

  const draggedAnnotationRef = React.useRef<Annotation | null>(null);

  // A handle is drawn at the point it drags, so it moves during its own drag. dnd-kit
  // subtracts the dragged element's movement from the drag delta whenever it measures it
  // again (after any change to the page), which pulls the point off the pointer. Measure
  // the handle once per drag so the delta is the pointer's movement alone.
  const dragStartRectRef = React.useRef<ClientRect | null>(null);
  const measuring = useMemo(
    () => ({
      draggable: {
        measure: (element: HTMLElement) => {
          if (!dragStartRectRef.current) dragStartRectRef.current = getClientRect(element);
          return dragStartRectRef.current;
        }
      }
    }),
    []
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {distance: 3}
    })
  );

  const accessibility = useMemo(
    () => ({
      announcements: {
        onDragStart() {
          return '';
        },
        onDragOver() {
          return '';
        },
        onDragEnd() {
          return '';
        },
        onDragCancel() {
          return '';
        }
      },
      screenReaderInstructions: {draggable: ''},
      ...(typeof document !== 'undefined' ? {container: document.body} : {})
    }),
    []
  );

  const handleDragStart = useCallback(
    (ev: DragStartEvent) => {
      dragStartRectRef.current = null;
      const [annId, handleKind, handleIndex] = `${ev.active.id}`.split(':');
      let ann = annotations.find(a => a.id === annId) ?? null;
      if (ann && handleKind === 'INSERT_RULER_VERTEX') {
        // Split the segment at its midpoint now; the drag then moves the new point.
        const changes = insertRulerVertex(ann, Number(handleIndex), isGlobeEnabled);
        if (Object.keys(changes).length) {
          ann = {...ann, ...changes} as Annotation;
          onUpdateAnnotation(ann.id, changes);
        } else {
          // A full path takes no new point; dragging must not move the existing one.
          ann = null;
        }
      }
      draggedAnnotationRef.current = ann;
      if (ann) {
        onSetSelectedAnnotation(ann.id, false);
      }
    },
    [annotations, onSetSelectedAnnotation, onUpdateAnnotation, isGlobeEnabled]
  );

  const handleDragMove = useCallback(
    (ev: DragMoveEvent) => {
      const [annId, handleKind, handleIndex] = `${ev.active.id}`.split(':');
      const draggedAnn = draggedAnnotationRef.current;
      if (!draggedAnn || draggedAnn.id !== annId) return;

      let changes: Partial<Annotation> = {};
      switch (handleKind) {
        case 'MOVE_POINT':
          changes = movePoint(draggedAnn, ev.delta, viewport, pickWorldPosition, pickElevation);
          break;
        case 'MOVE_RULER_START':
          changes = moveRulerEndpoint(draggedAnn, 'start', ev.delta, viewport, pickWorldPosition);
          break;
        case 'MOVE_RULER_END':
          changes = moveRulerEndpoint(draggedAnn, 'end', ev.delta, viewport, pickWorldPosition);
          break;
        case 'MOVE_RULER_VERTEX':
          changes = moveRulerVertex(
            draggedAnn,
            Number(handleIndex),
            ev.delta,
            viewport,
            pickWorldPosition
          );
          break;
        case 'INSERT_RULER_VERTEX':
          // The inserted point follows the segment's start.
          changes = moveRulerVertex(
            draggedAnn,
            Number(handleIndex) + 1,
            ev.delta,
            viewport,
            pickWorldPosition
          );
          break;
        case 'MOVE_TEXT':
          changes = moveText(draggedAnn, ev.delta, viewport, pickWorldPosition);
          break;
        case 'RESIZE':
          changes = resizeCircle(draggedAnn, ev.delta, viewport);
          break;
      }
      if (Object.keys(changes).length > 0) {
        onUpdateAnnotation(annId, changes);
      }
    },
    [viewport, onUpdateAnnotation, pickWorldPosition, pickElevation]
  );

  const handleDragEnd = useCallback((_ev: DragEndEvent) => {
    draggedAnnotationRef.current = null;
    dragStartRectRef.current = null;
  }, []);

  const handleSelectAnnotation = useCallback(
    (id: string, isEditingText: boolean) => {
      onSetSelectedAnnotation(id, isEditingText);
    },
    [onSetSelectedAnnotation]
  );

  const handleChangeText = useCallback(
    (id: string, text: string, editorState?: Record<string, any>) => {
      onUpdateAnnotation(id, {label: text, ...(editorState ? {editorState} : {})});
    },
    [onUpdateAnnotation]
  );

  if (!annotationsToRender.length) {
    return null;
  }

  const {width, height} = viewport;

  return (
    <AnnotationOverlayContainer $isInteractive={isInteractive}>
      <DndContext
        sensors={sensors}
        measuring={measuring}
        accessibility={accessibility}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragEnd}
      >
        <AnnotationSvgContainer width={width} height={height}>
          {annotationsToRender.map(annotation => (
            <AnnotationNode
              isGlobeEnabled={isGlobeEnabled}
              key={annotation.id}
              annotation={annotation}
              opacity={getOpacity(annotation)}
              viewport={viewport}
              isEditing={isAnnotationMode}
              isSelected={annotation.id === selectedAnnotationId}
            />
          ))}
        </AnnotationSvgContainer>
        <AnnotationTextContainer style={{width, height}}>
          {annotationsToRender.map(annotation => (
            <AnnotationText
              isGlobeEnabled={isGlobeEnabled}
              key={annotation.id}
              annotation={annotation}
              readoutValue={readoutValues?.[annotation.id]}
              opacity={getOpacity(annotation)}
              viewport={viewport}
              isEditing={isAnnotationMode}
              isSelected={annotation.id === selectedAnnotationId}
              isEditingText={annotation.id === selectedAnnotationId && isEditingAnnotationText}
              onSelect={isEditingText => handleSelectAnnotation(annotation.id, isEditingText)}
              onChangeText={(text, editorState) =>
                handleChangeText(annotation.id, text, editorState)
              }
              onUpdateAnnotation={config => onUpdateAnnotation(annotation.id, config)}
            />
          ))}
        </AnnotationTextContainer>
        <AnnotationSvgContainer width={width} height={height}>
          {annotationsToRender
            .filter(
              (annotation): annotation is RulerAnnotation =>
                annotation.kind === AnnotationKind.RULER
            )
            .map(annotation => (
              <RulerEndpointHandles
                isGlobeEnabled={isGlobeEnabled}
                key={annotation.id}
                annotation={annotation}
                opacity={getOpacity(annotation)}
                viewport={viewport}
                isEditing={isAnnotationMode}
                isSelected={annotation.id === selectedAnnotationId}
                onUpdateAnnotation={changes => onUpdateAnnotation(annotation.id, changes)}
              />
            ))}
        </AnnotationSvgContainer>
      </DndContext>
    </AnnotationOverlayContainer>
  );
};

export default AnnotationOverlay;
