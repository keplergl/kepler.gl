// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import uniq from 'es-toolkit/compat/uniq';
import {isBlob} from 'es-toolkit';
import KeplerTable, {Datasets} from './kepler-table';
import {ProtoDataset, RGBColor} from '@kepler.gl/types';
import Task from '@kepler.gl/tasks-core';
import type {TaskDescriptor} from '@kepler.gl/tasks-core';

import {
  DatasetType,
  RasterTileSourceMetadata,
  PMTilesDatasetSource,
  PMTilesType,
  RemoteTileFormat,
  VectorTileSourceMetadata,
  WMSDatasetMetadata,
  ZarrDatasetMetadata
} from '@kepler.gl/constants';
import {withPublicTitilerCorsCacheKey} from '@kepler.gl/common-utils';
import {
  hexToRgb,
  validateInputData,
  datasetColorMaker,
  getApplicationConfig
} from '@kepler.gl/utils';

import {load} from '@loaders.gl/core';
import {/* MVTSource,*/ TileJSON} from '@loaders.gl/mvt';
import {PMTilesSource, PMTilesMetadata} from '@loaders.gl/pmtiles';
import {WMSCapabilities, WMSCapabilitiesLoader} from '@loaders.gl/wms';

import {getMVTMetadata} from './tileset/tileset-utils';
import {parseRasterMetadata} from './tileset/raster-tile-utils';
import {
  parseVectorMetadata,
  getFieldsFromTile,
  VectorTileMetadata
} from './tileset/vector-tile-utils';
import {buildWmsGetCapabilitiesUrl, wmsCapabilitiesToDatasetMetadata} from './tileset/wms-utils';
import {clearZarrStoreCache, getZarrMetadata} from './tileset/zarr-utils';

// apply a color for each dataset
// to use as label colors
const datasetColors = [
  '#8F2FBF',
  '#005CFF',
  '#C06C84',
  '#F8B195',
  '#547A82',
  '#3EACA8',
  '#A2D4AB'
].map(hexToRgb);

export function getNewDatasetColor(datasets: Datasets): RGBColor {
  const presetColors = datasetColors.map(String);
  const usedColors = uniq(Object.values(datasets).map(d => String(d.color))).filter(c =>
    presetColors.includes(c)
  );

  if (usedColors.length === presetColors.length) {
    // if we already depleted the pool of color
    return datasetColorMaker.next().value;
  }

  let color = datasetColorMaker.next().value;
  while (usedColors.includes(String(color))) {
    color = datasetColorMaker.next().value;
  }

  return color;
}

/**
 * Take datasets payload from addDataToMap, create datasets entry save to visState
 */
export function createNewDataEntry(
  {info, data, ...opts}: ProtoDataset,
  datasets: Datasets = {}
): TaskDescriptor | null {
  const TableClass = getApplicationConfig().table ?? KeplerTable;
  let dataValidator = validateInputData;
  if (typeof TableClass.getInputDataValidator === 'function') {
    dataValidator = TableClass.getInputDataValidator();
  }

  const validatedData = dataValidator(data);
  if (!validatedData) {
    return null;
  }

  const previous = info?.id ? datasets[info.id] : undefined;
  if (previous) {
    const hasLocalArchive =
      (info.type === DatasetType.VECTOR_TILE &&
        opts.metadata?.remoteTileFormat === RemoteTileFormat.PMTILES &&
        isBlob(opts.metadata.tilesetDataUrl)) ||
      (info.type === DatasetType.RASTER_TILE && isBlob(opts.metadata?.metadataUrl));
    if (!hasLocalArchive) {
      return UPDATE_TABLE_TASK({table: previous, data: validatedData});
    }
    // A reselected archive needs a fresh source and schema under the saved layer's dataset ID.
    info = {...info, label: previous.label};
  }

  info = info || {};
  const color = info.color || previous?.color || getNewDatasetColor(datasets);

  return CREATE_TABLE_TASK({
    info,
    color,
    opts,
    data: data.arrowTable ? {...validatedData, arrowTable: data.arrowTable} : validatedData,
    ...(previous ? {previous} : {})
  });
}

async function updateTable({table, data}) {
  const updated = await table.update(data); // Assuming `table` has an `update` method
  return updated;
}

type CreateTableProps = {
  previous?: KeplerTable;
  info: any;
  color: RGBColor;
  opts: {
    metadata?: Record<string, unknown>;
  };
  data: any;
};

async function createTable(datasetInfo: CreateTableProps) {
  const {info, color, opts} = datasetInfo;
  const {data} = datasetInfo;

  // update metadata for remote tiled datasets
  const refreshedMetadata = await refreshRemoteData(datasetInfo);
  let metadata = opts.metadata;
  if (refreshedMetadata) {
    metadata = {...opts.metadata, ...refreshedMetadata};
    if (metadata.fields) {
      data.fields = metadata.fields;
    }
  }

  const TableClass = getApplicationConfig().table ?? KeplerTable;
  const table = new TableClass({
    info,
    color,
    ...opts,
    metadata
  });
  try {
    await table.importData({data});
  } catch (error) {
    console.error('Failed to create table', error);
    throw error;
  }

  if (datasetInfo.previous) {
    table.dataRevision = datasetInfo.previous.dataRevision + 1;
    table.pinnedColumns = datasetInfo.previous.pinnedColumns;
    table.hiddenColumns = datasetInfo.previous.hiddenColumns;
  }
  return table;
}
const UPDATE_TABLE_TASK = Task.fromPromise(updateTable, 'UPDATE_TABLE_TASK');
const CREATE_TABLE_TASK = Task.fromPromise(createTable, 'CREATE_TABLE_TASK');

