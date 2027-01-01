# docs.kepler.gl

The kepler.gl documentation site, built with [Docusaurus](https://docusaurus.io/). It publishes the Markdown files in `docs`, `examples` and `contributing` from where they are, and `SUMMARY.md` at the repository root defines the navigation.

```bash
yarn install
yarn start   # local preview
yarn test
yarn build   # fails on links to pages that do not exist
```

- `lib/docs-source.js` maps files to URLs. It keeps the URLs docs.kepler.gl used before, so change it with care.
- `lib/remark-repo-links.js` makes links written for GitHub work on the site.
- `lib/llms-plugin.js` publishes `llms.txt`, `llms-full.txt` and a Markdown copy of each page.
- `static/_redirects` holds the Netlify redirects.

## Deployment

`netlify.toml` has the build settings. In Netlify, create a site from this repository, set its base directory to `website-secondary`, and add `docs.kepler.gl` as its domain.
