// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import BigNumber from 'bignumber.js';
import Console from 'global/console';
import moment from 'moment';
import {ascending, descending} from 'd3-array';

import {
  TRIP_POINT_FIELDS,
  SORT_ORDER,
  ALL_FIELD_TYPES,
  FILTER_TYPES,
  ALTITUDE_FIELDS,
  SCALE_TYPES
} from '@kepler.gl/constants';
import {
  RGBColor,
  ColorRange,
  Field,
  FieldPair,
  FieldDomain,
  Filter,
  ProtoDataset,
  FilterRecord,
  FilterDatasetOpt,
  RangeFieldDomain,
  SelectFieldDomain,
  MultiSelectFieldDomain,
  TimeRangeFieldDomain,
  VisualChannelDomain
} from '@kepler.gl/types';

import {getGpuFilterProps, getDatasetFieldIndexForFilter} from './gpu-filter-utils';
import {columnContainsBigInts} from './dataset-ops/normalize-bigint-columns';

import {
  getSortingFunction,
  getApplicationConfig,
  isNumber,
  isPlainObject,
  naturalBreaks,
  timeToUnixMilli,
  getArrowTimeToMilliseconds,
  CellUpdate,
  createDataContainer,
  ArrowDataContainer,
  DataForm,
  diffFilters,
  filterDataByFilterTypes,
  FilterResult,
  getFilterFunction,
  getFilterProps,
  getFilterRecord,
  computePolygonFilteredIndexByLayer,
  getLayerPolygonFilter,
  mergePolygonLayerIndexes,
  getNumericFieldDomain,
  getTimestampFieldDomain,
  getLinearDomain,
  getLogDomain,
  getOrdinalDomain,
  getQuantileDomain,
  getJenksDomain,
  DataContainerInterface,
  FilterChanged
} from '@kepler.gl/utils';
import {generateHashId, notNullorUndefined} from '@kepler.gl/common-utils';

// TODO isolate layer type, depends on @kepler.gl/layers
type Layer = any;

/** @internal Field and scale needed to calculate one layer domain. */
export type LayerDomainRequest<F extends Field = Field> = {
  field: F;
  scaleType: string;
  range?: ColorRange;
};

function getColumnDomain(
  dataContainer: DataContainerInterface,
  field: Field,
  scaleType: string,
  range: ColorRange | undefined,
  rows: number[]
) {
  if (!SCALE_TYPES[scaleType]) {
    Console.error(`scale type ${scaleType} not supported`);
    return null;
  }

  const {valueAccessor} = field;
  const indexValueAccessor = i => valueAccessor({index: i});
  const sortFunction = getSortingFunction(field.type);

  switch (scaleType) {
    case SCALE_TYPES.ordinal:
    case SCALE_TYPES.customOrdinal:
    case SCALE_TYPES.point:
      // do not recalculate ordinal domain based on filtered data
      // don't need to update ordinal domain every time
      return getOrdinalDomain(dataContainer, valueAccessor);

    case SCALE_TYPES.quantile:
      return getQuantileDomain(rows, indexValueAccessor, sortFunction);

    case SCALE_TYPES.jenks:
      if (!range?.colors) {
        Console.error(
          'the range is either missing or it does not have colors available for Jenks scale domain calculation'
        );
        return null;
      }
      return getJenksDomain(rows, indexValueAccessor, range.colors.length);

    case SCALE_TYPES.log:
      return getLogDomain(rows, indexValueAccessor);

    case SCALE_TYPES.quantize:
    case SCALE_TYPES.linear:
    case SCALE_TYPES.sqrt:
    case SCALE_TYPES.custom:
    default:
      return getLinearDomain(rows, indexValueAccessor);
  }
}

type DomainAccumulator = {
  add: (row: {index: number}) => void;
  finish: () => number[];
};

const categoricalScales = new Set<string>([
  SCALE_TYPES.ordinal,
  SCALE_TYPES.customOrdinal,
  SCALE_TYPES.point
]);

function createDomainAccumulator({
  field,
  scaleType,
  range
}: LayerDomainRequest): DomainAccumulator | undefined {
  if (categoricalScales.has(scaleType)) return undefined;
  switch (scaleType) {
    case SCALE_TYPES.quantile: {
      const values: number[] = [];
      return {
        add: row => {
          const value = field.valueAccessor(row);
          if (notNullorUndefined(value)) values.push(value);
        },
        finish: () => values.sort(getSortingFunction(field.type))
      };
    }

    case SCALE_TYPES.jenks: {
      if (!range?.colors) return undefined;
      const values: number[] = [];
      return {
        add: row => {
          const value = field.valueAccessor(row);
          if (isNumber(value)) values.push(value);
        },
        finish: () => naturalBreaks(values, range.colors.length)
      };
    }

    default: {
      if (!SCALE_TYPES[scaleType]) return undefined;
      let min: number | undefined;
      let max: number | undefined;
      return {
        add: row => {
          const value = field.valueAccessor(row);
          // Match d3.extent's handling of null and NaN.
          if (value == null) return;
          if (min === undefined) {
            if (value >= value) min = max = value;
          } else {
            if (value < min) min = value;
            if (value > max!) max = value;
          }
        },
        finish: () => {
          const lower = min ?? 0;
          return [scaleType === SCALE_TYPES.log && lower === 0 ? 1e-5 : lower, max ?? 1];
        }
      };
    }
  }
}

export type GpuFilter = {
  filterRange: number[][];
  filterValueUpdateTriggers: {
    [id: string]: {name: string; domain0: number} | null;
  };
  filterValueAccessor: (
    dc: DataContainerInterface
  ) => (
    getIndex?: (any) => number,
    getData?: (dc_: DataContainerInterface, d: any, fieldIndex: number) => any
  ) => (d: any, objectInfo?: {index: number}) => (number | number[])[];
};

export type FilterProps =
  | NumericFieldFilterProps
  | BooleanFieldFilterProps
  | StringFieldFilterProps
  | TimeFieldFilterProps;

