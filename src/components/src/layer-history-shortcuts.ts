// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {KeyboardEvent, PointerEvent} from 'react';
import type {LayerEditHistory} from '@kepler.gl/types';
import type {VisStateActions} from '@kepler.gl/actions';

const editorSelector =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

// Sliders and the map canvas can prevent the browser's default focus change.
export function focusMapForShortcut(event: PointerEvent<HTMLDivElement>) {
  const target = event.target;
  const root = event.currentTarget;
  if (!(target instanceof Element) || target.closest('.kepler-gl') !== root) return;
  const control = target.closest(`${editorSelector}, button, a[href], [tabindex]`);
  if (!control || control === root) root.focus({preventScroll: true});
}

export function handleLayerHistoryShortcut(
  event: KeyboardEvent<HTMLDivElement>,
  history: LayerEditHistory | undefined,
  actions: Pick<typeof VisStateActions, 'undoLayerEdit' | 'redoLayerEdit'>
) {
  const target = event.target;
  if (
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    (!event.ctrlKey && !event.metaKey) ||
    !(target instanceof Element) ||
    target.closest('.kepler-gl') !== event.currentTarget ||
    target.closest(editorSelector)
  )
    return;
  const key = event.key.toLowerCase();
  const redo =
    (key === 'z' && event.shiftKey) ||
    (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey);
  if (redo ? !history?.future.length : key !== 'z' || !history?.past.length) return;
  event.preventDefault();
  event.stopPropagation();
  if (redo) actions.redoLayerEdit();
  else actions.undoLayerEdit();
}
