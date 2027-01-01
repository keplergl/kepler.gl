// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const path = require('path');
const {RAW_URL, REPO_ROOT, resolveLink, toPosix} = require('./docs-source');

function visit(node, visitor) {
  visitor(node);
  (node.children || []).forEach(child => visit(child, visitor));
}

/** Heading anchors are lowercase, and the API reference lists updaters without their object name. */
const normalizeAnchor = url =>
  url.replace(
    /#(?:(?:combined|mapstate|mapstyle|uistate|visstate)updaters(?=.))?(.*)$/i,
    (_, anchor) => `#${anchor.toLowerCase()}`
  );

/**
 * Docusaurus expects one top-level heading. It leaves others out of the table of contents and drops
 * their anchors, so this moves everything below the title down one level.
 */
function demoteExtraTitles(tree) {
  const headings = tree.children.filter(node => node.type === 'heading');
  if (headings.slice(1).some(({depth}) => depth === 1)) {
    headings.slice(1).forEach(heading => {
      heading.depth = Math.min(heading.depth + 1, 6);
    });
  }
}

/**
 * Makes links written for GitHub work on the site. Links to folders point at the folder's README,
 * and links to source files open on GitHub. Docusaurus resolves links between pages itself.
 */
module.exports = function remarkRepoLinks() {
  return (tree, vfile) => {
    const file = toPosix(path.relative(REPO_ROOT, vfile.path));
    demoteExtraTitles(tree);
    visit(tree, node => {
      if (node.type === 'link' || node.type === 'definition') {
        const target = resolveLink(file, node.url);
        if (target && target.url) {
          node.url = target.url;
        } else if (target) {
          const relative = path.posix.relative(path.posix.dirname(file), target.doc);
          node.url = `${relative.startsWith('.') ? '' : './'}${relative}${normalizeAnchor(
            target.suffix
          )}`;
        } else if (node.url.startsWith('#')) {
          node.url = normalizeAnchor(node.url);
        }
      } else if (node.type === 'html') {
        // Docusaurus only bundles images written in Markdown syntax.
        node.value = node.value.replace(
          /(<img\b[^>]*\bsrc=["'])(\.{1,2}\/[^"']+)/g,
          (_, before, src) =>
            `${before}${RAW_URL}/${path.posix.join(path.posix.dirname(file), src)}`
        );
      }
    });
  };
};
