// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import esbuild from 'esbuild';
import { replace } from 'esbuild-plugin-replace';
import process from 'node:process';
import { dirname, join } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {addDemoPreload} from './demo-preload.mjs';
import WebsitePackage from '../package.json' with {type: 'json'};

const require = createRequire(import.meta.url);

const args = process.argv;
const isProduction = args.includes('--build') || args.includes('--production');
const nodeEnv = isProduction ? 'production' : 'development';
const LIB_DIR = '../';
const NODE_MODULES_DIR = join(LIB_DIR, 'node_modules');
const WEBSITE_NODE_MODULES_DIR = './node_modules';
const SRC_DIR = join(LIB_DIR, 'src');

const port = 3003;

// Public OAuth client ID of the kepler.gl app on Hugging Face, safe to ship in the bundle.
// The app only accepts logins from https://kepler.gl, so other builds, including Netlify
// previews, leave it out and hide the publish section. Netlify sets CONTEXT.
const KEPLER_GL_HUGGING_FACE_CLIENT_ID = 'd29dd40c-9715-4a95-a3ee-804a414993af';
const huggingFaceClientId =
  process.env.HuggingFaceClientId ||
  (process.env.CONTEXT === 'production' ? KEPLER_GL_HUGGING_FACE_CLIENT_ID : '');

// The SQLRooms AI chat UI (rendered from the demo-app sources the website
// bundles) is styled entirely with Tailwind utility classes. Those classes are
// not part of esbuild's JS/CSS graph, so we compile them separately with the
// Tailwind CLI, exactly like the demo-app build does, and link the output from
// index.html. `@source` globs inside this stylesheet are resolved relative to
// the stylesheet itself, so pointing at the demo-app copy keeps them valid.
const TAILWIND_INPUT = '../examples/demo-app/src/styles.css';
const TAILWIND_OUTPUT = 'dist/tailwind.css';

// The tailwindcss CLI is a dependency of the demo-app workspace; locate its
// binary regardless of how node_modules are hoisted.
function resolveTailwindBin() {
  const candidates = [
    join(LIB_DIR, 'examples/demo-app/node_modules/.bin/tailwindcss'),
    join(LIB_DIR, 'node_modules/.bin/tailwindcss'),
    join(WEBSITE_NODE_MODULES_DIR, '.bin/tailwindcss')
  ];
  return candidates.find(p => existsSync(p)) || 'tailwindcss';
}

function buildTailwind({watch}) {
  const bin = resolveTailwindBin();
  const cliArgs = ['-i', TAILWIND_INPUT, '-o', TAILWIND_OUTPUT];
  if (watch) {
    spawn(bin, [...cliArgs, '--watch'], {stdio: 'inherit'});
    return;
  }
  // Minify for production and fail the build if Tailwind cannot compile.
  const result = spawnSync(bin, [...cliArgs, '--minify'], {stdio: 'inherit'});
  if (result.status !== 0) {
    logError('Tailwind CSS build failed');
    process.exit(1);
  }
}

const RESOLVE_LOCAL_ALIASES = {
  react: `${NODE_MODULES_DIR}/react`,
  'react-dom': `${NODE_MODULES_DIR}/react-dom`,
  'react-redux': `${NODE_MODULES_DIR}/react-redux`,
  'styled-components': `${NODE_MODULES_DIR}/styled-components`,
  'react-intl': `${NODE_MODULES_DIR}/react-intl`,
  'react-router-dom': `${WEBSITE_NODE_MODULES_DIR}/react-router-dom`,
  'react-router': `${WEBSITE_NODE_MODULES_DIR}/react-router`,
  'tiny-warning': `${SRC_DIR}/utils/src/noop.ts`,
  'apache-arrow': `${NODE_MODULES_DIR}/apache-arrow`,
};

// Add kepler.gl submodule aliases
const workspaces = WebsitePackage.workspaces;
workspaces.forEach(workspace => {
  // workspace =  "./src/types",  "./src/constants", etc
  const moduleName = workspace.split('/').pop();
  RESOLVE_LOCAL_ALIASES[`@kepler.gl/${moduleName}`] = join(SRC_DIR, `${moduleName}/src`);
});

