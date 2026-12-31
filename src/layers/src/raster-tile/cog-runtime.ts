// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {UpdateParameters} from '@deck.gl/core';
import type {COGLayerProps, COGSource} from '@developmentseed/deck.gl-geotiff';
import type {DecoderPool} from '@developmentseed/geotiff';
import {destroyRasterTextures} from '@kepler.gl/deckgl-layers';

import type {DirectCOGTileData} from './direct-cog';

export type DirectCOGLayerProps = COGLayerProps<DirectCOGTileData>;

export type COGRuntime = {
  COGSource: typeof COGSource;
  DirectCOGLayer: new (props: DirectCOGLayerProps & {id: string; [key: string]: unknown}) => any;
  decoderPool: DecoderPool;
};

let runtimePromise: Promise<COGRuntime> | undefined;

/** Load the ESM-only COG renderer on first use. */
export function loadCOGRuntime(): Promise<COGRuntime> {
  return (runtimePromise ??= Promise.all([
    import('@developmentseed/deck.gl-geotiff'),
    import('@developmentseed/geotiff')
  ])
    .then(([library, {DecoderPool: Pool}]) => {
      /**
       * Destroys the band textures of its tiles. deck.gl reports tiles that leave the cache, but not
       * those dropped with a whole tileset, which happens when the bands change or the layer is removed.
       */
      class DirectCOGLayer extends library.COGLayer<DirectCOGTileData> {
        static layerName = 'DirectCOGLayer';

        private getLiveTiles(): Set<DirectCOGTileData> {
          const state = this.state as {liveTiles?: Set<DirectCOGTileData>};
          return (state.liveTiles ??= new Set());
        }

        private releaseTiles() {
          const tiles = this.getLiveTiles();
          tiles.forEach(tile => destroyRasterTextures(tile.textures));
          tiles.clear();
        }

        _getTileDataCallback() {
          const getTileData = super._getTileDataCallback();
          if (!getTileData) {
            return undefined;
          }
          return async (...args: Parameters<typeof getTileData>) => {
            const data = await getTileData(...args);
            if (data) {
              this.getLiveTiles().add(data);
            }
            return data;
          };
        }

        _onTileUnloadCallback(): COGLayerProps<DirectCOGTileData>['onTileUnload'] {
          return tile => {
            const data = tile.content as DirectCOGTileData | null;
            if (data) {
              destroyRasterTextures(data.textures);
              this.getLiveTiles().delete(data);
            }
          };
        }

        _refetchTiles() {
          this.releaseTiles();
          super._refetchTiles();
        }

        updateState(params: UpdateParameters<this>) {
          const {source} = params.oldProps;
          if (source && source !== params.props.source) {
            this.releaseTiles();
          }
          super.updateState(params);
        }

        finalizeState(context: any) {
          this.releaseTiles();
          super.finalizeState(context);
        }
      }

      return {
        COGSource: library.COGSource,
        DirectCOGLayer: DirectCOGLayer as unknown as COGRuntime['DirectCOGLayer'],
        // The library's own pool starts a worker from `import.meta.url`, which script bundles
        // do not support. Without a worker factory, tiles are decoded on the main thread.
        decoderPool: new Pool()
      };
    })
    .catch(error => {
      runtimePromise = undefined;
      throw error;
    }));
}
