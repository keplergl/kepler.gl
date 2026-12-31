// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Keep ESM-only dependencies out of the package's synchronous CommonJS entry.
let runtimePromise:
  | Promise<{
      geotiff: typeof import('@developmentseed/geotiff');
      proj: typeof import('@developmentseed/proj');
    }>
  | undefined;

export function loadCOGRuntime() {
  return (runtimePromise ??= Promise.all([
    import('@developmentseed/geotiff'),
    import('@developmentseed/proj')
  ])
    .then(([geotiff, proj]) => ({geotiff, proj}))
    .catch(error => {
      runtimePromise = undefined;
      throw error;
    }));
}
