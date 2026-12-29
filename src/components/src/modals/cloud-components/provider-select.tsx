// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import CloudTile from '../cloud-tile';
import React from 'react';
import styled from 'styled-components';
import {Provider} from '@kepler.gl/cloud-providers';
import {dataTestIds} from '@kepler.gl/constants';

const StyledProviderSection = styled.div.attrs({
  className: 'provider-selection'
})<{$compact: boolean}>`
  display: flex;
  flex-direction: ${props => (props.$compact ? 'column' : 'row')};
  gap: 8px;
`;

/** Providers that can hold saved maps, as opposed to only publishing HTML pages. */
export const isStorageProvider = (provider: Provider): boolean =>
  provider.hasPrivateStorage() || provider.hasSharingUrl();

type ProviderSelectProps = {
  cloudProviders: Provider[];
  /** Show each provider as a single row instead of a tall tile */
  compact?: boolean;
};

export const ProviderSelect: React.FC<ProviderSelectProps> = ({
  cloudProviders = [],
  compact = false
}) => (
  <div data-testid={dataTestIds.providerSelect} style={compact ? {width: '100%'} : undefined}>
    {cloudProviders.length ? (
      <StyledProviderSection $compact={compact}>
        {cloudProviders.map(provider => (
          <CloudTile key={provider.name} provider={provider} compact={compact} />
        ))}
      </StyledProviderSection>
    ) : (
      <p>No storage provider available</p>
    )}
  </div>
);
