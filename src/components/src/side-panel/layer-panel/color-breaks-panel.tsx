// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {toArray} from '@kepler.gl/common-utils';
import {SCALE_TYPES} from '@kepler.gl/constants';
import {KeplerTable} from '@kepler.gl/table';
import {Bin, ColorMap, ColorRange, ColorUI, Field} from '@kepler.gl/types';
import {
  ColorBreak,
  ColorBreakOrdinal,
  colorBreaksToColorMap,
  colorMapToColorBreaks,
  colorMapToCategoricalColorBreaks,
  isNumericColorBreaks as notOrdinalColorBreaks
} from '@kepler.gl/utils';
import React, {useCallback, useMemo, useEffect} from 'react';
import styled from 'styled-components';
import ColumnStatsChartFactory from '../../common/column-stats-chart';
import {Edit} from '../../common/icons';
import {Button} from '../../common/styled-components';
import CustomPaletteFactory, {
  ColorPaletteItem,
  ColorSwatch,
  EditableColorRange,
  CategoricalSelector,
  SetColorUIFunc,
  RefreshAdditionalColorPaletteGroupsFunc
} from './custom-palette';

const StyledColorBreaksPanel = styled.div.attrs({
  className: 'styled-color-breaks-panel'
})`
  margin-bottom: 10px;
`;

const StyledColorBreaksDisplay = styled.div.attrs({
  className: 'styled-color-breaks-display'
})`
  padding: 8px 12px 0 12px;
`;

const ColorBreaksPanelWrapper = styled.div``;

type EditButtonProps = {onClickEdit: () => void};

export const EditButton: React.FC<EditButtonProps> = ({onClickEdit}) => (
  <Button className="editp__button" link onClick={onClickEdit}>
    <Edit height="16px" />
    Edit
  </Button>
);

export type ColorBreaksDisplayProps = {
  currentBreaks?: ColorBreak[] | ColorBreakOrdinal[] | null;
  onEdit: (() => void) | null;
};

export const ColorBreaksDisplay: React.FC<ColorBreaksDisplayProps> = ({currentBreaks, onEdit}) => {
  if (!notOrdinalColorBreaks(currentBreaks)) {
    // don't display color breaks for ordinal breaks, user can change it in custom breaks
    return null;
  }
  return (
    <StyledColorBreaksDisplay>
      {onEdit ? <EditButton onClickEdit={onEdit} /> : null}
      {currentBreaks.map((item, index) => (
        <ColorPaletteItem className="disabled" key={index}>
          <div className="custom-palette-input__left">
            <ColorSwatch color={item.data} />
            <EditableColorRange
              item={item}
              isLast={index === currentBreaks.length - 1}
              index={index}
              editable={false}
            />
          </div>
        </ColorPaletteItem>
      ))}
    </StyledColorBreaksDisplay>
  );
};

export type CategoricalColorDisplayProps = {
  colorMap?: ColorMap;
  onEdit: (() => void) | null;
};

export const CategoricalColorDisplay: React.FC<CategoricalColorDisplayProps> = ({
  colorMap,
  onEdit
}: CategoricalColorDisplayProps) => {
  return (
    <StyledColorBreaksDisplay>
      {onEdit ? <EditButton onClickEdit={onEdit} /> : null}
      {colorMap?.map((cm, index) => (
        <ColorPaletteItem className="disabled" key={index}>
          <div className="custom-palette-input__left">
            <ColorSwatch color={cm[1]} />
            <CategoricalSelector
              index={index}
              selectedValues={toArray(cm[0])}
              allValues={[]}
              editable={false}
            />
          </div>
        </ColorPaletteItem>
      ))}
    </StyledColorBreaksDisplay>
  );
};

export type ColorBreaksPanelProps = {
  colorBreaks: ColorBreak[] | ColorBreakOrdinal[] | null;
  colorUIConfig: ColorUI;
  range?: ColorRange;
  /** Scale of the channel. A recolored range keeps its breaks but takes the preset's type. */
  scaleType?: string;
  refreshAdditionalColorPaletteGroups?: RefreshAdditionalColorPaletteGroupsFunc;
  dataset: KeplerTable | undefined;
  colorField: Field;
  isCustomBreaks: boolean;
  /** Shows the breaks and available histogram without editing controls. */
  readOnly?: boolean;
  allBins?: Bin[];
  filteredBins?: Bin[];
  isFiltered?: boolean;
  histogramDomain?: number[];
  ordinalDomain: number[] | string[];
  setColorUI: SetColorUIFunc;
  onScaleChange: (v: string, visConfg?: Record<string, any>) => void;
  onApply: (e: React.MouseEvent) => void;
  onCancel: () => void;
};

ColorBreaksPanelFactory.deps = [CustomPaletteFactory, ColumnStatsChartFactory];

