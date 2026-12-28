// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useState} from 'react';
import {FILE_CONFLICT_MSG, Provider, PublishedPage} from '@kepler.gl/cloud-providers';
import {FormattedMessage} from '@kepler.gl/localization';
import {useIntl} from 'react-intl';

import {Button} from '../../common/styled-components';
import {CloudListProvider, useCloudListProvider} from '../../hooks/use-cloud-list-provider';
import {ProviderSelect} from '../cloud-components/provider-select';
import {SharingUrl} from '../share-map-modal';
import StatusPanel from '../status-panel';
import {
  CollapsibleExportMapSection,
  ExportMapHelp,
  ExportMapLink,
  ExportMapNotice,
  StyledExportMapSection
} from './components';

export type OnPublishHtml = (
  provider: Provider,
  options: {overwrite: boolean}
) => Promise<PublishedPage>;

type PublishHtmlMapProps = {
  onPublish: OnPublishHtml;
  /** Name the page will be published under */
  pageName?: string;
  /** Names of the datasets, layers and map styles that put access keys into the page */
  exposedKeySources?: string[];
  /** Blocks publishing: the page would open without a basemap */
  isMapboxTokenMissing?: boolean;
};

type PublishState = {
  status: 'idle' | 'publishing' | 'conflict' | 'published' | 'error';
  page?: PublishedPage;
  error?: string;
  /** Name that is already taken. Replacing is only confirmed for this name. */
  conflictName?: string;
};

const IDLE: PublishState = {status: 'idle'};

const PublishControls: React.FC<
  Omit<PublishHtmlMapProps, 'exposedKeySources'> & {provider: Provider; onError: () => void}
> = ({provider, onPublish, onError, pageName = '', isMapboxTokenMissing}) => {
  const [{status, page, error, conflictName}, setState] = useState<PublishState>(IDLE);
  const isPublishing = status === 'publishing';
  const isConflict = status === 'conflict' && conflictName === pageName;

  const publish = useCallback(async () => {
    setState({status: 'publishing'});
    try {
      setState({
        status: 'published',
        page: await onPublish(provider, {overwrite: isConflict})
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === FILE_CONFLICT_MSG) {
        setState({status: 'conflict', conflictName: pageName});
      } else {
        setState({status: 'error', error: message});
        onError();
      }
    }
  }, [isConflict, onError, onPublish, pageName, provider]);

  return (
    <>
      <StyledExportMapSection>
        <div className="description" />
        <div className="selection">
          <Button onClick={publish} disabled={isPublishing || isMapboxTokenMissing}>
            <FormattedMessage
              id={
                isConflict ? 'modal.exportMap.publish.replace' : 'modal.exportMap.publish.publish'
              }
            />
          </Button>
          {isConflict ? (
            <>
              <Button link onClick={() => setState(IDLE)}>
                <FormattedMessage id="modal.button.defaultCancel" />
              </Button>
              <ExportMapNotice>
                <FormattedMessage id="modal.exportMap.publish.conflict" />
              </ExportMapNotice>
            </>
          ) : null}
        </div>
      </StyledExportMapSection>
      {isPublishing || error ? (
        <StatusPanel isLoading={isPublishing} error={error} providerIcon={provider.icon} />
      ) : null}
      {page ? (
        <StyledExportMapSection>
          <div className="description">
            <div className="title">
              <FormattedMessage id="modal.exportMap.publish.published" />
            </div>
          </div>
          <div className="selection">
            <SharingUrl key={page.url} url={page.url} />
            {page.managementUrl ? (
              <ExportMapLink href={page.managementUrl}>
                <FormattedMessage id="modal.exportMap.publish.manage" />
              </ExportMapLink>
            ) : null}
          </div>
        </StyledExportMapSection>
      ) : null}
    </>
  );
};

const PublishHelp: React.FC = () => {
  const intl = useIntl();

  return (
    <ExportMapHelp
      id="export-map-publish-help"
      label={intl.formatMessage({id: 'modal.exportMap.publish.helpLabel'})}
    >
      {['how', 'what', 'keys', 'after'].map(topic => (
        <div key={topic}>
          <strong>
            <FormattedMessage id={`modal.exportMap.publish.${topic}Title`} />:
          </strong>{' '}
          <FormattedMessage id={`modal.exportMap.publish.${topic}Help`} />
        </div>
      ))}
    </ExportMapHelp>
  );
};

const PublishSection: React.FC<PublishHtmlMapProps> = ({exposedKeySources = [], ...props}) => {
  const {provider, cloudProviders} = useCloudListProvider();
  const [failedAttempts, setFailedAttempts] = useState(0);
  const onError = useCallback(() => setFailedAttempts(count => count + 1), []);

  return (
    <CollapsibleExportMapSection
      id="export-map-publish"
      title={<FormattedMessage id="modal.exportMap.publish.title" />}
      help={<PublishHelp />}
      keepMounted
    >
      <StyledExportMapSection>
        <div className="description">
          <div className="subtitle">
            <FormattedMessage id="modal.exportMap.publish.subtitle" />
          </div>
        </div>
        <div className="selection">
          {/* The session may have expired: remount after a failure to check it, and offer Login */}
          <ProviderSelect key={failedAttempts} cloudProviders={cloudProviders} compact />
          <ExportMapNotice>
            <FormattedMessage id="modal.exportMap.publish.warning" />
          </ExportMapNotice>
          {props.isMapboxTokenMissing ? (
            <ExportMapNotice>
              <FormattedMessage id="modal.exportMap.publish.tokenRequired" />
            </ExportMapNotice>
          ) : null}
          {exposedKeySources.length ? (
            <ExportMapNotice>
              <FormattedMessage
                id="modal.exportMap.publish.exposedKeys"
                values={{names: exposedKeySources.join(', ')}}
              />
            </ExportMapNotice>
          ) : null}
        </div>
      </StyledExportMapSection>
      {provider ? (
        <PublishControls key={provider.name} provider={provider} onError={onError} {...props} />
      ) : null}
    </CollapsibleExportMapSection>
  );
};

/**
 * Publishes the exported HTML map with any cloud provider that supports it.
 * Provider selection is scoped to this section: a provider that only publishes pages
 * must not become the selected provider of the save, load and share dialogs.
 */
const PublishHtmlMap: React.FC<PublishHtmlMapProps> = props => {
  const {cloudProviders} = useCloudListProvider();
  // Providers are duck-typed by some host apps, so the hook may be missing.
  const publishers = cloudProviders.filter(provider => provider.canPublishHtml?.());

  return publishers.length ? (
    <CloudListProvider providers={publishers}>
      <PublishSection {...props} />
    </CloudListProvider>
  ) : null;
};

export default PublishHtmlMap;