export type NumericFieldFilterProps = RangeFieldDomain & {
  value: [number, number];
  type: string;
  typeOptions: string[];
  gpu: boolean;
  columnStats?: Record<string, any>;
};
export type BooleanFieldFilterProps = SelectFieldDomain & {
  type: string;
  value: boolean;
  gpu: boolean;
  columnStats?: Record<string, any>;
};
export type StringFieldFilterProps = MultiSelectFieldDomain & {
  type: string;
  value: string[];
  gpu: boolean;
  columnStats?: Record<string, any>;
};
export type TimeFieldFilterProps = TimeRangeFieldDomain & {
  type: string;
  view: Filter['view'];
  fixedDomain: boolean;
  value: number[];
  gpu: boolean;
  columnStats?: Record<string, any>;
};

// Unique identifier of each field
const FID_KEY = 'name';

const ROW_EDIT_NOT_IMPLEMENTED =
  'In-place row edits (append, upsert, update, delete) are not implemented for this table. DuckDB tables omit row edits (no INSERT yet). Use addDataToMap with keepExistingConfig to replace the table.';

function warnRowEditsUnavailable(method: string): void {
  Console.warn(`KeplerTable.${method}: ${ROW_EDIT_NOT_IMPLEMENTED}`);
}

function readFieldValue(
  fieldIdx: number,
  dc: DataContainerInterface,
  // An object with row index or a materialized row array (for materialized hover info from trip layer)
  d: {index: number} | any[]
) {
  return Array.isArray(d) ? d[fieldIdx] : dc.valueAt(d.index, fieldIdx);
}

export function maybeToDate(
  isTime: boolean,
  fieldIdx: number,
  format: string,
  dc: DataContainerInterface,
  d: {index: number} | any[]
) {
  const value = readFieldValue(fieldIdx, dc, d);
  return isTime ? timeToUnixMilli(value, format) : value;
}

class KeplerTable<F extends Field = Field> {
  readonly id: string;

  type?: string;
  label: string;
  color: RGBColor;

  // fields and data
  fields: F[] = [];

  dataContainer: DataContainerInterface;
  /**
   * Bumped in {@link update} so layer `dataUpdateTriggers` notice in-place row
   * snapshots (the dataContainer instance stays the same).
   */
  dataRevision = 0;

  allIndexes: number[] = [];
  filteredIndex: number[] = [];
  filteredIdxCPU?: number[];
  filteredIndexForDomain: number[] = [];
  filteredIndexByLayer: Record<string, number[]> = {};
  fieldPairs: FieldPair[] = [];
  gpuFilter: GpuFilter;
  filterRecord?: FilterRecord;
  filterRecordCPU?: FilterRecord;
  changedFilters?: FilterChanged;

  // table-injected metadata
  sortColumn?: {
    // column name: sorted idx
    [key: string]: string; // ASCENDING | DESCENDING | UNSORT
  };
  sortOrder?: number[] | null;

  pinnedColumns?: string[];
  /** Attribute-table columns omitted from data export. */
  hiddenColumns?: string[];
  supportedFilterTypes?: string[] | null;
  disableDataOperation?: boolean;

  // table-injected metadata
  metadata: Record<string, any>;

  getFileProcessor?: (data: any, inputFormat?: string) => {data: any; format: string};

  /**
   * Optional. Frees resources a table class keeps outside of the map state, such as a
   * database table. Called once a dataset is removed, replaced or cleared by a map reset.
   */
  dispose?(): Promise<void>;

  /**
   * Optional. Calculates a new column from a SQL expression that returns one value per row.
   * Only table classes backed by a SQL database provide it.
   * @param apply Gets data for the `updateDataset` action: all existing columns and the new one.
   * It should throw if the dataset has changed since the calculation started. The SQL database
   * changes only after it returns.
   */
  calculateColumn?(
    name: string,
    expression: string,
    apply: (data: ProtoDataset['data']) => void
  ): Promise<void>;

  constructor({
    info,
    color,
    metadata,
    supportedFilterTypes = null,
    disableDataOperation = false
  }: {
    info?: ProtoDataset['info'];
    color: RGBColor;
    metadata?: ProtoDataset['metadata'];
    supportedFilterTypes?: ProtoDataset['supportedFilterTypes'];
    disableDataOperation?: ProtoDataset['disableDataOperation'];
  }) {
    // TODO - what to do if validation fails? Can kepler handle exceptions?
    // const validatedData = validateInputData(data);
    // if (!validatedData) {
    //   return this;
    // }

    const datasetInfo = {
      id: generateHashId(4),
      label: 'new dataset',
      type: '',
      ...info
    };

    const defaultMetadata = {
      id: datasetInfo.id,
      // @ts-ignore
      format: datasetInfo.format || '',
      label: datasetInfo.label || ''
    };

    this.id = datasetInfo.id;
    this.type = datasetInfo.type;
    this.label = datasetInfo.label;
    this.color = color;
    this.metadata = {
      ...defaultMetadata,
      ...metadata
    };

    this.supportedFilterTypes = supportedFilterTypes;
    this.disableDataOperation = disableDataOperation;

    this.dataContainer = createDataContainer([]);
    this.gpuFilter = getGpuFilterProps([], this.id, [], undefined);
  }

  async importData({data}: {data: ProtoDataset['data']}) {
    this.updateSchema(data);
  }

