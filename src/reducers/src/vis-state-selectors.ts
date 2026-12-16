// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {createSelector} from 'reselect';
import {isKeplerFileFormatAccepted} from '@kepler.gl/processors';
import {getApplicationConfig} from '@kepler.gl/utils';

// NOTE: default formats must match loader-registry-test.js
const DEFAULT_FILE_EXTENSIONS = [
  'csv',
  'tsv',
  'dsv',
  'json',
  'geojson',
  'arrow',
  'parquet',
  'ndjson',
  'jsonl',
  'ndgeojson',
  'geojsonl',
  'ldgeojson',
  'kml',
  'gpx',
  'tcx',
  'shp',
  'zip',
  'dbf',
  'shx',
  'prj',
  'cpg',
  'xlsx',
  'xls',
  'xlsm',
  'xlsb',
  'fgb',
  'pmtiles'
];
// One chip per format family. Aliases (tsv, jsonl, ndgeojson, shapefile,
// excel, flatgeobuf, sidecars, …) stay accepted via DEFAULT_FILE_EXTENSIONS
// and are not shown as extra icons. Zip is its own format name: an archive
// can hold any of these datasets, not only a shapefile.
const DISPLAY_FILE_EXTENSIONS = [
  'csv',
  'json',
  'geojson',
  'parquet',
  'pmtiles',
  'arrow',
  'geojsonl',
  'kml',
  'gpx',
  'tcx'
];
const DISPLAY_FILE_FORMATS = [
  'CSV',
  'Json',
  'GeoJSON',
  'Arrow',
  'Parquet',
  'GeoJSONL',
  'KML',
  'GPX',
  'TCX',
  'Shapefile',
  'Zip',
  'Excel',
  'FlatGeobuf',
  'PMTiles'
];

interface LoaderInfo {
  name: string;
  extensions: string[];
}

export const getFileFormatNames = createSelector(
  (state: {loaders: LoaderInfo[]}) => state.loaders,
  () => getApplicationConfig().acceptedFileFormats,
  (loaders, _acceptedFileFormats) => [
    ...DISPLAY_FILE_FORMATS.filter(isKeplerFileFormatAccepted),
    ...loaders.map(loader => loader.name)
  ]
);

export const getFileExtensions = createSelector(
  (state: {loaders: LoaderInfo[]}) => state.loaders,
  () => getApplicationConfig().acceptedFileFormats,
  (loaders, _acceptedFileFormats) => [
    ...DEFAULT_FILE_EXTENSIONS.filter(isKeplerFileFormatAccepted),
    ...loaders.flatMap(loader => loader.extensions)
  ]
);

export const getDisplayedFileExtensions = createSelector(getFileExtensions, extensions => {
  const shown = DISPLAY_FILE_EXTENSIONS.filter(ext => extensions.includes(ext));
  const custom = extensions.filter(ext => !DEFAULT_FILE_EXTENSIONS.includes(ext));
  return [...shown, ...custom];
});
