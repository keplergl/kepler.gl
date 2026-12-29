// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {PropsWithChildren, useCallback, useEffect, useState} from 'react';
import {FILE_CONFLICT_MSG, Provider, PublishedPage} from '@kepler.gl/cloud-providers';
import {FormattedMessage} from '@kepler.gl/localization';
import {useIntl} from 'react-intl';

import {CloudListProvider, useCloudListProvider} from '../../hooks/use-cloud-list-provider';
import {ProviderSelect} from '../cloud-components/provider-select';
import {SharingUrl} from '../share-map-modal';
import StatusPanel from '../status-panel';
import {ExportMapHelp, ExportMapLink, ExportMapNotice, StyledExportMapSection} from './components';

export type OnPublishHtml = (
  provider: Provider,
  options: {overwrite: boolean}
) => Promise<PublishedPage>;

type PublishAttempt = {
  provider: Provider;
  status: 'publishing' | 'conflict' | 'published' | 'error';
  page?: PublishedPage;
  error?: string;
  /** Name that is already taken. Replacing is only confirmed for this name. */
  conflictName?: string;
};

/**
 * Offers only the providers that can publish pages, with a selection of their own:
 * a provider that only publishes pages must not become the selected provider
 * of the save, load and share dialogs.
 */
export const PublishHtmlProvider: React.FC<PropsWithChildren> = ({children}) => {
  const {cloudProviders} = useCloudListProvider();
  // Providers are duck-typed by some host apps, so the hook may be missing.
  const publishers = cloudProviders.filter(provider => provider.canPublishHtml?.());

  return <CloudListProvider providers={publishers}>{children}</CloudListProvider>;
};

/**
 * State of publishing the map with the provider selected in `PublishHtmlProvider`
 * @param onPublish publishes the page
 * @param pageName name the page will be published under
 */
export function usePublishHtml(onPublish?: OnPublishHtml, pageName = '') {
  const {provider, cloudProviders} = useCloudListProvider();
  const [lastAttempt, setLastAttempt] = useState<PublishAttempt | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const attempt = lastAttempt?.provider === provider ? lastAttempt : null;

  // Logging out deselects the provider, and the next login may be another account:
  // it must not inherit a confirmed replacement or a published page.
  useEffect(() => setLastAttempt(null), [provider]);

  const isConflict = attempt?.status === 'conflict' && attempt.conflictName === pageName;

  const publish = useCallback(async () => {
    if (!provider || !onPublish) {
      return;
    }
    const started: PublishAttempt = {provider, status: 'publishing'};
    // Ignore the result when the provider or account has changed, or another attempt has started
    const finish = (result: Omit<PublishAttempt, 'provider'>) =>
      setLastAttempt(current => (current === started ? {provider, ...result} : current));

    setLastAttempt(started);
    try {
      finish({status: 'published', page: await onPublish(provider, {overwrite: isConflict})});
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === FILE_CONFLICT_MSG) {
        finish({status: 'conflict', conflictName: pageName});
      } else {
        finish({status: 'error', error: message});
        setFailedAttempts(count => count + 1);
      }
    }
  }, [isConflict, onPublish, pageName, provider]);

  return {
    canPublish: Boolean(onPublish && cloudProviders.length),
    attempt,
    provider,
    isPublishing: attempt?.status === 'publishing',
    isConflict,
    page: attempt?.page,
    error: attempt?.error,
    failedAttempts,
    publish
  };
}

type PublishResultProps = Pick<
  ReturnType<typeof usePublishHtml>,
  'provider' | 'isPublishing' | 'isConflict' | 'page' | 'error'
> & {
  /** Blocks publishing: the page would open without a basemap */
  isMapboxTokenMissing?: boolean;
};

/** What prevents publishing, its progress and its result. Shown next to the Publish button. */
export const PublishResult: React.FC<PublishResultProps> = ({
  provider,
  isPublishing,
  isConflict,
  page,
  error,
  isMapboxTokenMissing
}) => (
  <>
    {isMapboxTokenMissing || isConflict ? (
      <StyledExportMapSection>
        <div className="description" />
        <div className="selection">
          {isMapboxTokenMissing ? (
            <ExportMapNotice>
              <FormattedMessage id="modal.exportMap.publish.tokenRequired" />
            </ExportMapNotice>
          ) : null}
          {isConflict ? (
            <ExportMapNotice>
              <FormattedMessage id="modal.exportMap.publish.conflict" />
            </ExportMapNotice>
          ) : null}
        </div>
      </StyledExportMapSection>
    ) : null}
    {isPublishing || error ? (
      <StatusPanel isLoading={isPublishing} error={error} providerIcon={provider?.icon} />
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

export const PublishHelp: React.FC = () => {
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

type PublishAccountProps = {
  /** Names of the datasets, layers and map styles that put access keys into the page */
  exposedKeySources?: string[];
  failedAttempts: number;
};

/** Selects the account to publish with, and tells what becomes public. */
export const PublishAccount: React.FC<PublishAccountProps> = ({
  exposedKeySources = [],
  failedAttempts
}) => {
  const {cloudProviders} = useCloudListProvider();

  return (
    <StyledExportMapSection>
      <div className="description">
        <div className="title">
          <FormattedMessage id="modal.exportMap.publish.title" />
        </div>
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
  );
};
