// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';

/** Returns the native inert attribute for the host's React version. */
export function getInertAttribute(enabled: boolean): React.HTMLAttributes<HTMLElement>['inert'] {
  if (!enabled) {
    return undefined;
  }
  // React 18 forwards inert as an unknown string attribute. React 19 recognizes it as
  // a boolean, and removes it (with a warning) if given the empty string.
  return parseInt(React.version, 10) < 19 ? ('' as unknown as boolean) : true;
}
