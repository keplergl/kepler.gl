#!/usr/bin/env node

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Validates the kepler.gl plugin manifests across the three client formats
// (Claude Code, portable Agent Plugins / Codex, Cursor) plus the two
// marketplace files, and guards the hand-copied content between the two skills.
//
// Run from the repo root: node scripts/validate-plugin-manifests.js
// Exits non-zero on any error. No dependencies, so it runs in CI as-is.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN_DIR = path.join(ROOT, 'plugins', 'kepler.gl');
const LIVE_DIR = path.join(ROOT, 'plugins', 'kepler-gl-live');
const PLUGINS = new Map([
  [
    'kepler-gl',
    {dir: PLUGIN_DIR, skills: ['interactive-maps', 'kepler-gl-app', 'keplergl-python']}
  ],
  ['kepler-gl-live', {dir: LIVE_DIR, skills: ['animation-storytelling', 'live-map']}]
]);
const MARKETPLACES = {
  claude: path.join(ROOT, '.claude-plugin', 'marketplace.json'),
  codex: path.join(ROOT, '.agents', 'plugins', 'marketplace.json')
};
const AGENT_PLUGINS_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
// OpenAI rejects other values (plugin_category_unknown):
// https://developers.openai.com/plugins/deploy/submission-errors
const OPENAI_CATEGORIES = [
  'Productivity',
  'Creativity',
  'Developer Tools',
  'Business & Operations',
  'Data & Analytics',
  'Communication',
  'Education & Research',
  'Security',
  'Finance',
  'Healthcare',
  'Travel',
  'Entertainment',
  'Other'
];
const SHARED_BLOCKS = ['layer-types', 'basemaps', 'trip', 'palettes'];

const errors = [];
const checks = [];

const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
const fail = message => errors.push(message);
const pass = message => checks.push(message);
const isDir = p => fs.existsSync(p) && fs.statSync(p).isDirectory();
const isFile = p => fs.existsSync(p) && fs.statSync(p).isFile();
const normalize = value => String(value).replace(/\s+/g, ' ').trim();
const readText = p => fs.readFileSync(p, 'utf8');

function readJson(file, label) {
  if (!isFile(file)) {
    fail(`${label}: missing ${rel(file)}`);
    return null;
  }
  try {
    return JSON.parse(readText(file));
  } catch (error) {
    fail(`${label}: ${rel(file)} is not valid JSON (${error.message})`);
    return null;
  }
}

function readFrontmatter(file) {
  const text = readText(file);
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!field) continue;
    let value = field[2].trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    data[field[1]] = value;
  }
  return {data, body: text.slice(match[0].length)};
}

