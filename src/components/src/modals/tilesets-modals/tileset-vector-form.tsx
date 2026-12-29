// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useEffect, useRef, useState, useMemo} from 'react';
import styled from 'styled-components';

import {isPMTilesUrl} from '@kepler.gl/common-utils';
import {
  DatasetType,
  PMTilesType,
  RemoteTileFormat,
  VectorTileDatasetMetadata,
  REMOTE_TILE
} from '@kepler.gl/constants';
import {TileJSON} from '@loaders.gl/mvt';
import {PMTilesMetadata} from '@loaders.gl/pmtiles';
import {getMetaUrl, parseVectorMetadata, VectorTileMetadata} from '@kepler.gl/table';
import {Merge} from '@kepler.gl/types';
import {getApplicationConfig} from '@kepler.gl/utils';

import {default as useFetchVectorTileMetadata} from '../../hooks/use-fetch-vector-tile-metadata';
import {DatasetCreationAttributes, MetaResponse} from './common';
import {InputLight} from '../../common';

const TilesetInputContainer = styled.div`
  display: grid;
  grid-template-rows: repeat(4, auto);
  row-gap: 18px;
  font-size: 12px;
`;

const TilesetInputDescription = styled.div`
  text-align: center;
  color: ${props => props.theme.AZURE200};
  font-size: 11px;
`;

const ExampleUrlsContainer = styled.div`
  text-align: left;
  color: ${props => props.theme.AZURE200};
  font-size: 11px;
`;

const ExampleTabs = styled.div`
  display: flex;
  gap: 6px;
  margin-top: 6px;
  margin-bottom: 6px;
  flex-wrap: nowrap;
`;

const ExampleTab = styled.div<{active: boolean}>`
  flex: 1 1 0;
  min-width: 0;
  padding: 3px 6px;
  border-radius: 3px;
  cursor: pointer;
  font-size: 11px;
  line-height: 1.3;
  text-align: center;
  background: ${props => (props.active ? props.theme.AZURE400 : 'transparent')};
  color: ${props => (props.active ? props.theme.WHITE : props.theme.AZURE200)};
  border: 1px solid ${props => props.theme.AZURE400};
  &:hover {
    background: ${props => (props.active ? props.theme.AZURE400 : props.theme.AZURE500)};
  }
`;

const ExampleUrl = styled.div`
  word-break: break-all;
  cursor: pointer;
  color: ${props => props.theme.AZURE200};
  font-size: 11px;
`;

const VECTOR_TILE_EXAMPLES = [
  {
    label: 'MVT',
    name: 'USA Population',
    url: 'https://4sq-studio-public.s3.us-west-2.amazonaws.com/vector-tile/cb_v2/{z}/{x}/{y}.pbf'
  },
  {
    label: 'PMTiles',
    name: 'New Zealand buildings',
    url: 'https://r2-public.protomaps.com/protomaps-sample-datasets/nz-buildings-v3.pmtiles'
  },
  {
    label: 'PMTiles',
    name: 'US Zip Codes',
    url: 'https://r2-public.protomaps.com/protomaps-sample-datasets/cb_2018_us_zcta510_500k.pmtiles'
  },
  {
    label: 'PMTiles',
    name: 'Railways',
    url: 'https://4sq-studio-public.s3.us-west-2.amazonaws.com/pmtiles-test/161727fe-7952-4e57-aa05-850b3086b0b2.pmtiles'
  }
];

export type VectorTilesetFormData = {
  name: string;
  dataUrl: string;
  metadataUrl?: string;
};

export type VectorTileDatasetCreationAttributes = Merge<
  DatasetCreationAttributes,
  {
    metadata: VectorTileDatasetMetadata;
  }
>;

export function getDatasetAttributesFromVectorTile({
  name,
  dataUrl,
  metadataUrl
}: VectorTilesetFormData): VectorTileDatasetCreationAttributes {
  return {
    name,
    type: DatasetType.VECTOR_TILE,
    metadata: {
      type: REMOTE_TILE,
      remoteTileFormat: isPMTilesUrl(dataUrl) ? RemoteTileFormat.PMTILES : RemoteTileFormat.MVT,
      tilesetDataUrl: dataUrl,
      tilesetMetadataUrl: metadataUrl
    }
  };
}

type TilesetVectorFormProps = {
  setResponse: (response: MetaResponse) => void;
};

