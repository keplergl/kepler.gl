// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useMemo} from 'react';
import styled from 'styled-components';
import {useIntl} from 'react-intl';

import {
  CHART_COLORS,
  ChartConfig,
  ChartRenderer,
  computeLayerChart,
  getHoverRowIndexes,
  isCoordinateLayerChartType,
  isLayerChartConfig,
  LayerChartConfig,
  LayerChartType,
  toChartableDataset
} from '@kepler.gl/charts';
import {LayerHoverProp} from '@kepler.gl/reducers';
import {Datasets} from '@kepler.gl/table';
import {getApplicationConfig} from '@kepler.gl/utils';
import ZarrTimeSeriesChart from './zarr-time-series-chart';

const HoverChartWrap = styled.div`
  min-width: 180px;
  max-width: 260px;
  margin-top: 8px;
`;

const HoverTitle = styled.div`
  font-size: 11px;
  color: ${props => props.theme.subtextColor};
  margin-bottom: 4px;
`;

export function RasterBandChart({
  bands,
  isRgba,
  isWms,
  title: customTitle
}: {
  bands: Array<{name: string; value: number}>;
  isRgba?: boolean;
  /** Values a WMS GetFeatureInfo response reported for the clicked point. */
  isWms?: boolean;
  /** Overrides the default band, channel or reading heading. */
  title?: string;
}) {
  const intl = useIntl();
  const title =
    customTitle ||
    (isWms
      ? intl.formatMessage({id: 'mapPopover.reportedValues', defaultMessage: 'Reported values'})
      : isRgba
      ? intl.formatMessage({id: 'mapPopover.rgbaChannels', defaultMessage: 'RGBA channels'})
      : intl.formatMessage({id: 'mapPopover.bandValues', defaultMessage: 'Band values'}));
  const repeatedNames = new Set(bands.map(band => band.name)).size !== bands.length;
  const bins = bands.map(({name, value}, i) => ({
    key: repeatedNames ? `${i + 1}. ${name}` : name,
    value,
    count: 1,
    color: CHART_COLORS[0]
  }));
  return (
    <HoverChartWrap role="group" aria-label={title}>
      <HoverTitle>{title}</HoverTitle>
      <ChartRenderer data={{kind: 'bars', bins}} />
    </HoverChartWrap>
  );
}

/** Values a coordinate-based layer attached to its pinned hover data. */
type PointChartData = {
  rasterBands?: Array<{name: string; value: number}>;
  isRgba?: boolean;
  wmsValues?: Array<{name: string; value: number}>;
  zarrTimeSeries?: React.ComponentProps<typeof ZarrTimeSeriesChart>['query'];
  zarrProfile?: React.ComponentProps<typeof ZarrTimeSeriesChart>['query'];
};

/** Render a configured coordinate chart from what the pinned layer reported. */
function PointLayerChart({chart, data}: {chart: LayerChartConfig; data: PointChartData | null}) {
  switch (chart.layerChartType) {
    case LayerChartType.POINT_VALUES:
      if (data?.rasterBands?.length) {
        return (
          <RasterBandChart bands={data.rasterBands} isRgba={data.isRgba} title={chart.title} />
        );
      }
      return data?.wmsValues?.length ? (
        <RasterBandChart bands={data.wmsValues} isWms title={chart.title} />
      ) : null;
    case LayerChartType.POINT_TIME_SERIES:
      return data?.zarrTimeSeries ? (
        <ZarrTimeSeriesChart query={data.zarrTimeSeries} title={chart.title} />
      ) : null;
    case LayerChartType.VERTICAL_PROFILE:
      return data?.zarrProfile ? (
        <ZarrTimeSeriesChart query={data.zarrProfile} title={chart.title} />
      ) : null;
    default:
      return null;
  }
}

export type LayerChartHoverProps = {
  charts?: ChartConfig[];
  datasets?: Datasets;
  layerHoverProp: LayerHoverProp | null;
  /** Coordinate charts read or show values only once the tooltip is pinned. */
  frozen?: boolean;
};

export default function LayerChartHover({
  charts,
  datasets,
  layerHoverProp,
  frozen
}: LayerChartHoverProps): React.ReactElement | null {
  const hoverCharts = useMemo(() => {
    if (!getApplicationConfig().enableChartsPanel || !layerHoverProp?.layer || !charts?.length) {
      return [];
    }
    return charts.filter(
      (chart): chart is LayerChartConfig =>
        isLayerChartConfig(chart) && chart.layerId === layerHoverProp.layer.id
    );
  }, [charts, layerHoverProp]);

  if (!hoverCharts.length || !layerHoverProp) {
    return null;
  }

  const dataId = layerHoverProp.layer.config.dataId;
  const dataset = dataId && datasets ? toChartableDataset(datasets[dataId]) : null;
  const hoverRowIndex = (layerHoverProp.data as {_rowIndex?: number} | null)?._rowIndex;

  return (
    <>
      {hoverCharts.map(chart => {
        if (isCoordinateLayerChartType(chart.layerChartType)) {
          return frozen ? (
            <PointLayerChart
              key={chart.id}
              chart={chart}
              data={layerHoverProp.data as PointChartData | null}
            />
          ) : null;
        }
        if (!dataset) {
          return null;
        }
        const indexes = getHoverRowIndexes(dataset, chart, hoverRowIndex);
        const view = computeLayerChart(chart, dataset, indexes);
        return (
          <HoverChartWrap key={chart.id} className="map-popover__layer-chart">
            <HoverTitle>{chart.title}</HoverTitle>
            <ChartRenderer data={view} />
          </HoverChartWrap>
        );
      })}
    </>
  );
}