/**
 * Fetch metadata for vector tile layers using tilesetMetadataUrl from metadata
 * @param datasetInfo
 * @returns
 */
async function refreshRemoteData(datasetInfo: CreateTableProps): Promise<object | null> {
  const {type} = datasetInfo.info;
  switch (type) {
    case DatasetType.VECTOR_TILE:
      return await refreshVectorTileMetadata(datasetInfo);
    case DatasetType.RASTER_TILE:
      return await refreshRasterTileMetadata(datasetInfo);
    case DatasetType.WMS_TILE:
      return await refreshWMSMetadata(datasetInfo);
    case DatasetType.ZARR:
      return await refreshZarrMetadata(datasetInfo);
    case DatasetType.TILE_3D:
      return null;
    case DatasetType.BITMAP:
      return null;
    case DatasetType.EXTERNALLY_HOSTED:
      return null;
    default:
      return null;
  }
}

function isPMTilesSource(value: unknown): value is PMTilesDatasetSource {
  return (typeof value === 'string' && value.length > 0) || isBlob(value);
}

async function refreshVectorTileMetadata(
  datasetInfo: CreateTableProps
): Promise<VectorTileMetadata | null> {
  const {remoteTileFormat, tilesetDataUrl, tilesetMetadataUrl} =
    (datasetInfo.opts.metadata as VectorTileSourceMetadata) || {};
  const metadataSource = tilesetMetadataUrl ?? (isBlob(tilesetDataUrl) ? tilesetDataUrl : null);

  try {
    let rawMetadata: PMTilesMetadata | TileJSON | null = null;
    if (
      remoteTileFormat === RemoteTileFormat.MVT &&
      typeof metadataSource === 'string' &&
      typeof tilesetDataUrl === 'string'
    ) {
      rawMetadata = await getMVTMetadata(metadataSource);
    } else if (
      remoteTileFormat === RemoteTileFormat.PMTILES &&
      isPMTilesSource(metadataSource) &&
      isPMTilesSource(tilesetDataUrl)
    ) {
      const tileSource = PMTilesSource.createDataSource(metadataSource, {});
      rawMetadata = await tileSource.metadata;
    } else {
      return null;
    }

    if (rawMetadata) {
      const metadata = parseVectorMetadata(rawMetadata);

      await getFieldsFromTile({
        remoteTileFormat,
        tilesetUrl: tilesetDataUrl,
        metadataUrl: metadataSource,
        metadata
      });

      return metadata;
    }
  } catch (err) {
    // ignore for now, and use old metadata
  }
  return null;
}

async function refreshRasterTileMetadata(datasetInfo: CreateTableProps): Promise<any | null> {
  const {metadataUrl, pmtilesType} = (datasetInfo.opts.metadata as RasterTileSourceMetadata) || {};

  if (!isPMTilesSource(metadataUrl)) {
    return null;
  }

  try {
    if (isBlob(metadataUrl) || pmtilesType === PMTilesType.RASTER) {
      const tileSource = PMTilesSource.createDataSource(metadataUrl, {});
      const rawMetadata: PMTilesMetadata = await tileSource.metadata;

      if (rawMetadata) {
        return parseVectorMetadata(rawMetadata);
      }
    } else {
      // it's stac raster tiles
      const response = await fetch(withPublicTitilerCorsCacheKey(metadataUrl));
      if (!response.ok) {
        throw new Error(`Failed Fetch ${metadataUrl}`);
      }
      const rawMetadata = await response.json();

      const metadata = parseRasterMetadata(rawMetadata, {allowCollections: true});
      if (metadata instanceof Error) {
        throw new Error(`Failed to parse metadata ${metadata.message}`);
      }

      return metadata;
    }
  } catch (err) {
    // ignore for now, and use old metadata
  }
  return null;
}

async function refreshWMSMetadata(datasetInfo: CreateTableProps): Promise<any | null> {
  const {remoteTileFormat, tilesetDataUrl} =
    (datasetInfo.opts.metadata as WMSDatasetMetadata) || {};

  if (remoteTileFormat !== RemoteTileFormat.WMS || typeof tilesetDataUrl !== 'string') {
    return null;
  }

  try {
    const data = await getWMSCapabilities(tilesetDataUrl);
    return wmsCapabilitiesToDatasetMetadata(data, tilesetDataUrl);
  } catch (err) {
    // ignore for now, and use old metadata
  }
  return null;
}

async function refreshZarrMetadata(datasetInfo: CreateTableProps): Promise<any | null> {
  const {url, variable, variables} = (datasetInfo.opts.metadata as ZarrDatasetMetadata) || {};

  if (typeof url !== 'string') {
    return null;
  }

  // Metadata built by the Add Data form is already complete; only re-read the
  // store when a saved map config carries just the URL.
  if (Array.isArray(variables) && variables.length > 0) {
    return null;
  }

  // URL-only saves have no usable metadata to fall back to. Let failures reach
  // the dataset-loading task's error handler instead of creating an empty table.
  clearZarrStoreCache(url);
  return await getZarrMetadata(url, {variable});
}

export async function getWMSCapabilities(wsmUrl: string): Promise<WMSCapabilities> {
  const capabilitiesUrl = buildWmsGetCapabilitiesUrl(wsmUrl) || wsmUrl;
  return (await load(capabilitiesUrl, WMSCapabilitiesLoader, {
    wms: {includeRawJSON: true}
  })) as WMSCapabilities;
}
