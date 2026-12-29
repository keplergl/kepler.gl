// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {formatFileSize} from './file-upload';
import {formatBytes} from '../../modals/tilesets-modals/zarr-metadata-progress';

describe('formatFileSize', () => {
  test('shows a whole number of bytes for a fraction of a small file', () => {
    // the progress label passes percent * size
    expect(formatFileSize(0.4567 * 812)).toBe('371 B');
    expect(formatFileSize(0.2 * 7)).toBe('1 B');
  });

  test('picks the unit after rounding', () => {
    expect(formatFileSize(1023)).toBe('1023 B');
    expect(formatFileSize(1024)).toBe('1.0 KB');
    expect(formatFileSize(1048524)).toBe('1023.9 KB');
    expect(formatFileSize(1048525)).toBe('1.0 MB');
    expect(formatFileSize(1048575)).toBe('1.0 MB');
    expect(formatFileSize(1048576)).toBe('1.0 MB');
  });

  test('returns an empty string for a missing size', () => {
    expect(formatFileSize(undefined)).toBe('');
    expect(formatFileSize(NaN)).toBe('');
  });
});

describe('zarr metadata formatBytes', () => {
  test('picks the unit after rounding', () => {
    expect(formatBytes(999)).toBe('999 B');
    expect(formatBytes(999949)).toBe('999.9 kB');
    expect(formatBytes(999950)).toBe('1.0 MB');
    expect(formatBytes(999999)).toBe('1.0 MB');
    expect(formatBytes(1_500_000)).toBe('1.5 MB');
  });
});
