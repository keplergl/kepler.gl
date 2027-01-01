// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent} from '@testing-library/react';

import {MapStateActions, MapStyleActions} from '@kepler.gl/actions';
import {appInjector} from '@kepler.gl/components';
import {NO_MAP_ID} from '@kepler.gl/constants';
import {INITIAL_MAP_STATE, INITIAL_MAP_STYLE} from '@kepler.gl/reducers';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

import MapManagerFactory from './map-manager';

const MapManager = appInjector.get(MapManagerFactory);

const panelMetadata = {
  id: 'map',
  label: 'sidebar.panels.basemap',
  iconComponent: () => null,
  onClick: null
};

const defaultProps = {
  mapStyle: INITIAL_MAP_STYLE,
  mapState: INITIAL_MAP_STATE,
  mapStyleActions: MapStyleActions,
  mapStateActions: MapStateActions,
  showAddMapStyleModal: jest.fn(),
  panelMetadata
};

const getStyleRows = container => [...container.querySelectorAll('.map-dropdown-option')];
const getVisibleStyleRows = container =>
  getStyleRows(container).filter(row => !row.classList.contains('collapsed'));

describe('MapManager', () => {
  test('shows one background color picker for a selected basemap style', () => {
    const {container} = renderWithTheme(<MapManager {...defaultProps} />);

    expect(container.querySelectorAll('[data-for="update-color-Background"]')).toHaveLength(1);
  });

  test('preserves the existing No Basemap background color picker', () => {
    const mapStyle = {...INITIAL_MAP_STYLE, styleType: NO_MAP_ID};
    const {container} = renderWithTheme(<MapManager {...defaultProps} mapStyle={mapStyle} />);

    expect(container.querySelectorAll('[data-for="update-color-Background"]')).toHaveLength(1);
  });

  test('preserves the separate globe background color picker', () => {
    const mapState = {
      ...INITIAL_MAP_STATE,
      globe: {...INITIAL_MAP_STATE.globe, enabled: true}
    };
    const {container} = renderWithTheme(<MapManager {...defaultProps} mapState={mapState} />);

    expect(container.querySelector('[data-for="update-color-Background"]')).toBeNull();
    expect(container.querySelectorAll('[data-for="update-color-globe-background"]')).toHaveLength(
      1
    );
  });

  test.each([
    ['arrow', '.map-dropdown-option:not(.collapsed) .panel--header__action__component'],
    ['row', '.map-dropdown-option:not(.collapsed)']
  ])('opens the map style list with one click on the %s', (_, selector) => {
    const {container} = renderWithTheme(<MapManager {...defaultProps} />);
    expect(getStyleRows(container).length).toBeGreaterThan(1);
    expect(getVisibleStyleRows(container)).toHaveLength(1);

    fireEvent.click(container.querySelector(selector) as Element);

    expect(getVisibleStyleRows(container)).toEqual(getStyleRows(container));
  });

  test('selects a map style and closes the list opened from the arrow', () => {
    const mapStyleChange = jest.fn();
    const {container, getByText} = renderWithTheme(
      <MapManager {...defaultProps} mapStyleActions={{...MapStyleActions, mapStyleChange}} />
    );
    fireEvent.click(
      container.querySelector(
        '.map-dropdown-option:not(.collapsed) .panel--header__action__component'
      ) as Element
    );

    const {id, label} = INITIAL_MAP_STYLE.mapStyles[NO_MAP_ID];
    fireEvent.click(getByText(label));

    expect(mapStyleChange).toHaveBeenCalledTimes(1);
    expect(mapStyleChange).toHaveBeenCalledWith(id);
    expect(getVisibleStyleRows(container)).toHaveLength(1);
  });
});
