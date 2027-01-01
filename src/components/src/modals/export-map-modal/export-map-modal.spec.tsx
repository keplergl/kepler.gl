// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react';

import {
  DatasetType,
  EXPORT_HTML_MAP_DOC,
  EXPORT_HTML_MAP_MODES,
  EXPORT_MAP_FORMATS,
  PMTilesType
} from '@kepler.gl/constants';
import {FILE_CONFLICT_MSG} from '@kepler.gl/cloud-providers';
import {messages} from '@kepler.gl/localization';
import {INITIAL_UI_STATE} from '@kepler.gl/reducers';
import {exportMapToHTML, initApplicationConfig} from '@kepler.gl/utils';
import {IntlProvider} from 'react-intl';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

import {CloudListProvider} from '../../hooks/use-cloud-list-provider';
import ExportHtmlMapFactory from './export-html-map';
import ExportJsonMapFactory from './export-json-map';
import ExportMapModalFactory from './export-map-modal';

const ExportMapModal = ExportMapModalFactory(ExportHtmlMapFactory(), ExportJsonMapFactory());

const defaultProps = {
  appName: 'Acme Maps',
  appWebsite: 'https://maps.acme.test',
  config: {},
  mapInfo: {
    title: 'City map',
    description: 'A city map'
  },
  options: INITIAL_UI_STATE.exportMap,
  onEditUserMapboxAccessToken: jest.fn(),
  onChangeExportMapHTMLMode: jest.fn(),
  onChangeExportMapBranding: jest.fn(),
  onChangeExportIncludeLayerApiKeys: jest.fn(),
  onChangeExportMapFormat: jest.fn(),
  onChangeExportMapFileName: jest.fn(),
  onMapInfoDraft: jest.fn()
};

function renderModal(props = {}) {
  return renderWithTheme(
    <IntlProvider locale="en" messages={messages.en}>
      <ExportMapModal {...defaultProps} {...props} />
    </IntlProvider>
  );
}

function expectCenteredRowLabel(control: HTMLElement) {
  const section = control.closest('.selection')?.parentElement;
  const description = section?.querySelector('.description') as HTMLElement;

  expect(getComputedStyle(description).alignSelf).toBe('center');
  expect(getComputedStyle(description).paddingTop).toBe('0px');
}

function getPortableExportMapRule() {
  return Array.from(document.styleSheets)
    .flatMap(styleSheet => Array.from(styleSheet.cssRules))
    .find(
      rule =>
        rule.cssText.includes('@media (max-width: 768px)') &&
        rule.cssText.includes('.export-map-modal__json-options .viewer')
    )?.cssText;
}

