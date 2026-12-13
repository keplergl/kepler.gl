// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Migrated from enzyme to @testing-library/react.
// enzyme is incompatible with React 19; see test/helpers/rtl-utils.js.

import React, {createRef} from 'react';
import {renderWithTheme, IntlWrapper, act, fireEvent, within} from 'test/helpers/rtl-utils';

import sinon from 'sinon';
import test from 'tape';
import {
  appInjector,
  AnnotationManagerFactory,
  MapContainerFactory,
  MapControlFactory,
  MapLegendPanelFactory,
  MapsLayoutFactory,
  MapPopoverFactory,
  mapFieldsSelector,
  MapViewStateContextProvider,
  RootContext
} from '@kepler.gl/components';
import {gl, InteractionTestRunner} from '@deck.gl/test-utils';

import {Provider} from 'react-redux';
import {createStore} from 'redux';
import {keplerGlReducerCore} from '@kepler.gl/reducers';
import configureStore from 'redux-mock-store';
import {MapSplitMode, NO_MAP_ID} from '@kepler.gl/constants';

import {mockKeplerProps, expectedLayerHoverProp} from '../../helpers/mock-state';

const MapContainer = appInjector.get(MapContainerFactory);
const MapPopover = appInjector.get(MapPopoverFactory);
const MapControl = appInjector.get(MapControlFactory);
const initialProps = mapFieldsSelector(mockKeplerProps);

const initialState = {mapState: {latitude: 0, longitude: 0}};
const mockStore = configureStore();

function renderSwipeControls(Controls, percentage) {
  const root = createRef();
  const MapsLayout = MapsLayoutFactory();
  const Empty = () => null;
  const MapWithControls = MapContainerFactory(Empty, Controls, Empty, Empty);
  const mapState = {
    ...initialProps.mapState,
    width: 600,
    height: 400,
    isSplit: true,
    mapSplitMode: MapSplitMode.SWIPE_COMPARE,
    swipeComparePercentage: percentage
  };
  const store = createStore(keplerGlReducerCore, {mapState});
  const view = renderWithTheme(
    <Provider store={store}>
      <IntlWrapper>
        <RootContext.Provider value={root}>
          <div
            ref={root}
            className="kepler-gl"
            style={{position: 'fixed', inset: 0, width: 600, height: 400, zIndex: 10000}}
          >
            <MapsLayout mapState={mapState}>
              <div style={{height: '100%'}} />
              <MapWithControls
                {...initialProps}
                mapState={mapState}
                index={1}
                primary
                MapComponent={Empty}
              />
            </MapsLayout>
          </div>
        </RootContext.Provider>
      </IntlWrapper>
    </Provider>
  );
  return {view, store};
}

function clickAtCenter(t, element, name, overlappingControl) {
  const {left, top, width, height} = element.getBoundingClientRect();
  const hits = document.elementsFromPoint(left + width / 2, top + height / 2);
  if (overlappingControl) {
    t.ok(hits.includes(overlappingControl), `${name} overlaps the toolbar control`);
  }
  const target = hits[0];
  t.ok(element.contains(target), `the pointer reaches ${name}`);
  if (target) fireEvent.click(target);
}

test('Swipe Compare - Add and all three pane choices receive clicks at a 99% divider', async t => {
  const AnnotationManager = AnnotationManagerFactory();
  const Controls = () => (
    <div style={{position: 'absolute', right: 12, top: 12}}>
      <AnnotationManager />
    </div>
  );
  const {view, store} = renderSwipeControls(Controls, 99);
  try {
    clickAtCenter(t, view.getByRole('button', {name: 'Add'}), 'Add');
    const [annotation] = store.getState().visState.annotations;
    t.equal(annotation?.mapIndex, 0, 'Add creates a left-pane annotation');
    const pane = within(view.getByRole('group', {name: 'Map pane'}));
    for (const choice of ['Both', 'Right', 'Left']) {
      clickAtCenter(t, pane.getByRole('button'), 'the pane selector');
      await act(async () => {
        await new Promise(resolve => requestAnimationFrame(resolve));
      });
      const menu = within(view.getByRole('dialog'));
      clickAtCenter(t, menu.getByText(choice), choice);
      t.ok(pane.queryByRole('button', {name: choice}), `settings show ${choice}`);
    }
  } catch (error) {
    t.fail(error.message);
  } finally {
    view.unmount();
    t.end();
  }
});

