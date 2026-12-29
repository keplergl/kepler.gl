// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {addDataToMap} from '@kepler.gl/actions';
import type {ProtoDataset} from '@kepler.gl/types';
import type {KeplerContext} from './types';

/**
 * Add a remote dataset without layers, and resolve once it is in the map state so that an
 * immediate map.add-layer call can use it. Rejects when the dataset could not be created.
 */
export async function registerRemoteDataset(
  ctx: KeplerContext,
  dataset: ProtoDataset & {info: {id: string}},
  {signal, source}: {signal?: AbortSignal; /** Names the import in errors. */ source: string}
): Promise<void> {
  const checkCancelled = () => {
    if (signal?.aborted) throw new Error(`${source} import cancelled.`);
  };
  await new Promise<void>((resolve, reject) => {
    const onAbort = () =>
      reject(new Error(`${source} import cancelled; pending table creation may still complete.`));
    const finish = () => {
      try {
        checkCancelled();
        if (!ctx.getVisState().datasets[dataset.info.id]) {
          throw new Error(
            'Dataset registration failed. The host must return the task middleware completion promise from dispatch.'
          );
        }
        resolve();
      } catch (error) {
        reject(error);
      }
    };
    signal?.addEventListener('abort', onAbort, {once: true});
    // The task middleware resolves only after its reducer continuations commit.
    // Check the dataset too: table-creation failures become error notifications.
    Promise.resolve()
      .then(() => {
        checkCancelled();
        return ctx.dispatch(
          addDataToMap({
            datasets: [dataset],
            options: {autoCreateLayers: false, centerMap: false}
          })
        );
      })
      .then(finish, reject)
      .finally(() => signal?.removeEventListener('abort', onAbort));
  });
}