describe('ExportMapModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    initApplicationConfig({enableCustomExportBranding: false});
  });

  afterEach(() => {
    initApplicationConfig({enableCustomExportBranding: false});
  });

  const remoteTiles = {
    type: DatasetType.VECTOR_TILE,
    metadata: {
      size: 256,
      pmtilesType: PMTilesType.MVT,
      tilesetDataUrl: 'https://example.com/places.pmtiles'
    }
  };

  test.each([
    [EXPORT_MAP_FORMATS.JSON, undefined, false],
    [EXPORT_MAP_FORMATS.HTML, EXPORT_HTML_MAP_MODES.READ, true],
    [EXPORT_MAP_FORMATS.HTML, EXPORT_HTML_MAP_MODES.EDIT, false]
  ])(
    'explains how to reconnect local archives for %s export (%s)',
    (format, mode, needsEditMode) => {
      const {getByText} = renderModal({
        options: {format, HTML: {mode}},
        datasets: {
          remoteTiles,
          places: {
            type: DatasetType.VECTOR_TILE,
            metadata: {localPMTilesFile: new File(['tiles'], 'places.pmtiles')}
          }
        }
      });
      const notice = getByText(/Local PMTiles files/i).closest('[role="status"]');
      expect(notice).toBeVisible();
      expect(notice).toHaveTextContent(/Add Data → Upload.*original names/i);
      if (needsEditMode) {
        expect(notice).toHaveTextContent(/View and edit/i);
      } else {
        expect(notice).not.toHaveTextContent(/View and edit/i);
      }
    }
  );

  test('warns when exporting a reopened map whose local raster archive is still missing', () => {
    const {getByText} = renderModal({
      datasets: {
        imagery: {
          type: DatasetType.RASTER_TILE,
          metadata: {pmtilesType: PMTilesType.RASTER, size: 256}
        }
      }
    });
    expect(getByText(/Local PMTiles files/i)).toBeVisible();
  });

  test('omits the archive reminder for regular datasets and remote tilesets', () => {
    const {queryByText} = renderModal({
      datasets: {
        places: {metadata: {size: 256}},
        url: {
          type: DatasetType.EXTERNALLY_HOSTED,
          metadata: {source: 'https://example.com/places.csv'}
        },
        remoteTiles,
        imagery: {
          type: DatasetType.RASTER_TILE,
          metadata: {
            size: 256,
            pmtilesType: PMTilesType.RASTER,
            metadataUrl: 'https://example.com/imagery.pmtiles'
          }
        }
      }
    });
    expect(queryByText(/Local PMTiles files/i)).not.toBeInTheDocument();
  });

  test('keeps map details collapsed and puts the file extension note in a tooltip', () => {
    const {container, getByLabelText, getByRole, queryByLabelText, queryByRole} = renderModal();

    const detailsButton = getByRole('button', {name: 'Map details'});
    expect(detailsButton).toHaveAttribute('aria-expanded', 'false');
    expect(detailsButton).toHaveAttribute('aria-controls', 'export-map-details-content');
    expect(queryByLabelText('Name')).toBeNull();
    expect(queryByLabelText('Description')).toBeNull();
    expect(queryByRole('button', {name: 'Branding'})).toBeNull();

    const fileNameInput = getByLabelText('File name');
    expect(fileNameInput).toBeInTheDocument();
    expectCenteredRowLabel(fileNameInput);
    const fileNameHelp = getByRole('button', {
      name: 'The file type is added automatically.'
    });
    expect(fileNameHelp).toHaveAttribute('aria-describedby', 'export-map-file-name-extension-help');
    expect(document.getElementById('export-map-file-name-extension-help')).toHaveTextContent(
      'The file type is added automatically.'
    );
    expect(fileNameHelp.closest('.description')?.querySelector('.subtitle')).toBeNull();

    const formatHelp = getByRole('button', {name: 'About HTML and JSON formats'});
    expect(formatHelp).toHaveAttribute('aria-describedby', 'export-map-format-help');
    expect(formatHelp.parentElement).toHaveTextContent('Map format');
    expect(document.getElementById('export-map-format-help')).toHaveTextContent(
      'HTML: A standalone interactive map you can open in a browser.'
    );
    expect(document.getElementById('export-map-format-help')).toHaveTextContent(
      'JSON: Map data and configuration you can reopen in kepler.gl.'
    );
    const portableRule = getPortableExportMapRule();
    expect(portableRule).toContain("input[type='text']");
    expect(portableRule).toContain('select');
    expect(portableRule).toContain("[role='status']");
    expect(portableRule).toContain('.export-map-modal__json-options .viewer');
    expect(portableRule).toContain('.export-map-modal__collapsible-section');
    expect(portableRule).toContain('max-width: none');

    fireEvent.click(detailsButton);
    expect(detailsButton).toHaveAttribute('aria-expanded', 'true');
    expect(getByLabelText('Name')).toHaveValue('City map');
    expect(getByLabelText('Description')).toHaveValue('A city map');
    expect(getByRole('region', {name: 'Map details'})).toBeInTheDocument();
    expect(queryByLabelText('Application name')).toBeNull();
    expect(queryByLabelText('Application name color')).toBeNull();
    expect(queryByLabelText('Website')).toBeNull();
    expect(queryByLabelText('Icon URL')).toBeNull();
    expect(queryByRole('group', {name: 'Preview'})).toBeNull();

    fireEvent.change(getByLabelText('Name'), {target: {value: 'Updated map'}});
    expect(defaultProps.onMapInfoDraft).toHaveBeenCalledWith({
      title: 'Updated map',
      description: 'A city map'
    });
    expect(container.querySelector('#export-map-details-content')).toBeInTheDocument();
  });

  test('uses a compact mode dropdown and exposes inherited branding when enabled', () => {
    initApplicationConfig({enableCustomExportBranding: true});
    const {container, getByLabelText, getByRole, queryByLabelText, queryByRole, queryByText} =
      renderModal();

    const formatGroup = getByRole('group', {name: 'Map format'});
    const htmlFormat = within(formatGroup).getByRole('button', {name: 'html'});
    const jsonFormat = within(formatGroup).getByRole('button', {name: 'json'});
    expect(htmlFormat).toHaveAttribute('aria-pressed', 'true');
    expect(jsonFormat).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(jsonFormat);
    expect(defaultProps.onChangeExportMapFormat).toHaveBeenCalledWith(EXPORT_MAP_FORMATS.JSON);

    const includeApiKeys = getByRole('checkbox', {name: 'Include layer API keys'});
    expect(includeApiKeys).not.toBeChecked();
    expectCenteredRowLabel(includeApiKeys);
    fireEvent.click(includeApiKeys);
    expect(defaultProps.onChangeExportIncludeLayerApiKeys).toHaveBeenCalledWith(true);
    const apiKeysHelp = getByRole('button', {name: 'About layer API keys'});
    expect(apiKeysHelp).toHaveAttribute(
      'aria-describedby',
      'export-include-layer-api-keys-html-help'
    );
    expect(document.getElementById('export-include-layer-api-keys-html-help')).toHaveTextContent(
      'When unchecked, access tokens stored on layers are removed from the exported file.'
    );
    expect(apiKeysHelp.closest('.description')?.querySelector('.subtitle')).toBeNull();
    const includeApiKeysLabel = includeApiKeys
      .closest('.kg-checkbox')
      ?.querySelector('label') as HTMLElement;
    expect(getComputedStyle(includeApiKeysLabel).marginBottom).toBe('0px');
    const apiKeysSection = apiKeysHelp.closest('.description')?.parentElement as HTMLElement;
    const formatPanels = apiKeysSection
      .closest('.export-map-modal')
      ?.querySelector('[aria-hidden="false"]')?.parentElement as HTMLElement;
    expect(getComputedStyle(formatPanels).marginTop).toBe('0px');
    expect(getComputedStyle(formatPanels).paddingTop).toBe('0px');
    expect(getComputedStyle(apiKeysSection).marginTop).toBe('0px');
    expect(getComputedStyle(apiKeysSection).marginBottom).toBe('16px');
    expect(getComputedStyle(apiKeysSection.nextElementSibling as Element).marginTop).toBe('16px');

    const tokenInput = getByLabelText('Mapbox access token');
    const tokenNotice = getByRole('status');
    expect(tokenInput).toHaveAttribute('aria-describedby', 'export-map-token-guidance');
    expect(getComputedStyle(tokenNotice).maxWidth).toBe(getComputedStyle(tokenInput).maxWidth);
    expect(getComputedStyle(tokenNotice).width).toBe(getComputedStyle(tokenInput).width);
    expect(tokenNotice).toHaveTextContent(
      'If this map uses Mapbox and you do not provide your own token, it may stop displaying when the shared token changes.'
    );
    expect(getByRole('link', {name: 'Learn how to update the token.'})).toHaveAttribute(
      'href',
      EXPORT_HTML_MAP_DOC
    );
    fireEvent.change(tokenInput, {target: {value: 'pk.test'}});
    expect(defaultProps.onEditUserMapboxAccessToken).toHaveBeenCalledWith('pk.test');

    const modeSelect = getByLabelText('Map mode') as HTMLSelectElement;
    expect(modeSelect.tagName).toBe('SELECT');
    expect(modeSelect.value).toBe(EXPORT_HTML_MAP_MODES.READ);
    expect(Array.from(modeSelect.options).map(option => option.text)).toEqual([
      'View only',
      'View and edit'
    ]);
    const modeHelp = getByRole('button', {name: 'About map modes'});
    expect(modeHelp).toHaveAttribute('aria-describedby', 'export-map-html-mode-help');
    expect(document.getElementById('export-map-html-mode-help')).toHaveTextContent(
      'View only: Hides editing controls; viewers can still explore the map.'
    );
    expect(document.getElementById('export-map-html-mode-help')).toHaveTextContent(
      'View and edit: Shows editing controls so viewers can change the map.'
    );
    expect(queryByRole('link', {name: 'Learn more'})).toBeNull();
    expect(container.querySelector('img')).toBeNull();

    fireEvent.change(modeSelect, {target: {value: EXPORT_HTML_MAP_MODES.EDIT}});
    expect(defaultProps.onChangeExportMapHTMLMode).toHaveBeenCalledWith(EXPORT_HTML_MAP_MODES.EDIT);

    const detailsButton = getByRole('button', {name: 'Map details'});
    const mapModeSection = modeSelect.closest('.selection')?.parentElement as HTMLElement;
    const detailsSection = detailsButton.parentElement as HTMLElement;
    expect(
      modeSelect.compareDocumentPosition(detailsButton) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(getComputedStyle(mapModeSection).marginBottom).toBe('0px');
    expect(getComputedStyle(detailsSection).marginTop).toBe('4px');
    expect(getComputedStyle(detailsSection).maxWidth).toBe('584px');
    expect(queryByText('Name, description and branding')).toBeNull();
    expect(queryByRole('button', {name: 'Branding'})).toBeNull();
    expect(detailsButton).toHaveAttribute('aria-expanded', 'false');
    expect(queryByLabelText('Application name')).toBeNull();
    expect(queryByLabelText('Application name color')).toBeNull();
    expect(queryByLabelText('Website')).toBeNull();
    expect(queryByLabelText('Icon URL')).toBeNull();

    fireEvent.click(detailsButton);
    expect(detailsButton).toHaveAttribute('aria-expanded', 'true');
    expect(getByLabelText('Application name')).toHaveValue('Acme Maps');
    expect(getByLabelText('Application name color')).toHaveValue('#1fbad6');
    expect(getByLabelText('Website')).toHaveValue('https://maps.acme.test');
    expect(getByLabelText('Icon URL')).toHaveValue('');
    const iconHelp = getByRole('button', {name: 'Icon requirements'});
    expect(iconHelp.parentElement).toHaveTextContent('Icon URL');
    expect(iconHelp).toHaveAttribute('aria-describedby', 'export-map-app-icon-help');
    expect(getByLabelText('Icon URL')).toHaveAttribute(
      'aria-describedby',
      'export-map-app-icon-help'
    );
    const iconRequirements = document.getElementById('export-map-app-icon-help');
    expect(iconRequirements).toHaveTextContent('direct, publicly accessible HTTP(S) URL');
    expect(iconRequirements).toHaveTextContent('SVG or PNG');
    expect(iconRequirements).toHaveTextContent('22 × 15 px and keep their proportions');
    expect(iconRequirements).toHaveTextContent('transparent background is recommended');
    expect(iconRequirements).toHaveTextContent('Leave blank for the default kepler.gl icon');
    [
      'Name',
      'Description',
      'Application name',
      'Application name color',
      'Website',
      'Icon URL'
    ].forEach(label => expectCenteredRowLabel(getByLabelText(label)));
    const nameInput = getByLabelText('Application name');
    const colorInput = getByLabelText('Application name color');
    expect(nameInput.nextElementSibling).toBe(colorInput);
    expect(getComputedStyle(nameInput.parentElement as Element).display).toBe('flex');
    expect(queryByText('Application name color')).toBeNull();

    fireEvent.change(getByLabelText('Application name'), {target: {value: 'Atlas'}});
    expect(defaultProps.onChangeExportMapBranding).toHaveBeenCalledWith({appName: 'Atlas'});

    fireEvent.change(getByLabelText('Website'), {target: {value: 'https://atlas.test'}});
    expect(defaultProps.onChangeExportMapBranding).toHaveBeenCalledWith({
      appWebsite: 'https://atlas.test'
    });

    fireEvent.change(getByLabelText('Icon URL'), {
      target: {value: 'https://atlas.test/icon.svg'}
    });
    expect(defaultProps.onChangeExportMapBranding).toHaveBeenCalledWith({
      appIcon: 'https://atlas.test/icon.svg'
    });

    fireEvent.change(getByLabelText('Application name color'), {
      target: {value: '#123456'}
    });
    expect(defaultProps.onChangeExportMapBranding).toHaveBeenCalledWith({
      appNameColor: '#123456'
    });
  });

  test('keeps an empty application name while clearing and retyping', () => {
    initApplicationConfig({enableCustomExportBranding: true});

    function ControlledExportMapModal() {
      const [options, setOptions] = React.useState(INITIAL_UI_STATE.exportMap);

      return (
        <ExportMapModal
          {...defaultProps}
          options={options}
          onChangeExportMapBranding={branding =>
            setOptions(currentOptions => ({...currentOptions, ...branding}))
          }
        />
      );
    }

    const {getByLabelText, getByRole} = renderWithTheme(
      <IntlProvider locale="en" messages={messages.en}>
        <ControlledExportMapModal />
      </IntlProvider>
    );

    fireEvent.click(getByRole('button', {name: 'Map details'}));
    const appNameInput = getByLabelText('Application name');
    expect(appNameInput).toHaveValue('Acme Maps');

    fireEvent.change(appNameInput, {target: {value: ''}});
    expect(appNameInput).toHaveValue('');
    expect(within(getByRole('group', {name: 'Preview'})).getByRole('link')).toHaveTextContent(
      'Acme Maps'
    );

    fireEvent.change(appNameInput, {target: {value: 'Atlas'}});
    expect(appNameInput).toHaveValue('Atlas');
  });

  test('updates the branding preview with the same icon, link, name, and color as exported maps', () => {
    initApplicationConfig({enableCustomExportBranding: true});

    function ControlledExportMapModal() {
      const [options, setOptions] = React.useState(INITIAL_UI_STATE.exportMap);
      return (
        <ExportMapModal
          {...defaultProps}
          options={options}
          onChangeExportMapBranding={branding => setOptions(current => ({...current, ...branding}))}
        />
      );
    }

    const {getByLabelText, getByRole} = renderWithTheme(
      <IntlProvider locale="en" messages={messages.en}>
        <ControlledExportMapModal />
      </IntlProvider>
    );
    fireEvent.click(getByRole('button', {name: 'Map details'}));

    const branding = {
      appName: 'Atlas',
      appWebsite: 'atlas.test/maps',
      appIcon: 'atlas.test/icon.svg',
      appNameColor: '#123456'
    };
    fireEvent.change(getByLabelText('Application name'), {target: {value: branding.appName}});
    fireEvent.change(getByLabelText('Website'), {target: {value: branding.appWebsite}});
    fireEvent.change(getByLabelText('Icon URL'), {target: {value: branding.appIcon}});
    fireEvent.change(getByLabelText('Application name color'), {
      target: {value: branding.appNameColor}
    });

    const html = exportMapToHTML(branding);
    const brandingMatch = html.match(/const branding = (.+);/);
    if (!brandingMatch) {
      throw new Error('Exported HTML did not serialize branding');
    }
    const exportedBranding = JSON.parse(brandingMatch[1]);
    const preview = getByRole('group', {name: 'Preview'});
    const link = within(preview).getByRole('link', {name: exportedBranding.appName});
    expect(link).toHaveAttribute('href', exportedBranding.appWebsite);
    expect(link).toHaveAttribute('title', exportedBranding.appWebsite);
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveStyle({color: exportedBranding.appNameColor});
    expect(preview.querySelector('img')).toHaveAttribute('src', exportedBranding.appIcon);
    expect(preview.querySelector('img')).toHaveAttribute('width', '22');
    expect(preview.querySelector('img')).toHaveAttribute('height', '15');
    expect(
      getByLabelText('Icon URL').compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.change(getByLabelText('Icon URL'), {target: {value: ''}});
    expect(preview.querySelector('img')).toBeNull();
    expect(preview.querySelector('svg')).toBeInTheDocument();
  });

  test('uses exported branding fallbacks in the preview for invalid values', () => {
    initApplicationConfig({enableCustomExportBranding: true});
    const options = {
      ...INITIAL_UI_STATE.exportMap,
      appName: '',
      appWebsite: 'javascript:alert(1)',
      appIcon: 'not an icon URL',
      appNameColor: 'red'
    };
    const {getByRole} = renderModal({options});
    fireEvent.click(getByRole('button', {name: 'Map details'}));
    const preview = getByRole('group', {name: 'Preview'});
    const link = within(preview).getByRole('link', {name: 'Acme Maps'});
    expect(link).toHaveAttribute('href', 'http://kepler.gl/');
    expect(link).toHaveStyle({color: '#1FBAD6'});
    expect(preview.querySelector('img')).toBeNull();
    expect(preview.querySelector('svg')).toBeInTheDocument();
  });

  test('shows the security notice when a custom Mapbox token is embedded', () => {
    const options = {
      ...INITIAL_UI_STATE.exportMap,
      HTML: {...INITIAL_UI_STATE.exportMap.HTML, userMapboxToken: 'pk.test'}
    };
    const {getByRole, queryByText} = renderModal({options});

    expect(getByRole('status')).toHaveTextContent(
      'Your Mapbox token will be visible to anyone with the exported HTML.'
    );
    expect(
      queryByText(
        'If this map uses Mapbox and you do not provide your own token, it may stop displaying when the shared token changes.'
      )
    ).toBeNull();
  });

  test('keeps the JSON panel compact and exposes shared export branding', () => {
    initApplicationConfig({enableCustomExportBranding: true});
    const options = {
      ...INITIAL_UI_STATE.exportMap,
      format: EXPORT_MAP_FORMATS.JSON,
      appName: 'Atlas JSON',
      appWebsite: 'https://json.atlas.test',
      appIcon: 'https://json.atlas.test/icon.svg',
      appNameColor: '#654321'
    };
    const {container, getByLabelText, getByRole, getByText, queryByText} = renderModal({options});
    const inactivePanel = container.querySelector('[inert]') as HTMLElement;

    expect(inactivePanel).not.toBeNull();
    expect(getComputedStyle(inactivePanel).display).toBe('none');
    expect(
      queryByText(
        'Export current map data and config into a single Json file. You can later open the same map by uploading this file to kepler.gl.'
      )
    ).toBeNull();
    expect(getByText('Map Config')).toBeInTheDocument();
    expect(getByRole('button', {name: 'About layer API keys'})).toHaveAttribute(
      'aria-describedby',
      'export-include-layer-api-keys-json-help'
    );
    const configWarning = container.querySelector('#export-map-json-config-warning') as HTMLElement;
    const configViewer = container.querySelector(
      '.export-map-modal__json-options .viewer'
    ) as HTMLElement;
    expect(configWarning).toHaveAttribute('role', 'status');
    expect(configWarning).toHaveTextContent('Map config is coupled with loaded datasets.');
    expect(configWarning.querySelector('svg')).not.toBeNull();
    expect(getComputedStyle(configWarning).borderLeftWidth).toBe('2px');
    expect(getComputedStyle(configWarning).fontSize).toBe('11px');
    expect(getComputedStyle(configViewer).maxWidth).toBe('380px');
    expect(getComputedStyle(configWarning).maxWidth).toBe(getComputedStyle(configViewer).maxWidth);
    expect(getComputedStyle(configWarning).width).toBe(getComputedStyle(configViewer).width);

    fireEvent.click(getByRole('button', {name: 'Map details'}));
    expect(getByLabelText('Application name')).toHaveValue('Atlas JSON');
    expect(getByLabelText('Application name color')).toHaveValue('#654321');
    expect(getByLabelText('Website')).toHaveValue('https://json.atlas.test');
    expect(getByLabelText('Icon URL')).toHaveValue('https://json.atlas.test/icon.svg');

    fireEvent.change(getByLabelText('Application name'), {target: {value: 'Updated Atlas'}});
    expect(defaultProps.onChangeExportMapBranding).toHaveBeenCalledWith({
      appName: 'Updated Atlas'
    });

    fireEvent.change(getByLabelText('Website'), {target: {value: 'https://updated.atlas.test'}});
    expect(defaultProps.onChangeExportMapBranding).toHaveBeenCalledWith({
      appWebsite: 'https://updated.atlas.test'
    });
  });
});