  /**
   * Replace this table's columns and fields with new data in place.
   *
   * Unlike `update()` (which only refreshes the rows of the existing data
   * container), `updateSchema` rebuilds the schema — it can add, remove, rename
   * or re-type columns. It preserves the table identity (`id`, `label`, `color`,
   * `metadata`, `type`, `supportedFilterTypes`, `disableDataOperation`) set in
   * the constructor.
   *
   * Synchronous on purpose: reducers call it directly to commit a schema change
   * (see `UPDATE_DATASET`), while `importData` remains the async entry point for
   * the task-based loading pipeline.
   *
   * @param data - new column data + field descriptors, e.g. `{cols, fields, arrowTable}`.
   *   When replacing columns, pass `cols` (the arrow vectors) so an
   *   `ArrowDataContainer` is built; a rows-only payload cannot express a schema change.
   */
  updateSchema(data: ProtoDataset['data']): this {
    const dataContainerData = data.cols ? data.cols : data.rows;
    const inputDataFormat = data.cols ? DataForm.COLS_ARRAY : DataForm.ROWS_ARRAY;

    const dataContainer = createDataContainer(dataContainerData, {
      fields: data.fields,
      arrowTable: data.arrowTable,
      geoArrowBinaryData: data.geoArrowBinaryData,
      inputDataFormat
    });

    const fields: Field[] = data.fields.map((f, i) => ({
      ...f,
      fieldIdx: i,
      id: f.name,
      displayName: f.displayName || f.name,
      analyzerType: f.analyzerType || ALL_FIELD_TYPES.string,
      format: f.format || '',
      valueAccessor: getFieldValueAccessor(f, i, dataContainer)
    }));

    const allIndexes = dataContainer.getPlainIndex();
    this.dataContainer = dataContainer;
    this.allIndexes = allIndexes;
    this.filteredIndex = allIndexes;
    this.filteredIndexForDomain = allIndexes;
    this.filteredIndexByLayer = {};
    this.sortColumn = undefined;
    // Keep sorting unset on initial imports; only invalidate an existing sort state.
    if (this.sortOrder !== undefined) {
      this.sortOrder = null;
    }
    this.fieldPairs = findPointFieldPairs(fields);
    // @ts-expect-error Make sure that fields satisfies F extends Field
    this.fields = fields;
    this.gpuFilter = getGpuFilterProps([], this.id, fields, undefined);

    return this;
  }

  /**
   * update table with new data
   * @param data - new data e.g. the arrow data with new batches loaded, or a full row snapshot
   */
  async update(data: ProtoDataset['data']) {
    // Arrow/DuckDB incremental loads pass `cols` (and empty `rows`). Row snapshots
    // for remote refresh pass `rows` only. Preserve the GPU filter configuration
    // on column updates, but invalidate cached filter results for every snapshot.
    const isRowSnapshot = !data.cols && Array.isArray(data.rows);

    if (
      data.fields?.length &&
      (!fieldNamesMatch(this.fields, data.fields) ||
        (isRowSnapshot &&
          data.fields.some(
            (field, index) =>
              (field.type !== undefined && field.type !== this.fields[index].type) ||
              (field.format !== undefined &&
                (field.format || '') !== (this.fields[index].format || ''))
          )))
    ) {
      // Refresh reducers reapply filters synchronously, before importData's await
      // settles. Drop snapshot caches before they can reuse stale row indexes.
      this.filteredIdxCPU = undefined;
      this.filterRecord = undefined;
      this.filterRecordCPU = undefined;
      this.changedFilters = undefined;
      this.dataRevision += 1;
      await this.importData({data});
      return this;
    }

    // Row snapshots must not pass leftover arrowTable into RowDataContainer.
    const dataContainerData = isRowSnapshot ? data.rows : data.arrowTable ?? data.cols ?? data.rows;

    const timeUnitsBefore = this.fields.map((_, i) => getArrowTimeUnit(this.dataContainer, i));
    if (typeof this.dataContainer.update === 'function') {
      this.dataContainer.update(dataContainerData, {
        geoArrowBinaryData: data.geoArrowBinaryData
      });
    } else if (isRowSnapshot) {
      this.dataContainer = createDataContainer(dataContainerData, {
        fields: data.fields || this.fields,
        inputDataFormat: DataForm.ROWS_ARRAY
      });
    }

    const timeUnitChanged = this.fields.map(
      (_, i) => getArrowTimeUnit(this.dataContainer, i) !== timeUnitsBefore[i]
    );

    // Column snapshots can reorder or replace rows without changing the schema,
    // invalidating row-indexed timestamp mappings. Collect only already-cached
    // field names so unused columns stay lazy and refresh scans stay limited.
    const timestampFieldsToRebuild = isRowSnapshot
      ? []
      : this.fields
          .filter(f => f.type === ALL_FIELD_TYPES.timestamp && f.filterProps)
          .map(f => f.name);

    if (isRowSnapshot) {
      this.fields = this.fields.map((f, i) => {
        const {filterProps: _filterProps, ...rest} = f;
        return {
          ...rest,
          valueAccessor: getFieldValueAccessor(f, i, this.dataContainer)
        };
      }) as F[];
      this.gpuFilter = getGpuFilterProps([], this.id, this.fields, undefined);
    } else if (timestampFieldsToRebuild.length || timeUnitChanged.some(Boolean)) {
      // getColumnFilterProps returns existing filterProps without recomputing.
      // Remove the stale cache so it reads the new snapshot, while preserving
      // the GPU filter configuration and channels across column updates.
      this.fields = this.fields.map((f, i) => {
        if (f.type !== ALL_FIELD_TYPES.timestamp || (!f.filterProps && !timeUnitChanged[i])) {
          return f;
        }
        const {filterProps: _filterProps, ...rest} = f;
        // Accessors convert by Arrow Time unit, so rebind them when it changes.
        return timeUnitChanged[i]
          ? {...rest, valueAccessor: getFieldValueAccessor(f, i, this.dataContainer)}
          : rest;
      }) as F[];
    }

    this.allIndexes = this.dataContainer.getPlainIndex();
    this.filteredIndex = this.allIndexes;
    this.filteredIndexForDomain = this.allIndexes;
    this.filteredIndexByLayer = {};
    this.filteredIdxCPU = undefined;
    this.filterRecord = undefined;
    this.filterRecordCPU = undefined;
    this.changedFilters = undefined;
    this.sortColumn = undefined;
    this.sortOrder = null;
    this.dataRevision += 1;

    // Rebuild after row indexes and filter results are reset: CPU/GPU consumers
    // read mappedValue directly. Caching the new mapping here avoids rescanning
    // timestamps on later filter interactions.
    timestampFieldsToRebuild.forEach(name => this.getColumnFilterProps(name));

    return this;
  }

