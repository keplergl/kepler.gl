// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {WMSCapabilities} from '@loaders.gl/wms';

import type {ZarrDatasetMetadata} from '@kepler.gl/constants';
import type {VectorTileMetadata, ZarrMetadataProgress} from '@kepler.gl/table';
import type {StacTypes} from '@kepler.gl/types';

/** Image types the Bitmap form accepts. */
export const BITMAP_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/tiff'
];

export const isBitmapImageFile = (file: File): boolean => BITMAP_IMAGE_TYPES.includes(file.type);

export type DatasetCreationAttributes = {
  name: string;
  type: string;
  metadata: Record<string, any>;
};

export type MetaResponse = {
  metadata?:
    | VectorTileMetadata
    | StacTypes.CompleteSTACObject
    | WMSCapabilities
    | ZarrDatasetMetadata
    | Record<string, unknown>
    | null;
  dataset?: DatasetCreationAttributes | null;
  loading?: boolean;
  progress?: ZarrMetadataProgress | null;
  /** Prevents the tileset from being added. */
  error?: Error | null;
  /** Shown to the user, but the tileset can still be added. */
  warning?: Error | null;
};
