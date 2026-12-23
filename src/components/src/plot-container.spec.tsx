// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, render} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';

import {EXPORT_IMG_RATIOS, RESOLUTIONS} from '@kepler.gl/constants';
import {
  setExportImageDataUri,
  setExportImageError,
  setExportImageSetting,
  startExportingImage
} from '@kepler.gl/actions';
import {uiStateUpdaters} from '@kepler.gl/reducers';
import {MapViewStateContext} from './map-view-state-context';
import {calculateExportImageSize} from '@kepler.gl/utils';
import domtoimage from '../../utils/src/dom-to-image';
import {theme} from '@kepler.gl/styles';
import {mockKeplerProps} from 'test/helpers/mock-state';

import {plotContainerSelector} from './kepler-gl';
import PlotContainerFactory from './plot-container';

test('PNG capture uses the requested size and discards an in-flight older image', async () => {
  jest.useFakeTimers();
  let resolveOldCapture!: (url: string) => void;
  const toPng = jest
    .spyOn(domtoimage, 'toPng')
    .mockImplementationOnce(() => new Promise<string>(resolve => (resolveOldCapture = resolve)))
    .mockResolvedValueOnce('data:image/png;base64,AA==')
    .mockResolvedValueOnce('data:,');
  const setImage = jest.fn();
  const setError = jest.fn();
  type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
  let mapProps!: MapProps;
  const MapContainer = (props: MapProps) => {
    mapProps = props;
    return <div />;
  };
  const Layout = ({children}: React.PropsWithChildren) => <>{children}</>;
  const Plot = PlotContainerFactory(MapContainer, Layout);
  const initialProps = plotContainerSelector(mockKeplerProps);
  const plot = (width, height) => (
    <Plot
      {...initialProps}
      imageSize={
        calculateExportImageSize({
          mapW: 1200,
          mapH: 800,
          ratio: EXPORT_IMG_RATIOS.CUSTOM,
          resolution: RESOLUTIONS.ONE_X,
          customDimensions: {width, height}
        })!
      }
      ratio={EXPORT_IMG_RATIOS.CUSTOM}
      transparentBackground
      setExportImageSetting={jest.fn()}
      setExportImageDataUri={setImage}
      setExportImageError={setError}
    />
  );

  try {
    const {rerender} = render(plot(1200, 800), {
      wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
    });
    act(() => {
      mapProps.onDeckInitialized?.(null, {limits: {maxTextureDimension2D: 6000}});
      mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
      mapProps.onMapRender!({isStyleLoaded: () => true} as Parameters<
        NonNullable<MapProps['onMapRender']>
      >[0]);
      jest.advanceTimersByTime(1000);
    });

    rerender(plot(1234, 789));
    await act(async () => {
      mapProps.deckRenderCallbacks?.onDeckAfterRender?.({
        layers: [{internalState: {}, isLoaded: false}]
      });
      jest.advanceTimersByTime(1000);
      resolveOldCapture('data:image/png;base64,AQ==');
    });
    expect(toPng).toHaveBeenCalledTimes(1);
    expect(setImage).not.toHaveBeenCalled();
    await act(async () => {
      mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
      jest.advanceTimersByTime(1000);
    });
    expect(toPng.mock.calls.map(([, options]) => [options.width, options.height])).toEqual([
      [1200, 800],
      [1234, 789]
    ]);
    expect(setImage.mock.calls).toEqual([['data:image/png;base64,AA==']]);

    rerender(plot(5000, 5000));
    await act(async () => {
      mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
      jest.advanceTimersByTime(1000);
    });
    expect(toPng).toHaveBeenLastCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({width: 5000, height: 5000})
    );
    expect(setError).toHaveBeenCalledTimes(1);
    expect(setImage).toHaveBeenCalledTimes(1);

    rerender(plot(6001, 1000));
    await act(async () => {
      mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
      jest.advanceTimersByTime(1000);
    });
    expect(toPng).toHaveBeenCalledTimes(3);
    expect(setError).toHaveBeenCalledTimes(2);
  } finally {
    toPng.mockRestore();
    jest.useRealTimers();
  }
});

