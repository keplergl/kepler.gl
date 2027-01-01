// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useRef, useState, useReducer} from 'react';
import {act, fireEvent, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MapStateActions, UIStateActions, VisStateActions} from '@kepler.gl/actions';
import {
  INITIAL_MAP_STATE,
  INITIAL_UI_STATE,
  mapStateUpdaters,
  uiStateReducer
} from '@kepler.gl/reducers';
import {MapViewMode} from '@kepler.gl/constants';
import {Annotation, CameraBookmark, CameraTour} from '@kepler.gl/types';
import {evaluateCameraTour} from '@kepler.gl/utils';
import {renderWithTheme, IntlWrapper} from 'test/helpers/component-jest-utils';
import {MapViewStateContext} from '../../map-view-state-context';
import {RootContext} from '../../context';
import CameraTourConfig, {CameraTourConfigProps} from './camera-tour-config';
import CameraTourPlaybackProvider from './camera-tour-playback-provider';
import EffectAnimationPreviewProvider from '../../effects/effect-animation-preview';
import CameraBookmarks from './camera-bookmarks';
import CameraBookmarkControl from '../../map/camera-bookmark-control';
import {getCameraTourPathLayers} from '../../map/camera-tour-path';

const camera = {longitude: 10, latitude: 20, zoom: 6, bearing: 30, pitch: 45};
const tour: CameraTour = {
  stops: [
    {id: 'home', name: 'Home', camera, holdDurationMs: 1000, travelDurationMs: 2000},
    {
      id: 'work',
      name: 'Work',
      camera: {...camera, longitude: 50, zoom: 10},
      holdDurationMs: 1000,
      travelDurationMs: 9999
    }
  ]
};

function setup(
  initial: CameraTour | null = tour,
  options: {
    bookmarks?: CameraBookmark[];
    annotations?: Annotation[];
    mapState?: typeof INITIAL_MAP_STATE;
    liveCamera?: typeof camera;
    floatingBookmarks?: boolean;
    bookmarksEnabled?: boolean;
  } = {}
) {
  const updateMap = jest.fn();
  const commit = jest.fn();
  const toggle = jest.fn();
  let updateBookmarks: React.Dispatch<React.SetStateAction<CameraBookmark[]>>;
  const mapState = options.mapState || {...INITIAL_MAP_STATE, ...camera};
  function Harness() {
    const root = useRef<HTMLDivElement>(null);
    const [value, setValue] = useState(initial);
    const [bookmarks, setBookmarks] = useState(options.bookmarks || []);
    updateBookmarks = setBookmarks;
    const [enabled, setEnabled] = useState(true);
    return (
      <RootContext.Provider value={root}>
        <div ref={root}>
          <div className="maps">
            <button type="button">Map surface</button>
          </div>
          <div className="geocoder-panel">
            <input aria-label="Search map" />
          </div>
          <CameraBookmarks
            bookmarks={[{id: 'saved', name: 'Saved view', camera}]}
            enabled={options.bookmarksEnabled === true}
            mapState={mapState}
            mapStateActions={{...MapStateActions, updateMap}}
            visStateActions={VisStateActions}
          />
          {options.floatingBookmarks && (
            <CameraBookmarkControl
              bookmarks={[{id: 'saved', name: 'Saved view', camera}]}
              mapState={mapState}
              mapStateActions={{...MapStateActions, updateMap}}
              mapControls={{
                ...INITIAL_UI_STATE.mapControls,
                cameraBookmarks: {
                  ...INITIAL_UI_STATE.mapControls.cameraBookmarks,
                  active: true,
                  show: options.bookmarksEnabled === true
                }
              }}
              setMapControlSettings={jest.fn()}
            />
          )}
          <CameraTourConfig
            tour={value}
            annotations={options.annotations}
            enabled={enabled}
            uiStateActions={{
              ...UIStateActions,
              setMapControlVisibility: Object.assign((control: string, show: boolean) => {
                toggle(control, show);
                setEnabled(show);
                return UIStateActions.setMapControlVisibility(control, show);
              }, UIStateActions.setMapControlVisibility)
            }}
            bookmarks={bookmarks}
            mapState={mapState}
            mapStateActions={{...MapStateActions, updateMap}}
            visStateActions={{
              ...VisStateActions,
              setCameraTour: Object.assign((next: CameraTour | null) => {
                commit(next);
                setValue(next);
                return VisStateActions.setCameraTour(next);
              }, VisStateActions.setCameraTour)
            }}
          />
        </div>
      </RootContext.Provider>
    );
  }
  const rendered = renderWithTheme(
    <IntlWrapper>
      <MapViewStateContext.Provider
        value={{
          getInternalViewState: () => options.liveCamera || mapState,
          setInternalViewState: jest.fn()
        }}
      >
        <Harness />
      </MapViewStateContext.Provider>
    </IntlWrapper>
  );
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  return {
    ...rendered,
    updateMap,
    commit,
    toggle,
    changeBookmarks: (bookmarks: CameraBookmark[]) => act(() => updateBookmarks(bookmarks))
  };
}

let callbacks: Map<number, FrameRequestCallback>;
let nextFrame: number;
beforeEach(() => {
  callbacks = new Map();
  nextFrame = 0;
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
    callbacks.set(++nextFrame, callback);
    return nextFrame;
  });
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
    callbacks.delete(id);
  });
  jest.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => jest.restoreAllMocks());

function frame(time: number) {
  const pending = [...callbacks.values()];
  callbacks.clear();
  act(() => pending.forEach(callback => callback(time)));
}

test('captures the live view, renames it and removes the last stop without datasets', () => {
  const liveCamera = {...camera};
  const {commit} = setup(null, {liveCamera});
  expect(screen.queryByRole('menu')).toBeNull();
  liveCamera.zoom = 12;
  fireEvent.click(screen.getByRole('button', {name: 'Add stop'}));
  expect(commit.mock.lastCall[0].stops[0].camera).toEqual(liveCamera);
  expect(commit.mock.lastCall[0].stops[0].holdDurationMs).toBe(0);
  expect(screen.getByRole('spinbutton', {name: 'Hold (s)'})).toHaveValue(0);
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('0 s');
  fireEvent.change(screen.getByRole('textbox', {name: 'Stop name'}), {
    target: {value: 'New view'}
  });
  expect(commit.mock.lastCall[0].stops[0].name).toBe('New view');
  fireEvent.click(screen.getByRole('button', {name: 'Delete'}));
  expect(commit.mock.lastCall[0]).toBeNull();
});

test('copies bookmarks and updates a stop from the current view without modifying the bookmark', () => {
  const bookmark = {
    id: 'bookmark',
    name: 'A long saved view over the eastern waterfront and harbour',
    camera: {...camera}
  };
  const liveCamera = {...camera, bearing: 80, pitch: 60};
  const {commit} = setup(null, {bookmarks: [bookmark], liveCamera});
  fireEvent.click(screen.getByRole('button', {name: 'Add stop'}));
  fireEvent.click(screen.getByTitle(bookmark.name));
  const saved = commit.mock.lastCall[0].stops[0];
  expect(saved.name).toBe(bookmark.name);
  expect(saved.holdDurationMs).toBe(0);
  expect(saved.camera).toEqual(bookmark.camera);
  expect(saved.camera).not.toBe(bookmark.camera);
  bookmark.camera.zoom = 20;
  expect(saved.camera.zoom).toBe(6);
  liveCamera.pitch = 70;
  fireEvent.click(screen.getByRole('button', {name: 'Pick current location'}));
  expect(commit.mock.lastCall[0].stops[0].camera).toEqual(liveCamera);
  expect(bookmark.camera.pitch).toBe(45);
});

test('Add stop menu selects bookmarks by ID with the keyboard and supports repeated choices', async () => {
  const user = userEvent.setup();
  const bookmarks = [
    {id: 'current', name: 'Same saved view', camera},
    {id: 'second', name: 'Same saved view', camera: {...camera, longitude: 50}}
  ];
  const {commit, updateMap} = setup(null, {bookmarks});
  const button = screen.getByRole('button', {name: 'Add stop'});
  const chooseSecond = async () => {
    button.focus();
    await user.keyboard('{Enter}{ArrowDown}{ArrowDown}{Enter}');
  };
  await chooseSecond();
  expect(commit.mock.lastCall[0].stops[0].camera).toEqual(bookmarks[1].camera);
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute('aria-expanded', 'false');
  await chooseSecond();
  const stops = commit.mock.lastCall[0].stops;
  expect(stops).toHaveLength(2);
  expect(stops[1].camera).toEqual(bookmarks[1].camera);
  expect(stops[1].id).not.toBe(stops[0].id);
  expect(updateMap).not.toHaveBeenCalled();
});

test('menu dismissal never adds a stop and restores trigger focus', async () => {
  const user = userEvent.setup();
  const {commit} = setup(null, {bookmarks: [{id: 'saved', name: 'Saved', camera}]});
  const button = screen.getByRole('button', {name: 'Add stop'});
  button.focus();
  await user.keyboard(' ');
  expect(screen.getByRole('menu')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).toBeNull();
  expect(button).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  await user.keyboard('{Tab}');
  expect(screen.queryByRole('menu')).toBeNull();
  expect(button).toHaveFocus();
  await user.click(button);
  await user.click(document.querySelector('.ReactModal__Overlay') as HTMLElement);
  expect(screen.queryByRole('menu')).toBeNull();
  expect(button).toHaveFocus();
  expect(commit).not.toHaveBeenCalled();
});

