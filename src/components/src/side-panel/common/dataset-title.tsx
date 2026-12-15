// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {FormattedMessage} from '@kepler.gl/localization';

import {Table} from '@kepler.gl/layers';
import {Button, InlineInput, Tooltip} from '../../common/styled-components';
import {WarningSign} from '../../common/icons';
import {getLocalPMTilesFileStatus, type LocalPMTilesMetadata} from '../../common/local-pmtiles';
import DatasetTagFactory from './dataset-tag';
import CustomPicker from '../layer-panel/custom-picker';
import {Portaled} from '../..';
import {rgbToHex} from '@kepler.gl/utils';
import {
  openDeleteModal,
  openReplaceDatasetModal,
  VisStateActions,
  ActionHandler
} from '@kepler.gl/actions';
import {RGBColor} from '@kepler.gl/types';
import {StyledDatasetTitleProps, ShowDataTableProps} from './types';
import DatasetOpsMenu from '../dataset-ops/dataset-ops-menu';

const StyledDatasetTitle = styled.div<StyledDatasetTitleProps>`
  color: ${props => props.theme.textColor};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  .source-data-tag {
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }

  .dataset-action {
    color: ${props => props.theme.panelHeaderIcon};
  }

  &:hover {
    cursor: ${props => (props.$clickable ? 'pointer' : 'auto')};

    .dataset-name {
      color: ${props => (props.$clickable ? props.theme.textColorHl : props.theme.textColor)};
    }

    .dataset-action {
      opacity: 1;
    }

    .dataset-action:hover {
      color: ${props => props.theme.panelHeaderIconHover};
    }
  }
`;

const DatasetTitleHeader = styled.div<{$clickable?: boolean}>`
  display: flex;
  align-items: center;
  min-width: 0;
  flex: 1;
  overflow: hidden;
  cursor: ${props => (props.$clickable ? 'pointer' : 'auto')};
`;

const DatasetAction = styled.div`
  display: flex;
  align-items: center;
  flex-shrink: 0;
  position: relative;
`;

const DataTagAction = styled(Button)`
  margin-left: 8px;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  padding: 0;
  &:focus-visible {
    outline: 2px solid ${props => props.theme.activeColor};
  }
`;

const StyledDatasetWarning = styled.div`
  display: inline-flex;
  align-items: center;
  margin-left: 8px;
  height: 16px;
  flex-shrink: 0;
`;

type MiniDataset = {
  id: string;
  color: RGBColor;
  label?: string;
  disableDataOperation?: boolean;
  type?: string;
  metadata?: LocalPMTilesMetadata & {
    refreshError?: string;
    derivedDataset?: unknown;
  };
};

export type DatasetTitleProps = {
  dataset: MiniDataset;
  showDeleteDataset: boolean;
  onTitleClick?: () => void;
  showDatasetTable?: ActionHandler<typeof VisStateActions.showDatasetTable>;
  updateTableColor: ActionHandler<typeof VisStateActions.updateTableColor>;
  removeDataset?: ActionHandler<typeof openDeleteModal>;
  onToggleRefreshSettings?: () => void;
  refreshSettingsOpen?: boolean;
  addGroupBy?: ActionHandler<typeof VisStateActions.addGroupBy>;
  addJoin?: ActionHandler<typeof VisStateActions.addJoin>;
  addSpatialJoin?: ActionHandler<typeof VisStateActions.addSpatialJoin>;
  addSuitability?: ActionHandler<typeof VisStateActions.addSuitability>;
  renameDataset?: ActionHandler<typeof VisStateActions.renameDataset>;
  replaceDataset?: ActionHandler<typeof openReplaceDatasetModal>;
};

const ShowDataTable = ({id, label, showDatasetTable}: ShowDataTableProps & {label: string}) => (
  <>
    <DataTagAction
      type="button"
      link
      className="dataset-action show-data-table"
      data-tip
      data-for={`data-table-${id}`}
      aria-label={label}
      aria-haspopup="dialog"
      onClick={e => {
        e.stopPropagation();
        showDatasetTable?.(id);
      }}
    >
      <Table height="16px" aria-hidden="true" />
    </DataTagAction>
    <Tooltip id={`data-table-${id}`} effect="solid">
      <span>
        <FormattedMessage id={'datasetTitle.showDataTable'} />
      </span>
    </Tooltip>
  </>
);

const DatasetWarningIcon = ({
  id,
  label,
  className,
  children
}: React.PropsWithChildren<{id: string; label: string; className?: string}>) => (
  <StyledDatasetWarning
    className={className}
    data-tip
    data-for={id}
    onClick={e => e.stopPropagation()}
    role="img"
    tabIndex={0}
    aria-label={label}
  >
    <WarningSign height="14px" />
    <Tooltip id={id} type="error" effect="solid">
      <span>{children ?? label}</span>
    </Tooltip>
  </StyledDatasetWarning>
);

const DatasetTitleRoot = styled.div`
  min-width: 0;
  overflow: hidden;
`;

DatasetTitleFactory.deps = [DatasetTagFactory];

