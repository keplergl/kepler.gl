// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {z} from 'zod';
import {DONUT_COLORS, getDonutCategories} from '@kepler.gl/layers';
import type KeplerTable from '@kepler.gl/table';

const channel = z.number().int().min(0).max(255);

export const donutOptions = z
  .object({
    categories: z
      .array(
        z
          .object({
            field: z.string().min(1).describe('Numeric field summed for this segment.'),
            label: z.string().optional().describe('Legend label; defaults to the field name.'),
            color: z.tuple([channel, channel, channel]).optional().describe('Segment RGB color.')
          })
          .strict()
      )
      .min(1)
      .max(DONUT_COLORS.length)
      .describe('Ordered donut segments, one numeric field each.')
  })
  .strict();

/** Validate segments against the dataset and return the layer's native composition setting. */
export function buildDonutComposition(dataset: KeplerTable, input: unknown) {
  if (input === undefined) {
    throw new Error(
      `A donut layer requires donut.categories: 1 to ${DONUT_COLORS.length} numeric fields.`
    );
  }
  const {categories} = donutOptions.parse(input);
  if (new Set(categories.map(category => category.field)).size !== categories.length) {
    throw new Error('Each donut category must use a different field.');
  }
  for (const {field: name} of categories) {
    const field = dataset.fields.find(item => item.name === name);
    if (!field || !['integer', 'real'].includes(field.type)) {
      throw new Error(`Donut category "${name}" must name a numeric field in this dataset.`);
    }
  }
  // Like the layer panel, never default to a color another segment already uses.
  const chosen = categories.map(({color}) => String(color));
  const unused = DONUT_COLORS.filter(color => !chosen.includes(String(color)));
  return {
    categories: getDonutCategories({
      categories: categories.map(category => ({
        ...category,
        color: category.color ?? unused.shift()
      }))
    })
  };
}
