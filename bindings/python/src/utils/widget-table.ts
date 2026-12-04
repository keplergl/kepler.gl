// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {KeplerTable} from '@kepler.gl/table';
import type {ProtoDataset} from '@kepler.gl/types';
import {initApplicationConfig, validateInputData} from '@kepler.gl/utils';

// Only the widget's IPC decoder sets this marker. User-imported files and
// other widget formats still use the standard table validator.
export const arrowTemporalColumns = Symbol('arrowTemporalColumns');

type WidgetData = ProtoDataset['data'] & {[arrowTemporalColumns]?: boolean[]};

function validateWidgetData(data: WidgetData) {
  const temporal = data?.[arrowTemporalColumns];
  if (!temporal) return validateInputData(data);

  // The decoder emits clock and duration strings. Validate the other columns
  // normally (including H3 detection), then apply the known Arrow field types.
  // Inferring clocks from a sample would lose all-null or mixed-precision times.
  const fields = data.fields.map((field, i) =>
    temporal[i] ? {...field, type: 'string', analyzerType: 'STRING', format: ''} : field
  );
  const validated = validateInputData({...data, fields});
  if (validated) {
    validated.fields = validated.fields.map((field, i) =>
      temporal[i] ? {...field, ...data.fields[i]} : field
    );
  }
  return validated;
}

class WidgetTable extends KeplerTable {
  static getInputDataValidator() {
    return validateWidgetData;
  }
}

export function configureWidgetTable() {
  initApplicationConfig({table: WidgetTable});
}
