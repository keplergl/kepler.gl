// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {DndContext} from '@dnd-kit/core';
import {render} from '@testing-library/react';

import {AnnotationKind} from '@kepler.gl/constants';
import {
  DEFAULT_RULER_STYLE,
  DEFAULT_ANNOTATION_ELEVATION,
  MAX_RULER_WAYPOINTS
} from '@kepler.gl/utils';
import {WebMercatorViewport} from '@deck.gl/core';
import {Annotation} from '@kepler.gl/types';

import AnnotationNode, {RulerEndpointHandles} from './annotation-node';
import {
  MapViewport,
  makeMarker,
  getRulerDistanceLabel,
  RulerAnnotationMarker
} from './annotation-utils';
import {
  getElevationGuide,
  getVerticalScaleGeometry,
  isAnnotationVisibleOnGlobe,
  movePoint,
  getRulerSegmentMidpoint,
  getRulerSegmentMidpoints,
  hasRulerDimensionLine,
  insertRulerVertex,
  isPointVisibleOnGlobe,
  moveRulerVertex,
  removeRulerVertex
} from './annotation-utils';
// @ts-ignore Experimental export is missing from the repository's deck.gl type augmentation.
import {_GlobeViewport as GlobeViewport} from '@deck.gl/core';

const annotation: Annotation = {
  id: 'annotation-1',
  kind: AnnotationKind.POINT,
  isVisible: true,
  autoSize: false,
  autoSizeY: false,
  anchorPoint: [0, 0],
  label: 'Test annotation',
  lineColor: '#ffffff',
  lineWidth: 2,
  textWidth: 120,
  textHeight: 40,
  armLength: 20,
  angle: 0
};

const viewport: MapViewport = {
  project: () => [100, 200],
  unproject: () => [0, 0],
  longitude: 0,
  latitude: 0,
  width: 800,
  height: 600,
  zoom: 4
};

const rulerAnnotation: Annotation = {
  id: 'ruler-1',
  kind: AnnotationKind.RULER,
  isVisible: true,
  autoSize: true,
  autoSizeY: true,
  anchorPoint: [0, 0, 10],
  endPoint: [2, 0, 30],
  label: 'Measured span',
  lineColor: '#ffffff',
  lineWidth: 2,
  textWidth: 120,
  textHeight: 40,
  showCustomText: true,
  showDistance: true
};

describe('AnnotationNode', () => {
  test('projects a globe surface arc and geographic midpoint instead of a screen chord', () => {
    const globe = new GlobeViewport({longitude: 0, latitude: 20, zoom: 0, width: 800, height: 600});
    const ruler = {
      ...rulerAnnotation,
      anchorPoint: [-60, 30],
      endPoint: [60, 30]
    } as typeof rulerAnnotation;
    const arc = makeMarker(ruler, globe, true) as RulerAnnotationMarker;
    const chord = makeMarker(ruler, globe) as RulerAnnotationMarker;
    expect(arc.path?.split('L').length).toBeGreaterThan(2);
    expect(Math.abs(arc.my - chord.my)).toBeGreaterThan(5);
    // The spherical midpoint rises to latitude atan(tan(30) / cos(60)).
    const midpoint = globe.project([
      0,
      (Math.atan(Math.tan(Math.PI / 6) / Math.cos(Math.PI / 3)) * 180) / Math.PI
    ]);
    expect(arc.x + arc.mx).toBeCloseTo(midpoint[0]);
    expect(arc.y + arc.my).toBeCloseTo(midpoint[1]);
    expect(chord.path).toBeUndefined();
    const {container} = render(
      <svg>
        <DndContext>
          <AnnotationNode
            annotation={ruler}
            viewport={globe}
            isGlobeEnabled
            isEditing={false}
            isSelected={false}
          />
        </DndContext>
      </svg>
    );
    expect(container.querySelector('path')).toHaveAttribute('d', arc.path);
  });

  test.each([
    [
      [179, 0],
      [-179, 0]
    ],
    [
      [0, 80],
      [180, 80]
    ],
    [
      [0, 0],
      [0, 0]
    ]
  ])(
    'keeps globe ruler %j to %j finite across the dateline, pole and coincident endpoints',
    (anchorPoint, endPoint) => {
      const globe = new GlobeViewport({
        longitude: 180,
        latitude: 40,
        zoom: 0,
        width: 800,
        height: 600
      });
      const arc = makeMarker(
        {...rulerAnnotation, anchorPoint, endPoint} as typeof rulerAnnotation,
        globe,
        true
      ) as RulerAnnotationMarker;
      expect(arc.path).not.toMatch(/NaN|Infinity/);
      expect(arc.path?.split('L').length).toBeLessThanOrEqual(91);
    }
  );

  test.each([
    [
      [0, 89.9999999999],
      [45, 80],
      [45, 85]
    ],
    [
      [120, -89.9999999999],
      [-30, -80],
      [-30, -85]
    ],
    [
      [0, 90],
      [45, 80],
      [45, 85]
    ],
    [
      [45, 80],
      [0, 90],
      [45, 85]
    ],
    [
      [120, -90],
      [-30, -80],
      [-30, -85]
    ],
    [
      [-30, -80],
      [120, -90],
      [-30, -85]
    ]
  ])(
    'places the midpoint on the destination meridian for polar ruler %j to %j',
    (anchorPoint, endPoint, midpoint) => {
      const globe = new GlobeViewport({
        longitude: 0,
        latitude: 0,
        zoom: 0,
        width: 800,
        height: 600
      });
      const arc = makeMarker(
        {...rulerAnnotation, anchorPoint, endPoint} as typeof rulerAnnotation,
        globe,
        true
      ) as RulerAnnotationMarker;
      const projected = globe.project(midpoint);
      expect(arc.x + arc.mx).toBeCloseTo(projected[0]);
      expect(arc.y + arc.my).toBeCloseTo(projected[1]);
    }
  );

  test('reports great-circle surface distance rather than the globe chord length', () => {
    expect(
      getRulerDistanceLabel({...rulerAnnotation, anchorPoint: [0, 0], endPoint: [90, 0]} as any)
    ).toBe('Length: 10007.56 km');
  });

  test('removes the entire annotation shape from hit testing at zero opacity', () => {
    const {container, rerender} = render(
      <svg>
        <DndContext>
          <AnnotationNode
            annotation={annotation}
            opacity={0}
            viewport={viewport}
            isEditing={true}
            isSelected={true}
          />
        </DndContext>
      </svg>
    );
    const shape = container.querySelector('[data-annotation-part="shape"]') as SVGGElement;

    expect(shape.style.display).toBe('none');

    rerender(
      <svg>
        <DndContext>
          <AnnotationNode
            annotation={annotation}
            opacity={0.5}
            viewport={viewport}
            isEditing={true}
            isSelected={true}
          />
        </DndContext>
      </svg>
    );

    expect(shape.style.display).toBe('');
  });

  test('renders a ruler line and only exposes both endpoint handles while editing', () => {
    const projectingViewport: MapViewport = {
      ...viewport,
      project: ([lng, _lat, altitude = 0]) => [100 + lng * 10, 200 - altitude]
    };
    const {container, rerender} = render(
      <svg>
        <DndContext>
          <AnnotationNode
            annotation={rulerAnnotation}
            viewport={projectingViewport}
            isEditing={true}
            isSelected={true}
          />
          <RulerEndpointHandles
            annotation={rulerAnnotation}
            viewport={projectingViewport}
            isEditing={true}
            isSelected={true}
          />
        </DndContext>
      </svg>
    );

    expect(container.querySelector('path')).toHaveAttribute('d', 'M0,0 L20,-20');
    expect(container.querySelectorAll('circle')).toHaveLength(4);

    rerender(
      <svg>
        <DndContext>
          <AnnotationNode
            annotation={rulerAnnotation}
            viewport={projectingViewport}
            isEditing={false}
            isSelected={false}
          />
          <RulerEndpointHandles
            annotation={rulerAnnotation}
            viewport={projectingViewport}
            isEditing={false}
            isSelected={false}
          />
        </DndContext>
      </svg>
    );

    expect(container.querySelector('path')).toBeInTheDocument();
    expect(container.querySelectorAll('circle')).toHaveLength(0);
  });
});

