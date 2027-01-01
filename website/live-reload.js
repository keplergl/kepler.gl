// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Injected by esbuild.config.mjs in development only.
new EventSource('/esbuild').addEventListener('change', () => window.location.reload());
