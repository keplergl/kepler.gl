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
import {ScatterplotLayer} from '@deck.gl/layers';
import type {ScatterplotLayerProps} from '@deck.gl/layers';
import * as arrow from 'apache-arrow';
import * as ga from '@geoarrow/geoarrow-js';

import {GEOARROW_EXTENSIONS} from '@kepler.gl/constants';

import {
  assignAccessor,
  convertStructToFixedSizeList,
  extractAccessorsFromProps,
  getGeometryVector,
  invertOffsets
} from '../utils/utils';
import {GeoArrowExtraPickingProps, computeChunkOffsets, getPickingInfo} from '../utils/picking';
import {
  ColorAccessor,
  FloatAccessor,
  GeoArrowPickingInfo,
  ExtensionProps,
  _GeoArrowInternalLayerData
} from '../types';
import {assert} from '../utils/utils';
import {validateAccessors} from '../utils/validate';

/** All properties supported by GeoArrowScatterplotLayer */
export type GeoArrowScatterplotLayerProps = Omit<
  ScatterplotLayerProps<arrow.Table>,
  'data' | 'getPosition' | 'getRadius' | 'getFillColor' | 'getLineColor'
> &
  _GeoArrowScatterplotLayerProps &
  CompositeLayerProps;

/** Properties added by GeoArrowScatterplotLayer */
type _GeoArrowScatterplotLayerProps = {
  data: arrow.Table;

  /**
   * If `true`, validate the arrays provided (e.g. chunk lengths)
   * @default true
   */
  _validate?: boolean;
  /**
   * Center position accessor.
   * If not provided, will be inferred by finding a column with extension type
   * `"geoarrow.point"` or `"geoarrow.multipoint"`.
   */
  getPosition?: ga.vector.PointVector | ga.vector.MultiPointVector;
  /**
   * Radius accessor.
   * @default 1
   */
  getRadius?: FloatAccessor;
  /**
   * Fill color accessor.
   * @default [0, 0, 0, 255]
   */
  getFillColor?: ColorAccessor;
  /**
   * Stroke color accessor.
   * @default [0, 0, 0, 255]
   */
  getLineColor?: ColorAccessor;
  /**
   * Stroke width accessor.
   * @default 1
   */
  getLineWidth?: FloatAccessor;
};

// Remove data and getPosition from the upstream default props
const {
  data: _data,
  getPosition: _getPosition,
  ..._upstreamDefaultProps
} = ScatterplotLayer.defaultProps;

// Default props added by us
const ourDefaultProps = {
  _validate: true
};

// @ts-expect-error
const defaultProps: DefaultProps<GeoArrowScatterplotLayerProps> = {
  ..._upstreamDefaultProps,
  ...ourDefaultProps
};

type BatchProps = {data: _GeoArrowInternalLayerData<arrow.RecordBatch>} & Record<string, any>;

export class GeoArrowScatterplotLayer<ExtraProps extends object = object> extends CompositeLayer<
  GeoArrowScatterplotLayerProps & ExtraProps
