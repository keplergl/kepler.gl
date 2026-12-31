// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useState} from 'react';
import {createPortal} from 'react-dom';
import styled from 'styled-components';
import {getBaseMapAttributions} from '@kepler.gl/utils';

import {dedupeBasemapAttributions, renderBasemapAttribution} from '../map/attribution';

const StyledCredits = styled.div`
  position: absolute;
  right: 0;
  bottom: 0;
  z-index: 1;
  max-width: 100%;
  box-sizing: border-box;
  padding: 2px 5px;
  font-size: 10px;
  line-height: 1.4;
  color: #ffffff;
  background-color: rgba(0, 0, 0, 0.6);

  a {
    color: inherit;
  }
`;

type Credits = {container: HTMLElement; attributions: string[]};

/**
 * Basemap credits for Hubble's flat preview, which has no slot for them.
 * They are drawn over its map and are not part of the exported video.
 */
export function useVideoPreviewCredits() {
  const [credits, setCredits] = useState<Credits | null>(null);

  // A source gets its attribution with its metadata, which can load after the style.
  const onSourceData = useCallback((event: {sourceDataType?: string; target: any}) => {
    if (event.sourceDataType !== 'metadata') return;
    const container: HTMLElement = event.target.getContainer();
    const attributions = dedupeBasemapAttributions(getBaseMapAttributions(event.target));
    setCredits(current =>
      current?.container === container && current.attributions.join() === attributions.join()
        ? current
        : {container, attributions}
    );
  }, []);

  const previewCredits = credits?.attributions.length
    ? createPortal(
        <StyledCredits className="video-preview-credits">
          {credits.attributions.map((attribution, index) => (
            <React.Fragment key={index}>
              {index ? ' | ' : null}
              {renderBasemapAttribution(attribution, `credit-${index}`)}
            </React.Fragment>
          ))}
        </StyledCredits>,
        credits.container
      )
    : null;

  return {onSourceData, previewCredits};
}
