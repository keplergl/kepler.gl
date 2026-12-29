// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import styled from 'styled-components';
import copy from 'copy-to-clipboard';
import {useIntl} from 'react-intl';
import {FormattedMessage} from '@kepler.gl/localization';

import {formatMapCoordinate} from './coordinate-info';
import type {LocationInfo} from '../geocoder/reverse-geocode';
import {
  AnnotationText,
  Base,
  BaseProps,
  Checkmark,
  Copy,
  EyeSeen,
  EyeUnseen,
  MapPin
} from '../common/icons';

const RulerIcon = (props: Partial<BaseProps>) => (
  <Base viewBox="0 0 24 24" {...props}>
    <g fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="7" width="20" height="10" rx="1" />
      <path d="M6 7v5m4-5v3m4-3v5m4-5v3" />
    </g>
  </Base>
);

const RIGHT_DRAG_THRESHOLD_PX = 3;
const MENU_OPEN_OFFSET_PX = 4;

export type CoordinateMenuState = {
  x: number;
  y: number;
  text: string;
  /** `[lng, lat]` at the click, used to place a new annotation. */
  coordinate: [number, number];
};

/** Which annotation actions belong on this right-click. */
export function annotationContextMenuItems({
  annotationsEnabled,
  readOnly = false,
  annotationCount,
  hiddenAnnotationCount = 0
}: {
  annotationsEnabled: boolean;
  readOnly?: boolean;
  annotationCount: number;
  /** Annotations with their own visibility turned off. */
  hiddenAnnotationCount?: number;
}): {
  showAddAnnotation: boolean;
  showMeasureDistance: boolean;
  showAnnotationToggle: boolean;
  annotationsVisible: boolean;
} {
  if (!annotationsEnabled) {
    return {
      showAddAnnotation: false,
      showMeasureDistance: false,
      showAnnotationToggle: false,
      annotationsVisible: true
    };
  }
  // Hide while any annotation is on the map. Show when every one is hidden.
  const annotationsVisible = annotationCount > 0 && hiddenAnnotationCount < annotationCount;
  return {
    showAddAnnotation: !readOnly,
    showMeasureDistance: !readOnly,
    showAnnotationToggle: annotationCount > 0,
    annotationsVisible
  };
}

type Bounds = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * The polygon / polygon-filter action panel (Filter layers) is open on this map.
 * The copy menu uses the same anchor and would cover that panel.
 */
export function isFeatureActionPanelOpen(
  editor:
    | {
        selectedFeature?: unknown;
        selectionContext?: {rightClick?: boolean; mapIndex?: number} | null;
      }
    | null
    | undefined,
  mapIndex = 0
): boolean {
  const context = editor?.selectionContext;
  return Boolean(
    editor?.selectedFeature && context?.rightClick && (context.mapIndex ?? 0) === (mapIndex ?? 0)
  );
}

/**
 * Hide the coordinate menu while a tooltip can describe the feature under the
 * cursor. The right-click pins that tooltip instead.
 */
export function coordinateMenuHiddenByTooltip(
  tooltipEnabled: boolean,
  hoverLayerId?: string | null
): boolean {
  return Boolean(tooltipEnabled && hoverLayerId);
}

/** Right-click landed on the feature action panel or a polygon-filter badge. */
export function contextMenuTargetIsFeatureUi(target: EventTarget | null): boolean {
  return target instanceof Element
    ? Boolean(target.closest('.feature-action-panel, .editor-filter-badges'))
    : false;
}

/**
 * Map chrome drawn on top of the basemap. A right-click here belongs to that
 * control, not to the map point underneath it.
 */
const MAP_OVERLAY_SELECTOR = [
  '.feature-action-panel',
  '.editor-filter-badges',
  '.map-control',
  '.map-control-panel',
  '.map-navigation-control',
  '.map-scale',
  '.map-popover',
  '.annotation-manager',
  '.effect-manager',
  '.chart-manager',
  '.maplibre-attribution-container',
  '.mapbox-attribution-container',
  '.maplibregl-ctrl',
  '.mapboxgl-ctrl'
].join(', ');

export function contextMenuTargetIsMapOverlay(target: EventTarget | null): boolean {
  return target instanceof Element ? Boolean(target.closest(MAP_OVERLAY_SELECTOR)) : false;
}

/**
 * Right-button press that moved farther than a few pixels is a rotate/pitch
 * drag, not a request for the coordinate menu.
 */
export function isRightDrag(
  start: {x: number; y: number} | null,
  clientX: number,
  clientY: number
): boolean {
  if (!start) {
    return false;
  }
  const dx = clientX - start.x;
  const dy = clientY - start.y;
  return dx * dx + dy * dy > RIGHT_DRAG_THRESHOLD_PX * RIGHT_DRAG_THRESHOLD_PX;
}