test('Current view captures the live camera at selection and interrupts playback', () => {
  const liveCamera = {...camera};
  const {commit, updateMap} = setup(tour, {
    liveCamera,
    bookmarks: [{id: 'saved', name: 'Saved', camera}]
  });
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  updateMap.mockClear(); // Playback applies the initial frame when Play is pressed.
  fireEvent.click(screen.getByRole('button', {name: 'Add stop'}));
  expect(commit).not.toHaveBeenCalled();
  liveCamera.zoom = 15;
  fireEvent.click(screen.getByRole('menuitem', {name: 'Current view'}));
  expect(commit.mock.lastCall[0].stops[2].camera).toEqual(liveCamera);
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
  frame(1000);
  expect(updateMap).not.toHaveBeenCalled();
});

test('menu keeps focused bookmark identity through changes and closes when bookmarks disappear', async () => {
  const user = userEvent.setup();
  const first = {id: 'first', name: 'First', camera};
  const second = {id: 'second', name: 'Second', camera: {...camera, zoom: 10}};
  const {commit, changeBookmarks} = setup(null, {bookmarks: [first, second]});
  const button = screen.getByRole('button', {name: 'Add stop'});
  await user.click(button);
  await user.keyboard('{End}');
  expect(screen.getByRole('menuitem', {name: 'Second'})).toHaveFocus();
  changeBookmarks([{...second, name: 'Renamed', camera: {...camera, zoom: 12}}, first]);
  expect(screen.getByRole('menuitem', {name: 'Renamed'})).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(commit.mock.lastCall[0].stops[0]).toMatchObject({name: 'Renamed', camera: {zoom: 12}});
  await user.click(button);
  await user.keyboard('{End}');
  changeBookmarks([second]);
  expect(screen.getByRole('menuitem', {name: 'Current view'})).toHaveFocus();
  changeBookmarks([]);
  expect(screen.queryByRole('menu')).toBeNull();
  expect(button).toHaveFocus();
  changeBookmarks([first]);
  expect(screen.queryByRole('menu')).toBeNull();
  changeBookmarks([]);
  await user.click(button);
  expect(commit.mock.lastCall[0].stops).toHaveLength(2);
});

test('long bookmark lists remain keyboard reachable and preserve their full names', async () => {
  const user = userEvent.setup();
  const bookmarks = Array.from({length: 45}, (_, index) => ({
    id: `saved-${index}`,
    name: `A long saved view of the waterfront and harbour number ${index}`,
    camera: {...camera, longitude: index}
  }));
  const {commit} = setup(null, {bookmarks});
  await user.click(screen.getByRole('button', {name: 'Add stop'}));
  await user.keyboard('{End}{Enter}');
  expect(commit.mock.lastCall[0].stops[0]).toMatchObject({
    name: bookmarks[44].name,
    camera: bookmarks[44].camera
  });
});

test('unavailable capture is disabled while saved sources and disabled-tour authoring remain usable', async () => {
  const user = userEvent.setup();
  const invalidCamera = {...camera, zoom: NaN};
  const {commit, changeBookmarks} = setup(null, {
    liveCamera: invalidCamera,
    mapState: {...INITIAL_MAP_STATE, ...invalidCamera},
    bookmarks: [{id: 'saved', name: 'Saved', camera}]
  });
  fireEvent.click(screen.getByRole('checkbox', {name: 'Enable camera animation'}));
  await user.click(screen.getByRole('button', {name: 'Add stop'}));
  expect(screen.getByRole('menuitem', {name: 'Current view'})).toBeDisabled();
  expect(screen.getByRole('menuitem', {name: 'Saved'})).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(commit.mock.lastCall[0].stops[0].camera).toEqual(camera);
  changeBookmarks([]);
  expect(screen.getByRole('button', {name: 'Add stop'})).toBeDisabled();
});

test('duplicates and deletes the addressed stop while preserving selection and total duration', () => {
  const {commit, updateMap} = setup();
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('4 s');
  fireEvent.click(screen.getByRole('button', {name: 'Duplicate'}));
  const duplicate = commit.mock.lastCall[0].stops[1];
  expect(duplicate.id).not.toBe('home');
  expect(duplicate.camera).toEqual(camera);
  expect(duplicate.camera).not.toBe(camera);
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('7 s');
  expect(screen.getByRole('button', {name: 'Stop 2: Home'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(screen.getByRole('button', {name: 'Stop 2: Home'})).toHaveFocus();
  fireEvent.click(screen.getByRole('button', {name: 'Delete'}));
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveFocus();
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(commit.mock.lastCall[0]).toEqual(tour);
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('4 s');
  expect(updateMap).not.toHaveBeenCalled();
});

test('edits hold and travel in seconds and rejects invalid or unsafe total durations', () => {
  const {commit} = setup();
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Hold (s)'}), {
    target: {value: '1.5'}
  });
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Travel to next (s)'}), {
    target: {value: '3.5'}
  });
  expect(commit.mock.lastCall[0].stops[0]).toMatchObject({
    holdDurationMs: 1500,
    travelDurationMs: 3500
  });
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('6 s');
  commit.mockClear();
  for (const value of ['-1', '', '9007199254740']) {
    fireEvent.change(screen.getByRole('spinbutton', {name: 'Hold (s)'}), {target: {value}});
  }
  expect(commit).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('6 s');
  fireEvent.click(screen.getByRole('button', {name: 'Stop 2: Work'}));
  expect(screen.queryByRole('spinbutton', {name: 'Travel to next (s)'})).toBeNull();
  expect(screen.getByRole('spinbutton', {name: 'Hold (s)'})).toHaveValue(1);
  expect(commit).not.toHaveBeenCalled();
});

test.each(['Hold (s)', 'Travel to next (s)'])(
  'allows clearing and retyping %s without saving invalid timing',
  async name => {
    const {commit} = setup();
    const user = userEvent.setup();
    const input = screen.getByRole('spinbutton', {name});
    await user.clear(input);
    expect(input).toHaveValue(null);
    expect(commit).not.toHaveBeenCalled();
    await user.type(input, '5');
    expect(input).toHaveValue(5);
    await user.tab();
    expect(input).toHaveValue(5);
    expect(commit.mock.lastCall[0].stops[0]).toMatchObject(
      name === 'Hold (s)' ? {holdDurationMs: 5000} : {travelDurationMs: 5000}
    );

    commit.mockClear();
    await user.clear(input);
    await user.tab();
    expect(input).toHaveValue(5);
    expect(commit).not.toHaveBeenCalled();
    fireEvent.change(input, {target: {value: '-1'}});
    fireEvent.blur(input);
    expect(input).toHaveValue(5);
    expect(commit).not.toHaveBeenCalled();
  }
);

test('discarded timing text does not follow selection or hide external updates', () => {
  setup();
  const input = screen.getByRole('spinbutton', {name: 'Hold (s)'});
  fireEvent.change(input, {target: {value: ''}});
  fireEvent.click(screen.getByRole('button', {name: 'Stop 2: Work'}));
  expect(screen.getByRole('spinbutton', {name: 'Hold (s)'})).toHaveValue(1);
  fireEvent.click(screen.getByRole('button', {name: 'Stop 1: Home'}));
  expect(screen.getByRole('spinbutton', {name: 'Hold (s)'})).toHaveValue(1);
});

test('scrubbing and playback evaluate the same camera at the same timestamp', () => {
  const {updateMap} = setup();
  fireEvent.change(screen.getByRole('slider', {name: 'Camera tour time'}), {
    target: {value: '1500'}
  });
  const expected = {...evaluateCameraTour(tour, 1500), transitionDuration: 0};
  expect(updateMap).toHaveBeenLastCalledWith(expected);
  fireEvent.click(screen.getByRole('button', {name: 'Restart'}));
  expect(updateMap).toHaveBeenLastCalledWith({...camera, transitionDuration: 0});
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(1500);
  expect(updateMap).toHaveBeenLastCalledWith(expected);
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('1.5 s');
  fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
  updateMap.mockClear();
  frame(2000);
  expect(updateMap).not.toHaveBeenCalled();
  expect(callbacks.size).toBe(0);
});

test.each([
  {direction: 1, globe: false},
  {direction: -1, globe: false},
  {direction: 1, globe: true},
  {direction: -1, globe: true}
])('plays through the antimeridian (direction $direction, globe $globe)', ({direction, globe}) => {
  const start = {...camera, longitude: 178 * direction};
  const end = {...camera, longitude: -178 * direction};
  const crossing: CameraTour = {
    stops: [
      {id: 'start', name: 'Start', camera: start, holdDurationMs: 0, travelDurationMs: 1000},
      {id: 'end', name: 'End', camera: end, holdDurationMs: 0, travelDurationMs: 0}
    ]
  };
  let state = {
    ...INITIAL_MAP_STATE,
    ...start,
    ...(globe ? {globe: {...INITIAL_MAP_STATE.globe!, enabled: true}} : {})
  };
  const {updateMap} = setup(crossing, {mapState: state});
  updateMap.mockImplementation(viewport => {
    state = mapStateUpdaters.updateMapUpdater(state, MapStateActions.updateMap(viewport));
  });

  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(250);
  expect(state.longitude).toBeCloseTo(178.625 * direction);
  frame(500);
  expect(state.longitude).toBe(180 * direction);
  frame(750);
  expect(state.longitude).toBeCloseTo(-178.625 * direction);
  frame(900);
  expect(state.longitude).toBeCloseTo(-178.112 * direction);
  frame(1000);
  expect(state.longitude).toBe(end.longitude);
});

test('reserves a fixed elapsed-time width while scrubbing through fractional seconds', () => {
  setup({
    stops: [{...tour.stops[0], holdDurationMs: 1000000, travelDurationMs: 0}]
  });
  const elapsed = screen.getByLabelText('Elapsed time');
  const slider = screen.getByRole('slider', {name: 'Camera tour time'});
  const reservedWidth = getComputedStyle(elapsed).width;
  // A minimum width still lets intrinsic text width take space from the slider.
  expect(reservedWidth).toMatch(/^\d+ch$/);
  for (const [value, text] of [
    [0, '0 s'],
    [10, '0.01 s'],
    [9990, '9.99 s'],
    [10000, '10 s'],
    [999990, '999.99 s'],
    [1000000, '1,000 s']
  ] as const) {
    fireEvent.change(slider, {target: {value: String(value)}});
    expect(elapsed).toHaveTextContent(text);
    expect(getComputedStyle(elapsed).width).toBe(reservedWidth);
    expect(slider).toHaveValue(String(value));
  }
});

