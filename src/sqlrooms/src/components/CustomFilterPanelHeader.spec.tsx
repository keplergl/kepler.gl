// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen} from '@testing-library/react';
import {removeFilter} from '@kepler.gl/actions';
import {renderWithTheme} from 'test/helpers/rtl-utils';
import {CustomFilterPanelHeaderFactory} from './CustomFilterPanelHeader';

jest.mock('../KeplerSlice', () => ({useStoreWithKepler: selector => selector(mockState)}));
jest.mock('@sqlrooms/ui', () => ({
  Button: ({variant: _variant, size: _size, ...props}) => <button {...props} />,
  cn: (...values) => values.filter(Boolean).join(' '),
  Tooltip: ({children}) => <>{children}</>,
  TooltipTrigger: ({children}) => <>{children}</>,
  TooltipContent: () => null
}));

const FilterPanelHeader = CustomFilterPanelHeaderFactory();
const dispatchAction = jest.fn();
let mockState: {
  kepler: {
    dispatchAction: typeof dispatchAction;
    map: Record<string, {visState: {filters: {id: string}[]}}>;
  };
};

function clickRemove(filterId: string) {
  renderWithTheme(
    <FilterPanelHeader datasets={[]} filter={{id: filterId} as any}>
      name
    </FilterPanelHeader>
  );
  fireEvent.click(screen.getByRole('button'));
}

beforeEach(() => {
  dispatchAction.mockReset();
  mockState = {
    kepler: {
      dispatchAction,
      map: {
        other: {visState: {filters: [{id: 'a'}]}},
        target: {visState: {filters: [{id: 'b'}, {id: 'c'}]}}
      }
    }
  };
});

describe('CustomFilterPanelHeader', () => {
  test('removes the filter from the map that owns it', () => {
    clickRemove('c');
    expect(dispatchAction).toHaveBeenCalledWith('target', removeFilter(1));
  });

  test('names the filter in the error when no map contains it', () => {
    // React reports errors thrown in event handlers on window.
    const errors: string[] = [];
    const onError = (event: ErrorEvent) => {
      event.preventDefault();
      errors.push(event.error.message);
    };
    window.addEventListener('error', onError);
    try {
      clickRemove('missing');
    } catch (error) {
      errors.push((error as Error).message);
    } finally {
      window.removeEventListener('error', onError);
    }
    expect(errors).toContain('Filter index not found by id missing');
    expect(dispatchAction).not.toHaveBeenCalled();
  });
});
