// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component} from 'react';
import Base, {BaseProps} from './base';

export default class Lasso extends Component<Partial<BaseProps>> {
  static defaultProps = {
    height: '16px',
    predefinedClassName: 'data-ex-icons-lasso',
    viewBox: '0 0 22 18'
  };

  render() {
    return (
      <Base {...this.props}>
        <path
          d="M7 12.5C3.7 11.6 1.5 9.6 1.5 7C1.5 3.7 5.9 1.5 11 1.5C16.1 1.5 20.5 3.7 20.5 7C20.5 10.3 16.1 12.5 11 12.5C9.6 12.5 8.2 12.3 7 12.5Z"
          stroke="currentColor"
          fill="transparent"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M7 12.5C5.5 13.4 5.2 14.9 6.2 16.5"
          stroke="currentColor"
          fill="transparent"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="7" cy="12.5" r="1.75" />
      </Base>
    );
  }
}