  /**
   * Append column-ordered rows in place. Accessors stay bound: the container
   * instance is not replaced. No-op when the container has no `append`.
   * @returns false when the payload is rejected and the table is unchanged.
   */
  appendRows(rows: any[][]): boolean {
    if (typeof this.dataContainer.append !== 'function') {
      warnRowEditsUnavailable('appendRows');
      return false;
    }
    if (!rows.length) {
      return false;
    }
    const columnCount = this.fields.length;
    if (!columnCount || rows.some(row => !Array.isArray(row) || row.length !== columnCount)) {
      return false;
    }

    const start = this.dataContainer.numRows();
    if (!this.dataContainer.append(rows)) {
      return false;
    }

    const nextIndexes =
      this.allIndexes.length === start
        ? this.allIndexes.concat(rows.map((_, i) => start + i))
        : this.dataContainer.getPlainIndex();
    this.afterRowMutation(nextIndexes);
    return true;
  }

  /**
   * Replace rows that share `keyField` and append the rest. Last incoming row
   * wins for a repeated key. No-op when the container has no `append`/`replace`.
   * @returns false when the payload is rejected and the table is unchanged.
   */
  upsertRows(rows: any[][], keyField: string): boolean {
    if (
      typeof this.dataContainer.append !== 'function' ||
      typeof this.dataContainer.replace !== 'function'
    ) {
      warnRowEditsUnavailable('upsertRows');
      return false;
    }
    const keyIdx = this.fields.findIndex(field => field.name === keyField);
    if (keyIdx < 0 || !rows.length) {
      return false;
    }
    const columnCount = this.fields.length;
    if (rows.some(row => !Array.isArray(row) || row.length !== columnCount)) {
      return false;
    }

    // Match Arrow keys after encoding so accepted representations such as an
    // Int64 decimal string or a Date compare equal to the stored column value.
    const keys =
      this.dataContainer instanceof ArrowDataContainer
        ? this.dataContainer.getRowEditKeys(rows, keyIdx)
        : rows.map(row => row[keyIdx]);
    if (!keys) {
      return false;
    }

    const start = this.dataContainer.numRows();
    const keyToIndex = new Map<unknown, number>();
    for (let i = 0; i < start; i++) {
      const key = this.dataContainer.valueAt(i, keyIdx);
      if (!keyToIndex.has(key)) {
        keyToIndex.set(key, i);
      }
    }

    const lastByKey = new Map<unknown, any[]>();
    rows.forEach((row, index) => lastByKey.set(keys[index], row));

    const replacements = new Map<number, any[]>();
    const toAppend: any[][] = [];
    for (const [key, row] of lastByKey) {
      const existing = keyToIndex.get(key);
      if (existing !== undefined) {
        replacements.set(existing, row);
      } else {
        toAppend.push(row);
      }
    }

    if (this.dataContainer instanceof ArrowDataContainer) {
      if (!this.dataContainer.replaceRows(replacements, toAppend)) {
        return false;
      }
    } else {
      // Append can reject or throw. Do it before overwriting existing rows so a
      // failed append leaves those rows and their cached state untouched.
      if (toAppend.length && !this.dataContainer.append(toAppend)) {
        return false;
      }
      for (const [index, row] of replacements) {
        this.dataContainer.replace(index, row);
      }
    }

    const nextIndexes =
      toAppend.length && this.allIndexes.length === start
        ? this.allIndexes.concat(toAppend.map((_, i) => start + i))
        : toAppend.length
        ? this.dataContainer.getPlainIndex()
        : this.allIndexes;
    this.afterRowMutation(nextIndexes);
    return true;
  }

  /**
   * Replace single cells in place. No-op when the container has no `updateCells`.
   * @returns false when any cell is rejected and the table is unchanged.
   */
  updateCells(cells: CellUpdate[]): boolean {
    if (typeof this.dataContainer.updateCells !== 'function') {
      warnRowEditsUnavailable('updateCells');
      return false;
    }
    const rowCount = this.dataContainer.numRows();
    const isKnownCell = ({rowIndex, columnIndex}: CellUpdate) =>
      Number.isInteger(rowIndex) &&
      rowIndex >= 0 &&
      rowIndex < rowCount &&
      Boolean(this.fields[columnIndex]);
    if (!cells.length || !cells.every(isKnownCell)) {
      return false;
    }
    if (!this.dataContainer.updateCells([...cells, ...this.getFeaturePropertyUpdates(cells)])) {
      return false;
    }
    this.afterRowMutation(this.allIndexes);
    return true;
  }

  /** Whether `updateCells` accepts values for this column, and this value if one is given. */
  canUpdateColumn(fieldName: string, value?: unknown): boolean {
    return Boolean(this.dataContainer.canUpdateColumn?.(this.getColumnFieldIdx(fieldName), value));
  }

  /**
   * GeoJSON rows hold each property twice: in its column and inside the feature.
   * Layers read styles such as `fillColor` from the feature, so update both.
   */
  private getFeaturePropertyUpdates(cells: CellUpdate[]): CellUpdate[] {
    const geojsonColumns = this.fields.flatMap((field, i) =>
      field.type === ALL_FIELD_TYPES.geojson ? [i] : []
    );
    if (!geojsonColumns.length) {
      return [];
    }
    const cellsByRow = new Map<number, CellUpdate[]>();
    for (const cell of cells) {
      cellsByRow.set(cell.rowIndex, [...(cellsByRow.get(cell.rowIndex) ?? []), cell]);
    }
    const updates: CellUpdate[] = [];
    for (const [rowIndex, rowCells] of cellsByRow) {
      for (const columnIndex of geojsonColumns) {
        const replacement = rowCells.find(cell => cell.columnIndex === columnIndex);
        const feature = this.dataContainer.valueAt(rowIndex, columnIndex);
        const isFeature = isPlainObject(feature) && feature.type === 'Feature';
        // GeoJSON allows null properties. The columns then come from the other features.
        const properties = feature?.properties ?? (isFeature ? {} : null);
        if (!replacement && isPlainObject(properties)) {
          const known = feature.properties ?? this.findFeatureProperties(columnIndex);
          const changed = rowCells
            .map(cell => [this.fields[cell.columnIndex].name, cell.value ?? null] as const)
            .filter(([name]) => Object.prototype.hasOwnProperty.call(known, name));
          if (changed.length) {
            updates.push({
              rowIndex,
              columnIndex,
              value: {...feature, properties: {...properties, ...Object.fromEntries(changed)}}
            });
          }
        }
      }
    }
    return updates;
  }

