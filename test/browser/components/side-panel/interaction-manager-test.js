// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {act} from 'react';
import test from 'tape';
import sinon from 'sinon';
import {mount} from 'enzyme';
import {ThemeProvider} from 'styled-components';
import {fireEvent, render, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {InteractionManagerFactory, appInjector} from '@kepler.gl/components';
import {defaultInteractionConfig, getZoomOpacityAnnotationTargetId} from '@kepler.gl/reducers';
import {theme} from '@kepler.gl/styles';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';
import {IntlWrapper, mountWithTheme} from 'test/helpers/component-utils';

const InteractionManager = appInjector.get(InteractionManagerFactory);

global.ResizeObserver = class ResizeObserver {
  observe() {}
  disconnect() {}
};

const panelMetadata = {id: 'interaction', label: 'sidebar.panels.interaction'};

test('Components -> InteractionManager panels follow application config independently', t => {
  const {enableAdditionalAttributions, enableCameraBookmarks, enableCameraTour} =
    getApplicationConfig();
  const originalFlags = {enableAdditionalAttributions, enableCameraBookmarks, enableCameraTour};
  try {
    for (const flags of [
      {},
      {enableAdditionalAttributions: false},
      {enableCameraBookmarks: false},
      {enableCameraTour: false},
      {enableCameraBookmarks: false, enableCameraTour: false},
      {enableCameraBookmarks: true, enableCameraTour: true}
    ]) {
      initApplicationConfig({...originalFlags, ...flags});
      const rendered = render(
        <ThemeProvider theme={theme}>
          <IntlWrapper>
            <InteractionManager
              interactionConfig={{}}
              datasets={{}}
              panelMetadata={panelMetadata}
              cameraBookmarksEnabled={true}
              cameraTourEnabled={true}
              visStateActions={{
                interactionConfigChange: () => {},
                setColumnDisplayFormat: () => {}
              }}
            />
          </IntlWrapper>
        </ThemeProvider>
      );
      try {
        const panel = within(rendered.container);
        t.equal(
          Boolean(panel.queryByRole('button', {name: 'Additional attribution'})),
          flags.enableAdditionalAttributions !== false,
          `attribution editor visibility for ${JSON.stringify(flags)}`
        );
        t.equal(
          Boolean(panel.queryByRole('button', {name: 'Bookmarks'})),
          flags.enableCameraBookmarks !== false,
          `bookmark panel visibility for ${JSON.stringify(flags)}`
        );
        t.equal(
          Boolean(panel.queryByRole('button', {name: 'Camera animation'})),
          flags.enableCameraTour !== false,
          `animation panel visibility for ${JSON.stringify(flags)}`
        );
      } finally {
        rendered.unmount();
        rendered.container.remove();
      }
    }
  } finally {
    initApplicationConfig(originalFlags);
  }
  t.end();
});

test('Components -> InteractionManager authors credits at the end of the panel', async t => {
  function Editor() {
    const [credits, setCredits] = React.useState([]);
    return (
      <InteractionManager
        interactionConfig={defaultInteractionConfig}
        datasets={{}}
        panelMetadata={panelMetadata}
        mapInfoShow={false}
        additionalAttributions={credits}
        visStateActions={{setAdditionalAttributions: setCredits}}
      />
    );
  }
  const rendered = render(
    <ThemeProvider theme={theme}>
      <IntlWrapper>
        <Editor />
      </IntlWrapper>
    </ThemeProvider>
  );
  try {
    const panel = within(rendered.container);
    const button = name => panel.getByRole('button', {name});
    const attribution = button('Additional attribution');
    const mapInfo = panel.getByText('Map info');
    const lastSection = rendered.container.firstElementChild.lastElementChild;
    t.ok(
      panel.getByText('Brush').compareDocumentPosition(attribution) &
        window.Node.DOCUMENT_POSITION_FOLLOWING,
      'Brush is above the attribution editor'
    );
    t.ok(
      button('Camera animation').compareDocumentPosition(mapInfo) &
        window.Node.DOCUMENT_POSITION_FOLLOWING,
      'Map info follows Camera animation'
    );
    t.ok(lastSection.contains(attribution), 'Additional attribution is the last section');
    t.ok(
      lastSection.previousElementSibling.contains(mapInfo),
      'Map info is directly above Additional attribution'
    );
    const user = userEvent.setup();
    attribution.focus();
    await user.keyboard('{Enter}');
    t.equal(attribution.getAttribute('aria-expanded'), 'true', 'keyboard opens the editor');
    t.ok(button('Add attribution').disabled, 'requires a label');
    fireEvent.change(panel.getByLabelText('Credit label'), {target: {value: 'County survey'}});
    const detailsInput = () => panel.getByLabelText('URL or extra info (optional)');
    fireEvent.change(detailsInput(), {target: {value: 'county.example:8443/records'}});
    detailsInput().focus();
    await user.keyboard('{Enter}');
    t.ok(
      panel.getByText('https://county.example:8443/records'),
      'Enter saves a bare host and port with HTTPS'
    );
    button('Edit County survey').focus();
    await user.keyboard('{Enter}');
    fireEvent.change(panel.getByLabelText('Credit label'), {target: {value: 'County records'}});
    fireEvent.change(detailsInput(), {target: {value: 'http://county.example/'}});
    detailsInput().focus();
    await user.keyboard('{Enter}');
    t.ok(panel.getByText('http://county.example/'), 'Enter preserves an explicit HTTP URL');
    fireEvent.change(panel.getByLabelText('Credit label'), {target: {value: 'City archives'}});
    fireEvent.click(button('Add attribution'));
    t.ok(panel.getByText('City archives'), 'a label-only credit can still be saved');
    const note = 'Data collected by county volunteers.';
    fireEvent.change(panel.getByLabelText('Credit label'), {target: {value: 'Volunteers'}});
    fireEvent.change(detailsInput(), {target: {value: note}});
    detailsInput().focus();
    await user.keyboard('{Enter}');
    t.ok(panel.getByText(note), 'Enter saves plain-text credit details');
    fireEvent.click(button('Edit Volunteers'));
    t.equal(detailsInput().value, note, 'plain-text details can be edited');
    fireEvent.click(button('Cancel'));
    fireEvent.click(button('Remove County records'));
    t.notOk(panel.queryByText('County records'), 'removes the credit');
  } finally {
    rendered.unmount();
  }
  t.end();
});

function expandLegend(wrapper) {
  wrapper.find('.interaction-legend__header').hostNodes().at(0).simulate('click');
  wrapper.update();
}

function expandZoomOpacity(wrapper) {
  wrapper.find('.interaction-zoom-opacity__header').hostNodes().at(0).simulate('click');
  wrapper.update();
}

test('Components -> InteractionManager fade on zoom includes individual annotations', t => {
  const interactionConfigChange = sinon.spy();
  const layer = {id: 'layer-1', config: {label: 'Quakes'}};
  const annotations = [
    {id: 'annotation-1', label: 'First annotation with a name long enough to be clipped'},
    {id: 'annotation-2', label: 'Second note'}
  ];
  const firstTargetId = getZoomOpacityAnnotationTargetId(annotations[0].id);
  const secondTargetId = getZoomOpacityAnnotationTargetId(annotations[1].id);
  const wrapper = mountWithTheme(
    <IntlWrapper>
      <InteractionManager
        interactionConfig={{
          zoomOpacity: {
            id: 'zoomOpacity',
            label: 'interactions.fadeOnZoom',
            enabled: true,
            config: {
              controllers: [
                {
                  id: 'controller-1',
                  layerIds: [firstTargetId],
                  stops: {appear: 1, full: 3, fade: 8, gone: 12}
                }
              ]
            }
          }
        }}
        datasets={{}}
        panelMetadata={panelMetadata}
        layers={[layer]}
        annotations={annotations}
        mapState={{zoom: 4}}
        visStateActions={{
          interactionConfigChange,
          setColumnDisplayFormat: () => {}
        }}
      />
    </IntlWrapper>
  );

  expandZoomOpacity(wrapper);

  const itemSelectors = wrapper.find('ItemSelector');
  let selector = itemSelectors.at(0);
  for (let index = 0; index < itemSelectors.length; index++) {
    const candidate = itemSelectors.at(index);
    if (Array.isArray(candidate.prop('options'))) {
      selector = candidate;
      break;
    }
  }
  const options = selector.prop('options');
  const firstAnnotation = options.find(option => option.id === firstTargetId);
  const secondAnnotation = options.find(option => option.id === secondTargetId);
  t.ok(firstAnnotation, 'lists the first annotation with the layer targets');
  t.ok(secondAnnotation, 'lists the second annotation with the layer targets');
  t.equal(
    firstAnnotation.label,
    annotations[0].label,
    'keeps the first annotation name available for search'
  );
  t.equal(secondAnnotation.label, 'Second note', 'uses the second annotation name');
  t.ok(
    wrapper.find('svg.zoom-opacity-target__annotation-icon').hostNodes().exists(),
    'distinguishes the selected annotation with the annotation SVG icon'
  );
  t.equal(
    wrapper.find('.zoom-opacity-target__name').text(),
    annotations[0].label,
    'renders the selected annotation name in the clipped label'
  );

  const TargetListItem = selector.prop('DropDownLineItemRenderComponent');
  const annotationRow = mountWithTheme(
    <TargetListItem
      value={firstAnnotation}
      displayOption={option => option.label}
      disabled={false}
      light={false}
    />
  );
  const annotationRowStyle = window.getComputedStyle(
    annotationRow.find('.list__item__anchor').hostNodes().getDOMNode()
  );
  t.equal(annotationRowStyle.display, 'flex', 'keeps the annotation option on one row');
  t.equal(annotationRowStyle.whiteSpace, 'nowrap', 'prevents the annotation row from wrapping');

  selector.prop('onChange')([layer, firstAnnotation, secondAnnotation]);
  t.deepEqual(
    interactionConfigChange.args[0][0].config.controllers[0].layerIds,
    ['layer-1', firstTargetId, secondTargetId],
    'stores individual annotations alongside selected layer ids'
  );
  t.end();
});

test('Components -> InteractionManager legend section', t => {
  const layerConfigChange = sinon.spy();
  const updateLayerGroup = sinon.spy();
  const interactionConfigChange = sinon.spy();
  const toggleMapControl = sinon.spy();
  const excludedLayer = {
    id: 'layer-1',
    config: {label: 'Quakes', isIncludedInLegend: false, hidden: false}
  };
  const includedLayer = {
    id: 'layer-2',
    config: {label: 'Cities', hidden: false}
  };
  const layerOrder = [
    {
      id: 'group-1',
      label: 'New group',
      isVisible: true,
      isIncludedInLegend: false,
      layerOrder: ['layer-1']
    },
    'layer-2'
  ];

  const container = document.createElement('div');
  document.body.appendChild(container);
  const wrapper = mount(
    <ThemeProvider theme={theme}>
      <IntlWrapper>
        <InteractionManager
          interactionConfig={{
            legend: {
              id: 'legend',
              label: 'interactions.legend',
              enabled: true,
              config: {hideInvisibleLayers: false}
            }
          }}
          datasets={{}}
          panelMetadata={panelMetadata}
          layers={[excludedLayer, includedLayer]}
          layerOrder={layerOrder}
          mapLegendActive={true}
          uiStateActions={{toggleMapControl}}
          visStateActions={{
            interactionConfigChange,
            setColumnDisplayFormat: () => {},
            layerConfigChange,
            updateLayerGroup
          }}
        />
      </IntlWrapper>
    </ThemeProvider>,
    {attachTo: container}
  );

  t.ok(wrapper.find('.interaction-legend').hostNodes().length >= 1, 'renders legend section');
  t.equal(
    wrapper.find('input#legend-toggle').at(0).prop('checked'),
    true,
    'legend header switch is on when enabled'
  );
  t.equal(
    wrapper.find('.interaction-legend__content').hostNodes().length,
    0,
    'legend settings stay collapsed until opened'
  );

  expandLegend(wrapper);

  const text = wrapper.text();
  t.ok(text.includes('All Layers'), 'renders the All Layers heading');
  t.ok(
    wrapper.find('.interaction-legend .side-panel-divider').hostNodes().length >= 1,
    'renders a separator before the layer list'
  );
  t.ok(text.includes('Quakes'), 'lists an excluded layer so it can be restored');
  t.ok(text.includes('New group'), 'lists an excluded group so it can be restored');
  t.ok(text.includes('Cities'), 'lists an included layer');

  act(() => {
    wrapper
      .find('[data-testid="interaction-legend-row-layer-1"] label.kg-checkbox__label')
      .at(0)
      .getDOMNode()
      .click();
  });
  t.equal(layerConfigChange.callCount, 1, 'toggling a layer updates layer config');
  t.equal(layerConfigChange.args[0][0].id, 'layer-1');
  t.deepEqual(layerConfigChange.args[0][1], {isIncludedInLegend: true});

  act(() => {
    wrapper
      .find('[data-testid="interaction-legend-row-group-1"] label.kg-checkbox__label')
      .at(0)
      .getDOMNode()
      .click();
  });
  t.equal(updateLayerGroup.callCount, 1, 'toggling a group updates the group');
  t.deepEqual(updateLayerGroup.args[0][0], {
    id: 'group-1',
    options: {isIncludedInLegend: true}
  });

  act(() => {
    wrapper
      .find('[data-testid="interaction-legend-row-layer-2"] label.kg-checkbox__label')
      .at(0)
      .getDOMNode()
      .click();
  });
  t.deepEqual(layerConfigChange.args[1][1], {isIncludedInLegend: false});

  t.equal(
    wrapper.find('input#legend-hide-invisible').at(0).prop('checked'),
    false,
    'hide hidden layers starts off'
  );
  act(() => {
    wrapper
      .find('.interaction-legend__hide-invisible label.kg-checkbox__label')
      .at(0)
      .getDOMNode()
      .click();
  });
  t.equal(
    interactionConfigChange.callCount,
    1,
    'toggling hide hidden layers updates interaction config'
  );
  t.equal(interactionConfigChange.args[0][0].id, 'legend');
  t.deepEqual(interactionConfigChange.args[0][0].config, {hideInvisibleLayers: true});

  t.ok(
    wrapper.find('input#legend-fade-other-layers').at(0).prop('disabled'),
    'cross-layer fading requires range highlighting'
  );
  wrapper.find('input#legend-highlight-ranges').at(0).simulate('change');
  t.deepEqual(interactionConfigChange.lastCall.args[0].config, {
    hideInvisibleLayers: false,
    highlightRanges: true
  });

  wrapper.find('input#legend-toggle').at(0).simulate('change');
  t.equal(
    interactionConfigChange.callCount,
    3,
    'toggling the legend header switch updates interaction config'
  );
  t.equal(interactionConfigChange.lastCall.args[0].enabled, false);
  // Turning off while the map legend is open should close it.
  t.equal(toggleMapControl.callCount, 1, 'disabling Interactions legend closes the map legend');
  t.deepEqual(toggleMapControl.args[0], ['mapLegend', 0]);
  t.ok(
    wrapper.find('.interaction-legend__content').hostNodes().length >= 1,
    'disabling the feature keeps the settings section open'
  );

  act(() => wrapper.unmount());
  container.remove();
  t.end();
});

test('Components -> InteractionManager legend section default off', t => {
  const wrapper = mountWithTheme(
    <IntlWrapper>
      <InteractionManager
        interactionConfig={defaultInteractionConfig}
        datasets={{}}
        panelMetadata={panelMetadata}
        layers={[{id: 'layer-1', config: {label: 'Quakes', hidden: false}}]}
        visStateActions={{
          interactionConfigChange: () => {},
          setColumnDisplayFormat: () => {},
          layerConfigChange: () => {},
          updateLayerGroup: () => {}
        }}
      />
    </IntlWrapper>
  );

  t.equal(
    wrapper.find('input#legend-toggle').at(0).prop('checked'),
    false,
    'legend header switch starts off by default'
  );
  t.equal(
    wrapper.find('.interaction-legend__content').hostNodes().length,
    0,
    'hides legend settings by default'
  );
  t.end();
});

test('Components -> InteractionManager legend switch syncs map control', t => {
  const interactionConfigChange = sinon.spy();
  const toggleMapControl = sinon.spy();

  const wrapper = mountWithTheme(
    <IntlWrapper>
      <InteractionManager
        interactionConfig={{
          legend: {
            id: 'legend',
            label: 'interactions.legend',
            enabled: false,
            config: {hideInvisibleLayers: false}
          }
        }}
        datasets={{}}
        panelMetadata={panelMetadata}
        layers={[{id: 'layer-1', config: {label: 'Quakes', hidden: false}}]}
        mapLegendActive={false}
        uiStateActions={{toggleMapControl}}
        visStateActions={{
          interactionConfigChange,
          setColumnDisplayFormat: () => {},
          layerConfigChange: () => {},
          updateLayerGroup: () => {}
        }}
      />
    </IntlWrapper>
  );

  wrapper.find('input#legend-toggle').at(0).simulate('change');
  t.equal(interactionConfigChange.args[0][0].enabled, true);
  t.equal(toggleMapControl.callCount, 1, 'enabling Interactions legend opens the map legend');
  t.deepEqual(toggleMapControl.args[0], ['mapLegend', 0]);
  t.equal(
    wrapper.find('.interaction-legend__content').hostNodes().length,
    0,
    'enabling the feature does not open settings by itself'
  );

  t.end();
});

test('Components -> InteractionManager legend settings expand independently', t => {
  const {enableLegendHighlight} = getApplicationConfig();
  t.teardown(() => initApplicationConfig({enableLegendHighlight}));
  initApplicationConfig({enableLegendHighlight: false});
  const wrapper = mountWithTheme(
    <IntlWrapper>
      <InteractionManager
        interactionConfig={{
          legend: {
            id: 'legend',
            label: 'interactions.legend',
            enabled: false,
            config: {hideInvisibleLayers: false}
          }
        }}
        datasets={{}}
        panelMetadata={panelMetadata}
        layers={[{id: 'layer-1', config: {label: 'Quakes', hidden: false}}]}
        visStateActions={{
          interactionConfigChange: () => {},
          setColumnDisplayFormat: () => {},
          layerConfigChange: () => {},
          updateLayerGroup: () => {}
        }}
      />
    </IntlWrapper>
  );

  t.equal(
    wrapper.find('input#legend-toggle').at(0).prop('checked'),
    false,
    'legend header switch is off'
  );
  t.equal(
    wrapper.find('.interaction-legend__content').hostNodes().length,
    0,
    'settings start collapsed'
  );

  expandLegend(wrapper);
  t.ok(
    wrapper.find('input#legend-hide-invisible').exists(),
    'ordinary legend settings are available'
  );
  t.notOk(wrapper.find('input#legend-highlight-ranges').exists(), 'hides range highlighting');
  t.notOk(wrapper.find('input#legend-fade-other-layers').exists(), 'hides cross-layer fading');

  t.ok(
    wrapper.find('.interaction-legend__content').hostNodes().length >= 1,
    'settings can open while the feature switch is off'
  );
  t.ok(wrapper.text().includes('Quakes'), 'lists layers while the feature is disabled');

  t.end();
});

test('Components -> InteractionManager map info section', t => {
  const setMapInfo = sinon.spy();
  const setMapControlVisibility = sinon.spy();
  const toggleMapControl = sinon.spy();

  const wrapper = mountWithTheme(
    <IntlWrapper>
      <InteractionManager
        interactionConfig={defaultInteractionConfig}
        datasets={{}}
        panelMetadata={panelMetadata}
        mapInfo={{title: undefined, description: undefined}}
        mapInfoShow={true}
        mapInfoActive={true}
        uiStateActions={{setMapControlVisibility, toggleMapControl}}
        visStateActions={{
          interactionConfigChange: () => {},
          setColumnDisplayFormat: () => {},
          setMapInfo,
          layerConfigChange: () => {},
          updateLayerGroup: () => {}
        }}
      />
    </IntlWrapper>
  );

  t.ok(wrapper.find('.interaction-map-info').hostNodes().length >= 1, 'renders map info section');
  t.equal(
    wrapper.find('input#map-info-toggle').at(0).prop('checked'),
    true,
    'map info switch starts on'
  );
  t.equal(
    wrapper.find('.interaction-map-info__content').hostNodes().length,
    0,
    'name and description stay collapsed until opened'
  );

  wrapper.find('.interaction-map-info__header').hostNodes().at(0).simulate('click');
  wrapper.update();

  t.ok(
    wrapper.find('.interaction-map-info__content').hostNodes().length >= 1,
    'opening settings shows name and description'
  );
  t.equal(wrapper.find('input#interaction-map-name').at(0).prop('value'), '', 'name starts unset');
  t.equal(
    wrapper.find('textarea#interaction-map-description').at(0).prop('value'),
    '',
    'description starts unset'
  );
  t.equal(
    wrapper.find('textarea#interaction-map-description').at(0).prop('rows'),
    2,
    'description is a two-line text area'
  );

  wrapper
    .find('input#interaction-map-name')
    .at(0)
    .simulate('change', {target: {value: 'Harbor'}});
  t.deepEqual(setMapInfo.args[0][0], {title: 'Harbor'}, 'editing the name updates map info');

  wrapper.find('input#map-info-toggle').at(0).simulate('change');
  t.deepEqual(
    setMapControlVisibility.args[0],
    ['mapInfo', false],
    'turning the switch off hides the on-map card'
  );
  t.equal(toggleMapControl.callCount, 0, 'hiding the card does not collapse it');

  t.end();
});

test('Components -> InteractionManager map info section can be disabled', t => {
  initApplicationConfig({enableMapInfo: false});
  const wrapper = mountWithTheme(
    <IntlWrapper>
      <InteractionManager
        interactionConfig={defaultInteractionConfig}
        datasets={{}}
        panelMetadata={panelMetadata}
        mapInfo={{title: 'Harbor', description: 'Ferry routes'}}
        mapInfoShow={true}
        visStateActions={{
          interactionConfigChange: () => {},
          setColumnDisplayFormat: () => {},
          setMapInfo: () => {},
          layerConfigChange: () => {},
          updateLayerGroup: () => {}
        }}
      />
    </IntlWrapper>
  );

  t.equal(
    wrapper.find('.interaction-map-info').hostNodes().length,
    0,
    'hides the map info section when enableMapInfo is false'
  );

  initApplicationConfig({enableMapInfo: true});
  t.end();
});
