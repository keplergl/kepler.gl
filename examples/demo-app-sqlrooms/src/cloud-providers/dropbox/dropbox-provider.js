// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// DROPBOX
import {Dropbox} from 'dropbox';
import Window from 'global/window';
import DropboxIcon from './dropbox-icon';
import {DEMO_BASE_PATH, MAP_URI} from '../../constants/default-settings';
import {KEPLER_FORMAT, Provider} from '@kepler.gl/cloud-providers';
import {omitLayerApiKeys} from '@kepler.gl/utils';

// Ends the title and the file name of shared copies
const SHARED_SUFFIX = ' (shared)';
const DEFAULT_TITLE = 'Untitled Map';
const NAME = 'dropbox';
const DISPLAY_NAME = 'Dropbox';
const DOMAIN = 'www.dropbox.com';
const KEPLER_DROPBOX_FOLDER_LINK = `//${DOMAIN}/home/Apps`;
const CORS_FREE_DOMAIN = 'dl.dropboxusercontent.com';
const PRIVATE_STORAGE_ENABLED = true;
const SHARING_ENABLED = true;
const MAX_THUMBNAIL_BATCH = 25;
const IMAGE_URL_PREFIX = 'data:image/gif;base64,';

function parseQueryString(query) {
  const searchParams = new URLSearchParams(query);
  const params = {};
  for (const p of searchParams) {
    if (p && p.length === 2 && p[0]) params[p[0]] = p[1];
  }

  return params;
}

