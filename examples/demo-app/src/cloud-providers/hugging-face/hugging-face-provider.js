// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import Window from 'global/window';
import {Provider} from '@kepler.gl/cloud-providers';
import {generateHashIdFromString} from '@kepler.gl/utils';

import HuggingFaceIcon from './hugging-face-icon';
import {loginToHuggingFace} from './hugging-face-login';
import {getMapLoaderHtml} from './hugging-face-map-loader';

const NAME = 'hugging-face';
const DISPLAY_NAME = 'Hugging Face';
const HUB_URL = 'https://huggingface.co';
const STORAGE_KEY = 'hugging-face';
const DEFAULT_PAGE_NAME = 'kepler-map';
// Repo names allow 96 characters, but owner and name also share one 63 character DNS label.
const MAX_REPO_NAME = 40;
const SESSION_EXPIRED = 'Hugging Face session expired. Please log in again.';
const PAGE_PATH = 'index.html';
const LARGE_MAP_PATH = 'map.html';
// Hugging Face moves files over 10 MB to a CDN that makes browsers download a page instead of
// showing it. Stay below that limit: it is not documented exactly.
const MAX_PAGE_SIZE = 9 * 1000 * 1000;

/**
 * Turn a map title into a valid repo name: `My map (v2).html` -> `my-map-v2`.
 * A title that does not fit (non-Latin letters, or too long) gets a hash of the full title,
 * so that different maps do not end up under the same address and replace each other.
 * The name becomes part of the page's host name, where Chrome reads `kepler-gl` as an imitation
 * of kepler.gl and shows a "looks fake" warning instead of the map, so it is shortened to `kepler`.
 */
export function getRepoName(name = '') {
  const title = name
    .replace(/\.html?$/i, '')
    .trim()
    .toLowerCase();
  const latin = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const slug = toSlug(latin);
  // Dropped punctuation and spaces do not count as a loss
  const isLossy = /[^\p{ASCII}\p{P}\p{Z}]/u.test(latin) || slug.length > MAX_REPO_NAME;
  const suffix = isLossy
    ? `-${generateHashIdFromString(title.normalize('NFC')).replace('-', '')}`
    : '';

  return (
    toSlug(slug.slice(0, MAX_REPO_NAME - suffix.length)).replace(/\bkepler-gl\b/g, 'kepler') ||
    DEFAULT_PAGE_NAME
  ).concat(suffix);
}