test('resumes elapsed time, finishes exactly at the end, and replays from the beginning', () => {
  const {updateMap} = setup();
  fireEvent.change(screen.getByRole('slider'), {target: {value: '1500'}});
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(500);
  expect(updateMap).toHaveBeenLastCalledWith({
    ...evaluateCameraTour(tour, 2000),
    transitionDuration: 0
  });
  frame(5000);
  expect(updateMap).toHaveBeenLastCalledWith({...tour.stops[1].camera, transitionDuration: 0});
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('4 s');
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
  expect(callbacks.size).toBe(0);
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  expect(updateMap).toHaveBeenLastCalledWith({...camera, transitionDuration: 0});
});

test('marker selection is separate from Go to and the playback position', () => {
  const {updateMap, commit} = setup();
  fireEvent.click(screen.getByRole('button', {name: 'Stop 2: Work'}));
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  expect(screen.getByRole('button', {name: 'Stop 1: Home'})).toHaveAttribute(
    'aria-current',
    'step'
  );
  expect(screen.getByRole('slider')).toHaveValue('0');
  expect(updateMap).not.toHaveBeenCalled();
  expect(commit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name: 'Go to'}));
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveAttribute(
    'aria-current',
    'step'
  );
  expect(screen.getByRole('slider')).toHaveValue('3000');
  expect(updateMap).toHaveBeenLastCalledWith({...tour.stops[1].camera, transitionDuration: 0});
});

test.each([0, 1000])(
  'Go to uses the selected camera at coincident arrivals with a final hold of %i ms',
  holdDurationMs => {
    const coincident = {
      stops: [
        {...tour.stops[0], holdDurationMs: 0, travelDurationMs: 0},
        {...tour.stops[1], holdDurationMs}
      ]
    };
    const {updateMap} = setup(coincident);
    if (holdDurationMs) fireEvent.click(screen.getByRole('button', {name: 'Play'}));
    const staleCallback = [...callbacks.values()][0];
    updateMap.mockClear();
    fireEvent.click(screen.getByRole('button', {name: 'Go to'}));
    expect(updateMap).toHaveBeenCalledTimes(1);
    expect(updateMap).toHaveBeenLastCalledWith({...camera, transitionDuration: 0});
    expect(screen.getByRole('slider')).toHaveValue('0');
    expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
    expect(callbacks.size).toBe(0);
    if (staleCallback) act(() => staleCallback(500));
    expect(updateMap).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', {name: 'Stop 2: Work'}));
    fireEvent.click(screen.getByRole('button', {name: 'Go to'}));
    expect(updateMap).toHaveBeenLastCalledWith({...tour.stops[1].camera, transitionDuration: 0});
    fireEvent.click(screen.getByRole('button', {name: 'Stop 1: Home'}));
    fireEvent.click(screen.getByRole('button', {name: 'Go to'}));
    fireEvent.click(screen.getByRole('button', {name: 'Restart'}));
    expect(updateMap).toHaveBeenLastCalledWith({...tour.stops[1].camera, transitionDuration: 0});
  }
);

test.each(['pointerDown', 'wheel', 'keyDown'] as const)(
  'manual map %s pauses playback before more frames',
  event => {
    const {updateMap} = setup();
    fireEvent.click(screen.getByRole('button', {name: 'Play'}));
    const staleCallback = [...callbacks.values()][0];
    fireEvent[event](screen.getByRole('button', {name: 'Map surface'}));
    expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
    updateMap.mockClear();
    act(() => staleCallback(1000));
    expect(updateMap).not.toHaveBeenCalled();
    expect(callbacks.size).toBe(0);
  }
);

test('search navigation pauses playback while unrelated sidebar pointer events do not', () => {
  setup();
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  fireEvent.pointerDown(screen.getByRole('textbox', {name: 'Stop name'}));
  expect(screen.getByRole('button', {name: 'Pause'})).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole('textbox', {name: 'Search map'}), {key: 'Enter'});
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
});

test('editing and unmounting cancel playback while collapsing only hides the editor', () => {
  const {unmount, updateMap} = setup();
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  fireEvent.change(screen.getByRole('textbox', {name: 'Stop name'}), {
    target: {value: 'Changed'}
  });
  expect(callbacks.size).toBe(0);
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('0 s');
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  expect(screen.queryByRole('button', {name: 'Pause'})).toBeNull();
  expect(callbacks.size).toBe(1);
  frame(1500);
  expect(updateMap).toHaveBeenLastCalledWith({
    ...evaluateCameraTour(tour, 1500),
    transitionDuration: 0
  });
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  expect(screen.getByRole('button', {name: 'Pause'})).toBeInTheDocument();
  unmount();
  expect(callbacks.size).toBe(0);
});

test('zero-duration tours disable playback but can jump to their evaluated camera', () => {
  const instant = {
    stops: tour.stops.map(stop => ({...stop, holdDurationMs: 0, travelDurationMs: 0}))
  };
  const {updateMap} = setup(instant);
  expect(screen.getByRole('button', {name: 'Play'})).toBeDisabled();
  expect(screen.getByRole('slider')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', {name: 'Restart'}));
  expect(updateMap).toHaveBeenLastCalledWith({...tour.stops[1].camera, transitionDuration: 0});
});

test.each([
  {...INITIAL_MAP_STATE, isSplit: true},
  {...INITIAL_MAP_STATE, globe: {...INITIAL_MAP_STATE.globe!, enabled: true}}
])('supports tour editing and playback in split/globe modes', mapState => {
  const {updateMap} = setup(tour, {
    mapState,
    bookmarks: [{id: 'saved', name: 'Saved view', camera}]
  });
  expect(screen.getByRole('button', {name: 'Play'})).toBeEnabled();
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  expect(updateMap).toHaveBeenLastCalledWith({
    ...camera,
    ...(mapState.globe?.enabled ? {pitch: 0, bearing: 0} : {}),
    transitionDuration: 0
  });
  fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
});

test('navigating to a saved bookmark pauses the tour before the next frame', () => {
  const {updateMap} = setup(tour, {bookmarksEnabled: true});
  fireEvent.click(screen.getByRole('button', {name: 'Bookmarks'}));
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  fireEvent.click(
    within(document.querySelector('.interaction-camera-bookmarks') as HTMLElement).getByRole(
      'button',
      {name: 'Go to'}
    )
  );
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
  expect(updateMap).toHaveBeenLastCalledWith(expect.objectContaining({transitionDuration: 1000}));
  updateMap.mockClear();
  frame(1500);
  expect(updateMap).not.toHaveBeenCalled();
});

test('disabling pauses immediately, preserves stops and elapsed time, and re-enables paused', () => {
  const {updateMap, commit, toggle} = setup();
  const enable = screen.getByRole('checkbox', {name: 'Enable camera animation'});
  const expand = screen.getByRole('button', {name: 'Camera animation'});
  expect(enable).toBeChecked();
  expect(document.getElementById(expand.getAttribute('aria-controls') || '')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(1500);
  const staleCallback = [...callbacks.values()][0];
  fireEvent.click(enable);
  expect(toggle).toHaveBeenLastCalledWith('cameraTour', false);
  expect(enable).not.toBeChecked();
  expect(expand).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('button', {name: 'Play'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Restart'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Go to'})).toBeDisabled();
  expect(screen.getByRole('slider')).toBeDisabled();
  updateMap.mockClear();
  act(() => staleCallback(2000));
  fireEvent.click(screen.getByRole('button', {name: 'Stop 2: Work'}));
  expect(updateMap).not.toHaveBeenCalled();
  expect(callbacks.size).toBe(0);
  expect(commit).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('1.5 s');
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  fireEvent.click(expand);
  fireEvent.click(enable);
  expect(expand).toHaveAttribute('aria-expanded', 'false');
  expect(callbacks.size).toBe(0);
  fireEvent.click(expand);
  expect(screen.getByRole('button', {name: 'Play'})).toBeEnabled();
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('1.5 s');
  expect(commit).not.toHaveBeenCalled();
});

test('floating bookmark navigation outside the map pauses playback before any stale frame', () => {
  const {updateMap} = setup(tour, {floatingBookmarks: true, bookmarksEnabled: true});
  const navigate = screen.getByRole('button', {name: 'Saved view'});
  expect(navigate.closest('.maps')).toBeNull();
  expect(navigate.closest('.camera-bookmark-panel')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  const staleCallback = [...callbacks.values()][0];
  fireEvent.click(navigate);
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
  expect(updateMap).toHaveBeenLastCalledWith(expect.objectContaining({transitionDuration: 1000}));
  updateMap.mockClear();
  act(() => staleCallback(1500));
  expect(updateMap).not.toHaveBeenCalled();
  expect(callbacks.size).toBe(0);
});

const pointerEventDescriptor = Object.getOwnPropertyDescriptor(window, 'PointerEvent');
beforeAll(() => {
  class TestPointerEvent extends MouseEvent {
    pointerId = 1;
    isPrimary = true;
    pointerType = 'mouse';
  }
  Object.defineProperty(window, 'PointerEvent', {configurable: true, value: TestPointerEvent});
});
afterAll(() => {
  if (pointerEventDescriptor) Object.defineProperty(window, 'PointerEvent', pointerEventDescriptor);
  else Reflect.deleteProperty(window, 'PointerEvent');
});

function measureStops(coincident = false) {
  const original = HTMLElement.prototype.getBoundingClientRect;
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      if (!this.classList.contains('camera-tour-marker-slot')) return original.call(this);
      const markers = Array.from(
        this.parentElement?.querySelectorAll('.camera-tour-marker-slot') || []
      );
      const left = coincident ? 0 : markers.indexOf(this) * 100;
      return {
        x: left,
        y: 0,
        top: 0,
        left,
        right: left + 100,
        bottom: 40,
        width: 100,
        height: 40,
        toJSON: () => ({})
      };
    });
}