test.each(['scale', 'transparentBackground'] as const)(
  'PNG capture waits for a fresh Deck render after changing %s',
  async setting => {
    jest.useFakeTimers();
    const toPng = jest.spyOn(domtoimage, 'toPng').mockResolvedValue('data:image/png;base64,AA==');
    type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
    let mapProps!: MapProps;
    const Plot = PlotContainerFactory(
      props => {
        mapProps = props;
        return <div />;
      },
      ({children}: React.PropsWithChildren) => <>{children}</>
    );
    const props = {
      ...plotContainerSelector(mockKeplerProps),
      imageSize: {imageW: 1200, imageH: 800, scale: 1, zoomOffset: 0},
      transparentBackground: true,
      setExportImageSetting: jest.fn(),
      setExportImageDataUri: jest.fn(),
      setExportImageError: jest.fn()
    };
    const renderMap = () =>
      mapProps.onMapRender!({isStyleLoaded: () => true} as Parameters<
        NonNullable<MapProps['onMapRender']>
      >[0]);

    try {
      const {rerender} = render(<Plot {...props} />, {
        wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
      });
      await act(async () => {
        mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
        renderMap();
        jest.advanceTimersByTime(1000);
      });
      expect(toPng).toHaveBeenCalledTimes(1);

      rerender(
        <Plot
          {...props}
          {...(setting === 'scale'
            ? {imageSize: {...props.imageSize, scale: 2}}
            : {transparentBackground: false})}
        />
      );
      await act(async () => {
        renderMap();
        jest.advanceTimersByTime(1000);
      });
      expect(toPng).toHaveBeenCalledTimes(1);
      await act(async () => {
        mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
        jest.advanceTimersByTime(1000);
      });
      expect(toPng).toHaveBeenCalledTimes(2);
    } finally {
      toPng.mockRestore();
      jest.useRealTimers();
    }
  }
);

test('changing an export camera invalidates the previous PNG without moving the live map', async () => {
  jest.useFakeTimers();
  let resolveOldCapture!: (url: string) => void;
  const toPng = jest
    .spyOn(domtoimage, 'toPng')
    .mockImplementationOnce(() => new Promise<string>(resolve => (resolveOldCapture = resolve)))
    .mockResolvedValue('data:image/png;base64,AA==');
  type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
  let mapProps!: MapProps;
  const Plot = PlotContainerFactory(
    props => {
      mapProps = props;
      return <div />;
    },
    ({children}: React.PropsWithChildren) => <>{children}</>
  );
  const liveCamera = {latitude: 41, longitude: -73, zoom: 5, bearing: 0, pitch: 0};
  const customMapState = {latitude: 51, longitude: 12, zoom: 8, bearing: 30, pitch: 45};
  const setImage = jest.fn();
  const mockState = {...mockKeplerProps, mapState: {...mockKeplerProps.mapState, ...liveCamera}};
  let uiState = uiStateUpdaters.setExportImageSettingUpdater(
    mockState.uiState,
    setExportImageSetting({mapW: 800, mapH: 600, imageDataUri: 'old PNG'})
  );
  const plot = () => (
    <Plot
      {...plotContainerSelector({...mockState, uiState})}
      imageSize={{imageW: 1600, imageH: 1200, scale: 2, zoomOffset: 1}}
      setExportImageSetting={jest.fn()}
      setExportImageDataUri={setImage}
    />
  );
  const renderMap = () =>
    mapProps.onMapRender!({isStyleLoaded: () => true} as Parameters<
      NonNullable<MapProps['onMapRender']>
    >[0]);
  try {
    const {rerender} = render(plot(), {
      wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
    });
    expect(mapProps.mapState).toMatchObject({...liveCamera, zoom: 6, width: 1600, height: 1200});
    await act(async () => {
      mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
      renderMap();
      jest.advanceTimersByTime(1000);
    });
    expect(toPng).toHaveBeenCalledTimes(1);

    uiState = uiStateUpdaters.setExportImageSettingUpdater(
      uiState,
      setExportImageSetting({customMapState})
    );
    rerender(plot());
    expect(mapProps.mapState).toMatchObject({
      ...customMapState,
      zoom: 9,
      width: 1600,
      height: 1200
    });
    expect(mockState.mapState).toMatchObject(liveCamera);
    expect(uiState.exportImage).toMatchObject({processing: true, imageDataUri: '', error: false});
    await act(async () => {
      renderMap();
      resolveOldCapture('data:image/png;base64,AQ==');
      jest.advanceTimersByTime(1000);
    });
    expect(setImage).not.toHaveBeenCalled();
    expect(toPng).toHaveBeenCalledTimes(1);
    await act(async () => {
      mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
      jest.advanceTimersByTime(1000);
    });
    expect(setImage.mock.calls).toEqual([['data:image/png;base64,AA==']]);

    const restarted = uiStateUpdaters.startExportingImageUpdater(
      uiState,
      startExportingImage({customMapState: {longitude: 24}})
    );
    expect(restarted.exportImage.customMapState).toEqual({longitude: 24});
    uiState = uiStateUpdaters.cleanupExportImageUpdater(uiState);
    rerender(plot());
    expect(mapProps.mapState).toMatchObject({...liveCamera, zoom: 6});
  } finally {
    toPng.mockRestore();
    jest.useRealTimers();
  }
});

