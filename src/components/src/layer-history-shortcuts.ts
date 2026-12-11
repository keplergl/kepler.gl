// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {FocusEvent, KeyboardEvent, PointerEvent} from 'react';
import type {VisState} from '@kepler.gl/schemas';
import type {AnyAction} from 'redux';
import {canApplyLayerEdit, groupLayerEdit} from '@kepler.gl/reducers';
import {generateHashId} from '@kepler.gl/common-utils';
import type {VisStateActions} from '@kepler.gl/actions';

const editorSelector =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

// Only actions from this mounted map's controls get a gesture ID. Direct Redux
// dispatches remain independent even while a layer name or slider is active.
export class LayerEditGestures {
  constructor(private forward: (action: AnyAction) => unknown) {}
  private groups: {pointer?: string; rename?: string} = {};

  dispatch = (action: AnyAction) => this.forward(groupLayerEdit(action, this.groups));

  onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target;
    const root = event.currentTarget;
    if (!(target instanceof Element) || target.closest('.kepler-gl') !== root) return;
    // Sliders and the canvas can prevent the browser's default focus change.
    const control = target.closest(`${editorSelector}, button, a[href], [tabindex]`);
    if (!control || control === root) root.focus({preventScroll: true});
    if (!target.closest('.layer-panel')) return;
    this.groups.pointer = generateHashId();
    window.addEventListener('pointerup', this.endPointer);
    window.addEventListener('pointercancel', this.endPointer);
    window.addEventListener('blur', this.endPointer);
  };

  endPointer = () => {
    this.groups.pointer = undefined;
    window.removeEventListener('pointerup', this.endPointer);
    window.removeEventListener('pointercancel', this.endPointer);
    window.removeEventListener('blur', this.endPointer);
  };

  onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const target = event.target;
    if (
      target.closest('.kepler-gl') === event.currentTarget &&
      target.matches('.layer__title__editor')
    ) {
      this.groups.rename = generateHashId();
    }
  };

  onBlur = () => {
    this.groups.rename = undefined;
  };
}

export function handleLayerHistoryShortcut(
  event: KeyboardEvent<HTMLDivElement>,
  visState: VisState,
  actions: Pick<typeof VisStateActions, 'undoLayerEdit' | 'redoLayerEdit'>
) {
  const target = event.target;
  if (
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    (!event.ctrlKey && !event.metaKey) ||
    event.key.toLowerCase() !== 'z' ||
    !(target instanceof Element) ||
    target.closest('.kepler-gl') !== event.currentTarget ||
    target.closest(editorSelector)
  )
    return;
  const redo = event.shiftKey;
  if (!canApplyLayerEdit(visState, redo ? 'redo' : 'undo')) return;
  event.preventDefault();
  event.stopPropagation();
  if (redo) actions.redoLayerEdit();
  else actions.undoLayerEdit();
}
