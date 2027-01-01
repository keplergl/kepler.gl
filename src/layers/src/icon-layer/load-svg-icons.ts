// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import Window from 'global/window';
import type {SvgIcon} from '@kepler.gl/utils';

const requests = new Map<string, Promise<SvgIcon[]>>();

/**
 * Loads an icon file once per page. Icon layers are created repeatedly, also to probe a new dataset
 * for default layers, and each of them needs the same file. The icons are shared between the
 * layers, so they must not be mutated. A failed load is forgotten, so that the next layer retries.
 */
export function loadSvgIcons(url: string): Promise<SvgIcon[]> {
  const pending = requests.get(url);
  if (pending) {
    return pending;
  }

  const request: Promise<SvgIcon[]> = Window.fetch(url, {
    method: 'GET',
    mode: 'cors',
    cache: 'no-cache'
  })
    .then(response => {
      if (!response.ok) {
        throw new Error(`Failed to load icons from ${url}: ${response.status}`);
      }
      return response.json();
    })
    .then((parsed: {svgIcons?: SvgIcon[]} = {}) => parsed.svgIcons || [])
    .catch(error => {
      requests.delete(url);
      throw error;
    });
  requests.set(url, request);
  return request;
}