test('an explicit camera applies to both independent export panes without changing their other fields', () => {
  type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
  const cameras: Record<number, object> = {};
  const Plot = PlotContainerFactory(
    ({index = 0}: MapProps) => {
      cameras[index] = React.useContext(MapViewStateContext).getInternalViewState(index);
      return <div />;
    },
    ({children}: React.PropsWithChildren) => <>{children}</>
  );
  const splitMapViewports = [
    {latitude: 1, longitude: 2, zoom: 3, bearing: 10},
    {latitude: 4, longitude: 5, zoom: 6, bearing: 20}
  ];
  const props = plotContainerSelector(mockKeplerProps);
  render(
    <Plot
      {...props}
      customMapState={{longitude: 12, zoom: 8}}
      mapFields={{
        ...props.mapFields,
        mapState: {
          ...props.mapFields.mapState,
          isSplit: true,
          isViewportSynced: false,
          splitMapViewports
        }
      }}
      splitMaps={[{layers: {}}, {layers: {}}]}
      imageSize={{imageW: 1600, imageH: 1200, scale: 2, zoomOffset: 1}}
      setExportImageSetting={jest.fn()}
    />,
    {wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>}
  );
  expect(cameras[0]).toMatchObject({latitude: 1, longitude: 12, zoom: 9, bearing: 10});
  expect(cameras[1]).toMatchObject({latitude: 4, longitude: 12, zoom: 9, bearing: 20});
  expect(splitMapViewports[0].longitude).toBe(2);
  expect(splitMapViewports[1].longitude).toBe(5);
});

