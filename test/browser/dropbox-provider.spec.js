// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {FILE_CONFLICT_MSG} from '@kepler.gl/cloud-providers';
import {omitLayerApiKeys} from '@kepler.gl/utils';
import DemoDropboxProvider from '../../examples/demo-app/src/cloud-providers/dropbox/dropbox-provider';
import SQLRoomsDropboxProvider from '../../examples/demo-app-sqlrooms/src/cloud-providers/dropbox/dropbox-provider';

const dropboxError = summary => ({error: {error_summary: summary}});
const mockFiles = new Map();
const mockLinks = new Map();
const mockDropbox = {
  setClientId: jest.fn(),
  filesUpload: jest.fn(),
  sharingListSharedLinks: jest.fn(),
  sharingCreateSharedLinkWithSettings: jest.fn()
};
// The demo app has its own dependencies, which are not installed for the root tests
jest.mock('dropbox', () => ({Dropbox: jest.fn(() => mockDropbox)}), {virtual: true});
jest.mock('../../examples/demo-app/src/cloud-providers/dropbox/dropbox-icon', () => () => null);
jest.mock(
  '../../examples/demo-app-sqlrooms/src/cloud-providers/dropbox/dropbox-icon',
  () => () => null
);

const map = {
  datasets: [
    {
      version: 'v1',
      data: {
        id: 'tiles',
        metadata: {tile3dUrl: 'https://tiles.test/root.json', tile3dAccessToken: 'fake-key'}
      }
    }
  ],
  config: {version: 'v1', config: {}},
  info: {title: 'Town'}
};
// The share dialog removes layer keys before it calls the provider
const publicMap = omitLayerApiKeys(map);
const hasKey = path => mockFiles.get(path).includes('fake-key');

