// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import styled from 'styled-components';
import {createPortal} from 'react-dom';
import React, {useRef, useState, useCallback, useEffect} from 'react';

import {MapState} from '@kepler.gl/types';
import {MapSplitMode} from '@kepler.gl/constants';

import {MapViewStateContextProvider} from './map-view-state-context';
import LayoutSplitter, {LayoutSplitterMode} from './common/layout-splitter';

const Outer = styled.div<{$isSwipe: boolean}>`
  /* Keep the divider and shared controls below app-level floating panels. */
  isolation: ${props => (props.$isSwipe ? 'isolate' : 'auto')};
  position: relative;
  display: flex;
  width: 100%;
  height: 100%;
`;

type MapWrapperProps = {
  $relative?: boolean;
};

const MapWrapper = styled.div<MapWrapperProps>`
  position: ${props => (props.$relative ? 'relative' : 'absolute')};
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 0;
`;

// Both swipe maps fill this layer, so map-local menus retain their coordinates.
// Blank space passes pointer events through to the map and divider.
const SwipeOverlayLayer = styled.div`
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;

  :where(&) > * {
    pointer-events: auto;
  }
`;

const SwipeOverlayContext = React.createContext<HTMLDivElement | null | undefined>(undefined);

export function SwipeMapOverlay({
  children,
  isExport
}: {
  children: React.ReactElement;
  isExport?: boolean;
}) {
  const layer = React.useContext(SwipeOverlayContext);
  if (layer === undefined || isExport) return children;
  return layer && createPortal(children, layer);
}

const SwipeInputBlock = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: transparent;
  z-index: 2;
`;

MapsLayoutFactory.deps = [];

interface MapsLayoutProps {
  mapState: MapState;
  /** Use the surrounding provider when the sidebar shares the live camera. */
  provideViewState?: boolean;
  className?: string;
  children?: React.ReactNode;
  onSetSwipeComparePercentage?: (payload: {percentage: number}) => void;
}

export default function MapsLayoutFactory(): React.ComponentType<MapsLayoutProps> {
  const MapsLayout: React.FC<MapsLayoutProps> = ({
    mapState,
    provideViewState = true,
    className,
    children,
    onSetSwipeComparePercentage
  }) => {
    const containerElementRef = useRef<HTMLDivElement>(null);
    const [overlayLayer, setOverlayLayer] = useState<HTMLDivElement | null>(null);
    const [containerMounted, setContainerMounted] = useState(false);
    const childrenArray = React.Children.toArray(children);
    const isSwipe =
      childrenArray.length > 1 && mapState.mapSplitMode === MapSplitMode.SWIPE_COMPARE;

    const percentage = mapState.swipeComparePercentage ?? 50;
    const [internalPercentage, setInternalPercentage] = useState(percentage);
    const [isSwiping, setSwiping] = useState(false);
    const lastReleasedValue = useRef<number | null>(null);

    useEffect(() => {
      if (containerElementRef.current) {
        setContainerMounted(true);
      }
    }, []);

    useEffect(() => {
      if (!isSwiping) {
        // Only sync from props if the store has caught up with our last released value,
        // or if we never released (external prop change).
        if (lastReleasedValue.current === null || percentage === lastReleasedValue.current) {
          setInternalPercentage(percentage);
          lastReleasedValue.current = null;
        }
      }
    }, [percentage, isSwiping]);

    const handleMove = useCallback((v: number) => {
      setSwiping(true);
      setInternalPercentage(v);
    }, []);

    const handleRelease = useCallback(
      (v: number) => {
        lastReleasedValue.current = v;
        setInternalPercentage(v);
        setSwiping(false);
        if (v !== percentage && onSetSwipeComparePercentage) {
          onSetSwipeComparePercentage({percentage: v});
        }
      },
      [percentage, onSetSwipeComparePercentage]
    );

    const splitMapStyle = {
      clipPath: `polygon(0 0, 0 100%, ${internalPercentage}% 100%, ${internalPercentage}% 0)`,
      overflow: 'hidden' as const
    };

    const maps = isSwipe ? (
      <SwipeOverlayContext.Provider value={overlayLayer}>
        <MapWrapper key={1}>{childrenArray[1]}</MapWrapper>
        <MapWrapper key={0} style={splitMapStyle}>
          {childrenArray[0]}
        </MapWrapper>
        {containerMounted && containerElementRef.current && (
          <>
            {isSwiping && <SwipeInputBlock />}
            <LayoutSplitter
              mode={LayoutSplitterMode.VERTICAL}
              referenceElement={containerElementRef.current}
              percentageSplit={internalPercentage}
              onMove={handleMove}
              onRelease={handleRelease}
            />
          </>
        )}
        <SwipeOverlayLayer ref={setOverlayLayer} />
      </SwipeOverlayContext.Provider>
    ) : (
      childrenArray
    );

    return (
      <Outer $isSwipe={isSwipe} className={className} ref={containerElementRef}>
        {provideViewState ? (
          <MapViewStateContextProvider mapState={mapState}>{maps}</MapViewStateContextProvider>
        ) : (
          maps
        )}
      </Outer>
    );
  };

  return MapsLayout;
}
