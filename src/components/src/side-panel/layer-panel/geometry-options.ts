// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {isGeoArrowPointField} from '@kepler.gl/layers';
import {Field, FieldPair, LayerColumns, SupportedColumnMode} from '@kepler.gl/types';

type ColumnReference = {value: string | null; fieldIdx: number};

/**
 * A way to define the layer geometry: a column mode, or a column group
 * when every mode of the layer has the same groups (e.g. Flow Field).
 */
export type GeometrySource = {
  key: string;
  label: string;
  /** Absent for column groups: they do not change the column mode. */
  columnMode?: string;
  /** Columns replaced by the geometry picker. */
  geometryKeys: string[];
  optionalColumns: string[];
  verifyField?: SupportedColumnMode['verifyField'];
};

export type GeometryOption = {
  id: string;
  label: string;
  /** Column names, when the label does not show them. */
  description?: string;
  /** The label joins several locations, such as the two ends of an arc. */
  isCombined?: boolean;
  fieldType?: string;
  source: GeometrySource;
  /** Columns found in the dataset. Absent when the user has to choose the columns. */
  columns?: Record<string, ColumnReference>;
};

type Candidate = {
  label: string;
  columnNames: string;
  fieldType: string;
  /** Values in the same order as the slot keys. */
  references: (ColumnReference | null)[];
};

type GeometryLayout = {
  type: 'pair' | 'geojson' | 'geoarrow' | 'h3';
  /** One item per geometry end, each with its geometry keys. */
  slots: string[][];
  /** Altitude columns by slot, filled when the dataset pair has an altitude. */
  altitudeKeys?: string[][];
};

const GEOMETRY_LAYOUTS: GeometryLayout[] = [
  {type: 'pair', slots: [['lat', 'lng']], altitudeKeys: [['altitude', 'alt']]},
  {
    type: 'pair',
    slots: [
      ['lat0', 'lng0'],
      ['lat1', 'lng1']
    ],
    altitudeKeys: [['alt0'], ['alt1']]
  },
  {type: 'geojson', slots: [['geojson']]},
  {type: 'geoarrow', slots: [['geoarrow']]},
  {type: 'geoarrow', slots: [['geoarrow0'], ['geoarrow1']]},
  {type: 'h3', slots: [['sourceH3'], ['targetH3']]}
];

// Two-ended layers list every ordered combination, so limit the columns that are combined.
const MAX_LINK_CANDIDATES = 3;

function getGeometryLayout({geometryKeys}: GeometrySource): GeometryLayout | undefined {
  return GEOMETRY_LAYOUTS.find(({slots}) => {
    const keys = slots.flat();
    return keys.length === geometryKeys.length && keys.every(key => geometryKeys.includes(key));
  });
}

/** Whether all modes offer the same groups, so that geometry does not depend on the mode. */
export function hasSharedColumnGroups(modes: SupportedColumnMode[]): boolean {
  const getGroupKeys = ({columnGroups = []}: SupportedColumnMode) =>
    columnGroups.map(({key}) => key).join();
  return (
    modes.length > 1 &&
    (modes[0].columnGroups || []).length > 1 &&
    modes.every(mode => getGroupKeys(mode) === getGroupKeys(modes[0]))
  );
}

export function getGeometrySources(modes: SupportedColumnMode[] | null): GeometrySource[] {
  if (!modes || modes.length < 2) {
    return [];
  }
  if (hasSharedColumnGroups(modes)) {
    // The geometry does not depend on the mode here, so any mode can use its altitude.
    const modeColumns = modes.flatMap(mode => [
      ...(mode.requiredColumns || []),
      ...(mode.optionalColumns || [])
    ]);
    return (modes[0].columnGroups || []).map(({key, label, columns}) => ({
      key,
      label,
      geometryKeys: columns,
      optionalColumns: modeColumns
    }));
  }
  return modes.map(({key, label, requiredColumns = [], optionalColumns = [], verifyField}) => ({
    key,
    label,
    columnMode: key,
    // A column required by every mode is not geometry, e.g. the icon name.
    geometryKeys: requiredColumns.filter(
      column => !modes.every(mode => (mode.requiredColumns || []).includes(column))
    ),
    optionalColumns,
    verifyField
  }));
}

