// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useMemo, useState} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';

import {PanelLabel} from '../../common/styled-components';
import {MinimalField} from '../../common/field-selector';
import ItemSelector from '../../common/item-selector/item-selector';
import PanelHeaderActionFactory from '../panel-header-action';
import {ColumnName, ColumnPanelLabel, ColumnRow, ColumnSelect} from './column-selector';
import GeometryPickerFactory from './geometry-picker';
import {
  GeometryOption,
  assignGeometryColumns,
  getGeometryOptions,
  getGeometrySources,
  getSelectedGeometryOption,
  hasSharedColumnGroups
} from './geometry-options';
import LayerColumnConfigFactory from './layer-column-config';
import {FormattedMessage} from '@kepler.gl/localization';
import {Layer, LayerInfoModal, LayerBaseConfig} from '@kepler.gl/layers';
import {Field, SupportedColumnMode, FieldPair, LayerColumns} from '@kepler.gl/types';

import {Help} from '../../common/icons';

const TopRow = styled.div`
  display: flex;
  justify-content: space-between;
`;

const StyledSelect = styled(ColumnSelect)`
  display: flex;
  align-items: center;

  .layer-column-mode__selector {
    flex: 1;
    min-width: 0;
  }

  .layer__help-button {
    margin-left: 6px;
  }
`;

interface FieldOption extends MinimalField {
  fieldIdx: number;
}
export type SupportedColumnModeConfig = {
  key: string;
  label: string;
  columns: LayerColumns;
};
export type ColumnModeConfigProps = {
  supportedColumnModes: SupportedColumnMode[] | null;
  selectedColumnMode?: string;
  id: string;
  columns: LayerColumns;
  /** Dataset fields and pairs used to suggest geometry. */
  fields?: MinimalField[];
  fieldPairs?: FieldPair[];
  renderColumnConfig: (
    mode: {key: string; label: string; columns: any; columnGroups?: any},
    selected: boolean
  ) => JSX.Element;
  selectColumnMode: (mode: SupportedColumnModeConfig) => void;
  /** Set the columns of a suggested geometry, with the column mode that reads them. */
  selectColumns?: (config: {columns: LayerColumns; columnMode?: string}) => void;
  getHelpHandler?: (mode: SupportedColumnModeConfig) => (() => void) | null;
};

const getModeValue = (mode: SupportedColumnMode) => mode;
const getModeLabel = ({label}: SupportedColumnMode) => label;
/** The mode shown as selected: the first one when the layer does not support the stored mode. */
const getActiveMode = (modes: SupportedColumnMode[], columnMode?: string) =>
  modes.find(({key}) => key === columnMode) || modes[0];

/** Pick the columns of a mode, and mark the ones it does not require as optional. */
function getModeColumns(
  {requiredColumns = [], optionalColumns = [], columnGroups = []}: SupportedColumnMode,
  columns: LayerColumns,
  geometryKeys: string[],
  hiddenKeys: string[]
): LayerColumns {
  const keys = new Set([
    ...geometryKeys,
    ...requiredColumns,
    ...optionalColumns,
    ...columnGroups.flatMap(group => group.columns || [])
  ]);
  return [...keys].reduce<LayerColumns>((acc, key) => {
    if (columns[key] && !hiddenKeys.includes(key)) {
      const {optional: _optional, ...column} = columns[key];
      // Show required * from this mode's requiredColumns (e.g. altitude in ELEVATION).
      acc[key] = requiredColumns.includes(key) ? column : {...column, optional: true};
    }
    return acc;
  }, {});
}

ColumnModeConfigFactory.deps = [PanelHeaderActionFactory, GeometryPickerFactory];

