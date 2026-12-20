// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useId} from 'react';

// Line directions in degrees, measured clockwise on screen, as the polygon layer draws them.
const PATTERN_ANGLES: Record<string, number[]> = {
  diagonal: [135],
  backDiagonal: [45],
  horizontal: [0],
  vertical: [90],
  crossHatch: [45, 135],
  grid: [0, 90]
};

const TILE = 5;

export type FillPatternSwatchProps = {
  /** Pattern type, such as `diagonal` or `dots`. Unknown types draw a solid swatch. */
  pattern: string;
  color?: string;
  /** Extra rotation in degrees, as set by the layer's pattern rotation. */
  rotation?: number;
  width?: number;
  height?: number;
  className?: string;
};

/** A small preview of a polygon fill pattern. */
export const FillPatternSwatch: React.FC<FillPatternSwatchProps> = ({
  pattern,
  color = 'currentColor',
  rotation = 0,
  width = 24,
  height = 14,
  className
}) => {
  const id = `kg-fill-pattern-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  const angles = PATTERN_ANGLES[pattern];
  const isDots = pattern === 'dots';
  const isSolid = !angles && !isDots;
  const half = TILE / 2;
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      data-pattern={isSolid ? 'solid' : pattern}
    >
      {isSolid ? null : (
        <defs>
          <pattern
            id={id}
            width={TILE}
            height={TILE}
            patternUnits="userSpaceOnUse"
            patternTransform={`rotate(${(angles?.[0] ?? 0) + rotation})`}
          >
            {isDots ? (
              <circle cx={half} cy={half} r={1} fill={color} />
            ) : (
              angles.map((angle, index) =>
                // The tile is rotated to the first angle; a second line crosses it at 90 degrees.
                index === 0 ? (
                  <line key={angle} x1={0} y1={half} x2={TILE} y2={half} stroke={color} />
                ) : (
                  <line key={angle} x1={half} y1={0} x2={half} y2={TILE} stroke={color} />
                )
              )
            )}
          </pattern>
        </defs>
      )}
      <rect
        x={0.5}
        y={0.5}
        width={width - 1}
        height={height - 1}
        fill={isSolid ? color : `url(#${id})`}
        stroke={color}
        strokeOpacity={0.6}
      />
    </svg>
  );
};

export default FillPatternSwatch;
