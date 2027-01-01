// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Browser side of the visual tests. `?scene=<name>` renders one scene as a grid of maps.
// capture.js reads `window.visualTest` and takes the screenshot.

import React from 'react';
import {createRoot} from 'react-dom/client';
import {Provider} from 'react-redux';
import {applyMiddleware, combineReducers, createStore} from 'redux';

import KeplerGl from '@kepler.gl/components';
import {addDataToMap, updateMap, wrapTo} from '@kepler.gl/actions';
import {NO_MAP_ID} from '@kepler.gl/constants';
import keplerGlReducer, {enhanceReduxMiddleware} from '@kepler.gl/reducers';
import {initApplicationConfig} from '@kepler.gl/utils';

import {CENTER, customIcons} from './fixtures';
import {Variant, createScenes} from './scenes';

const DATA_ID = 'data';
const COLUMNS = 3;
const MAP_WIDTH = 360;
const MAP_HEIGHT = 280;

initApplicationConfig({
  cdnUrl: `${window.location.origin}/cdn`,
  customIcons,
  enableA5Layer: true,
  enableAnnotations: false,
  enableMapNavigationControl: false,
  enableMapScale: false,
  enableWMSLayer: false
});

// Only the map is under test, so hide the controls that cover it.
const STYLES = `
  * {animation: none !important; transition: none !important}
  body {margin: 0; background: #fff}
  #scene {display: grid; grid-template-columns: repeat(${COLUMNS}, ${MAP_WIDTH}px); width: max-content}
  .variant-label {font: 12px/20px sans-serif; padding: 0 4px; color: #000}
  .variant-map {position: relative; width: ${MAP_WIDTH}px; height: ${MAP_HEIGHT}px; overflow: hidden}
  .map-control, .bottom-widget--container, .attrition-link, .attrition-logo, .maplibregl-control-container {
    display: none !important
  }
`;

const store = createStore(
  combineReducers({
    keplerGl: keplerGlReducer.initialState({
      uiState: {readOnly: true, currentModal: null},
      mapStyle: {styleType: NO_MAP_ID}
    })
  }),
  {},
  applyMiddleware(...enhanceReduxMiddleware([]))
);

// The deck.gl instance of each map, by map index.
const decks: any[] = [];

const getMapId = (index: number) => `map-${index}`;

const getMapState = ({mapState}: Variant) => ({
  ...CENTER,
  zoom: 10.6,
  pitch: 0,
  bearing: 0,
  ...mapState
});

const nextFrame = () => new Promise(done => requestAnimationFrame(done));

function loadVariant(variant: Variant, index: number) {
  const {data, dataset, layers, filters = [], visState} = variant;
  const action = addDataToMap({
    datasets: {
      info: {id: DATA_ID, label: 'data', ...(dataset ? {type: dataset.type} : {})},
      data: data ?? {fields: [], rows: []},
      ...(dataset ? {metadata: dataset.metadata} : {})
    } as any,
    options: {centerMap: false, autoCreateLayers: false, readOnly: true},
    config: {
      version: 'v1',
      config: {
        mapState: getMapState(variant),
        mapStyle: {styleType: NO_MAP_ID},
        visState: {
          ...visState,
          filters: filters.map((filter, i) => ({id: `filter-${i}`, dataId: [DATA_ID], ...filter})),
          layers: layers.map((layer, i) => ({
            id: `layer-${i}`,
            type: layer.type,
            config: {
              dataId: DATA_ID,
              label: `layer ${i}`,
              color: [30, 150, 190],
              isVisible: true,
              columns: layer.columns ?? {},
              visConfig: layer.visConfig ?? {},
              ...layer.config
            },
            visualChannels: layer.channels ?? {}
          }))
        }
      }
    } as any
  });
  store.dispatch(wrapTo(getMapId(index), action));
}

function Scene({variants}: {variants: Variant[]}) {
  return (
    <Provider store={store}>
      <div id="scene">
        {variants.map(({label}, index) => (
          <div key={label}>
            <div className="variant-label">{label}</div>
            <div className="variant-map" data-label={label}>
              <KeplerGl
                id={getMapId(index)}
                width={MAP_WIDTH}
                height={MAP_HEIGHT}
                mapboxApiAccessToken=""
                deckGlProps={{useDevicePixels: false, deviceProps: {debug: false}}}
                onDeckInitialized={(deck: any) => {
                  decks[index] = deck;
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Provider>
  );
}

async function loadScene(variants: Variant[]) {
  // KeplerGl registers its instance when it mounts.
  const isMounted = (_: Variant, index: number) =>
    Boolean((store.getState() as any).keplerGl[getMapId(index)]);
  while (!variants.every(isMounted)) await nextFrame();

  // Move the cameras before the layers exist. The heatmap layer keeps the texture of the
  // first viewport it sees, so a camera that moves later would make the result random.
  variants.forEach((variant, index) =>
    store.dispatch(wrapTo(getMapId(index), updateMap(getMapState(variant))))
  );
  for (let i = 0; i < 3; i++) await nextFrame();
  while (!variants.every((_, index) => decks[index]?.layerManager)) await nextFrame();
  variants.forEach(({timeSeconds}, index) => {
    if (timeSeconds === undefined) return;
    const {timeline} = decks[index].layerManager.context;
    timeline.pause();
    timeline.setTime(timeSeconds * 1000);
  });
  variants.forEach(loadVariant);
}

const scenes = createScenes();
const sceneName = new URLSearchParams(window.location.search).get('scene');

const visualTest = {
  sceneNames: Object.keys(scenes),
  /**
   * Names what is not loaded yet; empty once deck.gl has every layer of every map and their
   * images and models. Until then a map can look finished: the loading badge does not move.
   */
  getMissing: (): string[] => {
    const variants = scenes[sceneName as string];
    const {keplerGl} = store.getState() as any;
    return variants.flatMap(({label, layers, filters = []}, index) => {
      const loaded = keplerGl[getMapId(index)]?.visState.layers ?? [];
      if (loaded.length !== layers.length) {
        return [`"${label}" has ${loaded.length} of ${layers.length} layers`];
      }
      // kepler.gl drops a saved filter that it cannot apply.
      const loadedFilters = keplerGl[getMapId(index)].visState.filters;
      if (loadedFilters.length !== filters.length) {
        return [`"${label}" has ${loadedFilters.length} of ${filters.length} filters`];
      }
      const deckLayers: any[] = decks[index]?.layerManager?.getLayers() ?? [];
      return loaded
        .filter(({id}) => {
          const parts = deckLayers.filter(deckLayer => deckLayer.id.startsWith(id));
          return !parts.length || !parts.every(({isLoaded}) => isLoaded);
        })
        .map(({id}) => `"${label}": ${id} did not finish loading`);
    });
  },
  /** Error notifications: kepler.gl reports layer and deck.gl errors there. */
  getErrors: (): string[] => {
    const {keplerGl} = store.getState() as any;
    return scenes[sceneName as string].flatMap(({label}, index) =>
      (keplerGl[getMapId(index)]?.uiState.notifications ?? [])
        .filter(({type}) => type === 'error')
        .map(({message}) => `"${label}": ${message}`)
    );
  }
};
(window as any).visualTest = visualTest;

if (sceneName) {
  const style = document.createElement('style');
  style.textContent = STYLES;
  document.head.appendChild(style);
  createRoot(document.getElementById('root') as HTMLElement).render(
    <Scene variants={scenes[sceneName]} />
  );
  loadScene(scenes[sceneName]);
}