  /** Properties of the first feature that has any. Features of one file share their names. */
  private findFeatureProperties(columnIndex: number): Record<string, unknown> {
    for (let i = 0; i < this.dataContainer.numRows(); i++) {
      const properties = this.dataContainer.valueAt(i, columnIndex)?.properties;
      if (isPlainObject(properties)) {
        return properties;
      }
    }
    return {};
  }

  /**
   * Remove rows by index in place. No-op when the container has no `remove`.
   * @returns false when any index is invalid and the table is unchanged.
   */
  removeRows(indexes: number[]): boolean {
    if (typeof this.dataContainer.remove !== 'function') {
      warnRowEditsUnavailable('removeRows');
      return false;
    }
    if (!indexes.length) {
      return false;
    }
    if (!this.dataContainer.remove(indexes)) {
      return false;
    }
    this.afterRowMutation(this.dataContainer.getPlainIndex());
    return true;
  }

  /**
   * Indexes of rows whose `fieldName` value is in `values` (first-column-wins
   * equality via Set). Empty when the field is missing.
   */
  findRowIndexesByFieldValues(fieldName: string, values: unknown[]): number[] {
    const fieldIdx = this.fields.findIndex(field => field.name === fieldName);
    if (fieldIdx < 0 || !values.length) {
      return [];
    }
    const match = new Set(values);
    const indexes: number[] = [];
    const numRows = this.dataContainer.numRows();
    for (let i = 0; i < numRows; i++) {
      if (match.has(this.dataContainer.valueAt(i, fieldIdx))) {
        indexes.push(i);
      }
    }
    return indexes;
  }

  private afterRowMutation(allIndexes: number[]): void {
    const fieldsToRebuild = this.fields.filter(f => f.filterProps).map(f => f.name);

    // Drop cached per-row props (mappedValue is indexed by row). Same as a
    // snapshot update(); getColumnFilterProps rebuilds after indexes are current.
    this.fields = this.fields.map(f => {
      const {filterProps: _filterProps, ...rest} = f;
      return rest;
    }) as F[];

    this.allIndexes = allIndexes;
    this.filteredIndex = allIndexes;
    this.filteredIndexForDomain = allIndexes;
    this.filteredIndexByLayer = {};
    this.filteredIdxCPU = undefined;
    this.filterRecord = undefined;
    this.filterRecordCPU = undefined;
    this.changedFilters = undefined;
    this.sortColumn = undefined;
    this.sortOrder = null;
    this.dataRevision += 1;

    fieldsToRebuild.forEach(name => this.getColumnFilterProps(name));
  }

  get length() {
    return this.dataContainer.numRows();
  }

  /**
   * Get field
   * @param columnName
   */
  getColumnField(columnName: string): F | undefined {
    const field = this.fields.find(fd => fd[FID_KEY] === columnName);
    this._assetField(columnName, field);
    return field;
  }

  /**
   * Get fieldIdx
   * @param columnName
   */
  getColumnFieldIdx(columnName: string): number {
    const fieldIdx = this.fields.findIndex(fd => fd[FID_KEY] === columnName);
    this._assetField(columnName, Boolean(fieldIdx > -1));
    return fieldIdx;
  }

  /**
   * Get displayFormat
   * @param columnName
   */
  getColumnDisplayFormat(columnName) {
    const field = this.fields.find(fd => fd[FID_KEY] === columnName);
    this._assetField(columnName, field);
    return field?.displayFormat;
  }

  /**
   * Get the value of a cell
   */
  getValue(columnName: string, rowIdx: number): any {
    const field = this.getColumnField(columnName);
    return field ? field.valueAccessor({index: rowIdx}) : null;
  }

  /**
   * Updates existing field with a new object
   * @param fieldIdx
   * @param newField
   */
  updateColumnField(fieldIdx: number, newField: F): void {
    this.fields = Object.assign([...this.fields], {[fieldIdx]: newField});
  }

  /**
   * Update dataset color by custom color
   * @param newColor
   */
  updateTableColor(newColor: RGBColor): void {
    this.color = newColor;
  }

  /**
   * Save filterProps to field and retrieve it
   * @param columnName
   */
  getColumnFilterProps(columnName: string): F['filterProps'] | null | undefined {
    const fieldIdx = this.getColumnFieldIdx(columnName);
    if (fieldIdx < 0) {
      return null;
    }
    const field = this.fields[fieldIdx];
    if (Object.prototype.hasOwnProperty.call(field, 'filterProps')) {
      return field.filterProps;
    }

    const fieldDomain = this.getColumnFilterDomain(field);
    if (!fieldDomain) {
      return null;
    }

    const filterProps = getFilterProps(field, fieldDomain);
    const newField = {
      ...field,
      filterProps
    };

    this.updateColumnField(fieldIdx, newField);

    return filterProps;
  }

  /**
   * Apply filters to dataset, return the filtered dataset with updated `gpuFilter`, `filterRecord`, `filteredIndex`, `filteredIndexForDomain`
   * @param filters
   * @param layers
   * @param opt
   */
  filterTable(filters: Filter[], layers: Layer[], opt?: FilterDatasetOpt): this {
    const {dataContainer, id: dataId, filterRecord: oldFilterRecord, fields} = this;

    // if there is no filters
    const filterRecord = getFilterRecord(dataId, filters, opt || {});

    this.filterRecord = filterRecord;
    this.gpuFilter = getGpuFilterProps(filters, dataId, fields, this.gpuFilter);

    this.changedFilters = diffFilters(filterRecord, oldFilterRecord);

    if (!filters.length) {
      this.filteredIndex = this.allIndexes;
      this.filteredIndexForDomain = this.allIndexes;
      this.filteredIndexByLayer = {};
      return this;
    }

    // generate 2 sets of filter result
    // filteredIndex used to calculate layer data
    // filteredIndexForDomain used to calculate layer Domain
    const shouldCalDomain = Boolean(this.changedFilters.dynamicDomain);
    const shouldCalIndex = Boolean(this.changedFilters.cpu);

    let filterResult: FilterResult = {};
    if (shouldCalDomain || shouldCalIndex) {
      const dynamicDomainFilters = shouldCalDomain ? filterRecord.dynamicDomain : null;
      const cpuFilters = shouldCalIndex ? filterRecord.cpu : null;

      const filterFuncs = filters.reduce((acc, filter) => {
        const fieldIndex = getDatasetFieldIndexForFilter(this.id, filter);
        const field = fieldIndex !== -1 ? fields[fieldIndex] : null;

        return {
          ...acc,
          [filter.id]: getFilterFunction(field, this.id, filter, layers, dataContainer)
        };
      }, {});

      filterResult = filterDataByFilterTypes(
        {dynamicDomainFilters, cpuFilters, filterFuncs},
        dataContainer
      );
    }

    this.filteredIndex = filterResult.filteredIndex || this.filteredIndex;
    this.filteredIndexForDomain =
      filterResult.filteredIndexForDomain || this.filteredIndexForDomain;

    // Compute per-layer filtered indices for polygon filters
    this.filteredIndexByLayer = computePolygonFilteredIndexByLayer(
      filters,
      layers,
      dataId,
      dataContainer,
      this.filteredIndex
    );

    return this;
  }