test('independent export panes use the exported pane size and keep their own cameras', () => {
  type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
  const cameras: Record<number, object> = {};
  const Plot = PlotContainerFactory(
    ({index = 0}: MapProps) => {
      cameras[index] = React.useContext(MapViewStateContext).getInternalViewState(index);
      return <div />;
    },
    ({children}: React.PropsWithChildren) => <>{children}</>
  );
  const splitMapViewports = [
    {latitude: 1, longitude: 2, zoom: 3, width: 400, height: 600},
    {latitude: 4, longitude: 5, zoom: 6, width: 400, height: 600}
  ];
  const props = plotContainerSelector(mockKeplerProps);
  render(
    <Plot
      {...props}
      mapFields={{
        ...props.mapFields,
        mapState: {
          ...props.mapFields.mapState,
          isSplit: true,
          isViewportSynced: false,
          splitMapViewports
        }
      }}
      splitMaps={[{layers: {}}, {layers: {}}]}
      imageSize={{imageW: 1600, imageH: 1200, scale: 2, zoomOffset: 1}}
      setExportImageSetting={jest.fn()}
    />,
    {wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>}
  );
  // Layers such as clusters only cover this size, so the live pane size would cut them off.
  expect(cameras[0]).toMatchObject({latitude: 1, longitude: 2, width: 800, height: 1200});
  expect(cameras[1]).toMatchObject({latitude: 4, longitude: 5, width: 800, height: 1200});
  expect(splitMapViewports.map(({width, height}) => [width, height])).toEqual([
    [400, 600],
    [400, 600]
  ]);
});

test.each([
  {name: 'no camera override', customMapState: undefined, scale: 1, zooms: [3, 6]},
  {name: 'no camera override', customMapState: undefined, scale: 2, zooms: [4, 7]},
  {name: 'no camera override', customMapState: undefined, scale: 0.5, zooms: [2, 5]},
  {name: 'an override without zoom', customMapState: {longitude: 12}, scale: 2, zooms: [4, 7]},
  {name: 'an override with zoom', customMapState: {zoom: 8}, scale: 2, zooms: [9, 9]},
  {
    name: 'a pane without its own zoom',
    customMapState: undefined,
    secondPaneZoom: undefined,
    scale: 2,
    zooms: [4, 11]
  }
])(
  'independent export panes apply the export scale to their zoom once ($name, scale $scale)',
  ({customMapState, scale, zooms, ...pane}) => {
    const secondPaneZoom = 'secondPaneZoom' in pane ? pane.secondPaneZoom : 6;
    type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
    const paneZooms: number[] = [];
    const Plot = PlotContainerFactory(
      ({index = 0}: MapProps) => {
        paneZooms[index] = React.useContext(MapViewStateContext).getInternalViewState(index).zoom;
        return <div />;
      },
      ({children}: React.PropsWithChildren) => <>{children}</>
    );
    const props = plotContainerSelector(mockKeplerProps);
    render(
      <Plot
        {...props}
        customMapState={customMapState}
        mapFields={{
          ...props.mapFields,
          mapState: {
            ...props.mapFields.mapState,
            zoom: 10,
            isSplit: true,
            isViewportSynced: false,
            splitMapViewports: [
              {latitude: 1, longitude: 2, zoom: 3},
              {latitude: 4, longitude: 5, zoom: secondPaneZoom}
            ]
          }
        }}
        splitMaps={[{layers: {}}, {layers: {}}]}
        imageSize={{
          imageW: 800 * scale,
          imageH: 600 * scale,
          scale,
          zoomOffset: Math.log2(scale)
        }}
        setExportImageSetting={jest.fn()}
      />,
      {wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>}
    );
    expect(paneZooms).toEqual(zooms);
  }
);

