// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  DEFAULT_ANNOTATION_ELEVATION,
  DEFAULT_MAP_HEIGHT_ELEVATION,
  getViewportFromMapState,
  presentationTemplates
} from '@kepler.gl/utils';

import React, {useContext} from 'react';
import {Provider} from 'react-redux';
import {AnyAction, createStore} from 'redux';
import configureStore from 'redux-mock-store';
import {act, fireEvent, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {WebMercatorViewport} from '@math.gl/web-mercator';
import {FlyToInterpolator} from '@deck.gl/core';

import {AnnotationKind, MapSplitMode} from '@kepler.gl/constants';
import {
  describeAnnotationText,
  getAnnotationText,
  DEFAULT_RULER_STYLE,
  DEFAULT_RULER_SMOOTHING,
  DEFAULT_RULER_CURVATURE
} from '@kepler.gl/utils';
import {Annotation, AnnotationElevation, PointAnnotation} from '@kepler.gl/types';
import {MapStateActions, VisStateActions} from '@kepler.gl/actions';
import {
  INITIAL_MAP_STATE,
  INITIAL_VIS_STATE,
  keplerGlReducerCore,
  visStateReducer
} from '@kepler.gl/reducers';
import {theme} from '@kepler.gl/styles';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

import AnnotationManagerFactory, {ANNOTATION_REVEAL_DURATION} from './annotation-panel';
import {isPointNearViewCenter, makeMarker, MapViewport} from './annotation-utils';
import {MapViewStateContext, MapViewStateContextProvider} from '../map-view-state-context';

const mockStore = configureStore();
const AnnotationManager = AnnotationManagerFactory();

const makeState = (showCustomText: boolean, showDistance: boolean) => ({
  visState: {
    annotations: [
      {
        id: 'ruler-1',
        kind: AnnotationKind.RULER,
        isVisible: true,
        autoSize: true,
        autoSizeY: true,
        anchorPoint: [0, 0],
        endPoint: [1, 0],
        label: 'Measured span',
        lineColor: '#FFFFFF',
        lineWidth: 2,
        textWidth: 100,
        textHeight: 30,
        showCustomText,
        showDistance
      }
    ],
    selectedAnnotationId: 'ruler-1'
  },
  mapState: {longitude: 0, latitude: 0}
});

const originalIntersectionObserver = window.IntersectionObserver;

beforeAll(() => {
  window.IntersectionObserver = class {
    observe() {
      return undefined;
    }
    unobserve() {
      return undefined;
    }
    disconnect() {
      return undefined;
    }
  } as unknown as typeof IntersectionObserver;
});

afterAll(() => {
  window.IntersectionObserver = originalIntersectionObserver;
});

describe('AnnotationManager placement', () => {
  test.each([
    {longitude: -122.34679, latitude: 37.75043},
    {longitude: 0, latitude: 0}
  ])('adds at the live center before Redux catches up: %j', center => {
    const live = {...INITIAL_MAP_STATE, ...center, width: 1000, height: 600};
    const viewport = new WebMercatorViewport(live);
    // The previous camera center is now near the upper-left corner.
    const [longitude, latitude] = viewport.unproject([8, 8]);
    const stale = {...live, longitude, latitude};
    const store = mockStore({visState: INITIAL_VIS_STATE, mapState: stale});
    function PanMap() {
      const {setInternalViewState} = useContext(MapViewStateContext);
      return <button onClick={() => setInternalViewState(live)}>Pan map</button>;
    }
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <MapViewStateContextProvider mapState={stale}>
            <PanMap />
            <AnnotationManager />
          </MapViewStateContextProvider>
        </Provider>
      </IntlWrapper>
    );

    fireEvent.click(screen.getByRole('button', {name: 'Pan map'}));
    fireEvent.click(screen.getByText('Add'));

    expect(store.getActions()).toEqual([
      VisStateActions.addAnnotation({anchorPoint: [live.longitude, live.latitude]})
    ]);
    const [x, y] = viewport.project(store.getActions()[0].config.anchorPoint);
    expect(x).toBeCloseTo(500);
    expect(y).toBeCloseTo(300);
  });

  function renderSplitPanel(mapState: typeof INITIAL_MAP_STATE) {
    const store = mockStore({visState: INITIAL_VIS_STATE, mapState});
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <MapViewStateContextProvider mapState={mapState}>
            <AnnotationManager />
          </MapViewStateContextProvider>
        </Provider>
      </IntlWrapper>
    );
    return {store, add: screen.getByRole('button', {name: 'Add'})};
  }

  test('adds at the left camera center in Dual Map with independent cameras', () => {
    const left = {...INITIAL_MAP_STATE, longitude: 10, latitude: 20};
    const right = {...INITIAL_MAP_STATE, longitude: 100, latitude: 30};
    const {store, add} = renderSplitPanel({
      ...left,
      isSplit: true,
      mapSplitMode: MapSplitMode.DUAL_MAP,
      isViewportSynced: false,
      splitMapViewports: [left, right]
    });
    expect(screen.queryByRole('group', {name: 'Map pane'})).not.toBeInTheDocument();
    fireEvent.click(add);
    expect(store.getActions()).toEqual([
      VisStateActions.addAnnotation({anchorPoint: [left.longitude, left.latitude], mapIndex: 0})
    ]);
  });

  const swipeMap = {
    ...INITIAL_MAP_STATE,
    isSplit: true,
    mapSplitMode: MapSplitMode.SWIPE_COMPARE,
    width: 1600,
    height: 800,
    pitch: 42,
    bearing: 30
  };

  test.each([
    [25, 200],
    [75, 600]
  ])('adds inside the left pane with a %i%% swipe divider', (percentage, expectedX) => {
    const {store, add} = renderSplitPanel({...swipeMap, swipeComparePercentage: percentage});
    fireEvent.click(add);

    const {anchorPoint, mapIndex} = store.getActions()[0].config;
    expect(mapIndex).toBe(0);
    const [x, y] = new WebMercatorViewport(swipeMap).project(anchorPoint);
    expect(x).toBeCloseTo(expectedX);
    expect(y).toBeCloseTo(400);
  });

  test('adds on visible ground below the centerline of the left swipe pane', () => {
    const mapState = {
      ...swipeMap,
      longitude: 0,
      latitude: 0,
      zoom: 1,
      pitch: 45,
      bearing: 0,
      swipeComparePercentage: 15
    };
    const {store, add} = renderSplitPanel(mapState);
    expect(add).toBeEnabled();
    fireEvent.click(add);

    const [annotation] = visStateReducer(INITIAL_VIS_STATE, store.getActions()[0]).annotations;
    expect(annotation.mapIndex).toBe(0);
    const viewport = getViewportFromMapState(mapState) as MapViewport;
    const {x, y} = makeMarker(annotation, viewport);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(240);
    expect(y).toBeGreaterThan(mapState.height / 2);
    expect(y).toBeLessThan(mapState.height);
  });

  test.each([
    [0, 1],
    [100, 0]
  ])('adds to the exposed pane with a %i%% swipe divider', (percentage, expectedPane) => {
    const {store, add} = renderSplitPanel({...swipeMap, swipeComparePercentage: percentage});
    expect(add).toBeEnabled();
    fireEvent.click(add);
    const {anchorPoint, mapIndex} = store.getActions()[0].config;
    expect(mapIndex).toBe(expectedPane);
    const [x, y] = new WebMercatorViewport(swipeMap).project(anchorPoint);
    expect(x).toBeCloseTo(swipeMap.width / 2);
    expect(y).toBeCloseTo(swipeMap.height / 2);
  });

  test.each([
    [41.1, 0],
    [25, 1]
  ])('adds on visible globe surface with a %s%% divider', (percentage, expectedPane) => {
    const mapState = {
      ...swipeMap,
      globe: {...INITIAL_MAP_STATE.globe!, enabled: true},
      longitude: 0,
      latitude: 0,
      zoom: 1,
      pitch: 0,
      bearing: 0,
      swipeComparePercentage: percentage
    };
    const {store, add} = renderSplitPanel(mapState);
    fireEvent.click(add);
    const {anchorPoint, mapIndex} = store.getActions()[0].config;
    expect(mapIndex).toBe(expectedPane);
    const viewport = getViewportFromMapState(mapState) as MapViewport;
    const [x, y] = viewport.project(anchorPoint);
    const divider = (mapState.width * percentage) / 100;
    expect(x).toBeGreaterThan(expectedPane === 0 ? 0 : divider);
    expect(x).toBeLessThan(expectedPane === 0 ? divider : mapState.width);
    expect(y).toBeCloseTo(mapState.height / 2);
  });

  test('uses the saved left camera center when its live camera is unavailable', () => {
    const mapState = {
      ...INITIAL_MAP_STATE,
      isSplit: true,
      isViewportSynced: false,
      splitMapViewports: [{longitude: 85, latitude: -20}, INITIAL_MAP_STATE]
    };
    const store = mockStore({visState: INITIAL_VIS_STATE, mapState});
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );

    fireEvent.click(screen.getByRole('button', {name: 'Add'}));
    expect(store.getActions()).toEqual([
      VisStateActions.addAnnotation({anchorPoint: [85, -20], mapIndex: 0})
    ]);
  });

  function renderSplitRuler(mapSplitMode: MapSplitMode) {
    const store = createStore(keplerGlReducerCore);
    store.dispatch(MapStateActions.setMapSplitMode({mapSplitMode}));
    store.dispatch(
      VisStateActions.addAnnotation({
        kind: AnnotationKind.RULER,
        anchorPoint: [10, 20, 30],
        endPoint: [40, 50, 60],
        label: 'Measured span'
      })
    );
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );

    return store;
  }

  test.each([MapSplitMode.DUAL_MAP, MapSplitMode.SWIPE_COMPARE])(
    'selects Both, Right, and Left for one annotation in %s',
    mapSplitMode => {
      const store = renderSplitRuler(mapSplitMode);
      const original = store.getState().visState.annotations[0];
      const pane = within(screen.getByRole('group', {name: 'Map pane'}));
      const selector = pane.getByRole('button', {name: 'Left'});
      fireEvent.keyDown(selector, {key: 'Enter'});

      for (const choice of ['Both', 'Right', 'Left']) {
        if (choice !== 'Both') fireEvent.keyDown(selector, {key: 'Enter'});
        fireEvent.click(within(screen.getByRole('dialog', {hidden: true})).getByText(choice));
        expect(pane.getByRole('button', {name: choice})).toBeInTheDocument();
        expect(store.getState().visState.annotations).toHaveLength(1);
        expect(store.getState().visState.annotations[0]).toEqual({
          ...original,
          mapIndex: choice === 'Right' ? 1 : 0,
          ...(choice === 'Both' && {showOnBothMaps: true})
        });
      }
    }
  );

  test('returns to single-map adding after the right pane was selected', () => {
    const store = renderSplitRuler(MapSplitMode.DUAL_MAP);
    const pane = within(screen.getByRole('group', {name: 'Map pane'}));
    fireEvent.click(pane.getByText('Left'));
    fireEvent.click(within(screen.getByRole('dialog', {hidden: true})).getByText('Right'));
    act(() => {
      store.dispatch(MapStateActions.setMapSplitMode({mapSplitMode: MapSplitMode.SINGLE_MAP}));
    });

    expect(screen.queryByRole('group', {name: 'Map pane'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Add'}));
    const annotations = store.getState().visState.annotations;
    expect(annotations).toHaveLength(2);
    expect(annotations[0].mapIndex).toBeUndefined();
    expect(annotations[0].anchorPoint).toEqual([
      INITIAL_MAP_STATE.longitude,
      INITIAL_MAP_STATE.latitude
    ]);
  });

  test.each(['missing', 'invalid'])('falls back to the Redux center for a %s live camera', kind => {
    const store = mockStore({visState: INITIAL_VIS_STATE, mapState: INITIAL_MAP_STATE});
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          {kind === 'missing' ? (
            <AnnotationManager />
          ) : (
            <MapViewStateContext.Provider
              value={{
                getInternalViewState: () => ({...INITIAL_MAP_STATE, longitude: NaN}),
                setInternalViewState: jest.fn()
              }}
            >
              <AnnotationManager />
            </MapViewStateContext.Provider>
          )}
        </Provider>
      </IntlWrapper>
    );

    fireEvent.click(screen.getByText('Add'));

    expect(store.getActions()).toEqual([
      VisStateActions.addAnnotation({
        anchorPoint: [INITIAL_MAP_STATE.longitude, INITIAL_MAP_STATE.latitude]
      })
    ]);
  });
});

