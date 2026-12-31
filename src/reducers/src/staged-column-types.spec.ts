/**
 * Reading files needs Response and Blob streams, which jsdom does not provide.
 * @jest-environment node
 */

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {applyMiddleware, createStore, Store} from 'redux';

import {
  changeStagedColumnTypes,
  clearStagedLoadedFiles,
  loadFiles,
  loadFilesSuccess,
  stageLoadedFiles,
  toggleModal
} from '@kepler.gl/actions';
import {ADD_DATA_ID} from '@kepler.gl/constants';
import {taskMiddleware} from '@kepler.gl/tasks';
import {initApplicationConfig} from '@kepler.gl/utils';

import type {KeplerGlState} from './combined-updaters';
import {coreReducerFactory} from './core';

describe('column types of staged files', () => {
  const setEnabled = (enableColumnTypeSelection: boolean) =>
    initApplicationConfig({enableColumnTypeSelection});
  beforeAll(() => {
    // The delay between files uses window timers.
    (globalThis as any).window = globalThis;
  });
  afterEach(() => setEnabled(false));
  afterAll(() => {
    delete (globalThis as any).window;
  });

  const waitFor = async (done: () => boolean) => {
    for (let i = 0; i < 200 && !done(); i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(done()).toBe(true);
  };

  async function stageCsv(text: string) {
    const store: Store<KeplerGlState> = createStore(
      coreReducerFactory() as any,
      applyMiddleware(taskMiddleware as any)
    ) as any;
    const visState = () => store.getState().visState;
    const staged = () => visState().stagedToAdd?.[0];
    store.dispatch(toggleModal(ADD_DATA_ID));
    store.dispatch(
      loadFiles([new File([text], 'codes.csv')], stageLoadedFiles, {deferAddToMap: true})
    );
    await waitFor(() => Boolean(staged()));
    return {store, visState, staged};
  }

  test('adds the dataset with the chosen types and original values', async () => {
    setEnabled(true);
    const {store, visState, staged} = await stageCsv(
      'zip,cell,n\n01234,8a2a1072b59ffff,1\n02139,8a2a1072b5affff,2\n'
    );
    const {id} = staged().info;

    store.dispatch(changeStagedColumnTypes(id, {zip: 'string', cell: 'string'}));
    expect(staged().columnTypes.requestId).toEqual(expect.any(Number));
    await waitFor(() => !staged().columnTypes.requestId);

    store.dispatch(loadFilesSuccess(visState().stagedToAdd!));
    await waitFor(() => Boolean(visState().datasets[id]));
    const {fields, dataContainer} = visState().datasets[id];
    expect(fields.map(({type}) => type)).toEqual(['string', 'string', 'integer']);
    expect(dataContainer.rowAsArray(0)).toEqual(['01234', '8a2a1072b59ffff', 1]);
  });

  test('changes the newest file when the same name is dropped twice', async () => {
    setEnabled(true);
    const {store, visState, staged} = await stageCsv('zip\n01234\n');
    const {id} = staged().info;
    const newest = () => visState().stagedToAdd![1];
    store.dispatch(
      loadFiles([new File(['zip\n05678\n'], 'codes.csv')], stageLoadedFiles, {
        deferAddToMap: true
      })
    );
    await waitFor(() => Boolean(newest()));

    store.dispatch(changeStagedColumnTypes(id, {zip: 'string'}));
    await waitFor(() => !newest().columnTypes.requestId);
    store.dispatch(loadFilesSuccess(visState().stagedToAdd!));
    await waitFor(() => Boolean(visState().datasets[id]));
    expect(visState().datasets[id].dataContainer.rowAsArray(0)).toEqual(['05678']);
  });

  test('drops a result that arrives after the files were discarded', async () => {
    setEnabled(true);
    const {store, visState, staged} = await stageCsv('zip\n01234\n');
    store.dispatch(changeStagedColumnTypes(staged().info.id, {zip: 'string'}));
    store.dispatch(clearStagedLoadedFiles());
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(visState().stagedToAdd).toBeNull();
  });

  test('keeps the staged data and reports why the file could not be read again', async () => {
    setEnabled(true);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const {store, staged} = await stageCsv('zip\n01234\n');
    const {data, columnTypes, info} = staged();
    // The file was emptied on disk after it was dropped.
    columnTypes.source.file = new File([''], 'codes.csv');

    store.dispatch(changeStagedColumnTypes(info.id, {zip: 'string'}));
    await waitFor(() => !staged().columnTypes.requestId);
    expect(staged().data).toBe(data);
    expect(staged().columnTypes.error).toEqual(expect.any(String));
    warn.mockRestore();
  });

  test('keeps no file and ignores changes when the option is off', async () => {
    const {store, visState, staged} = await stageCsv('zip\n01234\n');
    expect(staged().columnTypes).toBeUndefined();
    const before = visState();
    store.dispatch(changeStagedColumnTypes(staged().info.id, {zip: 'string'}));
    expect(visState()).toBe(before);
  });
});
