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
import {assignAccessor, extractAccessorsFromProps, sameBatchInputs} from '../utils/utils';
import {isArrowVector} from '@kepler.gl/utils';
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

export class GeoArrowArcLayer<ExtraProps extends object = object> extends CompositeLayer<
  GeoArrowArcLayerProps & ExtraProps
> {
  static defaultProps = defaultProps;
  static layerName = 'GeoArrowArcLayer';

  declare state: {
    batchCache?: {inputs: Record<string, unknown>; data: ArcLayerProps<any>['data'][]};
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
      'getTargetPosition'
    ]);
    // Dimming groups use a scalar accessor. Switching groups leaves the binary inputs intact.
    const {getDimmingGroup: _getDimmingGroup, ...batchAccessors} = accessors;
    const inputs = {table, sourcePosition, targetPosition, ...batchAccessors};
    let cache = this.state?.batchCache;
    if (!cache || !sameBatchInputs(cache.inputs, inputs)) {
      cache = {inputs, data: []};
      this.state = {...this.state, batchCache: cache};
    }
    const tableOffsets = computeChunkOffsets(table.data);

    const layers: ArcLayer<any>[] = [];
    for (let recordBatchIdx = 0; recordBatchIdx < table.batches.length; recordBatchIdx++) {
      const sourceData = sourcePosition.data[recordBatchIdx];
      const sourceValues = child.getPointChild(sourceData).values;
      const targetData = targetPosition.data[recordBatchIdx];
      const targetValues = child.getPointChild(targetData).values;

      const batchOffset = tableOffsets[recordBatchIdx];
      const cachedData = cache.data[recordBatchIdx];

      const props: ArcLayerProps<any> & ExtensionProps = {
        // Note: because this is a composite layer and not doing the rendering
        // itself, we still have to pass in our defaultProps
        ...ourDefaultProps,
        ...otherProps,

        // used for picking purposes
        recordBatchIdx,
        tableOffsets,

        id: `${this.props.id}-geoarrow-arc-${recordBatchIdx}`,
        data: cachedData ?? {
          // @ts-expect-error passed through to enable use by function accessors
          data: table.batches[recordBatchIdx],
          length: sourceData.length,
          attributes: {
            getSourcePosition: {
              value: sourceValues,
              size: sourceData.type.listSize
            },
            getTargetPosition: {
              value: targetValues,
              size: targetData.type.listSize
            }
          }
        }
      };

      for (const [propName, propInput] of Object.entries(accessors)) {
        if (cachedData && isArrowVector(propInput)) continue;
        assignAccessor({
          props,
          propName,
          propInput,
          chunkIdx: recordBatchIdx,
          batchOffset
        });
      }

      cache.data[recordBatchIdx] = props.data;
      const SubLayerClass = this.getSubLayerClass('geo-arrow-arc-layer', ArcLayer);
      const layer = new SubLayerClass({
        ...this.getSubLayerProps(props),
        // preserve binded accessors, as they are overwriten back by pass-through accessors from extensions
        getDimmingGroup: props.getDimmingGroup,
        getFiltered: props.getFiltered,
        getFilterValue: props.getFilterValue
      });
      layers.push(layer);
    }

    return layers;
  }
}
