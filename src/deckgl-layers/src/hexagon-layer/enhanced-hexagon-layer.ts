// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {HexagonLayer, HexagonLayerPickingInfo} from '@deck.gl/aggregation-layers';
import {DefaultProps, GetPickingInfoParams, Layer, PickingInfo, Viewport} from '@deck.gl/core';
import {CULL_MODE} from '@kepler.gl/constants';
import {enrichedAggregationUpdate, enrichedRenderLayers} from '../layer-utils/aggregation-utils';
import {supportCategories} from '../layer-utils/category-aggregator';
import {getHexbinCentroid} from '../layer-utils/aggregation-count-labels';
import {
  makeGlobeCellLayerClass,
  runBinOptionsWithMercatorViewport
} from '../layer-utils/globe-cell-utils';

const THIRD_PI = Math.PI / 3;
const HexbinVertices = Array.from({length: 6}, (_, i) => {
  const angle = i * THIRD_PI;
  return [Math.sin(angle), -Math.cos(angle)];
});

interface HexInternalState {
  radiusCommon?: number;
  hexOriginCommon?: [number, number];
  aggregatorViewport?: Viewport & {unprojectFlat(xy: number[]): number[]};
}

interface HexPickingObject {
  col: number;
  row: number;
  cellOutline?: number[][];
  [key: string]: unknown;
}

/**
 * In deck.gl 9, HexagonLayer natively supports CPU aggregation via gpuAggregation: false,
 * custom getColorValue/getElevationValue accessors, percentile filtering, and scale types.
 *
 * We override getPickingInfo to add `cellOutline` — an array of [lng, lat] coordinates
 * computed in common space so the outline aligns with rendered cells at all latitudes.
 *
 * We also override _onAggregationUpdate to send per-bin aggregated values through
 * onSetColorDomain so the legend can compute proper quantile/custom breaks.
 */
// @ts-expect-error -- overriding private _onAggregationUpdate to enrich the onSetColorDomain callback
export default class ScaleEnhancedHexagonLayer extends HexagonLayer<any> {
  declare props: HexagonLayer<any>['props'] & {zeroCountHeight?: boolean};

  static defaultProps: DefaultProps = {
    ...HexagonLayer.defaultProps,
    gpuAggregation: false,
    zeroCountHeight: false,
    // Supplied by kepler's AggregationLayer when a point-count label is on.
    // compare: false so a new callback identity does not re-aggregate.
    renderCountLabels: {type: 'function', value: null, compare: false, optional: true},
    countLabelConfig: {type: 'object', value: null, compare: true, optional: true}
  };

  createAggregator(type: string) {
    const aggregator = super.createAggregator(type);
    return type === 'cpu' ? supportCategories(aggregator) : aggregator;
  }

  // HACK: deck.gl 9's _onAggregationUpdate is private and its onSetColorDomain
  // callback only provides [min, max].  That is sufficient for quantize/linear
  // scales but d3.scaleQuantile needs the *full sorted array* of bin values to
  // compute correct break points — without it the legend labels are wrong
  _onAggregationUpdate({channel}: {channel: number}) {
    enrichedAggregationUpdate(this, HexagonLayer, channel);
  }

  renderLayers() {
    const rendered = enrichedRenderLayers(this, HexagonLayer);
    if (!this.props.zeroCountHeight || !rendered) return rendered;

    // The native layer has already resolved the dynamic maximum from its
    // aggregation. Change only the cell scale, not the bin data or cutoff.
    const cells = Array.isArray(rendered) ? rendered[0] : rendered;
    const maxCount = cells?.props.elevationDomain?.[1];
    if (!Number.isFinite(maxCount) || maxCount <= 0) return rendered;
    const fromZero = cells.clone({elevationDomain: [0, maxCount]});
    return Array.isArray(rendered) ? [fromZero, ...rendered.slice(1)] : fromZero;
  }

  // In globe mode, run deck.gl's bin/common-space setup under a WebMercatorViewport
  // so binning and the cell shader's flat common space are genuine Web Mercator, which
  // the globe cell subclass then remaps onto the sphere surface. No-op in 2D/3D mode.
  _updateBinOptions() {
    runBinOptionsWithMercatorViewport(this, () =>
      (HexagonLayer.prototype as any)._updateBinOptions.call(this)
    );
  }

  // deck.gl's HexagonCellLayer positions cells in flat common space, which lands
  // them on the XY plane through the globe center. Swap in a globe-aware subclass
  // that curves cells onto the sphere surface (no-op in 2D/3D mode).
  getSubLayerClass<T extends Layer>(
    subLayerId: string,
    DefaultLayerClass: {new (...args: any[]): T}
  ) {
    const resolved = super.getSubLayerClass(subLayerId, DefaultLayerClass);
    if (subLayerId === 'cells') {
      return makeGlobeCellLayerClass(
        resolved as unknown as {new (...args: any[]): T},
        'hexagon'
      ) as unknown as {
        new (...args: any[]): T;
      };
    }
    return resolved;
  }

  // Without culling, the far walls of a column also blend, so 3D cells look more opaque than
  // the layer opacity. Cull per layer: deck-wide culling would hide text, icons and arcs.
  getSubLayerProps(sublayerProps: any = {}): any {
    const props = super.getSubLayerProps(sublayerProps);
    return sublayerProps.id === 'cells' && this.props.extruded
      ? {...props, parameters: {...props.parameters, cullMode: CULL_MODE.BACK}}
      : props;
  }

  getPickingInfo(params: GetPickingInfoParams): PickingInfo {
    const info = super.getPickingInfo(params) as HexagonLayerPickingInfo<Record<string, unknown>>;
    if (info.object) {
      const {radiusCommon, hexOriginCommon, aggregatorViewport} = this
        .state as unknown as HexInternalState;
      const coverage = this.props.coverage ?? 1;
      if (!radiusCommon || !aggregatorViewport) {
        console.error(
          'ScaleEnhancedHexagonLayer: expected internal state properties ' +
            '(radiusCommon, aggregatorViewport) are missing. ' +
            'Hover outline will not be shown. This may indicate a deck.gl version change.'
        );
        return info;
      }
      const {col, row} = info.object as HexPickingObject;
      if (typeof col !== 'number' || typeof row !== 'number') return info;
      const centroid = getHexbinCentroid([col, row], radiusCommon);
      const ox = hexOriginCommon?.[0] ?? 0;
      const oy = hexOriginCommon?.[1] ?? 0;
      const r = radiusCommon * coverage;

      const outline: number[][] = [];
      for (let i = 0; i < 6; i++) {
        const vx = centroid[0] + r * HexbinVertices[i][0] + ox;
        const vy = centroid[1] + r * HexbinVertices[i][1] + oy;
        outline.push(aggregatorViewport.unprojectFlat([vx, vy]));
      }
      outline.push(outline[0]);
      (info.object as HexPickingObject).cellOutline = outline;
    }
    return info;
  }
}

ScaleEnhancedHexagonLayer.layerName = 'ScaleEnhancedHexagonLayer';
