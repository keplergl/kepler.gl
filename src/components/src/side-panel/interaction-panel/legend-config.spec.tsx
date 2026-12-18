// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen} from '@testing-library/react';
import {VisStateActions, UIStateActions} from '@kepler.gl/actions';
import {Layer} from '@kepler.gl/layers';
import {InteractionConfig, LayerOrder, LayerOrderGroup} from '@kepler.gl/types';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

import PanelHeaderActionFactory from '../panel-header-action';
import LegendConfigFactory from './legend-config';

const LegendConfig = LegendConfigFactory(PanelHeaderActionFactory());

const HIDDEN_BY_GROUP = 'Hidden because a group is excluded from the legend';

function makeLayer(id: string, config: Partial<Layer['config']> = {}): Layer {
  return {id, config: {label: id, hidden: false, ...config}} as unknown as Layer;
}

function makeGroup(
  id: string,
  layerOrder: LayerOrder,
  isIncludedInLegend = true
): LayerOrderGroup {
  return {id, label: `Group ${id}`, isVisible: true, layerOrder, isIncludedInLegend};
}

function makeLegendConfig(
  enabled: boolean,
  config: Partial<InteractionConfig['legend']['config']> = {}
): InteractionConfig['legend'] {
  return {
    id: 'legend',
    label: 'interactions.legend',
    enabled,
    config: {hideInvisibleLayers: false, ...config}
  };
}

function makeActions() {
  return {
    visStateActions: {
      layerConfigChange: jest.fn(),
      updateLayerGroup: jest.fn(),
      interactionConfigChange: jest.fn()
    } as unknown as typeof VisStateActions,
    uiStateActions: {toggleMapControl: jest.fn()} as unknown as typeof UIStateActions
  };
}

type RenderProps = Partial<React.ComponentProps<typeof LegendConfig>>;

function renderLegendConfig(props: RenderProps = {}, {open = true} = {}) {
  const actions = makeActions();
  const view = renderWithTheme(
    <IntlWrapper>
      <LegendConfig layers={[]} {...actions} {...props} />
    </IntlWrapper>
  );
  if (open) {
    fireEvent.click(view.container.querySelector('.interaction-legend__header') as Element);
  }
  return {...view, ...actions};
}

function getEnableSwitch(container: HTMLElement) {
  return container.querySelector('#legend-toggle') as HTMLInputElement;
}