function getCandidates(
  layout: GeometryLayout,
  source: GeometrySource,
  hasGeoArrowSource: boolean,
  fields: Field[],
  fieldPairs: FieldPair[]
): Candidate[] {
  const getName = (fieldIdx: number, name: string) => fields[fieldIdx]?.displayName || name;

  if (layout.type === 'pair') {
    return fieldPairs.map(({defaultName, pair: {lat, lng, altitude}}) => {
      const columnNames = [lat, lng].map(col => getName(col.fieldIdx, col.value)).join(', ');
      return {
        // "point" is the generic name of a pair without a prefix, such as lat and lng.
        label: defaultName && defaultName !== 'point' ? defaultName : columnNames,
        columnNames,
        fieldType: ALL_FIELD_TYPES.point,
        references: [lat, lng, (altitude as ColumnReference | undefined) || null]
      };
    });
  }

  return fields.flatMap((field, fieldIdx) => {
    const isGeoArrowPoint = isGeoArrowPointField(field);
    const isMatch =
      layout.type === 'geoarrow'
        ? isGeoArrowPoint
        : layout.type === 'h3'
        ? field.type === ALL_FIELD_TYPES.h3
        : field.type === ALL_FIELD_TYPES.geojson ||
          // The dedicated mode reads GeoArrow points without parsing them.
          (field.type === ALL_FIELD_TYPES.geoarrow && !(isGeoArrowPoint && hasGeoArrowSource));
    if (!isMatch || (source.verifyField && !source.verifyField(field))) {
      return [];
    }
    const label = getName(fieldIdx, field.name);
    return [
      {
        label,
        columnNames: label,
        fieldType: field.type,
        references: [{value: field.name, fieldIdx}]
      }
    ];
  });
}

function toDatasetOption(
  source: GeometrySource,
  layout: GeometryLayout,
  candidates: Candidate[]
): GeometryOption {
  const columns: Record<string, ColumnReference> = {};
  candidates.forEach(({references}, slotIdx) => {
    const geometryKeys = layout.slots[slotIdx];
    geometryKeys.forEach((key, i) => {
      columns[key] = references[i] as ColumnReference;
    });
    const altitudeKey = layout.altitudeKeys?.[slotIdx].find(key =>
      source.optionalColumns.includes(key)
    );
    if (altitudeKey) {
      columns[altitudeKey] = references[geometryKeys.length] || {value: null, fieldIdx: -1};
    }
  });
  const label = candidates.map(candidate => candidate.label).join(' → ');
  const description = candidates.map(candidate => candidate.columnNames).join(' → ');
  return {
    id: `${source.key}:${source.geometryKeys.map(key => columns[key].fieldIdx).join()}`,
    label,
    ...(description === label ? {} : {description}),
    isCombined: candidates.length > 1,
    fieldType: candidates[0].fieldType,
    source,
    columns
  };
}

/**
 * List the geometry a layer can use: columns found in the dataset, then the sources
 * whose columns the user can choose.
 */