test('keyboard selection stays available but Space and arrows never reorder stops', async () => {
  measureStops();
  const {commit, updateMap} = setup();
  const home = screen.getByRole('button', {name: 'Stop 1: Home'});
  const work = screen.getByRole('button', {name: 'Stop 2: Work'});
  home.focus();
  fireEvent.keyDown(home, {key: ' ', code: 'Space'});
  fireEvent.keyUp(home, {key: ' ', code: 'Space'});
  fireEvent.click(home); // The native Space keyup click, which fireEvent does not synthesize.
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  expect(home).not.toHaveAttribute('data-dragging');
  fireEvent.keyDown(home, {key: 'ArrowRight', code: 'ArrowRight'});
  expect(work).toHaveFocus();
  expect(work).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('spinbutton', {name: 'Travel to next (s)'})).toBeNull();
  fireEvent.keyDown(work, {key: ' ', code: 'Space'});
  fireEvent.keyUp(work, {key: ' ', code: 'Space'});
  fireEvent.click(work);
  fireEvent.keyDown(work, {key: 'Escape', code: 'Escape'});
  expect(work).not.toHaveAttribute('data-dragging');
  expect(work).toHaveAccessibleName('Stop 2: Work');
  fireEvent.keyDown(work, {key: 'ArrowLeft', code: 'ArrowLeft'});
  expect(home).toHaveFocus();
  expect(home).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('spinbutton', {name: 'Travel to next (s)'})).toHaveValue(2);
  fireEvent.keyDown(home, {key: 'Enter', code: 'Enter'});
  expect(home).toHaveAttribute('aria-pressed', 'true');
  expect(home).toHaveAccessibleName('Stop 1: Home');
  expect(commit).not.toHaveBeenCalled();
  expect(updateMap).not.toHaveBeenCalled();
});

test('selected-stop actions and timing edit only that stop without dragging or navigation', () => {
  measureStops();
  const liveCamera = {...camera, pitch: 60};
  const {commit, updateMap} = setup(tour, {liveCamera});
  const work = screen.getByRole('button', {name: 'Stop 2: Work'});
  fireEvent.click(work);
  const capture = screen.getByRole('button', {name: 'Pick current location'});
  fireEvent.pointerDown(capture, {button: 0, clientX: 180, clientY: 120});
  fireEvent.pointerMove(document, {clientX: 20, clientY: 120});
  fireEvent.pointerUp(document);
  fireEvent.click(capture);
  expect(commit).toHaveBeenLastCalledWith({
    stops: [tour.stops[0], {...tour.stops[1], camera: liveCamera}]
  });
  expect(work).not.toHaveAttribute('data-dragging');
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  updateMap.mockClear();
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Hold (s)'}), {
    target: {value: '2'}
  });
  expect(commit.mock.lastCall[0].stops[1]).toMatchObject({
    id: 'work',
    holdDurationMs: 2000,
    travelDurationMs: 9999
  });
  expect(callbacks.size).toBe(0);
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
  expect(updateMap).not.toHaveBeenCalled();
});

test('pointer reorder preserves the selected stop and its durations without navigating', async () => {
  measureStops();
  const {commit, updateMap} = setup();
  const home = screen.getByRole('button', {name: 'Stop 1: Home'});
  const work = screen.getByRole('button', {name: 'Stop 2: Work'});
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  const staleCallback = [...callbacks.values()][0];
  updateMap.mockClear();
  fireEvent.pointerDown(work, {button: 0, clientX: 150, clientY: 20});
  work.focus(); // Simulate the pointer-focus default omitted by fireEvent.
  fireEvent.pointerMove(document, {clientX: 144, clientY: 20});
  await waitFor(() => expect(work).toHaveAttribute('data-dragging', 'true'));
  expect(callbacks.size).toBe(0);
  const positions = [home.parentElement!.style.left, work.parentElement!.style.left];
  fireEvent.pointerMove(document, {clientX: 50, clientY: 20});
  expect([home.parentElement!.style.left, work.parentElement!.style.left]).toEqual(positions);
  fireEvent.pointerUp(document, {clientX: 50, clientY: 20});
  fireEvent.click(work); // The post-drag click must not select or navigate.
  await waitFor(() => expect(commit).toHaveBeenCalledWith({stops: [tour.stops[1], tour.stops[0]]}));
  expect(home).toHaveAttribute('aria-pressed', 'true');
  expect(home).toHaveAccessibleName('Stop 2: Home');
  expect(work).toHaveAttribute('aria-pressed', 'false');
  expect(work).not.toHaveAttribute('data-dragging');
  expect(work).toHaveFocus();
  act(() => staleCallback(1500));
  expect(updateMap).not.toHaveBeenCalled();
  await waitFor(() => {
    fireEvent.click(work);
    expect(work).toHaveAttribute('aria-pressed', 'true');
  });
  expect(screen.getByRole('spinbutton', {name: 'Travel to next (s)'})).toHaveValue(9.999);
  expect(updateMap).not.toHaveBeenCalled();
});

test.each(['pointercancel', 'escape', 'outside'] as const)(
  'pointer %s cancels reorder without saving or navigation',
  async cancel => {
    measureStops();
    const {commit, updateMap} = setup();
    const home = screen.getByRole('button', {name: 'Stop 1: Home'});
    fireEvent.pointerDown(home, {button: 0, clientX: 50, clientY: 20});
    fireEvent.pointerMove(document, {clientX: 56, clientY: 20});
    await waitFor(() => expect(home).toHaveAttribute('data-dragging', 'true'));
    fireEvent.pointerMove(document, {clientX: 150, clientY: 20});
    if (cancel === 'pointercancel') fireEvent.pointerCancel(document);
    else if (cancel === 'escape') fireEvent.keyDown(document, {key: 'Escape', code: 'Escape'});
    else {
      fireEvent.pointerMove(document, {clientX: 500, clientY: 500});
      fireEvent.pointerUp(document, {clientX: 500, clientY: 500});
    }
    expect(home).not.toHaveAttribute('data-dragging');
    expect(home).toHaveAttribute('aria-pressed', 'true');
    expect(home).toHaveAccessibleName('Stop 1: Home');
    expect(commit).not.toHaveBeenCalled();
    expect(updateMap).not.toHaveBeenCalled();
    // dnd-kit suppresses the click immediately following cancellation; let it release
    // before the next test tries to open its freshly mounted panel.
    await waitFor(() => {
      const work = screen.getByRole('button', {name: 'Stop 2: Work'});
      fireEvent.click(work);
      expect(work).toHaveAttribute('aria-pressed', 'true');
    });
  }
);

test('one-stop deletion restores capture focus and empty controls; many stops stay keyboard-accessible', () => {
  const {unmount, commit} = setup({stops: [tour.stops[0]]});
  expect(screen.getByRole('button', {name: 'Stop 1: Home'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(screen.queryByRole('spinbutton', {name: 'Travel to next (s)'})).toBeNull();
  fireEvent.click(screen.getByRole('button', {name: 'Delete'}));
  expect(commit).toHaveBeenLastCalledWith(null);
  expect(screen.getByRole('button', {name: 'Add stop'})).toHaveFocus();
  expect(screen.queryByRole('spinbutton')).toBeNull();
  expect(screen.queryByRole('group', {name: 'Animation stops'})).toBeNull();
  unmount();
  const many = {
    stops: Array.from({length: 30}, (_, index) => ({
      ...tour.stops[0],
      id: `stop-${index}`,
      name: `View ${index}`
    }))
  };
  setup(many);
  const first = screen.getByRole('button', {name: 'Stop 1: View 0'});
  const last = screen.getByRole('button', {name: 'Stop 30: View 29'});
  first.focus();
  fireEvent.keyDown(first, {key: 'End', code: 'End'});
  expect(last).toHaveFocus();
  expect(last).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('View 29');
  fireEvent.keyDown(last, {key: 'Home', code: 'Home'});
  expect(first).toHaveFocus();
  fireEvent.keyDown(first, {key: 'Enter', code: 'Enter'});
  expect(first).toHaveAttribute('aria-pressed', 'true');
});

test('normalizes Hold and Travel blocks to authored duration, including the final Hold only', () => {
  setup();
  const hold = screen.getByRole('button', {name: 'Stop 1: Home — Hold: 1 s'});
  const travel = screen.getByRole('button', {name: 'Stop 1: Home — Travel: 2 s'});
  const finalHold = screen.getByRole('button', {name: 'Stop 2: Work — Hold: 1 s'});
  // These proportions encode authored time, rather than incidental visual dimensions.
  expect(hold).toHaveStyle({left: '0%', width: '25%'});
  expect(travel).toHaveStyle({left: '25%', width: '50%'});
  expect(finalHold).toHaveStyle({left: '75%', width: '25%'});
  expect(screen.getByRole('button', {name: 'Stop 1: Home'}).parentElement).toHaveStyle({
    left: 'clamp(16px, 0%, calc(100% - 16px))'
  });
  expect(screen.getByRole('button', {name: 'Stop 2: Work'}).parentElement).toHaveStyle({
    left: 'clamp(16px, 75%, calc(100% - 16px))'
  });
  expect(screen.queryByRole('button', {name: /Stop 2: Work — Travel:/})).toBeNull();
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Travel to next (s)'}), {
    target: {value: '6'}
  });
  expect(hold).toHaveStyle({left: '0%', width: '12.5%'});
  expect(travel).toHaveStyle({left: '12.5%', width: '75%'});
  expect(finalHold).toHaveStyle({left: '87.5%', width: '12.5%'});
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('8 s');
});

test('a disabled tour keeps its stops spread over its own time on the shared preview clock', () => {
  const updateMap = jest.fn();
  const mapState = {...INITIAL_MAP_STATE, ...camera};
  renderWithTheme(
    <IntlWrapper>
      <MapViewStateContext.Provider
        value={{getInternalViewState: () => mapState, setInternalViewState: jest.fn()}}
      >
        {/* The shared clock leaves a disabled tour out, so its duration is 0 here. */}
        <EffectAnimationPreviewProvider
          effects={[]}
          enabled
          cameraTour={tour}
          cameraEnabled={false}
          updateMap={updateMap}
        >
          <CameraTourConfig
            tour={tour}
            enabled={false}
            mapState={mapState}
            mapStateActions={{...MapStateActions, updateMap}}
            visStateActions={VisStateActions}
          />
        </EffectAnimationPreviewProvider>
      </MapViewStateContext.Provider>
    </IntlWrapper>
  );
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  expect(screen.getByRole('button', {name: 'Stop 1: Home — Travel: 2 s'})).toHaveStyle({
    left: '25%',
    width: '50%'
  });
  expect(screen.getByRole('button', {name: 'Stop 2: Work — Hold: 1 s'})).toHaveStyle({
    left: '75%',
    width: '25%'
  });
});

test('looping adds travel from the last stop back to the first and can be turned off', () => {
  const stops = [tour.stops[0], {...tour.stops[1], travelDurationMs: 4000}];
  const {commit} = setup({stops});
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('4 s');
  const loop = screen.getByRole('checkbox', {name: 'Loop back to first stop'});
  fireEvent.click(loop);
  expect(commit).toHaveBeenLastCalledWith({stops, loop: true});
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('8 s');
  expect(screen.getByRole('button', {name: 'Stop 2: Work — Travel: 4 s'})).toHaveStyle({
    left: '50%',
    width: '50%'
  });
  fireEvent.click(screen.getByRole('button', {name: 'Stop 2: Work'}));
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Travel to first (s)'}), {
    target: {value: '2'}
  });
  const edited = [stops[0], {...stops[1], travelDurationMs: 2000}];
  expect(commit).toHaveBeenLastCalledWith({stops: edited, loop: true});
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('6 s');
  fireEvent.click(loop);
  expect(commit).toHaveBeenLastCalledWith({stops: edited});
  expect(screen.queryByRole('button', {name: /Stop 2: Work — Travel:/})).toBeNull();
  expect(screen.getByText('End of tour')).toBeInTheDocument();
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('4 s');
});

