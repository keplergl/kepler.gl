// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import path from 'path';
import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import {
  EXCLUDE,
  INCLUDE,
  REPO_ROOT,
  REPO_URL,
  SITE_URL,
  frontMatterFor,
  labelsByFile,
  readSummary,
  toPosix
} from './lib/docs-source';
import remarkRepoLinks from './lib/remark-repo-links';

const labels = labelsByFile(readSummary());

const OPENJS_LINKS = [
  ['The OpenJS Foundation', 'https://openjsf.org'],
  ['Terms of Use', 'https://terms-of-use.openjsf.org'],
  ['Privacy Policy', 'https://privacy-policy.openjsf.org'],
  ['Bylaws', 'https://bylaws.openjsf.org'],
  ['Code of Conduct', 'https://code-of-conduct.openjsf.org'],
  ['Trademark Policy', 'https://trademark-policy.openjsf.org'],
  ['Trademark List', 'https://trademark-list.openjsf.org']
]
  .map(([label, href]) => `<a href="${href}">${label}</a>`)
  .join(' | ');

const config: Config = {
  title: 'kepler.gl',
  tagline: 'Open source geospatial analysis tool for large-scale data sets',
  favicon: 'img/favicon.png',
  url: SITE_URL,
  baseUrl: '/',
  trailingSlash: false,
  organizationName: 'keplergl',
  projectName: 'kepler.gl',
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'warn',
  future: {v4: true},
  markdown: {
    // The docs are also read on GitHub, so .md files are CommonMark and not MDX.
    format: 'detect',
    hooks: {onBrokenMarkdownLinks: 'throw', onBrokenMarkdownImages: 'throw'},
    parseFrontMatter: async params => {
      const result = await params.defaultParseFrontMatter(params);
      const file = toPosix(path.relative(REPO_ROOT, params.filePath));
      return {
        ...result,
        frontMatter: {...frontMatterFor(file, result.content, labels), ...result.frontMatter}
      };
    }
  },
  presets: [
    [
      'classic',
      {
        docs: {
          path: '..',
          routeBasePath: '/',
          include: INCLUDE,
          exclude: EXCLUDE,
          numberPrefixParser: false,
          sidebarPath: './sidebars.ts',
          editUrl: ({docPath}) => `${REPO_URL}/edit/master/${docPath}`,
          beforeDefaultRemarkPlugins: [remarkRepoLinks],
          remarkPlugins: [remarkMath],
          rehypePlugins: [rehypeKatex]
        },
        blog: false,
        sitemap: {ignorePatterns: ['/search']},
        theme: {
          customCss: [require.resolve('katex/dist/katex.min.css'), './src/css/custom.css']
        }
      } satisfies Preset.Options
    ]
  ],
  plugins: ['./lib/llms-plugin.js'],
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        docsRouteBasePath: '/',
        docsDir: '..',
        indexBlog: false,
        hashed: true
      }
    ]
  ],
  themeConfig: {
    navbar: {
      title: 'kepler.gl',
      logo: {alt: 'kepler.gl logo', src: 'img/favicon.png'},
      items: [
        {to: '/docs/user-guides', label: 'User guides', position: 'left'},
        {to: '/docs/api-reference', label: 'API reference', position: 'left'},
        {to: '/docs/keplergl-jupyter', label: 'Jupyter', position: 'left'},
        {to: '/examples', label: 'Examples', position: 'left'},
        {href: 'https://kepler.gl/demo', label: 'Demo', position: 'right'},
        {href: REPO_URL, label: 'GitHub', position: 'right'}
      ]
    },
    footer: {
      style: 'dark',
      logo: {
        alt: 'OpenJS Foundation',
        src: 'img/openjs-foundation.svg',
        href: 'https://openjsf.org',
        height: 32
      },
      links: [
        {
          title: 'Docs',
          items: [
            {label: 'Get started', to: '/docs/user-guides/j-get-started'},
            {label: 'API reference', to: '/docs/api-reference'},
            {label: 'Change log', to: '/changelog'}
          ]
        },
        {
          title: 'Project',
          items: [
            {label: 'kepler.gl', href: 'https://kepler.gl'},
            {label: 'Support policy', href: 'https://kepler.gl/policy'},
            {label: 'Contributing', to: '/contributing'},
            {label: 'GitHub', href: REPO_URL}
          ]
        },
        {
          title: 'vis.gl libraries',
          items: [
            {label: 'deck.gl', href: 'https://deck.gl'},
            {label: 'luma.gl', href: 'https://luma.gl'},
            {label: 'loaders.gl', href: 'https://loaders.gl'},
            {label: 'react-map-gl', href: 'https://visgl.github.io/react-map-gl'}
          ]
        }
      ],
      copyright: `<p>Copyright <a href="https://openjsf.org">OpenJS Foundation</a> and kepler.gl contributors. All rights reserved. The <a href="https://openjsf.org">OpenJS Foundation</a> has registered trademarks and uses trademarks. For a list of trademarks of the <a href="https://openjsf.org">OpenJS Foundation</a>, please see our <a href="https://trademark-policy.openjsf.org">Trademark Policy</a> and <a href="https://trademark-list.openjsf.org">Trademark List</a>. Trademarks and logos not indicated on the <a href="https://trademark-list.openjsf.org">list of OpenJS Foundation trademarks</a> are trademarks&trade; or registered&reg; trademarks of their respective holders. Use of them does not imply any affiliation with or endorsement by them.</p><p>${OPENJS_LINKS}</p>`
    },
    docs: {sidebar: {hideable: true, autoCollapseCategories: true}},
    colorMode: {respectPrefersColorScheme: true},
    prism: {
      theme: prismThemes.oneLight,
      darkTheme: prismThemes.oneDark,
      additionalLanguages: ['bash', 'json', 'python', 'sql', 'diff']
    }
  } satisfies Preset.ThemeConfig
};

export default config;