describe('styled ruler measurement', () => {
  const ruler = {
    ...rulerAnnotation,
    anchorPoint: [-101.869545, 33.553131],
    endPoint: [-101.742203, 33.412521],
    rulerStyle: {...DEFAULT_RULER_STYLE, unit: 'km' as const}
  } as typeof rulerAnnotation;
  test('formats the acceptance example and recomputes after either endpoint moves', () => {
    expect(getRulerDistanceLabel(ruler)).toBe('19.6 km');
    expect(getRulerDistanceLabel({...ruler, anchorPoint: [-101.8, 33.5]})).not.toBe('19.6 km');
    expect(getRulerDistanceLabel({...ruler, endPoint: [-101.7, 33.4]})).not.toBe('19.6 km');
    expect(
      getRulerDistanceLabel({
        ...ruler,
        rulerStyle: {...DEFAULT_RULER_STYLE, unit: 'km', prefix: 'Span ', suffix: ' wide'}
      })
    ).toBe('Span 19.6 km wide');
  });
  test.each([
    [500, 'auto', 0, '500 m'],
    [999, 'auto', 0, '999 m'],
    [1001, 'auto', 1, '1.0 km'],
    [500, 'km', 2, '0.50 km'],
    [1001, 'm', 0, '1001 m'],
    [0, 'auto', 0, '0 m']
  ] as const)('formats %s metres in %s with precision %s', (meters, unit, precision, expected) => {
    const longitude = ((meters / 6371008.8) * 180) / Math.PI;
    expect(
      getRulerDistanceLabel({
        ...ruler,
        anchorPoint: [0, 0],
        endPoint: [longitude, 0],
        rulerStyle: {...DEFAULT_RULER_STYLE, unit, precision}
      })
    ).toBe(expected);
  });
  test('keeps legacy formatting and safely handles invalid endpoints', () => {
    expect(getRulerDistanceLabel({...ruler, rulerStyle: undefined})).toBe('Length: 19.59 km');
    expect(getRulerDistanceLabel({...ruler, endPoint: [NaN, 0]})).toBe('');
    expect(getRulerDistanceLabel({...ruler, endPoint: undefined} as any)).toBe('');
  });
  test.each(['above', 'below'] as const)(
    'connects dimension lines to actual endpoints with %s placement',
    placement => {
      const projected: MapViewport = {...viewport, project: ([x, y]) => [x * 100, y * 100]};
      const distance = placement === 'above' ? -30 : 30;
      const {container, rerender} = render(
        <svg>
          <AnnotationNode
            annotation={{
              ...ruler,
              anchorPoint: [0, 0],
              endPoint: [1, 0],
              rulerStyle: {...DEFAULT_RULER_STYLE, placement, offset: 30, dimensionLine: true}
            }}
            viewport={projected}
            isEditing={false}
            isSelected={false}
          />
        </svg>
      );
      expect(
        container.querySelector('[data-annotation-part="dimension-extensions"]')
      ).toHaveAttribute('d', `M0,0 L0,${distance} M100,0 L100,${distance}`);
      expect(
        container.querySelector('[data-annotation-part="dimension-ticks"]')
      ).toBeInTheDocument();
      rerender(
        <svg>
          <AnnotationNode
            annotation={{
              ...ruler,
              anchorPoint: [0, 0],
              endPoint: [2, 0],
              rulerStyle: {...DEFAULT_RULER_STYLE, placement, offset: 30, dimensionLine: true}
            }}
            viewport={projected}
            isEditing={false}
            isSelected={false}
          />
        </svg>
      );
      expect(
        container.querySelector('[data-annotation-part="dimension-extensions"]')
      ).toHaveAttribute('d', `M0,0 L0,${distance} M200,0 L200,${distance}`);
    }
  );
});