test('looping is rejected without clearing the tour when the closing travel is unsafe', () => {
  // Valid while open, because the final travel is ignored until the tour loops.
  const stops = [tour.stops[0], {...tour.stops[1], travelDurationMs: Number.MAX_SAFE_INTEGER}];
  const {commit} = setup({stops});
  const loop = screen.getByRole('checkbox', {name: 'Loop back to first stop'});
  fireEvent.click(loop);
  expect(commit).not.toHaveBeenCalled();
  expect(loop).not.toBeChecked();
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toBeInTheDocument();
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('4 s');
});

test('segment activation selects its owner and focuses the corresponding input without navigation or reorder', () => {
  const {commit, updateMap} = setup();
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  const staleFrame = [...callbacks.values()][0];
  updateMap.mockClear();
  fireEvent.click(screen.getByRole('button', {name: 'Stop 2: Work — Hold: 1 s'}));
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(screen.getByRole('spinbutton', {name: 'Hold (s)'})).toHaveFocus();
  expect(callbacks.size).toBe(0);
  act(() => staleFrame(1500));
  fireEvent.click(screen.getByRole('button', {name: 'Stop 1: Home — Travel: 2 s'}));
  expect(screen.getByRole('button', {name: 'Stop 1: Home'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(screen.getByRole('spinbutton', {name: 'Travel to next (s)'})).toHaveFocus();
  fireEvent.click(screen.getByRole('button', {name: 'Stop 1: Home — Hold: 1 s'}));
  expect(screen.getByRole('spinbutton', {name: 'Hold (s)'})).toHaveFocus();
  expect(commit).not.toHaveBeenCalled();
  expect(updateMap).not.toHaveBeenCalled();
});

test('coincident zero-time stops remain selectable without inventing timeline duration', () => {
  const zeroTour = {
    stops: tour.stops.map(stop => ({...stop, holdDurationMs: 0, travelDurationMs: 0}))
  };
  const {commit, updateMap} = setup(zeroTour);
  for (const stop of zeroTour.stops) {
    const hold = screen.getByRole('button', {name: new RegExp(`${stop.name} — Hold:`)});
    expect(hold).toHaveStyle({left: '0%', width: '0%'});
    expect(hold).toHaveAttribute('tabindex', '-1');
  }
  const first = screen.getByRole('button', {name: 'Stop 1: Home'});
  first.focus();
  fireEvent.keyDown(first, {key: 'ArrowRight', code: 'ArrowRight'});
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveFocus();
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  expect(screen.getByRole('spinbutton', {name: 'Hold (s)'})).toHaveValue(0);
  expect(screen.getByRole('button', {name: 'Play'})).toBeDisabled();
  expect(commit).not.toHaveBeenCalled();
  expect(updateMap).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Hold (s)'}), {target: {value: '2'}});
  expect(screen.getByRole('button', {name: 'Stop 2: Work — Hold: 2 s'})).toHaveStyle({
    left: '0%',
    width: '100%'
  });
  expect(screen.getByLabelText('Tour duration')).toHaveTextContent('2 s');
});

test('tiny segments keep their duration proportions and are editable through their stop', () => {
  const {commit, updateMap} = setup({
    stops: [
      {...tour.stops[0], holdDurationMs: 1, travelDurationMs: 9998},
      {...tour.stops[1], holdDurationMs: 1}
    ]
  });
  expect(screen.getByRole('button', {name: 'Stop 1: Home — Hold: 0 s'})).toHaveStyle({
    width: '0.01%'
  });
  const marker = screen.getByRole('button', {name: 'Stop 2: Work'});
  marker.focus();
  fireEvent.keyDown(marker, {key: 'Enter', code: 'Enter'});
  expect(screen.getByRole('spinbutton', {name: 'Hold (s)'})).toHaveValue(0.001);
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  fireEvent.change(screen.getByRole('spinbutton', {name: 'Hold (s)'}), {target: {value: '1'}});
  expect(commit.mock.lastCall[0].stops[1]).toMatchObject({id: 'work', holdDurationMs: 1000});
  expect(updateMap).not.toHaveBeenCalled();
});

test.each([
  ['first', 1, ['second', 'first', 'third']],
  ['third', -1, ['first', 'third', 'second']]
] as const)(
  'coincident arrivals move %s one position in the drag direction',
  async (id, direction, order) => {
    measureStops(true);
    const stops = ['first', 'second', 'third'].map((stopId, index) => ({
      ...tour.stops[0],
      id: stopId,
      name: stopId,
      holdDurationMs: index === 2 ? 1000 : 0,
      travelDurationMs: 0
    }));
    const {commit, updateMap} = setup({stops});
    const marker = screen.getByRole('button', {
      name: `Stop ${stops.findIndex(stop => stop.id === id) + 1}: ${id}`
    });
    marker.focus();
    fireEvent.keyDown(marker, {key: 'Enter', code: 'Enter'});
    fireEvent.pointerDown(marker, {button: 0, clientX: 50, clientY: 20});
    fireEvent.pointerMove(document, {clientX: 50 + direction * 6, clientY: 20});
    await waitFor(() => expect(marker).toHaveAttribute('data-dragging', 'true'));
    fireEvent.pointerMove(document, {clientX: 50 + direction * 10, clientY: 20});
    fireEvent.pointerUp(document, {clientX: 50 + direction * 10, clientY: 20});
    await waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(commit.mock.lastCall[0].stops.map((stop: {id: string}) => stop.id)).toEqual(order);
    expect(marker).toHaveAttribute('aria-pressed', 'true');
    expect(updateMap).not.toHaveBeenCalled();
    await waitFor(() => {
      fireEvent.click(screen.getByRole('button', {name: 'Go to'}));
      expect(updateMap).toHaveBeenCalledTimes(1);
    });
  }
);

function setupSharedPlayer({
  floatingBookmarks = false,
  initialTour = tour,
  initialMapControls = INITIAL_UI_STATE.mapControls,
  bookmarks = [{id: 'saved', name: 'Saved view', camera}]
}: {
  floatingBookmarks?: boolean;
  initialTour?: CameraTour | null;
  initialMapControls?: typeof INITIAL_UI_STATE.mapControls;
  bookmarks?: CameraBookmark[];
} = {}) {
  const updateMap = jest.fn();
  let dispatch: React.Dispatch<any>;
  let setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  let setSplit: React.Dispatch<React.SetStateAction<boolean>>;
  let setTour: React.Dispatch<React.SetStateAction<CameraTour | null>>;
  function Harness() {
    const root = useRef<HTMLDivElement>(null);
    const [ui, updateUi] = useReducer(uiStateReducer, {
      ...INITIAL_UI_STATE,
      mapControls: {
        ...initialMapControls,
        cameraBookmarks: {...INITIAL_UI_STATE.mapControls.cameraBookmarks, active: true, show: true}
      }
    });
    const [panelOpen, updatePanel] = useState(false);
    const [split, updateSplit] = useState(false);
    const [currentTour, updateTour] = useState(initialTour);
    setTour = updateTour;
    dispatch = updateUi;
    setPanelOpen = updatePanel;
    setSplit = updateSplit;
    const mapState = {...INITIAL_MAP_STATE, ...camera, isSplit: split};
    const cameraTourControl = ui.mapControls.cameraTour as typeof ui.mapControls.cameraTour & {
      settings?: {selection?: CameraTourConfigProps['selection']};
    };
    return (
      <RootContext.Provider value={root}>
        <div ref={root}>
          <CameraTourPlaybackProvider
            tour={currentTour}
            mapState={mapState}
            updateMap={updateMap}
            enabled={Boolean(ui.mapControls.cameraTour?.show)}
            request={ui.cameraTourPlaybackRequest}
          >
            <div className="maps">
              <button>Map gesture</button>
              {floatingBookmarks && (
                <CameraBookmarkControl
                  bookmarks={bookmarks}
                  mapState={mapState}
                  mapStateActions={{...MapStateActions, updateMap}}
                  mapControls={ui.mapControls}
                  setMapControlSettings={Object.assign(
                    (panelId: string, settings: Record<string, unknown>) => {
                      const action = UIStateActions.setMapControlSettings(panelId, settings);
                      dispatch(action);
                      return action;
                    },
                    UIStateActions.setMapControlSettings
                  )}
                  setMapControlVisibility={Object.assign((control: string, show: boolean) => {
                    const action = UIStateActions.setMapControlVisibility(control, show);
                    dispatch(action);
                    return action;
                  }, UIStateActions.setMapControlVisibility)}
                />
              )}
            </div>
            {panelOpen && (
              <CameraTourConfig
                tour={currentTour}
                enabled={Boolean(ui.mapControls.cameraTour?.show)}
                selection={cameraTourControl?.settings?.selection}
                mapState={mapState}
                mapStateActions={{...MapStateActions, updateMap}}
                visStateActions={VisStateActions}
                uiStateActions={{
                  ...UIStateActions,
                  setMapControlSettings: Object.assign(
                    (panelId: string, settings: Record<string, unknown>) => {
                      const action = UIStateActions.setMapControlSettings(panelId, settings);
                      dispatch(action);
                      return action;
                    },
                    UIStateActions.setMapControlSettings
                  )
                }}
              />
            )}
          </CameraTourPlaybackProvider>
        </div>
      </RootContext.Provider>
    );
  }
  const rendered = renderWithTheme(
    <IntlWrapper>
      <Harness />
    </IntlWrapper>
  );
  return {
    ...rendered,
    updateMap,
    request: (request: Parameters<typeof UIStateActions.controlCameraTour>[0]) =>
      act(() => {
        dispatch(UIStateActions.setMapControlVisibility('cameraTour', true));
        dispatch(UIStateActions.controlCameraTour(request));
      }),
    openPanel: () => act(() => setPanelOpen(true)),
    closePanel: () => act(() => setPanelOpen(false)),
    enable: (enabled: boolean) =>
      act(() => dispatch(UIStateActions.setMapControlVisibility('cameraTour', enabled))),
    enableBookmarks: (enabled: boolean) =>
      act(() => dispatch(UIStateActions.setMapControlVisibility('cameraBookmarks', enabled))),
    setFloatingSettings: (settings: Record<string, unknown>) =>
      act(() => dispatch(UIStateActions.setMapControlSettings('cameraBookmarks', settings))),
    selectStop: (stopId: string) =>
      act(() => {
        dispatch(UIStateActions.setMapControlSettings('cameraTour', {selection: {stopId}}));
      }),
    split: () => act(() => setSplit(true)),
    replaceAndPlay: (value: CameraTour) =>
      act(() => {
        setTour(value);
        dispatch(UIStateActions.controlCameraTour({action: 'play'}));
      })
  };
}

test.each([false, true])(
  'floating playback runs with the sidebar closed and pauses on activation or navigation (split=%s)',
  async split => {
    const user = userEvent.setup();
    const player = setupSharedPlayer({floatingBookmarks: true});
    player.enable(true);
    if (split) player.split();
    const panel = document.querySelector('.camera-bookmark-panel') as HTMLElement;
    const controls = within(panel);
    expect(Boolean(panel.closest('.maps'))).toBe(split);
    await user.click(controls.getByRole('button', {name: 'Play'}));
    frame(1500);
    expect(player.updateMap).toHaveBeenLastCalledWith({
      ...evaluateCameraTour(tour, 1500),
      transitionDuration: 0
    });
    const slider = controls.getByRole('slider', {name: 'Camera tour time'});
    expect(slider).toHaveValue('1500');
    expect(slider).toHaveAttribute('aria-valuetext', '1.5 s');
    expect(slider).toHaveAttribute('max', '4000');
    const staleCallback = [...callbacks.values()][0];
    // A full pointer sequence must pause, without pointerdown switching the button to Play.
    await user.click(controls.getByRole('button', {name: 'Pause'}));
    expect(controls.getByRole('button', {name: 'Play'})).toBeInTheDocument();
    expect(callbacks.size).toBe(0);
    player.updateMap.mockClear();
    act(() => staleCallback(2000));
    expect(player.updateMap).not.toHaveBeenCalled();
    await user.click(controls.getByRole('button', {name: 'Play'}));
    await user.click(controls.getByRole('button', {name: 'Saved view'}));
    expect(callbacks.size).toBe(0);
    expect(player.updateMap).toHaveBeenLastCalledWith(
      expect.objectContaining({transitionDuration: 1000}),
      ...(split ? [0] : [])
    );
  }
);

test('floating and sidebar controls share seeking, restart and a single clock across sidebar remounts', () => {
  const player = setupSharedPlayer({floatingBookmarks: true});
  player.enable(true);
  player.openPanel();
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  const floating = within(document.querySelector('.camera-bookmark-panel') as HTMLElement);
  const sidebar = within(document.querySelector('.interaction-camera-tour') as HTMLElement);
  fireEvent.click(sidebar.getByRole('button', {name: 'Play'}));
  frame(1500);
  expect(floating.getByRole('button', {name: 'Pause'})).toBeInTheDocument();
  fireEvent.change(floating.getByRole('slider', {name: 'Camera tour time'}), {
    target: {value: '2500'}
  });
  expect(callbacks.size).toBe(0);
  expect(sidebar.getByRole('slider')).toHaveValue('2500');
  expect(sidebar.getByLabelText('Elapsed time')).toHaveTextContent('2.5 s');
  expect(player.updateMap).toHaveBeenLastCalledWith({
    ...evaluateCameraTour(tour, 2500),
    transitionDuration: 0
  });
  fireEvent.change(sidebar.getByRole('slider'), {target: {value: '3000'}});
  expect(floating.getByRole('slider')).toHaveValue('3000');
  fireEvent.click(floating.getByRole('button', {name: 'Restart'}));
  expect(sidebar.getByLabelText('Elapsed time')).toHaveTextContent('0 s');
  expect(player.updateMap).toHaveBeenLastCalledWith({...camera, transitionDuration: 0});
  fireEvent.click(floating.getByRole('button', {name: 'Play'}));
  player.closePanel();
  frame(1000);
  player.openPanel();
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('1 s');
  expect(floating.getByRole('slider')).toHaveValue('1000');
  expect(callbacks.size).toBe(1);
});

test('floating playback is available without saved bookmarks and hides when animation is disabled', () => {
  const player = setupSharedPlayer({floatingBookmarks: true, bookmarks: []});
  player.enable(false);
  expect(screen.queryByRole('navigation', {name: 'Bookmarks'})).toBeNull();
  player.enable(true);
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(1500);
  player.enable(false);
  expect(screen.queryByRole('slider')).toBeNull();
  expect(callbacks.size).toBe(0);
  player.enable(true);
  expect(screen.getByRole('slider')).toHaveValue('1500');
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
});

test('bookmark visibility is independent of camera playback and the panel hides when both are off', () => {
  const player = setupSharedPlayer({floatingBookmarks: true});
  player.enable(true);
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(1500);
  player.enableBookmarks(false);
  expect(screen.queryByRole('navigation', {name: 'Bookmarks'})).toBeNull();
  expect(screen.queryByRole('button', {name: 'Saved view'})).toBeNull();
  expect(screen.getByRole('slider', {name: 'Camera tour time'})).toHaveValue('1500');
  expect(screen.getByRole('button', {name: 'Pause'})).toBeInTheDocument();
  expect(callbacks.size).toBe(1);
  frame(2000);
  expect(player.updateMap).toHaveBeenLastCalledWith({
    ...evaluateCameraTour(tour, 2000),
    transitionDuration: 0
  });
  fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
  fireEvent.change(screen.getByRole('slider'), {target: {value: '2500'}});
  expect(player.updateMap).toHaveBeenLastCalledWith({
    ...evaluateCameraTour(tour, 2500),
    transitionDuration: 0
  });
  player.enableBookmarks(true);
  expect(screen.getByRole('button', {name: 'Saved view'})).toBeInTheDocument();
  expect(screen.getByRole('slider')).toHaveValue('2500');
  player.enable(false);
  expect(screen.queryByRole('slider')).toBeNull();
  expect(screen.getByRole('button', {name: 'Saved view'})).toBeInTheDocument();
  player.enableBookmarks(false);
  expect(document.querySelector('.camera-bookmark-panel')).toBeNull();
  player.enable(true);
  expect(screen.getByRole('slider')).toHaveValue('2500');
});

test('refits the floating panel when visible sections change and preserves position and later resizing', () => {
  const player = setupSharedPlayer({floatingBookmarks: true});
  player.enable(true);
  const position = {x: 80, y: 40, anchorX: 'right', anchorY: 'top'};
  player.setFloatingSettings({contentHeight: 180, position});
  const panel = document.querySelector('.draggable-legend') as HTMLElement;
  const content = panel.querySelector('.map-control__panel-content') as HTMLElement;
  expect(content).toHaveStyle({height: '180px'});

  for (const toggle of [
    () => player.enableBookmarks(false),
    () => player.enableBookmarks(true),
    () => player.enable(false),
    () => player.enable(true)
  ]) {
    toggle();
    // No fixed height: the remaining content fits naturally within the existing viewport cap.
    expect(getComputedStyle(content).height).toBe('');
    expect(panel).toHaveStyle({right: '80px', top: '40px'});
    player.setFloatingSettings({contentHeight: 220});
    expect(content).toHaveStyle({height: '220px'});
  }
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(1500);
  expect(content).toHaveStyle({height: '220px'});
});

test.each([false, true])(
  'closing the floating panel disables its visible sections (bookmarks=%s)',
  enabled => {
    const player = setupSharedPlayer({floatingBookmarks: true});
    player.enable(true);
    player.enableBookmarks(enabled);
    fireEvent.click(screen.getByRole('button', {name: 'Play'}));
    const panel = document.querySelector('.camera-bookmark-panel') as HTMLElement;
    fireEvent.click(panel.querySelector('.close-map-control-item') as HTMLElement);
    expect(document.querySelector('.camera-bookmark-panel')).toBeNull();
    expect(callbacks.size).toBe(0);
    player.enable(true);
    expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Saved view'})).toBeNull();
  }
);

test.each([
  null,
  {stops: []},
  {stops: [{...tour.stops[0], holdDurationMs: 0, travelDurationMs: 0}]}
])('keeps bookmarks usable without a playable camera animation: %p', initialTour => {
  const player = setupSharedPlayer({floatingBookmarks: true, initialTour});
  player.enable(true);
  expect(screen.queryByRole('slider')).toBeNull();
  expect(screen.queryByRole('button', {name: 'Play'})).toBeNull();
  fireEvent.click(screen.getByRole('button', {name: 'Saved view'}));
  expect(player.updateMap).toHaveBeenCalledWith(
    expect.objectContaining({...camera, transitionDuration: 1000})
  );
});

test('map selection opens the stop editor, pauses playback, and can select the same point again', () => {
  const player = setupSharedPlayer();
  player.request({action: 'play'});
  frame(1500);
  player.updateMap.mockClear();
  player.selectStop('work');
  player.openPanel();
  expect(screen.getByRole('button', {name: 'Camera animation'})).toHaveAttribute(
    'aria-expanded',
    'true'
  );
  expect(screen.getByRole('button', {name: 'Stop 2: Work'})).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
  expect(callbacks.size).toBe(0);
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('1.5 s');
  fireEvent.click(screen.getByRole('button', {name: 'Stop 1: Home'}));
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Home');
  player.selectStop('work');
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  player.selectStop('work');
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  expect(player.updateMap).not.toHaveBeenCalled();
});

test('ignores a selection request for a stop that no longer exists', () => {
  const player = setupSharedPlayer();
  player.selectStop('removed');
  player.openPanel();
  expect(screen.getByRole('button', {name: 'Camera animation'})).toHaveAttribute(
    'aria-expanded',
    'false'
  );
  expect(player.updateMap).not.toHaveBeenCalled();
});

test('a stop selection opens Camera animation when its map-control entry is missing', () => {
  const initialMapControls = {...INITIAL_UI_STATE.mapControls};
  delete initialMapControls.cameraTour;
  const player = setupSharedPlayer({initialMapControls});
  player.selectStop('work');
  player.openPanel();
  expect(screen.getByRole('button', {name: 'Camera animation'})).toHaveAttribute(
    'aria-expanded',
    'true'
  );
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  expect(player.updateMap).not.toHaveBeenCalled();
  player.closePanel();
  player.openPanel();
  expect(screen.getByRole('button', {name: 'Camera animation'})).toHaveAttribute(
    'aria-expanded',
    'false'
  );
});

test('a handled map selection does not interrupt playback when Interactions remounts', () => {
  const player = setupSharedPlayer();
  player.selectStop('work');
  player.openPanel();
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(500);
  player.closePanel();
  expect(callbacks.size).toBe(1);
  player.openPanel();
  expect(callbacks.size).toBe(1);
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  expect(screen.getByRole('button', {name: 'Pause'})).toBeInTheDocument();
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('0.5 s');
  player.updateMap.mockClear();
  frame(1500);
  expect(player.updateMap).toHaveBeenLastCalledWith({
    ...evaluateCameraTour(tour, 1500),
    transitionDuration: 0
  });
  player.updateMap.mockClear();
  player.selectStop('work');
  expect(screen.getByRole('textbox', {name: 'Stop name'})).toHaveValue('Work');
  expect(callbacks.size).toBe(0);
  expect(player.updateMap).not.toHaveBeenCalled();
});

test('programmatic playback runs with the panel closed and shares pause/seek state with its controls', () => {
  const player = setupSharedPlayer();
  player.request({action: 'play'});
  frame(1500);
  expect(player.updateMap).toHaveBeenLastCalledWith({
    ...evaluateCameraTour(tour, 1500),
    transitionDuration: 0
  });
  player.openPanel();
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('1.5 s');
  expect(callbacks.size).toBe(1);
  fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
  expect(callbacks.size).toBe(0);
  player.request({action: 'seek', elapsedMs: 2500});
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('2.5 s');
  player.request({action: 'play'});
  frame(500);
  expect(player.updateMap).toHaveBeenLastCalledWith({
    ...evaluateCameraTour(tour, 3000),
    transitionDuration: 0
  });
  player.request({action: 'pause'});
  expect(screen.getByRole('button', {name: 'Play'})).toBeInTheDocument();
  expect(callbacks.size).toBe(0);
});

test('the shared player cancels gestures and unmount, and continues when entering split mode', () => {
  const player = setupSharedPlayer();
  player.request({action: 'play'});
  fireEvent.pointerDown(screen.getByRole('button', {name: 'Map gesture'}));
  expect(callbacks.size).toBe(0);
  player.request({action: 'play'});
  expect(callbacks.size).toBe(1);
  player.split();
  expect(callbacks.size).toBe(1);
  player.unmount();
  expect(callbacks.size).toBe(0);
});

test('replacing a tour and requesting play together starts from the new beginning', () => {
  const player = setupSharedPlayer();
  player.request({action: 'play'});
  frame(2000);
  const replacement = {
    stops: [{...tour.stops[0], camera: {...camera, longitude: 80}, holdDurationMs: 5000}]
  };
  player.replaceAndPlay(replacement);
  expect(player.updateMap).toHaveBeenLastCalledWith({
    ...replacement.stops[0].camera,
    transitionDuration: 0
  });
  player.openPanel();
  fireEvent.click(screen.getByRole('button', {name: 'Camera animation'}));
  expect(screen.getByLabelText('Elapsed time')).toHaveTextContent('0 s');
  expect(callbacks.size).toBe(1);
});

test.each([
  {name: 'populated', tour},
  {name: 'empty', tour: {stops: []}},
  {name: 'missing', tour: null}
])(
  'path display follows the editor controls and remains opt-in for a $name tour',
  async ({tour: initial}) => {
    const user = userEvent.setup();
    const {toggle, commit} = setup(initial);
    const control = screen.getByRole('checkbox', {name: 'Show animation path'});
    expect(control).not.toBeChecked();
    const previousControl =
      screen.queryByRole('slider', {name: 'Camera tour time'}) ||
      screen.getByRole('button', {name: 'Add stop'});
    previousControl.focus();
    await user.tab();
    expect(control).toHaveFocus();
    await user.keyboard('[Space]');
    expect(toggle).toHaveBeenCalledWith('cameraTourPath', true);
    expect(commit).not.toHaveBeenCalled();
  }
);

test('path geometry follows stop order and reuses data during navigation', () => {
  const layers = getCameraTourPathLayers(tour);
  expect(layers).toHaveLength(3);
  expect(getCameraTourPathLayers(tour)[0].props.data).toBe(layers[0].props.data);
  expect(getCameraTourPathLayers(tour)[0]).not.toBe(layers[0]);
  expect(layers[0].props.data).toEqual([
    {
      path: [
        [10, 20],
        [50, 20]
      ]
    }
  ]);
  expect(layers[2].props.data).toEqual([
    {id: 'home', position: [10, 20], label: '1. Home'},
    {id: 'work', position: [50, 20], label: '2. Work'}
  ]);
  expect(layers.every(layer => layer.props.pickable === false)).toBe(true);
  const reordered = getCameraTourPathLayers({stops: [...tour.stops].reverse()});
  expect(reordered[2].props.data).toEqual([
    {id: 'work', position: [50, 20], label: '1. Work'},
    {id: 'home', position: [10, 20], label: '2. Home'}
  ]);
  expect(getCameraTourPathLayers(null)).toEqual([]);
  expect(getCameraTourPathLayers({stops: []})).toEqual([]);
});

test.each([
  {name: 'ordinary', longitudes: [10, 30, 50], unwrapped: [10, 30, 50]},
  {name: 'antimeridian', longitudes: [179, -179, -177], unwrapped: [179, 181, 183]}
])(
  'path geometry follows smooth $name travel through zero-hold stops',
  ({longitudes, unwrapped}) => {
    const curvedTour: CameraTour = {
      stops: longitudes.map((longitude, index) => ({
        ...tour.stops[0],
        id: String(index),
        camera: {...camera, longitude, latitude: index === 1 ? 40 : 20},
        holdDurationMs: index === 1 ? 0 : 1000,
        travelDurationMs: index === 0 ? 2000 : 4000
      }))
    };
    const layers = getCameraTourPathLayers(curvedTour);
    const path = (layers[0].props.data as {path: number[][]}[])[0].path;
    expect(path.length).toBeGreaterThan(3);
    expect(path).toEqual(
      expect.arrayContaining(
        unwrapped.map((longitude, index) => [longitude, index === 1 ? 40 : 20])
      )
    );
    [2000, 5000].forEach((time, index) => {
      const frame = evaluateCameraTour(curvedTour, time)!;
      const longitude = frame.longitude + unwrapped[index] - longitudes[index];
      expect(path).toEqual(
        expect.arrayContaining([
          [expect.closeTo(longitude, 10), expect.closeTo(frame.latitude, 10)]
        ])
      );
    });
    // The incoming curve leaves the straight line between its authored centers.
    const longitudeSpan = unwrapped[1] - unwrapped[0];
    expect(
      path.some(
        ([longitude, latitude]) =>
          longitude < unwrapped[1] &&
          Math.abs(latitude - 20 - ((longitude - unwrapped[0]) / longitudeSpan) * 20) > 0.01
      )
    ).toBe(true);
    expect(
      path.every(
        (position, index) => index === 0 || Math.abs(position[0] - path[index - 1][0]) < 180
      )
    ).toBe(true);
    expect(layers[1].props.data).toEqual(
      expect.arrayContaining(
        curvedTour.stops.map(stop =>
          expect.objectContaining({position: [stop.camera.longitude, stop.camera.latitude]})
        )
      )
    );
    expect(getCameraTourPathLayers(curvedTour)[0].props.data).toBe(layers[0].props.data);
  }
);

test.each([
  {name: 'hold', holdDurationMs: 1000, travelDurationMs: 2000},
  {name: 'cut', holdDurationMs: 0, travelDurationMs: 0}
])('path geometry keeps straight spans around a $name', ({holdDurationMs, travelDurationMs}) => {
  const stoppedTour: CameraTour = {
    stops: [10, 30, 50].map((longitude, index) => ({
      ...tour.stops[0],
      id: String(index),
      camera: {...camera, longitude, latitude: index === 1 ? 40 : 20},
      ...(index === 1 ? {holdDurationMs, travelDurationMs} : {})
    }))
  };
  expect(getCameraTourPathLayers(stoppedTour)[0].props.data).toEqual([
    {
      path: [
        [10, 20],
        [30, 40],
        [50, 20]
      ]
    }
  ]);
});

test('path geometry matches playback across interior legs and refreshes after a waypoint move', () => {
  const multiStopTour: CameraTour = {
    stops: [
      [20, 700, 400],
      [35, 0, 1400],
      [25, 300, 600],
      [40, 500, 0],
      [30, 250, 1600],
      [10, 0, 800],
      [30, 0, 1200],
      [20, 600, 0]
    ].map(([latitude, holdDurationMs, travelDurationMs], index) => ({
      id: String(index),
      name: `Stop ${index + 1}`,
      camera: {...camera, longitude: index * 10, latitude},
      holdDurationMs,
      travelDurationMs
    }))
  };
  const movedTour: CameraTour = {
    stops: multiStopTour.stops.map((stop, index) =>
      index === 5 ? {...stop, camera: {...stop.camera, longitude: 55, latitude: 20}} : stop
    )
  };
  const originalLayers = getCameraTourPathLayers(multiStopTour);
  const movedLayers = getCameraTourPathLayers(movedTour);
  expect(movedLayers[0].props.data).not.toEqual(originalLayers[0].props.data);
  for (const [activeTour, layers] of [
    [multiStopTour, originalLayers],
    [movedTour, movedLayers]
  ] as const) {
    const path = (layers[0].props.data as {path: number[][]}[])[0].path;
    expect(path).toEqual(
      expect.arrayContaining(
        activeTour.stops.map(stop => [stop.camera.longitude, stop.camera.latitude])
      )
    );
    let elapsed = 0;
    activeTour.stops.forEach((stop, index) => {
      elapsed += stop.holdDurationMs;
      // Cover both boundary legs and interior curves on either side of the cut.
      if ([0, 1, 4, 5, 6].includes(index)) {
        for (const fraction of [0.25, 0.5, 0.75]) {
          const frame = evaluateCameraTour(activeTour, elapsed + stop.travelDurationMs * fraction)!;
          expect(path).toEqual(
            expect.arrayContaining([
              [expect.closeTo(frame.longitude, 10), expect.closeTo(frame.latitude, 10)]
            ])
          );
        }
      }
      elapsed += stop.travelDurationMs;
    });
  }
  expect(getCameraTourPathLayers(multiStopTour)[0].props.data).toBe(originalLayers[0].props.data);
});

test('a looped path closes back to the first stop and matches playback on every leg', () => {
  const looped: CameraTour = {
    loop: true,
    stops: [
      [10, 20],
      [30, 20],
      [20, 35]
    ].map(([longitude, latitude], index) => ({
      id: String(index),
      name: `Stop ${index + 1}`,
      camera: {...camera, longitude, latitude},
      holdDurationMs: 0,
      travelDurationMs: 1000
    }))
  };
  const path = (getCameraTourPathLayers(looped)[0].props.data as {path: number[][]}[])[0].path;
  expect(path[0]).toEqual([10, 20]);
  expect(path[path.length - 1]).toEqual([10, 20]);
  // Includes the closing leg (2000-3000 ms) and the curve leaving the first stop.
  for (const time of [250, 1500, 2250, 2500, 2750]) {
    const frame = evaluateCameraTour(looped, time)!;
    expect(path).toEqual(
      expect.arrayContaining([
        [expect.closeTo(frame.longitude, 10), expect.closeTo(frame.latitude, 10)]
      ])
    );
  }
  // Two stops repeat in an unrolled neighbor window, doubling travel beyond the safe total.
  const long: CameraTour = {
    loop: true,
    stops: looped.stops.slice(0, 2).map(stop => ({...stop, travelDurationMs: 4e15}))
  };
  const longPath = (getCameraTourPathLayers(long)[0].props.data as {path: number[][]}[])[0].path;
  expect(longPath[longPath.length - 1]).toEqual([10, 20]);
  const closing = evaluateCameraTour(long, 6e15)!;
  expect(longPath).toEqual(
    expect.arrayContaining([
      [expect.closeTo(closing.longitude, 10), expect.closeTo(closing.latitude, 10)]
    ])
  );
  const open = (
    getCameraTourPathLayers({stops: looped.stops})[0].props.data as {
      path: number[][];
    }[]
  )[0].path;
  expect(open[open.length - 1]).toEqual([20, 35]);
});

test('path labels include authored Unicode names in their font atlas', () => {
  const names = ['München', '東京', 'Київ 🌍'];
  const layers = getCameraTourPathLayers({
    stops: names.map((name, index) => ({...tour.stops[0], id: String(index), name}))
  });
  expect(layers[2].props).toMatchObject({
    characterSet: 'auto',
    data: names.map((name, index) => ({position: [10, 20], label: `${index + 1}. ${name}`}))
  });
});

test('flat path overlays meshes while globe path preserves depth occlusion', () => {
  for (const layer of getCameraTourPathLayers(tour)) {
    expect(layer.props.parameters).toMatchObject({
      depthCompare: 'always',
      depthWriteEnabled: false
    });
  }
  const globeLayers = getCameraTourPathLayers(tour, undefined, true);
  expect(globeLayers[0].props.parameters?.depthCompare).toBeUndefined();
  expect(globeLayers[1].props.parameters?.depthCompare).toBeUndefined();
  expect(globeLayers[2].props.parameters).toEqual({cull: false});
});

test('plays a tour in the primary independent globe pane without clamping to flat zoom', () => {
  let state = mapStateUpdaters.setMapViewModeUpdater(
    INITIAL_MAP_STATE,
    MapStateActions.setMapViewMode(MapViewMode.MODE_GLOBE)
  );
  state = mapStateUpdaters.toggleSplitMapUpdater(state);
  state = mapStateUpdaters.toggleSplitMapViewportUpdater(
    state,
    MapStateActions.toggleSplitMapViewport({isViewportSynced: false})
  );
  const other = state.splitMapViewports[1];
  const target = {...camera, latitude: 60, zoom: 1.1};
  const globeTour = {stops: [{...tour.stops[0], camera: target}]};
  const {updateMap} = setup(globeTour, {mapState: state});
  updateMap.mockImplementation(viewport => {
    state = mapStateUpdaters.updateMapUpdater(state, MapStateActions.updateMap(viewport));
  });
  fireEvent.click(screen.getByRole('button', {name: 'Play'}));
  frame(500);
  expect(state.splitMapViewports[0]).toMatchObject({
    ...target,
    pitch: 0,
    bearing: 0,
    transitionDuration: 0
  });
  expect(state.splitMapViewports[1]).toEqual(other);
  expect(globeTour.stops[0].camera).toEqual(target);
  fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
});

test('annotation-only sources copy live zoom and orientation at selection, centered on the anchor', () => {
  const liveCamera = {...camera};
  const annotation = {id: 'point', label: 'Landmark', anchorPoint: [80, 40, 900]} as Annotation;
  const {commit} = setup(null, {annotations: [annotation], liveCamera});
  fireEvent.click(screen.getByRole('button', {name: 'Add stop'}));
  expect(commit).not.toHaveBeenCalled();
  liveCamera.zoom = 12;
  liveCamera.bearing = 75;
  fireEvent.click(screen.getByRole('menuitem', {name: 'Annotation: Landmark'}));
  expect(commit.mock.lastCall[0].stops[0]).toMatchObject({
    name: 'Landmark',
    camera: {...liveCamera, longitude: 80, latitude: 40}
  });
  expect(annotation.anchorPoint).toEqual([80, 40, 900]);
});

test('invalid annotation anchors are disabled without blocking saved bookmarks', () => {
  setup(null, {
    annotations: [{id: 'bad', label: 'Invalid', anchorPoint: [0, NaN]} as Annotation],
    bookmarks: [{id: 'saved', name: 'Saved', camera}]
  });
  fireEvent.click(screen.getByRole('button', {name: 'Add stop'}));
  expect(screen.getByRole('menuitem', {name: 'Annotation: Invalid'})).toBeDisabled();
  expect(screen.getByRole('menuitem', {name: 'Saved'})).toBeEnabled();
  fireEvent.click(screen.getByRole('menuitem', {name: 'Saved'}));
});