function skillDirs(pluginDir) {
  const dir = path.join(pluginDir, 'skills');
  if (!isDir(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter(entry => isDir(path.join(dir, entry)))
    .sort();
}

function extractSharedBlocks(file, label) {
  const text = readText(file);
  const blocks = {};
  for (const name of SHARED_BLOCKS) {
    const pattern = new RegExp(`<!-- shared:${name} -->\\n([\\s\\S]*?)<!-- /shared:${name} -->`);
    const match = text.match(pattern);
    if (!match) {
      fail(`${label}: missing shared block "shared:${name}" in ${rel(file)}`);
      continue;
    }
    blocks[name] = match[1].replace(/\r\n/g, '\n').trim();
  }
  return blocks;
}

function checkLocalSource(source, label, expectedDir) {
  // Agent Plugins: a plain path or {source: "local", path}. Paths are relative
  // to the marketplace root, must start with ./, and must stay inside it.
  const sourcePath = typeof source === 'string' ? source : source && source.path;
  if (typeof source !== 'string' && (!source || source.source !== 'local')) {
    fail(`${label}: expected a local source, got ${JSON.stringify(source)}`);
    return;
  }
  if (!sourcePath || !sourcePath.startsWith('./')) {
    fail(`${label}: source path must start with "./" (got ${JSON.stringify(sourcePath)})`);
    return;
  }
  const resolved = path.resolve(ROOT, sourcePath);
  if (!resolved.startsWith(ROOT + path.sep)) {
    fail(`${label}: source path must stay inside the marketplace root`);
    return;
  }
  if (resolved !== path.resolve(expectedDir)) {
    fail(`${label}: source resolves to ${rel(resolved)}, expected ${rel(expectedDir)}`);
    return;
  }
  pass(`${label}: local source -> ${sourcePath}`);
}

// --- 1. Manifests parse and agree on identity ------------------------------

function validatePlugin(name, {dir, skills}) {
  const files = {
    claude: path.join(dir, '.claude-plugin', 'plugin.json'),
    portable: path.join(dir, 'plugin.json')
  };
  if (dir === PLUGIN_DIR) files.cursor = path.join(dir, '.cursor-plugin', 'plugin.json');
  const manifests = {};
  for (const [label, file] of Object.entries(files)) {
    const json = readJson(file, `${label} manifest`);
    if (json) manifests[label] = json;
  }

  if (Object.keys(manifests).length === Object.keys(files).length) {
    const identity = {};
    for (const [label, json] of Object.entries(manifests)) {
      if (
        [json, ...Object.values(json.extensions || {})].some(
          section => section && Object.hasOwn(section, 'mcpServers')
        )
      ) {
        fail(`${name} ${label}: inline MCP configuration is prohibited`);
      }
      identity[label] = {
        name: json.name,
        version: json.version,
        description: normalize(json.description)
      };
      if (!json.description) fail(`${label} manifest: missing description`);
      if (!json.version) fail(`${label} manifest: missing version`);
      if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(json.version || '')) {
        fail(`${label} manifest: version "${json.version}" is not semver`);
      }
    }
    const reference = identity.claude;
    if (reference.name !== name) fail(`${name}: wrong manifest id ${reference.name}`);
    for (const [label, value] of Object.entries(identity)) {
      if (value.name !== reference.name) {
        fail(`${label} manifest: name "${value.name}" != "${reference.name}"`);
      }
      if (value.version !== reference.version) {
        fail(`${label} manifest: version "${value.version}" != "${reference.version}"`);
      }
      if (value.description !== reference.description) {
        fail(`${label} manifest: description differs from the Claude manifest`);
      }
    }
    // Claude.ai marketplace sync and Codex both require a kebab-case id; the
    // display name ("kepler.gl") lives in the Cursor and OpenAI metadata.
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(reference.name || '')) {
      fail(`plugin name "${reference.name}" is not kebab-case`);
    } else {
      pass(`manifests agree on name/version/description (${reference.name}@${reference.version})`);
    }
  }

  // --- 2. Portable (Codex / Agent Plugins) manifest --------------------------

  if (manifests.portable) {
    const portable = manifests.portable;
    if (portable.$schema !== AGENT_PLUGINS_SCHEMA) {
      fail(`portable manifest: $schema must be exactly ${AGENT_PLUGINS_SCHEMA}`);
    } else {
      pass('portable manifest: $schema is the Agent Plugins 1.0.0 schema');
    }
    if (
      !portable.name ||
      !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(portable.name) ||
      portable.name.includes('--') ||
      portable.name.includes('..')
    ) {
      fail(`portable manifest: name "${portable.name}" violates the Agent Plugins name rules`);
    }
    if (portable.author && typeof portable.author !== 'object') {
      fail('portable manifest: author must be an object ({name, email, url})');
    }
    const openai = portable.extensions && portable.extensions['com.openai'];
    if (!openai || typeof openai !== 'object') {
      fail('portable manifest: missing extensions["com.openai"]');
    } else if (!openai.interface || typeof openai.interface !== 'object') {
      fail('portable manifest: extensions["com.openai"].interface must be an object');
    } else {
      const ui = openai.interface;
      if (ui.shortDescription?.length > 30) fail(`${name}: shortDescription exceeds 30 characters`);
      for (const key of ['displayName', 'shortDescription', 'category']) {
        if (!ui[key])
          fail(`portable manifest: extensions["com.openai"].interface.${key} is missing`);
      }
      // Live is not submitted to the OpenAI directory, so only check the base plugin.
      if (dir === PLUGIN_DIR && ui.category && !OPENAI_CATEGORIES.includes(ui.category)) {
        fail(`portable manifest: category "${ui.category}" is not an OpenAI directory category`);
      }
      if (ui.brandColor && !/^#[0-9A-Fa-f]{6}$/.test(ui.brandColor)) {
        fail(`portable manifest: brandColor "${ui.brandColor}" is not #RRGGBB`);
      }
      if (ui.defaultPrompt && !Array.isArray(ui.defaultPrompt)) {
        fail('portable manifest: interface.defaultPrompt must be an array');
      }
      for (const key of ['composerIcon', 'logo']) {
        const asset = ui[key];
        if (!asset) continue;
        if (!asset.startsWith('./')) {
          fail(`portable manifest: interface.${key} must start with "./"`);
        } else if (!isFile(path.join(dir, asset))) {
          fail(`portable manifest: interface.${key} -> ${asset} does not exist`);
        }
      }
      pass('portable manifest: com.openai interface metadata is complete');
    }
  }

  const found = skillDirs(dir);
  if (found.join(',') !== skills.join(','))
    fail(`${name}: expected skills ${skills}, found ${found}`);
  for (const skill of found) {
    const file = path.join(dir, 'skills', skill, 'SKILL.md');
    const header = isFile(file) && readFrontmatter(file);
    if (!header || header.data.name !== skill || !header.data.description) {
      fail(`${name}: missing or invalid SKILL.md for ${skill}`);
    }
  }
  const declared = manifests.claude?.skills;
  if (
    declared !== undefined &&
    (!Array.isArray(declared) ||
      declared.slice().sort().join(',') !== found.map(skill => `./skills/${skill}`).join(','))
  ) {
    fail(`${name}: Claude skills must match the installed folders`);
  }
  return manifests;
}

