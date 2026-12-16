// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {KMLLoader, type KMLLoaderOptions} from '@loaders.gl/kml';
import {kml} from '@tmcw/togeojson';
import {DOMParser} from '@xmldom/xmldom';

// The converter returns text for every SimpleData value, including numeric fields.
// Look up each value against its referenced local schema before that link is lost.
function getStringFields(doc: Document): string[] {
  const schemas = new Map<string, Set<string>>();
  for (const schema of Array.from(doc.getElementsByTagName('Schema'))) {
    const names = new Set<string>();
    for (const field of Array.from(schema.getElementsByTagName('SimpleField'))) {
      const name = field.getAttribute('name');
      if (name && field.getAttribute('type') === 'string') names.add(name);
    }
    schemas.set(`#${schema.getAttribute('id')}`, names);
  }

  const used = new Set<string>();
  for (const data of Array.from(doc.getElementsByTagName('SchemaData'))) {
    const names = schemas.get(data.getAttribute('schemaUrl') || '');
    if (!names?.size) continue;
    for (const field of Array.from(data.getElementsByTagName('SimpleData'))) {
      const name = field.getAttribute('name');
      if (name && names.has(name)) used.add(name);
    }
  }
  return Array.from(used);
}

function parseTextSync(text: string, options?: KMLLoaderOptions) {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  const {features} = kml(doc);
  const stringFields = getStringFields(doc);
  const shape = options?.kml?.shape ?? KMLLoader.options.kml.shape;
  switch (shape) {
    case 'geojson-table':
      return {shape, type: 'FeatureCollection' as const, features, stringFields};
    case 'object-row-table':
      return {shape, data: features, stringFields};
    default:
      throw new Error(shape);
  }
}

export const KeplerKMLLoader: typeof KMLLoader = {
  ...KMLLoader,
  parseTextSync,
  parse: async (buffer, options) => parseTextSync(new TextDecoder().decode(buffer), options)
};
