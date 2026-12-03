// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {registerEntry} from '@kepler.gl/actions';
import {KeplerGlWidget} from './widget';
import type {DatasetPayload, WidgetModel} from './types';

// Geometry codecs are unused by DataFrame payloads and fail to load in Jest.
jest.mock('@math.gl/wkb', () => ({}), {virtual: true});
jest.mock('ol/format/GeoJSON.js', () => ({}), {virtual: true});
jest.mock('ol/format/WKB.js', () => ({}), {virtual: true});
jest.mock('ol/format/WKT.js', () => ({}), {virtual: true});

jest.mock('./components/App', () => ({
  App: () => null
}));

type DatasetRows = Record<string, unknown[][]>;

function dataframe(id: string, rows: unknown[][]): DatasetPayload {
  return {
    id,
    format: 'df',
    data: {columns: ['lat', 'lng', 'value'], data: rows}
  };
}

function createModel(data: Record<string, DatasetPayload>): WidgetModel & {
  state: {data: Record<string, DatasetPayload>};
} {
  const state = {data, config: {}, height: 400};
  const model = {
    state,
    get: (key: string) => state[key as keyof typeof state],
    set: (key: string, value: unknown) => {
      state[key as keyof typeof state] = value as never;
    },
    save_changes: () => {},
    on: () => {},
    off: () => {}
  };
  return model as unknown as WidgetModel & {state: {data: Record<string, DatasetPayload>}};
}

function datasetRows(widget: KeplerGlWidget): DatasetRows {
  const datasets = widget['store'].getState().keplerGl.jupyter_kepler?.visState.datasets ?? {};
  return Object.fromEntries(
    Object.entries(datasets).map(([name, table]) => [name, table.dataContainer.flattenData()])
  );
}

async function flushStore() {
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('notebook widget dataset sync', () => {
  async function loadWidget(data: Record<string, DatasetPayload>) {
    const model = createModel(data);
    const widget = new KeplerGlWidget(model, document.createElement('div')) as KeplerGlWidget & {
      registered: boolean;
      loadInitial: () => Promise<void>;
      loadData: () => Promise<void>;
    };
    widget.registered = true;
    widget['store'].dispatch(registerEntry({id: 'jupyter_kepler'}));
    await widget.loadInitial();
    await flushStore();
    return {model, widget};
  }

  test('removes a dataset when Python replaces data with an empty dict', async () => {
    const {model, widget} = await loadWidget({
      cities: dataframe('cities', [[37.8, -122.4, 1]])
    });

    expect(datasetRows(widget)).toEqual({cities: [[37.8, -122.4, 1]]});

    model.state.data = {};
    await widget.loadData();
    await flushStore();

    expect(datasetRows(widget)).toEqual({});
    expect(widget['store'].getState().keplerGl.jupyter_kepler.visState.layers).toEqual([]);
  });

  test('removes only the datasets missing from the replacement dict', async () => {
    const {model, widget} = await loadWidget({
      cities: dataframe('cities', [[37.8, -122.4, 1]]),
      parks: dataframe('parks', [[40.7, -74.0, 2]])
    });

    model.state.data = {parks: dataframe('parks', [[40.7, -74.0, 2]])};
    await widget.loadData();
    await flushStore();

    expect(datasetRows(widget)).toEqual({parks: [[40.7, -74.0, 2]]});
  });

  test('loads a dataset again after it was removed', async () => {
    const {model, widget} = await loadWidget({
      cities: dataframe('cities', [[37.8, -122.4, 1]])
    });

    model.state.data = {};
    await widget.loadData();
    model.state.data = {cities: dataframe('cities', [[37.8, -122.4, 3]])};
    await widget.loadData();
    await flushStore();

    expect(datasetRows(widget)).toEqual({cities: [[37.8, -122.4, 3]]});
  });
});
