// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {StacTypes} from '@kepler.gl/types';

import {DATA_SOURCE_IDS} from './config';
import {
  bboxIntersects,
  computeZRange,
  filterAvailablePresets,
  findAssetWithName,
  getBandIdsForCommonNames,
  getDataSourceParams,
  getDataType,
  getImageMinMax,
  getSTACBounds,
  getUsableAssets,
  timeRangeToStacTemporalInterval
} from './raster-tile-utils';
import type {CompleteSTACObject} from './types';

const BOUNDS = [-122.5, 37.5, -122, 38];

const band = (common_name: string, data_type = 'uint16', name = common_name) => ({
  'eo:bands': [{name, common_name}],
  'raster:bands': [{data_type}]
});

const stacItem = (assets: Record<string, unknown>, id = 'my-image') =>
  ({type: 'Feature', id, bbox: BOUNDS, assets} as unknown as CompleteSTACObject);

const stacCollection = (item_assets: Record<string, unknown>, id = 'my-collection') =>
  ({
    type: 'Collection',
    id,
    item_assets,
    extent: {spatial: {bbox: [BOUNDS, [0, 0, 1, 1]]}}
  } as unknown as CompleteSTACObject);

describe('getDataSourceParams', () => {
  const assets = {red: band('red'), green: band('green'), blue: band('blue')};

  it('loads one band from each asset of an RGB preset', () => {
    expect(getDataSourceParams(stacItem(assets), 'trueColor')).toEqual({
      loadAssetIds: ['red', 'green', 'blue'],
      loadBandIndexes: [0, 0, 0],
      renderBandIndexes: null,
      minZoom: 0,
      maxZoom: 20,
      minPixelValue: 0,
      maxPixelValue: 65535,
      minCategoricalBandValue: undefined,
      maxCategoricalBandValue: undefined,
      globalBounds: BOUNDS,
      dataType: 'uint16'
    });
  });

  it('uses the zoom range of a known collection and its first extent', () => {
    expect(
      getDataSourceParams(stacCollection(assets, DATA_SOURCE_IDS.LANDSAT_C2_L2), 'trueColor')
    ).toMatchObject({minZoom: 7, maxZoom: 12, globalBounds: BOUNDS});
  });

  it('has no parameters when the preset bands are missing', () => {
    expect(getDataSourceParams(stacItem({thermal: band('lwir')}), 'trueColor')).toBeNull();
  });

  it('has no parameters when the preset bands have different data types', () => {
    expect(
      getDataSourceParams(stacItem({...assets, blue: band('blue', 'uint8')}), 'trueColor')
    ).toBeNull();
  });

  it('uses the only asset of a single band image without a selection', () => {
    expect(getDataSourceParams(stacItem({dem: band('pan')}), 'singleBand')).toMatchObject({
      loadAssetIds: ['dem'],
      loadBandIndexes: [0],
      renderBandIndexes: null
    });
  });

  it('loads the selected band of the selected asset', () => {
    expect(
      getDataSourceParams(stacItem(assets), 'singleBand', {
        singleBand: {assetId: 'green', bandIndex: 2}
      })
    ).toMatchObject({loadAssetIds: ['green'], loadBandIndexes: [2]});
  });

  it.each([
    ['nothing is selected among several assets', undefined],
    ['the selected asset does not exist', {assetId: 'swir'}]
  ])('has no single band parameters when %s', (_reason, singleBand) => {
    expect(getDataSourceParams(stacItem(assets), 'singleBand', {singleBand})).toBeNull();
  });
});

describe('getBandIdsForCommonNames', () => {
  const assets = {
    nir: band('nir', 'uint16', 'B8'),
    nir08: band('nir08', 'uint16', 'B8A'),
    red: band('red', 'uint16', 'B4')
  };
  const stac = stacItem(assets);
  const load = (overrides?: Record<string, string>) =>
    getBandIdsForCommonNames(stac, getUsableAssets(stac), ['nir', 'red'], overrides)?.loadAssetIds;

  it('replaces a band by the name or by the common name of another band', () => {
    expect(load()).toEqual(['nir', 'red']);
    expect(load({nir: 'B8A'})).toEqual(['nir08', 'red']);
    expect(load({nir: 'nir08'})).toEqual(['nir08', 'red']);
  });

  it('keeps the original band when the replacement does not exist', () => {
    expect(load({nir: 'B99'})).toEqual(['nir', 'red']);
  });

  it('loads every band of a shared asset and reorders them when rendering', () => {
    const naip = stacItem({
      image: {
        bands: ['red', 'green', 'blue', 'nir'].map(name => ({
          name,
          'eo:common_name': name,
          data_type: 'uint8'
        }))
      }
    });
    expect(getBandIdsForCommonNames(naip, getUsableAssets(naip), ['nir', 'red'])).toEqual({
      loadAssetIds: ['image'],
      loadBandIndexes: [0, 1, 2, 3],
      renderBandIndexes: [3, 0]
    });
  });

  it('returns null when no band is found', () => {
    expect(getBandIdsForCommonNames(stac, getUsableAssets(stac), ['lwir'])).toBeNull();
  });
});

describe('findAssetWithName', () => {
  it('reads the common name of a core band from its description', () => {
    const {assets} = stacItem({
      image: {
        bands: [
          {name: 'b1', description: 'Not a band'},
          {name: 'b2'},
          {name: 'b3', description: ' NIR '}
        ]
      }
    }) as any;
    expect(findAssetWithName(assets, 'nir', 'common_name')).toEqual(['image', 2]);
    expect(findAssetWithName(assets, 'nir', 'name')).toBeNull();
    expect(findAssetWithName(assets, 'red', 'common_name')).toBeNull();
  });
});