describe('export camera updates through the reducer', () => {
  type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
  type CustomMapState = ReturnType<typeof setExportImageSetting>['payload']['customMapState'];
  const PNG = 'data:image/png;base64,AA==';
  let toPng: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    toPng = jest.spyOn(domtoimage, 'toPng').mockResolvedValue(PNG);
  });
  afterEach(() => {
    toPng.mockRestore();
    jest.useRealTimers();
  });

  /** Host that feeds PlotContainer's callbacks back into the UI state reducer. */
  function renderExport(customMapState: CustomMapState, inlineCamera?: CustomMapState) {
    let mapProps!: MapProps;
    let uiState = mockKeplerProps.uiState;
    let update!: (next: (state: typeof uiState) => typeof uiState) => void;
    let settingUpdates = 0;
    const Plot = PlotContainerFactory(
      props => {
        mapProps = props;
        return <div />;
      },
      ({children}: React.PropsWithChildren) => <>{children}</>
    );
    const onSetting: typeof setExportImageSetting = settings => {
      settingUpdates += 1;
      if (settingUpdates > 40) throw new Error('PlotContainer keeps updating export settings');
      const action = setExportImageSetting(settings);
      update(state => uiStateUpdaters.setExportImageSettingUpdater(state, action));
      return action;
    };
    const onDataUri: typeof setExportImageDataUri = dataUri => {
      const action = setExportImageDataUri(dataUri);
      update(state => uiStateUpdaters.setExportImageDataUriUpdater(state, action));
      return action;
    };
    const onError: typeof setExportImageError = error => {
      const action = setExportImageError(error);
      update(state => uiStateUpdaters.setExportImageErrorUpdater(state, action));
      return action;
    };
    let setInlineCamera!: (camera: CustomMapState) => void;
    const Host = () => {
      const [inline, setInline] = React.useState(inlineCamera);
      setInlineCamera = setInline;
      const [state, setState] = React.useState(() =>
        uiStateUpdaters.setExportImageSettingUpdater(
          mockKeplerProps.uiState,
          setExportImageSetting({mapW: 800, mapH: 600, exporting: true, customMapState})
        )
      );
      uiState = state;
      update = setState;
      return (
        <Plot
          {...plotContainerSelector({...mockKeplerProps, uiState: state})}
          {...(inline ? {customMapState: {...inline}} : {})}
          setExportImageSetting={onSetting}
          setExportImageDataUri={onDataUri}
          setExportImageError={onError}
        />
      );
    };
    render(<Host />, {
      wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
    });
    return {
      exportImage: () => uiState.exportImage,
      setInlineCamera: (camera: CustomMapState) => act(() => setInlineCamera(camera)),
      setCamera: (camera: CustomMapState) => act(() => void onSetting({customMapState: camera})),
      renderDeck: (wait = 1500) =>
        act(async () => {
          mapProps.deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
          jest.advanceTimersByTime(wait);
        }),
      renderMap: (isStyleLoaded: () => boolean, wait = 1500) =>
        act(async () => {
          mapProps.onMapRender!({isStyleLoaded} as Parameters<
            NonNullable<MapProps['onMapRender']>
          >[0]);
          jest.advanceTimersByTime(wait);
        })
    };
  }

  test.each([
    ['an equal camera in a new object', {zoom: 8}],
    ['only an invalid extra field', {zoom: 8, latitude: NaN}],
    ['only an undefined extra field', {zoom: 8, pitch: undefined}]
  ])('keeps the finished PNG when the host sends %s', async (_, camera) => {
    const view = renderExport({zoom: 8});
    await view.renderDeck();
    await view.renderMap(() => true);
    expect(view.exportImage()).toMatchObject({processing: false, imageDataUri: PNG});

    view.setCamera(camera);
    await view.renderDeck();
    await view.renderMap(() => true);
    expect(view.exportImage()).toMatchObject({processing: false, imageDataUri: PNG});
  });

  test('waits for the basemap at a new camera', async () => {
    let tilesLoaded = true;
    const view = renderExport({zoom: 8});
    await view.renderDeck();
    await view.renderMap(() => tilesLoaded);
    expect(toPng).toHaveBeenCalledTimes(1);

    tilesLoaded = false;
    view.setCamera({zoom: 8, longitude: 100});
    await view.renderDeck();
    await view.renderMap(() => tilesLoaded);
    expect(toPng).toHaveBeenCalledTimes(1);
    expect(view.exportImage()).toMatchObject({processing: true, imageDataUri: ''});

    tilesLoaded = true;
    await view.renderMap(() => tilesLoaded);
    expect(toPng).toHaveBeenCalledTimes(2);
    expect(view.exportImage()).toMatchObject({processing: false, imageDataUri: PNG});
  });

  test('waits for a loaded basemap to stop rendering at a new camera', async () => {
    const view = renderExport({zoom: 8});
    await view.renderDeck();
    await view.renderMap(() => true);
    expect(toPng).toHaveBeenCalledTimes(1);

    view.setCamera({zoom: 8, longitude: 100});
    await view.renderMap(() => true, 0);
    await view.renderDeck(400);
    // Labels keep fading in after the tiles have loaded.
    for (let frame = 0; frame < 5; frame++) {
      await view.renderMap(() => true, 400);
    }
    expect(toPng).toHaveBeenCalledTimes(1);

    await view.renderMap(() => true);
    expect(toPng).toHaveBeenCalledTimes(2);
    expect(view.exportImage()).toMatchObject({processing: false, imageDataUri: PNG});
  });

  test('ignores an older capture that finishes after a newer one', async () => {
    let resolveOlder!: (url: string) => void;
    toPng.mockImplementationOnce(() => new Promise<string>(resolve => (resolveOlder = resolve)));
    const view = renderExport({zoom: 8});
    await view.renderDeck();
    await view.renderMap(() => true);
    await view.renderMap(() => true);
    expect(toPng).toHaveBeenCalledTimes(2);

    await act(async () => resolveOlder('data:image/png;base64,AQ=='));
    expect(view.exportImage()).toMatchObject({processing: false, imageDataUri: PNG});
  });

  test('a failed capture for a new camera prop does not bring back the old PNG', async () => {
    const view = renderExport(undefined, {zoom: 8});
    await view.renderDeck();
    await view.renderMap(() => true);
    expect(view.exportImage()).toMatchObject({processing: false, imageDataUri: PNG});

    toPng.mockRejectedValue(new Error('capture failed'));
    view.setInlineCamera({zoom: 9});
    await view.renderDeck();
    await view.renderMap(() => true);
    expect(view.exportImage()).toMatchObject({processing: false, imageDataUri: ''});
    expect(view.exportImage().error).toBeTruthy();
  });

  test('accepts an inline camera object without an update loop', async () => {
    const view = renderExport(undefined, {zoom: 8});
    await view.renderDeck();
    await view.renderMap(() => true);
    expect(view.exportImage()).toMatchObject({processing: false, imageDataUri: PNG});
  });
});