const checked = new Map();
for (const [name, plugin] of PLUGINS) checked.set(name, validatePlugin(name, plugin));
const manifests = checked.get('kepler-gl');

// --- 3. Cursor manifest ----------------------------------------------------

// Cursor reads <plugin>/.cursor-plugin/plugin.json — a root cursor-plugin.json
// is a legacy path that current Cursor does not load. The manifest is closed
// (additionalProperties: false) and its author object allows only name/email,
// so the checks below mirror the published schema instead of inventing fields.
const CURSOR_KEYS = [
  'name',
  'displayName',
  'description',
  'version',
  'minClientVersions',
  'author',
  'publisher',
  'homepage',
  'repository',
  'license',
  'logo',
  'keywords',
  'category',
  'tags',
  'commands',
  'agents',
  'skills',
  'rules',
  'hooks',
  'variables',
  'mcpServers'
];
if (manifests.cursor) {
  const cursor = manifests.cursor;
  for (const key of Object.keys(cursor)) {
    if (!CURSOR_KEYS.includes(key)) fail(`cursor manifest: unsupported field "${key}"`);
  }
  if (!cursor.author || typeof cursor.author !== 'object' || !cursor.author.name) {
    fail('cursor manifest: author must be an object with a name');
  } else {
    for (const key of Object.keys(cursor.author)) {
      if (!['name', 'email'].includes(key)) {
        fail(`cursor manifest: author.${key} is not in the Cursor schema`);
      }
    }
  }
  if (cursor.repository && typeof cursor.repository !== 'string') {
    fail('cursor manifest: repository must be a URL string');
  }
  if (cursor.logo && !isFile(path.join(PLUGIN_DIR, cursor.logo))) {
    fail(`cursor manifest: logo -> ${cursor.logo} does not exist`);
  }
  if (cursor.skills) {
    const dir = typeof cursor.skills === 'string' ? cursor.skills : cursor.skills[0];
    if (!isDir(path.join(PLUGIN_DIR, dir))) {
      fail(`cursor manifest: skills -> ${dir} does not exist`);
    } else {
      pass(`cursor manifest: skills -> ${dir}`);
    }
  }
}
if (isFile(path.join(PLUGIN_DIR, 'cursor-plugin.json'))) {
  fail('plugins/kepler.gl/cursor-plugin.json is a legacy path — use .cursor-plugin/plugin.json');
}

