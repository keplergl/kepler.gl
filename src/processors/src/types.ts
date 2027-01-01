// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/** The file a staged dataset was parsed from, kept so it can be parsed again. */
export type SourceFile = {
  file: File;
  /** Other files of the same drop, such as shapefile sidecars. */
  companionFiles?: File[];
  /** Display name. It differs from `file.name` for a zipped shapefile. */
  fileName?: string;
};

export type FileCacheItem = {
  data: any;
  /** Present when column types can be changed before the dataset is added to the map. */
  columnTypes?: {
    source: SourceFile;
    /** Types found by the first parse, by column name. */
    detected: Record<string, string>;
    /** A few original values of each column, as text. */
    samples: Record<string, string[]>;
    /** Set while the file is parsed again. */
    requestId?: number;
    /** Why the last attempt to change types failed. */
    error?: string;
  };
  /**
   * Cumulative Arrow snapshots replayed after the user confirms Add Data.
   * Kept outside `data` so the final staged dataset remains available for
   * validation and row-count display without being added to the map early.
   */
  progressiveData?: any[];
  info: {
    id?: string;
    label: string;
    format: string;
    type?: string;
  };
  metadata?: {
    source?: string;
    format?: string;
    sourceFormat?: string;
    [key: string]: unknown;
  };
};

export type ValidKeplerGlMap = {
  datasets: unknown;
  config: unknown;
  info: Record<string, string>;
};
