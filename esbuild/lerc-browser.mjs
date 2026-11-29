// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

export const lercBrowserPlugin = {
  name: 'lerc-browser',
  setup(build) {
    build.onResolve({filter: /^module$/}, args => {
      // LERC only executes this dynamic import inside its Node.js branch.
      if (
        args.kind === 'dynamic-import' &&
        /[/\\]lerc[/\\]LercDecode\.es\.js$/.test(args.importer)
      ) {
        return {path: args.path, external: true};
      }
    });
  }
};