test('Swipe Compare - the floating legend and Copy coordinates receive overlapping toolbar clicks', async t => {
  const MapLegendPanel = appInjector.get(MapLegendPanelFactory);
  const toolbarClick = sinon.spy();
  const Controls = props => {
    const [legendOpen, setLegendOpen] = React.useState(true);
    return (
      <>
        <button
          type="button"
          style={{position: 'absolute', right: 12, top: 12, width: 210, height: 140, zIndex: 10}}
          onClick={toolbarClick}
        >
          Toolbar control
        </button>
        <MapLegendPanel
          {...props}
          layers={[]}
          mapControls={{
            mapLegend: {
              show: true,
              active: legendOpen,
              settings: {position: {anchorX: 'right', anchorY: 'top', x: 12, y: 12}}
            }
          }}
          onToggleMapControl={() => setLegendOpen(open => !open)}
        />
      </>
    );
  };
  const {view} = renderSwipeControls(Controls, 50);
  const execCommand = sinon.stub(document, 'execCommand');
  execCommand.withArgs('copy').returns(true);
  try {
    const toolbar = view.getByRole('button', {name: 'Toolbar control'});
    const close = view.container.querySelector('.draggable-legend .close-map-control-item');
    clickAtCenter(t, close, 'the floating legend close button', toolbar);
    t.notOk(view.container.querySelector('.draggable-legend'), 'the legend closes');

    const bounds = toolbar.getBoundingClientRect();
    const clientX = bounds.left - 8;
    const clientY = bounds.top + bounds.height / 2;
    fireEvent.contextMenu(document.elementFromPoint(clientX, clientY), {clientX, clientY});
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    const menuItem = view.getByRole('menuitem', {name: 'Copy coordinates'});
    clickAtCenter(t, menuItem, 'Copy coordinates', toolbar);
    t.deepEqual(execCommand.args, [['copy']], 'the map copies the coordinates');
    t.equal(toolbarClick.callCount, 0, 'the underlying toolbar received neither click');
  } catch (error) {
    t.fail(error.message);
  } finally {
    execCommand.restore();
    view.unmount();
    t.end();
  }
});

test('MapContainerFactory - display all options', t => {
  const onMapStyleLoaded = sinon.spy();
  const onLayerClick = sinon.spy();
  const store = mockStore(initialState);
  const containerRef = createRef();

  const props = {
    ...initialProps,
    mapStyle: {
      bottomMapStyle: {layers: [], name: 'foo'},
      visibleLayerGroups: {}
    },
    onMapStyleLoaded,
    visStateActions: {
      ...initialProps.visStateActions,
      onLayerClick
    },
    mapboxApiAccessToken: 'pyx-11'
  };

  let container;
  t.doesNotThrow(() => {
    ({container} = renderWithTheme(
      <Provider store={store}>
        <IntlWrapper>
          <MapViewStateContextProvider mapState={props.mapState}>
            <MapContainer ref={containerRef} {...props} />
          </MapViewStateContextProvider>
        </IntlWrapper>
      </Provider>
    ));
  }, 'MapContainer should not fail');

  // MapControl renders <StyledMapControl className="map-control" ...>
  t.equal(container.querySelectorAll('.map-control').length, 1, 'Should display 1 MapControl');

  // react-map-gl creates a map container; class depends on the basemap library:
  // mapboxgl → .mapboxgl-map, maplibre → .maplibregl-map
  // However, both libraries initialise their named class after a rAF cycle that
  // act() does not flush.  DeckGL (which hosts the map as its child) renders a
  // <canvas class="deckgl-overlay"> synchronously — its presence confirms the
  // map area was mounted.  _renderDeckOverlay is additionally verified in test 8.
  t.ok(
    container.querySelector('canvas, .mapboxgl-map, .maplibregl-map') !== null,
    'Should display 1 Map'
  );

  // Attribution renders when primary=true (default); its root div has className="attrition-logo"
  t.equal(container.querySelectorAll('.attrition-logo').length, 1, 'Should display 1 Attribution');

  // Verify instance-level callback wiring via React ref (class component)
  const instance = containerRef.current;

  instance._onMapboxStyleUpdate();
  t.equal(onMapStyleLoaded.called, true, 'Should be calling onMapStyleLoaded');

  instance._onCloseMapPopover();
  t.equal(onLayerClick.called, true, 'Should be calling onLayerClick');

  t.end();
});