const TilesetVectorForm: React.FC<TilesetVectorFormProps> = ({setResponse}) => {
  const [tileName, setTileName] = useState<string>('');
  const [tileUrl, setTileUrl] = useState<string>('');
  const [metadataUrl, setMetadataUrl] = useState<string | null>('');
  const [initialFetchError, setInitialFetchError] = useState<Error | null>(null);
  const [exampleTab, setExampleTab] = useState(0);
  const latestTileUrl = useRef('');

  const onTileNameChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      event.preventDefault();
      setTileName(event.target.value);
    },
    [setTileName]
  );

  const onTileMetaUrlChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      event.preventDefault();
      setMetadataUrl(event.target.value);
    },
    [setMetadataUrl]
  );

  const onTileUrlChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      event.preventDefault();
      const newTileUrl = event.target.value;
      setTileUrl(newTileUrl);
      latestTileUrl.current = newTileUrl;

      const usePMTiles = isPMTilesUrl(newTileUrl);
      const potentialMetadataUrl = usePMTiles ? newTileUrl : getMetaUrl(newTileUrl);
      if (!metadataUrl && potentialMetadataUrl) {
        // check if URL exists before setting it as the metadata URL
        // Note: The {method: HEAD} request often fails, likely due to individual storage settings.
        let failure: string | null = null;
        if (!usePMTiles) {
          try {
            const resp = await fetch(potentialMetadataUrl);
            failure = resp.ok ? null : `${resp.status} ${resp.statusText}`;
          } catch (error) {
            // e.g. blocked by CORS, or offline
            failure = error instanceof Error ? error.message : String(error);
          }
          // the URL was changed while waiting for the response
          if (latestTileUrl.current !== newTileUrl) return;
        }
        if (failure === null) {
          setInitialFetchError(null);
          setMetadataUrl(potentialMetadataUrl);
        } else {
          setInitialFetchError(new Error(`Metadata loading failed: ${failure}`));
        }
      } else {
        setInitialFetchError(null);
      }
      // the name can be typed while waiting for the response
      setTileName(name => name || newTileUrl.split('/').pop() || newTileUrl);
    },
    [setTileUrl, setMetadataUrl, metadataUrl]
  );

  const onExampleClick = useCallback((url: string, name: string) => {
    const usePMTiles = isPMTilesUrl(url);
    setTileUrl(url);
    latestTileUrl.current = url;
    setTileName(name);
    setInitialFetchError(null);
    setMetadataUrl(usePMTiles ? url : getMetaUrl(url));
  }, []);

  const process = useMemo(() => {
    return (value: PMTilesMetadata | TileJSON) =>
      parseVectorMetadata(value, {tileUrl: metadataUrl});
  }, [metadataUrl]);

  const {
    data: metadata,
    loading,
    error: metaError
  } = useFetchVectorTileMetadata({
    metadataUrl,
    tilesetUrl: tileUrl,
    remoteTileFormat: isPMTilesUrl(metadataUrl) ? RemoteTileFormat.PMTILES : RemoteTileFormat.MVT,
    process
  });

  // reset initial fetch error if the metadata is available
  if (metadata && initialFetchError) {
    setInitialFetchError(null);
  }

  // Tiles can be used without their metadata, except in PMTiles, where both are in one archive.
  const metadataError = metaError || initialFetchError;
  const isMetadataRequired = isPMTilesUrl(tileUrl);
  const error = isMetadataRequired ? metadataError : null;
  const warning = isMetadataRequired ? null : metadataError;

  useEffect(() => {
    if (tileName && tileUrl) {
      if (metadata?.pmtilesType === PMTilesType.RASTER) {
        return setResponse({
          metadata,
          dataset: null,
          loading,
          error: new Error('For .pmtiles in raster format, please use the Raster Tile form.')
        });
      }

      const dataset = getDatasetAttributesFromVectorTile({
        name: tileName,
        dataUrl: tileUrl,
        metadataUrl: metadataUrl ?? undefined
      });
      setResponse({
        metadata,
        dataset,
        loading,
        error,
        warning
      });
    } else {
      setResponse({
        metadata,
        dataset: null,
        loading,
        error,
        warning
      });
    }
  }, [setResponse, metadata, loading, error, warning, tileUrl, tileName, metadataUrl]);

  useEffect(() => {
    if (metadata) {
      const name = (metadata as VectorTileMetadata).name;
      if (name) {
        setTileName(name);
      }
    }
  }, [metadata]);

  return (
    <TilesetInputContainer>
      <div>
        <label htmlFor="tileset-name">Name</label>
        <InputLight
          id="tileset-name"
          placeholder="Name your tileset"
          value={tileName}
          onChange={onTileNameChange}
        />
      </div>
      <div>
        <label htmlFor="tile-url">Tileset URL</label>
        <InputLight
          id="tile-url"
          placeholder="Tileset URL"
          value={tileUrl}
          onChange={onTileUrlChange}
        />
        <TilesetInputDescription>
          Requires &#123;x&#125;, &#123;y&#125;, &#123;z&#125; placeholders in URL or .pmtile
          extension.
        </TilesetInputDescription>
      </div>
      <div>
        <label htmlFor="tile-metadata">Tileset metadata URL</label>
        <InputLight
          id="tile-metadata"
          placeholder="Tileset metadata"
          value={metadataUrl ?? undefined}
          onChange={onTileMetaUrlChange}
        />
        <TilesetInputDescription>
          Optional, but recommended. Supports json, txt
        </TilesetInputDescription>
      </div>
      {getApplicationConfig().showInlineTilesetExamples && (
        <div>
          <TilesetInputDescription>
            For example, try a public vector tileset:
          </TilesetInputDescription>
          <ExampleUrlsContainer>
            <ExampleTabs>
              {VECTOR_TILE_EXAMPLES.map((ex, i) => (
                <ExampleTab
                  key={`${ex.label}-${ex.name}`}
                  active={exampleTab === i}
                  onClick={() => {
                    setExampleTab(i);
                    onExampleClick(ex.url, ex.name);
                  }}
                >
                  {ex.name}
                </ExampleTab>
              ))}
            </ExampleTabs>
            <ExampleUrl
              onClick={() =>
                onExampleClick(
                  VECTOR_TILE_EXAMPLES[exampleTab].url,
                  VECTOR_TILE_EXAMPLES[exampleTab].name
                )
              }
            >
              {VECTOR_TILE_EXAMPLES[exampleTab].url}
            </ExampleUrl>
          </ExampleUrlsContainer>
        </div>
      )}
    </TilesetInputContainer>
  );
};

export default TilesetVectorForm;
