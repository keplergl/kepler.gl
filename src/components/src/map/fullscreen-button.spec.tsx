// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {createRef} from 'react';
import {createPortal} from 'react-dom';
import {act, cleanup, fireEvent, screen, within} from '@testing-library/react';
import {INITIAL_UI_STATE} from '@kepler.gl/reducers';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import {RootContext} from '../context';
import FullscreenButtonFactory, {FullscreenButtonProps} from './fullscreen-button';
import MapControlTooltipFactory from './map-control-tooltip';

const FullscreenButton = FullscreenButtonFactory(MapControlTooltipFactory());
const defaultEnabled = getApplicationConfig().enableFullscreenControl;

// jsdom does not implement the Fullscreen API
let fullscreenElement: Element | null;
const setFullscreenElement = (element: Element | null) => {
  fullscreenElement = element;
  document.dispatchEvent(new Event('fullscreenchange'));
};
const requestFullscreen = jest.fn(async function (this: Element) {
  setFullscreenElement(this);
});
const exitFullscreen = jest.fn(async () => setFullscreenElement(null));
const mockFullscreenApi = (fullscreenEnabled: boolean) => {
  Object.defineProperties(document, {
    fullscreenEnabled: {configurable: true, value: fullscreenEnabled},
    fullscreenElement: {configurable: true, get: () => fullscreenElement},
    exitFullscreen: {configurable: true, value: exitFullscreen}
  });
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
    configurable: true,
    value: requestFullscreen
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  fullscreenElement = null;
  mockFullscreenApi(true);
  initApplicationConfig({enableFullscreenControl: true});
});

afterEach(() => initApplicationConfig({enableFullscreenControl: defaultEnabled}));

afterAll(() => {
  ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen'].forEach(key =>
    Reflect.deleteProperty(document, key)
  );
  Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
});

function setup(props: Partial<FullscreenButtonProps> = {}) {
  const root = createRef<HTMLDivElement>();
  renderWithTheme(
    <IntlWrapper>
      <RootContext.Provider value={root}>
        <div ref={root}>
          <FullscreenButton mapControls={INITIAL_UI_STATE.mapControls} {...props} />
        </div>
      </RootContext.Provider>
    </IntlWrapper>,
    undefined
  );
  return root;
}

const enterButton = () => screen.queryByRole('button', {name: 'Enter full screen'});
const exitButton = () => screen.queryByRole('button', {name: 'Exit full screen'});
const click = (button: HTMLElement | null) =>
  act(async () => {
    fireEvent.click(button as HTMLElement);
  });

test('is shown by default', () => {
  initApplicationConfig({enableFullscreenControl: defaultEnabled});
  setup();
  expect(enterButton()).toBeInTheDocument();
});

test('is hidden when disabled in the application config', () => {
  initApplicationConfig({enableFullscreenControl: false});
  setup();
  expect(enterButton()).not.toBeInTheDocument();
});

test('is hidden when the browser does not allow full screen', () => {
  mockFullscreenApi(false);
  setup();
  expect(enterButton()).not.toBeInTheDocument();
});

test.each([
  ['in exports', {isExport: true}],
  ['when the map control is hidden', {mapControls: {fullscreen: {show: false, active: false}}}],
  ['when map controls are missing', {mapControls: undefined}]
])('is hidden %s', (_, props) => {
  setup(props as Partial<FullscreenButtonProps>);
  expect(enterButton()).not.toBeInTheDocument();
});

test('toggles full screen of the kepler.gl root', async () => {
  const root = setup();

  await click(enterButton());
  expect(requestFullscreen.mock.contexts).toEqual([root.current]);
  expect(enterButton()).not.toBeInTheDocument();

  await click(exitButton());
  expect(exitFullscreen).toHaveBeenCalledTimes(1);
  expect(enterButton()).toBeInTheDocument();
});

test('follows full screen changes made outside of the button', async () => {
  const root = setup();

  // the host application makes the whole page full screen
  act(() => setFullscreenElement(document.documentElement));
  expect(enterButton()).toBeInTheDocument();

  act(() => setFullscreenElement(root.current));
  expect(exitButton()).toBeInTheDocument();

  // Esc key
  act(() => setFullscreenElement(null));
  expect(enterButton()).toBeInTheDocument();
});

test('stays usable when the browser rejects the request', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  requestFullscreen.mockRejectedValueOnce(new TypeError('Permissions check failed'));
  setup();

  await click(enterButton());
  expect(enterButton()).toBeInTheDocument();
  expect(warn).toHaveBeenCalled();
  warn.mockRestore();
});

test('does not submit an enclosing form', async () => {
  const onSubmit = jest.fn(event => event.preventDefault());
  const root = createRef<HTMLFormElement>();
  renderWithTheme(
    <IntlWrapper>
      <RootContext.Provider value={root as any}>
        <form ref={root} onSubmit={onSubmit}>
          <FullscreenButton mapControls={INITIAL_UI_STATE.mapControls} />
        </form>
      </RootContext.Provider>
    </IntlWrapper>,
    undefined
  );

  await click(enterButton());
  expect(requestFullscreen).toHaveBeenCalledTimes(1);
  expect(onSubmit).not.toHaveBeenCalled();
});

describe('in an iframe portal', () => {
  let iframe: HTMLIFrameElement;
  let iframeDocument: Document;
  beforeEach(() => {
    iframe = document.body.appendChild(document.createElement('iframe'));
    iframeDocument = iframe.contentDocument as Document;
  });
  afterEach(() => {
    // unmount the portal before its container goes away
    cleanup();
    iframe.remove();
  });

  function setupPortal(fullscreenEnabled: boolean) {
    let iframeFullscreenElement: Element | null = null;
    const iframeExit = jest.fn(async () => undefined);
    Object.defineProperties(iframeDocument, {
      fullscreenEnabled: {value: fullscreenEnabled},
      fullscreenElement: {get: () => iframeFullscreenElement},
      exitFullscreen: {value: iframeExit}
    });
    const root = createRef<HTMLDivElement>();
    renderWithTheme(
      <IntlWrapper>
        <RootContext.Provider value={root}>
          {createPortal(
            <div ref={root}>
              <FullscreenButton mapControls={INITIAL_UI_STATE.mapControls} />
            </div>,
            iframeDocument.body
          )}
        </RootContext.Provider>
      </IntlWrapper>,
      undefined
    );
    const enter = () => {
      iframeFullscreenElement = root.current;
      iframeDocument.dispatchEvent(new Event('fullscreenchange'));
    };
    return {enter, iframeExit, inIframe: within(iframeDocument.body)};
  }

  test('is hidden when only the parent document allows full screen', () => {
    const {inIframe} = setupPortal(false);
    expect(inIframe.queryByRole('button', {name: 'Enter full screen'})).toBeNull();
  });

  test('follows and exits full screen of the iframe document', async () => {
    mockFullscreenApi(false);
    const {enter, iframeExit, inIframe} = setupPortal(true);
    expect(inIframe.queryByRole('button', {name: 'Enter full screen'})).not.toBeNull();

    act(enter);
    await click(inIframe.getByRole('button', {name: 'Exit full screen'}));
    expect(iframeExit).toHaveBeenCalledTimes(1);
    expect(exitFullscreen).not.toHaveBeenCalled();
  });
});