function isConfigFile(err) {
  const summary = err.error && err.error.error_summary;
  return typeof summary === 'string' && Boolean(summary.match(/path\/conflict\/file\//g));
}

export default class DropboxProvider extends Provider {
  constructor(clientId, appName) {
    super({name: NAME, displayName: DISPLAY_NAME, icon: DropboxIcon});
    // All cloud-providers providers must implement the following properties

    this.clientId = clientId;
    this.appName = appName;

    this._folderLink = `${KEPLER_DROPBOX_FOLDER_LINK}/${appName}`;
    this._path = '';

    // Initialize Dropbox API
    this._initializeDropbox();
  }

  /**
   * This method will handle the oauth flow by performing the following steps:
   * - Opening a new window
   * - Subscribe to message channel
   * - Receive the token when ready
   * - Close the opened tab
   */
  async login() {
    return new Promise((resolve, reject) => {
      const link = this._authLink();
      const authWindow = Window.open(link, '_blank', 'width=1024,height=716');

      if (!authWindow) {
        reject(new Error('Dropbox login popup was blocked'));
        return;
      }

      let settled = false;
      let closePoll = null;

      const cleanup = () => {
        Window.removeEventListener('message', handleToken);
        if (closePoll !== null) {
          Window.clearInterval(closePoll);
          closePoll = null;
        }
      };

      const settleReject = err => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      };

      const handleToken = async event => {
        // Skip react-devtools / cross-origin noise
        if (event.origin !== Window.location.origin || !event.data?.token) {
          return;
        }
        if (settled) {
          return;
        }

        // Mark settled before closing the popup so the close poll does not treat
        // a successful login as a cancel.
        settled = true;
        cleanup();
        try {
          authWindow.close();
        } catch (err) {
          // ignore
        }

        const {token} = event.data;
        if (!token) {
          reject(new Error('Failed to login to Dropbox'));
          return;
        }

        try {
          this._dropbox.setAccessToken(token);
          const user = await this.getUser();

          if (Window.localStorage) {
            Window.localStorage.setItem(
              'dropbox',
              JSON.stringify({
                // dropbox token doesn't expire unless revoked by the user
                token,
                user,
                timestamp: new Date()
              })
            );
          }

          resolve(user);
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      };

      closePoll = Window.setInterval(() => {
        if (!settled && authWindow.closed) {
          settleReject(new Error('Dropbox login was cancelled'));
        }
      }, 500);

      Window.addEventListener('message', handleToken);
    });
  }

  /**
   * returns a list of maps
   */
  async listMaps() {
    // list files
    try {
      const token = this.getAccessToken();
      if (!token) {
        throw new Error('Not logged in to Dropbox');
      }
      // https://dropbox.github.io/dropbox-sdk-js/Dropbox.html#filesListFolder__anchor
      const response = await this._dropbox.filesListFolder({
        path: `${this._path}`
      });
      const {pngs, visualizations} = this._parseEntries(response);
      // https://dropbox.github.io/dropbox-sdk-js/Dropbox.html#filesGetThumbnailBatch__anchor
      // up to 25 per request
      // TODO: implement pagination, so we don't need to get all the thumbs all at once
      const thumbnails = await Promise.all(this._getThumbnailRequests(pngs)).then(results =>
        results.reduce((accu, r) => [...accu, ...(r.entries || [])], [])
      );

      // append to visualizations
      (thumbnails || []).forEach(thb => {
        if (thb['.tag'] === 'success' && thb.thumbnail) {
          const matchViz = visualizations[pngs[thb.metadata.id] && pngs[thb.metadata.id].name];
          if (matchViz) {
            matchViz.thumbnail = `${IMAGE_URL_PREFIX}${thb.thumbnail}`;
          }
        }
      });

      // dropbox returns
      return Object.values(visualizations).reverse();
    } catch (error) {
      // made the error message human readable for provider updater
      throw this._handleDropboxError(error);
    }
  }

  /**
   * Saving over a file with a public link changes what people with the link can read
   */
  async isMapPublic(params) {
    return Boolean(await this._findSharedLink(`${this._getBasePath(params)}.json`));
  }

  /**
   *
   * @param mapData map data and config in one json object {map: {datasets: Array<Object>, config: Object, info: Object}
   * @param blob json file blob to upload
   */
  async uploadMap({mapData, options = {}}) {
    const {isPublic} = options;
    const {map, thumbnail} = mapData;

    const title = (map.info && map.info.title) || DEFAULT_TITLE;
    const basePath = this._getBasePath({title, fileName: options.fileName});
    let path = `${basePath}.json`;
    let fileContent = map;
    if (isPublic || options.overwrite) {
      const isShared = Boolean(await this._findSharedLink(path));
      if (isPublic && !isShared) {
        // Share a separate copy, so that later saves do not change what is public.
        // Maps shared from their saved file keep that file, and with it their link.
        path = `${basePath}${SHARED_SUFFIX}.json`;
        // Maps are saved under their title. If the owner opens this copy and saves it,
        // that must not overwrite the private map.
        fileContent = {...map, info: {...map.info, title: `${title}${SHARED_SUFFIX}`}};
      } else if (!isPublic && isShared) {
        // Anyone with the link can read this file
        fileContent = omitLayerApiKeys(map);
      }
    }
    // FileWriteMode: Selects what to do if the file already exists.
    // Always overwrite if sharing
    const mode = options.overwrite || isPublic ? 'overwrite' : 'add';
    let metadata;
    try {
      metadata = await this._dropbox.filesUpload({
        path,
        contents: JSON.stringify(fileContent),
        mode
      });
    } catch (err) {
      if (isConfigFile(err)) {
        throw this.getFileConflictError();
      }
      throw this._handleDropboxError(err);
    }

    // save a thumbnail image
    if (thumbnail) {
      await this._dropbox.filesUpload({
        path: path.replace(/\.json$/, '.png'),
        contents: thumbnail,
        mode
      });
    }

    // keep on create shareUrl
    if (isPublic) {
      return await this._shareFile(metadata);
    }

    return {id: metadata.id, path: metadata.path_lower};
  }

  /**
   * download the map content
   * @param loadParams
   */
  async downloadMap(loadParams) {
    try {
      const token = this.getAccessToken();
      if (!token) {
        throw new Error('Not logged in to Dropbox');
      }
      const {path} = loadParams;
      const result = await this._dropbox.filesDownload({path});
      const json = await this._readFile(result.fileBlob);

      return {
        map: json,
        format: KEPLER_FORMAT
      };
    } catch (error) {
      throw this._handleDropboxError(error);
    }
  }

  getUserName() {
    // load user from
    if (Window.localStorage) {
      const jsonString = Window.localStorage.getItem('dropbox');
      return jsonString && JSON.parse(jsonString).user;
    }
    return null;
  }

  async logout() {
    try {
      if (this.getAccessToken()) {
        await this._dropbox.authTokenRevoke();
      }
    } catch (err) {
      // Ignore revoke failures (e.g. already-invalid/expired token)
    }
    this._clearAuth();
  }

  isEnabled() {
    return this.clientId !== null;
  }

  hasPrivateStorage() {
    return PRIVATE_STORAGE_ENABLED;
  }

  hasSharingUrl() {
    return SHARING_ENABLED;
  }

  /**
   * Get the share url of current map, this url can be accessed by anyone
   * @param {boolean} fullUrl
   */
  getShareUrl(fullUrl = true) {
    return fullUrl
      ? `${Window.location.protocol}//${Window.location.host}/${MAP_URI}${this._shareUrl}`
      : `/${MAP_URI}${this._shareUrl}`;
  }

  /**
   * Get the map url of current map, this url can only be accessed by current logged in user
   */
  getMapUrl(loadParams) {
    const {path} = loadParams;
    return path;
  }

  getManagementUrl() {
    return this._folderLink;
  }

  /**
   * Provides the current dropbox auth token. If stored in localStorage is set onto dropbox handler and returned
   * @returns {any}
   */
  getAccessToken() {
    let token = this._dropbox.getAccessToken();
    if (!token && Window.localStorage) {
      const jsonString = Window.localStorage.getItem('dropbox');
      token = jsonString && JSON.parse(jsonString).token;
      if (token) {
        this._dropbox.setAccessToken(token);
      }
    }
    return (token || '') !== '' ? token : null;
  }

  /**
   * This method will extract the auth token from the third party service callback url.
   * @param {object} location the window location provided by react router
   * @returns {?string} the token extracted from the oauth 2 callback URL
   */
  getAccessTokenFromLocation(location) {
    if (!(location && location.hash.length)) {
      return null;
    }
    // dropbox token usually start with # therefore we want to remove the '#'
    const query = Window.location.hash.substring(1);
    return parseQueryString(query).access_token;
  }

  // PRIVATE
  _initializeDropbox() {
    this._dropbox = new Dropbox({fetch: Window.fetch});
    this._dropbox.setClientId(this.clientId);
  }

  _clearAuth() {
    if (Window.localStorage) {
      Window.localStorage.removeItem('dropbox');
    }
    this._initializeDropbox();
  }

  _getErrorSummary(error) {
    return (
      (error && error.error && error.error.error_summary) ||
      (typeof error?.message === 'string' ? error.message : '') ||
      ''
    );
  }

  _isInvalidTokenError(error) {
    const summary = this._getErrorSummary(error);
    // Dropbox may return invalid_access_token or expired_access_token
    return typeof summary === 'string' && /(invalid|expired)_access_token/i.test(summary);
  }

  async getUser() {
    const token = this.getAccessToken();
    if (!token) {
      return null;
    }
    try {
      const response = await this._dropbox.usersGetCurrentAccount();
      return this._getUserFromAccount(response);
    } catch (error) {
      // Stale token in localStorage — treat as logged out so the tile shows Login
      if (this._isInvalidTokenError(error)) {
        this._clearAuth();
        return null;
      }
      throw this._handleDropboxError(error);
    }
  }

  _handleDropboxError(error) {
    if (this._isInvalidTokenError(error)) {
      this._clearAuth();
      return new Error('Dropbox session expired. Please log in again.');
    }

    // dropbox list_folder error
    if (error && error.error && error.error.error_summary) {
      return new Error(`Dropbox Error: ${error.error.error_summary}`);
    }

    return error;
  }

  _readFile(fileBlob) {
    return new Promise((resolve, reject) => {
      const fileReader = new FileReader(fileBlob);
      fileReader.onload = ({target: {result}}) => {
        try {
          const json = JSON.parse(result);
          resolve(json);
        } catch (err) {
          reject(err);
        }
      };

      fileReader.readAsText(fileBlob, 'utf-8');
    });
  }

  // append url after map sharing
  _getMapPermalink(mapLink, fullUrl = true) {
    return fullUrl
      ? `${Window.location.protocol}//${Window.location.host}/${MAP_URI}${mapLink}`
      : `/${MAP_URI}${mapLink}`;
  }

  // append map url after load map from storage, this url is not meant
  // to be directly shared with others
  _getMapPermalinkFromParams({path}, fullURL = true) {
    const mapLink = `${DEMO_BASE_PATH.slice(1)}/map/dropbox?path=${path}`;
    return fullURL
      ? `${Window.location.protocol}//${Window.location.host}/${mapLink}`
      : `/${mapLink}`;
  }

  /**
   * Path of a saved map, without the extension
   */
  _getBasePath({title, fileName}) {
    const mapTitle = title || DEFAULT_TITLE;
    // File name is the download name. The map title stays in info.title.
    const name = (fileName && String(fileName).trim()) || mapTitle;
    const baseName = name.replace(/\.json$/i, '');
    // An opened shared copy can still have the file name of the private map
    const isSharedCopy = mapTitle.endsWith(SHARED_SUFFIX) && !baseName.endsWith(SHARED_SUFFIX);
    return `${this._path}/${baseName}${isSharedCopy ? SHARED_SUFFIX : ''}`;
  }

  /** Get the public link of a file, or null if the file is not shared or does not exist */
  async _findSharedLink(path) {
    try {
      const {links} = await this._dropbox.sharingListSharedLinks({path, direct_only: true});
      return links?.[0] ?? null;
    } catch (error) {
      if (this._getErrorSummary(error).startsWith('path/not_found')) {
        return null;
      }
      throw this._handleDropboxError(error);
    }
  }

  /**
   * It will set access to file to public
   * @param {Object} metadata metadata response from uploading the file
   * @returns {Promise<DropboxTypes.sharing.FileLinkMetadataReference | DropboxTypes.sharing.FolderLinkMetadataReference | DropboxTypes.sharing.SharedLinkMetadataReference>}
   */
  _shareFile(metadata) {
    const shareArgs = {
      path: metadata.path_display || metadata.path_lower
    };

    return this._dropbox
      .sharingListSharedLinks(shareArgs)
      .then(({links} = {}) => {
        if (links && links.length) {
          return links[0];
        }
        return this._dropbox.sharingCreateSharedLinkWithSettings(shareArgs);
      })
      .then(result => {
        // Update URL to avoid CORS issue
        // Unfortunately this is not the ideal scenario but it will make sure people
        // can share dropbox urls with users without the dropbox account (publish on twitter, facebook)
        this._shareUrl = this._overrideUrl(result.url);

        return {
          // the full url to be displayed
          shareUrl: this.getShareUrl(true),
          folderLink: this._folderLink
        };
      });
  }

  /**
   * Generate auth link url to open to be used to handle OAuth2
   * @param {string} path
   */
  _authLink(path = 'auth') {
    const url = this._dropbox.getAuthenticationUrl(
      `${Window.location.origin}/${path}`,
      btoa(JSON.stringify({handler: 'dropbox', origin: Window.location.origin}))
    );
    // SDK has no force_reauthentication option; without it Dropbox may silently
    // re-authorize the same browser session after Kepler logout.
    const sep = String(url).includes('?') ? '&' : '?';
    return `${url}${sep}force_reauthentication=true`;
  }

  /**
   * Override dropbox cloud-providers url
   * https://www.dropbox.com/s/bxwwdb81z0jg7pb/keplergl_2018-11-01T23%3A22%3A43.940Z.json?rlkey=xxx&dl=0
   * ->
   * https://dl.dropboxusercontent.com/s/bxwwdb81z0jg7pb/keplergl_2018-11-01T23%3A22%3A43.940Z.json?rlkey=xxx&dl=0
   * @param metadata
   * @returns {DropboxTypes.sharing.FileLinkMetadataReference}
   */
  _overrideUrl(url) {
    return url ? url.replace(DOMAIN, CORS_FREE_DOMAIN) : null;
  }

  _getUserFromAccount(response) {
    const {name} = response;
    return {
      name: name.display_name,
      email: response.email,
      abbreviated: name.abbreviated_name
    };
  }

  _getThumbnailRequests(pngs) {
    const batches = Object.values(pngs).reduce((accu, c) => {
      const lastBatch = accu.length && accu[accu.length - 1];
      if (!lastBatch || lastBatch.length >= MAX_THUMBNAIL_BATCH) {
        // add new batch
        accu.push([c]);
      } else {
        lastBatch.push(c);
      }
      return accu;
    }, []);

    return batches.map(batch =>
      this._dropbox.filesGetThumbnailBatch({
        entries: batch.map(img => ({
          path: img.path_lower,
          format: 'png',
          size: 'w128h128'
        }))
      })
    );
  }

  /**
   * Parse fileListFolder result as visualizations to be shown in load storage map modal
   * @param {*} response
   */
  _parseEntries(response) {
    const {entries, cursor, has_more} = response;

    if (has_more) {
      this._cursor = cursor;
    }
    const pngs = {};
    const visualizations = {};

    entries.forEach(entry => {
      const {name, path_lower, id, client_modified} = entry;
      if (name && name.endsWith('.json')) {
        // find json
        const title = name.replace(/\.json$/, '');
        const viz = {
          name,
          title,
          id,
          updatedAt: new Date(client_modified).getTime(),
          loadParams: {
            id,
            path: path_lower
          }
        };

        visualizations[title] = viz;
      } else if (name && name.endsWith('.png')) {
        const title = name.replace(/\.png$/, '');

        pngs[id] = {
          name: title,
          path_lower,
          id
        };
      }
    });

    return {
      visualizations,
      pngs
    };
  }
}
