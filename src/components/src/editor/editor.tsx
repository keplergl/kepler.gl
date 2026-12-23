// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, CSSProperties, KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import styled from 'styled-components';
import Window from 'global/window';
import classnames from 'classnames';
import get from 'es-toolkit/compat/get';
import {createSelector} from 'reselect';
import FeatureActionPanelFactory, {FeatureActionPanelProps} from './feature-action-panel';
import {
  EDITOR_AVAILABLE_LAYERS,
  FILTER_TYPES,
  EDITOR_MODES,
  GEOCODER_LAYER_ID,
  KeyEvent
} from '@kepler.gl/constants';
import {Layer, EditorLayerUtils} from '@kepler.gl/layers';
import {Filter, FeatureSelectionContext, Feature} from '@kepler.gl/types';
import {Feature as EditableFeature, Polygon} from '@deck.gl-community/editable-layers';
import {Datasets} from '@kepler.gl/table';
import {isExtractableLayer} from '@kepler.gl/utils';

import {isRulerDraftActive} from '../annotations/annotation-ruler-draft';
import {RootContext} from '../context';

const DECKGL_RENDER_LAYER = 'default-deckgl-overlay-wrapper';

const StyledWrapper = styled.div`
  position: relative;
`;

const editorLayerFilter = (layer: Layer) => EDITOR_AVAILABLE_LAYERS.includes(layer.type || '');

EditorFactory.deps = [FeatureActionPanelFactory];

interface EditorProps {
  filters: Filter[];
  layers: Layer[];
  datasets: Datasets;
  editor: {selectedFeature: Feature; mode: string; selectionContext?: FeatureSelectionContext};
  index: number;
  /** Element of the map this editor belongs to; keys pressed in other maps are ignored. */
  mapRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  style: CSSProperties;
  onSelect: (f: Feature | null) => any;
  onSetEditorMode: (m: any) => void;
  onDeleteFeature: (f: Feature) => any;
  onSetFeatureProperties: (f: Feature, properties: Record<string, unknown>) => any;
  onTogglePolygonFilter: (l: Layer, f: Feature) => any;
  onExtractData?: (l: Layer) => any;
}

export type PortalEditorProps = FeatureActionPanelProps & {
  visiblePanel: boolean;
  style?: React.CSSProperties;
};

