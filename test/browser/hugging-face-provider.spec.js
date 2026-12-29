// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {waitFor} from '@testing-library/react';
import {FILE_CONFLICT_MSG} from '@kepler.gl/cloud-providers';
import HuggingFaceProvider, {
  getRepoName
} from '../../examples/demo-app/src/cloud-providers/hugging-face/hugging-face-provider';
import {relayHuggingFaceLogin} from '../../examples/demo-app/src/cloud-providers/hugging-face/hugging-face-login';

const mockHub = {
  createRepo: jest.fn(),
  commit: jest.fn(),
  fileExists: jest.fn(),
  oauthLoginUrl: jest.fn(),
  oauthHandleRedirect: jest.fn()
};
// The demo app has its own dependencies, which are not installed for the root tests
jest.mock('@huggingface/hub', () => mockHub, {virtual: true});
jest.mock(
  '../../examples/demo-app/src/cloud-providers/hugging-face/hugging-face-icon',
  () => () => null
);

// jsdom has no BroadcastChannel
class MockBroadcastChannel {
  static open = new Set();
  constructor(name) {
    this.name = name;
    MockBroadcastChannel.open.add(this);
  }
  postMessage(data) {
    MockBroadcastChannel.open.forEach(channel => {
      if (channel !== this && channel.name === this.name) {
        channel.onmessage?.({data});
      }
    });
  }
  close() {
    MockBroadcastChannel.open.delete(this);
  }
}

const HOST = 'https://ada-city-map.static.hf.space';
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const httpError = statusCode => Object.assign(new Error(`status ${statusCode}`), {statusCode});
const readBlob = blob =>
  new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(blob);
  });

const getCommittedFiles = () =>
  Object.fromEntries(
    mockHub.commit.mock.calls[0][0].operations.map(({path, content}) => [path, content])
  );

function saveSession(expiresAt = Date.now() + 60000) {
  window.localStorage.setItem(
    'hugging-face',
    JSON.stringify({token: 'token', username: 'ada', expiresAt, user: {name: 'ada', email: ''}})
  );
}

function redirectTo(nonce, state = 'hugging-face') {
  const params = new URLSearchParams({code: 'code', state: JSON.stringify({nonce, state})});
  window.history.replaceState(null, '', `/auth?${params}`);
}

