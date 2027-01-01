// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, ReactNode, Suspense} from 'react';

type LazyBoundaryProps = {
  children: ReactNode;
  /** Shown when the lazy content cannot be loaded. */
  message: string;
};

/**
 * Wraps `React.lazy` content. A chunk can fail to load when the user is offline, or when a new
 * version was deployed after the page was opened. Without a boundary that error would unmount
 * the whole app and lose the user's map.
 */
export default class LazyBoundary extends Component<LazyBoundaryProps, {failed: boolean}> {
  state = {failed: false};

  static getDerivedStateFromError() {
    return {failed: true};
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert" style={{padding: 16, color: '#fff', backgroundColor: '#29323c'}}>
          {this.props.message}
        </div>
      );
    }
    return <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}