export default function EditorFactory(
  FeatureActionPanel: React.FC<FeatureActionPanelProps>
): React.ComponentClass<EditorProps> {
  const PortalEditor: React.FC<PortalEditorProps> = ({
    visiblePanel,
    className,
    style,
    selectedFeature,
    datasets,
    layers,
    extractLayers,
    currentFilter,
    onClose,
    onDeleteFeature,
    onSetFeatureProperties,
    onToggleLayer,
    onExtractData,
    position
  }) => {
    return (
      <RootContext.Consumer>
        {context => (
          <>
            {createPortal(
              <StyledWrapper className={classnames('editor', className)} style={style}>
                {visiblePanel ? (
                  <FeatureActionPanel
                    selectedFeature={selectedFeature as EditableFeature<Polygon>}
                    datasets={datasets}
                    layers={layers}
                    extractLayers={extractLayers}
                    currentFilter={currentFilter}
                    onClose={onClose}
                    onDeleteFeature={onDeleteFeature}
                    onSetFeatureProperties={onSetFeatureProperties}
                    onToggleLayer={onToggleLayer}
                    onExtractData={onExtractData}
                    position={position || null}
                  />
                ) : null}
              </StyledWrapper>,
              context?.current ?? document.body
            )}
          </>
        )}
      </RootContext.Consumer>
    );
  };
  class EditorUnmemoized extends Component<EditorProps> {
    static defaultProps = {};

    static displayName = 'Editor';

    state = {};

    componentDidMount() {
      Window.addEventListener('keydown', this._onKeyPressed);
    }

    componentWillUnmount() {
      Window.removeEventListener('keydown', this._onKeyPressed);
    }

    layerSelector = (props: EditorProps) => props.layers;
    datasetsSelector = (props: EditorProps) => props.datasets;
    filterSelector = (props: EditorProps) => props.filters;
    selectedFeatureIdSelector = (props: EditorProps) =>
      get(props, ['editor', 'selectedFeature', 'id']);
    editorFeatureSelector = (props: EditorProps) => get(props, ['editor', 'features']);

    currentFilterSelector = createSelector(
      this.filterSelector,
      this.selectedFeatureIdSelector,
      (filters, selectedFeatureId) => filters.find(f => f.value && f.value.id === selectedFeatureId)
    );

    availableLayersSelector = createSelector(this.layerSelector, layers =>
      layers
        .filter(editorLayerFilter)
        .filter(layer => layer.config?.isVisible && layer.id !== GEOCODER_LAYER_ID)
    );

    extractableLayersSelector = createSelector(
      this.layerSelector,
      this.datasetsSelector,
      (layers, datasets) =>
        layers.filter(
          layer =>
            layer.config?.isVisible &&
            layer.id !== GEOCODER_LAYER_ID &&
            isExtractableLayer(layer, datasets)
        )
    );

    allFeaturesSelector = createSelector(
      this.filterSelector,
      this.editorFeatureSelector,
      (filters, editorFeatures) =>
        filters
          .filter(f => f.type === FILTER_TYPES.polygon)
          .map(f => f.value)
          .concat(editorFeatures)
    );

    isInFocus = () => {
      const activeElement = document.activeElement;
      const {mapRef} = this.props;
      // Every map uses the same overlay id, so check that the focus is in this editor's map.
      if (mapRef && !mapRef.current?.contains(activeElement)) {
        return false;
      }
      // deck.gl focuses its event root inside the overlay wrapper.
      return Boolean(
        activeElement &&
          (activeElement.id === DECKGL_RENDER_LAYER ||
            (activeElement.classList.contains('deck-events-root') &&
              activeElement.closest(`#${DECKGL_RENDER_LAYER}`)))
      );
    };

    isTypingTarget = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      if (!element) {
        return false;
      }
      const tagName = element.tagName;
      return (
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        Boolean(element.isContentEditable)
      );
    };

    _onKeyPressed = (event: KeyboardEvent) => {
      // Backspace and Escape undo ruler points while measuring, even from another split map.
      if (isRulerDraftActive()) return;

      const isEscape = event.keyCode === KeyEvent.DOM_VK_ESCAPE || event.key === 'Escape';
      if (isEscape && !this.isTypingTarget(event.target)) {
        const drawing = EditorLayerUtils.isDrawingActive(true, this.props.editor.mode);
        if (drawing) {
          this.props.onSetEditorMode(EDITOR_MODES.EDIT);
          this.props.onSelect(null);
        } else if (this.isInFocus()) {
          this.props.onSelect(null);
        }
        return;
      }

      if (this.isInFocus()) {
        switch (event.keyCode) {
          case KeyEvent.DOM_VK_DELETE:
          case KeyEvent.DOM_VK_BACK_SPACE:
            this._onDeleteSelectedFeature();
            break;
          default:
            break;
        }
      }
    };

    _onDeleteSelectedFeature = () => {
      const {editor} = this.props;
      const {selectedFeature} = editor;
      if (selectedFeature) {
        this.props.onDeleteFeature(selectedFeature);
      }
    };

    _closeFeatureAction = () => {
      // reset selection context
      const {selectedFeature} = this.props.editor;
      this.props.onSelect(selectedFeature);
    };

    _togglePolygonFilter = (layer: Layer) => {
      const {selectedFeature} = this.props.editor;
      if (selectedFeature) {
        this.props.onTogglePolygonFilter(layer, selectedFeature);
      }
    };

    _onExtractData = (layer: Layer) => {
      this.props.onExtractData?.(layer);
    };

    _onSetFeatureProperties = (feature: Feature, properties: Record<string, unknown>) => {
      this.props.onSetFeatureProperties(feature, properties);
    };

    render() {
      const {className, datasets, editor, style, index} = this.props;
      const {selectedFeature, selectionContext} = editor;
      const currentFilter = this.currentFilterSelector(this.props);
      const availableLayers = this.availableLayersSelector(this.props);
      const extractableLayers = this.extractableLayersSelector(this.props);

      const {rightClick, position, mapIndex} = selectionContext || {};

      return (
        <PortalEditor
          selectedFeature={selectedFeature as EditableFeature<Polygon>}
          visiblePanel={Boolean(rightClick) && selectedFeature && index === mapIndex}
          datasets={datasets}
          layers={availableLayers}
          extractLayers={extractableLayers}
          currentFilter={currentFilter}
          onClose={this._closeFeatureAction}
          onDeleteFeature={this._onDeleteSelectedFeature}
          onSetFeatureProperties={
            this._onSetFeatureProperties as FeatureActionPanelProps['onSetFeatureProperties']
          }
          onToggleLayer={this._togglePolygonFilter}
          onExtractData={this._onExtractData}
          position={position || null}
          className={className}
          style={style}
        />
      );
    }
  }

  const Editor = React.memo(EditorUnmemoized) as unknown as typeof EditorUnmemoized;
  Editor.displayName = 'Editor';
  return Editor;
}
