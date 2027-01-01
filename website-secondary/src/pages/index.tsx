// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {ReactNode} from 'react';
import Layout from '@theme/Layout';

import HeroSection from '../components/layout/hero/hero';

export default function Home(): ReactNode {
  return (
    <Layout
      title="Documentation"
      description="Guides, API reference and examples for kepler.gl, an open source geospatial analysis tool for large-scale data sets."
    >
      <HeroSection />
    </Layout>
  );
}
