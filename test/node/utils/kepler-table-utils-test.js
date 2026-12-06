// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import sinon from 'sinon';
import {PMTilesSource} from '@loaders.gl/pmtiles';

import {DatasetType, PMTilesType, RemoteTileFormat} from '@kepler.gl/constants';
import {createNewDataEntry} from '@kepler.gl/table';
import {createNewDataEntryMock} from 'test/helpers/table-utils';
import {PMTILES_METADATA} from 'test/fixtures/tile-metadata';

test('Dataset Utils -> createNewDataEntry', t => {
  const task = createNewDataEntry({
    info: {id: 'test', color: [0, 92, 255]},
    data: {
      rows: [[10], [20]],
      fields: []
    }
  });

  t.equal(task.label, 'CREATE_TABLE_TASK', 'should create CREATE_TABLE_TASK task');
  t.equal(task.type, 'CREATE_TABLE_TASK', 'should create CREATE_TABLE_TASK task');
  t.deepEqual(
    task.payload,
    {
      info: {id: 'test', color: [0, 92, 255]},
      color: [0, 92, 255],
      opts: {},
      data: {rows: [[10], [20]], fields: [], cols: undefined}
    },
    'should create correct CREATE_TABLE_TASK task payload'
  );

  t.end();
});

test('createNewDataEntry discovers local vector PMTiles metadata and samples missing fields', async t => {
  const file = new File(['archive'], 'roads.pmtiles');
  const getTileData = sinon.stub().resolves({features: [{properties: {kind: 'road'}}]});
  const createSource = sinon.stub(PMTilesSource, 'createDataSource').returns({
    metadata: Promise.resolve({...PMTILES_METADATA, tilejson: {}}),
    getTileData
  });
  try {
    for (const metadataUrl of [file, undefined]) {
      const {roads} = await createNewDataEntryMock({
        info: {id: 'roads', type: DatasetType.VECTOR_TILE},
        metadata: {
          remoteTileFormat: RemoteTileFormat.PMTILES,
          tilesetDataUrl: file,
          tilesetMetadataUrl: metadataUrl
        },
        data: {fields: [], rows: []}
      });
      t.equal(roads.metadata.pmtilesType, PMTilesType.MVT, 'recognizes the vector archive');
      t.deepEqual(roads.metadata.bounds, PMTILES_METADATA.boundingBox.flat(), 'reads the bounds');
      t.equal(roads.metadata.minZoom, 0, 'preserves zero minimum zoom');
      t.deepEqual(
        roads.fields.map(f => f.name),
        ['kind'],
        'discovers the tile attribute'
      );
    }
    t.ok(
      createSource.getCalls().every(call => call.args[0] === file),
      'reads directly from the file'
    );
    t.ok(getTileData.calledTwice, 'samples a tile for each import');
  } finally {
    createSource.restore();
  }
  t.end();
});

test('createNewDataEntry recognizes local raster PMTiles without pre-parsed metadata', async t => {
  const archive = new Blob(['archive']);
  const createSource = sinon.stub(PMTilesSource, 'createDataSource').returns({
    metadata: Promise.resolve({...PMTILES_METADATA, tileMIMEType: 'image/png'})
  });
  const fetch = sinon.stub(globalThis, 'fetch').rejects(new Error('Unexpected STAC request'));
  try {
    const {imagery} = await createNewDataEntryMock({
      info: {id: 'imagery', type: DatasetType.RASTER_TILE},
      metadata: {metadataUrl: archive},
      data: {fields: [], rows: []}
    });
    t.equal(createSource.firstCall.args[0], archive, 'opens the archive directly');
    t.ok(fetch.notCalled, 'skips the STAC request');
    t.equal(imagery.metadata.pmtilesType, PMTilesType.RASTER, 'selects raster PMTiles rendering');
    t.deepEqual(imagery.metadata.bounds, PMTILES_METADATA.boundingBox.flat(), 'reads the bounds');
    t.equal(imagery.metadata.maxZoom, PMTILES_METADATA.maxZoom, 'reads the maximum zoom');
  } finally {
    createSource.restore();
    fetch.restore();
  }
  t.end();
});
