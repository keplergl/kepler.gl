// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {lazy, Suspense, useMemo, useSyncExternalStore} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import styled from 'styled-components';
import {Feature} from '@deck.gl-community/editable-layers';
import {Layer} from '@kepler.gl/layers';

const RasterBandChart = lazy(() =>
  import('../map/charts/layer-chart-hover').then(module => ({default: module.RasterBandChart}))
);

type BandMeans = {pixelCount: number; bands: Array<{name: string; value: number}>} | null;

export type BandMeansLayer = Layer & {
  /** Throws when the drawing covers more loaded pixels than it may scan. */
  getBandMeans: (feature: Feature | null) => BandMeans;
  /** Notifies when loaded tiles change, so the means can be recomputed. */
  subscribeLoadedTiles?: (listener: () => void) => () => void;
  getLoadedTilesVersion?: () => number;
};

const noSubscription = () => () => {
  // Nothing to unsubscribe from.
};
const noVersion = () => 0;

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
  // Tiles load and change after the panel opens; recompute when they do.
  const tilesVersion = useSyncExternalStore(
    layer.subscribeLoadedTiles ?? noSubscription,
    layer.getLoadedTilesVersion ?? noVersion
  );
  const {result, error} = useMemo(() => {
    try {
      return {result: layer.getBandMeans(feature), error: null};
    } catch (e) {
      // e.g. the scan limit: show its guidance instead of partial means.
      return {result: null, error: e instanceof Error ? e.message : String(e)};
    }
    // tilesVersion is a change signal; getBandMeans reads the layer's loaded tiles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, feature, tilesVersion]);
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
      ) : error ? (
        <div role="alert">{error}</div>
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
