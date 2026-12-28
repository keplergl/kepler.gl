// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {CUSTOM_SCENEGRAPH_MODEL_ID, SCENEGRAPH_LAYER_MODELS} from '@kepler.gl/constants';
import type {ScenegraphModel} from '@kepler.gl/constants';
import type {ScenegraphModelMapEntry} from '@kepler.gl/types';

/**
 * Models a field can add to one 3D layer. Each one is a separate download and draw call, and
 * deck.gl can pick from at most 255 layers on the whole map.
 */
export const MAX_SCENEGRAPH_MODELS = 50;

const GALLERY_MODELS = SCENEGRAPH_LAYER_MODELS.filter(({id}) => id !== CUSTOM_SCENEGRAPH_MODEL_ID);
const CUSTOM_MODEL = SCENEGRAPH_LAYER_MODELS.find(
  ({id}) => id === CUSTOM_SCENEGRAPH_MODEL_ID
) as ScenegraphModel;

const GALLERY_MODELS_BY_NAME = new Map(
  GALLERY_MODELS.flatMap(model =>
    [model.id, model.label].map((name): [string, ScenegraphModel] => [name.toLowerCase(), model])
  )
);

/** Arrow integer columns can return bigint, while saved assignments hold numbers. */
function normalizeValue(value: unknown): unknown {
  return typeof value === 'bigint' ? Number(value) : value;
}

function isWebUrl(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Model named by a field value: a gallery model's id or label, or an http(s) URL. */
function getModelFromValue(value: unknown): ScenegraphModel | null {
  if (typeof value !== 'string') {
    return null;
  }
  const name = value.trim();
  const galleryModel = GALLERY_MODELS_BY_NAME.get(name.toLowerCase());
  if (galleryModel) {
    return galleryModel;
  }
  return isWebUrl(name) ? {...CUSTOM_MODEL, url: name} : null;
}

/** Model of an assignment, or null while its custom URL is empty or its model is unknown. */
function getModelFromEntry({
  model: id,
  url,
  scale,
  angles
}: ScenegraphModelMapEntry): ScenegraphModel | null {
  const model =
    id === CUSTOM_SCENEGRAPH_MODEL_ID
      ? {...CUSTOM_MODEL, url: url?.trim() || null}
      : GALLERY_MODELS.find(galleryModel => galleryModel.id === id);
  if (!model?.url) {
    return null;
  }
  return {
    ...model,
    scale: model.scale * (Number.isFinite(scale) && (scale as number) > 0 ? (scale as number) : 1),
    angles: model.angles.map((angle, i) => angle + (angles?.[i] || 0)) as [number, number, number]
  };
}

/** Two values share instances only when nothing about their models differs. */
function getModelKey({url, scale, angles}: ScenegraphModel): string {
  return [url, scale, ...angles].join('|');
}

export type ScenegraphValueModels = {
  /** Model of each field value. Values absent from the map use the layer's own model. */
  modelByValue: Map<unknown, string>;
  /** Models by key, without the layer's own model. */
  models: Map<string, ScenegraphModel>;
  /** Whether any row uses the layer's own model. */
  usesBaseModel: boolean;
  /** Models asked for by the field, before the limit. */
  modelCount: number;
  /** Keys of models that could not be loaded, with null for the layer's own model. */
  failed: Set<string | null>;
};

/**
 * Pick a model for every field value: its assignment first, then a model named by the value
 * itself. Other values, and the least used models past the limit, use the layer's own model.
 */
export function getScenegraphValueModels(
  valueCounts: Map<unknown, number>,
  modelMap: ScenegraphModelMapEntry[],
  baseModel: ScenegraphModel,
  limit = MAX_SCENEGRAPH_MODELS
): ScenegraphValueModels {
  const assigned = new Map<unknown, ScenegraphModel>();
  for (const entry of modelMap) {
    const model = getModelFromEntry(entry);
    if (model) {
      entry.values.forEach(value => assigned.set(normalizeValue(value), model));
    }
  }

  const baseKey = getModelKey(baseModel);
  const candidates = new Map<string, {model: ScenegraphModel; rows: number; values: unknown[]}>();
  let usesBaseModel = false;
  valueCounts.forEach((rows, value) => {
    const model = assigned.get(normalizeValue(value)) ?? getModelFromValue(value);
    const key = model && getModelKey(model);
    if (!model || !key || key === baseKey) {
      usesBaseModel = true;
      return;
    }
    const candidate = candidates.get(key) ?? {model, rows: 0, values: []};
    candidate.rows += rows;
    candidate.values.push(value);
    candidates.set(key, candidate);
  });

  const modelByValue = new Map<unknown, string>();
  const models = new Map<string, ScenegraphModel>();
  Array.from(candidates)
    .sort(([, a], [, b]) => b.rows - a.rows)
    .slice(0, limit)
    .forEach(([key, {model, values}]) => {
      models.set(key, model);
      values.forEach(value => modelByValue.set(value, key));
    });

  return {
    modelByValue,
    models,
    usesBaseModel: usesBaseModel || candidates.size > models.size,
    modelCount: candidates.size,
    failed: new Set()
  };
}

export type ScenegraphModelGroup<DataT> = {
  /** Key of the group's model, or null for the layer's own model. */
  key: string | null;
  data: DataT[];
};

/**
 * Split layer data by model. Every model keeps a group, even one with no rows left after
 * filtering, so that its glTF is not dropped and loaded again when the rows return.
 */
export function groupByScenegraphModel<DataT>(
  data: DataT[],
  getValue: (d: DataT) => unknown,
  {modelByValue, models, usesBaseModel}: ScenegraphValueModels
): ScenegraphModelGroup<DataT>[] {
  const groups = new Map<string | null, DataT[]>();
  if (usesBaseModel) {
    groups.set(null, []);
  }
  models.forEach((_, key) => groups.set(key, []));
  for (const d of data) {
    groups.get(modelByValue.get(getValue(d)) ?? null)?.push(d);
  }
  return Array.from(groups, ([key, groupData]) => ({key, data: groupData}));
}