function toSlug(text) {
  return text.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Space settings live in the YAML header of its README. JSON strings are valid YAML. */
function getReadme(title) {
  return `---
title: ${JSON.stringify(title)}
emoji: 🗺️
colorFrom: blue
colorTo: indigo
sdk: static
app_file: index.html
pinned: false
---

Interactive map made with [kepler.gl](https://kepler.gl).
`;
}

/** A page that is too large to be shown directly is stored next to a small page that loads it. */
function getPageFiles(html, title) {
  const page = new Blob([html], {type: 'text/html'});
  if (page.size <= MAX_PAGE_SIZE) {
    return [{path: PAGE_PATH, content: page}];
  }
  const loader = new Blob([getMapLoaderHtml(title, LARGE_MAP_PATH)], {type: 'text/html'});
  return [
    {path: PAGE_PATH, content: loader},
    {path: LARGE_MAP_PATH, content: page}
  ];
}

/**
 * Publishes exported HTML maps as public static Hugging Face Spaces.
 * It does not store maps, so it is not offered in the save, load and share dialogs.
 */
export default class HuggingFaceProvider extends Provider {
  constructor(clientId) {
    super({name: NAME, displayName: DISPLAY_NAME, icon: HuggingFaceIcon});
    this.clientId = clientId;
    this._loginController = null;
    this._currentLogin = null;
    // Spaces that were created, but whose first upload has not succeeded yet
    this._unfinishedSpaces = new Set();
  }

  hasPrivateStorage() {
    return false;
  }

  hasSharingUrl() {
    return false;
  }

  canPublishHtml() {
    return Boolean(this.clientId);
  }

  login() {
    // The user may close the popup and try again: the latest attempt settles the earlier ones
    this._loginController?.abort();
    const controller = new AbortController();
    this._loginController = controller;
    this._currentLogin = this._login(controller.signal).catch(err => {
      if (controller.signal.aborted) {
        return this._currentLogin;
      }
      throw err;
    });
    return this._currentLogin;
  }

  async _login(signal) {
    const result = await loginToHuggingFace(this.clientId, signal);
    const session = {
      token: result.accessToken,
      expiresAt: result.accessTokenExpiresAt.getTime(),
      username: result.userInfo.preferred_username,
      user: {
        name: result.userInfo.preferred_username,
        email: result.userInfo.email || '',
        thumbnail: result.userInfo.picture
      }
    };
    Window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(session));
    return session.user;
  }

  async logout() {
    const session = this._getSession();
    Window.localStorage?.removeItem(STORAGE_KEY);
    if (session) {
      try {
        await fetch(`${HUB_URL}/oauth/revoke`, {
          method: 'POST',
          body: new URLSearchParams({token: session.token, client_id: this.clientId})
        });
      } catch (err) {
        // The local session is gone either way, and the token expires on its own
      }
    }
  }

  async getUser() {
    return this._getSession()?.user || null;
  }

  async getAccessToken() {
    return this._getSession()?.token || null;
  }

  async publishHtml(params) {
    const session = this._getSession();
    if (!session) {
      throw new Error(SESSION_EXPIRED);
    }
    try {
      return await this._publish(session, params);
    } catch (err) {
      if (err.statusCode === 401) {
        // The token was revoked: forget it, so that the user can log in again.
        // Keep a newer login made during the upload.
        if (this._getSession()?.token === session.token) {
          Window.localStorage?.removeItem(STORAGE_KEY);
        }
        throw new Error(SESSION_EXPIRED);
      }
      throw err;
    }
  }

  async _publish(session, {html, name, overwrite = false}) {
    const {commit, createRepo, fileExists} = await import('@huggingface/hub');
    const {token: accessToken, username} = session;
    const id = `${username}/${getRepoName(name)}`;
    const repo = {type: 'space', name: id};
    const title = name || DEFAULT_PAGE_NAME;
    let isReplacing = false;

    try {
      await createRepo({repo, accessToken, sdk: 'static', visibility: 'public'});
      this._unfinishedSpaces.add(id);
    } catch (err) {
      if (err.statusCode !== 409) {
        throw err;
      }
      // There is no page to replace yet when an earlier upload failed
      if (!overwrite && !this._unfinishedSpaces.has(id)) {
        throw this.getFileConflictError();
      }
      isReplacing = true;
    }

    const files = [
      {path: 'README.md', content: new Blob([getReadme(title)])},
      ...getPageFiles(html, title)
    ];
    const operations = files.map(file => ({operation: 'addOrUpdate', ...file}));
    // Data of a replaced large map must not stay public next to the new page
    if (
      isReplacing &&
      !files.some(({path}) => path === LARGE_MAP_PATH) &&
      (await fileExists({repo, path: LARGE_MAP_PATH, accessToken}))
    ) {
      operations.push({operation: 'delete', path: LARGE_MAP_PATH});
    }

    await commit({repo, accessToken, title: 'Publish map from kepler.gl', operations});
    this._unfinishedSpaces.delete(id);

    const managementUrl = `${HUB_URL}/spaces/${id}`;
    return {url: (await this._getPageUrl(id, accessToken)) || managementUrl, managementUrl};
  }

  /** Hugging Face picks the page host name, so ask for it instead of guessing. */
  async _getPageUrl(id, accessToken) {
    try {
      const response = await fetch(`${HUB_URL}/api/spaces/${id}`, {
        headers: {Authorization: `Bearer ${accessToken}`}
      });
      const {host} = response.ok ? await response.json() : {};
      return host || null;
    } catch (err) {
      // The map is already published: do not report a failure
      return null;
    }
  }

  _getSession() {
    try {
      const session = JSON.parse(Window.localStorage?.getItem(STORAGE_KEY));
      return session?.expiresAt > Date.now() ? session : null;
    } catch (err) {
      return null;
    }
  }
}