// --- 4. Only Live can start a bridge ---------------------------------------

for (const filename of ['.mcp.json', 'mcp.json']) {
  if (fs.existsSync(path.join(PLUGIN_DIR, filename))) fail('kepler-gl must stay skills-only');
}
const appSkillYaml = path.join(PLUGIN_DIR, 'skills', 'kepler-gl-app', 'skill.yaml');
if (isFile(appSkillYaml)) fail('Use SKILL.md frontmatter for plugin discovery');
const portableMcp = readJson(path.join(LIVE_DIR, 'mcp.json'), 'Live portable MCP');
const claudeMcp = readJson(path.join(LIVE_DIR, '.mcp.json'), 'Live Claude MCP');
const {isDeepStrictEqual} = require('node:util');
function liveServer(root) {
  const version = '3.3.0-alpha.38';
  return {
    command: 'npx',
    args: [
      '-y',
      '--legacy-peer-deps',
      '--ignore-scripts',
      `--package=@kepler.gl/mcp@${version}`,
      '--package=@babel/runtime@7.28.4',
      '--',
      'node',
      `${root}/bridge.cjs`,
      version
    ]
  };
}

const portableRoot = '${PLUGIN_ROOT}';
const expectedPortable = {
  $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
  mcpServers: {
    'kepler-gl-live': {...liveServer(portableRoot), cwd: portableRoot, type: 'stdio'}
  }
};
const expectedClaude = {
  mcpServers: {'kepler-gl-live': liveServer('${CLAUDE_PLUGIN_ROOT}')}
};
if (
  !isDeepStrictEqual(portableMcp, expectedPortable) ||
  !isDeepStrictEqual(claudeMcp, expectedClaude) ||
  !isFile(path.join(LIVE_DIR, 'bridge.cjs'))
) {
  fail('Live requires exactly one kepler-gl-live server with the pinned stdio command');
}

// --- 5. Shared blocks stay identical --------------------------------------

const pythonSkill = path.join(PLUGIN_DIR, 'skills', 'keplergl-python', 'SKILL.md');
const appSkill = path.join(PLUGIN_DIR, 'skills', 'kepler-gl-app', 'SKILL.md');
if (isFile(pythonSkill) && isFile(appSkill)) {
  const pythonBlocks = extractSharedBlocks(pythonSkill, 'keplergl-python');
  const appBlocks = extractSharedBlocks(appSkill, 'kepler-gl-app');
  let drift = false;
  for (const name of SHARED_BLOCKS) {
    if (pythonBlocks[name] && appBlocks[name] && pythonBlocks[name] !== appBlocks[name]) {
      fail(`shared block "shared:${name}" differs between keplergl-python and kepler-gl-app`);
      drift = true;
    }
  }
  if (!drift && Object.keys(pythonBlocks).length === SHARED_BLOCKS.length) {
    pass(`shared blocks are identical across both skills (${SHARED_BLOCKS.join(', ')})`);
  }
}

// --- 6. App skill tracks its source in src/mcp -----------------------------
// src/mcp/skill/kepler/SKILL.md is served verbatim by @kepler.gl/mcp and the
// demo app, so it stays the source of truth; the plugin copy adds frontmatter
// and a cross-surface appendix and must otherwise match.

