// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {createContext, useCallback, useEffect, useMemo, useState} from 'react';
import type {LegendRangeHighlight} from '@kepler.gl/types';

type Selection = LegendRangeHighlight | null;

export function useLegendHighlight() {
  const [preview, setPreview] = useState<Selection>(null);
  const [pinned, setPinned] = useState<Selection>(null);
  const active = preview ?? pinned;
  const togglePin = useCallback((item: LegendRangeHighlight) => {
    setPreview(null);
    setPinned(previous =>
      previous?.getRowClass === item.getRowClass && previous.classIndex === item.classIndex
        ? null
        : item
    );
  }, []);
  const release = useCallback((getRowClass: LegendRangeHighlight['getRowClass']) => {
    const clearSource = (item: Selection) => (item?.getRowClass === getRowClass ? null : item);
    setPreview(clearSource);
    setPinned(clearSource);
  }, []);
  const hasSelection = Boolean(active);
  useEffect(() => {
    if (!hasSelection) return;
    const clearOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreview(null);
        setPinned(null);
      }
    };
    document.addEventListener('keydown', clearOnEscape);
    return () => document.removeEventListener('keydown', clearOnEscape);
  }, [hasSelection]);
  return useMemo(
    () => ({active, pinned, setPreview, togglePin, release}),
    [active, pinned, togglePin, release]
  );
}

export const LegendHighlightContext = createContext<
  ReturnType<typeof useLegendHighlight> | undefined
>(undefined);
