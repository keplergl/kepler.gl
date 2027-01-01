// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useMemo, useRef, useState} from 'react';
import styled from 'styled-components';
import {useIntl} from 'react-intl';

import {ModalFooter} from '../../common/modal';
import {Button, InputLight} from '../../common/styled-components';
import {getInertAttribute} from '../../common/inert-attribute';
import {getLocalPMTilesFileStatus} from '../../common/local-pmtiles';
import {
  EXPORT_HTML_MAP_MODES,
  EXPORT_MAP_FORMATS,
  EXPORT_MAP_FORMAT_OPTIONS,
  KEPLER_GL_NAME,
  KEPLER_GL_WEBSITE,
  MAP_INFO_CHARACTER
} from '@kepler.gl/constants';
import {MapInfo} from '@kepler.gl/types';
import type {Datasets} from '@kepler.gl/table';
import {getApplicationConfig} from '@kepler.gl/utils';
import {
  StyledExportMapModalContent,
  StyledExportMapSection,
  StyledExportMapFormatPanels,
  StyledExportMapFormatPanel,
  CollapsibleExportMapSection,
  ExportMapHelp,
  ExportMapNotice,
  ExportMapSectionTitle
} from './components';
import ExportHtmlMapFactory from './export-html-map';
import ExportJsonMapFactory from './export-json-map';
import {getExposedKeySources} from './exposed-keys';
import {
  OnPublishHtml,
  PublishAccount,
  PublishHelp,
  PublishHtmlProvider,
  PublishResult,
  usePublishHtml
} from './publish-html-map';
import {FormattedMessage} from '@kepler.gl/localization';
import {
  ActionHandler,
  setExportHTMLMapMode,
  setExportIncludeLayerApiKeys,
  setExportMapBranding,
  setExportMapFileName,
  setUserMapboxAccessToken
} from '@kepler.gl/actions';
import ExportFileNameSection from '../export-file-name';

/** What the footer button of the dialog does with an HTML map */
export type ExportMapDestination = 'download' | 'publish';

interface ExportMapModalOptions {
  format: string;
  includeLayerApiKeys?: boolean;
  fileName?: string;
  appName?: string;
  appWebsite?: string;
  appIcon?: string;
  appNameColor?: string;
  [key: string]: any;
}

interface ExportMapModalFactoryProps {
  options?: ExportMapModalOptions;
  datasets?: Datasets;
  config: any;
  appName?: string;
  appWebsite?: string;
  mapInfo?: Partial<MapInfo>;
  onEditUserMapboxAccessToken: ActionHandler<typeof setUserMapboxAccessToken>;
  onChangeExportMapHTMLMode?: ActionHandler<typeof setExportHTMLMapMode>;
  onChangeExportMapBranding?: ActionHandler<typeof setExportMapBranding>;
  onChangeExportIncludeLayerApiKeys?: ActionHandler<typeof setExportIncludeLayerApiKeys>;
  onChangeExportMapFormat?: (format: string) => any;
  onChangeExportMapFileName?: ActionHandler<typeof setExportMapFileName>;
  /** Latest name and description. Applied when the map is exported, not while typing. */
  onMapInfoDraft?: (info: {title: string; description: string}) => void;
  /** Publishes the exported HTML page. The destination cannot be changed when omitted. */
  onPublishHtml?: OnPublishHtml;
  /** Used with `onChangeDestination` */
  destination?: ExportMapDestination;
  /**
   * When provided, the dialog must hide its own footer while publishing is selected for HTML:
   * this modal renders one instead. Otherwise the modal keeps the destination itself, and shows
   * the Publish button in its content.
   */
  onChangeDestination?: (destination: ExportMapDestination) => void;
  onCancel?: () => void;
  /** The current basemap only works with a Mapbox token, which the user must provide to publish. */
  needsMapboxToken?: boolean;
  mapFormat?: string;
}

const MapInfoInput = styled(InputLight)`
  width: 100%;
  max-width: 380px;
`;

const ApplicationNameInputs = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 380px;

  ${MapInfoInput} {
    flex: 1;
    min-width: 0;
  }
`;

const ApplicationColorInput = styled(InputLight)`
  flex: 0 0 36px;
  width: 36px;
  padding: 2px;
  cursor: pointer;
`;

const BrandingPreview = styled.div`
  display: flex;
  align-items: center;
  max-width: 380px;

  img {
    object-fit: contain;
  }

  a {
    margin-left: 6px;
    font-family: ff-clan-web-pro, 'Helvetica Neue', Helvetica, sans-serif;
    font-size: 14px;
    font-weight: 600;
    letter-spacing: 1.17px;
    text-decoration: none;
  }
