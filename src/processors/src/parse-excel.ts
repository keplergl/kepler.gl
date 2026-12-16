// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {read, set_cptable, SSF, utils} from 'xlsx';
import * as codepages from 'xlsx/dist/cpexcel';
import type {ObjectRowTable} from '@loaders.gl/schema';

// The ESM build of SheetJS leaves legacy BIFF code pages to the application.
set_cptable(codepages);

function isCalendarFormat(format: string): boolean {
  // Ignore literals, locale codes and the optional text section. Every numeric
  // section must contain a calendar day, year or month name.
  const tokens = format.replace(/"[^"]*"|[\\_*].|\[[^\]]*\]/g, '').replace(/;@$/, '');
  return tokens.split(';').every(section => /[dy]|m{3}/i.test(section));
}

export function parseExcel(buffer: ArrayBuffer, sheet?: string): ObjectRowTable {
  const workbook = read(buffer, {type: 'array', dense: true, cellNF: true});
  const name = sheet && workbook.SheetNames.includes(sheet) ? sheet : workbook.SheetNames[0];
  const worksheet = workbook.Sheets[name];
  if (!worksheet?.['!ref']) return {shape: 'object-row-table', data: []};

  const rows = worksheet['!data']?.slice(utils.decode_range(worksheet['!ref']).s.r + 1) ?? [];
  const keepRaw = new Set<number>();
  rows.forEach(row =>
    row.forEach((cell, col) => {
      if (cell.v == null || keepRaw.has(col)) return;
      if (cell.t !== 'n' || !isCalendarFormat(String(cell.z ?? ''))) keepRaw.add(col);
    })
  );
  rows.forEach(row =>
    row.forEach((cell, col) => {
      // sheet_to_json otherwise interprets any numeric cell carrying a time format as a Date.
      cell.z = undefined;
      if (keepRaw.has(col) || typeof cell.v !== 'number') return;
      const iso = SSF.format('yyyy-mm-dd"T"hh:mm:ss.000"Z"', cell.v, workbook.Workbook?.WBProps);
      if (iso) {
        cell.t = 's';
        cell.v = iso;
      }
    })
  );
  return {shape: 'object-row-table', data: utils.sheet_to_json(worksheet)};
}
