// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import {act, fireEvent, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {DatasetType, PMTilesType} from '@kepler.gl/constants';

import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import DatasetTagFactory from './dataset-tag';
import DatasetTitleFactory, {type DatasetTitleProps} from './dataset-title';

const DatasetTitle = DatasetTitleFactory(DatasetTagFactory());

const dataset = {
  id: 'places',
  label: 'Places',
  color: [20, 40, 60]
} satisfies DatasetTitleProps['dataset'];

function titleFor(data: DatasetTitleProps['dataset']) {
  return (
    <IntlWrapper>
      <DatasetTitle dataset={data} showDeleteDataset={false} updateTableColor={jest.fn()} />
    </IntlWrapper>
  );
}

test.each([
  [DatasetType.VECTOR_TILE, PMTilesType.MVT],
  [DatasetType.RASTER_TILE, PMTilesType.RASTER]
] as const)('warns when a saved %s archive needs to be reconnected', (type, pmtilesType) => {
  const metadata = {pmtilesType, size: 256};
  const {rerender} = renderWithTheme(titleFor({...dataset, type, metadata}));
  const warning = screen.getByRole('img', {name: /PMTiles.*Add Data → Upload/i});
  act(() => warning.focus());
  expect(warning).toHaveFocus();

  const file = new File(['archive'], 'places.pmtiles');
  rerender(titleFor({...dataset, type, metadata: {...metadata, localPMTilesFile: file}}));
  expect(screen.queryByRole('img', {name: /PMTiles/i})).not.toBeInTheDocument();
});

test.each([
  {type: '', metadata: {size: 256}},
  {type: DatasetType.EXTERNALLY_HOSTED, metadata: {size: 256}},
  {
    type: DatasetType.VECTOR_TILE,
    metadata: {
      size: 256,
      pmtilesType: PMTilesType.MVT,
      tilesetDataUrl: 'https://example.com/a.pmtiles'
    }
  },
  {
    type: DatasetType.RASTER_TILE,
    metadata: {
      size: 256,
      pmtilesType: PMTilesType.RASTER,
      metadataUrl: 'https://example.com/a.pmtiles'
    }
  }
])('keeps the local file warning off other datasets ($type)', data => {
  renderWithTheme(titleFor({...dataset, ...data}));
  expect(screen.queryByRole('img', {name: /PMTiles/i})).not.toBeInTheDocument();
});

test('opens the named dataset table from the keyboard', async () => {
  const user = userEvent.setup();
  const showDatasetTable = jest.fn();
  renderWithTheme(
    <IntlWrapper>
      <DatasetTitle
        dataset={dataset}
        showDeleteDataset={false}
        updateTableColor={jest.fn()}
        showDatasetTable={showDatasetTable}
      />
    </IntlWrapper>
  );
  const table = screen.getByRole('button', {name: /show data table.*Places/i});
  expect(table).toHaveAttribute('aria-haspopup', 'dialog');
  table.focus();
  await user.keyboard('{Enter}');
  expect(showDatasetTable).toHaveBeenCalledWith(dataset.id);
});

test('renames a dataset from its menu without changing its ID or opening the table', () => {
  const renameDataset = jest.fn();
  const showDatasetTable = jest.fn();

  function Dataset({allowRename = true}: {allowRename?: boolean}) {
    const [label, setLabel] = useState('Original cities');
    return (
      <DatasetTitle
        dataset={{id: 'cities', color: [0, 0, 0], label}}
        showDeleteDataset={false}
        showDatasetTable={showDatasetTable}
        updateTableColor={jest.fn()}
        renameDataset={
          allowRename
            ? (id, name) => {
                renameDataset(id, name);
                setLabel(name);
              }
            : undefined
        }
      />
    );
  }

  function View({allowRename}: {allowRename?: boolean}) {
    return (
      <IntlWrapper>
        <Dataset allowRename={allowRename} />
      </IntlWrapper>
    );
  }

  const {rerender} = renderWithTheme(<View />);
  const toggle = () => screen.getByRole('button', {name: 'More settings'});
  const edit = () => {
    toggle().focus();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', {name: 'Rename'}));
    const input = screen.getByRole('textbox', {name: 'Rename dataset'});
    expect(input).toHaveFocus();
    return input;
  };

  const cancel = edit();
  expect(cancel).toHaveValue('Original cities');
  fireEvent.change(cancel, {target: {value: 'Discard this'}});
  fireEvent.keyDown(cancel, {key: 'Escape'});
  expect(toggle()).toHaveFocus();
  expect(renameDataset).not.toHaveBeenCalled();

  const blank = edit();
  fireEvent.change(blank, {target: {value: '   '}});
  fireEvent.blur(blank);
  expect(renameDataset).not.toHaveBeenCalled();

  const save = edit();
  fireEvent.change(save, {target: {value: '  Cities  '}});
  fireEvent.keyDown(save, {key: 'Enter'});
  expect(renameDataset).toHaveBeenCalledTimes(1);
  expect(renameDataset).toHaveBeenCalledWith('cities', 'Cities');
  expect(screen.getByText('Cities')).toBeInTheDocument();
  expect(showDatasetTable).not.toHaveBeenCalled();

  rerender(<View allowRename={false} />);
  expect(screen.queryByRole('button', {name: 'More settings'})).not.toBeInTheDocument();
});