  /**
   * Apply filters to a dataset all on CPU, assign to `filteredIdxCPU`, `filterRecordCPU`
   * @param filters
   * @param layers
   */
  filterTableCPU(filters: Filter[], layers: Layer[]): this {
    const opt = {
      cpuOnly: true,
      ignoreDomain: true
    };

    // no filter
    if (!filters.length) {
      this.filteredIdxCPU = this.allIndexes;
      this.filterRecordCPU = getFilterRecord(this.id, filters, opt);
      return this;
    }

    let baseIndex: number[];
    let indexByLayer: Record<string, number[]>;

    // no gpu filter
    if (!filters.find(f => f.gpu)) {
      baseIndex = this.filteredIndex;
      indexByLayer = this.filteredIndexByLayer;
      this.filterRecordCPU = getFilterRecord(this.id, filters, opt);
    } else {
      // make a copy for cpu filtering
      const copied = copyTable(this);

      // A previous polygon result has already discarded rows from the dataset-wide index.
      const hadPolygon = this.filterRecordCPU?.fixedDomain.some(
        f => f.type === FILTER_TYPES.polygon
      );
      copied.filterRecord = hadPolygon ? undefined : this.filterRecordCPU;
      copied.filteredIndex = (copied.filterRecord && this.filteredIdxCPU) || this.allIndexes;

      const filtered = copied.filterTable(filters, layers, opt);

      baseIndex = filtered.filteredIndex;
      indexByLayer = filtered.filteredIndexByLayer;
      this.filterRecordCPU = filtered.filterRecord;
    }

    // Polygon filters are applied per-layer (not in filteredIndex). For export, keep rows
    // visible on any polygon-targeted layer.
    this.filteredIdxCPU = mergePolygonLayerIndexes(baseIndex, indexByLayer);

    return this;
  }

  /**
   * Calculate field domain based on field type and data
   * for Filter
   */
  getColumnFilterDomain(field: F): FieldDomain {
    const {dataContainer} = this;
    const {valueAccessor} = field;

    let domain;

    switch (field.type) {
      case ALL_FIELD_TYPES.real:
      case ALL_FIELD_TYPES.integer:
        // calculate domain and step
        return getNumericFieldDomain(dataContainer, valueAccessor);

      case ALL_FIELD_TYPES.boolean:
        return {domain: [true, false]};

      case ALL_FIELD_TYPES.string:
      case ALL_FIELD_TYPES.h3:
      case ALL_FIELD_TYPES.date:
        domain = getOrdinalDomain(dataContainer, valueAccessor);
        return {domain};

      case ALL_FIELD_TYPES.timestamp:
        return getTimestampFieldDomain(dataContainer, valueAccessor);

      default:
        return {domain: getOrdinalDomain(dataContainer, valueAccessor)};
    }
  }

  /**
   *  Get the domain of this column based on scale type
   */
  getColumnLayerDomain(
    field: F,
    scaleType: string,
    range?: ColorRange
  ): number[] | string[] | [number, number] | null {
    return getColumnDomain(
      this.dataContainer,
      field,
      scaleType,
      range,
      this.filteredIndexForDomain
    );
  }

  /** @internal Use the dataset's domain rows with this layer's polygon filters. */
  getColumnLayerDomainForLayer(field: F, scaleType: string, layer: Layer, range?: ColorRange) {
    return this.getColumnLayerDomainsForLayer(layer, [{field, scaleType, range}])[0];
  }

  /** @internal Calculate all requested domains in one pass over polygon membership. */
  getColumnLayerDomainsForLayer(
    layer: Layer,
    columns: readonly LayerDomainRequest<F>[]
  ): (VisualChannelDomain | null)[] {
    const layerRows = this.filteredIndexByLayer[layer.id];
    if (
      !getApplicationConfig().enablePolygonFilteredLayerDomains ||
      !layerRows ||
      !this.filterRecord
    ) {
      return columns.map(({field, scaleType, range}) =>
        this.getColumnLayerDomain(field, scaleType, range)
      );
    }

    const {cpu, dynamicDomain, fixedDomain} = this.filterRecord;
    const canReuseRenderRows = cpu.every(filter => dynamicDomain.includes(filter));
    if (
      this.filteredIndexForDomain === this.filteredIndex ||
      (canReuseRenderRows && cpu.length === dynamicDomain.length)
    ) {
      return columns.map(({field, scaleType, range}) =>
        categoricalScales.has(scaleType)
          ? this.getColumnLayerDomain(field, scaleType, range)
          : getColumnDomain(this.dataContainer, field, scaleType, range, layerRows)
      );
    }

    const accumulators = columns.map(createDomainAccumulator);
    const active = accumulators.filter((accumulator): accumulator is DomainAccumulator =>
      Boolean(accumulator)
    );
    if (active.length) {
      const row = {index: -1};
      for (const index of this.iteratePolygonDomainRows(
        layer,
        layerRows,
        fixedDomain,
        canReuseRenderRows
      )) {
        row.index = index;
        for (const accumulator of active) accumulator.add(row);
      }
    }
    return columns.map(
      ({field, scaleType, range}, i) =>
        accumulators[i]?.finish() ?? this.getColumnLayerDomain(field, scaleType, range)
    );
  }