describe('AnnotationManager ruler settings', () => {
  test.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false]
  ])('renders independent custom text and distance switches (%s, %s)', (customText, distance) => {
    const store = mockStore(makeState(customText, distance));
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );

    const customTextSwitch = screen.getByRole('checkbox', {name: 'Custom Text'});
    const distanceSwitch = screen.getByRole('checkbox', {name: 'Distance'});

    expect(customTextSwitch).toHaveProperty('checked', customText);
    expect(distanceSwitch).toHaveProperty('checked', distance);
    for (const input of [customTextSwitch, distanceSwitch]) {
      expect(input.closest('label')).toHaveStyle({
        lineHeight: `${theme.switchHeight}px`,
        paddingLeft: `${theme.switchWidth - theme.switchLabelMargin}px`
      });
    }
  });

  test.each([true, false])('toggles each ruler switch independently from %s', checked => {
    const store = mockStore(makeState(checked, checked));
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );

    fireEvent.click(screen.getByText('Custom Text'));
    fireEvent.click(screen.getByText('Distance'));

    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {showCustomText: !checked}),
      VisStateActions.updateAnnotation('ruler-1', {showDistance: !checked})
    ]);
  });
});

describe('AnnotationManager type icons', () => {
  test.each([
    [AnnotationKind.TEXT, 'Text', AnnotationKind.POINT, 'Point'],
    [AnnotationKind.POINT, 'Point', AnnotationKind.ARROW, 'Arrow'],
    [AnnotationKind.ARROW, 'Arrow', AnnotationKind.CIRCLE, 'Circle'],
    [AnnotationKind.CIRCLE, 'Circle', AnnotationKind.RULER, 'Ruler'],
    [AnnotationKind.RULER, 'Ruler', AnnotationKind.TEXT, 'Text']
  ] as const)(
    '%s type icon is highlighted and supports switching',
    (kind, label, nextKind, nextLabel) => {
      const state = makeState(true, true);
      Object.assign(state.visState.annotations[0], {kind, armLength: 50, angle: -45});
      const store = mockStore(state);
      renderWithTheme(
        <IntlWrapper>
          <Provider store={store}>
            <AnnotationManager />
          </Provider>
        </IntlWrapper>
      );

      const group = screen.getByRole('group', {name: 'Type'});
      const buttons = within(group).getAllByRole('button');
      expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual([
        'Text',
        'Point',
        'Arrow',
        'Circle',
        'Ruler'
      ]);
      expect(screen.queryByText('Type')).not.toBeInTheDocument();
      expect(group).toHaveStyle({width: '100%', height: theme.inputBoxHeight});
      expect(within(group).getAllByRole('button', {pressed: true})).toEqual([
        within(group).getByRole('button', {name: label})
      ]);
      expect(within(group).getByRole('button', {name: label})).toHaveStyle({
        color: theme.switchTrackBgdActive,
        borderColor: theme.switchTrackBgdActive
      });
      for (const button of buttons) {
        expect(button).toHaveStyle({flex: '1', height: '100%', padding: '0'});
        expect(button).toHaveAttribute('type', 'button');
        expect(button.querySelector('svg')).toBeInTheDocument();
      }

      fireEvent.click(within(group).getByRole('button', {name: nextLabel}));
      expect(store.getActions()).toEqual([
        VisStateActions.updateAnnotation('ruler-1', {kind: nextKind})
      ]);
    }
  );

  test('supports keyboard activation of type icons', async () => {
    const user = userEvent.setup();
    const store = mockStore(makeState(true, true));
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );

    screen.getByRole('button', {name: 'Text'}).focus();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(screen.getByRole('button', {name: 'Point'})).toHaveFocus();
    await user.keyboard(' ');

    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {kind: AnnotationKind.TEXT}),
      VisStateActions.updateAnnotation('ruler-1', {kind: AnnotationKind.POINT})
    ]);
  });
});

test('a long annotation list scrolls instead of squashing its rows', () => {
  const state = makeState(true, true);
  const [ruler] = state.visState.annotations;
  state.visState.annotations = Array.from({length: 15}, (_, index) => ({
    ...ruler,
    id: `ruler-${index + 1}`,
    label: `Annotation ${index + 1}`
  }));
  const {container} = renderWithTheme(
    <IntlWrapper>
      <Provider store={mockStore(state)}>
        <AnnotationManager />
      </Provider>
    </IntlWrapper>
  );

  // jsdom has no layout, so check the styles that decide between shrinking and scrolling.
  const rows = Array.from(
    container.querySelectorAll('.annotation-panel__header__actions'),
    (actions: Element) => actions.parentElement?.parentElement as HTMLElement
  );
  expect(rows).toHaveLength(15);
  for (const row of rows) {
    expect(row).toHaveStyle({flexShrink: '0'});
  }
  expect(rows[0].parentElement).toHaveStyle({overflowY: 'auto'});
});

describe('Scrolling the selected annotation into view', () => {
  const LIST_TOP = 100;
  const LIST_HEIGHT = 200;
  const HEADER_HEIGHT = 40;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Renders 15 rows with a stand-in for layout, which jsdom does not have. */
  function renderList(settingsHeight = 100) {
    const [ruler] = makeState(true, true).visState.annotations;
    const initialState = {
      visState: {
        ...INITIAL_VIS_STATE,
        annotations: Array.from({length: 15}, (_, index) => ({
          ...ruler,
          id: `ruler-${index + 1}`,
          label: `Annotation ${index + 1}`
        }))
      } as ReturnType<typeof visStateReducer>,
      mapState: INITIAL_MAP_STATE
    };
    const store = createStore(
      (state: typeof initialState = initialState, action: AnyAction): typeof initialState => ({
        ...state,
        visState: visStateReducer(state.visState, action as Parameters<typeof visStateReducer>[1])
      })
    );
    const {container} = renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    const list = container.querySelector('.annotation-panel__header__actions')?.parentElement
      ?.parentElement?.parentElement as HTMLElement;

    const makeRect = (top: number, height: number) =>
      ({top, height, bottom: top + height} as DOMRect);
    const rowHeight = (row: Element) =>
      HEADER_HEIGHT + (row.childElementCount > 1 ? settingsHeight : 0);
    jest
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this === list) return makeRect(LIST_TOP, LIST_HEIGHT);
        const rows = Array.from(list.children);
        const index = rows.findIndex(row => row.contains(this));
        if (index < 0) return makeRect(0, 0);
        const top = rows
          .slice(0, index)
          .reduce((y, row) => y + rowHeight(row), LIST_TOP - list.scrollTop);
        const height = this === rows[index] ? rowHeight(rows[index]) : HEADER_HEIGHT;
        return makeRect(top, height);
      });

    const dispatch = (action: AnyAction) => act(() => void store.dispatch(action));
    return {list, dispatch};
  }

  test.each([
    ['added', () => VisStateActions.addAnnotation({anchorPoint: [0, 0]})],
    ['duplicated', () => VisStateActions.duplicateAnnotation('ruler-12')]
  ])('scrolls up to the %s annotation', (_, makeAction) => {
    const {list, dispatch} = renderList();
    list.scrollTop = 400;
    dispatch(makeAction());
    expect(list.scrollTop).toBe(0);
  });

  test('scrolls down until the row and its settings fit', () => {
    const {list, dispatch} = renderList();
    dispatch(VisStateActions.setSelectedAnnotation('ruler-10'));
    // Nine headers, then the 140px selected row, end at the bottom of the 200px list.
    expect(list.scrollTop).toBe(9 * HEADER_HEIGHT + 140 - LIST_HEIGHT);
  });

  test('keeps the header visible when the row is taller than the list', () => {
    const {list, dispatch} = renderList(500);
    dispatch(VisStateActions.setSelectedAnnotation('ruler-10'));
    expect(list.scrollTop).toBe(9 * HEADER_HEIGHT);
  });

  test('stays put when the row is already visible or the selection is cleared', () => {
    const {list, dispatch} = renderList();
    list.scrollTop = 110;
    dispatch(VisStateActions.setSelectedAnnotation('ruler-5'));
    expect(list.scrollTop).toBe(110);
    dispatch(VisStateActions.setSelectedAnnotation(null));
    expect(list.scrollTop).toBe(110);
  });

  test('does not scroll again when the selected annotation is edited', () => {
    const {list, dispatch} = renderList();
    dispatch(VisStateActions.setSelectedAnnotation('ruler-10'));
    list.scrollTop = 0;
    dispatch(VisStateActions.updateAnnotation('ruler-10', {label: 'Renamed'}));
    expect(screen.getByText('Renamed')).toBeInTheDocument();
    expect(list.scrollTop).toBe(0);
  });

  test('moves only the list, not the containers around it', () => {
    const {list, dispatch} = renderList();
    dispatch(VisStateActions.setSelectedAnnotation('ruler-10'));
    expect(list.scrollTop).toBeGreaterThan(0);
    for (let element = list.parentElement; element; element = element.parentElement) {
      expect(element.scrollTop).toBe(0);
    }
  });
});