export function getGeometryOptions(
  sources: GeometrySource[],
  fields: Field[] = [],
  fieldPairs: FieldPair[] = []
): {datasetOptions: GeometryOption[]; manualOptions: GeometryOption[]} {
  const datasetOptions: GeometryOption[] = [];
  const manualOptions: GeometryOption[] = [];
  const hasGeoArrowSource = sources.some(({geometryKeys}) => geometryKeys.includes('geoarrow'));

  sources.forEach(source => {
    const layout = getGeometryLayout(source);
    const candidates = layout
      ? getCandidates(layout, source, hasGeoArrowSource, fields, fieldPairs)
      : [];
    if (layout?.slots.length === 1) {
      candidates.forEach(candidate => {
        datasetOptions.push(toDatasetOption(source, layout, [candidate]));
      });
    } else if (layout) {
      const linked = candidates.slice(0, MAX_LINK_CANDIDATES);
      linked.forEach(start => {
        linked.forEach(end => {
          if (start !== end) {
            datasetOptions.push(toDatasetOption(source, layout, [start, end]));
          }
        });
      });
    }

    // GeoArrow columns are always recognized, so choosing one by hand only helps
    // when some of their combinations are not listed.
    if (
      layout?.type !== 'geoarrow' ||
      (layout.slots.length > 1 && candidates.length > MAX_LINK_CANDIDATES)
    ) {
      manualOptions.push(getManualOption(source));
    }
  });

  return {datasetOptions, manualOptions};
}

function getManualOption(source: GeometrySource): GeometryOption {
  return {id: `manual:${source.key}`, label: source.label, source};
}

/**
 * Find the option that describes the current columns.
 * @param manualKey the source whose columns the user is choosing
 * @returns null when the geometry is not set and the dataset has some to offer
 */
export function getSelectedGeometryOption(
  sources: GeometrySource[],
  datasetOptions: GeometryOption[],
  columns: LayerColumns,
  columnMode?: string,
  manualKey?: string | null
): GeometryOption | null {
  const hasValue = (source: GeometrySource) =>
    source.geometryKeys.some(key => Boolean(columns[key]?.value));
  const manualSource = sources.find(
    source => source.key === manualKey && (!source.columnMode || source.columnMode === columnMode)
  );
  if (manualSource) {
    return getManualOption(manualSource);
  }

  const activeSource =
    sources.find(source =>
      source.columnMode ? source.columnMode === columnMode : hasValue(source)
    ) || sources[0];
  const datasetOption = datasetOptions.find(
    option =>
      option.source === activeSource &&
      activeSource.geometryKeys.every(key => option.columns?.[key]?.value === columns[key]?.value)
  );
  if (datasetOption) {
    return datasetOption;
  }
  return hasValue(activeSource) || !datasetOptions.length || !getGeometryLayout(activeSource)
    ? getManualOption(activeSource)
    : null;
}

/** Whether an altitude column came with the coordinates that are set now. */
function isAltitudeOfCurrentPair(
  altitudeKey: string,
  layout: GeometryLayout | undefined,
  columns: LayerColumns,
  fieldPairs: FieldPair[]
): boolean {
  const slotIdx = (layout?.altitudeKeys || []).findIndex(keys => keys.includes(altitudeKey));
  if (!layout || slotIdx < 0) {
    return false;
  }
  const [latKey, lngKey] = layout.slots[slotIdx];
  return fieldPairs.some(
    ({pair}) =>
      pair.lat.value === columns[latKey]?.value &&
      pair.lng.value === columns[lngKey]?.value &&
      (pair.altitude as ColumnReference | undefined)?.value === columns[altitudeKey]?.value
  );
}

/** Set the columns of a dataset option, and keep the ones it does not describe. */
export function assignGeometryColumns(
  option: GeometryOption,
  sources: GeometrySource[],
  columns: LayerColumns,
  fieldPairs: FieldPair[] = []
): LayerColumns {
  const updated = {...columns};
  const {source} = option;
  const layout = getGeometryLayout(source);

  Object.entries(option.columns || {}).forEach(([key, reference]) => {
    // Without a new altitude, keep the one the user chose but not the one of the replaced pair.
    if (reference.value || isAltitudeOfCurrentPair(key, layout, columns, fieldPairs)) {
      updated[key] = {...columns[key], ...reference};
    }
  });

  if (!source.columnMode) {
    // Layers read the first group that has values.
    sources
      .filter(other => other !== source)
      .flatMap(other => other.geometryKeys)
      .filter(key => columns[key]?.value && !source.geometryKeys.includes(key))
      .forEach(key => {
        updated[key] = {...columns[key], value: null, fieldIdx: -1};
      });
  }
  return updated;
}
