// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {read, set_cptable, utils} from 'xlsx';
import * as codepages from 'xlsx/dist/cpexcel';
import type {ObjectRowTable} from '@loaders.gl/schema';

// The ESM build of SheetJS leaves legacy BIFF code pages to the application.
set_cptable(codepages);

export function parseExcel(buffer: ArrayBuffer, sheet?: string): ObjectRowTable {
  const workbook = read(buffer, {type: 'array'});
  const name = sheet && workbook.SheetNames.includes(sheet) ? sheet : workbook.SheetNames[0];
  return {
    shape: 'object-row-table',
    data: name === undefined ? [] : utils.sheet_to_json(workbook.Sheets[name])
  };
}