export function ColumnModeConfigFactory(
  PanelHeaderAction: ReturnType<typeof PanelHeaderActionFactory>,
  GeometryPicker: ReturnType<typeof GeometryPickerFactory>
) {
  const ColumnModeConfig: React.FC<ColumnModeConfigProps> = ({
    id,
    supportedColumnModes,
    selectedColumnMode,
    columns,
    fields,
    fieldPairs,
    renderColumnConfig,
    selectColumnMode,
    selectColumns,
    getHelpHandler = () => null
  }: ColumnModeConfigProps) => {
    const intl = useIntl();
    const modes = supportedColumnModes || [];
    const activeMode = getActiveMode(modes, selectedColumnMode);
    const hasSharedGroups = hasSharedColumnGroups(modes);

    const sources = useMemo(() => getGeometrySources(supportedColumnModes), [supportedColumnModes]);
    const {datasetOptions, manualOptions} = useMemo(() => {
      const options = getGeometryOptions(sources, fields as Field[] | undefined, fieldPairs);
      return selectColumns ? options : {...options, datasetOptions: []};
    }, [sources, fields, fieldPairs, selectColumns]);

    const getSelected = (key?: string | null) =>
      sources.length
        ? getSelectedGeometryOption(sources, datasetOptions, columns, activeMode?.key, key)
        : null;
    // Keep the columns on screen while the user edits them, even when they match a suggestion.
    const [manualKey, setManualKey] = useState<string | null>(() => {
      const initial = getSelected();
      return initial && !initial.columns ? initial.source.key : null;
    });
    const selected = getSelected(manualKey);

    const toModeConfig = (mode: SupportedColumnMode) => ({
      key: mode.key,
      label: mode.label,
      columns: getModeColumns(mode, columns, [], []),
      columnGroups: mode.columnGroups
    });

    const onSelectGeometry = (option: GeometryOption) => {
      const {source} = option;
      setManualKey(option.columns ? null : source.key);
      if (option.columns || !source.columnMode) {
        selectColumns?.({
          columns: assignGeometryColumns(option, sources, columns, fieldPairs),
          ...(source.columnMode ? {columnMode: source.columnMode} : {})
        });
        return;
      }
      const mode = modes.find(({key}) => key === source.columnMode);
      if (mode && mode.key !== selectedColumnMode) {
        selectColumnMode(toModeConfig(mode));
      }
    };

    if (!activeMode && !Object.keys(columns).length) {
      return null;
    }

    const helpHandler = sources.length ? getHelpHandler(toModeConfig(activeMode)) : null;
    const helpButton = helpHandler ? (
      <PanelHeaderAction
        id={`${id}-help-button`}
        className="layer__help-button"
        tooltip={'layerConfiguration.howTo'}
        ariaLabel={`${intl.formatMessage({id: 'layerConfiguration.howTo'})}: ${activeMode.label}`}
        onClick={helpHandler}
        IconComponent={Help}
      />
    ) : null;

    const renderRow = (name: string, messageId: string, selector: (labelId: string) => any) => {
      const labelId = `${id}-${name}-label`;
      const valueId = `${id}-${name}-value`;
      return (
        <ColumnRow className={`layer-column-mode__${name}`}>
          <ColumnName id={labelId}>
            <ColumnPanelLabel>
              <FormattedMessage id={messageId} />
              {'  *'}
            </ColumnPanelLabel>
          </ColumnName>
          <StyledSelect>
            <div className="layer-column-mode__selector" id={valueId}>
              {selector(`${labelId} ${valueId}`)}
            </div>
            {name === 'geometry' ? helpButton : null}
          </StyledSelect>
        </ColumnRow>
      );
    };

    const renderColumns = () => {
      if (!activeMode) {
        return renderColumnConfig({key: 'default', label: '', columns}, true);
      }
      const isManual = Boolean(selected && !selected.columns);
      const pickedKeys = sources.length && !isManual ? sources.flatMap(s => s.geometryKeys) : [];
      const groupKeys = hasSharedGroups && isManual ? selected?.source.geometryKeys || [] : [];
      const otherGroupKeys = hasSharedGroups
        ? sources.flatMap(s => s.geometryKeys).filter(key => !groupKeys.includes(key))
        : [];
      return renderColumnConfig(
        {
          key: activeMode.key,
          label: activeMode.label,
          columns: getModeColumns(activeMode, columns, groupKeys, [
            ...pickedKeys,
            ...otherGroupKeys
          ]),
          columnGroups: hasSharedGroups ? undefined : activeMode.columnGroups
        },
        true
      );
    };

    return (
      <div className="layer-column-mode-panel">
        <TopRow>
          <PanelLabel>
            <FormattedMessage id={'columns.title'} />
          </PanelLabel>
          <PanelLabel>
            <FormattedMessage id="layer.required" />
          </PanelLabel>
        </TopRow>
        {sources.length
          ? renderRow('geometry', 'columns.geometry', labelledBy => (
              <GeometryPicker
                datasetOptions={datasetOptions}
                manualOptions={manualOptions}
                selected={selected}
                onSelect={onSelectGeometry}
                aria-labelledby={labelledBy}
              />
            ))
          : null}
        {hasSharedGroups
          ? renderRow('values', 'columns.columnMode', labelledBy => (
              <ItemSelector
                selectedItems={activeMode}
                options={modes}
                multiSelect={false}
                erasable={false}
                showArrow
                searchable={false}
                getOptionValue={getModeValue}
                displayOption={getModeLabel}
                onChange={(mode: SupportedColumnMode) => selectColumnMode(toModeConfig(mode))}
                aria-labelledby={labelledBy}
              />
            ))
          : null}
        {renderColumns()}
      </div>
    );
  };

  return ColumnModeConfig;
}