  private *iteratePolygonDomainRows(
    layer: Layer,
    renderRows: number[],
    fixedDomain: Filter[],
    canReuseRenderRows: boolean
  ): IterableIterator<number> {
    const domainRows = this.filteredIndexForDomain;
    if (canReuseRenderRows) {
      // Dynamic GPU filters can narrow the domain further. Intersect the existing sorted indexes.
      let domainOffset = 0;
      for (const index of renderRows) {
        while (domainRows[domainOffset] < index) domainOffset++;
        if (domainOffset === domainRows.length) break;
        if (domainRows[domainOffset] === index) yield index;
      }
      return;
    }

    // Reuse the renderer's polygon result for CPU-visible rows. Evaluate geometry only for
    // domain rows hidden by fixed-domain CPU filters, which the renderer never checked.
    const matchesPolygon = getLayerPolygonFilter(layer, fixedDomain, this.dataContainer);
    const cpuRows = this.filteredIndex;
    const row = {index: -1};
    let cpuOffset = 0;
    let renderOffset = 0;
    for (const index of domainRows) {
      while (cpuRows[cpuOffset] < index) cpuOffset++;
      if (cpuRows[cpuOffset] === index) {
        while (renderRows[renderOffset] < index) renderOffset++;
        if (renderRows[renderOffset] === index) yield index;
      } else {
        row.index = index;
        if (!matchesPolygon || matchesPolygon(row)) yield index;
      }
    }
  }

  /**
   * Get a sample of rows to calculate layer boundaries
   */
  // getSampleData(rows)

  /**
   * Parse cell value based on column type and return a string representation
   * Value the field value, type the field type
   */
  // parseFieldValue(value, type)

  // sortDatasetByColumn()

  /**
   * Assert whether field exist
   * @param fieldName
   * @param condition
   */
  _assetField(fieldName: string, condition: any): void {
    if (!condition) {
      Console.error(`${fieldName} doesnt exist in dataset ${this.id}`);
    }
  }
}

export type Datasets = {
  [key: string]: KeplerTable<Field>;
};

// HELPER FUNCTIONS (MAINLY EXPORTED FOR TEST...)
// have to double excape
const specialCharacterSet = `[#_&@\\.\\-\\ ]`;

const pointFieldPatterns = [
  ...TRIP_POINT_FIELDS.map(([lat, lng]) => ({
    lat,
    lng,
    separated: new RegExp(`(^|${specialCharacterSet})${lat}(${specialCharacterSet}|$)`)
  })),
  ...TRIP_POINT_FIELDS.map(([lat, lng]) => ({
    lat,
    lng,
    camelCase: lat[0].toUpperCase() + lat.slice(1)
  }))
];

/** Find coordinate pairs and their matching altitude and numeric radius fields. */
export function findPointFieldPairs(fields: Field[]): FieldPair[] {
  const names = fields.map(field => field.name.toLowerCase());
  const indexByName = new Map<string, number>();
  names.forEach((name, index) => {
    if (!indexByName.has(name)) indexByName.set(name, index);
  });

  const reference = (fieldIdx: number) => ({fieldIdx, value: fields[fieldIdx].name});
  const pairs: FieldPair[] = [];
  const camelCasePairs: FieldPair[] = [];

  names.forEach((name, idx) => {
    for (const pattern of pointFieldPatterns) {
      const {lat, lng} = pattern;
      const separated = 'separated' in pattern ? pattern.separated : undefined;
      const camelCase = 'camelCase' in pattern ? pattern.camelCase : undefined;
      // Keep the existing delimiter matcher ahead of camelCase. Require a
      // capitalized suffix so unrelated words ending in "lat" are not inferred.
      const replace = separated?.test(name)
        ? (suffix: string) => name.replace(separated, match => match.replace(lat, suffix))
        : camelCase && fields[idx].name.endsWith(camelCase)
        ? (suffix: string) => name.slice(0, -lat.length) + suffix
        : null;
      if (!replace) continue;

      const partnerIdx = indexByName.get(replace(lng));
      if (partnerIdx === undefined) continue;

      const altIdx = ALTITUDE_FIELDS.map(alt => indexByName.get(replace(alt))).find(
        index => index !== undefined
      );
      const radiusIdx = indexByName.get(replace('radius'));
      const radiusType = radiusIdx === undefined ? undefined : fields[radiusIdx].type;
      const trimName = separated ? name.replace(separated, '').trim() : replace('').trim();

      // Some automatic layers use just the first one or two pairs. Keep
      // the pairs recognized before camelCase support ahead of newly found pairs.
      const matchedPairs = separated ? pairs : camelCasePairs;
      matchedPairs.push({
        defaultName: trimName || 'point',
        pair: {
          lat: reference(idx),
          lng: reference(partnerIdx),
          ...(altIdx === undefined ? {} : {altitude: reference(altIdx)}),
          ...(radiusIdx !== undefined &&
          (radiusType === ALL_FIELD_TYPES.integer || radiusType === ALL_FIELD_TYPES.real)
            ? {radius: reference(radiusIdx)}
            : {})
        },
        suffix: [lat, lng]
      });
      break;
    }
  });
  return pairs.concat(camelCasePairs);
}

function timestampSortKeys(values: Iterable<unknown>, format: string) {
  const unix = format === 'x' || format === 'X';
  const keys: (BigNumber | null)[] = [];
  for (const value of values) {
    let key: BigNumber | undefined;
    if (unix && (typeof value === 'string' || typeof value === 'number')) {
      const number = new BigNumber(value);
      if (number.isFinite()) key = number;
    } else if (typeof value === 'string') {
      // Moment reads the UTC second. Add the source fraction without rounding it to milliseconds.
      const iso = moment.utc(value.replace(/([.,]\d{3})\d+/, '$1'), moment.ISO_8601, true);
      if (iso.parsingFlags().iso) {
        const fraction = /[.,](\d+)/.exec(value)?.[1] || '0';
        key = new BigNumber(iso.unix()).plus(`0.${fraction}`);
      }
    } else if (value != null) {
      return;
    }
    // A different date format anywhere in the column keeps the original text ordering.
    if (
      !key &&
      typeof value === 'string' &&
      (/\d/.test(value) || isNumber(timeToUnixMilli(value, format)))
    ) {
      return;
    }
    keys.push(key?.isFinite() ? key : null);
  }
  return keys.some(key => key !== null) ? keys : undefined;
}

