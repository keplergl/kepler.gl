// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {readSummary, toSidebar} from './lib/docs-source';

// SUMMARY.md at the repository root is the table of contents.
const sidebars: SidebarsConfig = {docs: toSidebar(readSummary()) as SidebarsConfig[string]};

export default sidebars;