// mcp ships the map-management skill markdown as a subpath export; the
// longer key wins over the `@kepler.gl/mcp` src alias above.
RESOLVE_LOCAL_ALIASES['@kepler.gl/mcp/skill/kepler/SKILL.md'] = join(
  SRC_DIR,
  'mcp',
  'skill',
  'kepler',
  'SKILL.md'
);

const config = {
  platform: 'browser',
  // ES modules with splitting keep each `import()` in its own chunk, so the first load
  // skips code the page does not need yet.
  format: 'esm',
  splitting: true,
  logLevel: 'info',
  inject: ['../examples/demo-app/src/react19-shim.js'],
  loader: {
    '.js': 'jsx',
    '.css': 'css',
    '.md': 'text',
    '.png': 'file',
    '.jpg': 'file',
    '.svg': 'file',
    '.ttf': 'file',
    '.woff': 'file',
    '.woff2': 'file'
  },
  entryPoints: {bundle: 'src/main.js'},
  outdir: 'dist',
  // Chunk names change with their content, so `static/_headers` can cache them.
  chunkNames: 'chunks/[name]-[hash]',
  // The site is served from nested paths such as /demo/earthquakes.
  publicPath: '/',
  bundle: true,
  define: {
    NODE_ENV: JSON.stringify(nodeEnv),
    'process.env.NODE_ENV': JSON.stringify(nodeEnv),
    'process.env.MapboxAccessToken': JSON.stringify(process.env.MapboxAccessToken || ''),
    'process.env.DropboxClientId': JSON.stringify(process.env.DropboxClientId || ''),
    'process.env.MapboxExportToken': JSON.stringify(process.env.MapboxExportToken || ''),
    'process.env.CartoClientId': JSON.stringify(process.env.CartoClientId || ''),
    'process.env.FoursquareClientId': JSON.stringify(process.env.FoursquareClientId || ''),
    'process.env.FoursquareDomain': JSON.stringify(process.env.FoursquareDomain || ''),
    'process.env.FoursquareAPIURL': JSON.stringify(process.env.FoursquareAPIURL || ''),
    'process.env.FoursquareUserMapsURL': JSON.stringify(process.env.FoursquareUserMapsURL || ''),
    'process.env.GoogleDriveClientId': JSON.stringify(process.env.GoogleDriveClientId || ''),
    'process.env.HuggingFaceClientId': JSON.stringify(huggingFaceClientId)
  },
  plugins: [
    replace({
      __PACKAGE_VERSION__: WebsitePackage.version,
      include: /constants\/src\/default-settings\.ts/
    }),
    // @huggingface/hub maps its Node build to a browser build with the `browser` field,
    // which esbuild ignores for packages that also have an `exports` map.
    {
      name: 'resolve-hugging-face-hub-browser',
      setup(build) {
        build.onResolve({filter: /^@huggingface\/hub$/}, args => {
          const entry = require.resolve('@huggingface/hub', {paths: [args.resolveDir]});
          return {path: join(dirname(entry), 'browser', 'index.mjs')};
        });
      }
    },
    // Resolve @sqlrooms/ai-core internal component imports that bypass the
    // package `exports` map (mirrors the demo-app esbuild config). The website
    // bundles demo-app sources that deep-import these modules; esbuild honors
    // the package `exports` field strictly and would otherwise fail to resolve.
    {
      name: 'resolve-sqlrooms-ai-core-internals',
      setup(build) {
        build.onResolve({filter: /^@sqlrooms\/ai-core\/components\//}, args => {
          const subpath = args.path.replace('@sqlrooms/ai-core/', '');
          // Resolve the package's public entry (always exported) to locate its
          // install dir, then map to the internal dist file. Avoids relying on
          // `./package.json` being exported, which it is not.
          const entry = require.resolve('@sqlrooms/ai-core', {
            paths: [args.resolveDir, process.cwd()]
          });
          // entry === <pkgRoot>/dist/index.js -> dist dir is its parent
          const distDir = dirname(entry);
          return {path: `${join(distDir, subpath)}.js`};
        });
      }
    },
    // Force `@sqlrooms/room-store` through the demo-app install. Nested
    // copies each have their own RoomStateProvider context, so AI Settings
    // throws "Missing RoomStateProvider in the tree" and React unmounts
    // the app. Only this package — `@sqlrooms/db` and other nested
    // sqlrooms deps are not installed at the demo-app root.
    {
      name: 'dedupe-sqlrooms',
      setup(build) {
        const demoAppDir = join(LIB_DIR, 'examples/demo-app');
        build.onResolve({filter: /^@sqlrooms\/room-store$/}, async args => {
          if (args.pluginData?.dedupedSqlrooms) return;
          const result = await build.resolve(args.path, {
            resolveDir: demoAppDir,
            kind: args.kind,
            pluginData: {dedupedSqlrooms: true}
          });
          if (result.errors && result.errors.length) return;
          return result;
        });
      }
    }
  ]
};

