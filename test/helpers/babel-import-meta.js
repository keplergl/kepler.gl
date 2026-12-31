// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// CommonJS has no `import.meta`. Tests never start the workers it locates, so any valid URL works.
module.exports = ({template}) => ({
  visitor: {
    MetaProperty(path) {
      path.replaceWith(template.expression.ast`({url: 'file:///'})`);
    }
  }
});
