// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useMemo, useState} from 'react';
import styled from 'styled-components';
import {CenterVerticalFlexbox} from '../common/styled-components';
import ErrorDisplay from './error-display';
import {UploadAnimation} from './status-panel';
import {FormattedMessage} from '@kepler.gl/localization';
import ImageModalContainer, {ImageModalContainerProps} from './image-modal-container';
import {Provider} from '@kepler.gl/cloud-providers';
import {cleanupExportImage as cleanupExportImageAction} from '@kepler.gl/actions';
import {useCloudListProvider} from '../hooks/use-cloud-list-provider';
import {ModalFooter} from '../common/modal';
import {ExportMapNotice} from './export-map-modal/components';

const StyledMsg = styled.div`
  margin-top: 24px;
  font-size: 14px;
`;

const StyledTitle = styled.span`
  font-weight: 600;
  color: black;
`;

const StyledIcon = styled.div`
  margin-top: 24px;
`;

const StyledOverwriteMapModal = styled(CenterVerticalFlexbox)`
  padding: 24px 12px;
  min-height: 220px;
`;

type OverwriteMapModalProps = {
  mapSaved: string | null;
  title: string;
  fileName?: string;
  isProviderLoading: boolean;
  providerError?: string | null;
  /** Names of the datasets, layers and map styles whose access keys a public map would contain */
  exposedKeySources?: string[];

  // callbacks
  onUpdateImageSetting: ImageModalContainerProps['onUpdateImageSetting'];
  cleanupExportImage: typeof cleanupExportImageAction;
  onConfirm: (provider: Provider) => void;
  onCancel: () => void;
};

const CONFIRM_BUTTON = {
  large: true,
  children: 'Yes',
  disabled: false
};

const OverwriteMapModalFactory = () => {
  /**
   * @type {React.FunctionComponent<OverwriteMapModalProps>}
   */
  const OverwriteMapModal: React.FC<OverwriteMapModalProps> = ({
    mapSaved,
    title,
    fileName,
    isProviderLoading,
    providerError,
    exposedKeySources = [],
    onUpdateImageSetting,
    cleanupExportImage,
    onCancel,
    onConfirm
  }) => {
    const {provider} = useCloudListProvider();
    const hasExposedKeys = exposedKeySources.length > 0;
    // null until the provider has answered
    const [isPublic, setIsPublic] = useState<boolean | null>(null);
    const [checkError, setCheckError] = useState<string | null>(null);

    // The map may replace a file that people with its link can read. Do not publish access keys
    // before the user has seen the warning.
    useEffect(() => {
      setIsPublic(null);
      setCheckError(null);
      if (!provider || !hasExposedKeys) {
        return;
      }
      let cancelled = false;
      Promise.resolve(provider.isMapPublic?.({title, fileName}))
        .then(result => !cancelled && setIsPublic(Boolean(result)))
        .catch(error => !cancelled && setCheckError(error?.message ?? String(error)));
      return () => {
        cancelled = true;
      };
    }, [provider, hasExposedKeys, title, fileName]);

    const error = providerError || checkError;

    const confirmButton = useMemo(
      () => ({
        ...CONFIRM_BUTTON,
        disabled: !provider || (hasExposedKeys && isPublic === null)
      }),
      [provider, hasExposedKeys, isPublic]
    );

    return (
      <ImageModalContainer
        provider={provider}
        onUpdateImageSetting={onUpdateImageSetting}
        cleanupExportImage={cleanupExportImage}
      >
        <StyledOverwriteMapModal className="overwrite-map-modal">
          {isProviderLoading ? (
            <StyledMsg>
              <StyledTitle>
                <FormattedMessage id={'modal.overwriteMap.title'} />
              </StyledTitle>
              <UploadAnimation icon={provider && provider.icon} />
            </StyledMsg>
          ) : (
            <>
              <StyledIcon>
                {provider && provider.icon ? <provider.icon height="64px" /> : null}
              </StyledIcon>
              <StyledMsg className="overwrite-map-msg">
                <StyledTitle>{title} </StyledTitle>
                <FormattedMessage id={'modal.overwriteMap.alreadyExists'} values={{mapSaved}} />
              </StyledMsg>
              {hasExposedKeys && isPublic ? (
                <ExportMapNotice>
                  <FormattedMessage
                    id="modal.exportMap.publish.exposedKeys"
                    values={{names: exposedKeySources.join(', ')}}
                  />
                </ExportMapNotice>
              ) : null}
              {error ? <ErrorDisplay error={error} /> : null}
            </>
          )}
        </StyledOverwriteMapModal>
        <ModalFooter
          cancel={onCancel}
          confirm={() => provider && onConfirm(provider)}
          confirmButton={confirmButton}
        />
      </ImageModalContainer>
    );
  };
  return OverwriteMapModal;
};

export const OverwriteMapModal = OverwriteMapModalFactory();
export default OverwriteMapModalFactory;
