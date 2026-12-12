// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import classnames from 'classnames';
import styled from 'styled-components';
import {Icons, ModalTabLabel} from '@kepler.gl/components';
import {media} from '@kepler.gl/styles';
import {FormattedMessage} from 'react-intl';

import {ASSETS_URL} from '../../constants/default-settings';

const StyledMapIcon = styled.div`
  background-image: url('${ASSETS_URL}icon-demo-map.jpg');
  background-repeat: no-repeat;
  background-size: 64px 48px;
  width: 64px;
  height: 48px;
  border-radius: 2px;

  ${media.portable`
    display: none;
  `};
`;

const StyledTrySampleData = styled.div`
  display: flex;
  margin-bottom: 0px;
  margin-left: 84px;
  padding-bottom: 9px;
  flex-grow: 1;
  justify-content: flex-end;
  color: ${props => props.theme.subtextColorLT};
  border-bottom: 3px solid transparent;

  .demo-map-title {
    margin-left: 16px;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;

    ${media.portable`
      justify-content: flex-start;
      margin-left: 0;
      padding-top: 16px;
    `};
  }

  .load-data-modal__tab__item.active {
    color: ${props => props.theme.textColorLT};
    border-bottom: 3px solid ${props => props.theme.textColorLT};
    font-weight: 500;
  }

  .demo-map-label {
    font-size: 11px;

    ${media.portable`
      display: none;
    `};
  }

  .demo-map-action {
    display: flex;
    font-size: 14px;
    align-items: center;
    color: ${props => props.theme.subtextColorLT};
    cursor: pointer;

    ${media.portable`
      font-size: 12px;
    `};

    &:hover {
      color: ${props => props.theme.textColorLT};
    }

    svg {
      margin-left: 10px;
    }
  }
`;

const SampleMapsTab = ({onClick, className}) => {
  return (
    <StyledTrySampleData className={classnames('try-sample-data', className)}>
      <StyledMapIcon className="demo-map-icon" />
      <div className="demo-map-title">
        <div className="demo-map-label">
          <FormattedMessage id={'sampleMapsTab.noData'} defaultMessage="No Data" />
        </div>
        <div className="demo-map-action" onClick={onClick}>
          <ModalTabLabel id="sampleMapsTab.trySampleData" defaultMessage="Sample Maps" />
          <Icons.ArrowRight height="16px" />
        </div>
      </div>
    </StyledTrySampleData>
  );
};

export default SampleMapsTab;
