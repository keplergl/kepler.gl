// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {CSSProperties, ReactNode} from 'react';
import {
  Filter,
  MultiSelectFilter,
  RangeFilter,
  SelectFilter,
  TimeRangeFilter,
  Timeline,
  AnimationConfig
} from '@kepler.gl/types';
import {Layer} from '@kepler.gl/layers';
import {
  ActionHandler,
  setFilterAnimationTime,
  setFilterAnimationTimeConfig,
  setFilterAnimationWindow,
  setTimeFilterSyncTimelineMode,
  setFilterPlot,
  toggleFilterAnimation,
  updateFilterAnimationSpeed
} from '@kepler.gl/actions';
import {Datasets} from '@kepler.gl/table';
import {BaseComponentProps} from '../types';

export type PolygonFilterProps = {
  filter: Filter;
  layers: ReadonlyArray<Layer>;
  setLayers: (ids: ReadonlyArray<string>) => void;
};

export type TopSectionWrapperProps = BaseComponentProps & {
  hoverColor?: CSSProperties['color'];
};

export type RangeFilterProps = {
  filter: RangeFilter;
  setFilter: (v: number[]) => void;
  setFilterPlot?: ActionHandler<typeof setFilterPlot>;
};

export type TimeRangeFilterProps = {
  idx: number;
  filter: TimeRangeFilter;
  isAnimatable: boolean;
  hideTimeTitle: boolean;
  setFilter: (v: number[]) => void;
  setFilterPlot: ActionHandler<typeof setFilterPlot>;
  toggleAnimation: () => void;
  exportAnimation?: () => void;
  timeline: Timeline;
  datasets: Datasets;
  layers: readonly Layer[];
};

export type SingleSelectFilterProps = {
  filter: SelectFilter;
  setFilter: (v: string | number | boolean | object | null) => void;
};

export type MultiSelectFilterProps = {
  allowCustomValues?: boolean;
  filter: MultiSelectFilter;
  setFilter: (
    v: ReadonlyArray<string | number | boolean | object> | string | number | boolean | object | null
  ) => void;
};

/**
 * Update the current filter's plot. The update applies to every dataset in the filter:
 * `valueIndex` is forwarded to the `setFilterPlot` action, but the default reducer ignores it.
 */
export type TimeWidgetPlotUpdater = (
  newProp: Parameters<typeof setFilterPlot>[1],
  valueIndex?: number
) => void;

export type TimeWidgetTopProps = {
  filter: Filter;
  /** Context provided by TimeWidget to injected headers. Optional for standalone headers. */
  datasets?: Readonly<Datasets>;
  index?: number;
  /** Bound to the displayed filter, so no filter index is needed when updating its plot. */
  setFilterPlot?: TimeWidgetPlotUpdater;
  readOnly: boolean;
  onClose: () => void;
  onToggleMinify: () => void;
  onToggleSettings?: () => void;
  settingsOpen?: boolean;
  isMinified: boolean;
  rangeDisplay?: ReactNode;
  playbackControls?: {
    isAnimatable: boolean;
    isAnimating: boolean;
    speed: number;
    animationWindow?: string | null;
    animationLoop?: boolean;
    setAnimationLoop?: (loop: boolean) => void;
    toggleAnimation: () => void;
    resetAnimation: () => void;
    stepBackward?: () => void;
    stepForward?: () => void;
    canStepBackward?: boolean;
    canStepForward?: boolean;
    updateAnimationSpeed: (speed: number) => void;
    setFilterAnimationWindow: (window: string) => void;
    exportAnimation?: () => void;
  };
};

export type TimeWidgetProps = {
  layers: Layer[];
  datasets: Datasets;
  filter: TimeRangeFilter | RangeFilter;
  index: number;
  readOnly: boolean;
  /**
   * @deprecated The default TimeWidget always shows the selected range inline.
   * Retained and forwarded for compatibility with injected TimeWidget implementations.
   */
  showTimeDisplay: boolean;
  isAnimatable: boolean;
  resetAnimation: () => void;
  exportAnimation?: () => void;
  onClose: () => void;
  onToggleMinify: () => void;
  setFilterAnimationTime: ActionHandler<typeof setFilterAnimationTime>;
  updateAnimationSpeed: ActionHandler<typeof updateFilterAnimationSpeed>;
  toggleAnimation: ActionHandler<typeof toggleFilterAnimation>;
  setFilterPlot: ActionHandler<typeof setFilterPlot>;
  setFilterAnimationTimeConfig: ActionHandler<typeof setFilterAnimationTimeConfig>;
  setFilterAnimationWindow: ActionHandler<typeof setFilterAnimationWindow>;
  setFilterSyncTimelineMode: ActionHandler<typeof setTimeFilterSyncTimelineMode>;
  timeline: Timeline;
  animationConfig: AnimationConfig;
};