describe('LegendConfig', () => {
  const originalHighlight = getApplicationConfig().enableLegendHighlight;

  afterEach(() => {
    initApplicationConfig({enableLegendHighlight: originalHighlight});
  });

  describe('enable switch', () => {
    test('treats a missing legend config as disabled and enables it with the map legend', () => {
      const {container, visStateActions, uiStateActions} = renderLegendConfig(
        {mapLegendActive: false},
        {open: false}
      );

      const toggle = getEnableSwitch(container);
      expect(toggle.checked).toBe(false);
      fireEvent.click(toggle);

      expect(visStateActions.interactionConfigChange).toHaveBeenCalledWith(
        makeLegendConfig(true)
      );
      expect(uiStateActions.toggleMapControl).toHaveBeenCalledWith('mapLegend', 0);
    });

    test('does not toggle the map legend control when it already matches the new state', () => {
      const {container, visStateActions, uiStateActions} = renderLegendConfig(
        {legendConfig: makeLegendConfig(true), mapLegendActive: false},
        {open: false}
      );

      fireEvent.click(getEnableSwitch(container));

      expect(visStateActions.interactionConfigChange).toHaveBeenCalledWith(
        makeLegendConfig(false)
      );
      expect(uiStateActions.toggleMapControl).not.toHaveBeenCalled();
    });

    test('does not open the settings when the switch is clicked', () => {
      const {container} = renderLegendConfig({}, {open: false});

      fireEvent.click(getEnableSwitch(container));

      expect(container.querySelector('.interaction-legend__content')).toBeNull();
    });
  });

  test('shows the layer list only after the header is clicked', () => {
    const {container} = renderLegendConfig({layers: [makeLayer('a')]}, {open: false});
    expect(screen.queryByRole('checkbox', {name: 'a'})).toBeNull();

    fireEvent.click(container.querySelector('.interaction-legend__header') as Element);
    expect(screen.getByRole('checkbox', {name: 'a'})).toBeTruthy();
  });

  test('shows the empty state when there are no visible layers', () => {
    renderLegendConfig({layers: [makeLayer('hidden', {hidden: true})]});

    expect(screen.getByText('Add a layer to choose what appears in the legend.')).toBeTruthy();
  });

  describe('without a layer order', () => {
    test('lists visible layers, falling back to the layer id for an empty label', () => {
      renderLegendConfig({
        layers: [
          makeLayer('a', {label: 'Points'}),
          makeLayer('b', {label: ''}),
          makeLayer('c', {hidden: true})
        ]
      });

      expect(screen.getByRole('checkbox', {name: 'Points'})).toBeTruthy();
      expect(screen.getByRole('checkbox', {name: 'b'})).toBeTruthy();
      expect(screen.queryByRole('checkbox', {name: 'c'})).toBeNull();
    });

    test.each([
      [undefined, true, false],
      [true, true, false],
      [false, false, true]
    ])(
      'reflects isIncludedInLegend=%s and flips it on toggle',
      (isIncludedInLegend, expectedChecked, nextIncluded) => {
        const layer = makeLayer('a', {isIncludedInLegend} as Partial<Layer['config']>);
        const {visStateActions} = renderLegendConfig({layers: [layer]});

        const toggle = screen.getByRole('checkbox', {name: 'a'}) as HTMLInputElement;
        expect(toggle.checked).toBe(expectedChecked);
        fireEvent.click(toggle);

        expect(visStateActions.layerConfigChange).toHaveBeenCalledWith(layer, {
          isIncludedInLegend: nextIncluded
        });
      }
    );
  });

  describe('with layer groups', () => {
    test('follows the layer order, nests group members and skips hidden layers', () => {
      const layers = [makeLayer('a'), makeLayer('b'), makeLayer('c', {hidden: true})];
      renderLegendConfig({layers, layerOrder: ['b', makeGroup('g1', ['a', 'c'])]});

      const ids = screen
        .getAllByRole('checkbox')
        .map(input => input.getAttribute('id'))
        .filter(id => id?.startsWith('legend-include-'));
      expect(ids).toEqual([
        'legend-include-b',
        'legend-include-g1',
        'legend-include-a'
      ]);
    });

    test.each([
      [true, false],
      [false, true]
    ])('toggles a group included=%s to %s', (included, nextIncluded) => {
      const {visStateActions} = renderLegendConfig({
        layers: [makeLayer('a')],
        layerOrder: [makeGroup('g1', ['a'], included)]
      });

      fireEvent.click(screen.getByRole('checkbox', {name: 'Group g1'}));

      expect(visStateActions.updateLayerGroup).toHaveBeenCalledWith({
        id: 'g1',
        options: {isIncludedInLegend: nextIncluded}
      });
    });

    test('dims layers and nested groups whose ancestor group is excluded', () => {
      const layers = [makeLayer('a'), makeLayer('b'), makeLayer('c')];
      const inner = makeGroup('inner', ['b']);
      renderLegendConfig({
        layers,
        layerOrder: ['c', makeGroup('outer', ['a', inner], false)]
      });

      expect(screen.getByTestId('interaction-legend-row-outer').getAttribute('title')).toBeNull();
      expect(screen.getByTestId('interaction-legend-row-a').getAttribute('title')).toBe(
        HIDDEN_BY_GROUP
      );
      expect(screen.getByTestId('interaction-legend-row-inner').getAttribute('title')).toBe(
        HIDDEN_BY_GROUP
      );
      expect(screen.getByTestId('interaction-legend-row-b').getAttribute('title')).toBe(
        HIDDEN_BY_GROUP
      );
      expect(screen.getByTestId('interaction-legend-row-c').getAttribute('title')).toBeNull();
    });
  });

  describe('legend options', () => {
    test('toggles hiding of invisible layers and keeps the rest of the config', () => {
      const legendConfig = makeLegendConfig(true, {hideInvisibleLayers: true, highlightRanges: true});
      const {visStateActions} = renderLegendConfig({legendConfig});

      const toggle = screen.getByRole('checkbox', {
        name: 'Hide hidden layers in legend'
      }) as HTMLInputElement;
      expect(toggle.checked).toBe(true);
      fireEvent.click(toggle);

      expect(visStateActions.interactionConfigChange).toHaveBeenCalledWith({
        ...legendConfig,
        config: {hideInvisibleLayers: false, highlightRanges: true}
      });
    });

    test('allows fading other layers only while range highlighting is on', () => {
      initApplicationConfig({enableLegendHighlight: true});
      const {visStateActions} = renderLegendConfig({legendConfig: makeLegendConfig(true)});

      const fade = screen.getByRole('checkbox', {name: 'Also fade other layers'});
      expect((fade as HTMLInputElement).disabled).toBe(true);

      fireEvent.click(screen.getByRole('checkbox', {name: 'Highlight selected range'}));
      expect(visStateActions.interactionConfigChange).toHaveBeenCalledWith(
        makeLegendConfig(true, {highlightRanges: true})
      );
    });

    test('enables the fade option when range highlighting is on', () => {
      initApplicationConfig({enableLegendHighlight: true});
      const legendConfig = makeLegendConfig(true, {highlightRanges: true});
      const {visStateActions} = renderLegendConfig({legendConfig});

      const fade = screen.getByRole('checkbox', {name: 'Also fade other layers'});
      expect((fade as HTMLInputElement).disabled).toBe(false);
      fireEvent.click(fade);

      expect(visStateActions.interactionConfigChange).toHaveBeenCalledWith(
        makeLegendConfig(true, {highlightRanges: true, fadeOtherLayers: true})
      );
    });

    test('hides the highlight options when legend highlighting is disabled', () => {
      initApplicationConfig({enableLegendHighlight: false});
      renderLegendConfig({legendConfig: makeLegendConfig(true)});

      expect(screen.queryByRole('checkbox', {name: 'Highlight selected range'})).toBeNull();
      expect(screen.queryByRole('checkbox', {name: 'Also fade other layers'})).toBeNull();
    });
  });
});
