// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {Base, BaseProps} from '../base';

const ArcGISImageLayerIcon: React.FC<Partial<BaseProps>> = ({
  height = '16px',
  predefinedClassName = 'arcgis-image-layer-icon',
  totalColor = 2,
  viewBox = '0 0 30 30',
  ...props
}) => (
  <Base
    height={height}
    predefinedClassName={predefinedClassName}
    totalColor={totalColor}
    viewBox={viewBox}
    {...props}
  >
    <path
      d="M14.7595 12.2358L1 19.9828L15.2405 28L29 20.2536L14.7595 12.2358Z"
      fill="currentColor"
    />
    <path
      d="M14.7595 7.66919L1 15.4156L15.2405 23.4334L29 15.687L14.7595 7.66919Z"
      fill="#9DA0B9"
    />
    <path d="M14.7595 2L1 9.74639L15.2405 17.7636L29 10.0172L14.7595 2Z" fill="#BFC0D1" />
    <circle cx="15" cy="15" r="6.5" fill="currentColor" />
    <path
      d="M8.5 15H21.5M15 8.5C12 11.5 12 18.5 15 21.5M15 8.5C18 11.5 18 18.5 15 21.5"
      fill="none"
      stroke="white"
    />
  </Base>
);

export default ArcGISImageLayerIcon;