> {
  static defaultProps = defaultProps;
  static layerName = 'GeoArrowScatterplotLayer';

  declare state: {
    batchTable: arrow.Table;
    batchProps: {
      geometry: arrow.Data;
      accessors: Record<string, any>;
      props: BatchProps;
    }[];
  };

  updateState(params: UpdateParameters<this>): void {
    super.updateState(params);
    const triggers = params.changeFlags.updateTriggersChanged;
    if (
      params.changeFlags.dataChanged ||
      (triggers && Object.keys(triggers).some(key => key !== 'getDimmingGroup'))
    ) {
      this.state.batchProps = [];
    }
  }

  private _getBatchProps(
    batchIndex: number,
    geometry: arrow.Data,
    accessors: Record<string, any>,
    create: () => BatchProps
  ): BatchProps {
    // Layer state survives deck.gl's replacement of composite instances. Keep
    // binary data stable on uniform-only updates so attributes are not rebuilt.
    if (this.state?.batchTable !== this.props.data) {
      this.state = {...this.state, batchTable: this.props.data, batchProps: []};
    }
    const cached = this.state.batchProps[batchIndex];
    const keys = Object.keys(accessors);
    if (
      cached &&
      cached.geometry === geometry &&
      keys.length === Object.keys(cached.accessors).length &&
      keys.every(key => accessors[key] === cached.accessors[key])
    ) {
      return cached.props;
    }
    const props = create();
    this.state.batchProps[batchIndex] = {geometry, accessors, props};
    return props;
  }

  getPickingInfo(
    params: GetPickingInfoParams & {
      sourceLayer: {props: GeoArrowExtraPickingProps};
    }
  ): GeoArrowPickingInfo {
    return getPickingInfo(params, this.props.data);
  }

  renderLayers(): Layer<object> | LayersList | null {
    const {data: table} = this.props;

    if (this.props.getPosition !== undefined) {
      const geometryColumn = this.props.getPosition;
      if (geometryColumn !== undefined && ga.vector.isPointVector(geometryColumn)) {
        return this._renderLayersPoint(geometryColumn);
      }

      if (geometryColumn !== undefined && ga.vector.isMultiPointVector(geometryColumn)) {
        return this._renderLayersMultiPoint(geometryColumn);
      }

      throw new Error('getPosition should pass in an arrow Vector of Point or MultiPoint type');
    } else {
      const pointVector = getGeometryVector(table, GEOARROW_EXTENSIONS.POINT);
      if (pointVector !== null) {
        return this._renderLayersPoint(pointVector);
      }

      const multiPointVector = getGeometryVector(table, GEOARROW_EXTENSIONS.MULTIPOINT);
      if (multiPointVector !== null) {
        return this._renderLayersMultiPoint(multiPointVector);
      }
    }

    throw new Error('getPosition not GeoArrow point or multipoint');
  }

  private _renderBatch(props: ScatterplotLayerProps & ExtensionProps & GeoArrowExtraPickingProps) {
    const subLayerProps = this.getSubLayerProps(props);
    // The dimming group is a scalar accessor. Bind its source row independently
    // of the cached binary data, including offsets for batches and multipoints.
    assignAccessor({
      props: subLayerProps,
      propName: 'getDimmingGroup',
      propInput: (this.props as ExtensionProps).getDimmingGroup,
      chunkIdx: props.recordBatchIdx,
      batchOffset: props.tableOffsets[props.recordBatchIdx]
    });
    return new ScatterplotLayer({
      ...subLayerProps,
      getFiltered: props.getFiltered,
      getFilterValue: props.getFilterValue,
      ...(props.getPulseStartTime ? {getPulseStartTime: props.getPulseStartTime} : {})
    });
  }

  _renderLayersPoint(geometryColumn: ga.vector.PointVector): Layer<object> | LayersList | null {
    const {data: table} = this.props;

    if (this.props._validate) {
      assert(ga.vector.isPointVector(geometryColumn));
      validateAccessors(this.props, table);
    }

    // Exclude manually-set accessors
    const [accessors, otherProps] = extractAccessorsFromProps(this.props, [
      'getPosition',
      'getDimmingGroup'
    ]);
    const tableOffsets = computeChunkOffsets(table.data);

    const layers: ScatterplotLayer<any>[] = [];
    for (let recordBatchIdx = 0; recordBatchIdx < table.batches.length; recordBatchIdx++) {
      const batchProps = this._getBatchProps(
        recordBatchIdx,
        geometryColumn.data[recordBatchIdx],
        accessors,
        () => {
          const geometryData = convertStructToFixedSizeList(geometryColumn.data[recordBatchIdx]);
          const props: BatchProps = {
            data: {
              data: table.batches[recordBatchIdx],
              length: geometryData.length,
              attributes: {
                getPosition: {
                  value: ga.child.getPointChild(geometryData).values,
                  size: geometryData.type.listSize
                }
              }
            }
          };
          for (const [propName, propInput] of Object.entries(accessors)) {
            assignAccessor({
              props,
              propName,
              propInput,
              chunkIdx: recordBatchIdx,
              // @ts-expect-error how to properly retrieve batch offset?
              batchOffset: geometryColumn._offsets[recordBatchIdx]
            });
          }
          return props;
        }
      );

      const props: ScatterplotLayerProps<any> & ExtensionProps & GeoArrowExtraPickingProps = {
        // Note: because this is a composite layer and not doing the rendering
        // itself, we still have to pass in our defaultProps
        ...ourDefaultProps,
        ...otherProps,
        ...batchProps,

        // used for picking purposes
        recordBatchIdx,
        tableOffsets,

        id: `${this.props.id}-geoarrow-scatterplot-${recordBatchIdx}`
      };

      layers.push(this._renderBatch(props));
    }

    return layers;
  }

  _renderLayersMultiPoint(
    geometryColumn: ga.vector.MultiPointVector
  ): Layer<object> | LayersList | null {
    const {data: table} = this.props;

    // TODO: validate that if nested, accessor props have the same nesting
    // structure as the main geometry column.
    if (this.props._validate) {
      assert(ga.vector.isMultiPointVector(geometryColumn));
      validateAccessors(this.props, table);
    }

    // Exclude manually-set accessors
    const [accessors, otherProps] = extractAccessorsFromProps(this.props, [
      'getPosition',
      'getDimmingGroup'
    ]);
    const tableOffsets = computeChunkOffsets(table.data);

    const layers: ScatterplotLayer[] = [];
    for (let recordBatchIdx = 0; recordBatchIdx < table.batches.length; recordBatchIdx++) {
      const batchProps = this._getBatchProps(
        recordBatchIdx,
        geometryColumn.data[recordBatchIdx],
        accessors,
        () => {
          const multiPointData = geometryColumn.data[recordBatchIdx];
          const pointData = ga.child.getMultiPointChild(multiPointData);
          // Arrow buffers may include alignment padding after the logical offsets.
          const geomOffsets = multiPointData.valueOffsets.subarray(0, multiPointData.length + 1);
          const props: BatchProps = {
            data: {
              data: table.batches[recordBatchIdx],
              // Used both in picking and for function callbacks.
              invertedGeomOffsets: invertOffsets(geomOffsets),
              length: pointData.length,
              attributes: {
                getPosition: {
                  value: ga.child.getPointChild(pointData).values,
                  size: pointData.type.listSize
                }
              }
            }
          };
          for (const [propName, propInput] of Object.entries(accessors)) {
            assignAccessor({
              props,
              propName,
              propInput,
              chunkIdx: recordBatchIdx,
              geomCoordOffsets: geomOffsets,
              // @ts-expect-error how to properly retrieve batch offset?
              batchOffset: geometryColumn._offsets[recordBatchIdx]
            });
          }
          return props;
        }
      );

      const props: ScatterplotLayerProps & ExtensionProps & GeoArrowExtraPickingProps = {
        // Note: because this is a composite layer and not doing the rendering
        // itself, we still have to pass in our defaultProps
        ...ourDefaultProps,
        ...otherProps,
        ...batchProps,

        // used for picking purposes
        recordBatchIdx,
        tableOffsets,

        id: `${this.props.id}-geoarrow-scatterplot-${recordBatchIdx}`
      };

      layers.push(this._renderBatch(props));
    }

    return layers;
  }
}