test('centering fills in the camera fields that an export override leaves out', () => {
  type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
  let mapState!: MapProps['mapState'];
  const Plot = PlotContainerFactory(
    props => {
      mapState = props.mapState;
      return <div />;
    },
    ({children}: React.PropsWithChildren) => <>{children}</>
  );
  const plot = (props: Partial<React.ComponentProps<typeof Plot>>) => (
    <Plot
      {...plotContainerSelector(mockKeplerProps)}
      imageSize={{imageW: 1600, imageH: 1200, scale: 2, zoomOffset: 1}}
      setExportImageSetting={jest.fn()}
      {...props}
    />
  );
  const {rerender} = render(plot({}), {
    wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
  });
  const live = mapState;
  rerender(plot({center: true}));
  const {latitude, longitude, zoom} = mapState;
  expect(longitude).not.toBe(live.longitude);
  expect(zoom).not.toBe(live.zoom);

  rerender(plot({center: true, customMapState: {pitch: 45}}));
  expect(mapState).toMatchObject({latitude, longitude, zoom, pitch: 45});

  rerender(plot({center: true, customMapState: {zoom: 8}}));
  expect(mapState).toMatchObject({latitude, longitude, zoom: 9});

  rerender(plot({center: true, customMapState: {latitude: 1, longitude: 2, zoom: 8}}));
  expect(mapState).toMatchObject({latitude: 1, longitude: 2, zoom: 9});
});

