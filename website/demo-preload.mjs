// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const DEMO_ENTRY = 'src/components/demo.js';

/**
 * Without a hint the browser finds the demo chunks only after it has run bundle.js, which adds
 * round trips. All pages share one index.html, so preload them from a script that checks the path.
 * @param {string} html
 * @param {import('esbuild').Metafile} metafile
 */
export function addDemoPreload(html, {outputs}) {
  const demo = Object.keys(outputs).find(path => outputs[path].entryPoint === DEMO_ENTRY);
  if (!demo) {
    throw new Error(`No chunk was built for ${DEMO_ENTRY}`);
  }

  const chunks = new Set([demo]);
  for (const chunk of chunks) {
    outputs[chunk].imports
      .filter(({kind, external}) => kind === 'import-statement' && !external)
      .forEach(({path}) => chunks.add(path));
  }

  const urls = JSON.stringify([...chunks].map(path => path.replace(/^dist/, '')));
  const script = `<script>
      if (/^\\/(demo|auth)(\\/|$)/.test(location.pathname)) {
        ${urls}.forEach(function(href) {
          var link = document.createElement('link');
          link.rel = 'modulepreload';
          link.href = href;
          document.head.appendChild(link);
        });
      }
    </script>`;
  return html.replace('</head>', () => `  ${script}\n  </head>`);
}
