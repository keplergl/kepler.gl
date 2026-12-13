// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// deck.gl-community
// SPDX-License-Identifier: MIT
// Copyright (c) vis.gl contributors

import {
  CompositeLayer,
  CompositeLayerProps,
  DefaultProps,
  GetPickingInfoParams,
  Layer,
  LayersList,
  UpdateParameters
} from '@deck.gl/core';
import {ArcLayer} from '@deck.gl/layers';
import type {ArcLayerProps} from '@deck.gl/layers';
import * as arrow from 'apache-arrow';
import * as ga from '@geoarrow/geoarrow-js';
import {assignAccessor, extractAccessorsFromProps} from '../utils/utils';
import {child} from '@geoarrow/geoarrow-js';
import {GeoArrowExtraPickingProps, computeChunkOffsets, getPickingInfo} from '../utils/picking';
import {ColorAccessor, FloatAccessor, GeoArrowPickingInfo, ExtensionProps} from '../types';
import {assert} from '../utils/utils';
import {validateAccessors} from '../utils/validate';

/** All properties supported by GeoArrowArcLayer */
export type GeoArrowArcLayerProps = Omit<
  ArcLayerProps<any>,
  | 'data'
  | 'getSourcePosition'
  | 'getTargetPosition'
  | 'getSourceColor'
  | 'getTargetColor'
  | 'getWidth'
  | 'getHeight'
  | 'getTilt'
> &
  _GeoArrowArcLayerProps &
  CompositeLayerProps;

/** Properties added by GeoArrowArcLayer */
type _GeoArrowArcLayerProps = {
  data: arrow.Table;

  /**
   * Method called to retrieve the source position of each object.
   */
  getSourcePosition: ga.vector.PointVector;

  /**
   * Method called to retrieve the target position of each object.
   */
  getTargetPosition: ga.vector.PointVector;

  /**
   * The rgba color is in the format of `[r, g, b, [a]]`.
   * @default [0, 0, 0, 255]
   */
  getSourceColor?: ColorAccessor;

  /**
   * The rgba color is in the format of `[r, g, b, [a]]`.
   * @default [0, 0, 0, 255]
   */
  getTargetColor?: ColorAccessor;

  /**
   * The line width of each object, in units specified by `widthUnits`.
   * @default 1
   */
  getWidth?: FloatAccessor;

  /**
   * Multiplier of layer height. `0` will make the layer flat.
   * @default 1
   */
  getHeight?: FloatAccessor;

  /**
   * Use to tilt the arc to the side if you have multiple arcs with the same source and target positions.
   * @default 0
   */
  getTilt?: FloatAccessor;

  /**
   * If `true`, validate the arrays provided (e.g. chunk lengths)
   * @default true
   */
  _validate?: boolean;
};

// Remove data from the upstream default props
const {
  data: _data,
  getSourcePosition: _getSourcePosition,
  getTargetPosition: _getTargetPosition,
  ..._defaultProps
} = ArcLayer.defaultProps;

// Default props added by us
const ourDefaultProps = {
  _validate: true
};

// @ts-expect-error
const defaultProps: DefaultProps<GeoArrowArcLayerProps> = {
  ..._defaultProps,
  ...ourDefaultProps
};

// Keep each child's binary data stable when only draw uniforms change. Endpoint
// positions and vector or function accessors are inputs to the cached batches.
function buildArcBatches({
  table,
  sourcePosition,
  targetPosition,
  accessors
}: {
  table: arrow.Table;
  sourcePosition: ga.vector.PointVector;
  targetPosition: ga.vector.PointVector;
  accessors: Record<string, unknown>;
}) {
  const tableOffsets = computeChunkOffsets(table.data);
  return table.batches.map((batch, recordBatchIdx) => {
    const source = sourcePosition.data[recordBatchIdx];
    const target = targetPosition.data[recordBatchIdx];
    const props = {
      recordBatchIdx,
      tableOffsets,
      data: {
        data: batch,
        length: source.length,
        attributes: {
          getSourcePosition: {
            value: child.getPointChild(source).values,
            size: source.type.listSize
          },
          getTargetPosition: {value: child.getPointChild(target).values, size: target.type.listSize}
        }
      }
    };
    for (const [propName, propInput] of Object.entries(accessors)) {
      assignAccessor({
        props,
        propName,
        propInput,
        chunkIdx: recordBatchIdx,
        batchOffset: tableOffsets[recordBatchIdx]
      });
    }
    return props as typeof props & ExtensionProps;
  });
}

export class GeoArrowArcLayer<ExtraProps extends object = object> extends CompositeLayer<
  GeoArrowArcLayerProps & ExtraProps
> {
  static defaultProps = defaultProps;
  static layerName = 'GeoArrowArcLayer';

  declare state: {
    batchCache?: {inputs: Record<string, unknown>; batches: ReturnType<typeof buildArcBatches>};
  };

  updateState(params: UpdateParameters<this>): void {
    super.updateState(params);
    const triggers = params.changeFlags.updateTriggersChanged;
    if (
      params.changeFlags.dataChanged ||
      (triggers && Object.keys(triggers).some(key => key !== 'getDimmingGroup'))
    ) {
      this.state.batchCache = undefined;
    }
  }

  getPickingInfo(
    params: GetPickingInfoParams & {
      sourceLayer: {props: GeoArrowExtraPickingProps};
    }
  ): GeoArrowPickingInfo {
    return getPickingInfo(params, this.props.data);
  }

  renderLayers(): Layer<object> | LayersList | null {
    return this._renderLayersPoint();
  }

  _renderLayersPoint(): Layer<object> | LayersList | null {
    const {
      data: table,
      getSourcePosition: sourcePosition,
      getTargetPosition: targetPosition
    } = this.props;

    if (this.props._validate) {
      validateAccessors(this.props, table);

      // Note: below we iterate over table batches anyways, so this layer won't
      // work as-is if data/table is null
      assert(ga.vector.isPointVector(sourcePosition));
      assert(ga.vector.isPointVector(targetPosition));
    }

    // Exclude manually-set accessors
    const [accessors, otherProps] = extractAccessorsFromProps(this.props, [
      'getSourcePosition',
      'getTargetPosition',
      'getDimmingGroup'
    ]);
    const inputs = {table, sourcePosition, targetPosition, ...accessors};
    let cache = this.state?.batchCache;
    if (
      !cache ||
      Object.keys(cache.inputs).length !== Object.keys(inputs).length ||
      Object.entries(inputs).some(([key, value]) => value !== cache?.inputs[key])
    ) {
      cache = {
        inputs,
        batches: buildArcBatches({table, sourcePosition, targetPosition, accessors})
      };
      this.state = {...this.state, batchCache: cache};
    }
    const SubLayerClass = this.getSubLayerClass('geo-arrow-arc-layer', ArcLayer);
    return cache.batches.map(batch => {
      const props = this.getSubLayerProps({
        ...ourDefaultProps,
        ...otherProps,
        ...batch,
        id: `${this.props.id}-geoarrow-arc-${batch.recordBatchIdx}`
      });
      // Extension pass-through accessors need the original table row index.
      assignAccessor({
        props,
        propName: 'getDimmingGroup',
        propInput: (this.props as ExtensionProps).getDimmingGroup,
        chunkIdx: batch.recordBatchIdx,
        batchOffset: batch.tableOffsets[batch.recordBatchIdx]
      });
      return new SubLayerClass({
        ...props,
        getFiltered: batch.getFiltered,
        getFilterValue: batch.getFilterValue
      });
    });
  }
}
