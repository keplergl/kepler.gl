// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {test} = require('node:test');
const {
  REPO_ROOT,
  frontMatterFor,
  isDoc,
  labelsByFile,
  parseSummary,
  readSummary,
  resolveLink,
  slugFor,
  toSidebar
} = require('../lib/docs-source');
const {absoluteLinks} = require('../lib/llms-plugin');
const remarkRepoLinks = require('../lib/remark-repo-links');

test('slugFor keeps the URLs docs.kepler.gl already uses', () => {
  const expected = {
    'CHANGELOG.md': '/changelog',
    'contributing/DEVELOPERS.md': '/contributing/developers',
    'docs/README.md': '/docs',
    'docs/release-notes.md': '/release-notes',
    'docs/user-guides/i-FAQ.md': '/docs/user-guides/faq',
    'docs/user-guides/b-kepler-gl-workflow/b-add-data-layers/b-create-a-layer.md':
      '/docs/user-guides/b-kepler-gl-workflow/add-data-to-layers/b-create-a-layer'
  };
  for (const [file, slug] of Object.entries(expected)) assert.equal(slugFor(file), slug);
});

test('toSidebar nests entries and generates an index for a folder without a README', () => {
  const summary = parseSummary(
    '# Table of contents\n\n* [A](a/README.md)\n  * [B](a/b/README.md)\n    * [C](a/b/c.md)\n* [D](d.md)\n'
  );
  const sidebar = toSidebar(summary, file => file !== 'a/b/README.md');
  assert.deepEqual(sidebar, [
    {
      type: 'category',
      label: 'A',
      link: {type: 'doc', id: 'a/README'},
      items: [
        {
          type: 'category',
          label: 'B',
          link: {type: 'generated-index', title: 'B', slug: '/a/b'},
          items: [{type: 'doc', id: 'a/b/c', label: 'C'}]
        }
      ]
    },
    {type: 'doc', id: 'd', label: 'D'}
  ]);
});

test('toSidebar rejects a page that does not exist', () => {
  assert.throws(() => toSidebar(parseSummary('* [Gone](gone.md)'), () => false), /gone\.md/);
});

test('SUMMARY.md lists every published page with the exact file name', () => {
  const tracked = execFileSync('git', ['ls-files', '*.md'], {cwd: REPO_ROOT, encoding: 'utf8'})
    .trim()
    .split('\n');
  const listed = labelsByFile(readSummary());
  assert.deepEqual(
    tracked.filter(file => isDoc(file) && !listed[file]),
    []
  );
});

test('frontMatterFor only adds a title when the page does not start with one', () => {
  const labels = {'docs/a.md': 'Label'};
  assert.deepEqual(frontMatterFor('docs/a.md', '# Title\n', labels), {slug: '/docs/a'});
  assert.deepEqual(frontMatterFor('docs/a.md', '\n## Title\n', labels), {
    slug: '/docs/a',
    title: 'Title',
    hide_title: true
  });
  assert.deepEqual(frontMatterFor('docs/a.md', '<!-- generated -->\n', labels), {
    slug: '/docs/a',
    title: 'Label'
  });
});

test('resolveLink separates pages from other repository files', () => {
  const file = 'docs/user-guides/README.md';
  assert.deepEqual(resolveLink(file, './effects.md#x'), {
    doc: 'docs/user-guides/effects.md',
    suffix: '#x'
  });
  assert.deepEqual(resolveLink(file, '../api-reference/'), {
    doc: 'docs/api-reference/README.md',
    suffix: ''
  });
  assert.deepEqual(resolveLink(file, '../../src/layers'), {
    url: 'https://github.com/keplergl/kepler.gl/tree/master/src/layers'
  });
  for (const link of ['https://kepler.gl', '#anchor', '/docs', './missing.md', '../../../x', '']) {
    assert.equal(resolveLink(file, link), null);
  }
});

test('absoluteLinks points every kind of relative link at the site', () => {
  const site = 'https://docs.kepler.gl';
  const raw = 'https://raw.githubusercontent.com/keplergl/kepler.gl/master';
  const cases = [
    ['docs/README.md', '[a](./user-guides/i-FAQ.md#b)', `[a](${site}/docs/user-guides/faq.md#b)`],
    ['docs/README.md', '[`a`](./user-guides/)', `[\`a\`](${site}/docs/user-guides.md)`],
    [
      'docs/README.md',
      '[![a](./user-guides/images/kepler-gl-mcp.jpg)](./user-guides/effects.md)',
      `[![a](${raw}/docs/user-guides/images/kepler-gl-mcp.jpg)](${site}/docs/user-guides/effects.md)`
    ],
    [
      'examples/README.md',
      'Text\n\n[get-started]: get-started/README.md\n[b]: https://a.b\n',
      `Text\n\n[get-started]: ${site}/examples/get-started.md\n[b]: https://a.b\n`
    ],
    [
      'README.md',
      '<img width="600" src="./screenshots/screenshot.png">',
      `<img width="600" src="${raw}/screenshots/screenshot.png">`
    ]
  ];
  for (const [file, markdown, expected] of cases) {
    assert.equal(absoluteLinks(file, markdown), expected);
  }
});

test('absoluteLinks leaves code samples and other links unchanged', () => {
  for (const markdown of [
    '```markdown\n- [a](docs/README.md)\n[b]: docs/README.md\n```',
    '~~~\n<img src="./screenshots/screenshot.png">\n~~~',
    'Write `[a](docs/README.md)` or ``[`a`](docs/README.md)``.',
    '[a](#b) [c](https://kepler.gl) [d](./missing.md)'
  ]) {
    assert.equal(absoluteLinks('README.md', markdown), markdown);
  }
});

test('remarkRepoLinks rewrites links, anchors and extra titles for the site', () => {
  const link = url => ({type: 'link', url});
  const heading = depth => ({type: 'heading', depth});
  const transform = children => {
    const tree = {type: 'root', children};
    remarkRepoLinks()(tree, {path: `${REPO_ROOT}/docs/api-reference/actions/actions.md`});
    return tree.children;
  };
  assert.deepEqual(
    transform([
      link('../reducers/map-style.md#mapStyleUpdatersLoadMapStylesUpdater'),
      link('../reducers/#TOP'),
      link('#ADD'),
      link('../../../src/layers'),
      link('https://example.com/#Keep')
    ]).map(({url}) => url),
    [
      '../reducers/map-style.md#loadmapstylesupdater',
      '../reducers/README.md#top',
      '#add',
      'https://github.com/keplergl/kepler.gl/tree/master/src/layers',
      'https://example.com/#Keep'
    ]
  );
  assert.deepEqual(
    transform([heading(1), heading(1), heading(2)]).map(({depth}) => depth),
    [1, 2, 3]
  );
  assert.deepEqual(
    transform([heading(1), heading(2)]).map(({depth}) => depth),
    [1, 2]
  );
});
