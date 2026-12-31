// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

export type ZarrRuntime = {
  DeckZarrLayer: typeof import('@developmentseed/deck.gl-zarr')['ZarrLayer'];
  DeckZarrSource: typeof import('@developmentseed/deck.gl-zarr')['ZarrSource'];
  get: typeof import('zarrita')['get'];
};

let runtimePromise: Promise<ZarrRuntime> | undefined;

export function loadZarrRuntime(): Promise<ZarrRuntime> {
  return (runtimePromise ??= Promise.all([
    import('@developmentseed/deck.gl-zarr'),
    import('zarrita')
  ])
    .then(([{ZarrLayer: DeckZarrLayer, ZarrSource: DeckZarrSource}, {get}]) => ({
      DeckZarrLayer,
      DeckZarrSource,
      get
    }))
    .catch(error => {
      runtimePromise = undefined;
      throw error;
    }));
}