test('a split export waits for the basemap of every pane', async () => {
  jest.useFakeTimers();
  const toPng = jest.spyOn(domtoimage, 'toPng').mockResolvedValue('data:image/png;base64,AA==');
  type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
  const panes: MapProps[] = [];
  const Plot = PlotContainerFactory(
    props => {
      panes[props.index ?? 0] = props;
      return <div />;
    },
    ({children}: React.PropsWithChildren) => <>{children}</>
  );
  const plot = (longitude: number) => (
    <Plot
      {...plotContainerSelector(mockKeplerProps)}
      customMapState={{longitude}}
      splitMaps={[{layers: {}}, {layers: {}}]}
      imageSize={{imageW: 1600, imageH: 1200, scale: 2, zoomOffset: 1}}
      setExportImageSetting={jest.fn()}
      setExportImageDataUri={jest.fn()}
    />
  );
  const loaded = [true, false];
  const renderPanes = (...indexes: number[]) =>
    act(async () => {
      panes[0].deckRenderCallbacks?.onDeckAfterRender?.({layers: []});
      indexes.forEach(index =>
        panes[index].onMapRender!({isStyleLoaded: () => loaded[index]} as Parameters<
          NonNullable<MapProps['onMapRender']>
        >[0])
      );
      jest.advanceTimersByTime(1500);
    });
  try {
    const {rerender} = render(plot(10), {
      wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
    });
    await renderPanes(0);
    await renderPanes(1, 0);
    expect(toPng).not.toHaveBeenCalled();
    loaded[1] = true;
    await renderPanes(1);
    expect(toPng).toHaveBeenCalledTimes(1);

    // The ready pane renders last while the other one still loads tiles for the new camera.
    loaded[1] = false;
    rerender(plot(20));
    await renderPanes(1, 0);
    expect(toPng).toHaveBeenCalledTimes(1);
    loaded[1] = true;
    await renderPanes(1);
    expect(toPng).toHaveBeenCalledTimes(2);
  } finally {
    toPng.mockRestore();
    jest.useRealTimers();
  }
});

test.each([
  ['TWO_X', {ratio: EXPORT_IMG_RATIOS.SCREEN, resolution: RESOLUTIONS.TWO_X}, 2],
  [
    'larger custom dimensions',
    {ratio: EXPORT_IMG_RATIOS.CUSTOM, customDimensions: {width: 2400, height: 1800}},
    3
  ],
  [
    'smaller custom dimensions',
    {ratio: EXPORT_IMG_RATIOS.CUSTOM, customDimensions: {width: 400, height: 300}},
    0.5
  ]
])('a centered %s export frames the same area as ONE_X', (_, setting, scale) => {
  type MapProps = React.ComponentProps<Parameters<typeof PlotContainerFactory>[0]>;
  let mapState!: MapProps['mapState'];
  const Plot = PlotContainerFactory(
    props => {
      mapState = props.mapState;
      return <div />;
    },
    ({children}: React.PropsWithChildren) => <>{children}</>
  );
  const oneX = {
    mapW: 800,
    mapH: 600,
    ratio: EXPORT_IMG_RATIOS.SCREEN,
    resolution: RESOLUTIONS.ONE_X
  };
  const plot = (size: Parameters<typeof calculateExportImageSize>[0]) => (
    <Plot
      {...plotContainerSelector(mockKeplerProps)}
      center
      imageSize={calculateExportImageSize(size)!}
      setExportImageSetting={jest.fn()}
    />
  );
  const {rerender} = render(plot(oneX), {
    wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
  });
  const base = mapState;
  rerender(plot({...oneX, ...setting}));

  expect(mapState.width).toBe(base.width * scale);
  expect(mapState.height).toBe(base.height * scale);
  expect(mapState.latitude).toBeCloseTo(base.latitude);
  expect(mapState.longitude).toBeCloseTo(base.longitude);
  // The same area on a canvas that is `scale` times larger needs log2(scale) more zoom.
  expect(mapState.zoom).toBeCloseTo(base.zoom + Math.log2(scale));
});
