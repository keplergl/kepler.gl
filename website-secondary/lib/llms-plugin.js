// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const fs = require('fs/promises');
const path = require('path');
const {RAW_URL, REPO_ROOT, SITE_URL, readSummary, resolveLink, slugFor} = require('./docs-source');

/** Makes relative links and images absolute, because the page is read outside the repository. */
function absoluteLinks(file, markdown) {
  return markdown.replace(/(!?)(\[[^\]]*\]\()([^)\s]+)/g, (match, image, before, link) => {
    const target = resolveLink(file, link);
    if (!target) return match;
    if (target.doc) return `${before}${SITE_URL}${slugFor(target.doc)}.md${target.suffix}`;
    const url = image
      ? `${RAW_URL}/${path.posix.join(path.posix.dirname(file), link)}`
      : target.url;
    return `${image}${before}${url}`;
  });
}

const linkList = (entries, indent = '') =>
  entries
    .map(({label, file, children}) =>
      [
        `${indent}- [${label}](${SITE_URL}${slugFor(file)}.md)`,
        ...(children.length ? [linkList(children, `${indent}  `)] : [])
      ].join('\n')
    )
    .join('\n');

const flatten = entries => entries.flatMap(entry => [entry, ...flatten(entry.children)]);

/**
 * Publishes llms.txt, llms-full.txt and a Markdown copy of each page at `<page URL>.md`.
 * kepler.gl/llms.txt links to these files.
 */
module.exports = function llmsPlugin() {
  return {
    name: 'kepler-llms',
    async postBuild({outDir}) {
      const summary = readSummary();
      const pages = [];
      const written = new Set();
      for (const {label, file, children} of flatten(summary)) {
        const slug = slugFor(file);
        if (!written.has(slug)) {
          written.add(slug);
          const source = await fs.readFile(path.join(REPO_ROOT, file), 'utf8').catch(() => null);
          const markdown =
            source === null ? `# ${label}\n\n${linkList(children)}\n` : absoluteLinks(file, source);
          const output = path.join(outDir, `${slug}.md`);
          await fs.mkdir(path.dirname(output), {recursive: true});
          await fs.writeFile(output, markdown);
          pages.push(markdown.trim());
        }
      }
      await fs.writeFile(
        path.join(outDir, 'llms.txt'),
        `# kepler.gl\n\n## Pages\n\n${linkList(summary)}\n`
      );
      await fs.writeFile(path.join(outDir, 'llms-full.txt'), `${pages.join('\n\n')}\n`);
    }
  };
};
module.exports.absoluteLinks = absoluteLinks;