/**
 * Map a right-click inside the map container to a `"lat, lng"` menu anchor.
 * `unproject` receives pixel offsets from the container's top-left.
 */
export function coordinateMenuFromClick(
  clientX: number,
  clientY: number,
  bounds: Bounds,
  unproject: (point: [number, number]) => number[] | null | undefined
): CoordinateMenuState | null {
  const x = clientX - bounds.left;
  const y = clientY - bounds.top;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    x < 0 ||
    y < 0 ||
    x > bounds.width ||
    y > bounds.height
  ) {
    return null;
  }

  let lngLat: number[] | null | undefined;
  try {
    lngLat = unproject([x, y]);
  } catch {
    return null;
  }

  const text = formatMapCoordinate(lngLat);
  if (!text || !lngLat || lngLat.length < 2) {
    return null;
  }
  return {x, y, text, coordinate: [lngLat[0], lngLat[1]]};
}

const LocationLabel = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-width: 240px;
  text-align: start;
  white-space: normal;
  overflow-wrap: anywhere;
`;

const LocationArea = styled.span`
  color: ${props => props.theme.subtextColor};
  font-size: 11px;
`;

type LocationLookup =
  | {status: 'idle' | 'loading' | 'empty' | 'error'}
  | {status: 'found'; info: LocationInfo};

const LOCATION_MESSAGE_IDS = {
  idle: 'interactions.locationInfo',
  loading: 'interactions.locationInfoLoading',
  empty: 'interactions.locationInfoEmpty',
  error: 'interactions.locationInfoError'
};

const StyledMenu = styled.div`
  position: absolute;
  z-index: 99;
  display: flex;
  flex-direction: column;
  box-shadow: ${props => props.theme.dropdownListShadow};
  background-color: ${props => props.theme.dropdownListBgd};
  border-radius: 2px;
  pointer-events: auto;

  button {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 8px;
    border: 0;
    border-radius: 2px;
    margin: 0;
    padding: 8px 12px 8px 8px;
    background-color: ${props => props.theme.dropdownListBgd};
    color: ${props => props.theme.textColor};
    font-family: ${props => props.theme.fontFamily};
    font-size: 12px;
    line-height: 14px;
    white-space: nowrap;
    cursor: pointer;

    &:hover,
    &:focus {
      outline: none;
      background-color: ${props => props.theme.dropdownListHighlightBg};
      color: ${props => props.theme.textColorHl};
    }
  }
