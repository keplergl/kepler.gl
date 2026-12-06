// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {read, utils} from 'xlsx';
import type {ObjectRowTable} from '@loaders.gl/schema';

export function parseExcel(buffer: ArrayBuffer, sheet?: string): ObjectRowTable {
  const workbook = read(buffer, {type: 'array'});
  const name = sheet && workbook.SheetNames.includes(sheet) ? sheet : workbook.SheetNames[0];
  return {
    shape: 'object-row-table',
    data: name === undefined ? [] : utils.sheet_to_json(workbook.Sheets[name])
  };
}
