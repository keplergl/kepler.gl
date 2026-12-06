// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useRef} from 'react';
import styled from 'styled-components';

import {isKeplerFileFormatAccepted} from '@kepler.gl/processors';
import {Button} from '../../common';

const LocalFileRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 22px;
  color: ${props => props.theme.AZURE200};
  font-size: 11px;
`;

const FileName = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

type LocalPMTilesFileInputProps = {
  file: File | null;
  onChange: (file: File | null) => void;
};

const LocalPMTilesFileInput: React.FC<LocalPMTilesFileInputProps> = ({file, onChange}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const selectFile = useCallback(() => {
    if (inputRef.current) {
      inputRef.current.value = '';
      inputRef.current.click();
    }
  }, []);

  const onFileInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      onChange(event.target.files?.[0] ?? null);
    },
    [onChange]
  );

  if (!isKeplerFileFormatAccepted('pmtiles')) return null;

  return (
    <LocalFileRow>
      <input
        ref={inputRef}
        type="file"
        accept=".pmtiles"
        aria-label="Local PMTiles file"
        style={{display: 'none'}}
        onChange={onFileInputChange}
      />
      {file ? <FileName title={file.name}>Local file: {file.name}</FileName> : null}
      <Button type="button" link small onClick={selectFile}>
        {file ? 'Replace' : 'Select local .pmtiles'}
      </Button>
      {file ? (
        <Button
          type="button"
          link
          small
          aria-label="Clear local PMTiles file"
          onClick={() => onChange(null)}
        >
          Clear
        </Button>
      ) : null}
    </LocalFileRow>
  );
};

export default LocalPMTilesFileInput;
