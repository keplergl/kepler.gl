// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useEffect, useRef, useState} from 'react';
import styled from 'styled-components';

import {validateUrl} from '@kepler.gl/common-utils';
import {ArcGISImageDatasetMetadata, DatasetType} from '@kepler.gl/constants';
import {getApplicationConfig, getArcGISImageMetadata} from '@kepler.gl/utils';

import {MetaResponse} from './common';
import {InputLight} from '../../common';

const TilesetInputContainer = styled.div`
  display: grid;
  grid-template-rows: repeat(3, auto);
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
`;

const ExampleTab = styled.button<{$active: boolean}>`
  font-family: inherit;
  padding: 3px 8px;
  border-radius: 3px;
  cursor: pointer;
  font-size: 11px;
  white-space: nowrap;
  background: ${props => (props.$active ? props.theme.AZURE400 : 'transparent')};
  color: ${props => (props.$active ? props.theme.WHITE : props.theme.AZURE200)};
  border: 1px solid ${props => (props.$active ? props.theme.AZURE400 : props.theme.AZURE400)};

  &:hover {
    background: ${props => (props.$active ? props.theme.AZURE400 : props.theme.AZURE500)};
  }

  &:focus-visible {
    outline: 1px solid ${props => props.theme.activeColor};
    outline-offset: 1px;
  }
`;

const ExampleUrl = styled.button`
  padding: 0;
  border: 0;
  background: transparent;
  font-family: inherit;
  text-align: left;
  word-break: break-all;
  cursor: pointer;
  color: ${props => props.theme.AZURE200};
  font-size: 11px;

  &:hover {
    color: ${props => props.theme.AZURE100};
  }

  &:focus-visible {
    outline: 1px solid ${props => props.theme.activeColor};
    outline-offset: 1px;
  }
`;

const ARCGIS_EXAMPLES = [
  {
    label: 'US states and counties',
    url: 'https://sampleserver6.arcgisonline.com/arcgis/rest/services/USA/MapServer'
  },
  {
    label: 'Landsat 8',
    url: 'https://landsat2.arcgis.com/arcgis/rest/services/Landsat8_Views/ImageServer'
  }
];

type TilesetArcGISFormProps = {
  setResponse: (response: MetaResponse) => void;
};

const TilesetArcGISForm: React.FC<TilesetArcGISFormProps> = ({setResponse}) => {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [metadata, setMetadata] = useState<ArcGISImageDatasetMetadata | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [exampleTab, setExampleTab] = useState(0);
  // Only the latest URL may update the form when requests finish out of order.
  const requestId = useRef(0);

  useEffect(
    () => () => {
      requestId.current++;
    },
    []
  );

  const loadService = useCallback(async (serviceUrl: string) => {
    const id = ++requestId.current;
    setUrl(serviceUrl);
    setMetadata(null);
    setError(null);
    if (!validateUrl(serviceUrl)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const service = await getArcGISImageMetadata(serviceUrl);
      if (id === requestId.current) {
        setMetadata(service);
        // Keep a name the user typed.
        setName(current => current || service.label);
      }
    } catch (err) {
      if (id === requestId.current) {
        setError(err instanceof Error ? err : new Error('Unknown error'));
      }
    } finally {
      if (id === requestId.current) {
        setLoading(false);
      }
    }
  }, []);

  const onExampleClick = useCallback(
    (index: number) => {
      setExampleTab(index);
      setName(ARCGIS_EXAMPLES[index].label);
      void loadService(ARCGIS_EXAMPLES[index].url);
    },
    [loadService]
  );

  useEffect(() => {
    setResponse({
      metadata,
      dataset: metadata && name ? {name, type: DatasetType.ARCGIS_IMAGE, metadata} : null,
      loading,
      error
    });
  }, [setResponse, name, metadata, loading, error]);

  return (
    <TilesetInputContainer>
      <div>
        <label htmlFor="arcgis-name">Name</label>
        <InputLight
          id="arcgis-name"
          placeholder="Name your ArcGIS layer"
          value={name}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => setName(event.target.value)}
        />
      </div>
      <div>
        <label htmlFor="arcgis-url">ArcGIS service URL</label>
        <InputLight
          id="arcgis-url"
          placeholder="https://.../rest/services/.../MapServer"
          value={url}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => loadService(event.target.value)}
        />
        <TilesetInputDescription>
          Provide the URL of a public MapServer or ImageServer.
        </TilesetInputDescription>
      </div>
      {getApplicationConfig().showInlineTilesetExamples && (
        <div>
          <TilesetInputDescription>For example, try a public service:</TilesetInputDescription>
          <ExampleUrlsContainer>
            <ExampleTabs>
              {ARCGIS_EXAMPLES.map((example, i) => (
                <ExampleTab
                  key={example.label}
                  type="button"
                  aria-pressed={exampleTab === i}
                  $active={exampleTab === i}
                  onClick={() => onExampleClick(i)}
                >
                  {example.label}
                </ExampleTab>
              ))}
            </ExampleTabs>
            <ExampleUrl type="button" onClick={() => onExampleClick(exampleTab)}>
              {ARCGIS_EXAMPLES[exampleTab].url}
            </ExampleUrl>
          </ExampleUrlsContainer>
        </div>
      )}
    </TilesetInputContainer>
  );
};

export default TilesetArcGISForm;