`;

const DEFAULT_APP_NAME_COLOR = '#1FBAD6';

function getAppNameColorInputValue(value: unknown): string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : DEFAULT_APP_NAME_COLOR;
}

function getBrandingURL(value: unknown, fallback: string | null): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return fallback;
  }

  const trimmedValue = value.trim();
  if (/^[a-z][a-z\d+.-]*:/i.test(trimmedValue) && !/^https?:/i.test(trimmedValue)) {
    return fallback;
  }

  const absoluteValue = /^https?:/i.test(trimmedValue)
    ? trimmedValue
    : trimmedValue.startsWith('//')
    ? `https:${trimmedValue}`
    : `https://${trimmedValue}`;

  try {
    const url = new URL(absoluteValue);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : fallback;
  } catch {
    return fallback;
  }
}

const style = {width: '100%'};

const FormatSelector = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const FormatButton = styled.button.attrs({type: 'button'})<{$selected: boolean}>`
  align-items: center;
  background-color: ${props =>
    props.$selected ? props.theme.selectionBtnActBgd : props.theme.selectionBtnBgd};
  border: 1px solid
    ${props =>
      props.$selected
        ? props.theme.selectionBtnBorderActColor
        : props.theme.selectionBtnBorderColor};
  border-radius: 2px;
  color: ${props => (props.$selected ? props.theme.selectionBtnActColor : props.theme.textColorLT)};
  cursor: pointer;
  display: inline-flex;
  font-family: ${props => props.theme.fontFamilyMedium ?? props.theme.fontFamily};
  font-size: 12px;
  font-weight: 500;
  height: 38px;
  justify-content: center;
  letter-spacing: 0.3px;
  min-width: 92px;
  padding: 0 18px;
  text-transform: uppercase;

  &:hover:not(:disabled) {
    border-color: ${props => props.theme.selectionBtnBorderActColor};
    color: ${props => props.theme.selectionBtnActColor};
  }

  &:focus-visible {
    box-shadow: 0 0 0 2px ${props => props.theme.activeColorLT};
    outline: 0;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
`;

const NO_OP = () => ({} as any);

/** Lets long translations of the footer button stay on one line */
const PUBLISH_BUTTON_STYLE = {width: 'auto', minWidth: '160px'};

const DESTINATION_OPTIONS: {id: ExportMapDestination; label: string}[] = [
  {id: 'download', label: 'modal.button.download'},
  {id: 'publish', label: 'modal.exportMap.publish.publish'}
];

ExportMapModalFactory.deps = [ExportHtmlMapFactory, ExportJsonMapFactory];