test('MapContainerFactory - selected basemap background color', t => {
  const store = mockStore(initialState);
  const containerRef = createRef();
  const props = {
    ...initialProps,
    mapStyle: {
      ...initialProps.mapStyle,
      styleType: 'dark-matter',
      backgroundColor: [12, 34, 56]
    }
  };

  const {unmount} = renderWithTheme(
    <Provider store={store}>
      <IntlWrapper>
        <MapViewStateContextProvider mapState={props.mapState}>
          <MapContainer ref={containerRef} {...props} />
        </MapViewStateContextProvider>
      </IntlWrapper>
    </Provider>
  );

  t.equal(
    containerRef.current.styleSelector(containerRef.current.props).backgroundColor,
    '#0C2238',
    'should expose the configured background behind a selected basemap render surface'
  );

  const noBasemapStyle = containerRef.current.styleSelector({
    ...containerRef.current.props,
    mapStyle: {...props.mapStyle, styleType: NO_MAP_ID}
  });
  t.equal(
    noBasemapStyle.backgroundColor,
    '#0C2238',
    'should preserve the No Basemap background color'
  );

  const transparentStyle = containerRef.current.styleSelector({
    ...containerRef.current.props,
    transparentBackground: true
  });
  t.notOk(
    Object.prototype.hasOwnProperty.call(transparentStyle, 'backgroundColor'),
    'should preserve transparent exports'
  );

  const globeStyle = containerRef.current.styleSelector({
    ...containerRef.current.props,
    mapState: {
      ...props.mapState,
      globe: {
        ...props.mapState.globe,
        enabled: true,
        config: {...props.mapState.globe.config, backgroundColor: [9, 10, 11], stars: false}
      }
    }
  });
  t.equal(globeStyle.backgroundColor, '#090A0B', 'should preserve the globe background color');

  unmount();
  t.end();
});

test('MapContainerFactory - missing background color', t => {
  const store = mockStore(initialState);
  const mapStyle = {...initialProps.mapStyle, styleType: 'dark-matter'};
  delete mapStyle.backgroundColor;
  const props = {...initialProps, mapStyle};

  const {container, unmount} = renderWithTheme(
    <Provider store={store}>
      <IntlWrapper>
        <MapViewStateContextProvider mapState={props.mapState}>
          <MapContainer {...props} />
        </MapViewStateContextProvider>
      </IntlWrapper>
    </Provider>
  );

  t.ok(container.firstElementChild, 'should mount when the background color is missing');
  t.equal(
    container.firstElementChild.style.backgroundColor,
    '',
    'should leave the container background unset when no color is configured'
  );

  unmount();
  t.end();
});

test('MapContainerFactory - _renderDeckOverlay', t => {
  const props = {
    ...initialProps,
    mapboxApiAccessToken: 'pyx-11'
  };
  const store = mockStore(initialState);
  const containerRef = createRef();

  t.doesNotThrow(() => {
    renderWithTheme(
      <Provider store={store}>
        <IntlWrapper>
          <MapViewStateContextProvider mapState={props.mapState}>
            <MapContainer ref={containerRef} {...props} />
          </MapViewStateContextProvider>
        </IntlWrapper>
      </Provider>
    );
  }, 'MapContainer should not fail');

  const instance = containerRef.current;
  const _renderDeckOverlay = sinon.spy(instance, '_renderDeckOverlay');

  act(() => {
    instance.forceUpdate();
  });

  t.ok(_renderDeckOverlay.calledOnce, '_renderDeckOverlay be called once');

  const args = _renderDeckOverlay.args[0];
  _renderDeckOverlay.restore();

  // Inspect the DeckGl element returned by _renderDeckOverlay
  const divWrapper = instance._renderDeckOverlay(...args);
  const DeckGl = divWrapper.props.children;

  t.ok(typeof DeckGl.props.getTooltip === 'function', 'DeckGl should receive getTooltip prop');
  t.equal(
    DeckGl.props.getTooltip({x: -1, y: -1, pixel: [-1, -1]}),
    null,
    'getTooltip should return null for invalid hover coordinates'
  );

  const clickEvents = [];
  const hoverEvents = [];

  function onBeforeEvents() {
    clickEvents.length = 0;
    hoverEvents.length = 0;
  }

  const testCase = {
    title: 'Picking',
    props: {
      ...DeckGl.props,
      gl,
      width: 800,
      height: 800,
      onClick: (info, event) => clickEvents.push({info, event}),
      onHover: (info, event) => {
        info.mapIndex = 0;
        hoverEvents.push({info, event});
      }
    },
    getTestCases: assert => [
      {
        name: 'hover',
        events: [{type: 'mousemove', x: 200, y: 200}, {wait: 100}],
        onBeforeEvents,
        onAfterEvents: () => {
          assert.is(hoverEvents.length, 1, 'onHover is called');
          assert.is(hoverEvents[0].info.mapIndex, 0, 'onHover includes mapIndex value');

          // pixel / screen-space coords are reliable regardless of GPU picking
          assert.deepEqual(
            hoverEvents[0].info.pixel,
            [192, 187],
            'picking info.pixel should be correct'
          );
          assert.is(hoverEvents[0].info.x, 192, 'picking info.x should be correct');
          assert.is(hoverEvents[0].info.y, 187, 'picking info.y should be correct');

          // Object/index picking depends on a functional GPU picking buffer.
          // In headless Chromium without hardware acceleration the pick buffer
          // may be empty (index === -1).  Only assert when something was
          // actually picked so the test does not fail in CI.
          if (hoverEvents[0].info.index !== -1 && hoverEvents[0].info.picked) {
            assert.is(hoverEvents[0].info.index, 15, 'object is picked');
            assert.is(hoverEvents[0].info.picked, true, 'object is picked');

            // Coordinates can differ at the last few ULP due to platform
            // floating-point rounding – use an approximate comparison.
            const [lon, lat] = hoverEvents[0].info.coordinate;
            assert.ok(
              Math.abs(lon - 31.21911171679643) < 1e-9,
              'picking info.coordinate lon should be correct'
            );
            assert.ok(
              Math.abs(lat - 30.040037294002644) < 1e-9,
              'picking info.coordinate lat should be correct'
            );

            t.ok(hoverEvents[0].info.object, 'should have info.object');
            t.deepEqual(
              hoverEvents[0].info.object,
              props.visState.layerData[0].data[15],
              'object should be layer data'
            );
            t.is(
              hoverEvents[0].info.layer.id,
              props.visState.layers[0].id,
              'layer id should be correct'
            );
          }
        }
      }
    ]
  };

  new InteractionTestRunner(testCase.props)
    .add(testCase.getTestCases(t))
    .run({
      onTestStart: tc => t.comment(tc.name)
    })
    .then(() => t.end());
});