test('text annotations do not offer unused line styling', () => {
  const state = makeState(true, true);
  Object.assign(state.visState.annotations[0], {kind: AnnotationKind.TEXT});
  const store = mockStore(state);
  renderWithTheme(
    <IntlWrapper>
      <Provider store={store}>
        <AnnotationManager />
      </Provider>
    </IntlWrapper>
  );

  expect(screen.queryByRole('slider', {name: 'Line Width'})).not.toBeInTheDocument();
  expect(screen.queryByText('Color', {exact: true})).not.toBeInTheDocument();
});

describe('AnnotationManager line width slider', () => {
  const renderSlider = (lineWidth = 2) => {
    const state = makeState(true, true);
    state.visState.annotations[0].lineWidth = lineWidth;
    const store = mockStore(state);
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    return {store, slider: screen.getByRole('slider', {name: 'Line Width'})};
  };

  test.each([1, 2, 10])('displays the saved %spx width and slider bounds', width => {
    const {slider} = renderSlider(width);

    expect(slider).toHaveAttribute('aria-valuemin', '1');
    expect(slider).toHaveAttribute('aria-valuemax', '10');
    expect(slider).toHaveAttribute('aria-valuenow', String(width));
    expect(slider).toHaveAttribute('aria-valuetext', `${width}px`);
    expect(within(slider).getByText(`${width}px`)).toBeInTheDocument();
    expect(slider).toHaveStyle({
      flex: '1',
      minWidth: '0',
      marginLeft: '36px',
      height: theme.inputBoxHeightSmall
    });
  });

  test.each([
    {key: 'ArrowLeft', width: 2, next: 1},
    {key: 'ArrowDown', width: 2, next: 1},
    {key: 'ArrowRight', width: 2, next: 3},
    {key: 'ArrowUp', width: 2, next: 3},
    {key: 'Home', width: 6, next: 1},
    {key: 'End', width: 6, next: 10},
    {key: 'ArrowLeft', width: 1, next: 1},
    {key: 'ArrowRight', width: 10, next: 10}
  ])('handles $key at $width px without exceeding the bounds', ({key, width, next}) => {
    const {store, slider} = renderSlider(width);
    slider.focus();
    expect(slider).toHaveFocus();

    fireEvent.keyDown(slider, {key});

    expect(store.getActions()).toEqual(
      next === width ? [] : [VisStateActions.updateAnnotation('ruler-1', {lineWidth: next})]
    );
  });

  test('ignores keys unrelated to width adjustment', () => {
    const {store, slider} = renderSlider();
    fireEvent.keyDown(slider, {key: 'Enter'});
    expect(store.getActions()).toEqual([]);
  });

  test.each([
    [-10, 1],
    [30, 4],
    [45, 6],
    [120, 10]
  ])('drags to %s and applies the nearest valid width %s', (clientX, width) => {
    const {store, slider} = renderSlider();
    const track = slider.querySelector('.kg-slider')!;
    Object.defineProperty(track, 'offsetWidth', {configurable: true, value: 90});
    const handle = slider.querySelectorAll('.kg-range-slider__handle')[1];

    fireEvent.mouseDown(handle);
    fireEvent.mouseMove(document, {clientX});
    fireEvent.mouseUp(document);

    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {lineWidth: width})
    ]);
  });
});

