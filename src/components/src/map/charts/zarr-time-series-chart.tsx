// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useState} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import styled from 'styled-components';
import {CHART_COLORS, ChartBin, ChartRenderer} from '@kepler.gl/charts';
import type {ZarrLayer} from '@kepler.gl/layers';

type Query = NonNullable<NonNullable<ReturnType<ZarrLayer['getHoverData']>>['zarrTimeSeries']>;
type Points = Awaited<ReturnType<Query['read']>>;

const ChartWrap = styled.div`
  min-width: 180px;
  max-width: 260px;
  margin-top: 4px;
`;

const MESSAGES = {
  time: {
    title: {id: 'mapPopover.variableOverTime', defaultMessage: '{variable} over time'},
    partial: {
      id: 'mapPopover.partialSeries',
      defaultMessage:
        'Showing {count, number} of {total, number} time steps around the current time.'
    },
    loading: {id: 'mapPopover.loadingSeries', defaultMessage: 'Loading time series…'},
    failed: {id: 'mapPopover.failedSeries', defaultMessage: 'Could not load the time series.'}
  },
  profile: {
    title: {id: 'mapPopover.variableByDimension', defaultMessage: '{variable} by {dimension}'},
    partial: {
      id: 'mapPopover.partialProfile',
      defaultMessage: 'Showing {count, number} of {total, number} levels around the current level.'
    },
    loading: {id: 'mapPopover.loadingProfile', defaultMessage: 'Loading profile…'},
    failed: {id: 'mapPopover.failedProfile', defaultMessage: 'Could not load the profile.'}
  }
};

/** Positioned bins; NoData samples break the line instead of plotting. */
export function toTimeSeriesBins(points: Points, query?: Query): ChartBin[] | null {
  if (!points.some(point => point.y !== null)) return null;
  const withClock = points.some(point => point.x % 86400000 !== 0);
  const units = query?.units ? ` ${query.units}` : '';
  const label = (x: number) => {
    if (query?.kind === 'profile') return `${query.dimension} ${Number(x.toPrecision(6))}${units}`;
    const iso = new Date(x).toISOString();
    return withClock ? `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC` : iso.slice(0, 10);
  };
  return points.map(({x, y}) => {
    return {
      key: label(x),
      value: y ?? 0,
      count: 1,
      color: CHART_COLORS[0],
      position: x,
      ...(y === null && {isMissing: true as const})
    };
  });
}

export default function ZarrTimeSeriesChart({
  query,
  title: customTitle
}: {
  query: Query;
  /** A configured chart title; the variable then moves to the subtitle. */
  title?: string;
}) {
  const intl = useIntl();
  const [result, setResult] = useState<{query: Query; bins?: ChartBin[] | null}>();
  useEffect(() => {
    const controller = new AbortController();
    query
      .read(controller.signal)
      .then(points => {
        if (!controller.signal.aborted) setResult({query, bins: toTimeSeriesBins(points, query)});
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({query});
      });
    return () => controller.abort();
  }, [query]);

  const messages = MESSAGES[query.kind];
  const autoTitle = intl.formatMessage(messages.title, {
    variable: query.variable,
    dimension: query.dimension
  });
  const title = customTitle || autoTitle;
  const context = [...(customTitle ? [autoTitle] : []), ...query.fixedDimensions];
  return (
    <div role="group" aria-label={title}>
      <strong>{title}</strong>
      {context.length > 0 && <div>{context.join(', ')}</div>}
      {query.window.count < query.window.total && (
        <div>{intl.formatMessage(messages.partial, query.window)}</div>
      )}
      {result?.query !== query ? (
        <div role="status">{intl.formatMessage(messages.loading)}</div>
      ) : result.bins ? (
        <ChartWrap>
          <ChartRenderer
            data={{
              kind: 'line',
              bins: result.bins,
              timeAxis: query.kind !== 'profile',
              ...(query.kind === 'profile' && {
                xLabel: query.units ? `${query.dimension} (${query.units})` : query.dimension
              })
            }}
          />
        </ChartWrap>
      ) : result.bins === null ? (
        <div role="status">
          <FormattedMessage
            id="mapPopover.emptySeries"
            defaultMessage="No data at this location."
          />
        </div>
      ) : (
        <div role="status">{intl.formatMessage(messages.failed)}</div>
      )}
    </div>
  );
}