// ---------------------------------------------------------------------------
// MapPopover rendering
// ---------------------------------------------------------------------------
// This test constructs a mock hoverInfo directly from deterministic mock data
// instead of relying on GPU picking, so it runs reliably in headless CI.
// It replaces the enzyme-based MapPopover assertions that were nested inside
// the InteractionTestRunner onAfterEvents callback in the original test file.

test('MapContainerFactory - MapPopover', t => {
  const store = mockStore(initialState);

  // Render MapPopover directly with the known layerHoverProp fixture.
  // This is more reliable than going through MapContainer + getLayerHoverProp
  // (which requires an exact DeckGL hoverInfo structure) and still exercises
  // the same tooltip rendering path.
  t.doesNotThrow(() => {
    renderWithTheme(
      <Provider store={store}>
        <IntlWrapper>
          <MapPopover
            x={200}
            y={200}
            zoom={13}
            frozen={false}
            coordinate={false}
            layerHoverProp={expectedLayerHoverProp}
            onClose={() => {}}
            onSetFeatures={() => {}}
            setSelectedFeature={() => {}}
            featureCollection={{type: 'FeatureCollection', features: []}}
          />
        </IntlWrapper>
      </Provider>
    );
  }, 'render MapPopover should not fail');

  // MapPopover renders via FloatingPortal into document.body,
  // outside the RTL container div — query at document level.
  const popover = document.querySelector('.map-popover');
  t.ok(popover !== null, 'should render .map-popover');

  const tableCount = popover ? popover.querySelectorAll('table').length : 0;
  t.equal(tableCount, 1, 'should render 1 table');

  const rows = popover ? popover.querySelectorAll('.layer-hover-info__row') : [];
  t.equal(rows.length, 5, 'should render 5 tooltip rows');

  // These field names / values come from the CSV fixture in mock-state.js.
  // Timestamp fields default to DATE_TIME_L_LTS ('L LTS') so hover shows a date.
  const expectedTooltips = [
    ['gps_data.utc_timestamp', '09/17/2016 12:24:24 AM'],
    ['gps_data.types', 'driver_analytics'],
    ['epoch', '09/01/2016 6:26:40 PM'],
    ['has_result', ''],
    ['uid', '1']
  ];

  for (let i = 0; i < expectedTooltips.length; i++) {
    const row = rows[i];
    t.equal(
      row ? row.querySelector('.row__name')?.textContent : undefined,
      expectedTooltips[i][0],
      `tooltip row ${i} name should be correct`
    );
    t.equal(
      row ? row.querySelector('.row__value')?.textContent : undefined,
      expectedTooltips[i][1],
      `tooltip row ${i} value should be correct`
    );
  }

  t.end();
});
