// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const {resolve} = require('path');
const KeplerPackage = require('./package');
const {RESOLVE_ALIASES} = require('./webpack/shared-webpack-configuration');

const srcDir = resolve(__dirname, 'src');
const nodeModules = resolve(__dirname, 'node_modules');

const PRESETS = ['@babel/preset-env', '@babel/preset-react', '@babel/preset-typescript'];

const getPlugins = isTest => {
  const PLUGINS = [
    ['@babel/plugin-transform-typescript', {isTSX: true, allowDeclareFields: true}],
    '@babel/plugin-transform-modules-commonjs',
    '@babel/plugin-transform-class-properties',
    '@babel/plugin-transform-optional-chaining',
    '@babel/plugin-transform-logical-assignment-operators',
    '@babel/plugin-transform-nullish-coalescing-operator',
    '@babel/plugin-transform-export-namespace-from',
    [
      '@babel/transform-runtime',
      {
        regenerator: true
      }
    ],
    [
      'module-resolver',
      {
        extensions: ['.js', '.ts', '.tsx', '.json'],
        root: ['./src'],
        alias: {
          // Zarrita exposes an import-only entry. Resolve just this dependency
          // for Tape's CommonJS loader, preserving other packages' conditions.
          ...(isTest ? {'^zarrita$': `${nodeModules}/zarrita/dist/src/index.js`} : {}),
          test: './test',
          enzyme: './test/helpers/enzyme-adapter.js',
          '@cfaester/enzyme-adapter-react-18': './test/helpers/enzyme-mock.js',
          // We explicitly transpile this ESM library in scripts/fix-dependencies.js and consume the transpiled version here
          // This may not be needed once switch to Jest is complete as it is handled by transformIgnorePatterns
          '@mapbox/tiny-sdf': `${nodeModules}/@mapbox/tiny-sdf/index.cjs`,
          // fix ERR_REQUIRE_ESM in yarn cover
          'maplibregl-mapbox-request-transformer': `${nodeModules}/maplibregl-mapbox-request-transformer/src/index.cjs`,
          // compile from @kepler.gl src
          ...RESOLVE_ALIASES,
          // loaders.gl cjs bundle of polyfills is not transpiled properly, use esm instead
          '@loaders.gl/polyfills': `${nodeModules}/@loaders.gl/polyfills/src`
        }
      }
    ],
    [
      'search-and-replace',
      {
        rules: [
          {
            search: '__PACKAGE_VERSION__',
            replace: KeplerPackage.version
          }
        ]
      }
    ]
  ];
  return PLUGINS;
};

const ENV = {
  debug: {
    sourceMaps: 'inline',
    retainLines: true
  }
};

module.exports = function babel(api) {
  const isTest = api.env('test'); // Check if running in test mode
  const isJest = api.caller(caller => caller?.name === 'babel-jest');

  return {
    presets: PRESETS,
    plugins: getPlugins(isTest),
    overrides: [
      {
        test: [
          resolve(srcDir, 'processors/src/file-handler.ts'),
          resolve(__dirname, 'test/node/processors/file-handler-test.js')
        ],
        // The loaders.gl GeoArrow worker is an import-only entry point.
        presets: [['@babel/preset-env', {exclude: ['@babel/plugin-transform-dynamic-import']}]]
      }
    ],
    env: {
      ...ENV,
      test: {
        // Jest adds Istanbul itself when coverage is requested. Register it
        // here only for Tape to avoid duplicate plugins and counting specs.
        plugins: isJest ? [] : ['istanbul']
      }
    }
  };
};