describe.each([
  ['demo app', DemoDropboxProvider],
  ['SQLRooms demo app', SQLRoomsDropboxProvider]
])('Dropbox maps in the %s', (_, DropboxProvider) => {
  let provider;
  const save = (options = {}) =>
    provider.uploadMap({mapData: {map}, options: {isPublic: false, ...options}});
  const share = (options = {}) =>
    provider.uploadMap({mapData: {map: publicMap}, options: {isPublic: true, ...options}});

  beforeEach(() => {
    mockFiles.clear();
    mockLinks.clear();
    mockDropbox.filesUpload.mockImplementation(async ({path, contents, mode}) => {
      if (mode === 'add' && mockFiles.has(path)) {
        throw dropboxError('path/conflict/file/..');
      }
      mockFiles.set(path, contents);
      return {id: path, path_lower: path.toLowerCase(), path_display: path};
    });
    mockDropbox.sharingListSharedLinks.mockImplementation(async ({path}) => {
      if (!mockFiles.has(path)) {
        throw dropboxError('path/not_found/..');
      }
      return {links: mockLinks.has(path) ? [mockLinks.get(path)] : []};
    });
    mockDropbox.sharingCreateSharedLinkWithSettings.mockImplementation(async ({path}) => {
      const link = {url: `https://www.dropbox.com/s/${encodeURIComponent(path)}`};
      mockLinks.set(path, link);
      return link;
    });
    provider = new DropboxProvider('client', 'app');
  });

  test('sharing leaves the saved map and its layer keys alone', async () => {
    await save();
    const {shareUrl} = await share();

    expect(hasKey('/Town.json')).toBe(true);
    expect(hasKey('/Town (shared).json')).toBe(false);
    expect([...mockLinks.keys()]).toEqual(['/Town (shared).json']);
    expect(shareUrl).toContain(encodeURIComponent('Town (shared).json'));
  });

  test('saving after sharing does not make layer keys public', async () => {
    await save();
    await share();
    await expect(save()).rejects.toThrow(FILE_CONFLICT_MSG);
    await save({overwrite: true});

    expect(hasKey('/Town.json')).toBe(true);
    expect([...mockLinks.keys()].filter(hasKey)).toEqual([]);
  });

  test('tells why Dropbox rejected an upload', async () => {
    await save();
    const saved = mockFiles.get('/Town.json');
    mockDropbox.filesUpload.mockRejectedValue(dropboxError('path/insufficient_space/..'));

    const message = 'Dropbox Error: path/insufficient_space/..';
    await expect(save({overwrite: true})).rejects.toThrow(message);
    await expect(share()).rejects.toThrow(message);
    expect(mockFiles.get('/Town.json')).toBe(saved);
    expect(mockLinks.size).toBe(0);
  });

  test('saving an opened shared copy updates it and not the private map', async () => {
    await save();
    await share();
    const privateFile = mockFiles.get('/Town.json');
    const opened = JSON.parse(mockFiles.get('/Town (shared).json'));
    expect(opened.info.title).toBe('Town (shared)');

    // The owner enters the key again before saving
    const edited = {...map, info: {...opened.info, description: 'Edited'}};
    const options = {isPublic: false, overwrite: true};
    await provider.uploadMap({mapData: {map: edited}, options});
    expect(mockFiles.get('/Town.json')).toBe(privateFile);
    expect(mockFiles.get('/Town (shared).json')).toContain('Edited');
    expect(hasKey('/Town (shared).json')).toBe(false);

    await provider.uploadMap({mapData: {map: edited}, options: {isPublic: true}});
    expect([...mockFiles.keys()]).toEqual(['/Town.json', '/Town (shared).json']);
    expect(JSON.parse(mockFiles.get('/Town (shared).json')).info.title).toBe('Town (shared)');
  });

  test('saving an opened shared copy ignores the file name of the private map', async () => {
    // The file name stays set in the app after the map is saved and another one is opened
    const options = {fileName: 'harbour'};
    await save(options);
    await share(options);
    const {info} = JSON.parse(mockFiles.get('/harbour (shared).json'));
    const openedCopy = {map: {...publicMap, info}};

    const saveCopy = extra =>
      provider.uploadMap({mapData: openedCopy, options: {...options, isPublic: false, ...extra}});
    await expect(saveCopy()).rejects.toThrow(FILE_CONFLICT_MSG);
    await saveCopy({overwrite: true});
    await provider.uploadMap({mapData: openedCopy, options: {...options, isPublic: true}});

    expect(hasKey('/harbour.json')).toBe(true);
    expect([...mockFiles.keys()]).toEqual(['/harbour.json', '/harbour (shared).json']);
  });

  test('knows which files are public', async () => {
    await save({fileName: 'harbour.json'});
    await share({fileName: 'harbour.json'});

    expect(await provider.isMapPublic({title: 'Town', fileName: 'harbour.json'})).toBe(false);
    expect(await provider.isMapPublic({title: 'Town (shared)', fileName: 'harbour'})).toBe(true);
    expect(await provider.isMapPublic({title: 'harbour (shared)', fileName: ''})).toBe(true);
    expect(await provider.isMapPublic({title: ''})).toBe(false);

    mockDropbox.sharingListSharedLinks.mockRejectedValue(dropboxError('other/..'));
    await expect(provider.isMapPublic({title: 'Town'})).rejects.toThrow('Dropbox Error: other/..');
  });

  test('keeps an untitled private map apart from its shared copy', async () => {
    const mapData = {map: {...publicMap, info: {}}};
    await provider.uploadMap({mapData, options: {isPublic: true}});
    const shared = JSON.parse(mockFiles.get('/Untitled Map (shared).json'));
    expect(shared.info.title).toBe('Untitled Map (shared)');
  });

  test('sharing again updates the same link', async () => {
    const first = await share({fileName: 'harbour.json'});
    const second = await share({fileName: 'harbour.json'});

    expect(second.shareUrl).toBe(first.shareUrl);
    expect([...mockFiles.keys()]).toEqual(['/harbour (shared).json']);
  });

  describe('with a map that was shared from its saved file', () => {
    const link = {url: 'https://www.dropbox.com/s/existing/Town.json'};
    beforeEach(async () => {
      await save();
      mockLinks.set('/Town.json', link);
    });

    test('sharing keeps updating the existing link', async () => {
      const {shareUrl} = await share();
      expect(shareUrl).toContain('existing/Town.json');
      expect([...mockFiles.keys()]).toEqual(['/Town.json']);
      expect(hasKey('/Town.json')).toBe(false);
    });

    test('overwriting it leaves out layer keys', async () => {
      await save({overwrite: true});
      expect(hasKey('/Town.json')).toBe(false);
      expect(mockFiles.get('/Town.json')).toContain('https://tiles.test/root.json');
    });

    test('does not overwrite it when its links cannot be checked', async () => {
      await share();
      mockDropbox.sharingListSharedLinks.mockRejectedValue(dropboxError('other/..'));
      await expect(save({overwrite: true})).rejects.toThrow('Dropbox Error: other/..');
      expect(hasKey('/Town.json')).toBe(false);
    });
  });
});
