// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';

const CATEGORIES = ['bike', 'bus', 'car', 'ferry', 'train', 'walk'];
const START_TIME = Date.UTC(2024, 0, 1);

/** Seeded generator (mulberry32), so both revisions process identical input. */
function createRandom(seed = 1) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Trip-like records covering the main field types, with some missing values. */
export function createRecords(count) {
  const random = createRandom();
  return Array.from({length: count}, (_, i) => ({
    id: i,
    time: new Date(START_TIME + i * 1000).toISOString().replace('T', ' ').slice(0, 19),
    latitude: Number((37.5 + random() * 0.5).toFixed(6)),
    longitude: Number((-122.5 + random() * 0.5).toFixed(6)),
    category: CATEGORIES[Math.floor(random() * CATEGORIES.length)],
    active: random() > 0.5,
    distance: random() < 0.05 ? null : Number((random() * 100).toFixed(3)),
    passengers: Math.floor(random() * 6) + 1
  }));
}

export function toCsv(records) {
  const header = Object.keys(records[0]);
  const lines = records.map(record => header.map(key => record[key] ?? '').join(','));
  return [header.join(','), ...lines].join('\n');
}

export function toGeojson(records) {
  const size = 0.002;
  return {
    type: 'FeatureCollection',
    features: records.map(({latitude: lat, longitude: lng, ...properties}) => ({
      type: 'Feature',
      properties,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [lng, lat],
            [lng + size, lat],
            [lng + size, lat + size],
            [lng, lat + size],
            [lng, lat]
          ]
        ]
      }
    }))
  };
}

/** Arrow IPC stream split into record batches, as produced by most writers. */
export function toArrowIpc(records, batchCount = 10) {
  const batchSize = Math.ceil(records.length / batchCount);
  const column = (key, type) => {
    const chunks = [];
    for (let start = 0; start < records.length; start += batchSize) {
      const values = records.slice(start, start + batchSize).map(record => record[key]);
      chunks.push(arrow.vectorFromArray(values, type));
    }
    return chunks[0].concat(...chunks.slice(1));
  };
  const table = new arrow.Table({
    id: column('id', new arrow.Int32()),
    time: column('time', new arrow.Utf8()),
    latitude: column('latitude', new arrow.Float64()),
    longitude: column('longitude', new arrow.Float64()),
    category: column('category', new arrow.Utf8()),
    active: column('active', new arrow.Bool()),
    distance: column('distance', new arrow.Float64()),
    passengers: column('passengers', new arrow.Int32())
  });
  return arrow.tableToIPC(table, 'stream');
}
