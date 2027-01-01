// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useContext} from 'react';
import {act, fireEvent, screen} from '@testing-library/react';
import {createStore} from 'redux';
import {Provider} from 'react-redux';
import {KeplerGlFactory} from '@kepler.gl/components';
import {KeplerGlLayers} from '@kepler.gl/layers';
import {getNewLayerGroup, keplerGlReducerCore} from '@kepler.gl/reducers';
import type {LayerOrder, LayerPropertyTransition} from '@kepler.gl/types';
import {renderWithTheme} from 'test/helpers/component-jest-utils';
import {layerAttributionSelector} from './kepler-gl';
import {EffectAnimationPreviewContext} from './effects/effect-animation-preview';

const CREDIT = {title: 'Imagery provider', url: 'https://imagery.example/', logoUrl: 'logo.png'};

const switchAt = (timeMs: number, visible: boolean): Record<string, LayerPropertyTransition[]> => ({
  isVisible: [
    {
      id: 'switch',
      startTimeMs: timeMs,
      endTimeMs: timeMs,
      startValue: visible ? 0 : 1,
      endValue: visible ? 1 : 0,
      easing: 'linear'
    }
  ]
});

function creditedLayer(config: Record<string, unknown>) {
  const layer = new KeplerGlLayers.PointLayer({id: 'imagery', dataId: 'places'});
  layer.updateLayerConfig(config);
  layer.updateMeta({attribution: {...CREDIT}});
  return layer;
}

const Empty = () => null;
const Children = ({children}: React.PropsWithChildren) => <>{children}</>;

// Stands in for the map: shows the credits it was given and drives the real preview clock.
const MapStub = ({datasetAttributions, attributionLogos}: any) => {
  const preview = useContext(EffectAnimationPreviewContext);
  return (
    <>
      <output>{datasetAttributions.map(({title}) => title).join()}</output>
      <output>{attributionLogos.map(({logoUrl}) => logoUrl).join()}</output>
      <button onClick={() => preview?.seek(500)}>before</button>
      <button onClick={() => preview?.seek(1500)}>after</button>
      <button onClick={() => preview?.stop()}>stop</button>
    </>
  );
};

const Map = (KeplerGlFactory as any)(
  Empty,
  Empty,
  MapStub,
  Children,
  Empty,
  Empty,
  Empty,
  Empty,
  Children
);

function renderMap(layer: ReturnType<typeof creditedLayer>, layerOrder: LayerOrder) {
  const initial = keplerGlReducerCore(undefined, {type: 'init'} as any);
  const store = createStore((state: any) => state, {
    ...initial,
    uiState: {...initial.uiState, currentModal: null},
    visState: {...initial.visState, layers: [layer], layerData: [{}], layerOrder}
  });
  renderWithTheme(
    <Provider store={store}>
      <Map
        id="map"
        mapboxApiAccessToken="pk.test"
        selector={state => state}
        dispatch={store.dispatch}
      />
    </Provider>
  );
}

const shownCredits = () => screen.getAllByRole('status').map(node => node.textContent);
const press = (name: string) => act(() => void fireEvent.click(screen.getByText(name)));

const SHOWN = [CREDIT.title, CREDIT.logoUrl];
const HIDDEN = ['', ''];

test('credits a hidden layer while a visibility switch shows it', () => {
  renderMap(creditedLayer({isVisible: false, propertyTransitions: switchAt(1000, true)}), [
    'imagery'
  ]);
  expect(shownCredits()).toEqual(HIDDEN);
  press('after');
  expect(shownCredits()).toEqual(SHOWN);
  press('before');
  expect(shownCredits()).toEqual(HIDDEN);
  press('after');
  press('stop');
  expect(shownCredits()).toEqual(HIDDEN);
});

test('drops the credit while a nested group switch hides the layer', () => {
  const inner = getNewLayerGroup({id: 'inner', layerOrder: ['imagery']});
  const outer = {
    ...getNewLayerGroup({id: 'outer', layerOrder: [inner]}),
    propertyTransitions: switchAt(1000, false)
  };
  renderMap(creditedLayer({isVisible: true}), [outer]);
  expect(shownCredits()).toEqual(SHOWN);
  press('before');
  expect(shownCredits()).toEqual(SHOWN);
  press('after');
  expect(shownCredits()).toEqual(HIDDEN);
});

test('keeps credits updated by the layer during a preview after it stops', () => {
  const layer = creditedLayer({isVisible: true, propertyTransitions: switchAt(1000, true)});
  renderMap(layer, ['imagery']);
  press('after');
  // Google 3D Tiles replaces its credits as tiles load, without a parent render.
  layer.updateMeta({attribution: {...CREDIT, title: 'Updated provider'}});
  press('stop');
  expect(shownCredits()).toEqual(['Updated provider', CREDIT.logoUrl]);
});

test('layer credits follow saved visibility and live metadata without a preview', () => {
  const layer = creditedLayer({isVisible: true});
  const visState = {layers: [layer], layerOrder: ['imagery'] as LayerOrder};
  expect(layerAttributionSelector({visState})).toEqual([CREDIT]);

  layer.meta.attribution.title = 'Updated provider';
  expect(layerAttributionSelector({visState})).toEqual([{...CREDIT, title: 'Updated provider'}]);

  const hidden = getNewLayerGroup({isVisible: false, layerOrder: ['imagery']});
  expect(layerAttributionSelector({visState: {...visState, layerOrder: [hidden]}})).toEqual([]);
  expect(layerAttributionSelector({visState: {}})).toEqual([]);
});
