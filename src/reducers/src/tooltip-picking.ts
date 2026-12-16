// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {VisState} from '@kepler.gl/schemas';

export function getPickedLayer(layers: VisState['layers'], info: VisState['hoverInfo']) {
  const props = info?.layer?.props;
  // The editor and other overlays can return picks without a Kepler layer index.
  if (!info?.picked || props?.idx == null) return undefined;

  const indexed = layers[props.idx];
  const ownerId = info.keplerLayerId ?? props.id;
  if (!ownerId || indexed?.id === ownerId) return indexed;

  const owner = layers.find(layer => layer.id === ownerId);
  if (owner || info.keplerLayerId) return owner;

  // An unrecorded deck.gl sublayer may have its own ID. Custom layers
  // that only provide idx still use the position supplied with the pick.
  if (indexed?.isLayerHovered(info)) return indexed;
  return layers.find(layer => layer.isLayerHovered(info)) ?? indexed;
}

export function rememberPickedLayer(layers: VisState['layers'], info: VisState['hoverInfo']) {
  const owner = getPickedLayer(layers, info);
  // Ordinary picks already carry the owning layer's ID.
  return owner && info.layer?.props?.id !== owner.id ? {...info, keplerLayerId: owner.id} : info;
}
