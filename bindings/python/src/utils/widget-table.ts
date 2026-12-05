// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {KeplerTable} from '@kepler.gl/table';
import type {ProtoDataset} from '@kepler.gl/types';
import {initApplicationConfig, validateInputData} from '@kepler.gl/utils';

// Columns whose types the widget knows from the pandas or Arrow schema.
export const widgetTypedColumns = Symbol('widgetTypedColumns');

type WidgetData = ProtoDataset['data'] & {[widgetTypedColumns]?: boolean[]};

function validateWidgetData(data: WidgetData) {
  const typed = data?.[widgetTypedColumns];
  if (!typed) return validateInputData(data);

  // Arrow already supplies the clock or epoch format. Let the validator infer
  // the remaining columns without guessing a timestamp unit from sample values.
  const fields = data.fields.map((field, i) =>
    typed[i] && field.type === 'timestamp'
      ? {...field, type: 'string', analyzerType: 'STRING', format: ''}
      : field
  );
  const validated = validateInputData({...data, fields});
  if (validated) {
    // H3 or timestamp validation can re-infer the whole table from its values.
    validated.fields = validated.fields.map((field, i) => {
      if (!typed[i]) return field;
      const {type, analyzerType, format} = data.fields[i];
      return {...field, type, analyzerType, format};
    });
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
