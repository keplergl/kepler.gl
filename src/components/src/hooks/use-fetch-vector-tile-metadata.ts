// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {useEffect, useState} from 'react';

import {TileJSON} from '@loaders.gl/mvt';
import {PMTilesSource, PMTilesMetadata} from '@loaders.gl/pmtiles';

import {RemoteTileFormat} from '@kepler.gl/constants';
import {getMVTMetadata, VectorTileMetadata, getFieldsFromTile} from '@kepler.gl/table';

type FetchVectorTileMetadataProps = {
  metadataUrl: string | Blob | null;
  tilesetUrl: string | Blob | null;
  remoteTileFormat: RemoteTileFormat;
  process?: (json: PMTilesMetadata | TileJSON) => VectorTileMetadata | Error | null;
};

const DEFAULT_PROCESS_FUNCTION = (json: PMTilesMetadata | TileJSON): VectorTileMetadata => {
  return {
    metaJson: null,
    bounds: null,
    center: null,
    maxZoom: null,
    minZoom: null,
    fields: [],
    ...json
  };
};

type FetchVectorTileMetadataReturn = {
  data: VectorTileMetadata | null;
  loading: boolean;
  error: Error | null;
};

/** Hook to fetch and return mvt or pmtiles metadata. */
export default function useFetchVectorTileMetadata({
  remoteTileFormat,
  tilesetUrl,
  metadataUrl,
  process = DEFAULT_PROCESS_FUNCTION
}: FetchVectorTileMetadataProps): FetchVectorTileMetadataReturn {
  const [state, setState] = useState<FetchVectorTileMetadataReturn>({
    data: null,
    loading: false,
    error: null
  });

  useEffect(() => {
    let active = true;
    setState({data: null, loading: Boolean(metadataUrl), error: null});
    if (!metadataUrl) return;

    async function loadMetadata(source: string | Blob) {
      try {
        let metadata: PMTilesMetadata | TileJSON | null;
        if (remoteTileFormat === RemoteTileFormat.MVT) {
          if (typeof source !== 'string') throw new Error('MVT metadata requires a URL');
          metadata = await getMVTMetadata(source);
        } else {
          metadata = await PMTilesSource.createDataSource(source, {}).metadata;
        }
        if (!active) return;
        if (!metadata) throw new Error('Failed to fetch metadata');

        const data = process(metadata);
        if (data instanceof Error) throw data;
        await getFieldsFromTile({
          remoteTileFormat,
          tilesetUrl,
          metadataUrl: source,
          metadata: data
        });
        if (active) setState({data, loading: false, error: null});
      } catch (error) {
        if (active) setState({data: null, loading: false, error: error as Error});
      }
    }

    void loadMetadata(metadataUrl);
    return () => {
      active = false;
    };
  }, [metadataUrl, tilesetUrl, remoteTileFormat, process]);

  return state;
}