describe('ruler line style', () => {
  const projected: MapViewport = {...viewport, project: ([x, y]) => [x * 100, y * 100]};
  const ruler = {
    ...rulerAnnotation,
    anchorPoint: [0, 0],
    endPoint: [1, 0],
    lineWidth: 2
  } as typeof rulerAnnotation;
  const renderLine = (annotation: typeof rulerAnnotation, mapViewport = projected, globe = false) =>
    render(
      <svg>
        <AnnotationNode
          annotation={annotation}
          viewport={mapViewport}
          isGlobeEnabled={globe}
          isEditing={false}
          isSelected={false}
        />
      </svg>
    ).container;
  const line = (container: HTMLElement) =>
    container.querySelector('[data-annotation-part="ruler-line"]');

  test('keeps rulers without a line style solid with round ends', () => {
    const path = line(renderLine(ruler));
    expect(path).not.toHaveAttribute('stroke-dasharray');
    expect(path).toHaveAttribute('stroke-linecap', 'round');
  });

  test.each([
    ['dashed', 'butt', 1, 2, '8 4'],
    ['dashed', 'round', 1, 2, '6 6'],
    ['dashed', 'butt', 2, 2, '16 8'],
    ['dotted', 'round', 1, 2, '0 5'],
    ['dotted', 'butt', 1, 2, '2 3'],
    ['dashDot', 'butt', 1, 2, '8 4 2 4'],
    ['longDash', 'round', 1, 0, '7 4'],
    ['dashed', 'butt', 1, 0.5, '2 1'],
    ['dashed', 'butt', 1, -1, '4 2']
  ] as const)(
    'draws a %s line with %s ends, scale %s and width %s',
    (dash, cap, dashScale, lineWidth, expected) => {
      const path = line(renderLine({...ruler, lineWidth, lineStyle: {dash, cap, dashScale}}));
      expect(path).toHaveAttribute('stroke-dasharray', expected);
      expect(path).toHaveAttribute('stroke-linecap', cap);
    }
  );

  test('keeps dimension ticks solid and dashes the measured line only', () => {
    const container = renderLine({
      ...ruler,
      rulerStyle: {...DEFAULT_RULER_STYLE, offset: 24, dimensionLine: true},
      lineStyle: {dash: 'dashed', cap: 'butt', dashScale: 1}
    });
    expect(line(container)).toHaveAttribute('stroke-dasharray', '8 4');
    for (const part of ['dimension-ticks', 'dimension-extensions']) {
      expect(container.querySelector(`[data-annotation-part="${part}"]`)).not.toHaveAttribute(
        'stroke-dasharray'
      );
    }
  });

  const part = (container: HTMLElement, name: string) =>
    container.querySelector(`[data-annotation-part="${name}"]`);
  const lineEnd = (container: HTMLElement) =>
    line(container)
      ?.getAttribute('d')
      ?.split(/[ML, ]+/)
      .filter(Boolean)
      .map(Number)
      .slice(-2);

  test('draws no end markers unless a line style asks for them', () => {
    const container = renderLine({
      ...ruler,
      lineStyle: {dash: 'dashed', cap: 'butt', dashScale: 1}
    });
    expect(part(container, 'ruler-start-marker')).toBeNull();
    expect(part(container, 'ruler-end-marker')).toBeNull();
    expect(line(container)).toHaveAttribute('d', 'M0,0 L100,0');
  });

  test('points arrows away from the line and stops the line at each arrow base', () => {
    const container = renderLine({
      ...ruler,
      lineStyle: {
        dash: 'solid',
        cap: 'round',
        dashScale: 1,
        startMarker: 'arrow',
        endMarker: 'arrow'
      }
    });
    const start = part(container, 'ruler-start-marker');
    const end = part(container, 'ruler-end-marker');
    expect(end).toHaveAttribute('transform', 'translate(100,0) rotate(0)');
    expect(start).toHaveAttribute('transform', 'translate(0,0) rotate(180)');
    expect(end).toHaveAttribute('fill', '#ffffff');
    // The 2px line's head is 9px long; the line ends inside it, never past the tip.
    const [endX, endY] = lineEnd(container)!;
    expect(endX).toBeGreaterThan(100 - 9);
    expect(endX).toBeLessThan(100 - 4);
    expect(endY).toBe(0);
    expect(line(container)?.getAttribute('d')).toMatch(/^M[4-9](\.\d+)?,0 /);
  });

  test('keeps markers solid on a dashed line and follows the line direction', () => {
    const container = renderLine({
      ...ruler,
      endPoint: [0, 1],
      lineStyle: {dash: 'dashed', cap: 'butt', dashScale: 1, endMarker: 'openArrow'}
    });
    const end = part(container, 'ruler-end-marker');
    expect(line(container)).toHaveAttribute('stroke-dasharray', '8 4');
    expect(end).not.toHaveAttribute('stroke-dasharray');
    expect(end).toHaveAttribute('transform', 'translate(0,100) rotate(90)');
    expect(end).toHaveAttribute('fill', 'none');
    expect(end).toHaveAttribute('stroke', '#ffffff');
    // A chevron's tip covers a flat line end, so the line reaches the endpoint.
    expect(lineEnd(container)).toEqual([0, 100]);
  });

  test('hides the line, not the markers, when arrows overlap on a very short ruler', () => {
    const container = renderLine({
      ...ruler,
      endPoint: [0.1, 0],
      lineStyle: {
        dash: 'solid',
        cap: 'round',
        dashScale: 1,
        startMarker: 'arrow',
        endMarker: 'arrow'
      }
    });
    expect(line(container)).toHaveAttribute('d', '');
    expect(part(container, 'ruler-start-marker')).not.toBeNull();
    expect(part(container, 'ruler-end-marker')).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  /** Tip, base corners and middle of each arrow drawn in place of a line. */
  const arrows = (container: HTMLElement) =>
    (part(container, 'ruler-arrows')?.getAttribute('d') ?? '')
      .split('Z')
      .filter(d => d.trim())
      .map(d => {
        const [tx, ty, ax, ay, bx, by] = (d.match(/-?[\d.]+/g) ?? []).map(Number);
        const tail = [(ax + bx) / 2, (ay + by) / 2];
        return {
          tip: [tx, ty],
          tail,
          breadth: Math.hypot(ax - bx, ay - by),
          angle: Math.round((Math.atan2(ty - tail[1], tx - tail[0]) * 180) / Math.PI)
        };
      });
  const arrowStyle = {dash: 'arrows', cap: 'round', dashScale: 1} as const;

  test('replaces the line with arrows pointing from the first point to the last', () => {
    const container = renderLine({...ruler, lineStyle: arrowStyle});
    expect(line(container)).toBeNull();
    expect(part(container, 'ruler-arrows')).toHaveAttribute('fill', '#ffffff');
    const drawn = arrows(container);
    // 9px arrows with 9px gaps on a 100px line.
    expect(drawn).toHaveLength(6);
    expect(drawn.every(({angle}) => angle === 0)).toBe(true);
    expect(drawn[0].tail).toEqual([0, 0]);
    expect(drawn[5].tip).toEqual([100, 0]);
  });

  test('sizes, widens and spaces arrows independently', () => {
    const draw = (style: object) =>
      arrows(renderLine({...ruler, lineStyle: {...arrowStyle, ...style}}));
    const [base] = draw({});
    const [large] = draw({arrowScale: 2});
    const [wide] = draw({arrowWidth: 2});
    expect(large.tip[0]).toBeCloseTo(base.tip[0] * 2);
    expect(large.breadth).toBeCloseTo(base.breadth * 2);
    expect(wide.tip[0]).toBeCloseTo(base.tip[0]);
    expect(wide.breadth).toBeCloseTo(base.breadth * 2);
    expect(draw({arrowSpacing: 4}).length).toBeLessThan(draw({}).length);
    expect(draw({arrowSpacing: 0}).length).toBeGreaterThan(draw({}).length);
  });

  test('turns arrows with a multi-segment path', () => {
    const drawn = arrows(
      renderLine({...ruler, waypoints: [[1, 0]], endPoint: [1, 1], lineStyle: arrowStyle})
    );
    expect(drawn[0].angle).toBe(0);
    expect(drawn[drawn.length - 1].angle).toBe(90);
    expect(drawn[drawn.length - 1].tip).toEqual([100, 100]);
  });

  test('keeps arrows clear of an end marker', () => {
    const container = renderLine({...ruler, lineStyle: {...arrowStyle, endMarker: 'arrow'}});
    const drawn = arrows(container);
    expect(part(container, 'ruler-end-marker')).not.toBeNull();
    expect(drawn[drawn.length - 1].tip[0]).toBeLessThan(100 - 9);
  });

  test('draws no arrow that would not fit beside an end marker', () => {
    const container = renderLine({
      ...ruler,
      endPoint: [0.2, 0],
      lineStyle: {...arrowStyle, arrowScale: 5, arrowSpacing: 0, endMarker: 'arrow'}
    });
    expect(part(container, 'ruler-end-marker')).not.toBeNull();
    expect(arrows(container)).toHaveLength(0);
  });

  test('ends on the last point, along a last segment shorter than an arrow', () => {
    const drawn = arrows(
      renderLine({...ruler, waypoints: [[1, 0]], endPoint: [0.96, 0], lineStyle: arrowStyle})
    );
    const last = drawn[drawn.length - 1];
    expect(last.tip).toEqual([96, 0]);
    expect(Math.abs(last.angle)).toBe(180);
    expect(drawn[0].tail).toEqual([0, 0]);
    expect(drawn[0].angle).toBe(0);
  });

  test('draws one arrow on a very short ruler and none on coincident points', () => {
    expect(arrows(renderLine({...ruler, endPoint: [0.02, 0], lineStyle: arrowStyle}))).toHaveLength(
      1
    );
    const coincident = renderLine({...ruler, endPoint: [0, 0], lineStyle: arrowStyle});
    expect(arrows(coincident)).toHaveLength(0);
    expect(coincident.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  test('draws only on-screen arrows of a line far longer than the view', () => {
    const zoomed: MapViewport = {
      ...projected,
      project: ([lng, lat]) => [(lng - 0.5) * 1e8, lat * 1e8 + 100]
    };
    const drawn = arrows(renderLine({...ruler, lineStyle: arrowStyle}, zoomed));
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.length).toBeLessThan(200);
  });

  test('marks only the visible end of a globe ruler, along its surface arc', () => {
    const globe = new GlobeViewport({longitude: 0, latitude: 0, zoom: 0, width: 800, height: 600});
    const arc = {
      ...ruler,
      endPoint: [150, 0],
      lineStyle: {dash: 'solid', cap: 'round', dashScale: 1, startMarker: 'dot', endMarker: 'arrow'}
    } as typeof rulerAnnotation;
    const container = renderLine(arc, globe, true);
    expect(part(container, 'ruler-start-marker')).toHaveAttribute(
      'transform',
      expect.stringMatching(/^translate\(0,0\) rotate\(180\)$/)
    );
    expect(part(container, 'ruler-end-marker')).toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  test('dashes a globe surface arc as one continuous path', () => {
    const globe = new GlobeViewport({longitude: 0, latitude: 0, zoom: 0, width: 800, height: 600});
    const arc = {
      ...ruler,
      endPoint: [60, 30],
      lineStyle: {dash: 'dotted', cap: 'round', dashScale: 1}
    } as typeof rulerAnnotation;
    const marker = makeMarker(arc, globe, true) as RulerAnnotationMarker;
    const paths = renderLine(arc, globe, true).querySelectorAll(
      '[data-annotation-part="ruler-line"]'
    );
    expect(paths).toHaveLength(1);
    expect(paths[0]).toHaveAttribute('d', marker.path);
    expect(paths[0]).toHaveAttribute('stroke-dasharray', '0 5');
  });
});

test('globe dimension rulers retain clipped surface arcs and only decorate visible endpoints', () => {
  const globe = new GlobeViewport({longitude: 0, latitude: 0, zoom: 0, width: 800, height: 600});
  const ruler = {
    ...rulerAnnotation,
    anchorPoint: [0, 0],
    endPoint: [150, 0],
    rulerStyle: {...DEFAULT_RULER_STYLE, offset: 24, dimensionLine: true}
  } as typeof rulerAnnotation;
  const marker = makeMarker(ruler, globe, true) as RulerAnnotationMarker;
  const {container} = render(
    <svg>
      <AnnotationNode
        annotation={ruler}
        viewport={globe}
        isGlobeEnabled
        isEditing={false}
        isSelected={false}
      />
    </svg>
  );
  const extensions = container.querySelector('[data-annotation-part="dimension-extensions"]');
  const ticks = container.querySelector('[data-annotation-part="dimension-ticks"]');
  expect(extensions?.getAttribute('d')?.match(/M/g)).toHaveLength(1);
  expect(ticks?.getAttribute('d')?.match(/M/g)).toHaveLength(1);
  expect(
    Array.from(container.querySelectorAll('path')).some(
      path => path.getAttribute('d') === marker.path
    )
  ).toBe(true);
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});

test.each([
  [0, 0],
  [62, 0],
  [62, 90],
  [62, 180]
])(
  'keeps an elevation guide at its geographic footprint at pitch %s bearing %s',
  (pitch, bearing) => {
    const point = {
      ...annotation,
      kind: AnnotationKind.POINT as const,
      anchorPoint: [-101.830429, 33.518337, 7448.36] as [number, number, number],
      elevation: {
        ...DEFAULT_ANNOTATION_ELEVATION,
        value: 7448.36,
        datum: 'MSL',
        reference: {value: 990, unit: 'm' as const, datum: 'MSL'}
      }
    };
    const vp = new WebMercatorViewport({
      longitude: -101.830429,
      latitude: 33.518337,
      width: 800,
      height: 600,
      zoom: 8,
      pitch,
      bearing
    });
    const guide = getElevationGuide(point, vp as unknown as MapViewport)!;
    const top = vp.project(point.anchorPoint);
    const bottom = vp.project([-101.830429, 33.518337, 990]);
    expect(top[0] + guide.ex).toBeCloseTo(bottom[0]);
    expect(top[1] + guide.ey).toBeCloseTo(bottom[1]);
    const {container} = render(
      <svg>
        <AnnotationNode
          annotation={point}
          viewport={vp as unknown as MapViewport}
          isEditing={false}
          isSelected={false}
        />
      </svg>
    );
    expect(container.querySelector('[data-annotation-part="elevation-guide"]')).toHaveAttribute(
      'd',
      `M0,0 L${guide.ex},${guide.ey}`
    );
    expect(container.querySelector('[data-annotation-part="elevation-guide"]')).toHaveAttribute(
      'stroke-dasharray',
      '6 3'
    );
    expect(container.querySelector('circle')).toHaveAttribute('fill', 'none');
  }
);

test('uses explicit display height without changing measurements and hides unavailable or globe-occluded references', () => {
  const point = {
    ...annotation,
    kind: AnnotationKind.POINT as const,
    anchorPoint: [84.2, 0, 1000] as [number, number, number],
    elevation: {
      ...DEFAULT_ANNOTATION_ELEVATION,
      value: -1000,
      datum: 'MSL',
      reference: {value: 0, unit: 'm' as const, datum: 'MSL', displayZ: 6000}
    }
  };
  const vp = {...viewport, project: ([lng, lat, z = 0]: readonly number[]) => [lng, lat - z]};
  expect(getElevationGuide(point, vp)).toEqual({ex: 0, ey: -5000});
  const globe = new GlobeViewport({longitude: 0, latitude: 0, width: 800, height: 600, zoom: 4});
  expect(
    getElevationGuide(
      {
        ...point,
        elevation: {...point.elevation, reference: {...point.elevation.reference, displayZ: 0}}
      },
      globe,
      true
    )
  ).toBeNull();
  expect(
    getElevationGuide({...point, elevation: {...point.elevation, reference: null}}, vp)
  ).toBeNull();
  expect(
    getElevationGuide({...point, elevation: {...point.elevation, datum: 'ellipsoid'}}, vp)
  ).toBeNull();
  expect(
    getElevationGuide({...point, elevation: {...point.elevation, guide: 'none'}}, vp)
  ).toBeNull();
});

test('captures source altitude separately from picked Z and clears a missing field value on the next pick', () => {
  const point = {
    ...annotation,
    kind: AnnotationKind.POINT as const,
    elevation: {
      ...DEFAULT_ANNOTATION_ELEVATION,
      value: 7448.36,
      field: {dataId: 'detections', name: 'altitude'}
    }
  };
  const pick = jest.fn(() => ({coordinate: [1, 2, 9000], value: -1000}));
  expect(movePoint(point, {x: 2, y: 3}, viewport, undefined, pick)).toEqual({
    anchorPoint: [1, 2, 9000],
    elevation: {...point.elevation, value: -1000}
  });
  expect(pick).toHaveBeenCalledWith([102, 203], point.elevation.field);
  expect(
    movePoint(
      point,
      {x: 2, y: 3},
      viewport,
      () => [1, 2, 9000],
      () => null
    )
  ).toMatchObject({
    elevation: {value: null}
  });
});

test('map height uses a zero guide and follows picked Z without changing saved measurements', () => {
  const point = {
    ...annotation,
    kind: AnnotationKind.POINT as const,
    anchorPoint: [1, 2, 9000] as [number, number, number],
    elevation: {
      ...DEFAULT_ANNOTATION_ELEVATION,
      source: 'map' as const,
      value: 7448.36,
      field: {dataId: 'detections', name: 'altitude'},
      reference: {value: 990, unit: 'm' as const, datum: 'MSL', displayZ: 5000}
    }
  };
  const vp = {...viewport, project: ([lng, lat, z = 0]: readonly number[]) => [lng, lat - z]};
  expect(getElevationGuide(point, vp)).toEqual({ex: 0, ey: 9000});
  expect(
    getElevationGuide({...point, elevation: {...point.elevation, reference: null}}, vp)
  ).toEqual({ex: 0, ey: 9000});
  const pickElevation = jest.fn();
  expect(movePoint(point, {x: 2, y: 3}, vp, () => [2, 3, 500], pickElevation)).toEqual({
    anchorPoint: [2, 3, 500]
  });
  expect(pickElevation).not.toHaveBeenCalled();
  expect(point.elevation.value).toBe(7448.36);
});

test('terrain guides use captured display height and hide unavailable terrain', () => {
  const point = {
    ...annotation,
    kind: AnnotationKind.POINT as const,
    anchorPoint: [1, 2, 9000] as [number, number, number],
    elevation: {
      ...DEFAULT_ANNOTATION_ELEVATION,
      value: 7448.36,
      datum: 'MSL',
      reference: {
        source: 'terrain' as const,
        value: 990,
        unit: 'm' as const,
        datum: 'MSL',
        displayZ: 2970,
        coordinate: [1, 2] as [number, number]
      }
    }
  };
  const vp = {...viewport, project: ([lng, lat, z = 0]: readonly number[]) => [lng, lat - z]};
  expect(getElevationGuide(point, vp)).toEqual({ex: 0, ey: 6030});
  expect(
    getElevationGuide(
      {
        ...point,
        elevation: {
          ...point.elevation,
          reference: {...point.elevation.reference, displayZ: undefined}
        }
      },
      vp
    )
  ).toBeNull();
  expect(
    getElevationGuide(
      {
        ...point,
        elevation: {
          ...point.elevation,
          reference: {...point.elevation.reference, value: null, displayZ: undefined}
        }
      },
      vp
    )
  ).toBeNull();
});

test.each([
  [0, 0],
  [62, 0],
  [62, 90],
  [62, 180]
])('vertical scale stays at its geographic footprint at pitch %s bearing %s', (pitch, bearing) => {
  const point = {
    ...annotation,
    kind: AnnotationKind.POINT as const,
    label: '',
    anchorPoint: [-101.8, 33.5, 100] as [number, number, number],
    verticalScale: {
      min: -1,
      max: 1,
      tickSpacing: 1,
      unit: 'km' as const,
      precision: 1,
      displayMin: 0,
      displayMax: 6000
    }
  };
  const vp = new WebMercatorViewport({
    longitude: -101.8,
    latitude: 33.5,
    width: 800,
    height: 600,
    zoom: 9,
    pitch,
    bearing
  });
  const geometry = getVerticalScaleGeometry(point, vp as unknown as MapViewport)!;
  const origin = vp.project(point.anchorPoint);
  expect(geometry.ticks).toHaveLength(3);
  geometry.ticks.forEach((tick, i) => {
    const expected = vp.project([-101.8, 33.5, i * 3000]);
    expect(origin[0] + tick.dx).toBeCloseTo(expected[0]);
    expect(origin[1] + tick.dy).toBeCloseTo(expected[1]);
  });
  const {container} = render(
    <svg>
      <AnnotationNode
        annotation={point}
        viewport={vp as unknown as MapViewport}
        isEditing={false}
        isSelected={false}
      />
    </svg>
  );
  expect(container.querySelector('[data-annotation-part="scale-axis"]')).toHaveAttribute(
    'd',
    geometry.path
  );
  expect(container.querySelectorAll('path')).toHaveLength(2);
  expect(container.querySelector('circle')).toBeNull();
});

test('vertical scale excludes nonfinite projections and globe-occluded ticks', () => {
  const point = {
    ...annotation,
    kind: AnnotationKind.POINT as const,
    anchorPoint: [180, 0] as [number, number],
    verticalScale: {min: 0, max: 1000, tickSpacing: 250, unit: 'm' as const, precision: 0}
  };
  const globe = new GlobeViewport({longitude: 0, latitude: 0, zoom: 0, width: 800, height: 600});
  expect(getVerticalScaleGeometry(point, globe, true)).toEqual({path: '', ticks: []});
  expect(getVerticalScaleGeometry(point, {...viewport, project: () => [NaN, NaN]})).toBeNull();
});

test('a scale above the globe horizon stays visible without exposing its hidden anchor', () => {
  const point = {
    ...annotation,
    kind: AnnotationKind.POINT as const,
    anchorPoint: [60, 0, 0] as [number, number, number],
    elevation: {
      ...DEFAULT_ANNOTATION_ELEVATION,
      source: 'measurement' as const,
      value: 0,
      datum: 'MSL',
      reference: {
        source: 'manual' as const,
        value: 100000,
        unit: 'm' as const,
        datum: 'MSL',
        displayZ: 100000
      }
    },
    verticalScale: {min: 0, max: 100000, tickSpacing: 25000, unit: 'm' as const, precision: 0}
  };
  const globe = new GlobeViewport({longitude: 0, latitude: 0, width: 800, height: 600, zoom: 4});
  const geometry = getVerticalScaleGeometry(point, globe, true)!;
  expect(geometry.ticks.length).toBeGreaterThan(0);
  expect(geometry.ticks.map(t => t.value)).not.toContain(0);
  expect(isAnnotationVisibleOnGlobe(point, globe)).toBe(true);
  expect(getElevationGuide(point, globe, true)).toBeNull();
  expect(getElevationGuide(point, globe)).not.toBeNull();
  const {container} = render(
    <DndContext>
      <svg>
        <AnnotationNode annotation={point} viewport={globe} isGlobeEnabled isEditing isSelected />
      </svg>
    </DndContext>
  );
  expect(container.querySelector('[data-annotation-part="scale-axis"]')).toHaveAttribute(
    'd',
    geometry.path
  );
  expect(container.querySelector('circle')).toBeNull();
  expect(container.querySelector('[data-annotation-part="elevation-guide"]')).toBeNull();
});

test('scale geometry shares projections across overlays and refreshes for changed inputs', () => {
  const point = {
    ...annotation,
    kind: AnnotationKind.POINT as const,
    verticalScale: {min: 0, max: 1000, tickSpacing: 250, unit: 'm' as const, precision: 0}
  };
  const project = jest.fn(([, , z = 0]: readonly number[]) => [100, 200 - z]);
  const vp = {...viewport, project};
  const geometry = getVerticalScaleGeometry(point, vp);
  expect(geometry?.ticks.map(tick => tick.y)).toEqual([200, -50, -300, -550, -800]);
  expect(project).toHaveBeenCalledTimes(6);
  expect(getVerticalScaleGeometry(point, vp)).toBe(geometry);
  expect(project).toHaveBeenCalledTimes(6);
  expect(
    getVerticalScaleGeometry({...point, verticalScale: {...point.verticalScale, max: 500}}, vp)
      ?.ticks
  ).toHaveLength(3);
  expect(project).toHaveBeenCalledTimes(10);
  const nextView = {...vp, project: jest.fn(() => [400, 300])};
  expect(getVerticalScaleGeometry(point, nextView)?.ticks.map(tick => tick.y)).toEqual([
    300, 300, 300, 300, 300
  ]);
  expect(nextView.project).toHaveBeenCalledTimes(6);
  // Projection mode is part of the cache key even when the viewport is shared.
  const globe = new GlobeViewport({longitude: 0, latitude: 0, width: 800, height: 600, zoom: 0});
  const hidden = {...point, anchorPoint: [180, 0] as [number, number]};
  expect(getVerticalScaleGeometry(hidden, globe)?.ticks).toHaveLength(5);
  expect(getVerticalScaleGeometry(hidden, globe, true)?.ticks).toHaveLength(0);
});

describe('multi-segment rulers', () => {
  const projected: MapViewport = {...viewport, project: ([x, y]) => [x * 100, y * 100]};
  const path = {
    ...rulerAnnotation,
    anchorPoint: [0, 0],
    waypoints: [[1, 0]],
    endPoint: [1, 3]
  } as typeof rulerAnnotation;
  const renderPath = (annotation: Annotation, mapViewport: MapViewport, globe = false) =>
    render(
      <svg>
        <AnnotationNode
          annotation={annotation}
          viewport={mapViewport}
          isGlobeEnabled={globe}
          isEditing={false}
          isSelected={false}
        />
      </svg>
    ).container;

  test('draws through every point and labels the middle of the total length', () => {
    const marker = makeMarker(path, projected) as RulerAnnotationMarker;
    expect(marker.vertices).toEqual([
      [0, 0],
      [100, 0],
      [100, 300]
    ]);
    // Half of the 4° path lies a third of the way along the second segment.
    expect(marker.mx).toBeCloseTo(100);
    expect(marker.my).toBeCloseTo(100);
    expect(marker.labelAngle).toBe(90);
    expect(
      renderPath(path, projected).querySelector('[data-annotation-part="ruler-line"]')
    ).toHaveAttribute('d', 'M0,0 L100,0 L100,300');
  });

  test('measures the geodesic length of the whole path', () => {
    const styled = {...path, rulerStyle: {...DEFAULT_RULER_STYLE}};
    const straight = {...styled, waypoints: undefined, endPoint: [4, 0]} as typeof styled;
    expect(getRulerDistanceLabel(styled)).toBe(getRulerDistanceLabel(straight));
    expect(getRulerDistanceLabel(styled)).toBe('444.8 km');
  });

  test('does not offset a multi-segment path as a dimension line', () => {
    const container = renderPath(
      {...path, rulerStyle: {...DEFAULT_RULER_STYLE, offset: 24, dimensionLine: true}},
      projected
    );
    expect(container.querySelector('[data-annotation-part="dimension-ticks"]')).toBeNull();
    expect(
      container.querySelector('[data-annotation-part="ruler-line"]')?.parentElement
    ).toHaveAttribute('transform', 'translate(0,0)');
  });

  test('splits a globe path where it passes behind the horizon and marks both visible ends', () => {
    const globe = new GlobeViewport({longitude: 0, latitude: 0, zoom: 0, width: 800, height: 600});
    const around = {
      ...path,
      anchorPoint: [0, 0],
      waypoints: [[150, 0]],
      endPoint: [10, 10],
      lineStyle: {dash: 'solid', cap: 'round', dashScale: 1, startMarker: 'dot', endMarker: 'arrow'}
    } as typeof rulerAnnotation;
    const container = renderPath(around, globe, true);
    const d = container.querySelector('[data-annotation-part="ruler-line"]')?.getAttribute('d');
    expect(d?.match(/M/g)).toHaveLength(2);
    expect(container.querySelector('[data-annotation-part="ruler-start-marker"]')).not.toBeNull();
    expect(container.querySelector('[data-annotation-part="ruler-end-marker"]')).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(isAnnotationVisibleOnGlobe({...around, endPoint: [150, 10]}, globe)).toBe(true);
  });

  test('draws a globe segment that crosses the visible side between two hidden ends', () => {
    const globe = new GlobeViewport({longitude: 0, latitude: 0, zoom: 4, width: 800, height: 600});
    const across = {
      ...path,
      anchorPoint: [-60, 0],
      waypoints: undefined,
      endPoint: [60, 0]
    } as typeof rulerAnnotation;
    expect(isPointVisibleOnGlobe([-60, 0], globe)).toBe(false);
    expect(isPointVisibleOnGlobe([60, 0], globe)).toBe(false);
    expect(isAnnotationVisibleOnGlobe(across, globe)).toBe(true);
    const d = renderPath(across, globe, true)
      .querySelector('[data-annotation-part="ruler-line"]')
      ?.getAttribute('d');
    expect(d?.match(/M/g)).toHaveLength(1);
    expect(d).not.toMatch(/NaN|Infinity/);

    // A segment wholly on the far side still draws nothing.
    const behind = {...across, anchorPoint: [150, 0], endPoint: [-150, 10]} as typeof across;
    expect(isAnnotationVisibleOnGlobe(behind, globe)).toBe(false);
  });

  test('keeps a path across the antimeridian on one world copy', () => {
    const mercator = new WebMercatorViewport({
      longitude: 180,
      latitude: 0,
      zoom: 3,
      width: 800,
      height: 600
    });
    const crossing = {
      ...path,
      anchorPoint: [179, 0],
      waypoints: [[-179, 0]],
      endPoint: [-177, 1]
    } as typeof rulerAnnotation;
    const {vertices} = makeMarker(
      crossing,
      mercator as unknown as MapViewport
    ) as RulerAnnotationMarker;
    const steps = vertices.slice(1).map(([x], index) => x - vertices[index][0]);
    expect(steps.every(step => step > 0 && step < 100)).toBe(true);
  });

  test('moves, adds and removes path points while keeping at least two', () => {
    const invertible: MapViewport = {...projected, unproject: ([x, y]) => [x / 100, y / 100]};
    expect(moveRulerVertex(path, 1, {x: 50, y: 0}, invertible)).toEqual({waypoints: [[1.5, 0]]});
    expect(moveRulerVertex(path, 2, {x: 0, y: -100}, invertible)).toEqual({endPoint: [1, 2]});
    // On a flat map the new point lies on the drawn Mercator line, a little poleward of 1.5°.
    const [, [lng, lat]] = insertRulerVertex(path, 1).waypoints!;
    expect(lng).toBe(1);
    expect(lat).toBeGreaterThan(1.5);
    expect(lat).toBeLessThan(1.501);
    expect(removeRulerVertex(path, 2)).toEqual({endPoint: [1, 0], waypoints: undefined});
    expect(removeRulerVertex({...path, waypoints: undefined}, 0)).toEqual({});
  });

  test('adds no point once the path holds the most waypoints it can', () => {
    const full = {
      ...path,
      waypoints: Array.from({length: MAX_RULER_WAYPOINTS}, (_, i) => [i / 100, 0])
    } as typeof path;
    expect(insertRulerVertex(full, 1)).toEqual({});
    expect(
      insertRulerVertex({...full, waypoints: full.waypoints!.slice(1)}, 1).waypoints
    ).toHaveLength(MAX_RULER_WAYPOINTS);
  });

  describe('smoothed', () => {
    const km = (annotation: Annotation) =>
      parseFloat(
        getRulerDistanceLabel({
          ...annotation,
          rulerStyle: {...DEFAULT_RULER_STYLE, unit: 'km', precision: 3}
        } as Annotation)
      );
    const curve = {...path, smoothing: 1} as typeof path;

    test('draws a curve through every point and keeps the handles on them', () => {
      const marker = makeMarker(curve, projected) as RulerAnnotationMarker;
      expect(marker.vertices).toEqual([
        [0, 0],
        [100, 0],
        [100, 300]
      ]);
      const [line] = marker.paths;
      expect(line.length).toBeGreaterThan(marker.vertices.length);
      marker.vertices.forEach(vertex => expect(line).toContainEqual(vertex));
      // The corner is rounded: the first segment no longer runs along y = 0.
      expect(line.some(([x, y]) => x > 0 && x < 100 && Math.abs(y) > 1)).toBe(true);
      expect(marker.path).not.toMatch(/NaN|Infinity/);
    });

    test('measures the drawn curve, which approaches the straight path as smoothing falls', () => {
      const straight = km(path);
      expect(km(curve)).toBeGreaterThan(straight);
      expect(km({...path, smoothing: 0.05} as typeof path)).toBeCloseTo(straight, 0);
    });

    test('keeps a straight run straight', () => {
      const run = {...curve, waypoints: [[1, 0]], endPoint: [2, 0]} as typeof curve;
      const [line] = (makeMarker(run, projected) as RulerAnnotationMarker).paths;
      line.forEach(([, y]) => expect(y).toBeCloseTo(0, 6));
      expect(km(run)).toBeCloseTo(km({...run, smoothing: undefined} as typeof run), 6);
    });

    test('adds a point on the curve, where its insert handle is drawn', () => {
      const [, [lng, lat]] = insertRulerVertex(curve, 1).waypoints!;
      // Off the straight midpoint (1, 1.5): the curve bows out between the corner and the end.
      expect(Math.abs(lng - 1)).toBeGreaterThan(0.01);
      const handle = getRulerSegmentMidpoints(curve, projected)[1]!;
      expect(handle.x).toBeCloseTo(lng * 100, 6);
      expect(handle.y).toBeCloseTo(lat * 100, 6);
    });

    test('draws on the globe without breaking the path', () => {
      const globe = new GlobeViewport({
        longitude: 0,
        latitude: 0,
        zoom: 4,
        width: 800,
        height: 600
      });
      const near = {
        ...curve,
        anchorPoint: [0, 0],
        waypoints: [[5, 0]],
        endPoint: [5, 5]
      } as typeof curve;
      const d = renderPath(near, globe, true)
        .querySelector('[data-annotation-part="ruler-line"]')
        ?.getAttribute('d');
      expect(d?.match(/M/g)).toHaveLength(1);
      expect(d).not.toMatch(/NaN|Infinity/);
    });

    test('keeps a path past the Mercator latitude limit straight', () => {
      const polar = {
        ...curve,
        anchorPoint: [0, 89],
        waypoints: [[1, 89]],
        endPoint: [2, 89]
      } as typeof curve;
      const straight = {...polar, smoothing: undefined} as typeof polar;
      expect((makeMarker(polar, projected) as RulerAnnotationMarker).paths).toEqual(
        (makeMarker(straight, projected) as RulerAnnotationMarker).paths
      );
      expect(km(polar)).toBeCloseTo(km(straight), 6);
      expect(insertRulerVertex(polar, 0)).toEqual(insertRulerVertex(straight, 0));
    });

    describe('on the globe', () => {
      const globe = new GlobeViewport({
        longitude: 0,
        latitude: 0,
        zoom: 0,
        width: 800,
        height: 600
      });

      test('shows a ruler whose curve bends into view between hidden points', () => {
        const ruler = {
          ...curve,
          anchorPoint: [120, -60],
          waypoints: [
            [87, 0],
            [87, 70]
          ],
          endPoint: [120, 60]
        } as typeof curve;
        expect(isAnnotationVisibleOnGlobe({...ruler, smoothing: undefined}, globe)).toBe(false);
        expect(isAnnotationVisibleOnGlobe(ruler, globe)).toBe(true);
      });

      test('hides the insert handle where the curve bows behind the horizon', () => {
        const ruler = {
          ...curve,
          anchorPoint: [0, 0],
          waypoints: [[84, 0]],
          endPoint: [84, 30]
        } as typeof curve;
        // Both ends of the second segment face the camera, but its curved midpoint does not.
        expect(isPointVisibleOnGlobe([84, 0], globe)).toBe(true);
        expect(isPointVisibleOnGlobe([84, 30], globe)).toBe(true);
        expect(isPointVisibleOnGlobe(insertRulerVertex(ruler, 1).waypoints![1], globe)).toBe(false);
        const [first, second] = getRulerSegmentMidpoints(ruler, globe, true);
        expect(first).not.toBeNull();
        expect(second).toBeNull();
      });
    });
  });

  describe('arcs', () => {
    const arc = {
      ...rulerAnnotation,
      anchorPoint: [0, 0],
      waypoints: undefined,
      endPoint: [2, 0],
      segmentCurvature: [0.25]
    } as typeof rulerAnnotation;

    test('bows a segment by its curvature, to the left when positive, and labels the peak', () => {
      const marker = makeMarker(arc, projected) as RulerAnnotationMarker;
      expect(marker.vertices).toEqual([
        [0, 0],
        [200, 0]
      ]);
      const [line] = marker.paths;
      expect(line[0]).toEqual([0, 0]);
      expect(line[line.length - 1]).toEqual([200, 0]);
      // The peak rises a quarter of the 2° segment: 0.5° north of its middle.
      expect(Math.max(...line.map(([, y]) => y))).toBeCloseTo(50, 0);
      expect(marker.mx).toBeCloseTo(100, 0);
      expect(marker.my).toBeCloseTo(50, 0);
      expect(marker.path).not.toMatch(/NaN|Infinity/);
      const right = makeMarker(
        {...arc, segmentCurvature: [-0.25]} as typeof arc,
        projected
      ) as RulerAnnotationMarker;
      expect(right.my).toBeCloseTo(-50, 0);
    });

    test('labels a long north–south arc at its peak, where its insert handle is', () => {
      const mercator = new WebMercatorViewport({
        longitude: 0,
        latitude: 30,
        zoom: 2,
        width: 800,
        height: 600
      }) as unknown as MapViewport;
      const long = {...arc, endPoint: [0, 60]} as typeof arc;
      const marker = makeMarker(long, mercator) as RulerAnnotationMarker;
      const [ox, oy] = mercator.project(long.anchorPoint);
      const [px, py] = mercator.project(insertRulerVertex(long, 0).waypoints![0]);
      // Half the arc's ground length lies well south of its peak on the map.
      expect(Math.hypot(marker.mx - (px - ox), marker.my - (py - oy))).toBeLessThan(1);
    });

    test('measures the distance between its points and has no dimension line', () => {
      const styled = {
        ...arc,
        rulerStyle: {...DEFAULT_RULER_STYLE, dimensionLine: true, unit: 'km', precision: 3}
      } as typeof arc;
      const straight = {...styled, segmentCurvature: undefined} as typeof styled;
      expect(getRulerDistanceLabel(styled)).toBe(getRulerDistanceLabel(straight));
      expect(hasRulerDimensionLine(styled)).toBe(false);
      expect(hasRulerDimensionLine(straight)).toBe(true);
    });

    test('bends each segment by its own curvature', () => {
      const [line] = (
        makeMarker(
          {...path, segmentCurvature: [0, 0.5]} as typeof path,
          projected
        ) as RulerAnnotationMarker
      ).paths;
      // The first segment stays one straight piece; the second, heading north, bows west.
      expect(line.slice(0, 2)).toEqual([
        [0, 0],
        [100, 0]
      ]);
      expect(Math.min(...line.map(([x]) => x))).toBeCloseTo(-50, -1);
    });

    test('lets smoothing take precedence over arcs', () => {
      const smoothed = {...path, smoothing: 0.5} as typeof path;
      expect(
        (
          makeMarker(
            {...smoothed, segmentCurvature: [0.5, 0.5]} as typeof path,
            projected
          ) as RulerAnnotationMarker
        ).paths
      ).toEqual((makeMarker(smoothed, projected) as RulerAnnotationMarker).paths);
    });

    test('splits an arc at its peak, where its insert handle is, and keeps its curvature', () => {
      const split = insertRulerVertex(arc, 0);
      const [[lng, lat]] = split.waypoints!;
      expect(lng).toBeCloseTo(1, 6);
      expect(lat).toBeCloseTo(0.5, 2);
      expect(split.segmentCurvature).toEqual([0.25, 0.25]);
      const handle = getRulerSegmentMidpoints(arc, projected)[0]!;
      expect(handle.x).toBeCloseTo(lng * 100, 6);
      expect(handle.y).toBeCloseTo(lat * 100, 6);
      // A straight segment splits on its line and later arcs move along with their segments.
      expect(insertRulerVertex({...path, segmentCurvature: [0, 0.5]} as typeof path, 0)).toEqual({
        waypoints: [
          [0.5, 0],
          [1, 0]
        ],
        segmentCurvature: [0, 0, 0.5]
      });
    });

    test('drops an end segment or joins two arcs when a point is removed', () => {
      const arcs = {
        ...path,
        waypoints: [
          [1, 0],
          [2, 0]
        ],
        endPoint: [3, 0],
        segmentCurvature: [0.25, 0.75, 0.5]
      } as typeof path;
      expect(removeRulerVertex(arcs, 0).segmentCurvature).toEqual([0.75, 0.5]);
      expect(removeRulerVertex(arcs, 3).segmentCurvature).toEqual([0.25, 0.75]);
      expect(removeRulerVertex(arcs, 1).segmentCurvature).toEqual([0.5, 0.5]);
      expect(removeRulerVertex(arcs, 2).segmentCurvature).toEqual([0.25, 0.625]);
    });

    test('draws on the globe without breaking the path', () => {
      const globe = new GlobeViewport({
        longitude: 0,
        latitude: 0,
        zoom: 4,
        width: 800,
        height: 600
      });
      const d = renderPath({...arc, endPoint: [5, 0]} as typeof arc, globe, true)
        .querySelector('[data-annotation-part="ruler-line"]')
        ?.getAttribute('d');
      expect(d?.match(/M/g)).toHaveLength(1);
      expect(d?.match(/L/g)!.length).toBeGreaterThan(2);
      expect(d).not.toMatch(/NaN|Infinity/);
    });
  });

  test('splits a segment on the globe along its great circle and across the antimeridian', () => {
    expect(getRulerSegmentMidpoint([0, 0], [90, 0], true)).toEqual([45, 0]);
    const [lng, lat] = getRulerSegmentMidpoint([179, 0, 10], [-179, 0, 30]);
    expect(Math.abs(lng)).toBeCloseTo(180);
    expect(lat).toBeCloseTo(0);
    expect(getRulerSegmentMidpoint([179, 0, 10], [-179, 0, 30])[2]).toBe(20);
  });
});