/**
 *
 * @param dataset
 * @param column
 * @param mode
 * @type
 */
export function sortDatasetByColumn(
  dataset: KeplerTable<Field>,
  column: string,
  mode?: string
): KeplerTable<Field> {
  const {allIndexes, fields, dataContainer} = dataset;
  const fieldIndex = fields.findIndex(f => f.name === column);
  if (fieldIndex < 0) {
    return dataset;
  }

  const sortBy = SORT_ORDER[mode || ''] || SORT_ORDER.ASCENDING;

  if (sortBy === SORT_ORDER.UNSORT) {
    dataset.sortColumn = {};
    dataset.sortOrder = null;

    return dataset;
  }

  const field = fields[fieldIndex];
  const timestamps =
    field.type === ALL_FIELD_TYPES.timestamp
      ? timestampSortKeys(dataContainer.column(fieldIndex), field.format || '')
      : undefined;
  const valueAt = (index: number) =>
    timestamps ? timestamps[index] : dataContainer.valueAt(index, fieldIndex);
  const sortFunction = sortBy === SORT_ORDER.ASCENDING ? ascending : descending;
  const sortOrder = allIndexes.slice().sort((a, b) => {
    const value1 = valueAt(a);
    const value2 = valueAt(b);
    if (!notNullorUndefined(value1) && notNullorUndefined(value2)) {
      return 1;
    } else if (notNullorUndefined(value1) && !notNullorUndefined(value2)) {
      return -1;
    }
    return timestamps && value1 !== null && value2 !== null
      ? sortFunction(value1.comparedTo(value2), 0)
      : sortFunction(value1, value2);
  });

  dataset.sortColumn = {
    [column]: sortBy
  };
  dataset.sortOrder = sortOrder;

  return dataset;
}

export function pinTableColumns(dataset: KeplerTable<Field>, column: string): KeplerTable<Field> {
  const field = dataset.getColumnField(column);
  if (!field) {
    return dataset;
  }

  let pinnedColumns;
  if (Array.isArray(dataset.pinnedColumns) && dataset.pinnedColumns.includes(field.name)) {
    // unpin it
    pinnedColumns = dataset.pinnedColumns.filter(co => co !== field.name);
  } else {
    pinnedColumns = (dataset.pinnedColumns || []).concat(field.name);
  }

  // @ts-ignore
  return copyTableAndUpdate(dataset, {pinnedColumns});
}

export function toggleHiddenTableColumn(
  dataset: KeplerTable<Field>,
  column: string
): KeplerTable<Field> {
  const field = dataset.fields.find(item => item.name === column);
  if (!field) {
    return dataset;
  }

  const hidden = dataset.hiddenColumns || [];
  const hiddenColumns = hidden.includes(field.name)
    ? hidden.filter(name => name !== field.name)
    : hidden.concat(field.name);

  return copyTableAndUpdate(dataset, {hiddenColumns});
}

export function showAllTableColumns(dataset: KeplerTable<Field>): KeplerTable<Field> {
  if (!dataset.hiddenColumns?.length) {
    return dataset;
  }
  return copyTableAndUpdate(dataset, {hiddenColumns: []});
}

export function copyTable<T extends KeplerTable<Field>>(original: T): T {
  return Object.assign(Object.create(Object.getPrototypeOf(original)), original);
}

/**
 * @type
 * @returns
 */
export function copyTableAndUpdate<T extends KeplerTable<Field>>(
  original: T,
  options: Partial<T> = {}
): T {
  return Object.entries(options).reduce((acc, entry) => {
    (acc as KeplerTable<Field>)[entry[0]] = entry[1];
    return acc;
  }, copyTable(original));
}

function fieldNamesMatch(current: {name: string}[], incoming: {name: string}[]): boolean {
  if (current.length !== incoming.length) {
    return false;
  }
  return current.every((field, i) => field.name === incoming[i].name);
}

/** The Arrow Time unit of a column, or undefined for any other column. */
function getArrowTimeUnit(dc: DataContainerInterface, fieldIdx: number): unknown {
  const type = (dc.getColumn?.(fieldIdx) as {type?: {unit?: unknown}} | undefined)?.type;
  return getArrowTimeToMilliseconds(type) ? type?.unit : undefined;
}

/**
 * Arrow Int64/Uint64 columns yield JS BigInt. Detect from the column type once
 * at bind time so other columns keep the existing accessor with no extra checks.
 */
function isInt64ArrowColumn(dc: DataContainerInterface, fieldIdx: number): boolean {
  const type = (dc.getColumn?.(fieldIdx) as {type?: {bitWidth?: number; isSigned?: boolean}})?.type;
  return type?.bitWidth === 64 && typeof type.isSigned === 'boolean';
}

export function getFieldValueAccessor<
  F extends {
    type?: Field['type'];
    format?: Field['format'];
  }
>(f: F, i: number, dc: DataContainerInterface) {
  if (f.type === ALL_FIELD_TYPES.timestamp) {
    const format = f.format || '';
    // Arrow Time columns store units since midnight; read them as milliseconds.
    // The container keeps the raw units for numeric fields and row edits.
    const timeToMilliseconds = getArrowTimeToMilliseconds(
      (dc.getColumn?.(i) as {type?: unknown} | undefined)?.type
    );
    if (timeToMilliseconds) {
      // The Arrow type, not the field format, defines the unit.
      return (d: {index: number} | any[]) => timeToMilliseconds(readFieldValue(i, dc, d));
    }
    return (d: {index: number} | any[]) => timeToUnixMilli(readFieldValue(i, dc, d), format);
  }
  if (columnContainsBigInts(f) || isInt64ArrowColumn(dc, i)) {
    return (d: {index: number} | any[]) => {
      const value = readFieldValue(i, dc, d);
      return value == null ? value : Number(value);
    };
  }
  return readFieldValue.bind(null, i, dc);
}

export default KeplerTable;
