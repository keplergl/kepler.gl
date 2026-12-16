// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {isBlob} from 'es-toolkit';
import {DatasetType, PMTilesType} from '@kepler.gl/constants';

export type LocalPMTilesMetadata = {
  size?: number;
  pmtilesType?: PMTilesType;
  localPMTilesFile?: Blob;
  tilesetDataUrl?: string;
  tilesetMetadataUrl?: string;
  metadataUrl?: string;
};

export function getLocalPMTilesFileStatus({
  type,
  metadata
}: {
  type?: string;
  metadata?: LocalPMTilesMetadata;
}): 'attached' | 'missing' | undefined {
  if (type !== DatasetType.VECTOR_TILE && type !== DatasetType.RASTER_TILE) return;
  if (isBlob(metadata?.localPMTilesFile)) return 'attached';

  // Saved local archives retain their size and tile type after the File is omitted.
  if (typeof metadata?.size !== 'number') return;
  const isLocal =
    type === DatasetType.VECTOR_TILE
      ? metadata.pmtilesType === PMTilesType.MVT &&
        !metadata.tilesetDataUrl &&
        !metadata.tilesetMetadataUrl
      : metadata.pmtilesType === PMTilesType.RASTER && !metadata.metadataUrl;
  return isLocal ? 'missing' : undefined;
}
