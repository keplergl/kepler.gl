// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useState, useMemo} from 'react';
import styled, {ThemeProvider} from 'styled-components';
import {CopyToClipboard} from 'react-copy-to-clipboard';
import {themeLT} from '@kepler.gl/styles';
import ImageModalContainer, {ImageModalContainerProps} from './image-modal-container';

import {
  StyledModalContent,
  StyledExportSection,
  InputLight,
  Button
} from '../common/styled-components';
import StatusPanel from './status-panel';
import {FormattedMessage} from '@kepler.gl/localization';
import {useCloudListProvider} from '../hooks/use-cloud-list-provider';
import {ExportMapNotice, IncludeLayerApiKeysToggle} from './export-map-modal/components';
import {ProviderSelect} from './cloud-components/provider-select';
import {CloudStorageDisclaimer} from './cloud-components/cloud-storage-disclaimer';
import {Provider} from '@kepler.gl/cloud-providers';
import {cleanupExportImage as cleanupExportImageAction} from '@kepler.gl/actions';
import {dataTestIds} from '@kepler.gl/constants';

export const StyledInputLabel = styled.label`
  font-size: 12px;
  color: ${props => props.theme.textColorLT};
  letter-spacing: 0.2px;
`;

export const StyleSharingUrl = styled.div.attrs({
  className: 'sharing-url'
})`
  width: 100%;
  display: flex;
  margin-bottom: 14px;
  flex-direction: column;

  input {
    border-right: 0;
  }

  .button {
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }
`;

interface SharingUrlProps {
  url: string;
  message?: string;
}

export const SharingUrl: React.FC<SharingUrlProps> = ({url, message = ''}) => {
  const [copied, setCopy] = useState(false);
  return (
    <StyleSharingUrl>
      <StyledInputLabel>{message}</StyledInputLabel>
      <div style={{display: 'flex'}}>
        <InputLight type="text" value={url} readOnly />
        <CopyToClipboard text={url} onCopy={() => setCopy(true)}>
          <Button width="80px">{copied ? 'Copied!' : 'Copy'}</Button>
        </CopyToClipboard>
      </div>
    </StyleSharingUrl>
  );
};
const nop = () => {
  return;
};

const StyledShareMapModal = styled(StyledModalContent)`
  padding: 24px 72px 40px 72px;
  margin: 0 -72px -40px -72px;
  display: flex;
  flex-direction: column;
  min-height: 500px;
`;

const StyledInnerDiv = styled.div`
  flex: 1;
`;

const UNDERLINE_TEXT_DECORATION_STYLE = {textDecoration: 'underline'};

const ShareMapHeader = ({cloudProviders, exposedKeySources}) => {
  const shareableCloudProviders = useMemo(
    () => cloudProviders.filter(cp => cp.hasSharingUrl()),
    [cloudProviders]
  );

  return (
    <StyledExportSection>
      <div className="description">
        <div className="title">
          <FormattedMessage id={'modal.shareMap.title'} />
        </div>
      </div>
      <div>
        <ProviderSelect cloudProviders={shareableCloudProviders} />
        {exposedKeySources.length ? (
          <ExportMapNotice>
            <FormattedMessage
              id="modal.exportMap.publish.exposedKeys"
              values={{names: exposedKeySources.join(', ')}}
            />
          </ExportMapNotice>
        ) : null}
      </div>
    </StyledExportSection>
  );
};

interface ShareMapUrlModalFactoryProps {
  isProviderLoading?: boolean;
  onExport?: (provider: Provider) => void;
  providerError?: string;
  successInfo?: {shareUrl?: string; folderLink?: string};
  onUpdateImageSetting: ImageModalContainerProps['onUpdateImageSetting'];
  cleanupExportImage: typeof cleanupExportImageAction;
  /** Names of the datasets, layers and map styles that put access keys into the shared map */
  exposedKeySources?: string[];
  /** Whether the user has to choose if the shared map contains layer API keys */
  hasLayerApiKeys?: boolean;
  includeLayerApiKeys?: boolean;
  onChangeIncludeLayerApiKeys?: (includeLayerApiKeys: boolean) => void;
}