export type LayerColumnModeConfigProps = {
  layer: Layer;
  layerConfig: LayerBaseConfig;
  supportedColumnModes: SupportedColumnMode[] | null;
  id: string;
  fields: FieldOption[];
  fieldPairs?: FieldPair[];
  openModal: (l: LayerInfoModal) => void;
  updateLayerConfig: (config: Partial<LayerBaseConfig>) => void;
  updateLayerType: (type: string) => void;
};

LayerColumnModeConfigFactory.deps = [LayerColumnConfigFactory, ColumnModeConfigFactory];

function LayerColumnModeConfigFactory(
  LayerColumnConfig: ReturnType<typeof LayerColumnConfigFactory>,
  ColumnModeConfig: ReturnType<typeof ColumnModeConfigFactory>
) {
  const LayerColumnModeConfig = ({
    id,
    layer,
    supportedColumnModes,
    layerConfig,
    fields,
    fieldPairs,
    openModal,
    updateLayerConfig: onUpdateLayerConfig
  }: LayerColumnModeConfigProps) => {
    const {columns} = layerConfig;
    const activeModeKey = getActiveMode(supportedColumnModes || [], layerConfig.columnMode)?.key;
    const isStoredModeActive = !activeModeKey || activeModeKey === layerConfig.columnMode;

    // A layer type switch can leave a mode the new type does not support. Store the mode on screen
    // with the first change, otherwise the layer never reads the columns the user picks for it.
    const updateLayerConfig = useCallback(
      (config: Partial<LayerBaseConfig>) =>
        onUpdateLayerConfig(isStoredModeActive ? config : {columnMode: activeModeKey, ...config}),
      [onUpdateLayerConfig, isStoredModeActive, activeModeKey]
    );

    const selectColumnMode = useCallback(
      ({key: columnMode}) => {
        updateLayerConfig({columnMode});
      },
      [updateLayerConfig]
    );

    const selectColumns = useCallback(
      (config: {columns: LayerColumns; columnMode?: string}) => updateLayerConfig(config),
      [updateLayerConfig]
    );

    const renderColumnConfig = useCallback(
      (
        {
          columns: cols,
          columnGroups
        }: {key: string; label: string; columns: any; columnGroups?: any},
        isSelected: boolean
      ) => (
        <LayerColumnConfig
          columnPairs={layer.columnPairs}
          columns={cols}
          assignColumnPairs={layer.assignColumnPairs.bind(layer)}
          assignColumn={layer.assignColumn.bind(layer)}
          columnLabels={layer.columnLabels}
          columnGroups={columnGroups}
          fields={fields}
          fieldPairs={fieldPairs}
          updateLayerConfig={updateLayerConfig}
          isActive={isSelected}
        />
      ),
      [layer, updateLayerConfig, fieldPairs, fields]
    );

    const getHelpHandler = useCallback(
      ({key: columnMode}) => {
        const modal = layer.layerInfoModal?.[columnMode];
        if (modal) {
          return () => openModal(modal);
        }
        return null;
      },
      [layer, openModal]
    );

    return (
      <ColumnModeConfig
        // The columns being chosen by hand belong to one layer and dataset.
        key={`${id}-${layerConfig.dataId}`}
        id={id}
        supportedColumnModes={supportedColumnModes}
        selectedColumnMode={layerConfig.columnMode}
        columns={columns}
        fields={fields}
        fieldPairs={fieldPairs}
        selectColumnMode={selectColumnMode}
        selectColumns={selectColumns}
        renderColumnConfig={renderColumnConfig}
        getHelpHandler={getHelpHandler}
      />
    );
  };

  return LayerColumnModeConfig;
}

export default LayerColumnModeConfigFactory;
