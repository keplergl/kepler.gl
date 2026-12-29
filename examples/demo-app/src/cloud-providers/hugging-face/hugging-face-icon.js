// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Simple smiling face, not the official Hugging Face logo.
import React from 'react';
import {Icons} from '@kepler.gl/components';

const HuggingFaceIcon = props => (
  <Icons.IconWrapper
    height="16px"
    predefinedClassName="data-ex-icons-hugging-face"
    {...props}
    viewBox="0 0 64 64"
  >
    <circle cx="32" cy="32" r="28" fill="#ffd21e" />
    <circle cx="22" cy="27" r="4" fill="#3a3b45" />
    <circle cx="42" cy="27" r="4" fill="#3a3b45" />
    <path d="M20 38a12 11 0 0 0 24 0z" fill="#3a3b45" />
  </Icons.IconWrapper>
);

export default HuggingFaceIcon;
