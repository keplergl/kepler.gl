// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {lazy, Suspense, useMemo} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import styled from 'styled-components';
import {Feature} from '@deck.gl-community/editable-layers';
import {Layer} from '@kepler.gl/layers';

const RasterBandChart = lazy(() =>
  import('../map/charts/layer-chart-hover').then(module => ({default: module.RasterBandChart}))
);

type BandMeans = {pixelCount: number; bands: Array<{name: string; value: number}>} | null;

export type BandMeansLayer = Layer & {getBandMeans: (feature: Feature | null) => BandMeans};

/** Layers that can summarize their loaded pixels under a drawn polygon. */
export function hasBandMeans(layer: Layer): layer is BandMeansLayer {
  return typeof (layer as Partial<BandMeansLayer>).getBandMeans === 'function';
}

const StyledBandMeans = styled.div`
  background-color: ${props => props.theme.dropdownListBgd};
  box-shadow: ${props => props.theme.dropdownListShadow};
  color: ${props => props.theme.textColor};
  min-width: 220px;
  max-width: 280px;
  padding: 8px;
  pointer-events: auto;
`;

const StyledCaption = styled.div`
  color: ${props => props.theme.subtextColor};
  font-size: 11px;
  margin-top: 4px;
`;

export default function RasterBandMeans({
  layer,
  feature
}: {
  layer: BandMeansLayer;
  feature: Feature | null;
}) {
  const intl = useIntl();
  const result = useMemo(() => layer.getBandMeans(feature), [layer, feature]);
  const title = intl.formatMessage(
    {id: 'editor.bandMeansOfLayer', defaultMessage: 'Band means of {layerName}'},
    {layerName: layer.config.label}
  );
  return (
    <StyledBandMeans className="raster-band-means">
      {result?.bands.length ? (
        <>
          <Suspense fallback={null}>
            <RasterBandChart bands={result.bands} title={title} />
          </Suspense>
          <StyledCaption>
            <FormattedMessage
              id="editor.bandMeansCoverage"
              defaultMessage="Mean of {count, number} loaded pixels inside the drawing."
              values={{count: result.pixelCount}}
            />
          </StyledCaption>
        </>
      ) : (
        <div role="status">
          <FormattedMessage
            id="editor.noBandMeans"
            defaultMessage="No raster pixels are loaded inside the drawing."
          />
        </div>
      )}
    </StyledBandMeans>
  );
}
