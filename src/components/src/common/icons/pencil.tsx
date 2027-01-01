// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component} from 'react';
import Base, {BaseProps} from './base';

/** Solid pencil that stays readable at small sizes. */
export default class Pencil extends Component<Partial<BaseProps>> {
  static defaultProps = {
    height: '16px',
    viewBox: '0 0 16 16',
    predefinedClassName: 'data-ex-icons-pencil'
  };

  render() {
    return (
      <Base {...this.props}>
        <path d="M2 11.2 9.8 3.4l2.8 2.8L4.8 14H2z" />
        <path d="m10.9 2.3 1-1a.8.8 0 0 1 1.1 0l1.7 1.7a.8.8 0 0 1 0 1.1l-1 1z" />
      </Base>
    );
  }
}