describe('getDataType', () => {
  it('reads the data type of the requested assets only', () => {
    const assets = {
      red: band('red', 'uint8'),
      dem: band('pan', 'float32'),
      missing: undefined
    } as any;
    expect(getDataType(assets)).toBeNull();
    expect(getDataType(assets, ['dem'])).toBe('float32');
    expect(getDataType(assets, ['missing'])).toBeNull();
  });
});

describe('getUsableAssets', () => {
  it('leaves out previews and metadata, unless they are also data', () => {
    const asset = band('red');
    const stac = stacItem({
      data: {...asset, roles: ['data']},
      noRole: asset,
      otherRole: {...asset, roles: ['reflectance']},
      thumbnail: {...asset, roles: ['thumbnail']},
      overview: {...asset, roles: ['overview']},
      visual: {...asset, roles: ['visual']},
      metadata: {...asset, roles: ['metadata']},
      visualData: {...asset, roles: ['visual', 'data']},
      noBands: {roles: ['data']}
    });
    expect(Object.keys(getUsableAssets(stac))).toEqual([
      'data',
      'noRole',
      'otherRole',
      'visualData'
    ]);
  });
});

describe('filterAvailablePresets', () => {
  it('returns null without a STAC object or usable assets', () => {
    expect(filterAvailablePresets(null as any, {})).toBeNull();
    expect(filterAvailablePresets(stacItem({}), {})).toBeNull();
  });
});

describe('getSTACBounds', () => {
  it('returns null for an item without a bounding box', () => {
    expect(getSTACBounds({type: 'Feature'} as any)).toBeNull();
  });
});

describe('getImageMinMax', () => {
  it('ignores NaN pixels and cannot read image objects', () => {
    expect(getImageMinMax(new Float32Array([NaN, 3, -2, NaN, 7]))).toEqual([-2, 7]);
    expect(getImageMinMax({width: 1, height: 1} as any)).toEqual([null, null]);
  });
});

describe('bboxIntersects', () => {
  const box = [0, 0, 10, 10];

  it.each([
    ['overlapping', [5, 5, 15, 15], true],
    ['contained', [2, 2, 3, 3], true],
    ['touching', [10, 0, 20, 10], true],
    ['to the east', [11, 0, 20, 10], false],
    ['to the west', [-20, 0, -1, 10], false],
    ['to the north', [0, 11, 10, 20], false],
    ['to the south', [0, -20, 10, -1], false]
  ])('handles a box that is %s', (_position, other, expected) => {
    expect(bboxIntersects(box, other)).toBe(expected);
    expect(bboxIntersects(other, box)).toBe(expected);
  });

  it.each([[undefined], [[100, 100, 110]]])('does not rule out an invalid box: %j', invalid => {
    expect(bboxIntersects(box, invalid as any)).toBe(true);
    expect(bboxIntersects(invalid as any, box)).toBe(true);
  });
});

describe('computeZRange', () => {
  const tile = (minZ: number, maxZ: number) =>
    ({
      content: {
        terrain: {
          header: {
            boundingBox: [
              [0, 0, minZ],
              [1, 1, maxZ]
            ]
          }
        }
      }
    } as any);

  it('spans the elevation of every tile with terrain', () => {
    expect(computeZRange([tile(10, 50), null, {content: {}} as any, tile(-5, 20)])).toEqual([
      -5, 50
    ]);
  });

  it('returns null without terrain', () => {
    expect(computeZRange(null)).toBeNull();
    expect(computeZRange([])).toBeNull();
    expect(computeZRange([null, {content: {}} as any])).toBeNull();
  });
});

describe('timeRangeToStacTemporalInterval', () => {
  const clip = (interval: (string | null)[] | undefined, startDate: string, endDate: string) =>
    timeRangeToStacTemporalInterval(
      {
        extent: {temporal: {interval: interval && [interval]}}
      } as unknown as StacTypes.STACCollection,
      startDate,
      endDate
    );
  const closed = ['2020-01-01T00:00:00Z', '2020-12-31T00:00:00Z'];

  it.each([
    ['inside the collection', '2020-03-01', '2020-04-01', '2020-03-01', '2020-04-01'],
    ['that starts too early', '2019-06-01', '2020-04-01', '2020-01-01', '2020-04-01'],
    ['that ends too late', '2020-03-01', '2021-04-01', '2020-03-01', '2020-12-31'],
    ['around the collection', '2019-01-01', '2022-01-01', '2020-01-01', '2020-12-31'],
    ['before the collection', '2018-01-01', '2018-02-01', '2020-01-01', '2020-01-02'],
    ['after the collection', '2022-01-01', '2022-02-01', '2020-01-01', '2020-12-31']
  ])('clips a range %s', (_position, start, end, startDate, endDate) => {
    expect(clip(closed, start, end)).toEqual({startDate, endDate});
  });

  it('ends an ongoing collection today', () => {
    jest.useFakeTimers().setSystemTime(new Date('2024-06-15T12:00:00Z'));
    try {
      expect(clip(['2020-01-01T00:00:00Z', null], '2024-06-01', '2025-01-01')).toEqual({
        startDate: '2024-06-01',
        endDate: '2024-06-15'
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([[undefined], [[null, '2020-12-31T00:00:00Z']]])(
    'keeps the range when the start of the collection is unknown: %j',
    interval => {
      expect(clip(interval, '2018-01-01', '2022-01-01')).toEqual({
        startDate: '2018-01-01',
        endDate: '2022-01-01'
      });
    }
  );
});
