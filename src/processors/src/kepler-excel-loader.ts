// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LoaderOptions, LoaderWithParser} from '@loaders.gl/loader-utils';
import type {ObjectRowTable} from '@loaders.gl/schema';

type ExcelOptions = LoaderOptions & {excel?: {sheet?: string; workerUrl?: string; shape?: string}};

// @loaders.gl/excel 4.4.5 pulls in the vulnerable xlsx@0.18.5 (keplergl/kepler.gl#4685).
// This loader and its worker use a patched SheetJS release. Switch back to @loaders.gl/excel
// and remove the local worker build once loaders.gl ships a release that fixes the dependency.
export const KeplerExcelLoader: LoaderWithParser<ObjectRowTable, never, ExcelOptions> = {
  id: 'excel',
  name: 'Excel',
  module: 'processors',
  version: '__PACKAGE_VERSION__',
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
      sheet: undefined
    }
  },
  async parse(buffer, options) {
    const {parseExcel} = await import('./parse-excel');
    return parseExcel(buffer, options?.excel?.sheet);
  }
};