describe('HuggingFaceProvider', () => {
  let provider;
  let popups;

  beforeEach(() => {
    jest.resetAllMocks();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    MockBroadcastChannel.open.clear();
    global.BroadcastChannel = MockBroadcastChannel;
    global.fetch = jest.fn().mockResolvedValue({ok: true, json: async () => ({host: HOST})});
    popups = [];
    window.open = jest.fn(() => {
      const popup = {location: {href: ''}, close: jest.fn()};
      popups.push(popup);
      return popup;
    });
    window.close = jest.fn();
    let logins = 0;
    mockHub.oauthLoginUrl.mockImplementation(async ({localStorage}) => {
      logins++;
      Object.assign(localStorage, {nonce: `nonce-${logins}`, codeVerifier: `verifier-${logins}`});
      return `https://huggingface.co/oauth/authorize?attempt=${logins}`;
    });
    mockHub.oauthHandleRedirect.mockResolvedValue({
      accessToken: 'token',
      accessTokenExpiresAt: new Date(Date.now() + 60000),
      userInfo: {preferred_username: 'ada', picture: 'ada.png'}
    });
    provider = new HuggingFaceProvider('client-id');
  });

  afterEach(() => {
    delete global.BroadcastChannel;
    delete global.fetch;
  });

  test('only offers publishing, and only when a client id is configured', () => {
    expect(provider.canPublishHtml()).toBe(true);
    expect(new HuggingFaceProvider('').canPublishHtml()).toBe(false);
    expect(provider.hasPrivateStorage()).toBe(false);
    expect(provider.hasSharingUrl()).toBe(false);
  });

  test.each([
    ['City map (v2).html', 'city-map-v2'],
    ['Café à Paris', 'cafe-a-paris'],
    ['--..--', 'kepler-map'],
    ['', 'kepler-map'],
    // Chrome warns about host names that contain `kepler-gl`
    ['kepler.gl', 'kepler'],
    ['My Kepler.gl map', 'my-kepler-map'],
    ['kepler-glaciers', 'kepler-glaciers'],
    ['a'.repeat(40), 'a'.repeat(40)]
  ])('derives a valid repo name from %p', (name, expected) => {
    expect(getRepoName(name)).toBe(expected);
  });

  test.each([
    ['non-Latin titles', 'Моя карта', 'Другая карта'],
    ['partly Latin titles', 'Sales 東京 2025', 'Sales 大阪 2025'],
    ['emoji titles', '🗺️', '🚗'],
    ['titles that differ after the length limit', `${'a '.repeat(30)}1`, `${'a '.repeat(30)}2`]
  ])('keeps %s apart, and the same title at the same address', (_, first, second) => {
    const names = [first, second].map(getRepoName);
    expect(names[0]).not.toBe(names[1]);
    expect(getRepoName(`${first}.html`)).toBe(names[0]);
    for (const name of names) {
      expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(name.length).toBeLessThanOrEqual(40);
    }
  });

  test('never shortens a long title to a name that contains kepler-gl', () => {
    const title = `${'a'.repeat(22)} kepler glaciers of the north`;
    for (let i = 0; i < 10; i++) {
      expect(getRepoName('b'.repeat(i) + title)).not.toMatch(/\bkepler-gl\b/);
    }
  });

  test('logs in through the redirect page without relying on window.opener', async () => {
    const login = provider.login();
    expect(window.open).toHaveBeenCalledTimes(1); // synchronously, or it would be blocked
    await flush();
    expect(popups[0].location.href).toContain('huggingface.co/oauth/authorize');
    expect(mockHub.oauthLoginUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: 'client-id',
        scopes: 'openid profile contribute-repos',
        redirectUrl: 'http://localhost/auth'
      })
    );

    redirectTo('someone-else');
    relayHuggingFaceLogin();
    expect(mockHub.oauthHandleRedirect).not.toHaveBeenCalled();

    redirectTo('nonce-1');
    expect(relayHuggingFaceLogin()).toBe(true);
    await expect(login).resolves.toMatchObject({name: 'ada'});
    expect(mockHub.oauthHandleRedirect).toHaveBeenCalledWith({
      redirectedUrl: window.location.href,
      nonce: 'nonce-1',
      codeVerifier: 'verifier-1'
    });
    expect(await provider.getUser()).toMatchObject({name: 'ada'});
    expect(MockBroadcastChannel.open.size).toBe(0);
  });

  test('leaves redirects of other providers alone', () => {
    window.history.replaceState(null, '', '/auth#access_token=dropbox');
    expect(relayHuggingFaceLogin()).toBe(false);
    redirectTo('nonce', 'other');
    expect(relayHuggingFaceLogin()).toBe(false);
  });

  test('a repeated login settles the abandoned one', async () => {
    const abandoned = provider.login();
    await flush();
    const latest = provider.login();
    await flush();
    redirectTo('nonce-2');
    relayHuggingFaceLogin();
    await expect(Promise.all([abandoned, latest])).resolves.toEqual([
      expect.objectContaining({name: 'ada'}),
      expect.objectContaining({name: 'ada'})
    ]);
  });

  test('a login repeated before the popup has loaded also settles both', async () => {
    const logins = Promise.all([provider.login(), provider.login()]);
    await flush();
    expect(popups[0].close).toHaveBeenCalled();
    redirectTo('nonce-2');
    relayHuggingFaceLogin();
    await expect(logins).resolves.toHaveLength(2);
  });

  test('reports a blocked popup', async () => {
    window.open.mockReturnValue(null);
    await expect(provider.login()).rejects.toThrow('popup was blocked');
  });

  test('publishes a public static page and returns its address', async () => {
    saveSession();
    await expect(
      provider.publishHtml({html: '<html>map</html>', name: 'City "map"'})
    ).resolves.toEqual({url: HOST, managementUrl: 'https://huggingface.co/spaces/ada/city-map'});
    const repo = {type: 'space', name: 'ada/city-map'};
    expect(mockHub.createRepo).toHaveBeenCalledWith({
      repo,
      accessToken: 'token',
      sdk: 'static',
      visibility: 'public'
    });
    expect(mockHub.commit).toHaveBeenCalledWith(
      expect.objectContaining({repo, accessToken: 'token'})
    );
    const files = getCommittedFiles();
    expect(Object.keys(files)).toEqual(['README.md', 'index.html']);
    expect(await readBlob(files['README.md'])).toContain('title: "City \\"map\\""');
    expect(await readBlob(files['index.html'])).toBe('<html>map</html>');
  });

  describe('maps that are too large for Hugging Face to show as a page', () => {
    // Fewer than 9 million characters, but more bytes
    const largeHtml = `<!DOCTYPE html><title>Map</title><script>
      const mapState = 'map is running';
      window.result = mapState;
    </script><!--${'é'.repeat(5000000)}-->`;

    async function openPublishedPage(fetchMap) {
      saveSession();
      await provider.publishHtml({html: largeHtml, name: 'Big </title> map'});
      const files = getCommittedFiles();
      expect(Object.keys(files)).toEqual(['README.md', 'index.html', 'map.html']);
      expect(files['index.html'].size).toBeLessThan(10000);

      const frame = document.body.appendChild(document.createElement('iframe'));
      const page = frame.contentWindow;
      page.fetch = jest.fn(path => fetchMap(files[path]));
      page.console.error = jest.fn();
      page.document.write(await readBlob(files['index.html']));
      page.document.close();
      return page;
    }

    afterEach(() => {
      document.body.innerHTML = '';
    });

    test('are loaded by a small page, which the map then replaces', async () => {
      const page = await openPublishedPage(async file => ({
        ok: true,
        text: () => readBlob(file)
      }));
      expect(page.document.title).toBe('Big </title> map');
      expect(page.document.body.textContent).toContain('Loading map');

      await waitFor(() => expect(page.result).toBe('map is running'));
      expect(page.document.title).toBe('Map');
      expect(page.document.body.textContent).not.toContain('Loading map');
    });

    test('report a failed download', async () => {
      const page = await openPublishedPage(async () => ({ok: false, status: 503}));
      await waitFor(() =>
        expect(page.document.body.textContent).toContain('Failed to load the map')
      );
    });

    test('do not leave their data behind when a small map replaces them', async () => {
      saveSession();
      mockHub.createRepo.mockRejectedValue(httpError(409));
      mockHub.fileExists.mockResolvedValue(true);
      await provider.publishHtml({html: 'small', name: 'City map', overwrite: true});
      expect(mockHub.commit.mock.calls[0][0].operations).toContainEqual({
        operation: 'delete',
        path: 'map.html'
      });

      // Deleting a file that does not exist would fail the upload
      mockHub.fileExists.mockResolvedValue(false);
      await provider.publishHtml({html: 'small', name: 'City map', overwrite: true});
      expect(mockHub.commit.mock.calls[1][0].operations.map(({path}) => path)).toEqual([
        'README.md',
        'index.html'
      ]);
    });
  });

  test('does not touch an existing page unless asked to replace it', async () => {
    saveSession();
    mockHub.createRepo.mockRejectedValue(httpError(409));
    await expect(provider.publishHtml({html: 'new', name: 'City map'})).rejects.toThrow(
      FILE_CONFLICT_MSG
    );
    expect(mockHub.commit).not.toHaveBeenCalled();

    await provider.publishHtml({html: 'new', name: 'City map', overwrite: true});
    expect(mockHub.commit).toHaveBeenCalledTimes(1);
  });

  test('retries after a failed upload without asking to replace the empty Space', async () => {
    saveSession();
    const publish = () => provider.publishHtml({html: 'map', name: 'City map'});
    mockHub.commit.mockRejectedValueOnce(new Error('offline'));
    await expect(publish()).rejects.toThrow('offline');

    // The Space exists from now on
    mockHub.createRepo.mockRejectedValue(httpError(409));
    await expect(publish()).resolves.toMatchObject({url: HOST});
    await expect(publish()).rejects.toThrow(FILE_CONFLICT_MSG);
    expect(mockHub.commit).toHaveBeenCalledTimes(2);
  });

  test.each(['createRepo', 'commit'])(
    'asks to log in again when %s rejects the token',
    async method => {
      saveSession();
      mockHub[method].mockRejectedValue(httpError(401));
      await expect(provider.publishHtml({html: 'map', name: 'City map'})).rejects.toThrow(
        'log in again'
      );
      expect(await provider.getUser()).toBeNull();
    }
  );

  test('keeps a newer login when an upload with the old token is rejected', async () => {
    saveSession();
    mockHub.commit.mockImplementation(async () => {
      const session = JSON.parse(window.localStorage.getItem('hugging-face'));
      window.localStorage.setItem('hugging-face', JSON.stringify({...session, token: 'hf_new'}));
      throw httpError(401);
    });
    await expect(provider.publishHtml({html: 'map', name: 'City map'})).rejects.toThrow(
      'log in again'
    );
    expect(await provider.getAccessToken()).toBe('hf_new');
  });

  test('passes on other failures', async () => {
    saveSession();
    mockHub.createRepo.mockRejectedValue(httpError(403));
    await expect(
      provider.publishHtml({html: 'new', name: 'City map', overwrite: true})
    ).rejects.toThrow('status 403');
    expect(mockHub.commit).not.toHaveBeenCalled();
    expect(await provider.getUser()).toMatchObject({name: 'ada'});
  });

  test('links to the Space when the page address is unavailable', async () => {
    saveSession();
    global.fetch.mockRejectedValue(new Error('offline'));
    const managementUrl = 'https://huggingface.co/spaces/ada/city-map';
    await expect(provider.publishHtml({html: 'map', name: 'City map'})).resolves.toEqual({
      url: managementUrl,
      managementUrl
    });
  });

  test('asks to log in again once the session has expired', async () => {
    saveSession(Date.now() - 1);
    expect(await provider.getUser()).toBeNull();
    await expect(provider.publishHtml({html: 'map', name: 'City map'})).rejects.toThrow(
      'log in again'
    );
  });

  test('logout forgets the session even when revoking the token fails', async () => {
    saveSession();
    global.fetch.mockRejectedValue(new Error('offline'));
    await provider.logout();
    expect(global.fetch).toHaveBeenCalledWith(
      'https://huggingface.co/oauth/revoke',
      expect.objectContaining({method: 'POST'})
    );
    expect(await provider.getAccessToken()).toBeNull();
  });
});