`;

export type MapCoordinateMenuProps = {
  x: number;
  y: number;
  text: string | null;
  onClose: () => void;
  showCopy?: boolean;
  showAddAnnotation?: boolean;
  /** Start drawing a ruler from the clicked point. */
  showMeasureDistance?: boolean;
  showAnnotationToggle?: boolean;
  annotationsVisible?: boolean;
  onAddAnnotation?: () => void;
  onMeasureDistance?: () => void;
  onToggleAnnotations?: () => void;
  /** Find what is at the clicked point. The item is hidden without it. */
  onLookupLocation?: (locale: string) => Promise<LocationInfo | null>;
};

const MapCoordinateMenu: React.FC<MapCoordinateMenuProps> = ({
  x,
  y,
  text,
  onClose,
  showCopy = true,
  showAddAnnotation = false,
  showMeasureDistance = false,
  showAnnotationToggle = false,
  annotationsVisible = true,
  onAddAnnotation,
  onMeasureDistance,
  onToggleAnnotations,
  onLookupLocation
}) => {
  const intl = useIntl();
  const menuRef = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState({x: MENU_OPEN_OFFSET_PX, y: MENU_OPEN_OFFSET_PX});
  const [interactive, setInteractive] = useState(false);
  const [copied, setCopied] = useState<'coordinates' | 'location' | null>(null);
  const [location, setLocation] = useState<LocationLookup>({status: 'idle'});
  const mountedRef = useRef(true);
  const canLookupLocation = Boolean(onLookupLocation);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useLayoutEffect(() => {
    const node = menuRef.current;
    const parent = node?.offsetParent as HTMLElement | null;
    if (!node || !parent) {
      return;
    }
    const next = {x: MENU_OPEN_OFFSET_PX, y: MENU_OPEN_OFFSET_PX};
    if (x + next.x + node.offsetWidth > parent.clientWidth) {
      next.x = -node.offsetWidth - MENU_OPEN_OFFSET_PX;
    }
    if (y + next.y + node.offsetHeight > parent.clientHeight) {
      next.y = -node.offsetHeight - MENU_OPEN_OFFSET_PX;
    }
    setShift(next);
  }, [
    x,
    y,
    text,
    copied,
    location,
    canLookupLocation,
    showCopy,
    showAddAnnotation,
    showMeasureDistance,
    showAnnotationToggle,
    annotationsVisible
  ]);

  useEffect(() => {
    setInteractive(false);
    const enableId = window.setTimeout(() => setInteractive(true), 0);
    return () => window.clearTimeout(enableId);
  }, [x, y]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const listenId = window.setTimeout(() => {
      window.addEventListener('pointerdown', onPointerDown);
    }, 0);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
      window.clearTimeout(listenId);
    };
  }, [onClose]);

  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const closeId = window.setTimeout(onClose, 700);
    return () => window.clearTimeout(closeId);
  }, [copied, onClose]);

  const onCopy = () => {
    if (copied || !text) {
      return;
    }
    if (copy(text)) {
      setCopied('coordinates');
    }
  };

  const onLocationClick = async () => {
    if (location.status === 'found') {
      const {name, area} = location.info;
      if (!copied && copy(area ? `${name}, ${area}` : name)) {
        setCopied('location');
      }
      return;
    }
    // Only a failed lookup is worth repeating for the same point.
    if (!onLookupLocation || location.status === 'loading' || location.status === 'empty') {
      return;
    }
    setLocation({status: 'loading'});
    let next: LocationLookup;
    try {
      const info = await onLookupLocation(intl.locale);
      next = info ? {status: 'found', info} : {status: 'empty'};
    } catch {
      next = {status: 'error'};
    }
    if (mountedRef.current) {
      setLocation(next);
    }
  };

  return (
    <StyledMenu
      ref={menuRef}
      role="menu"
      data-testid="map-coordinate-menu"
      style={{
        left: x + shift.x,
        top: y + shift.y,
        pointerEvents: interactive ? 'auto' : 'none'
      }}
      onMouseDown={event => event.stopPropagation()}
      onContextMenu={event => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {showCopy && text ? (
        <button type="button" role="menuitem" onClick={onCopy}>
          {copied === 'coordinates' ? (
            <Checkmark height="14px" aria-hidden={true} />
          ) : (
            <Copy height="14px" aria-hidden={true} />
          )}
          <FormattedMessage
            id={
              copied === 'coordinates'
                ? 'interactions.coordinateCopied'
                : 'interactions.copyCoordinate'
            }
          />
        </button>
      ) : null}
      {canLookupLocation ? (
        <button
          type="button"
          role="menuitem"
          aria-disabled={location.status === 'loading' || location.status === 'empty'}
          title={
            location.status === 'found'
              ? intl.formatMessage({id: 'interactions.copyLocation'})
              : undefined
          }
          onClick={onLocationClick}
        >
          {copied === 'location' ? (
            <Checkmark height="14px" aria-hidden={true} />
          ) : location.status === 'found' ? (
            <Copy height="14px" aria-hidden={true} />
          ) : (
            <MapPin height="14px" aria-hidden={true} />
          )}
          <LocationLabel aria-live="polite">
            {copied === 'location' ? (
              <FormattedMessage id="interactions.coordinateCopied" />
            ) : location.status === 'found' ? (
              <>
                <span>{location.info.name}</span>
                {location.info.area ? <LocationArea>{location.info.area}</LocationArea> : null}
              </>
            ) : (
              <FormattedMessage id={LOCATION_MESSAGE_IDS[location.status]} />
            )}
          </LocationLabel>
        </button>
      ) : null}
      {showAddAnnotation ? (
        <button type="button" role="menuitem" onClick={() => onAddAnnotation?.()}>
          <AnnotationText height="14px" aria-hidden={true} />
          <FormattedMessage id="interactions.addAnnotation" />
        </button>
      ) : null}
      {showMeasureDistance ? (
        <button type="button" role="menuitem" onClick={() => onMeasureDistance?.()}>
          <RulerIcon height="14px" aria-hidden={true} />
          <FormattedMessage id="interactions.measureDistance" />
        </button>
      ) : null}
      {showAnnotationToggle ? (
        <button type="button" role="menuitem" onClick={() => onToggleAnnotations?.()}>
          {annotationsVisible ? (
            <EyeUnseen height="14px" aria-hidden={true} />
          ) : (
            <EyeSeen height="14px" aria-hidden={true} />
          )}
          <FormattedMessage
            id={
              annotationsVisible ? 'interactions.hideAnnotations' : 'interactions.showAnnotations'
            }
          />
        </button>
      ) : null}
    </StyledMenu>
  );
};

export default MapCoordinateMenu;
