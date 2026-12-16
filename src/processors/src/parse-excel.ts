// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {read, set_cptable, utils} from 'xlsx';
import * as codepages from 'xlsx/dist/cpexcel';
import type {ObjectRowTable} from '@loaders.gl/schema';

// The ESM build of SheetJS leaves legacy BIFF code pages to the application.
set_cptable(codepages);

function isCalendarFormat(format: string): boolean {
  // Keep elapsed-time tokens such as [h] so their minutes cannot look like a month.
  // A space also distinguishes a literal-only section from an empty (hidden) one.
  const tokens = format.replace(/"[^"]*"|[\\_*].|\[(?![hms]+\])[^\]]*\]/gi, ' ');
  const sections = tokens.replace(/;\s*@\s*$/, '').split(';').slice(0, 3).filter(Boolean);
  return (
    sections.length > 0 &&
    sections.every(section => /[dy]|m{3}/i.test(section) || /^m{1,2}$/i.test(section.trim()))
  );
}

const DAY_MS = 86_400_000;
const EPOCH_1900 = Date.UTC(1899, 11, 31);
const EPOCH_1904 = Date.UTC(1904, 0, 1);
const END_OF_EXCEL_DATES = Date.UTC(10000, 0, 1);

function excelDateToIso(serial: number, date1904: boolean): string | undefined {
  const day = Math.floor(serial);
  // In the 1900 system, day 1 is January 1 and day 60 is the fictitious February 29.
  if (day < (date1904 ? 0 : 1) || (!date1904 && day === 60)) return undefined;
  const elapsedDays = !date1904 && day > 60 ? day - 1 : day;
  const millis = Math.round((serial - day) * DAY_MS);
  const timestamp = (date1904 ? EPOCH_1904 : EPOCH_1900) + elapsedDays * DAY_MS + millis;
  return timestamp < END_OF_EXCEL_DATES ? new Date(timestamp).toISOString() : undefined;
}

export function parseExcel(buffer: ArrayBuffer, sheet?: string): ObjectRowTable {
  const workbook = read(buffer, {type: 'array', dense: true, cellNF: true});
  const name = sheet && workbook.SheetNames.includes(sheet) ? sheet : workbook.SheetNames[0];
  const worksheet = workbook.Sheets[name];
  if (!worksheet?.['!ref']) return {shape: 'object-row-table', data: []};

  const rows = worksheet['!data']?.slice(utils.decode_range(worksheet['!ref']).s.r + 1) ?? [];
  const keepRaw = new Set<number>();
  const date1904 = workbook.Workbook?.WBProps?.date1904 ?? false;
  rows.forEach(row =>
    row.forEach((cell, col) => {
      if (cell.v == null || keepRaw.has(col)) return;
      const iso =
        cell.t === 'n' &&
        typeof cell.v === 'number' &&
        cell.w !== '' &&
        isCalendarFormat(String(cell.z ?? ''))
          ? excelDateToIso(cell.v, date1904)
          : undefined;
      // Stage the ISO text and keep the raw value until the entire column has been checked.
      if (iso === undefined) keepRaw.add(col);
      else cell.w = iso;
    })
  );
  rows.forEach(row =>
    row.forEach((cell, col) => {
      // sheet_to_json otherwise interprets any numeric cell carrying a time format as a Date.
      cell.z = undefined;
      if (keepRaw.has(col) || typeof cell.v !== 'number') return;
      cell.t = 's';
      cell.v = cell.w;
    })
  );
  return {shape: 'object-row-table', data: utils.sheet_to_json(worksheet)};
}