export default function ShareMapUrlModalFactory() {
  const ShareMapUrlModal: React.FC<ShareMapUrlModalFactoryProps> = ({
    isProviderLoading = false,
    onExport = nop,
    providerError = null,
    successInfo = {},
    onUpdateImageSetting = nop,
    cleanupExportImage,
    exposedKeySources = [],
    hasLayerApiKeys = false,
    includeLayerApiKeys = false,
    onChangeIncludeLayerApiKeys = nop
  }) => {
    const {provider, cloudProviders} = useCloudListProvider();
    const {shareUrl, folderLink} = successInfo;

    const needsConfirmation = hasLayerApiKeys || exposedKeySources.length > 0;
    const [confirmedProvider, setConfirmedProvider] = useState<Provider | null>(null);
    // Until the user confirms, the link and the error are from an earlier upload
    const showResult = !needsConfirmation || confirmedProvider === provider;

    // The provider can already be selected when the dialog opens. Do not publish access keys
    // before the user has seen what is shared and confirmed.
    useEffect(() => {
      if (provider && !needsConfirmation) {
        onExport(provider);
      }
    }, [onExport, provider, needsConfirmation]);

    const onConfirm = () => {
      if (provider) {
        setConfirmedProvider(provider);
        onExport(provider);
      }
    };

    return (
      <ThemeProvider theme={themeLT}>
        <ImageModalContainer
          provider={provider}
          onUpdateImageSetting={onUpdateImageSetting}
          cleanupExportImage={cleanupExportImage}
        >
          <StyledShareMapModal className="export-cloud-modal">
            <ShareMapHeader cloudProviders={cloudProviders} exposedKeySources={exposedKeySources} />
            {hasLayerApiKeys ? (
              <IncludeLayerApiKeysToggle
                id="share-include-layer-api-keys"
                checked={includeLayerApiKeys}
                onChange={onChangeIncludeLayerApiKeys}
              />
            ) : null}
            {provider?.hasSharingUrl() ? (
              <StyledInnerDiv data-testid={dataTestIds.providerShareMap}>
                <StyledExportSection>
                  <div className="description">
                    <div className="title">
                      <FormattedMessage id={'modal.shareMap.shareUriTitle'} />
                    </div>
                    <div className="subtitle">
                      <FormattedMessage id={'modal.shareMap.shareUriSubtitle'} />
                    </div>
                  </div>
                  <div className="selection">
                    <div className="title warning">
                      <FormattedMessage id={'modal.shareMap.shareDisclaimer'} />
                    </div>
                  </div>
                </StyledExportSection>
                <StyledExportSection disabled={isProviderLoading}>
                  <div className="description">
                    <div className="title">
                      <FormattedMessage id={'modal.shareMap.cloudTitle'} />
                    </div>
                    <div className="subtitle">
                      <FormattedMessage id={'modal.shareMap.cloudSubtitle'} />
                    </div>
                  </div>
                  {needsConfirmation ? (
                    <div className="selection">
                      <div>
                        <Button type="button" cta disabled={isProviderLoading} onClick={onConfirm}>
                          <FormattedMessage id="Share" />
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </StyledExportSection>
                {isProviderLoading || (showResult && providerError) ? (
                  <StatusPanel
                    isLoading={isProviderLoading}
                    error={providerError}
                    providerIcon={provider.icon}
                  />
                ) : null}
                {showResult && shareUrl && (
                  <StyledExportSection>
                    <div className="description">
                      <div className="title">Share Url</div>
                    </div>
                    <div className="selection">
                      <SharingUrl key={0} url={shareUrl} />
                      {provider && folderLink && (
                        <a
                          key={1}
                          href={folderLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={UNDERLINE_TEXT_DECORATION_STYLE}
                        >
                          {provider.name}
                        </a>
                      )}
                    </div>
                  </StyledExportSection>
                )}
              </StyledInnerDiv>
            ) : null}
            <CloudStorageDisclaimer />
          </StyledShareMapModal>
        </ImageModalContainer>
      </ThemeProvider>
    );
  };

  return ShareMapUrlModal;
}
