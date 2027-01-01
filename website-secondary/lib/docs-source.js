// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Maps the Markdown files in this repository to pages on docs.kepler.gl. The files stay where they
// are, and SUMMARY.md defines the navigation.

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const SITE_URL = 'https://docs.kepler.gl';
const REPO_URL = 'https://github.com/keplergl/kepler.gl';
const RAW_URL = 'https://raw.githubusercontent.com/keplergl/kepler.gl/master';

const INCLUDE = [
  'README.md',
  'CHANGELOG.md',
  'UPGRADE-GUIDE.md',
  'docs/**/*.md',
  'examples/README.md',
  'examples/*/README.md',
  'contributing/*.md'
];
const EXCLUDE = ['docs/RFC/**', 'contributing/AI-QA-GUIDE.md', '**/node_modules/**'];

// Pages whose URL differs from their file path. These URLs are already linked from other sites.
const SLUGS = {
  'README.md': '/readme',
  'docs/release-notes.md': '/release-notes',
  'docs/upgrade-guide-v3.3.md': '/upgrade-guide-v3.3',
  'docs/user-guides/i-FAQ.md': '/docs/user-guides/faq'
};
const FOLDER_SLUGS = {'b-add-data-layers': 'add-data-to-layers'};

const toPosix = file => file.split(path.sep).join('/');

/** True when a repository path is published as a page. */
function isDoc(file) {
  if (/^docs\/RFC\//.test(file) || file === 'contributing/AI-QA-GUIDE.md') return false;
  return (
    /^(README|CHANGELOG|UPGRADE-GUIDE)\.md$/.test(file) ||
    /^docs\/.+\.md$/.test(file) ||
    /^examples\/([^/]+\/)?README\.md$/.test(file) ||
    /^contributing\/[^/]+\.md$/.test(file)
  );
}

/** URL path of a Markdown file, or of a folder that has no README. */
function slugFor(file) {
  if (SLUGS[file]) return SLUGS[file];
  const segments = file
    .replace(/\.md$/, '')
    .split('/')
    .map(segment => FOLDER_SLUGS[segment] || segment.toLowerCase());
  if (segments[segments.length - 1] === 'readme') segments.pop();
  return `/${segments.join('/')}`;
}

/** Document id that Docusaurus gives a file. */
const docIdFor = file => file.replace(/\.md$/, '');

/** Parses the nested list in SUMMARY.md into [{label, file, children}]. */
function parseSummary(markdown) {
  const root = {children: []};
  const stack = [{indent: -1, node: root}];
  for (const line of markdown.split('\n')) {
    const match = line.match(/^(\s*)[*-] \[(.+)\]\(([^)]+)\)\s*$/);
    if (match) {
      const indent = match[1].length;
      const node = {label: match[2], file: match[3], children: []};
      while (stack[stack.length - 1].indent >= indent) stack.pop();
      stack[stack.length - 1].node.children.push(node);
      stack.push({indent, node});
    }
  }
  return root.children;
}

const readSummary = () => parseSummary(fs.readFileSync(path.join(REPO_ROOT, 'SUMMARY.md'), 'utf8'));

/**
 * Turns the parsed summary into a Docusaurus sidebar. An entry with children whose file does not
 * exist becomes a generated index page. A missing file without children is an error.
 */
function toSidebar(entries, fileExists = file => fs.existsSync(path.join(REPO_ROOT, file))) {
  return entries.map(({label, file, children}) => {
    const exists = fileExists(file);
    if (!children.length) {
      if (!exists) throw new Error(`SUMMARY.md links to ${file}, which does not exist.`);
      return {type: 'doc', id: docIdFor(file), label};
    }
    return {
      type: 'category',
      label,
      link: exists
        ? {type: 'doc', id: docIdFor(file)}
        : {type: 'generated-index', title: label, slug: slugFor(file)},
      items: toSidebar(children, fileExists)
    };
  });
}

/** Sidebar label of every file listed in the summary. The first mention wins. */
function labelsByFile(entries, labels = {}) {
  for (const {label, file, children} of entries) {
    labels[file] = labels[file] || label;
    labelsByFile(children, labels);
  }
  return labels;
}

/** Page title and URL for a file, so the Markdown needs no front matter. */
function frontMatterFor(file, content, labels) {
  const frontMatter = {slug: slugFor(file)};
  const firstLine = content.split('\n').find(line => line.trim()) || '';
  if (/^# /.test(firstLine)) return frontMatter;
  const heading = firstLine.match(/^## (.+)$/);
  if (heading || file === 'README.md') {
    // The page already shows its own heading.
    return {...frontMatter, title: heading ? heading[1].trim() : labels[file], hide_title: true};
  }
  return {...frontMatter, title: labels[file] || path.posix.basename(file, '.md')};
}

/**
 * Resolves a relative link found in `file`.
 * Returns {doc} for a published page, {url} for any other repository file, or null when the link is
 * not relative or its target does not exist.
 */
function resolveLink(file, link) {
  if (/^([a-z][a-z\d+.-]*:|\/|#|\?)/i.test(link) || !link) return null;
  const [, target, suffix] = link.match(/^([^#?]*)(.*)$/);
  const resolved = path.posix
    .normalize(path.posix.join(path.posix.dirname(file), decodeURI(target)))
    .replace(/\/$/, '');
  if (resolved.startsWith('..')) return null;
  for (const candidate of [resolved, `${resolved}.md`, path.posix.join(resolved, 'README.md')]) {
    const absolute = path.join(REPO_ROOT, candidate);
    if (isDoc(candidate) && fs.existsSync(absolute)) return {doc: candidate, suffix};
  }
  const absolute = path.join(REPO_ROOT, resolved);
  if (!fs.existsSync(absolute)) return null;
  const kind = fs.statSync(absolute).isDirectory() ? 'tree' : 'blob';
  return {url: `${REPO_URL}/${kind}/master/${resolved}${suffix}`};
}

module.exports = {
  EXCLUDE,
  INCLUDE,
  RAW_URL,
  REPO_ROOT,
  REPO_URL,
  SITE_URL,
  frontMatterFor,
  isDoc,
  labelsByFile,
  parseSummary,
  readSummary,
  resolveLink,
  slugFor,
  toPosix,
  toSidebar
};