const sourceSkill = path.join(ROOT, 'src', 'mcp', 'skill', 'kepler', 'SKILL.md');
if (isFile(appSkill) && isFile(sourceSkill)) {
  const app = readFrontmatter(appSkill);
  const sourceBody = readText(sourceSkill).replace(/\r\n/g, '\n').trim();
  const appBody = app ? app.body.replace(/\r\n/g, '\n').trim() : '';
  if (!appBody.startsWith(sourceBody)) {
    fail(
      'skills/kepler-gl-app/SKILL.md no longer starts with src/mcp/skill/kepler/SKILL.md — ' +
        're-copy the source body (frontmatter + cross-surface appendix go around it)'
    );
  } else {
    pass('kepler-gl-app body matches src/mcp/skill/kepler/SKILL.md');
  }
}
// Discovery descriptions are scoped to each client. Only the command guide
// must be identical to the guide served by the running app.
const fallback = path.join(LIVE_DIR, 'skills/live-map/references/map-management.md');
if (!isFile(sourceSkill) || !isFile(fallback) || readText(sourceSkill) !== readText(fallback)) {
  fail('Refresh the live-map fallback from src/mcp/skill/kepler/SKILL.md');
}

// --- 7. Python skill references resolve -----------------------------------

if (isFile(pythonSkill)) {
  const text = readText(pythonSkill);
  const links = [...text.matchAll(/\]\((references\/[^)\s]+)\)/g)].map(m => m[1]);
  const missing = links.filter(link => !isFile(path.join(path.dirname(pythonSkill), link)));
  if (missing.length) {
    fail(`keplergl-python: broken reference links -> ${missing.join(', ')}`);
  } else {
    pass(`keplergl-python: ${links.length} reference links resolve`);
  }
  const referenced = new Set(links.map(link => path.basename(link)));
  const onDisk = fs.readdirSync(path.join(path.dirname(pythonSkill), 'references'));
  const orphans = onDisk.filter(file => !referenced.has(file));
  if (orphans.length) {
    fail(`keplergl-python: references not linked from SKILL.md -> ${orphans.join(', ')}`);
  }
}

// --- 8. Marketplaces point at the plugin ----------------------------------

for (const [client, file] of Object.entries(MARKETPLACES)) {
  const label = `${client} marketplace`;
  const catalog = readJson(file, label);
  if (!catalog) continue;
  if (catalog.name !== 'kepler-gl') fail(`${label}: preserve the kepler-gl marketplace name`);
  if (client === 'claude' && !catalog.owner?.name) fail(`${label}: missing owner.name`);
  const missing = new Set(PLUGINS.keys());
  for (const entry of catalog.plugins || []) {
    if (!missing.delete(entry.name)) {
      fail(`${label}: duplicate or unknown plugin ${entry.name}`);
      continue;
    }
    checkLocalSource(entry.source, label, PLUGINS.get(entry.name).dir);
    if (entry.description !== checked.get(entry.name).portable?.description) {
      fail(`${label}: stale description for ${entry.name}`);
    }
    if (client === 'codex') {
      if (!entry.category) fail('codex marketplace: plugin entry is missing category');
      const {installation, authentication} = entry.policy || {};
      if (!['NOT_AVAILABLE', 'AVAILABLE', 'INSTALLED_BY_DEFAULT'].includes(installation)) {
        fail(`codex marketplace: invalid policy.installation "${installation}"`);
      }
      if (!['ON_INSTALL', 'ON_USE'].includes(authentication)) {
        fail(`codex marketplace: invalid policy.authentication "${authentication}"`);
      }
    }
  }
  if (missing.size) fail(`${label}: missing ${[...missing].join(', ')}`);
}

// --- Report ---------------------------------------------------------------

for (const check of checks) console.log(`  ✔ ${check}`);
if (errors.length) {
  console.error(`\n✘ ${errors.length} problem(s):`);
  for (const error of errors) console.error(`  ✘ ${error}`);
  process.exit(1);
}
console.log('\n✔ Plugin manifests are consistent.');
