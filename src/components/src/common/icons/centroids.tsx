// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component} from 'react';
import Base, {BaseProps} from './base';

export default class Centroids extends Component<Partial<BaseProps>> {
  static defaultProps = {
    height: '16px',
    viewBox: '0 0 16 16',
    predefinedClassName: 'data-ex-icons-centroids'
  };

  render() {
    return (
      <Base {...this.props}>
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M8 1 15 6.1 12.3 14.5H3.7L1 6.1zM8 2.5 2.4 6.6 4.6 13.3H11.4L13.6 6.6z"
        />
        <circle cx="8" cy="8.4" r="2" />
      </Base>
    );
  }
}