describe('AnnotationManager selectors', () => {
  const renderCaption = (
    changes: Partial<Annotation> = {},
    withDatasets = true,
    layers: any[] = [],
    filters: any[] = []
  ) => {
    const state = makeState(true, true);
    const store = mockStore({
      ...state,
      visState: {
        ...state.visState,
        annotations: [{...state.visState.annotations[0], kind: AnnotationKind.TEXT, ...changes}],
        layers,
        filters,
        datasets: withDatasets
          ? {
              first: {id: 'first', label: 'Monarchs', fields: [{name: 'income', type: 'integer'}]},
              second: {id: 'second', label: 'Sightings'}
            }
          : {}
      }
    });
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    return store;
  };

  const viewport = {anchor: 'top-left' as const, margin: [24, 24] as [number, number]};

  test('opts geographic text into a viewport caption without changing its text', () => {
    const store = renderCaption();
    expect(screen.queryByRole('spinbutton', {name: 'Horizontal margin'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Geographic'));
    fireEvent.click(screen.getByText('Viewport'));
    expect(store.getActions()).toEqual([VisStateActions.updateAnnotation('ruler-1', {viewport})]);
  });

  test('returns a caption to geographic placement without clearing its readout', () => {
    const store = renderCaption({viewport, readout: {type: 'time'}});
    fireEvent.click(screen.getByText('Viewport'));
    fireEvent.click(screen.getByText('Geographic'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {viewport: undefined})
    ]);
  });

  test('changes the viewport anchor and margins independently', () => {
    const store = renderCaption({viewport});
    expect(screen.queryByText('Text Side')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Top left'));
    fireEvent.click(screen.getByText('Bottom right'));
    const horizontal = screen.getByRole('spinbutton', {name: 'Horizontal margin'});
    const vertical = screen.getByRole('spinbutton', {name: 'Vertical margin'});
    fireEvent.change(horizontal, {target: {value: '0'}});
    fireEvent.blur(horizontal);
    fireEvent.change(vertical, {target: {value: '48'}});
    fireEvent.blur(vertical);
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {
        viewport: {...viewport, anchor: 'bottom-right'}
      }),
      VisStateActions.updateAnnotation('ruler-1', {viewport: {...viewport, margin: [0, 24]}}),
      VisStateActions.updateAnnotation('ruler-1', {viewport: {...viewport, margin: [24, 48]}})
    ]);
  });

  test.each(['', '-1'])('rejects an invalid caption margin %s', value => {
    const store = renderCaption({viewport});
    const input = screen.getByRole('spinbutton', {name: 'Horizontal margin'});
    fireEvent.change(input, {target: {value}});
    fireEvent.blur(input);
    expect(input).toHaveValue(24);
    expect(store.getActions()).toEqual([]);
  });

  test.each([
    ['Timeline date', {type: 'time', format: 'YYYY-MM-DD'}],
    ['Filtered count', {type: 'count', dataId: 'first'}]
  ])('selects %s content', (content, readout) => {
    const store = renderCaption({viewport});
    fireEvent.click(screen.getByText('Static text'));
    fireEvent.click(screen.getByText(content as string));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {readout} as Partial<Annotation>)
    ]);
  });

  test.each([
    AnnotationKind.POINT,
    AnnotationKind.ARROW,
    AnnotationKind.CIRCLE,
    AnnotationKind.RULER
  ])('sets dynamic content on a geographic %s annotation', kind => {
    const store = renderCaption({kind});
    fireEvent.click(screen.getByText('Static text'));
    fireEvent.click(screen.getByText('Timeline date'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {readout: {type: 'time', format: 'YYYY-MM-DD'}})
    ]);
  });

  test('does not offer dynamic content while a ruler caption is hidden', () => {
    renderCaption({kind: AnnotationKind.RULER, showCustomText: false} as Partial<Annotation>);
    expect(screen.queryByText('Static text')).not.toBeInTheDocument();
  });

  test('changes the date format and returns to static text', () => {
    const store = renderCaption({viewport, readout: {type: 'time', format: 'YYYY-MM-DD'}});
    const input = screen.getByRole('textbox', {name: 'Date format (UTC)'});
    fireEvent.change(input, {target: {value: ''}});
    expect(store.getActions()).toEqual([]);
    fireEvent.change(input, {
      target: {value: 'MMM YYYY'}
    });
    expect(store.getActions()).toEqual([]);
    fireEvent.blur(input);
    fireEvent.click(screen.getByText('Timeline date'));
    fireEvent.click(screen.getByText('Static text'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {readout: {type: 'time', format: 'MMM YYYY'}}),
      VisStateActions.updateAnnotation('ruler-1', {readout: undefined})
    ]);
  });

  test('clearing the date format restores the default while preserving the time source', () => {
    const store = renderCaption({viewport, readout: {type: 'time', format: 'MMM YYYY'}});
    const input = screen.getByRole('textbox', {name: 'Date format (UTC)'});
    fireEvent.change(input, {target: {value: ''}});
    fireEvent.blur(input);
    expect(input).toHaveValue('YYYY-MM-DD');
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {readout: {type: 'time', format: undefined}})
    ]);
  });

  test('rejects an oversized date format without changing the time source', () => {
    const store = renderCaption({viewport, readout: {type: 'time', format: 'MMM YYYY'}});
    const input = screen.getByRole('textbox', {name: 'Date format (UTC)'});
    fireEvent.change(input, {target: {value: 'Y'.repeat(129)}});
    fireEvent.blur(input);
    expect(input).toHaveValue('MMM YYYY');
    expect(store.getActions()).toEqual([]);
  });

  test('does not offer presentation templates', () => {
    renderCaption();
    expect(screen.getByRole('button', {name: 'Add'})).toBeInTheDocument();
    for (const name of ['Presentation', ...presentationTemplates]) {
      expect(screen.queryByRole('button', {name})).not.toBeInTheDocument();
    }
  });

  test('progress uses the layer-only export duration', () => {
    const layers = [
      {
        id: 'l',
        config: {
          label: 'Ridge',
          isVisible: true,
          propertyTransitions: {
            opacity: [
              {
                id: 'fade',
                startTimeMs: 0,
                endTimeMs: 10000,
                startValue: 0,
                endValue: 1,
                easing: 'linear'
              }
            ]
          }
        }
      }
    ];
    const store = renderCaption({viewport}, true, layers);
    fireEvent.keyDown(screen.getByRole('button', {name: 'Content'}), {key: 'Enter'});
    fireEvent.click(screen.getByText('Progress'));
    expect(store.getActions()[0]).toEqual(
      VisStateActions.updateAnnotation('ruler-1', {readout: {type: 'progress', durationMs: 10000}})
    );
  });

  test('choosing a numeric aggregation keeps its dataset and field', () => {
    const readout = {
      type: 'aggregate' as const,
      dataId: 'first',
      field: 'income',
      operation: 'sum' as const
    };
    const store = renderCaption({viewport, readout});
    for (const name of ['Field', 'Operation', 'Scope', 'Format']) {
      expect(screen.getByRole('button', {name})).toHaveAttribute('tabindex', '0');
    }
    fireEvent.click(screen.getByText('sum'));
    fireEvent.click(screen.getByText('average'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {readout: {...readout, operation: 'average'}})
    ]);
  });

  test('selects the other bound of the same numeric filter', () => {
    const readout = {type: 'range', filterId: 'depth', property: 'rangeMin'} as const;
    const store = renderCaption(
      {viewport, readout},
      true,
      [],
      [{id: 'depth', type: 'range', name: ['elevation'], value: [0, 4], domain: [-5, 4]}]
    );
    fireEvent.click(screen.getByText('elevation / Lower bound'));
    fireEvent.click(screen.getByText('elevation / Upper bound'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {readout: {...readout, property: 'rangeMax'}})
    ]);
  });

  test('changes the dataset used by a filtered count', () => {
    const store = renderCaption({viewport, readout: {type: 'count', dataId: 'first'}});
    fireEvent.click(screen.getByText('Monarchs'));
    fireEvent.click(screen.getByText('Sightings'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {readout: {type: 'count', dataId: 'second'}})
    ]);
  });

  const backgroundKinds = [
    AnnotationKind.TEXT,
    AnnotationKind.POINT,
    AnnotationKind.ARROW,
    AnnotationKind.CIRCLE,
    AnnotationKind.RULER
  ];
  test.each(backgroundKinds)('enables a background from the collapsed header for %s', kind => {
    const store = renderCaption({kind});
    const group = screen.getByRole('button', {name: 'Background'});
    const toggle = within(group).getByRole('checkbox', {name: 'Background'});
    expect(toggle).not.toBeChecked();
    expect(group).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Background opacity')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Label background')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button', {name: 'Elevation'})).toHaveLength(
      kind === AnnotationKind.POINT ? 1 : 0
    );
    fireEvent.click(group);
    expect(screen.getByLabelText('Background opacity')).toHaveValue(0.7);
    expect(screen.getByLabelText('Background opacity')).toBeDisabled();
    expect(screen.getByLabelText('Padding (px)')).toHaveValue(8);
    expect(screen.getByLabelText('Padding (px)')).toBeDisabled();
    expect(screen.getByText('Background color')).toBeVisible();
    fireEvent.click(group);
    fireEvent.click(toggle);
    expect(group).toHaveAttribute('aria-expanded', 'false');
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {
        labelBackground: {color: '#000000', opacity: 0.7, padding: 8}
      })
    ]);
  });
  test.each(backgroundKinds)('groups and edits existing background settings for %s', kind => {
    const labelBackground = {color: '#123456', opacity: 0.7, padding: 8};
    const store = renderCaption({kind, labelBackground});
    const group = screen.getByRole('button', {name: 'Background'});
    const toggle = within(group).getByRole('checkbox', {name: 'Background'});
    expect(toggle).toBeChecked();
    expect(group).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Background opacity')).not.toBeInTheDocument();
    fireEvent.click(group);
    expect(screen.queryByLabelText('Label background')).not.toBeInTheDocument();
    expect(screen.getByText('Background color')).toBeInTheDocument();
    expect(screen.getByLabelText('Background opacity')).toHaveValue(0.7);
    expect(screen.getByLabelText('Padding (px)')).toHaveValue(8);
    fireEvent.change(screen.getByLabelText('Background opacity'), {target: {value: '0.4'}});
    fireEvent.blur(screen.getByLabelText('Background opacity'));
    fireEvent.change(screen.getByLabelText('Padding (px)'), {target: {value: '12'}});
    fireEvent.blur(screen.getByLabelText('Padding (px)'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {
        labelBackground: {...labelBackground, opacity: 0.4}
      }),
      VisStateActions.updateAnnotation('ruler-1', {
        labelBackground: {...labelBackground, padding: 12}
      })
    ]);
    store.clearActions();
    fireEvent.click(group);
    fireEvent.click(toggle);
    expect(group).toHaveAttribute('aria-expanded', 'false');
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {labelBackground: undefined})
    ]);
  });

  test.each(backgroundKinds)('sets the text color of %s without changing its line color', kind => {
    const store = renderCaption({kind, label: 'Measured span', lineColor: '#112233'});
    fireEvent.click(screen.getByRole('button', {name: 'Text Color'}));
    fireEvent.click(screen.getByText('Color Picker'));
    fireEvent.change(screen.getByLabelText('hex'), {target: {value: '#FF8800'}});
    const [action] = store.getActions();
    expect(Object.keys(action.config)).toEqual(['editorState']);
    expect(
      describeAnnotationText({
        label: 'Measured span',
        editorState: action.config.editorState
      }).textColor?.toLowerCase()
    ).toBe('#ff8800');
    expect(getAnnotationText({label: '', editorState: action.config.editorState})).toBe(
      'Measured span'
    );
  });

  test.each([
    [undefined, 'rgb(255, 255, 255)'],
    ['font-size: 20px; background-color: #000000; color: #ff8800;', 'rgb(255, 136, 0)'],
    ['color: rgb(1, 2, 3)', 'rgb(1, 2, 3)'],
    ['color: rgba(255, 0, 0, 0.25)', 'rgba(255, 0, 0, 0.25)']
  ])('shows the current text color for style %s', (style, backgroundColor) => {
    const children = [{type: 'text', version: 1, text: 'Label', style}];
    renderCaption({
      ...(style && {
        editorState: {root: {type: 'root', children: [{type: 'paragraph', children}]}}
      })
    });
    expect(screen.getByRole('button', {name: 'Text Color'}).firstChild).toHaveStyle({
      backgroundColor
    });
  });

  test('picks a line color from the keyboard and returns focus to its button', async () => {
    const user = userEvent.setup();
    const store = renderCaption({kind: AnnotationKind.POINT, lineColor: '#112233'});
    const button = screen.getByRole('button', {name: 'Color', expanded: false});
    act(() => button.focus());
    await user.keyboard('{Enter}');
    const dialog = screen.getByRole('dialog', {name: 'Color'});
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    // The palette has hundreds of swatches; checking each one's visibility can time out in CI.
    const [swatch] = within(dialog).getAllByRole('option', {hidden: true});
    act(() => swatch.focus());
    await user.keyboard('{Enter}');
    expect(store.getActions()[0].config).toEqual({
      lineColor: swatch.getAttribute('aria-label')
    });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button).toHaveFocus();
  });

  test('starts the palette from the default when a text color cannot be converted', () => {
    const style = 'color: rgb(255 128 0)';
    const children = [{type: 'text', version: 1, text: 'Label', style}];
    renderCaption({
      editorState: {root: {type: 'root', children: [{type: 'paragraph', children}]}}
    });
    fireEvent.click(screen.getByRole('button', {name: 'Text Color'}));
    fireEvent.click(screen.getByText('Color Picker'));
    expect((screen.getByLabelText('hex') as HTMLInputElement).value).toMatch(/^#?ffffff$/i);
  });

  test('does not offer a count without a dataset', () => {
    renderCaption({viewport}, false);
    fireEvent.click(screen.getByText('Static text'));
    expect(screen.queryByText('Filtered count')).not.toBeInTheDocument();
  });

  test.each([AnnotationKind.RULER, AnnotationKind.POINT])(
    'uses consistent row height and spacing for %s options',
    kind => {
      const state = makeState(true, true);
      Object.assign(state.visState.annotations[0], {kind, armLength: 50, angle: -45});
      const store = mockStore(state);
      renderWithTheme(
        <IntlWrapper>
          <Provider store={store}>
            <AnnotationManager />
          </Provider>
        </IntlWrapper>
      );

      const labels =
        kind === AnnotationKind.RULER
          ? ['Line Width', 'Color', 'Custom Text', 'Distance', 'Content']
          : ['Line Width', 'Color', 'Text Side', 'Placement', 'Content'];
      labels.forEach(label => {
        expect(screen.getByText(label).parentElement).toHaveStyle({
          minHeight: theme.inputBoxHeightSmall,
          alignItems: 'center',
          marginBottom: '8px'
        });
      });
    }
  );

  test('keeps color picker and selectors compact with matching widths', () => {
    const state = makeState(true, true);
    Object.assign(state.visState.annotations[0], {
      kind: AnnotationKind.POINT,
      armLength: 50,
      angle: -45
    });
    const store = mockStore(state);
    const {container} = renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    const selector = container.querySelector('.item-selector');
    const colorButton = screen.getByRole('button', {name: 'Color'});

    expect(selector).toHaveStyle({width: '100px'});
    for (const dropdown of container.querySelectorAll('.item-selector__dropdown')) {
      expect(dropdown).toHaveStyle({height: theme.inputBoxHeightSmall, boxSizing: 'border-box'});
    }
    expect(colorButton.parentElement).toHaveStyle({width: '100px'});
    expect(colorButton).toHaveStyle({
      width: '100%',
      height: theme.inputBoxHeightSmall,
      padding: '4px 5px 4px 10px',
      boxSizing: 'border-box'
    });
  });

  test.each(['Right', 'Above'])(
    'keeps %s unchanged when Enter is pressed without choosing an option',
    current => {
      const state = makeState(true, true);
      Object.assign(state.visState.annotations[0], {
        kind: AnnotationKind.POINT,
        armLength: 50,
        angle: -45
      });
      const store = mockStore(state);
      renderWithTheme(
        <IntlWrapper>
          <Provider store={store}>
            <AnnotationManager />
          </Provider>
        </IntlWrapper>
      );

      fireEvent.click(screen.getByText(current));
      fireEvent.keyDown(document.activeElement!, {key: 'Enter', keyCode: 13});

      expect(store.getActions()).toEqual([]);
      expect(screen.getByText(current)).toBeInTheDocument();
    }
  );

  test.each([
    {
      current: 'Right',
      next: 'Left',
      changes: {textSide: 'left', textVerticalPosition: 'above', angle: -135}
    },
    {
      current: 'Above',
      next: 'Below',
      changes: {textSide: 'right', textVerticalPosition: 'below', angle: 45}
    }
  ] as const)(
    'changes $current to $next through a kepler.gl selector',
    ({current, next, changes}) => {
      const state = makeState(true, true);
      const store = mockStore({
        ...state,
        visState: {
          ...state.visState,
          annotations: [
            {
              ...state.visState.annotations[0],
              kind: AnnotationKind.POINT,
              armLength: 50,
              angle: -45
            }
          ]
        }
      });
      const {container} = renderWithTheme(
        <IntlWrapper>
          <Provider store={store}>
            <AnnotationManager />
          </Provider>
        </IntlWrapper>
      );

      expect(container.querySelector('select')).not.toBeInTheDocument();
      fireEvent.click(screen.getByText(current));
      expect(screen.queryByPlaceholderText('Search')).not.toBeInTheDocument();
      fireEvent.click(screen.getByText(next));

      expect(store.getActions()).toEqual([VisStateActions.updateAnnotation('ruler-1', changes)]);
      expect(screen.queryByText(next)).not.toBeInTheDocument();
    }
  );

  test('opts a legacy ruler into styled distance without changing its text or endpoints', () => {
    const store = mockStore(makeState(false, true));
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.queryByLabelText('Offset (px)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Styled distance'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {rulerStyle: {...DEFAULT_RULER_STYLE}})
    ]);
  });

  test('dashes a legacy ruler without opting it into styled distance', async () => {
    const store = mockStore(makeState(false, true));
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.queryByLabelText('Dash scale')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Solid'));
    await userEvent.click(screen.getByText('Dashed'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {
        lineStyle: {dash: 'dashed', dashScale: 1, cap: 'round'}
      })
    ]);
  });

  test('edits dash scale and line ends, and returns to a solid line', async () => {
    const state = makeState(false, true);
    const lineStyle = {dash: 'dotted', dashScale: 1, cap: 'round'} as const;
    Object.assign(state.visState.annotations[0], {lineStyle});
    const store = mockStore(state);
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    fireEvent.change(screen.getByLabelText('Dash scale'), {target: {value: '2'}});
    fireEvent.blur(screen.getByLabelText('Dash scale'));
    fireEvent.change(screen.getByLabelText('Dash scale'), {target: {value: '5'}});
    fireEvent.blur(screen.getByLabelText('Dash scale'));
    await userEvent.click(screen.getByText('Round'));
    await userEvent.click(screen.getByText('Flat'));
    await userEvent.click(screen.getByText('Dotted'));
    await userEvent.click(screen.getByText('Solid'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {lineStyle: {...lineStyle, dashScale: 2}}),
      VisStateActions.updateAnnotation('ruler-1', {lineStyle: {...lineStyle, cap: 'butt'}}),
      VisStateActions.updateAnnotation('ruler-1', {lineStyle: undefined})
    ]);
  });

  test('switches a ruler to arrows and adjusts them', async () => {
    const state = makeState(false, true);
    const store = mockStore(state);
    const panel = (
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    const {unmount} = renderWithTheme(panel);
    expect(screen.queryByLabelText('Arrow size')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Solid'));
    await userEvent.click(screen.getByText('Arrows'));
    const lineStyle = {dash: 'arrows', dashScale: 1, cap: 'round'} as const;
    expect(store.getActions()).toEqual([VisStateActions.updateAnnotation('ruler-1', {lineStyle})]);
    unmount();
    store.clearActions();

    Object.assign(state.visState.annotations[0], {lineStyle});
    renderWithTheme(panel);
    expect(screen.queryByLabelText('Dash scale')).not.toBeInTheDocument();
    for (const name of ['Arrow size', 'Arrow width', 'Arrow spacing']) {
      fireEvent.change(screen.getByLabelText(name), {target: {value: '2'}});
      fireEvent.blur(screen.getByLabelText(name));
    }
    expect(store.getActions()).toEqual(
      ['arrowScale', 'arrowWidth', 'arrowSpacing'].map(key =>
        VisStateActions.updateAnnotation('ruler-1', {lineStyle: {...lineStyle, [key]: 2}})
      )
    );
  });

  test('adds an end marker to a solid line without dropping the line style', async () => {
    const store = mockStore(makeState(false, true));
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.queryByLabelText('Marker size')).not.toBeInTheDocument();
    const endRow = screen.getByText('End marker').parentElement as HTMLElement;
    await userEvent.click(within(endRow).getByText('None'));
    await userEvent.click(screen.getByText('Arrow'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {
        lineStyle: {dash: 'solid', dashScale: 1, cap: 'round', endMarker: 'arrow'}
      })
    ]);
  });

  test('sizes markers and restores a plain line once the last marker is removed', async () => {
    const state = makeState(false, true);
    const lineStyle = {dash: 'solid', dashScale: 1, cap: 'round', startMarker: 'dot'} as const;
    Object.assign(state.visState.annotations[0], {lineStyle});
    const store = mockStore(state);
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    fireEvent.change(screen.getByLabelText('Marker size'), {target: {value: '2'}});
    fireEvent.blur(screen.getByLabelText('Marker size'));
    const startRow = screen.getByText('Start marker').parentElement as HTMLElement;
    await userEvent.click(within(startRow).getByText('Dot'));
    // The end marker shows None too; pick the option from the open list.
    const noneOption = screen
      .getAllByText('None')
      .find(option => !option.closest('.item-selector__dropdown__value'));
    await userEvent.click(noneOption as HTMLElement);
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {lineStyle: {...lineStyle, markerScale: 2}}),
      VisStateActions.updateAnnotation('ruler-1', {lineStyle: undefined})
    ]);
  });

  test('smooths a multi-segment ruler, sets how much, and offers no curve for one segment', () => {
    const state = makeState(false, true);
    Object.assign(state.visState.annotations[0], {waypoints: [[1, 1]]});
    const store = mockStore(state);
    const view = renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.queryByLabelText('Smoothness')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Smooth curve'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {smoothing: DEFAULT_RULER_SMOOTHING})
    ]);
    view.unmount();

    const smooth = makeState(false, true);
    Object.assign(smooth.visState.annotations[0], {waypoints: [[1, 1]], smoothing: 0.5});
    const smoothStore = mockStore(smooth);
    const smoothView = renderWithTheme(
      <IntlWrapper>
        <Provider store={smoothStore}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    fireEvent.change(screen.getByLabelText('Smoothness'), {target: {value: '0.8'}});
    fireEvent.blur(screen.getByLabelText('Smoothness'));
    fireEvent.click(screen.getByLabelText('Smooth curve'));
    expect(smoothStore.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {smoothing: 0.8}),
      VisStateActions.updateAnnotation('ruler-1', {smoothing: undefined})
    ]);
    smoothView.unmount();

    // One straight segment has no corner to round.
    renderWithTheme(
      <IntlWrapper>
        <Provider store={mockStore(makeState(false, true))}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.queryByLabelText('Smooth curve')).not.toBeInTheDocument();
  });

  test('bends every segment into an arc, sets how far, and gives way to smoothing', () => {
    const state = makeState(false, true);
    Object.assign(state.visState.annotations[0], {waypoints: [[1, 1]]});
    const store = mockStore(state);
    const view = renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.queryByLabelText('Curvature')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Arc'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {
        segmentCurvature: [DEFAULT_RULER_CURVATURE, DEFAULT_RULER_CURVATURE]
      })
    ]);
    view.unmount();

    const arcs = makeState(false, true);
    Object.assign(arcs.visState.annotations[0], {waypoints: [[1, 1]], segmentCurvature: [0, 0.4]});
    const arcStore = mockStore(arcs);
    const arcView = renderWithTheme(
      <IntlWrapper>
        <Provider store={arcStore}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.getByLabelText('Curvature')).toHaveValue(0.4);
    fireEvent.change(screen.getByLabelText('Curvature'), {target: {value: '-0.3'}});
    fireEvent.blur(screen.getByLabelText('Curvature'));
    fireEvent.click(screen.getByLabelText('Arc'));
    expect(arcStore.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {segmentCurvature: [-0.3, -0.3]}),
      VisStateActions.updateAnnotation('ruler-1', {segmentCurvature: undefined})
    ]);
    arcView.unmount();

    // Smoothing a path through waypoints takes precedence over its arcs.
    const smooth = makeState(false, true);
    Object.assign(smooth.visState.annotations[0], {
      waypoints: [[1, 1]],
      segmentCurvature: [0.4],
      smoothing: 0.5
    });
    renderWithTheme(
      <IntlWrapper>
        <Provider store={mockStore(smooth)}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.getByLabelText('Arc')).toBeDisabled();
    expect(screen.queryByLabelText('Curvature')).not.toBeInTheDocument();
  });

  test('offers no dimension line for a multi-segment ruler', () => {
    const state = makeState(false, true);
    Object.assign(state.visState.annotations[0], {
      rulerStyle: {...DEFAULT_RULER_STYLE},
      waypoints: [[1, 1]]
    });
    renderWithTheme(
      <IntlWrapper>
        <Provider store={mockStore(state)}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    expect(screen.getByLabelText('Offset (px)')).toBeInTheDocument();
    expect(screen.queryByLabelText('Dimension line')).not.toBeInTheDocument();
  });

  test('edits ruler formatting, dimension geometry, endpoint names and shared background with native controls', async () => {
    const state = makeState(false, true);
    const rulerStyle = {...DEFAULT_RULER_STYLE, offset: 24, prefix: 'Span '};
    const labelBackground = {color: '#000000', opacity: 0.7, padding: 8};
    Object.assign(state.visState.annotations[0], {rulerStyle, labelBackground});
    const store = mockStore(state);
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    fireEvent.change(screen.getByLabelText('Offset (px)'), {target: {value: '40'}});
    fireEvent.blur(screen.getByLabelText('Offset (px)'));
    fireEvent.click(screen.getByLabelText('Dimension line'));
    fireEvent.change(screen.getByLabelText('Start name'), {target: {value: 'A'}});
    fireEvent.click(screen.getByRole('button', {name: 'Background'}));
    fireEvent.change(screen.getByLabelText('Background opacity'), {target: {value: '0.5'}});
    fireEvent.blur(screen.getByLabelText('Background opacity'));
    await userEvent.click(screen.getByText('Auto (metric)'));
    await userEvent.click(screen.getByText('Kilometres'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {rulerStyle: {...rulerStyle, offset: 40}}),
      VisStateActions.updateAnnotation('ruler-1', {
        rulerStyle: {...rulerStyle, dimensionLine: true}
      }),
      VisStateActions.updateAnnotation('ruler-1', {rulerStyle: {...rulerStyle, startLabel: 'A'}}),
      VisStateActions.updateAnnotation('ruler-1', {
        labelBackground: {...labelBackground, opacity: 0.5}
      }),
      VisStateActions.updateAnnotation('ruler-1', {rulerStyle: {...rulerStyle, unit: 'km'}})
    ]);
    store.clearActions();
    fireEvent.change(screen.getByLabelText('Offset (px)'), {target: {value: '-1'}});
    fireEvent.blur(screen.getByLabelText('Offset (px)'));
    fireEvent.change(screen.getByLabelText('Background opacity'), {target: {value: '2'}});
    fireEvent.blur(screen.getByLabelText('Background opacity'));
    expect(store.getActions()).toEqual([]);
  });
});

