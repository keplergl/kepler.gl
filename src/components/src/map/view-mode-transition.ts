// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {FlyToInterpolator, LinearInterpolator} from '@deck.gl/core';
import {equals} from '@math.gl/core';
import type {MapState} from '@kepler.gl/types';
import {getApplicationConfig} from '@kepler.gl/utils';
import {canAnimateCamera, type ProjectionMix, type ProjectionProps} from './projection-mix';

// Matches the globe projection transition.
export const VIEW_MODE_DURATION = 850;

const smoothstep = (t: number) => t * t * (3 - 2 * t);

const PLACE = ['longitude', 'latitude', 'zoom'];

// The geocoder and camera bookmarks fly to a place. deck.gl's controller
// animates gestures (double-click and keyboard zoom) with a LinearInterpolator.
const isFlyTo = (props: Record<string, any>) =>
  props.transitionInterpolator instanceof FlyToInterpolator &&
  (props.transitionDuration > 0 || props.transitionDuration === 'auto');

/**
 * Moves only pitch and bearing. While it runs, deck.gl uses this equality to
 * tell the tilt's own frames from a new camera. Pans, zoom gestures and Redux
 * echoes compose with the tilt, so leaving 3D always ends flat. A fly-to to
 * another place must interrupt the tilt, or deck.gl takes it for a tilt frame
 * and jumps to its destination.
 */
export class TiltInterpolator extends LinearInterpolator {
  constructor() {
    super({transitionProps: ['pitch', 'bearing']});
  }

  arePropsEqual(currentProps: Record<string, any>, nextProps: Record<string, any>): boolean {
    if (!super.arePropsEqual(currentProps, nextProps)) return false;
    const flying = isFlyTo(currentProps) || isFlyTo(nextProps);
    return !flying || PLACE.every(key => equals(currentProps[key], nextProps[key]));
  }
}

// The viewState transition settings deck.gl's controller reads.
type TransitionProps = {
  transitionDuration: number;
  transitionInterpolator: TiltInterpolator;
  transitionEasing: (t: number) => number;
  onTransitionStart: () => void;
  onTransitionEnd: () => void;
  onTransitionInterrupt: () => void;
};

/**
 * Tilts the camera between the Top (2D) and 3D views. Both views use the same
 * MapView, so only pitch and bearing move. Redux already holds the final camera;
 * deck.gl's controller animates the live view toward it.
 */
export class ViewModeTransition {
  /** Set once deck.gl has started moving the camera. */
  started = false;
  private settings?: TransitionProps;

  constructor(
    /** Keep 3D rendering (depth, terrain) until the camera is flat again. */
    readonly leaving3d: boolean,
    /** A synced split follower takes its camera from the map that animates. */
    readonly animateCamera: boolean
  ) {}

  /**
   * Transition settings for deck.gl's viewState until the animation starts.
   * After that, the live camera fed back from deck.gl continues the transition
   * on its own, and a rotate gesture or a new camera interrupts it.
   */
  cameraProps(finish: (transition: ViewModeTransition) => void): TransitionProps | null {
    if (!this.animateCamera || this.started) return null;
    this.settings ??= {
      transitionDuration: VIEW_MODE_DURATION,
      transitionInterpolator: new TiltInterpolator(),
      transitionEasing: smoothstep,
      onTransitionStart: () => {
        this.started = true;
      },
      onTransitionEnd: () => finish(this),
      onTransitionInterrupt: () => finish(this)
    };
    return this.settings;
  }
}

type ViewModeProps = Pick<
  ProjectionProps,
  | 'mapState'
  | 'index'
  | 'isExport'
  | 'deckGlProps'
  | 'bottomMapContainerProps'
  | 'topMapContainerProps'
>;

function cameraOf(mapState: MapState, index = 0) {
  const viewport =
    mapState.isSplit && !mapState.isViewportSynced ? mapState.splitMapViewports?.[index] : null;
  return viewport ?? mapState;
}

// A saved config or a camera action moves the map as well; only a mode toggle keeps it in place.
function cameraMoved(before: MapState, after: MapState, index?: number) {
  const a = cameraOf(before, index);
  const b = cameraOf(after, index);
  return (
    a.longitude !== b.longitude ||
    a.latitude !== b.latitude ||
    a.zoom !== b.zoom ||
    before.width !== after.width ||
    before.height !== after.height
  );
}

function canAnimateViewMode(props: ViewModeProps) {
  return Boolean(
    getApplicationConfig().enableMapViewModeTransition &&
      canAnimateCamera(props) &&
      !props.isExport &&
      typeof window !== 'undefined' &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

export function getViewModeTransition(
  props: ViewModeProps,
  state: {
    lastMapState: MapState;
    viewModeTransition: ViewModeTransition | null;
    globeTransition: ProjectionMix | null;
  }
): ViewModeTransition | null {
  const before = state.lastMapState;
  const after = props.mapState;
  const current = state.viewModeTransition;
  if (before === after || !before || !after) return current;
  // Entering or leaving the globe animates the projection instead.
  if (before.globe?.enabled || after.globe?.enabled || state.globeTransition) return null;
  const moved = cameraMoved(before, after, props.index);
  if (Boolean(before.dragRotate) === Boolean(after.dragRotate)) {
    // A camera action before deck.gl picks up the tilt brings its own transition.
    return current && !current.started && moved ? null : current;
  }
  if (moved || !canAnimateViewMode(props)) return null;
  return new ViewModeTransition(
    !after.dragRotate,
    !(after.isSplit && after.isViewportSynced) || !props.index
  );
}
