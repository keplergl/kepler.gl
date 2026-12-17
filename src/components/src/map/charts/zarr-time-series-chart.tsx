// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useState} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import styled from 'styled-components';
import {CHART_COLORS, ChartBin, ChartRenderer} from '@kepler.gl/charts';
import type {ZarrLayer} from '@kepler.gl/layers';

type Query = NonNullable<ReturnType<ZarrLayer['getHoverData']>>['zarrTimeSeries'];
type Points = Awaited<ReturnType<Query['read']>>;

const ChartWrap = styled.div`
  min-width: 180px;
  max-width: 260px;
  margin-top: 4px;
`;

/** Time-positioned bins; NoData samples break the line instead of plotting. */
export function toTimeSeriesBins(points: Points): ChartBin[] | null {
  if (!points.some(point => point.y !== null)) return null;
  const withClock = points.some(point => point.x % 86400000 !== 0);
  return points.map(({x, y}) => {
    const iso = new Date(x).toISOString();
    return {
      key: withClock ? `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC` : iso.slice(0, 10),
      value: y ?? 0,
      count: 1,
      color: CHART_COLORS[0],
      position: x,
      ...(y === null && {isMissing: true as const})
    };
  });
}

export default function ZarrTimeSeriesChart({query}: {query: Query}) {
  const intl = useIntl();
  const [result, setResult] = useState<{query: Query; bins?: ChartBin[] | null}>();
  useEffect(() => {
    const controller = new AbortController();
    query
      .read(controller.signal)
      .then(points => {
        if (!controller.signal.aborted) setResult({query, bins: toTimeSeriesBins(points)});
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({query});
      });
    return () => controller.abort();
  }, [query]);

  const title = intl.formatMessage(
    {id: 'mapPopover.variableOverTime', defaultMessage: '{variable} over time'},
    {variable: query.variable}
  );
  return (
    <div role="group" aria-label={title}>
      <strong>{title}</strong>
      {query.fixedDimensions.length > 0 && <div>{query.fixedDimensions.join(', ')}</div>}
      {query.window.count < query.window.total && (
        <div>
          <FormattedMessage
            id="mapPopover.partialSeries"
            defaultMessage="Showing {count, number} of {total, number} time steps around the current time."
            values={query.window}
          />
        </div>
      )}
      {result?.query !== query ? (
        <div role="status">
          <FormattedMessage id="mapPopover.loadingSeries" defaultMessage="Loading time series…" />
        </div>
      ) : result.bins ? (
        <ChartWrap>
          <ChartRenderer data={{kind: 'line', bins: result.bins, timeAxis: true}} />
        </ChartWrap>
      ) : result.bins === null ? (
        <div role="status">
          <FormattedMessage
            id="mapPopover.emptySeries"
            defaultMessage="No data at this location."
          />
        </div>
      ) : (
        <div role="status">
          <FormattedMessage
            id="mapPopover.failedSeries"
            defaultMessage="Could not load the time series."
          />
        </div>
      )}
    </div>
  );
}
