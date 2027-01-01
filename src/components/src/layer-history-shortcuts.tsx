// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {createContext, forwardRef, useCallback, useContext, useEffect, useRef} from 'react';
import type {AnyAction} from 'redux';
import type {VisStateActions} from '@kepler.gl/actions';
import {generateHashId} from '@kepler.gl/common-utils';
import {groupLayerEdit} from '@kepler.gl/reducers';
import {getApplicationConfig} from '@kepler.gl/utils';

const editorSelector =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

// Inputs that dispatch on every keystroke. One focus session is one undo step.
const typedLabelSelector = '.layer__title__editor, [id$=":input-legend-label"]';

type EditGroups = {pointer?: string; rename?: string};
const EditGroupsContext = createContext<EditGroups | null>(null);

// Tag only actions dispatched by this map's controls. Host dispatches stay independent.
export function withLayerEditHistory<P extends {dispatch: (action: AnyAction) => unknown}>(
  MapComponent: React.ComponentType<P>
): React.ComponentType<P> {
  return function MapWithLayerEditHistory(props: P) {
    const groups = useRef<EditGroups>({}).current;
    const {dispatch} = props;
    const dispatchEdit = useCallback(
      (action: AnyAction) =>
        dispatch(getApplicationConfig().enableUndoRedo ? groupLayerEdit(action, groups) : action),
      [dispatch, groups]
    );
    return (
      <EditGroupsContext.Provider value={groups}>
        <MapComponent {...props} dispatch={dispatchEdit} />
      </EditGroupsContext.Provider>
    );
  };
}

type MapRootProps = React.HTMLAttributes<HTMLDivElement> & {
  editable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  historyActions: Pick<typeof VisStateActions, 'undoLayerEdit' | 'redoLayerEdit'>;
};

export const LayerHistoryMapRoot = forwardRef<HTMLDivElement, MapRootProps>(
  function LayerHistoryMapRoot({editable, canUndo, canRedo, historyActions, ...divProps}, ref) {
    const context = useContext(EditGroupsContext);
    const groups = editable && getApplicationConfig().enableUndoRedo ? context : null;
    const endPointer = useCallback(
      function endPointer() {
        if (groups) groups.pointer = undefined;
        window.removeEventListener('pointerup', endPointer);
        window.removeEventListener('pointercancel', endPointer);
        window.removeEventListener('blur', endPointer);
      },
      [groups]
    );
    useEffect(() => {
      if (!groups) return;
      return () => {
        endPointer();
        groups.rename = undefined;
      };
    }, [groups, endPointer]);

    if (!groups) return <div {...divProps} ref={ref} />;

    const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
      const target = event.target;
      const root = event.currentTarget;
      if (!(target instanceof Element) || target.closest('.kepler-gl') !== root) return;
      // Sliders and the canvas can prevent the browser's default focus change.
      const control = target.closest(`${editorSelector}, button, a[href], [tabindex]`);
      if (!control || control === root) root.focus({preventScroll: true});
      groups.pointer = generateHashId();
      window.addEventListener('pointerup', endPointer);
      window.addEventListener('pointercancel', endPointer);
      window.addEventListener('blur', endPointer);
    };

    const onFocus = (event: React.FocusEvent<HTMLDivElement>) => {
      const target = event.target;
      if (
        target.closest('.kepler-gl') === event.currentTarget &&
        target.matches(typedLabelSelector)
      ) {
        groups.rename = generateHashId();
      }
    };

    const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      const target = event.target;
      const available = event.shiftKey ? canRedo : canUndo;
      if (
        !available ||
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
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) historyActions.redoLayerEdit();
      else historyActions.undoLayerEdit();
    };

    return (
      <div
        {...divProps}
        ref={ref}
        tabIndex={-1}
        onPointerDownCapture={onPointerDown}
        onFocusCapture={onFocus}
        onBlurCapture={() => {
          groups.rename = undefined;
        }}
        onKeyDown={onKeyDown}
      />
    );
  }
);
