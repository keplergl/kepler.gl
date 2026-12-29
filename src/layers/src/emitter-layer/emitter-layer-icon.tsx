// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {Base, BaseProps} from '../base';

const EmitterLayerIcon: React.FC<Partial<BaseProps>> = ({
  height = '16px',
  predefinedClassName = 'emitter-layer-icon',
  ...props
}) => (
  <Base height={height} predefinedClassName={predefinedClassName} viewBox="0 0 64 64" {...props}>
    <path d="M24 36 H40 L58 60 H6 Z" />
    <circle cx="32" cy="27" r="5" />
    <circle cx="25" cy="16" r="6" opacity="0.7" />
    <circle cx="40" cy="11" r="8" opacity="0.5" />
    <circle cx="16" cy="29" r="2.5" />
    <circle cx="49" cy="28" r="2.5" />
  </Base>
);

export default EmitterLayerIcon;
