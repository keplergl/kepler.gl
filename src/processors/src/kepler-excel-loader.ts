// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LoaderOptions, LoaderWithParser} from '@loaders.gl/loader-utils';
import type {ObjectRowTable} from '@loaders.gl/schema';

const version = '__PACKAGE_VERSION__';

type ExcelOptions = LoaderOptions & {excel?: {sheet?: string; workerUrl?: string; shape?: string}};

export const KeplerExcelLoader: LoaderWithParser<ObjectRowTable, never, ExcelOptions> = {
  id: 'excel',
  name: 'Excel',
  module: 'processors',
  version,
  category: 'table',
  binary: true,
  worker: true,
  extensions: ['xlsx', 'xls', 'xlsm', 'xlsb'],
  mimeTypes: [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.ms-excel.sheet.macroenabled.12',
    'application/vnd.ms-excel.sheet.binary.macroenabled.12'
  ],
  options: {
    excel: {
      shape: 'object-row-table',
      sheet: undefined,
      workerUrl: `https://unpkg.com/@kepler.gl/processors@${version}/dist/excel-worker.js`
    }
  },
  async parse(buffer, options) {
    const {parseExcel} = await import('./parse-excel');
    return parseExcel(buffer, options?.excel?.sheet);
  }
};
