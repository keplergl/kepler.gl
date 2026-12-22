// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, render} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';

import {EXPORT_IMG_RATIOS, RESOLUTIONS} from '@kepler.gl/constants';
import {setExportImageSetting, startExportingImage} from '@kepler.gl/actions';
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
