// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * A small page that downloads the map from `mapPath` and replaces itself with it.
 * The map runs in the same window after `document.write`, so this script must not declare
 * variables: they could clash with those of the map.
 */
export function getMapLoaderHtml(title, mapPath) {
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8"/>
    <title>${escapeHtml(title)}</title>
    <style>
      body {margin: 0; background: #29323c; color: #a0a7b4; font: 13px 'Helvetica Neue', Helvetica, sans-serif;}
      #status {position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;}
    </style>
  </head>
  <body>
    <div id="status" role="status">Loading map…</div>
    <script>
      fetch(${JSON.stringify(mapPath)})
        .then(function(response) {
          if (!response.ok) {
            throw new Error('Status ' + response.status);
          }
          return response.text();
        })
        .then(
          function(html) {
            document.open();
            document.write(html);
            document.close();
          },
          function(error) {
            console.error('kepler.gl: failed to load the map', error);
            document.getElementById('status').textContent =
              'Failed to load the map. Check your internet connection and reload the page.';
          }
        );
    </script>
  </body>
</html>
`;
}
