// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const fs = require('fs/promises');
const path = require('path');
const {RAW_URL, REPO_ROOT, SITE_URL, readSummary, resolveLink, slugFor} = require('./docs-source');

// Code comes first, so links inside code samples are matched as code and left alone.
const CODE = /^ {0,3}(`{3,}|~{3,})[^]*?^ {0,3}\1[^\n]*$|(`+)[^`](?:[^]*?[^`])?\2(?!`)/;
const LINKS = [
  /\]\((?<inline>[^)\s]+)/, // [label](link) and ![alt](link)
  /^ {0,3}\[[^\]\n]+\]:[ \t]*(?<definition>\S+)/, // [label]: link
  /<(?:img|a)\b[^>]*?\b(?:src|href)=["'](?<html>[^"']+)/
];
const CODE_OR_LINK = new RegExp([CODE, ...LINKS].map(({source}) => source).join('|'), 'gm');
const IMAGE = /\.(gif|jpe?g|png|svg|webp)$/i;

/** Makes relative links and images absolute, because the page is read outside the repository. */
function absoluteLinks(file, markdown) {
  return markdown.replace(CODE_OR_LINK, (match, ...args) => {
    const {inline, definition, html} = args[args.length - 1];
    const link = inline || definition || html;
    const target = link && resolveLink(file, link);
    if (!target) return match;
    let url = target.url;
    if (target.doc) {
      url = `${SITE_URL}${slugFor(target.doc)}.md${target.suffix}`;
    } else if (IMAGE.test(link)) {
      url = `${RAW_URL}/${path.posix.join(path.posix.dirname(file), link)}`;
    }
    return match.slice(0, -link.length) + url;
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
