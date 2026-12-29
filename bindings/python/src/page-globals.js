// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/**
 * Replaces `globalThis.luma` and `globalThis.deck` in the bundle (see esbuild.options.mjs).
 *
 * luma.gl and deck.gl throw when they find a different version of themselves on the page. A
 * notebook page can hold one: a map drawn before keplergl was upgraded, or another widget built on
 * deck.gl. Each copy of the widget therefore keeps these to itself.
 */
export const keplerGlPageGlobals = {};