function ExportMapModalFactory(
  ExportHtmlMap: ReturnType<typeof ExportHtmlMapFactory>,
  ExportJsonMap: ReturnType<typeof ExportJsonMapFactory>
) {
  const ExportMapModalUnmemoized = ({
    config = {},
    datasets = {},
    appName,
    appWebsite,
    onChangeExportMapFormat = NO_OP,
    onChangeExportMapHTMLMode = NO_OP,
    onChangeExportMapBranding = NO_OP,
    onChangeExportIncludeLayerApiKeys = NO_OP,
    onChangeExportMapFileName = NO_OP,
    onEditUserMapboxAccessToken = NO_OP,
    onMapInfoDraft = NO_OP,
    onPublishHtml,
    destination: controlledDestination = 'download',
    onChangeDestination,
    onCancel = NO_OP,
    needsMapboxToken = false,
    mapInfo,
    options = {format: ''}
  }: ExportMapModalFactoryProps) => {
    const intl = useIntl();
    const [draftTitle, setDraftTitle] = useState(mapInfo?.title ?? '');
    const [draftDescription, setDraftDescription] = useState(mapInfo?.description ?? '');
    const [ownDestination, setOwnDestination] = useState<ExportMapDestination>('download');
    const destination = onChangeDestination ? controlledDestination : ownDestination;
    const htmlOptions = options[EXPORT_MAP_FORMATS.HTML] || {};
    const hasLocalPMTiles = Object.values(datasets).some(dataset =>
      getLocalPMTilesFileStatus(dataset)
    );
    const isViewOnlyHtml =
      options.format === EXPORT_MAP_FORMATS.HTML && htmlOptions.mode !== EXPORT_HTML_MAP_MODES.EDIT;
    const showCustomExportBranding = getApplicationConfig().enableCustomExportBranding;
    const previewName = options.appName || appName || KEPLER_GL_NAME;
    const previewWebsite =
      getBrandingURL(options.appWebsite ?? appWebsite, KEPLER_GL_WEBSITE) || KEPLER_GL_WEBSITE;
    const previewIcon = getBrandingURL(options.appIcon, null);
    const previewColor = getAppNameColorInputValue(options.appNameColor);
    const {canPublish, attempt, failedAttempts, publish, ...publishResult} = usePublishHtml(
      onPublishHtml,
      options.fileName?.trim() || draftTitle
    );
    const footerRef = useRef<HTMLDivElement>(null);
    // Progress and results appear above the footer and can push its button out of the dialog
    useEffect(() => {
      if (attempt) {
        footerRef.current?.scrollIntoView?.({block: 'nearest'});
      }
    }, [attempt]);
    const showDestination = canPublish && options.format === EXPORT_MAP_FORMATS.HTML;
    const showPublish = showDestination && destination === 'publish';
    const exposedKeySources = useMemo(
      () =>
        getExposedKeySources({
          datasets,
          config,
          includeLayerApiKeys: options.includeLayerApiKeys,
          includeStylePreviewKeys: options.format !== EXPORT_MAP_FORMATS.HTML
        }),
      [datasets, config, options.includeLayerApiKeys, options.format]
    );
    const isMapboxTokenMissing = needsMapboxToken && !htmlOptions.userMapboxToken?.trim();
    const isPublishDisabled =
      !publishResult.provider || publishResult.isPublishing || isMapboxTokenMissing;
    const publishLabel = publishResult.isConflict
      ? 'modal.exportMap.publish.replace'
      : 'modal.exportMap.publish.publish';
    return (
      <>
        <StyledExportMapModalContent className="export-map-modal">
          <div style={style}>
            <ExportFileNameSection
              fileName={options.fileName}
              inputId="export-map-file-name"
              compact
              onChange={onChangeExportMapFileName}
            />
            <StyledExportMapSection>
              <div className="description">
                <ExportMapSectionTitle>
                  <FormattedMessage id={'modal.exportMap.formatTitle'} />
                  <ExportMapHelp
                    id="export-map-format-help"
                    label={intl.formatMessage({id: 'modal.exportMap.formatHelpLabel'})}
                  >
                    <div>
                      <strong>HTML:</strong>{' '}
                      <FormattedMessage id="modal.exportMap.formatHtmlHelp" />
                    </div>
                    <div>
                      <strong>JSON:</strong>{' '}
                      <FormattedMessage id="modal.exportMap.formatJsonHelp" />
                    </div>
                  </ExportMapHelp>
                </ExportMapSectionTitle>
                <div className="subtitle">
                  <FormattedMessage id={'modal.exportMap.formatSubtitle'} />
                </div>
              </div>
              <div className="selection">
                <FormatSelector
                  role="group"
                  aria-label={intl.formatMessage({id: 'modal.exportMap.formatTitle'})}
                >
                  {EXPORT_MAP_FORMAT_OPTIONS.map(op => (
                    <FormatButton
                      key={op.id}
                      $selected={options.format === op.id}
                      aria-pressed={options.format === op.id}
                      disabled={!op.available}
                      onClick={() => onChangeExportMapFormat(op.id)}
                    >
                      {op.label}
                    </FormatButton>
                  ))}
                </FormatSelector>
                {hasLocalPMTiles ? (
                  <ExportMapNotice>
                    <FormattedMessage id="modal.exportMap.localPMTilesNotice" />
                    {isViewOnlyHtml ? (
                      <>
                        {' '}
                        <FormattedMessage
                          id="modal.exportMap.html.localPMTilesEditMode"
                          values={{mode: intl.formatMessage({id: 'modal.exportMap.html.edit'})}}
                        />
                      </>
                    ) : null}
                  </ExportMapNotice>
                ) : null}
                {exposedKeySources.length && !showPublish ? (
                  <ExportMapNotice>
                    <FormattedMessage
                      id="modal.exportMap.exposedKeys"
                      values={{names: exposedKeySources.join(', ')}}
                    />
                  </ExportMapNotice>
                ) : null}
              </div>
            </StyledExportMapSection>
            {showDestination ? (
              <StyledExportMapSection>
                <div className="description description--centered">
                  <ExportMapSectionTitle>
                    <FormattedMessage id="modal.exportMap.destinationTitle" />
                    <PublishHelp />
                  </ExportMapSectionTitle>
                </div>
                <div className="selection">
                  <FormatSelector
                    role="group"
                    aria-label={intl.formatMessage({id: 'modal.exportMap.destinationTitle'})}
                  >
                    {DESTINATION_OPTIONS.map(({id, label}) => (
                      <FormatButton
                        key={id}
                        $selected={destination === id}
                        aria-pressed={destination === id}
                        onClick={() => (onChangeDestination ?? setOwnDestination)(id)}
                      >
                        <FormattedMessage id={label} />
                      </FormatButton>
                    ))}
                  </FormatSelector>
                </div>
              </StyledExportMapSection>
            ) : null}
            {showPublish ? (
              <PublishAccount
                failedAttempts={failedAttempts}
                exposedKeySources={exposedKeySources}
              />
            ) : null}
            <StyledExportMapFormatPanels>
              <StyledExportMapFormatPanel
                $active={options.format === EXPORT_MAP_FORMATS.HTML}
                aria-hidden={options.format !== EXPORT_MAP_FORMATS.HTML}
                inert={getInertAttribute(options.format !== EXPORT_MAP_FORMATS.HTML)}
              >
                <ExportHtmlMap
                  onChangeExportMapHTMLMode={onChangeExportMapHTMLMode}
                  onChangeExportIncludeLayerApiKeys={onChangeExportIncludeLayerApiKeys}
                  onEditUserMapboxAccessToken={onEditUserMapboxAccessToken}
                  includeLayerApiKeys={Boolean(options.includeLayerApiKeys)}
                  options={htmlOptions}
                />
              </StyledExportMapFormatPanel>
              {options.format === EXPORT_MAP_FORMATS.JSON ? (
                <StyledExportMapFormatPanel $active>
                  <ExportJsonMap
                    config={config}
                    includeLayerApiKeys={Boolean(options.includeLayerApiKeys)}
                    onChangeExportIncludeLayerApiKeys={onChangeExportIncludeLayerApiKeys}
                  />
                </StyledExportMapFormatPanel>
              ) : null}
            </StyledExportMapFormatPanels>
            <CollapsibleExportMapSection
              id="export-map-details"
              title={<FormattedMessage id="modal.exportMap.mapDetailsTitle" />}
            >
              <StyledExportMapSection>
                <div className="description description--centered">
                  <div className="title">
                    <FormattedMessage id="modal.exportMap.nameTitle" />
                  </div>
                </div>
                <div className="selection">
                  <MapInfoInput
                    id="export-map-name"
                    type="text"
                    value={draftTitle}
                    maxLength={MAP_INFO_CHARACTER.title}
                    aria-label={intl.formatMessage({id: 'modal.exportMap.nameTitle'})}
                    onChange={event => {
                      const title = event.target.value;
                      setDraftTitle(title);
                      onMapInfoDraft({title, description: draftDescription});
                    }}
                  />
                </div>
              </StyledExportMapSection>
              <StyledExportMapSection>
                <div className="description description--centered">
                  <div className="title">
                    <FormattedMessage id="modal.exportMap.descriptionTitle" />
                  </div>
                </div>
                <div className="selection">
                  <MapInfoInput
                    id="export-map-description"
                    type="text"
                    value={draftDescription}
                    maxLength={MAP_INFO_CHARACTER.description}
                    aria-label={intl.formatMessage({id: 'modal.exportMap.descriptionTitle'})}
                    onChange={event => {
                      const description = event.target.value;
                      setDraftDescription(description);
                      onMapInfoDraft({title: draftTitle, description});
                    }}
                  />
                </div>
              </StyledExportMapSection>
              {showCustomExportBranding ? (
                <>
                  <StyledExportMapSection>
                    <div className="description description--centered">
                      <div className="title">
                        <FormattedMessage id="modal.exportMap.appNameTitle" />
                      </div>
                    </div>
                    <div className="selection">
                      <ApplicationNameInputs>
                        <MapInfoInput
                          id="export-map-app-name"
                          type="text"
                          value={options.appName ?? appName ?? KEPLER_GL_NAME}
                          aria-label={intl.formatMessage({id: 'modal.exportMap.appNameTitle'})}
                          onChange={event =>
                            onChangeExportMapBranding({appName: event.target.value})
                          }
                        />
                        <ApplicationColorInput
                          id="export-map-app-name-color"
                          type="color"
                          value={previewColor}
                          aria-label={intl.formatMessage({id: 'modal.exportMap.appNameColorTitle'})}
                          title={intl.formatMessage({id: 'modal.exportMap.appNameColorTitle'})}
                          onChange={event =>
                            onChangeExportMapBranding({appNameColor: event.target.value})
                          }
                        />
                      </ApplicationNameInputs>
                    </div>
                  </StyledExportMapSection>
                  <StyledExportMapSection>
                    <div className="description description--centered">
                      <div className="title">
                        <FormattedMessage id="modal.exportMap.appWebsiteTitle" />
                      </div>
                    </div>
                    <div className="selection">
                      <MapInfoInput
                        id="export-map-app-website"
                        type="text"
                        value={options.appWebsite ?? appWebsite ?? KEPLER_GL_WEBSITE}
                        aria-label={intl.formatMessage({id: 'modal.exportMap.appWebsiteTitle'})}
                        onChange={event =>
                          onChangeExportMapBranding({appWebsite: event.target.value})
                        }
                      />
                    </div>
                  </StyledExportMapSection>
                  <StyledExportMapSection>
                    <div className="description description--centered">
                      <ExportMapSectionTitle>
                        <FormattedMessage id="modal.exportMap.appIconTitle" />
                        <ExportMapHelp
                          id="export-map-app-icon-help"
                          label={intl.formatMessage({id: 'modal.exportMap.appIconHelpLabel'})}
                        >
                          <FormattedMessage id="modal.exportMap.appIconHelp" />
                        </ExportMapHelp>
                      </ExportMapSectionTitle>
                    </div>
                    <div className="selection">
                      <MapInfoInput
                        id="export-map-app-icon"
                        type="url"
                        value={options.appIcon ?? ''}
                        aria-label={intl.formatMessage({id: 'modal.exportMap.appIconTitle'})}
                        aria-describedby="export-map-app-icon-help"
                        onChange={event => onChangeExportMapBranding({appIcon: event.target.value})}
                      />
                    </div>
                  </StyledExportMapSection>
                  <StyledExportMapSection>
                    <div className="description description--centered">
                      <div className="title">
                        <FormattedMessage id="modal.exportMap.brandingPreviewTitle" />
                      </div>
                    </div>
                    <div className="selection">
                      <BrandingPreview
                        role="group"
                        aria-label={intl.formatMessage({
                          id: 'modal.exportMap.brandingPreviewTitle'
                        })}
                      >
                        <div>
                          {previewIcon ? (
                            <img src={previewIcon} alt="" aria-hidden width="22" height="15" />
                          ) : (
                            <svg width="22" height="15" viewBox="0 0 22 15" aria-hidden>
                              <g transform="translate(11, -3) rotate(45.000000)">
                                <rect fill="#535C6C" x="0" y="5" width="10" height="10" />
                                <rect fill="#1FBAD6" x="5" y="0" width="10" height="10" />
                              </g>
                            </svg>
                          )}
                        </div>
                        <a
                          href={previewWebsite}
                          title={previewWebsite}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{color: previewColor}}
                        >
                          <span style={{color: previewColor}}>{previewName}</span>
                        </a>
                      </BrandingPreview>
                    </div>
                  </StyledExportMapSection>
                </>
              ) : null}
            </CollapsibleExportMapSection>
            {showPublish ? (
              <PublishResult {...publishResult} isMapboxTokenMissing={isMapboxTokenMissing} />
            ) : null}
            {showPublish && !onChangeDestination ? (
              <StyledExportMapSection>
                <div className="description" />
                <div className="selection">
                  <Button onClick={publish} disabled={isPublishDisabled}>
                    <FormattedMessage id={publishLabel} />
                  </Button>
                </div>
              </StyledExportMapSection>
            ) : null}
          </div>
        </StyledExportMapModalContent>
        {showPublish && onChangeDestination ? (
          <div ref={footerRef}>
            <ModalFooter
              cancel={onCancel}
              confirm={publish}
              confirmButton={{
                large: true,
                style: PUBLISH_BUTTON_STYLE,
                disabled: isPublishDisabled,
                children: publishLabel
              }}
            />
          </div>
        ) : null}
      </>
    );
  };

  ExportMapModalUnmemoized.displayName = 'ExportMapModalContent';

  const ExportMapModal = React.memo((props: ExportMapModalFactoryProps) => (
    <PublishHtmlProvider>
      <ExportMapModalUnmemoized {...props} />
    </PublishHtmlProvider>
  ));
  ExportMapModal.displayName = 'ExportMapModal';

  return ExportMapModal;
}

export default ExportMapModalFactory;