describe('Point elevation settings', () => {
  function renderLivePoint(changes: Partial<Annotation>) {
    const seed = makeState(true, true);
    const initialState: {
      visState: ReturnType<typeof visStateReducer>;
      mapState: typeof INITIAL_MAP_STATE;
    } = {
      visState: {
        ...INITIAL_VIS_STATE,
        ...seed.visState,
        annotations: [
          {
            ...seed.visState.annotations[0],
            kind: AnnotationKind.POINT,
            anchorPoint: [1, 2, 7448.36],
            armLength: 40,
            angle: 0,
            ...changes
          } as Annotation
        ]
      },
      mapState: INITIAL_MAP_STATE
    };
    const store = createStore(
      (
        state: typeof initialState = initialState,
        action: Parameters<typeof visStateReducer>[1]
      ): typeof initialState => ({
        ...state,
        visState: visStateReducer(state.visState, action)
      })
    );
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    return store;
  }

  test('keeps background controls visible and disabled and restores their last values', async () => {
    const labelBackground = {color: '#123456', opacity: 0.4, padding: 12};
    const store = renderLivePoint({labelBackground});
    const group = screen.getByRole('button', {name: 'Background'});
    const toggle = within(group).getByRole('checkbox', {name: 'Background'});
    fireEvent.click(group);
    const opacity = screen.getByLabelText('Background opacity');
    fireEvent.change(opacity, {target: {value: '0.55'}});
    fireEvent.blur(opacity);
    fireEvent.click(toggle);
    expect(group).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).not.toBeChecked();
    expect(store.getState().visState.annotations[0].labelBackground).toBeUndefined();
    expect(opacity).toBeVisible();
    expect(opacity).toHaveValue(0.55);
    expect(opacity).toBeDisabled();
    expect(screen.getByLabelText('Padding (px)')).toHaveValue(12);
    expect(screen.getByLabelText('Padding (px)')).toBeDisabled();
    const content = document.getElementById(
      group.getAttribute('aria-controls') || ''
    ) as HTMLElement;
    expect(within(content).getByRole('button')).toBeDisabled();
    toggle.focus();
    await userEvent.tab();
    expect(screen.getByRole('button', {name: 'Elevation'})).toHaveFocus();
    fireEvent.click(toggle);
    expect(opacity).not.toBeDisabled();
    expect(store.getState().visState.annotations[0].labelBackground).toEqual({
      ...labelBackground,
      opacity: 0.55
    });
  });

  test.each<{name: string; changes: Partial<AnnotationElevation>}>([
    {name: 'legacy manual value', changes: {value: 0}},
    {name: 'manual value', changes: {source: 'measurement', value: -1000}},
    {
      name: 'data field awaiting capture',
      changes: {
        source: 'measurement',
        value: null,
        field: {dataId: 'detections', name: 'altitude'}
      }
    },
    {
      name: 'unavailable data field',
      changes: {value: 100, field: {dataId: ' missing dataset ', name: ' altitude '}}
    }
  ])('preserves $name settings when styling and toggling a measured callout', async ({changes}) => {
    const elevation: AnnotationElevation = {
      ...DEFAULT_ANNOTATION_ELEVATION,
      unit: 'ft',
      datum: 'MSL',
      reference: {value: 42, unit: 'm', datum: 'MSL', displayZ: 60},
      display: 'both',
      ...changes
    };
    const store = renderLivePoint({elevation});
    const group = screen.getByRole('button', {name: 'Elevation'});
    const toggle = within(group).getByRole('checkbox', {name: 'Elevation'});
    fireEvent.click(group);
    const content = document.getElementById(
      group.getAttribute('aria-controls') || ''
    ) as HTMLElement;
    expect(within(content).queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(within(content).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(content).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(
      within(content).queryByRole('group', {name: 'Value to display'})
    ).not.toBeInTheDocument();
    expect(within(content).queryByRole('group', {name: 'Dataset'})).not.toBeInTheDocument();
    expect(within(content).queryByRole('group', {name: 'Field'})).not.toBeInTheDocument();
    expect(
      within(content).queryByRole('button', {name: /Manual value|Data field/})
    ).not.toBeInTheDocument();
    const units = screen.getByRole('group', {name: 'Label units'});
    within(units).getByRole('button').focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(screen.getByTitle('m'));
    expect(store.getState().visState.annotations[0]).toMatchObject({
      anchorPoint: [1, 2, 7448.36],
      elevation: {...elevation, outputUnit: 'm'}
    });
    fireEvent.click(toggle);
    expect(group).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).not.toBeChecked();
    expect((store.getState().visState.annotations[0] as PointAnnotation).elevation).toBeUndefined();
    for (const name of ['Label units', 'Decimals', 'Vertical guide', 'Marker style']) {
      const selector = within(screen.getByRole('group', {name})).getByRole('button');
      expect(selector).toBeVisible();
      expect(selector).toHaveAttribute('aria-disabled', 'true');
      expect(selector).not.toHaveAttribute('tabindex');
    }
    fireEvent.keyDown(within(units).getByRole('button'), {key: 'Enter'});
    expect(screen.queryByTitle('km')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(within(units).getByRole('button')).not.toHaveAttribute('aria-disabled', 'true');
    expect(store.getState().visState.annotations[0]).toHaveProperty('elevation', {
      ...elevation,
      outputUnit: 'm'
    });
  });

  test('shows disabled default elevation controls before elevation has been enabled', () => {
    renderLivePoint({});
    fireEvent.click(screen.getByRole('button', {name: 'Elevation'}));
    expect(screen.getByRole('checkbox', {name: 'Elevation'})).not.toBeChecked();
    expect(screen.getByLabelText('Map height (m)')).toBeDisabled();
    for (const name of ['Label units', 'Decimals', 'Vertical guide', 'Marker style']) {
      expect(within(screen.getByRole('group', {name})).getByRole('button')).toHaveAttribute(
        'aria-disabled',
        'true'
      );
    }
  });

  function renderPoint(
    elevation?: AnnotationElevation,
    overrides: Partial<Annotation> = {},
    expandElevation = true
  ) {
    const state = makeState(true, true);
    Object.assign(state.visState.annotations[0], {
      kind: AnnotationKind.POINT,
      anchorPoint: [1, 2, 7448.36],
      elevation,
      armLength: 40,
      angle: 0,
      ...overrides
    });
    Object.assign(state.visState, {
      datasets: {
        detections: {
          id: 'detections',
          label: 'Detections',
          fields: [
            {name: 'altitude', type: 'real'},
            {name: 'name', type: 'string'}
          ]
        }
      }
    });
    const store = mockStore(state);
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    if (elevation && expandElevation) {
      fireEvent.click(screen.getByRole('button', {name: 'Elevation'}));
    }
    return store;
  }
  test('keeps elevation controls directly in one group and background independent', async () => {
    const store = renderPoint({...DEFAULT_MAP_HEIGHT_ELEVATION}, {}, false);
    const group = screen.getByRole('button', {name: 'Elevation'});
    const toggle = within(group).getByRole('checkbox', {name: 'Elevation'});
    expect(toggle).toBeChecked();
    expect(screen.queryByLabelText('Show elevation')).not.toBeInTheDocument();
    expect(screen.getByText('Content').compareDocumentPosition(group)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(screen.getByRole('button', {name: 'Background'}).compareDocumentPosition(group)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    const controls = ['Label units', 'Decimals', 'Vertical guide', 'Marker style'];
    const expectCollapsed = () => {
      expect(group).toHaveAttribute('aria-expanded', 'false');
      for (const name of controls) {
        expect(screen.queryByRole('group', {name})).not.toBeInTheDocument();
      }
      expect(screen.queryByLabelText('Map height (m)')).not.toBeInTheDocument();
    };
    expectCollapsed();
    group.focus();
    await userEvent.keyboard('{Enter}');
    expect(group).toHaveAttribute('aria-expanded', 'true');
    const content = document.getElementById(
      group.getAttribute('aria-controls') || ''
    ) as HTMLElement;
    for (const name of controls) {
      expect(within(content).getByRole('group', {name})).toBeInTheDocument();
    }
    expect(within(content).getByLabelText('Map height (m)')).toHaveValue(7448.36);
    expect(within(content).getAllByRole('spinbutton')).toHaveLength(1);
    expect(
      within(content).queryByRole('group', {name: 'Value to display'})
    ).not.toBeInTheDocument();
    expect(within(content).queryByText('Manual value')).not.toBeInTheDocument();
    expect(within(content).queryByText('Data field')).not.toBeInTheDocument();
    expect(within(content).queryByRole('status', {name: 'Label preview'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Advanced'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Elevation appearance'})).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Measured elevation')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Measured from')).not.toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Background'})).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    await userEvent.keyboard(' ');
    expectCollapsed();
    expect(toggle).toBeChecked();
    fireEvent.click(group);
    expect(screen.getByLabelText('Map height (m)')).toHaveValue(7448.36);
    expect(store.getActions()).toEqual([]);
  });
  test.each<[string, number]>([
    ['12.34567', 12.346],
    ['-12.34567', -12.346],
    ['0', 0]
  ])('rounds an edited marker height of %s to %s metres', (draft, expected) => {
    const store = renderPoint({...DEFAULT_MAP_HEIGHT_ELEVATION}, {anchorPoint: [1, 2, 123.456789]});
    const height = screen.getByLabelText('Map height (m)');
    expect(height).toHaveValue(123.457);
    fireEvent.blur(height);
    expect(store.getActions()).toEqual([]);
    fireEvent.change(height, {target: {value: ''}});
    fireEvent.blur(height);
    expect(height).toHaveValue(123.457);
    expect(store.getActions()).toEqual([]);
    fireEvent.change(height, {target: {value: draft}});
    fireEvent.blur(height);
    expect(height).toHaveValue(expected);
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {anchorPoint: [1, 2, expected]})
    ]);
  });
  test('offers only zero through three decimals without changing an existing saved precision', async () => {
    const elevation = {...DEFAULT_MAP_HEIGHT_ELEVATION, precision: 6};
    const store = renderPoint(elevation);
    within(screen.getByRole('group', {name: 'Decimals'}))
      .getByRole('button', {name: '6'})
      .focus();
    await userEvent.keyboard('{Enter}');
    const menu = screen.getByTitle('0').closest('.list-selector') as HTMLElement;
    expect(
      within(menu)
        .getAllByText(/^\d$/)
        .map(option => option.textContent)
    ).toEqual(['0', '1', '2', '3']);
    expect(store.getActions()).toEqual([]);
    await userEvent.click(within(menu).getByText('3'));
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {elevation: {...elevation, precision: 3}})
    ]);
  });
  test.each<{anchorPoint: Annotation['anchorPoint']}>([
    {anchorPoint: [1, 2]},
    {anchorPoint: [1, 2, 9000]}
  ])(
    'enables map height without inventing a measured value for anchor $anchorPoint',
    ({anchorPoint}) => {
      const store = renderPoint(undefined, {anchorPoint});
      fireEvent.click(screen.getByRole('checkbox', {name: 'Elevation'}));
      expect(store.getActions()).toEqual([
        VisStateActions.updateAnnotation('ruler-1', {
          elevation: {...DEFAULT_MAP_HEIGHT_ELEVATION}
        })
      ]);
    }
  );
  test('keeps the background switch in the header and collapses only its settings', async () => {
    const store = renderPoint(undefined, {
      labelBackground: {color: '#000000', opacity: 0.7, padding: 8}
    });
    expect(screen.getByRole('checkbox', {name: 'Elevation'})).not.toBeChecked();
    expect(screen.queryByRole('button', {name: 'Elevation appearance'})).not.toBeInTheDocument();
    const background = screen.getByRole('button', {name: 'Background'});
    const toggle = screen.getByRole('checkbox', {name: 'Background'});
    expect(within(background).getByRole('checkbox', {name: 'Background'})).toBe(toggle);
    const expectHiddenControls = () => {
      expect(background).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toBeChecked();
      expect(screen.queryByLabelText('Label background')).not.toBeInTheDocument();
      expect(screen.queryByText('Background color')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Background opacity')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Padding (px)')).not.toBeInTheDocument();
    };
    expectHiddenControls();
    background.focus();
    await userEvent.keyboard('{Enter}');
    expect(background).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Background color')).toBeInTheDocument();
    expect(screen.getByLabelText('Background opacity')).toHaveValue(0.7);
    expect(screen.getByLabelText('Padding (px)')).toHaveValue(8);
    expect(screen.queryByText('Label background')).not.toBeInTheDocument();
    await userEvent.keyboard(' ');
    expectHiddenControls();
    fireEvent.click(background);
    expect(store.getActions()).toEqual([]);
    fireEvent.click(toggle);
    expect(background).toHaveAttribute('aria-expanded', 'true');
    expect(store.getActions()).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {labelBackground: undefined})
    ]);
  });
  test.each([false, true])(
    'toggles the background from its collapsed header with the keyboard (enabled: %s)',
    async enabled => {
      const labelBackground = {color: '#000000', opacity: 0.7, padding: 8};
      const store = renderPoint(undefined, {
        labelBackground: enabled ? labelBackground : undefined
      });
      const background = screen.getByRole('button', {name: 'Background'});
      const toggle = screen.getByRole('checkbox', {name: 'Background'});
      expect(toggle).toHaveProperty('checked', enabled);
      toggle.focus();
      await userEvent.keyboard(' ');
      expect(background).toHaveAttribute('aria-expanded', 'false');
      expect(store.getActions()).toEqual([
        VisStateActions.updateAnnotation('ruler-1', {
          labelBackground: enabled ? undefined : labelBackground
        })
      ]);
    }
  );
  test.each([false, true])(
    'toggles elevation from its collapsed header with the keyboard (enabled: %s)',
    async enabled => {
      const elevation = {...DEFAULT_MAP_HEIGHT_ELEVATION};
      const store = renderPoint(enabled ? elevation : undefined, {}, false);
      const group = screen.getByRole('button', {name: 'Elevation'});
      const toggle = within(group).getByRole('checkbox', {name: 'Elevation'});
      expect(toggle).toHaveProperty('checked', enabled);
      toggle.focus();
      await userEvent.keyboard(' ');
      expect(group).toHaveAttribute('aria-expanded', 'false');
      expect(store.getActions()).toEqual([
        VisStateActions.updateAnnotation('ruler-1', {elevation: enabled ? undefined : elevation})
      ]);
    }
  );
});

