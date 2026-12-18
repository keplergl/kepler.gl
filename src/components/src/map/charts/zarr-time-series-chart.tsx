// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useState} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import styled from 'styled-components';
import type {ZarrLayer} from '@kepler.gl/layers';
import type {LineChart, LineDatum} from '@kepler.gl/types';
import LineChartFactory, {type LineSeriesPoint} from '../../common/line-chart';

const Plot = LineChartFactory();
type Query = NonNullable<ReturnType<ZarrLayer['getHoverData']>>['zarrTimeSeries'];

const PlotArea = styled.div`
  padding: 6px 3px 0 38px;
`;
const TimeRange = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: ${props => props.theme.subtextColor};
`;

function makePlot(points: Awaited<ReturnType<Query['read']>>): LineChart | null {
  const lines: LineDatum[][] = [];
  let segment: LineDatum[] | undefined;
  for (const {x, y} of points) {
    if (y === null) {
      segment = undefined;
      continue;
    }
    if (!segment) {
      segment = [];
      lines.push(segment);
    }
    segment.push({x, y, delta: '', pct: null});
  }
  return lines.length
    ? {
        series: {lines, markers: []},
        xDomain: [points[0].x, points[points.length - 1].x],
        yDomain: [],
        aggregation: '',
        interval: null,
        yAxis: 'value'
      }
    : null;
}

function TimeSeriesPlot({plot}: {plot: LineChart}) {
  const [hovered, setHovered] = useState<LineSeriesPoint | null>(null);
  const intl = useIntl();
  return (
    <PlotArea>
      <Plot
        lineChart={plot}
        width={220}
        height={90}
        margin={{top: 0}}
        isEnlarged
        enableChartHover
        hoveredDP={hovered}
        onMouseMove={setHovered}
        timeFormat="YYYY-MM-DD HH:mm:ss [UTC]"
      />
      <TimeRange>
        {plot.xDomain.map((x, i) => (
          <time key={i} dateTime={new Date(x).toISOString()}>
            {intl.formatDate(x, {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
              timeZone: 'UTC',
              ...(plot.xDomain[1] - plot.xDomain[0] < 86400000 && {
                hour: '2-digit',
                minute: '2-digit'
              })
            })}
          </time>
        ))}
      </TimeRange>
    </PlotArea>
  );
}

export default function ZarrTimeSeriesChart({query}: {query: Query}) {
  const intl = useIntl();
  const [result, setResult] = useState<{query: Query; plot?: LineChart | null}>();
  useEffect(() => {
    const controller = new AbortController();
    query
      .read(controller.signal)
      .then(points => {
        if (!controller.signal.aborted) setResult({query, plot: makePlot(points)});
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
      ) : result.plot ? (
        <TimeSeriesPlot plot={result.plot} />
      ) : result.plot === null ? (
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