export default function DatasetTitleFactory(
  DatasetTag: ReturnType<typeof DatasetTagFactory>
): React.FC<DatasetTitleProps> {
  const DatasetTitle: React.FC<DatasetTitleProps> = ({
    showDatasetTable,
    showDeleteDataset,
    onTitleClick,
    removeDataset,
    dataset,
    updateTableColor,
    onToggleRefreshSettings,
    refreshSettingsOpen,
    addGroupBy,
    addJoin,
    addSpatialJoin,
    addSuitability,
    renameDataset,
    replaceDataset
  }) => {
    const [displayColorPicker, setDisplayColorPicker] = useState(false);
    const [renameDraft, setRenameDraft] = useState<string | null>(null);
    const renameInput = useRef<HTMLInputElement>(null);
    const menuToggle = useRef<HTMLButtonElement>(null);
    const restoreMenuFocus = useRef(false);
    const intl = useIntl();
    const isRenaming = renameDraft !== null;
    const root = useRef(null);
    const datasetId = dataset.id;
    const _handleClick = useCallback(
      (e: React.MouseEvent) => {
        e.stopPropagation();
        setDisplayColorPicker(!displayColorPicker);
      },
      [setDisplayColorPicker, displayColorPicker]
    );

    const _handleClosePicker = useCallback(() => {
      setDisplayColorPicker(false);
    }, [setDisplayColorPicker]);
    const _handleCustomPicker = useCallback(
      (color: {rgb: Record<string, number>}) => {
        updateTableColor(datasetId, [color.rgb.r, color.rgb.g, color.rgb.b]);
      },
      [updateTableColor, datasetId]
    );

    const _onClickTitle = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        e.stopPropagation();
        if (typeof onTitleClick === 'function') {
          onTitleClick();
        } else if (typeof showDatasetTable === 'function') {
          if (dataset.disableDataOperation) return;
          showDatasetTable(datasetId);
        }
      },
      [onTitleClick, showDatasetTable, datasetId, dataset.disableDataOperation]
    );

    const startRename = () => setRenameDraft(dataset.label ?? '');
    const finishRename = (value: string | null) => {
      setRenameDraft(null);
      const label = value?.trim();
      if (label && label !== dataset.label) {
        renameDataset?.(datasetId, label);
      }
    };
    useEffect(() => {
      if (isRenaming) {
        renameInput.current?.focus();
        renameInput.current?.select();
      } else if (restoreMenuFocus.current) {
        restoreMenuFocus.current = false;
        menuToggle.current?.focus();
      }
    }, [isRenaming]);

    const refreshError = dataset.metadata?.refreshError;

    return (
      <DatasetTitleRoot className="custom-palette-panel" ref={root}>
        <StyledDatasetTitle
          className="source-data-title"
          $clickable={Boolean(showDatasetTable || onTitleClick)}
        >
          <DatasetTitleHeader $clickable={Boolean(showDatasetTable || onTitleClick)}>
            {isRenaming ? (
              <InlineInput
                ref={renameInput}
                aria-label={intl.formatMessage({id: 'datasetTitle.renameDataset'})}
                value={renameDraft}
                onChange={event => setRenameDraft(event.target.value)}
                onBlur={event => finishRename(event.currentTarget.value)}
                onClick={event => event.stopPropagation()}
                onKeyDown={event => {
                  event.stopPropagation();
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter' || event.key === 'Escape') {
                    event.preventDefault();
                    restoreMenuFocus.current = true;
                    finishRename(event.key === 'Enter' ? event.currentTarget.value : null);
                  }
                }}
              />
            ) : (
              <DatasetTag
                dataset={dataset}
                onClick={_onClickTitle}
                updateTableColor={updateTableColor}
                onClickSquare={_handleClick}
              />
            )}
            {getLocalPMTilesFileStatus(dataset) === 'missing' ? (
              <DatasetWarningIcon
                id={`missing-pmtiles-${datasetId}`}
                label={intl.formatMessage({id: 'datasetTitle.missingLocalPMTiles'})}
              />
            ) : null}
            {refreshError ? (
              <DatasetWarningIcon
                id={`refresh-error-${datasetId}`}
                className="dataset-refresh-error"
                label={refreshError}
              >
                <FormattedMessage id="datasetTitle.refreshFailed" />
                {': '}
                {refreshError}
              </DatasetWarningIcon>
            ) : null}
          </DatasetTitleHeader>
          <Portaled
            isOpened={displayColorPicker !== false}
            left={110}
            top={-50}
            onClose={_handleClosePicker}
          >
            <div onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
              <CustomPicker color={rgbToHex(dataset.color)} onChange={_handleCustomPicker} />
            </div>
          </Portaled>
          <DatasetAction>
            {showDatasetTable && !dataset.disableDataOperation ? (
              <ShowDataTable
                id={datasetId}
                label={`${intl.formatMessage({id: 'datasetTitle.showDataTable'})} (${
                  dataset.label ?? datasetId
                })`}
                showDatasetTable={showDatasetTable}
              />
            ) : null}
            <DatasetOpsMenu
              datasetId={datasetId}
              dataset={dataset}
              addGroupBy={addGroupBy}
              addJoin={addJoin}
              addSpatialJoin={addSpatialJoin}
              addSuitability={addSuitability}
              replaceDataset={replaceDataset}
              onRename={renameDataset && !dataset.disableDataOperation ? startRename : undefined}
              toggleRef={menuToggle}
              showDeleteDataset={showDeleteDataset}
              removeDataset={removeDataset}
              onToggleRefreshSettings={onToggleRefreshSettings}
              refreshSettingsOpen={refreshSettingsOpen}
            />
          </DatasetAction>
        </StyledDatasetTitle>
      </DatasetTitleRoot>
    );
  };

  return DatasetTitle;
}
