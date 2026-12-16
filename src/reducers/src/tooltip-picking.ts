// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {VisState} from '@kepler.gl/schemas';

export function getPickedLayer(layers: VisState['layers'], info: VisState['hoverInfo']) {
  const props = info?.layer?.props;
  // The editor and other overlays can return picks without a Kepler layer index.
  if (!info?.picked || props?.idx == null) return undefined;

  const indexed = layers[props.idx];
  const recordedId = info.keplerLayerId ?? props.keplerLayerId;
  const ownerId = recordedId ?? props.id;
  if (!ownerId || indexed?.id === ownerId) return indexed;

  const owner = layers.find(layer => layer.id === ownerId);
  if (owner || recordedId != null) return owner;

  // An unrecorded deck.gl sublayer may have its own ID. Custom layers
  // that only provide idx still use the position supplied with the pick.
  if (indexed?.isLayerHovered(info)) return indexed;
  return layers.find(layer => layer.isLayerHovered(info)) ?? indexed;
}

export function rememberPickedLayer(layers: VisState['layers'], info: VisState['hoverInfo']) {
  const props = info?.layer?.props;
  if (!info?.picked || props?.idx == null || info.keplerLayerId != null) return info;

  // Older/custom renderers provide only the index. Resolve it when the pick arrives.
  const ownerId = props.keplerLayerId ?? layers[props.idx]?.id;
  return ownerId != null && ownerId !== props.id ? {...info, keplerLayerId: ownerId} : info;
}

export function isPickFromLayer(layer: VisState['layers'][number], info: VisState['hoverInfo']) {
  if (info?.keplerLayerId != null) return info.picked && info.keplerLayerId === layer.id;

  const renderedOwner = info?.layer?.props?.keplerLayerId;
  return (renderedOwner == null || renderedOwner === layer.id) && layer.isLayerHovered(info);
}