function openURL(url) {
  const cmd = {
    darwin: ['open'],
    linux: ['xdg-open'],
    win32: ['cmd', '/c', 'start']
  };
  const command = cmd[process.platform];
  if (command) {
    spawn(command[0], [...command.slice(1), url]);
  }
}

function logError(msg) {
  console.log('\x1b[31m%s\x1b[0m', msg);
}

function logInstruction(msg) {
  console.log('\x1b[36m%s\x1b[0m', msg);
}

function validateEnvVariable(variable, instruction) {
  if (!process.env[variable]) {
    logError(`Error! ${variable} is not defined`);
    logInstruction(`Make sure to run "export ${variable}=<token>" before deploy the website`);
    logInstruction(instruction);
    throw new Error(`Missing ${variable}`);
  }
}

(async () => {
  if (isProduction) {
    // Validate environment variables before production build
    const ENV_VARIABLES_WITH_INSTRUCTIONS = {
      MapboxAccessToken: 'Get your Mapbox token at https://www.mapbox.com/help/how-access-tokens-work/',
      DropboxClientId: 'Get your Dropbox key at https://www.dropbox.com/developers',
      MapboxExportToken: 'Get your Mapbox token at https://www.mapbox.com/help/how-access-tokens-work/',
      CartoClientId: 'Get your CARTO client id',
      FoursquareClientId: 'Get your Foursquare client id',
      FoursquareDomain: 'Set your Foursquare domain',
      FoursquareAPIURL: 'Set your Foursquare API URL',
      FoursquareUserMapsURL: 'Set your Foursquare User Maps URL'
    };

    // Validate all environment variables
    Object.entries(ENV_VARIABLES_WITH_INSTRUCTIONS).forEach(([variable, instruction]) => {
      validateEnvVariable(variable, instruction);
    });
  }

  // The website bundles workspace sources directly, including the generated
  // Excel worker. Netlify runs this command without bootstrapping the workspaces.
  execFileSync(process.execPath, ['build-excel.mjs', '--worker-only'], {
    cwd: join(SRC_DIR, 'processors'),
    stdio: 'inherit'
  });

  if (args.includes('--build')) {
    // Compile the SQLRooms/Tailwind stylesheet before bundling so
    // dist/tailwind.css exists alongside the JS bundle.
    buildTailwind({watch: false});

    await esbuild
      .build({
        ...config,
        minify: true,
        sourcemap: false,
        metafile: true,
        alias: RESOLVE_LOCAL_ALIASES
      })
      .then(({metafile}) => {
        // Start from the source page, so repeated builds do not keep hints for old chunks.
        const html = readFileSync('src/static/index.html', 'utf8');
        writeFileSync('dist/index.html', addDemoPreload(html, metafile));
      })
      .catch(e => {
        console.error(e);
        process.exit(1);
      });
  }

  if (args.includes('--start')) {
    // Watch & compile the Tailwind stylesheet during dev too.
    buildTailwind({watch: true});

    await esbuild
      .context({
        ...config,
        minify: isProduction,
        sourcemap: !isProduction,
        alias: RESOLVE_LOCAL_ALIASES,
        // A banner would be repeated in every chunk and open one connection for each.
        inject: [...config.inject, 'live-reload.js']
      })
      .then(async ctx => {
        await ctx.watch();
        await ctx.serve({
          servedir: 'dist',
          port,
          fallback: 'dist/index.html',
          onRequest: ({ remoteAddress, method, path, status, timeInMS }) => {
            console.info(remoteAddress, status, `"${method} ${path}" [${timeInMS}ms]`);
          }
        });
        console.info(`Website running at http://localhost:${port}, press Ctrl+C to stop`);
        openURL(`http://localhost:${port}`);
      })
      .catch(e => {
        console.error(e);
        process.exit(1);
      });
  }
})();