describe('Annotation coordinates', () => {
  function renderAnnotation(changes: Partial<Annotation>, mapState = INITIAL_MAP_STATE) {
    const seed = makeState(true, true);
    const initialState: {
      visState: ReturnType<typeof visStateReducer>;
      mapState: typeof INITIAL_MAP_STATE;
    } = {
      visState: {
        ...INITIAL_VIS_STATE,
        ...seed.visState,
        annotations: [{...seed.visState.annotations[0], ...changes} as Annotation]
      },
      mapState
    };
    const actions: unknown[] = [];
    const mapActions: ReturnType<typeof MapStateActions.updateMap>[] = [];
    const store = createStore(
      (state: typeof initialState = initialState, action: AnyAction): typeof initialState => {
        if (action.type === MapStateActions.updateMap.toString()) {
          mapActions.push(action as ReturnType<typeof MapStateActions.updateMap>);
        } else if (action.type.startsWith('@@kepler.gl/')) {
          actions.push(action);
        }
        return {
          ...state,
          visState: visStateReducer(state.visState, action as Parameters<typeof visStateReducer>[1])
        };
      }
    );
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    const annotation = () => store.getState().visState.annotations[0];
    const open = () => fireEvent.click(screen.getByRole('button', {name: 'Coordinates'}));
    return {store, actions, mapActions, annotation, open};
  }

  const point: Partial<Annotation> = {
    kind: AnnotationKind.POINT,
    anchorPoint: [-73.98542812345, 40.7484, 381],
    armLength: 40,
    angle: 0
  };

  async function enter(field: HTMLElement, text: string) {
    await userEvent.clear(field);
    await userEvent.type(field, text);
    await userEvent.keyboard('{Enter}');
  }

  test('is collapsed by default and shows the anchor once opened', () => {
    const {open} = renderAnnotation(point);
    const group = screen.getByRole('button', {name: 'Coordinates'});
    expect(group).toHaveAttribute('aria-expanded', 'false');
    expect(within(group).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Longitude')).not.toBeInTheDocument();
    open();
    expect(group).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Longitude')).toHaveValue('-73.985428');
    expect(screen.getByLabelText('Latitude')).toHaveValue('40.7484');
  });

  test('moves the anchor to typed coordinates, keeping altitude and full precision', async () => {
    const {actions, annotation, open} = renderAnnotation(point);
    open();
    await enter(screen.getByLabelText('Longitude'), '-0.123456789012');
    expect(annotation().anchorPoint).toEqual([-0.123456789012, 40.7484, 381]);
    expect(screen.getByLabelText('Longitude')).toHaveValue('-0.123457');
    await enter(screen.getByLabelText('Latitude'), `51°30'26"N`);
    expect(annotation().anchorPoint[0]).toBe(-0.123456789012);
    expect(annotation().anchorPoint[1]).toBeCloseTo(51 + 30 / 60 + 26 / 3600, 12);
    expect(annotation().anchorPoint[2]).toBe(381);
    expect(actions).toHaveLength(2);
  });

  test('leaves an untouched field without rounding the stored value', async () => {
    const {actions, open} = renderAnnotation(point);
    open();
    const longitude = screen.getByLabelText('Longitude');
    longitude.focus();
    await userEvent.keyboard('{Enter}');
    expect(actions).toEqual([]);
  });

  test('sets both coordinates in one update from a pasted lat, lng pair', async () => {
    const {actions, annotation, open} = renderAnnotation(point);
    open();
    const longitude = screen.getByLabelText('Longitude');
    await userEvent.clear(longitude);
    longitude.focus();
    await userEvent.paste('48.858370, 2.294481');
    await userEvent.keyboard('{Enter}');
    expect(actions).toEqual([
      VisStateActions.updateAnnotation('ruler-1', {anchorPoint: [2.294481, 48.85837, 381]})
    ]);
    expect(annotation().anchorPoint).toEqual([2.294481, 48.85837, 381]);
    expect(screen.getByLabelText('Longitude')).toHaveValue('2.294481');
    expect(screen.getByLabelText('Latitude')).toHaveValue('48.85837');
  });

  test.each([
    ['Latitude', '91', 'Latitude must be from -90 to 90'],
    ['Longitude', '-180.5', 'Longitude must be from -180 to 180'],
    // The pair fails on latitude, so the message is about latitude.
    ['Longitude', '100, 100', 'Latitude must be from -90 to 90'],
    ['Longitude', '40 N', 'Use E or W for longitude'],
    ['Latitude', 'north', `Enter degrees, e.g. 40.7128 or 40°42'46"N`]
  ])('rejects %s %p with an inline error', async (name, text, message) => {
    const {actions, annotation, open} = renderAnnotation(point);
    open();
    const field = screen.getByLabelText(name);
    await enter(field, text);
    expect(actions).toEqual([]);
    expect(annotation().anchorPoint).toEqual(point.anchorPoint);
    expect(field).toHaveValue(text);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(message);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    field.focus();
    await userEvent.keyboard('{Escape}');
    expect(field).toHaveValue(name === 'Longitude' ? '-73.985428' : '40.7484');
    expect(field).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('shows this field after a pasted pair that changes only the other one', async () => {
    const {actions, annotation, open} = renderAnnotation(point);
    open();
    const longitude = screen.getByLabelText('Longitude');
    await enter(longitude, '41, -73.98542812345');
    expect(longitude).toHaveValue('-73.985428');
    expect(annotation().anchorPoint).toEqual([-73.98542812345, 41, 381]);
    // Blurring the longitude again must not replay the pair over a later latitude edit.
    await enter(screen.getByLabelText('Latitude'), '42');
    longitude.focus();
    await userEvent.keyboard('{Enter}');
    expect(annotation().anchorPoint).toEqual([-73.98542812345, 42, 381]);
    expect(actions).toHaveLength(2);
  });

  test('ignores a pasted pair for the place the point already is', async () => {
    const elevation: AnnotationElevation = {
      ...DEFAULT_ANNOTATION_ELEVATION,
      source: 'measurement',
      value: 120,
      field: {dataId: 'detections', name: 'altitude'}
    };
    const {actions, open} = renderAnnotation({
      ...point,
      anchorPoint: [190, 40, 381],
      elevation
    } as Partial<Annotation>);
    open();
    // 190 is -170 unwrapped, so this is the same place.
    await enter(screen.getByLabelText('Latitude'), '40, -170');
    expect(actions).toEqual([]);
    expect(screen.getByLabelText('Latitude')).toHaveValue('40');
  });

  test('follows the annotation when it is dragged on the map', () => {
    const {store, open} = renderAnnotation(point);
    open();
    act(() => {
      store.dispatch(VisStateActions.updateAnnotation('ruler-1', {anchorPoint: [190, -33.5, 381]}));
    });
    // A drag across the dateline keeps an unwrapped longitude; the field shows it wrapped.
    expect(screen.getByLabelText('Longitude')).toHaveValue('-170');
    expect(screen.getByLabelText('Latitude')).toHaveValue('-33.5');
  });

  test('clears a value captured from a feature when the point moves away from it', async () => {
    const elevation: AnnotationElevation = {
      ...DEFAULT_ANNOTATION_ELEVATION,
      source: 'measurement',
      value: 120,
      field: {dataId: 'detections', name: 'altitude'}
    };
    const {annotation, open} = renderAnnotation({...point, elevation} as Partial<Annotation>);
    open();
    await enter(screen.getByLabelText('Latitude'), '41');
    expect(annotation().anchorPoint).toEqual([-73.98542812345, 41, 381]);
    expect((annotation() as PointAnnotation).elevation).toMatchObject({
      field: elevation.field,
      value: null
    });
  });

  test('edits each point of a ruler path', async () => {
    const {annotation, open} = renderAnnotation({
      anchorPoint: [0, 0],
      waypoints: [[0.5, 0.5]],
      endPoint: [1, 0, 12]
    });
    open();
    const groups = ['Start', 'Point 2', 'End'].map(name => screen.getByRole('group', {name}));
    expect(within(groups[1]).getByLabelText('Longitude')).toHaveValue('0.5');
    await enter(within(groups[0]).getByLabelText('Latitude'), '-1.25');
    await enter(within(groups[1]).getByLabelText('Longitude'), '0.75');
    await enter(within(groups[2]).getByLabelText('Latitude'), '0.5, 2');
    expect(annotation()).toMatchObject({
      anchorPoint: [0, -1.25],
      waypoints: [[0.75, 0.5]],
      endPoint: [2, 0.5, 12]
    });
  });

  test('is hidden for a caption pinned to the viewport', () => {
    renderAnnotation({kind: AnnotationKind.TEXT, viewport: {anchor: 'top-left', margin: [24, 24]}});
    expect(screen.queryByRole('button', {name: 'Coordinates'})).not.toBeInTheDocument();
  });

  test('is offered for a geographic caption', () => {
    renderAnnotation({kind: AnnotationKind.TEXT});
    expect(screen.getByRole('button', {name: 'Coordinates'})).toBeInTheDocument();
  });
});

describe('Bringing a typed position into view', () => {
  const center: [number, number] = [INITIAL_MAP_STATE.longitude, INITIAL_MAP_STATE.latitude];
  const point: Partial<Annotation> = {
    kind: AnnotationKind.POINT,
    anchorPoint: center,
    armLength: 40,
    angle: 0
  };

  function renderAnnotation(changes: Partial<Annotation>, mapState = INITIAL_MAP_STATE) {
    const mapActions: AnyAction[] = [];
    const initialState = {
      visState: {
        ...INITIAL_VIS_STATE,
        ...makeState(true, true).visState,
        annotations: [{...makeState(true, true).visState.annotations[0], ...changes} as Annotation]
      } as ReturnType<typeof visStateReducer>,
      mapState
    };
    const store = createStore(
      (state: typeof initialState = initialState, action: AnyAction): typeof initialState => {
        if (action.type === MapStateActions.updateMap.toString()) mapActions.push(action);
        return {
          ...state,
          visState: visStateReducer(state.visState, action as Parameters<typeof visStateReducer>[1])
        };
      }
    );
    renderWithTheme(
      <IntlWrapper>
        <Provider store={store}>
          <AnnotationManager />
        </Provider>
      </IntlWrapper>
    );
    fireEvent.click(screen.getByRole('button', {name: 'Coordinates'}));
    return {store, mapActions};
  }

  async function enter(field: HTMLElement, text: string) {
    await userEvent.clear(field);
    await userEvent.type(field, text);
    await userEvent.keyboard('{Enter}');
  }

  const originalMatchMedia = window.matchMedia;
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  test('flies slowly to a typed position far from the view, keeping zoom and angle', async () => {
    const mapState = {...INITIAL_MAP_STATE, pitch: 30, bearing: 15};
    const {mapActions} = renderAnnotation(point, mapState);
    await enter(screen.getByLabelText('Latitude'), '40.7484, -73.985428');
    expect(mapActions).toHaveLength(1);
    const {viewport, mapIndex} = mapActions[0].payload;
    expect(viewport).toMatchObject({
      longitude: -73.985428,
      latitude: 40.7484,
      zoom: mapState.zoom,
      pitch: 30,
      bearing: 15,
      transitionDuration: ANNOTATION_REVEAL_DURATION
    });
    expect(viewport.transitionInterpolator).toBeInstanceOf(FlyToInterpolator);
    expect(ANNOTATION_REVEAL_DURATION).toBeGreaterThan(1000);
    expect(mapIndex).toBe(0);
  });

  test('leaves the camera alone for a position already near the middle of the view', async () => {
    const {store, mapActions} = renderAnnotation(point);
    await enter(screen.getByLabelText('Longitude'), String(center[0] + 0.01));
    expect(store.getState().visState.annotations[0].anchorPoint[0]).toBeCloseTo(center[0] + 0.01);
    expect(mapActions).toEqual([]);
  });

  test('jumps without animating when the user prefers reduced motion', async () => {
    window.matchMedia = jest.fn().mockReturnValue({matches: true}) as typeof window.matchMedia;
    const {mapActions} = renderAnnotation(point);
    await enter(screen.getByLabelText('Longitude'), '2.2945');
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    expect(mapActions[0].payload.viewport).toMatchObject({
      longitude: 2.2945,
      latitude: center[1],
      transitionDuration: 0
    });
  });

  test('flies to the edited ruler point', async () => {
    const {mapActions} = renderAnnotation({anchorPoint: center, endPoint: center});
    await enter(
      within(screen.getByRole('group', {name: 'End'})).getByLabelText('Latitude'),
      '-33.9'
    );
    expect(mapActions[0].payload.viewport).toMatchObject({longitude: center[0], latitude: -33.9});
  });

  test("moves only the annotation's own pane when split maps are not synced", async () => {
    const pane = {...INITIAL_MAP_STATE, width: 400, height: 800};
    const mapState = {
      ...pane,
      isSplit: true,
      isViewportSynced: false,
      mapSplitMode: MapSplitMode.DUAL_MAP,
      splitMapViewports: [pane, {...pane, longitude: 10, latitude: 50, zoom: 4}]
    };
    const {mapActions} = renderAnnotation(
      {...point, anchorPoint: [10, 50], mapIndex: 1} as Partial<Annotation>,
      mapState
    );
    // Near the right pane's centre: no move.
    await enter(screen.getByLabelText('Longitude'), '10.5');
    expect(mapActions).toEqual([]);
    await enter(screen.getByLabelText('Longitude'), '60');
    expect(mapActions).toHaveLength(1);
    expect(mapActions[0].payload.mapIndex).toBe(1);
    expect(mapActions[0].payload.viewport).toMatchObject({longitude: 60, latitude: 50, zoom: 4});
  });
});

describe('isPointNearViewCenter', () => {
  const viewport = new WebMercatorViewport({
    width: 1000,
    height: 600,
    longitude: 179,
    latitude: 0,
    zoom: 6
  }) as unknown as MapViewport;

  test.each<[string, [number, number], boolean]>([
    ['the centre', [179, 0], true],
    // The map repeats the world: -179.5 is just east of 179.5 across the dateline.
    ['a point across the dateline', [-179.5, 0], true],
    // The middle 80% of a 1000px-wide view spans x from 100 to 900.
    ['a point inside the middle', viewport.unproject([850, 300]) as [number, number], true],
    ['a point near the edge', viewport.unproject([950, 300]) as [number, number], false],
    ['a point off screen', [170, 0], false]
  ])('%s', (_, point, near) => {
    expect(isPointNearViewCenter(point, viewport)).toBe(near);
  });
});
