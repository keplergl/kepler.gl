// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {createContext, useCallback, useEffect, useMemo, useState} from 'react';
import type {LegendRangeHighlight} from '@kepler.gl/types';

type Selection = LegendRangeHighlight | null;

export function isSameRange(previous: Selection, item: LegendRangeHighlight) {
  return previous?.getRowClass === item.getRowClass && previous.classIndex === item.classIndex;
}

export function useLegendHighlight() {
  const [hovered, setHovered] = useState<Selection>(null);
  const [focused, setFocused] = useState<Selection>(null);
  const [pinned, setPinned] = useState<Selection>(null);
  const active = hovered ?? focused ?? pinned;
  const focus = useCallback((item: Selection) => {
    // Tabbing can move focus while the pointer stays over a different swatch.
    if (item) setHovered(null);
    setFocused(item);
  }, []);
  const togglePin = useCallback((item: LegendRangeHighlight) => {
    setHovered(null);
    setFocused(null);
    setPinned(previous => (isSameRange(previous, item) ? null : item));
  }, []);
  const release = useCallback((getRowClass: LegendRangeHighlight['getRowClass']) => {
    const clearSource = (item: Selection) => (item?.getRowClass === getRowClass ? null : item);
    setHovered(clearSource);
    setFocused(clearSource);
    setPinned(clearSource);
  }, []);
  const hasSelection = Boolean(active);
  useEffect(() => {
    if (!hasSelection) return;
    const clearOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHovered(null);
        setFocused(null);
        setPinned(null);
      }
    };
    document.addEventListener('keydown', clearOnEscape);
    return () => document.removeEventListener('keydown', clearOnEscape);
  }, [hasSelection]);
  return useMemo(
    () => ({active, pinned, setHovered, focus, togglePin, release}),
    [active, pinned, focus, togglePin, release]
  );
}

export const LegendHighlightContext = createContext<
  ReturnType<typeof useLegendHighlight> | undefined
>(undefined);
