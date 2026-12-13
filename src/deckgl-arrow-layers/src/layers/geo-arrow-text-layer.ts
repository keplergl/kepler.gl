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
import {TextLayer} from '@deck.gl/layers';
import type {TextLayerProps} from '@deck.gl/layers';
import * as arrow from 'apache-arrow';
import * as ga from '@geoarrow/geoarrow-js';

import {isArrowVector} from '@kepler.gl/utils';
import {GEOARROW_EXTENSIONS} from '@kepler.gl/constants';

import {
  assignAccessor,
  expandArrayToCoords,
  extractAccessorsFromProps,
  getGeometryVector
} from '../utils/utils';
import {GeoArrowExtraPickingProps, computeChunkOffsets, getPickingInfo} from '../utils/picking';
import {ColorAccessor, FloatAccessor, GeoArrowPickingInfo} from '../types';
import {assert} from '../utils/utils';
import {validateAccessors} from '../utils/validate';

/** All properties supported by GeoArrowTextLayer */
export type GeoArrowTextLayerProps = Omit<
  TextLayerProps<arrow.Table>,
  // We remove background for now because there are special requirements for
  // using binary attributes with background
  // https://deck.gl/docs/api-reference/layers/text-layer#use-binary-attributes-with-background
  | 'background'
  | 'data'
  | 'getBackgroundColor'
  | 'getBorderColor'
  | 'getBorderWidth'
  | 'getText'
  | 'getPosition'
  | 'getColor'
  | 'getSize'
  | 'getAngle'
  | 'getTextAnchor'
  | 'getAlignmentBaseline'
  | 'getPixelOffset'
> &
  _GeoArrowTextLayerProps &
  CompositeLayerProps;

/** Properties added by GeoArrowTextLayer */
type _GeoArrowTextLayerProps = {
  data: arrow.Table;

  /** Background color accessor.
   * @default [255, 255, 255, 255]
   */
  getBackgroundColor?: ColorAccessor;
  /** Border color accessor.
   * @default [0, 0, 0, 255]
   */
  getBorderColor?: ColorAccessor;
  /** Border width accessor.
   * @default 0
   */
  getBorderWidth?: FloatAccessor;
  /**
   * Label text accessor
   */
  getText: arrow.Vector<arrow.Utf8>;
  /**
   * Anchor position accessor
   */
  getPosition?: ga.vector.PointVector;
  /**
   * Label color accessor
   * @default [0, 0, 0, 255]
   */
  getColor?: ColorAccessor;
  /**
   * Label size accessor
   * @default 32
   */
  getSize?: FloatAccessor;
  /**
   * Label rotation accessor, in degrees
   * @default 0
   */
  getAngle?: FloatAccessor;
  /**
   * Horizontal alignment accessor
   * @default 'middle'
   */
  getTextAnchor?: arrow.Vector<arrow.Utf8> | 'start' | 'middle' | 'end';
  /**
   * Vertical alignment accessor
   * @default 'center'
   */
  getAlignmentBaseline?: arrow.Vector<arrow.Utf8> | 'top' | 'center' | 'bottom';
  /**
   * Label offset from the anchor position, [x, y] in pixels
   * @default [0, 0]
   */
  getPixelOffset?: arrow.Vector<arrow.FixedSizeList<arrow.Int>> | [number, number];

  /**
   * If `true`, validate the arrays provided (e.g. chunk lengths)
   * @default true
   */
  _validate?: boolean;
};

// Remove data and getPosition from the upstream default props
const {
  data: _data,
  getPosition: _getPosition,
  getText: _getText,
  getTextAnchor: _getTextAnchor,
  getAlignmentBaseline: _getAlignmentBaseline,
  getPixelOffset: _getPixelOffset,
  ..._defaultProps
} = TextLayer.defaultProps;

// Default props added by us
const ourDefaultProps: Pick<
  GeoArrowTextLayerProps,
  'getTextAnchor' | 'getAlignmentBaseline' | 'getPixelOffset' | '_validate'
> = {
  getTextAnchor: 'middle',
  getAlignmentBaseline: 'center',
  getPixelOffset: [0, 0],
  _validate: true
};

// @ts-expect-error Type 'Uint8Array' is not assignable to type 'RGBAColor'
const defaultProps: DefaultProps<GeoArrowTextLayerProps> = {
  ..._defaultProps,
  ...ourDefaultProps
};