function ColorBreaksPanelFactory(
  CustomPalette: ReturnType<typeof CustomPaletteFactory>,
  ColumnStatsChart: ReturnType<typeof ColumnStatsChartFactory>
): React.FC<ColorBreaksPanelProps> {
  // eslint-disable-next-line complexity
  const ColorBreaksPanel: React.FC<ColorBreaksPanelProps> = ({
    colorBreaks,
    colorUIConfig,
    range,
    scaleType,
    refreshAdditionalColorPaletteGroups,
    dataset,
    colorField,
    isCustomBreaks,
    readOnly = false,
    allBins,
    filteredBins,
    isFiltered = false,
    histogramDomain,
    ordinalDomain,
    setColorUI,
    onScaleChange,
    onApply,
    onCancel
  }) => {
    const {customPalette, showSketcher, colorRangeConfig} = colorUIConfig;
    const isEditingCustomBreaks = !readOnly && Boolean(colorRangeConfig.customBreaks);

    // Once the editor is closed, the active range is the source of truth.
    // The temporary customPalette may be empty after loading a saved map.
    const activePalette = range ?? customPalette;
    const activeType = isCustomBreaks && scaleType ? scaleType : activePalette.type;
    const currentBreaks = useMemo(() => {
      if (!isEditingCustomBreaks && !(isCustomBreaks && !colorBreaks?.length)) return colorBreaks;
      const {colorMap} = isEditingCustomBreaks ? customPalette : activePalette;
      const type = isEditingCustomBreaks ? customPalette.type : activeType;
      return type === SCALE_TYPES.customOrdinal
        ? colorMapToCategoricalColorBreaks(colorMap)
        : colorMapToColorBreaks(colorMap);
    }, [
      activePalette,
      activeType,
      customPalette,
      isEditingCustomBreaks,
      isCustomBreaks,
      colorBreaks
    ]);

    // Update layers on editing custom breaks
    useEffect(() => {
      const {type} = customPalette || {};
      if (
        isEditingCustomBreaks &&
        (type === SCALE_TYPES.customOrdinal || type === SCALE_TYPES.custom)
      ) {
        onScaleChange(type, customPalette);
      }
    }, [isEditingCustomBreaks, customPalette, onScaleChange]);

    const onClickEditCustomBreaks = useCallback(() => {
      setColorUI({
        colorRangeConfig: {
          customBreaks: true
        },
        ...(range?.colorMap
          ? {
              customPalette: {
                // customPalette is merged into the previous draft, so clear its optional keys
                colorLegends: undefined,
                reversed: undefined,
                ...range,
                category: 'Custom',
                // Confirm applies this type as the channel scale
                type: activeType
              }
            }
          : {})
      });
    }, [setColorUI, range, activeType]);

    const onEdit = !readOnly && isCustomBreaks ? onClickEditCustomBreaks : null;

    const closeEditor = useCallback(() => {
      setColorUI({
        showSketcher: false,
        colorRangeConfig: {
          customBreaks: false
        }
      });
    }, [setColorUI]);
    const onClickCancel = useCallback(() => {
      closeEditor();
      onCancel();
    }, [closeEditor, onCancel]);
    const onApplyCustomPalette = useCallback(
      (event: React.MouseEvent) => {
        closeEditor();
        onApply(event);
      },
      [closeEditor, onApply]
    );

    const onColumnStatsChartChanged = useCallback(
      newColorBreaks => {
        const newColors = newColorBreaks.map(cb => cb.data);
        const newColorMap = colorBreaksToColorMap(newColorBreaks);

        const newCustomPalette = {
          ...customPalette,
          colorMap: newColorMap,
          colors: newColors
        };

        // update custom pallette editor
        if (!isEditingCustomBreaks) {
          setColorUI({
            colorRangeConfig: {
              customBreaks: true
            },
            customPalette: newCustomPalette
          });
        } else {
          setColorUI({customPalette: newCustomPalette});
        }

        // trigger the map to re-render using newCustomPalette
        onScaleChange(SCALE_TYPES.custom, newCustomPalette);
      },
      [setColorUI, customPalette, isEditingCustomBreaks, onScaleChange]
    );

    return (
      <ColorBreaksPanelWrapper>
        {dataset &&
        allBins &&
        allBins.length > 1 &&
        histogramDomain &&
        notOrdinalColorBreaks(currentBreaks) ? (
          <ColumnStatsChart
            colorField={colorField}
            dataset={dataset}
            colorBreaks={currentBreaks}
            allBins={allBins}
            filteredBins={filteredBins ?? allBins}
            isFiltered={isFiltered}
            histogramDomain={histogramDomain}
            onChangedUpdater={readOnly ? undefined : onColumnStatsChartChanged}
          />
        ) : null}
        <StyledColorBreaksPanel>
          {isEditingCustomBreaks ? (
            <CustomPalette
              ordinalDomain={ordinalDomain}
              customPalette={customPalette}
              colorPaletteUI={colorUIConfig}
              selectedColorRange={range}
              refreshAdditionalColorPaletteGroups={refreshAdditionalColorPaletteGroups}
              closeOnApply={false}
              setColorPaletteUI={setColorUI}
              showSketcher={showSketcher}
              onApply={onApplyCustomPalette}
              onCancel={onClickCancel}
            />
          ) : notOrdinalColorBreaks(currentBreaks) ? (
            <ColorBreaksDisplay currentBreaks={currentBreaks} onEdit={onEdit} />
          ) : isCustomBreaks &&
            activeType === SCALE_TYPES.customOrdinal &&
            activePalette.colorMap ? (
            <CategoricalColorDisplay colorMap={activePalette.colorMap} onEdit={onEdit} />
          ) : null}
        </StyledColorBreaksPanel>
      </ColorBreaksPanelWrapper>
    );
  };

  return React.memo(ColorBreaksPanel);
}

export default ColorBreaksPanelFactory;