describe('ExportMapModal publishing', () => {
  const publisher = {
    name: 'pages',
    displayName: 'Pages',
    getUser: () => Promise.resolve({name: 'Ada', email: ''}),
    canPublishHtml: () => true
  };
  const storage = {...publisher, name: 'drive', displayName: 'Drive', canPublishHtml: () => false};
  // Host apps may pass providers that predate the publish hook
  const legacy = {...publisher, name: 'legacy', displayName: 'Legacy', canPublishHtml: undefined};
  const page = {url: 'https://pages.test/city', managementUrl: 'https://pages.test/manage/city'};
  const onCancel = jest.fn();
  // The container keeps the destination, because it renders the footer for downloads
  function ControlledModal(props) {
    const [destination, setDestination] = React.useState<any>('download');
    return (
      <ExportMapModal
        {...defaultProps}
        onCancel={onCancel}
        destination={destination}
        onChangeDestination={setDestination}
        {...props}
      />
    );
  }
  const getModal = (props, providers) => (
    <IntlProvider locale="en" messages={messages.en}>
      <CloudListProvider providers={providers}>
        <ControlledModal {...props} />
      </CloudListProvider>
    </IntlProvider>
  );

  async function renderPublish(
    onPublishHtml,
    providers: any[] = [storage, legacy, publisher],
    props = {}
  ) {
    let view;
    await act(async () => {
      view = renderWithTheme(getModal({onPublishHtml, ...props}, providers));
    });
    return view;
  }
  const click = target => act(async () => void fireEvent.click(target));
  const button = name => screen.getByRole('button', {name});
  const destination = name =>
    within(screen.getByRole('group', {name: 'Destination'})).getByRole('button', {name});
  const queryFooter = () => document.querySelector<HTMLElement>('.modal--footer');
  const footerButton = name => within(queryFooter() as HTMLElement).getByRole('button', {name});
  const selectPublish = () => click(destination('Publish'));

  test('is hidden without a provider that can publish', async () => {
    await renderPublish(jest.fn(), [storage, legacy]);
    expect(screen.queryByRole('group', {name: 'Destination'})).not.toBeInTheDocument();
    expect(queryFooter()).not.toBeInTheDocument();
  });

  test('is hidden for JSON exports', async () => {
    await act(async () => {
      renderWithTheme(
        getModal(
          {
            onPublishHtml: jest.fn(),
            destination: 'publish',
            options: {format: EXPORT_MAP_FORMATS.JSON}
          },
          [publisher]
        )
      );
    });
    expect(screen.queryByRole('group', {name: 'Destination'})).not.toBeInTheDocument();
    expect(queryFooter()).not.toBeInTheDocument();
  });

  test('downloads by default and keeps the published address when switching back', async () => {
    await renderPublish(jest.fn().mockResolvedValue(page));
    expect(destination('Download')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Pages')).not.toBeInTheDocument();
    expect(queryFooter()).not.toBeInTheDocument();

    await selectPublish();
    expect(destination('Publish')).toHaveAttribute('aria-pressed', 'true');
    await click(screen.getByText('Pages'));
    await click(footerButton('Publish'));
    await click(destination('Download'));
    expect(screen.queryByDisplayValue(page.url)).not.toBeInTheDocument();
    expect(queryFooter()).not.toBeInTheDocument();

    await selectPublish();
    expect(screen.getByDisplayValue(page.url)).toBeVisible();
  });

  test('explains publishing next to the destination without selecting it', async () => {
    await renderPublish(jest.fn());
    const help = button('About publishing');
    expect(help).toHaveAttribute('aria-describedby', 'export-map-publish-help');

    await click(help);
    expect(destination('Publish')).toHaveAttribute('aria-pressed', 'false');
  });

  test('closes the dialog with Cancel while publishing is selected', async () => {
    await renderPublish(jest.fn());
    await selectPublish();
    await click(footerButton('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test('ignores a result that arrives after publishing with another provider', async () => {
    const other = {...publisher, name: 'other', displayName: 'Other'};
    const otherPage = {url: 'https://other.test/city'};
    let finishFirst;
    const onPublishHtml = jest
      .fn()
      .mockReturnValueOnce(new Promise(resolve => (finishFirst = resolve)))
      .mockResolvedValueOnce(otherPage);
    await renderPublish(onPublishHtml, [publisher, other]);
    await selectPublish();
    await click(screen.getByText('Pages'));
    await click(footerButton('Publish'));
    expect(footerButton('Publish')).toBeDisabled();

    await click(screen.getByText('Other'));
    await click(footerButton('Publish'));
    await act(async () => finishFirst(page));
    expect(screen.getByDisplayValue(otherPage.url)).toBeVisible();
    expect(screen.queryByDisplayValue(page.url)).not.toBeInTheDocument();
  });

  test('warns about public data and shows the address of the published page', async () => {
    const onPublishHtml = jest.fn().mockResolvedValue(page);
    await renderPublish(onPublishHtml);
    await selectPublish();
    expect(screen.queryByText('Drive')).not.toBeInTheDocument();
    expect(screen.getByText(/Anyone can open the published page/)).toBeVisible();
    expect(footerButton('Publish')).toBeDisabled();

    await click(screen.getByText('Pages'));
    await click(footerButton('Publish'));

    expect(onPublishHtml).toHaveBeenCalledWith(publisher, {overwrite: false});
    expect(screen.getByDisplayValue(page.url)).toBeVisible();
    expect(screen.getByRole('link', {name: 'Manage page'})).toHaveAttribute(
      'href',
      page.managementUrl
    );
  });

  const KEY_WARNING = /contain access keys that will be public/;
  const mapWith = (metadata, mapStyle = {}, layerConfig = {}) => ({
    datasets: {a: {label: 'Roads', metadata}},
    config: {
      config: {
        visState: {layers: [{config: {label: 'Trees', ...layerConfig}}]},
        mapStyle: {mapStyles: {custom: {label: 'My style', ...mapStyle}}}
      }
    }
  });

  test.each([
    ['a tile template', mapWith({tilesetDataUrl: 'https://{s}.t.test/{z}/{x}?api_key=k'}), 'Roads'],
    ['a signed link', mapWith({source: 'https://s3.test/a.csv?X-Amz-Signature=k'}), 'Roads'],
    [
      'a nested address',
      mapWith({tiles: [`https://r.test/?url=${encodeURIComponent('https://c.test/a?token=k')}`]}),
      'Roads'
    ],
    ['a password', mapWith({source: 'https://me:pass@files.test/a.csv'}), 'Roads'],
    ['a style token', mapWith({}, {accessToken: 'pk.k'}), 'My style'],
    ['a style address', mapWith({}, {url: 'https://m.test/style.json?key=k'}), 'My style'],
    ['a layer model', mapWith({}, {}, {visConfig: {model: 'https://m.test/?apiKey=k'}}), 'Trees']
  ])('names what makes an access key public: %s', async (_, props, name) => {
    await renderPublish(jest.fn(), [publisher], props);
    await selectPublish();
    expect(screen.getByText(KEY_WARNING)).toBeVisible();
    expect(screen.getByText(KEY_WARNING)).toHaveTextContent(name);
  });

  test('does not warn about maps without access keys', async () => {
    const metadata = {
      source: 'https://files.test/a.csv?version=2&keyword=tokens',
      tilesetDataUrl: 'https://t.test/{z}/{x}/{y}.pbf?key=',
      description: 'Which key? None.'
    };
    await renderPublish(jest.fn(), [publisher], mapWith(metadata, {accessToken: ''}));
    await selectPublish();
    expect(screen.queryByText(KEY_WARNING)).not.toBeInTheDocument();
  });

  test('warns about 3D tiles tokens only when they are included', async () => {
    const map = mapWith({tile3dAccessToken: 'k', tilesetUrl: 'https://t.test/tileset.json'});
    const options = {...INITIAL_UI_STATE.exportMap, includeLayerApiKeys: false};
    const {unmount} = await renderPublish(jest.fn(), [publisher], {...map, options});
    await selectPublish();
    expect(screen.queryByText(KEY_WARNING)).not.toBeInTheDocument();
    unmount();

    await renderPublish(jest.fn(), [publisher], {
      ...map,
      options: {...options, includeLayerApiKeys: true}
    });
    await selectPublish();
    expect(screen.getByText(KEY_WARNING)).toHaveTextContent('Roads');
  });

  test('does not blame Mapbox style previews, which the export cleans', async () => {
    const style = {url: 'mapbox://styles/me/abc', icon: 'https://m.test/a?access_token=site'};
    await renderPublish(jest.fn(), [publisher], mapWith({}, style));
    await selectPublish();
    expect(screen.queryByText(KEY_WARNING)).not.toBeInTheDocument();
  });

  const FILE_KEY_WARNING = /access keys that anyone with the exported file can read/;
  const exportOptions = (format, includeLayerApiKeys = false) => ({
    ...INITIAL_UI_STATE.exportMap,
    format,
    includeLayerApiKeys
  });

  test.each([EXPORT_MAP_FORMATS.HTML, EXPORT_MAP_FORMATS.JSON])(
    'warns about access keys in a downloaded %s file',
    format => {
      const tiles = mapWith({tile3dAccessToken: 'k'});
      const {unmount} = renderModal({...tiles, options: exportOptions(format)});
      expect(screen.queryByText(FILE_KEY_WARNING)).not.toBeInTheDocument();
      unmount();

      renderModal({
        ...mapWith({tile3dAccessToken: 'k'}, {accessToken: 'pk.k'}),
        options: exportOptions(format, true)
      });
      expect(screen.getByText(FILE_KEY_WARNING)).toHaveTextContent('Roads, My style');
    }
  );

  test('warns about tokens in Mapbox style previews, which only HTML exports clean', () => {
    const map = mapWith(
      {},
      {url: 'mapbox://styles/me/abc', icon: 'https://m.test/a?access_token=site'}
    );
    const {unmount} = renderModal({...map, options: exportOptions(EXPORT_MAP_FORMATS.HTML)});
    expect(screen.queryByText(FILE_KEY_WARNING)).not.toBeInTheDocument();
    unmount();

    renderModal({...map, options: exportOptions(EXPORT_MAP_FORMATS.JSON)});
    expect(screen.getByText(FILE_KEY_WARNING)).toHaveTextContent('My style');
  });

  test('finds access keys in metadata that refers to itself', () => {
    const metadata: Record<string, any> = {name: 'roads'};
    metadata.self = metadata;
    const options = exportOptions(EXPORT_MAP_FORMATS.JSON);
    const {unmount} = renderModal({...mapWith(metadata), options});
    expect(screen.queryByText(FILE_KEY_WARNING)).not.toBeInTheDocument();
    unmount();

    metadata.source = 'https://files.test/a.csv?token=k';
    renderModal({...mapWith(metadata), options});
    expect(screen.getByText(FILE_KEY_WARNING)).toHaveTextContent('Roads');
  });

  test('shows one key warning at a time when publishing', async () => {
    await renderPublish(jest.fn(), [publisher], mapWith({}, {accessToken: 'pk.k'}));
    expect(screen.getByText(FILE_KEY_WARNING)).toBeVisible();
    await selectPublish();
    expect(screen.queryByText(FILE_KEY_WARNING)).not.toBeInTheDocument();
    expect(screen.getByText(KEY_WARNING)).toBeVisible();
  });

  test.each([
    [undefined, false],
    ['  ', false],
    ['pk.mine', true]
  ])('needs a token of the user to publish a Mapbox basemap: %p', async (token, canPublish) => {
    await renderPublish(jest.fn(), [publisher], {
      needsMapboxToken: true,
      options: {...INITIAL_UI_STATE.exportMap, HTML: {userMapboxToken: token}}
    });
    await selectPublish();
    await click(screen.getByText('Pages'));

    expect(footerButton('Publish').hasAttribute('disabled')).toBe(!canPublish);
    expect(screen.queryAllByText(/Enter your own Mapbox access token/)).toHaveLength(
      canPublish ? 0 : 1
    );
  });

  test('replaces an existing page only after confirmation', async () => {
    const onPublishHtml = jest
      .fn()
      .mockRejectedValueOnce(new Error(FILE_CONFLICT_MSG))
      .mockResolvedValueOnce(page);
    await renderPublish(onPublishHtml);
    await selectPublish();
    await click(screen.getByText('Pages'));
    await click(footerButton('Publish'));
    expect(screen.getByText(/already have a page with this name/)).toBeVisible();

    await click(footerButton('Replace page'));
    expect(onPublishHtml).toHaveBeenLastCalledWith(publisher, {overwrite: true});
    expect(screen.getByDisplayValue(page.url)).toBeVisible();
  });

  test('keeps the footer in view when a result appears, but not while typing a name', async () => {
    const scrolled: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this);
    };
    try {
      await renderPublish(jest.fn().mockRejectedValue(new Error(FILE_CONFLICT_MSG)), [publisher]);
      await selectPublish();
      await click(screen.getByText('Pages'));
      expect(scrolled).toHaveLength(0);

      await click(footerButton('Publish'));
      expect(scrolled.pop()).toContainElement(footerButton('Replace page'));

      scrolled.length = 0;
      await click(button('Map details'));
      const name = screen.getByRole('textbox', {name: 'Name'});
      fireEvent.change(name, {target: {value: 'Other map'}});
      fireEvent.change(name, {target: {value: 'City map'}});
      expect(footerButton('Replace page')).toBeVisible();
      expect(scrolled).toHaveLength(0);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  test.each([
    ['a conflict', () => Promise.reject(new Error(FILE_CONFLICT_MSG)), 'Replace page'],
    ['a published page', () => Promise.resolve(page), 'Publish']
  ])('forgets %s when another account logs in', async (_, firstResult, label) => {
    let user: any = {name: 'Ada', email: ''};
    const switching = {
      ...publisher,
      getUser: () => Promise.resolve(user),
      logout: async () => void (user = null),
      login: async () => (user = {name: 'Grace', email: ''})
    };
    const onPublishHtml = jest.fn().mockImplementationOnce(firstResult).mockResolvedValue({
      url: 'https://pages.test/grace'
    });
    await renderPublish(onPublishHtml, [switching]);
    await selectPublish();
    await click(screen.getByText('Pages'));
    await click(footerButton('Publish'));
    expect(footerButton(label)).toBeEnabled();

    await click(button('Logout'));
    await click(button('Login'));
    expect(screen.getByText('Grace')).toBeVisible();
    expect(screen.queryByDisplayValue(page.url)).not.toBeInTheDocument();

    await click(footerButton('Publish'));
    expect(onPublishHtml).toHaveBeenLastCalledWith(switching, {overwrite: false});
  });

  test('publishes without a second footer in dialogs that do not handle the destination', async () => {
    const onPublishHtml = jest.fn().mockResolvedValue(page);
    await renderPublish(onPublishHtml, [publisher], {
      destination: undefined,
      onChangeDestination: undefined
    });
    await selectPublish();
    await click(screen.getByText('Pages'));
    expect(queryFooter()).not.toBeInTheDocument();

    const [, publishButton] = screen.getAllByRole('button', {name: 'Publish'});
    await click(publishButton);
    expect(onPublishHtml).toHaveBeenCalledWith(publisher, {overwrite: false});
    expect(screen.getByDisplayValue(page.url)).toBeVisible();
  });

  test('asks again when the page name changes after a conflict', async () => {
    const onPublishHtml = jest.fn().mockRejectedValue(new Error(FILE_CONFLICT_MSG));
    await renderPublish(onPublishHtml, [publisher]);
    await selectPublish();
    await click(screen.getByText('Pages'));
    await click(footerButton('Publish'));
    expect(footerButton('Replace page')).toBeVisible();

    await click(button('Map details'));
    fireEvent.change(screen.getByRole('textbox', {name: 'Name'}), {target: {value: 'Other map'}});
    await click(footerButton('Publish'));
    expect(onPublishHtml).toHaveBeenLastCalledWith(publisher, {overwrite: false});
  });

  test.each([
    ['the Login button', () => button('Login')],
    ['the provider tile', () => screen.getByText('Pages')]
  ])('can publish again after logging in with %s when the session expires', async (_, getLogin) => {
    const user = {name: 'Ada', email: ''};
    const expiring = {
      ...publisher,
      getUser: jest.fn().mockResolvedValue(user),
      login: jest.fn().mockResolvedValue(user)
    };
    await renderPublish(jest.fn().mockRejectedValue(new Error('Session expired')), [expiring]);
    await selectPublish();
    await click(screen.getByText('Pages'));

    expiring.getUser.mockResolvedValue(null);
    await click(footerButton('Publish'));
    expect(screen.queryByRole('button', {name: 'Logout'})).not.toBeInTheDocument();
    await click(getLogin());

    expect(expiring.login).toHaveBeenCalledTimes(1);
    expect(button('Logout')).toBeInTheDocument();
    expect(footerButton('Publish')).toBeEnabled();
  });

  test('shows why publishing failed and allows another attempt', async () => {
    await renderPublish(jest.fn().mockRejectedValue(new Error('Storage quota exceeded')));
    await selectPublish();
    await click(screen.getByText('Pages'));
    await click(footerButton('Publish'));
    expect(screen.getByText('Storage quota exceeded')).toBeVisible();
    expect(footerButton('Publish')).toBeEnabled();
  });
});
