// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {fetch} from 'global';
import {useEffect, useState} from 'react';

import {PMTilesSource, PMTilesMetadata} from '@loaders.gl/pmtiles';

import {withPublicTitilerCorsCacheKey} from '@kepler.gl/common-utils';
import {VectorTileMetadata} from '@kepler.gl/table';
import {JsonObjectOrArray, StacTypes} from '@kepler.gl/types';
import {RasterTileType} from '@kepler.gl/constants';

type RasterMetadataResponse = VectorTileMetadata | StacTypes.CompleteSTACObject | null;

export type FetchJsonProps = {
  url: string | Blob | null;
  rasterTileType: RasterTileType;
  options?: JsonObjectOrArray;
  process: (
    json: PMTilesMetadata | JsonObjectOrArray,
    options: {metadataUrl: string; rasterTileType: RasterTileType}
  ) => RasterMetadataResponse | Error;
};

export type UseFetchJsonReturn = {
  data: RasterMetadataResponse;
  loading: boolean;
  error: Error | null;
};

export default function useFetchJson({
  url,
  rasterTileType,
  options,
  process
}: FetchJsonProps): UseFetchJsonReturn {
  const [state, setState] = useState<UseFetchJsonReturn>({data: null, loading: false, error: null});

  useEffect(() => {
    let active = true;
    setState({data: null, loading: Boolean(url), error: null});
    if (!url) return;

    async function loadMetadata(source: string | Blob) {
      try {
        let rawMetadata: PMTilesMetadata | JsonObjectOrArray | null;
        if (rasterTileType === RasterTileType.PMTILES) {
          rawMetadata = await PMTilesSource.createDataSource(source, {}).metadata;
        } else {
          if (typeof source !== 'string') throw new Error('STAC metadata requires a URL');
          const response = await fetch(withPublicTitilerCorsCacheKey(source), options);
          if (!response.ok) throw new Error(`Failed Fetch ${source}`);
          rawMetadata = await response.json();
        }
        if (!active) return;
        if (!rawMetadata) throw new Error('Failed to fetch metadata');

        const metadataUrl =
          typeof source === 'string' ? source : source instanceof File ? source.name : '';
        const data = process(rawMetadata, {rasterTileType, metadataUrl});
        if (data instanceof Error) throw data;
        setState({data, loading: false, error: null});
      } catch (error) {
        if (active) setState({data: null, loading: false, error: error as Error});
      }
    }

    void loadMetadata(url);
    return () => {
      active = false;
    };
  }, [url, rasterTileType, options, process]);

  return state;
}
