// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {AnnotationKind} from '@kepler.gl/constants';

import {makePresentation} from './presentation';

describe('makePresentation', () => {
  test.each([
    ['Minimal', 2],
    ['Editorial', 6],
    ['Dashboard', 4],
    ['Cinematic', 3]
  ] as const)('builds editable %s annotations', (template, count) => {
    const items = makePresentation(template, 'Map title');
    expect(items).toHaveLength(count);
    for (const item of items) {
      expect(item).toMatchObject({
        kind: AnnotationKind.TEXT,
        viewport: {anchor: expect.any(String)},
        editorState: {root: {type: 'root'}}
      });
    }
  });

  test('binds dashboard readouts to the dataset and duration', () => {
    const readouts = makePresentation('Dashboard', 'Map title', 'first', 10000).map(
      item => item.readout
    );
    expect(readouts).toContainEqual({type: 'count', dataId: 'first'});
    expect(readouts).toContainEqual({type: 'progress', durationMs: 10000});
  });
});
