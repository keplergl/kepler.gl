// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DuckDBWasmAdapter, keplerGlDuckDBPlugin, KeplerGlDuckDbTable} from '@kepler.gl/duckdb';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';

const DUCKDB_PARAM = 'duckdb';

/**
 * Mode requested by the page URL: `?duckdb=true` or `?duckdb=false`.
 * @returns {boolean | null} null when the URL does not choose a mode
 */
function getDuckDbParam() {
  const search = typeof window === 'undefined' ? '' : window.location?.search;
  const value = new URLSearchParams(search || '').get(DUCKDB_PARAM);
  return value === 'true' || value === 'false' ? value === 'true' : null;
}

/** @returns {boolean} */
export function isDuckDbEnabled() {
  return (getApplicationConfig().plugins || []).some(plugin => plugin.name === 'duckdb');
}

/**
 * Store datasets in DuckDB when the page URL or, without a URL choice, the runtime config asks
 * for it. Must run before the store is created. The mode cannot change after that, because
 * loaded datasets belong to the table class that created them.
 * @param {boolean} [enabledByConfig] `duckdb` from `/config.json`
 */
export function applyDuckDbMode(enabledByConfig = false) {
  const enabled = getDuckDbParam() ?? enabledByConfig === true;
  if (!enabled) {
    return;
  }

  initApplicationConfig({
    // A new adapter starts downloading DuckDB right away, so create it once and only when needed.
    ...(isDuckDbEnabled()
      ? {}
      : {
          plugins: [...(getApplicationConfig().plugins || []), keplerGlDuckDBPlugin],
          table: KeplerGlDuckDbTable,
          database: new DuckDBWasmAdapter({config: {query: {castBigIntToDouble: true}}})
        }),
    // Dataset creation in DuckDB must finish before the next Arrow batch.
    useArrowProgressiveLoading: false
  });
}

/**
 * Keep the mode chosen in the page URL when the app navigates to another map, so that
 * reloading the page stays in the same mode.
 * @param {string} url
 */
export function keepDuckDbParam(url) {
  const requested = getDuckDbParam();
  if (!url || requested === null) {
    return url;
  }
  return `${url}${url.includes('?') ? '&' : '?'}${DUCKDB_PARAM}=${requested}`;
}