type TextBatch = {
  geometry: arrow.Data;
  text: arrow.Data;
  vectorAccessors: Record<string, arrow.Vector>;
  data: {
    data: arrow.RecordBatch;
    length: number;
    startIndices: Int32Array;
    attributes: Record<string, unknown>;
  };
};

export class GeoArrowTextLayer<ExtraProps extends object = object> extends CompositeLayer<
  GeoArrowTextLayerProps & ExtraProps
> {
  static defaultProps = defaultProps;
  static layerName = 'GeoArrowTextLayer';

  declare state: {textBatches?: TextBatch[]};

  updateState(params: UpdateParameters<this>): void {
    super.updateState(params);
    const triggers = params.changeFlags.updateTriggersChanged;
    if (
      params.changeFlags.dataChanged ||
      (triggers &&
        Object.keys(triggers).some(
          key =>
            key === 'all' ||
            key === 'getPosition' ||
            key === 'getText' ||
            isArrowVector(this.props[key])
        ))
    ) {
      this.state.textBatches = [];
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
    const {data: table} = this.props;

    if (this.props.getPosition !== undefined) {
      const geometryColumn = this.props.getPosition;
      if (geometryColumn !== undefined && ga.vector.isPointVector(geometryColumn)) {
        return this._renderLayersPoint(geometryColumn);
      }

      throw new Error('getPosition should pass in an arrow Vector of Point type');
    } else {
      const pointVector = getGeometryVector(table, GEOARROW_EXTENSIONS.POINT);
      if (pointVector !== null) {
        return this._renderLayersPoint(pointVector);
      }
    }

    throw new Error('getPosition not GeoArrow point');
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
      'getText'
    ]);
    const entries = Object.entries(accessors);
    const vectors = entries.filter((entry): entry is [string, arrow.Vector] =>
      isArrowVector(entry[1])
    );
    const scalarAccessors = entries.filter(([, value]) => !isArrowVector(value));
    const tableOffsets = computeChunkOffsets(table.data);
    const batches = this.state?.textBatches ?? [];
    if (this.state) this.state.textBatches = batches;

    const layers: TextLayer<any>[] = [];
    for (let recordBatchIdx = 0; recordBatchIdx < table.batches.length; recordBatchIdx++) {
      const geometryData = geometryColumn.data[recordBatchIdx];
      const textData = this.props.getText.data[recordBatchIdx];
      const characterOffsets = textData.valueOffsets;
      const batchOffset = tableOffsets[recordBatchIdx];
      const recordBatch = table.batches[recordBatchIdx];
      let batch = batches[recordBatchIdx];
      // Binary positions and vector attributes are expanded once per glyph.
      // Uniforms and scalar accessors can then change without rebuilding them.
      if (
        !batch ||
        batch.data.data !== recordBatch ||
        batch.geometry !== geometryData ||
        batch.text !== textData ||
        Object.keys(batch.vectorAccessors).length !== vectors.length ||
        vectors.some(([key, value]) => batch.vectorAccessors[key] !== value)
      ) {
        const size = geometryData.type.listSize;
        const data = {
          data: recordBatch,
          length: geometryData.length,
          startIndices: characterOffsets,
          attributes: {
            getPosition: {
              value: expandArrayToCoords(
                ga.child.getPointChild(geometryData).values,
                size,
                characterOffsets,
                textData.length
              ),
              size
            },
            getText: {value: textData.values}
          }
        };
        for (const [propName, propInput] of vectors) {
          assignAccessor({
            props: {data},
            propName,
            propInput,
            chunkIdx: recordBatchIdx,
            geomCoordOffsets: characterOffsets,
            batchOffset
          });
        }
        batch = {
          geometry: geometryData,
          text: textData,
          vectorAccessors: Object.fromEntries(vectors),
          data
        };
        batches[recordBatchIdx] = batch;
      }

      const props: Record<string, any> = {
        // Note: because this is a composite layer and not doing the rendering
        // itself, we still have to pass in our defaultProps
        ...ourDefaultProps,
        ...otherProps,

        // used for picking purposes
        recordBatchIdx,
        tableOffsets,

        id: `${this.props.id}-geoarrow-text-layer-${recordBatchIdx}`,
        data: batch.data
      };

      for (const [propName, propInput] of scalarAccessors) {
        assignAccessor({
          props,
          propName,
          propInput,
          chunkIdx: recordBatchIdx,
          geomCoordOffsets: characterOffsets,
          batchOffset
        });
      }

      const layer = new TextLayer({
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
