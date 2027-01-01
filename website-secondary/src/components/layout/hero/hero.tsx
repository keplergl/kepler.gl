// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';

import styles from './hero.module.css';

const IMAGE_ROOT = 'https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/website/hero';

export default function HeroSection(): ReactNode {
  return (
    <main
      className={styles.hero}
      style={{backgroundImage: `url(${IMAGE_ROOT}/kepler.gl-background.png)`}}
    >
      <h1 className={styles.title}>kepler.gl documentation</h1>
      <p className={styles.description}>
        Kepler.gl is a powerful <strong>open source</strong> geospatial analysis tool for{' '}
        <strong>large-scale</strong> data sets.
      </p>
      <div className={styles.buttons}>
        <Link className={clsx(styles.button, styles.primary)} to="/docs/user-guides/j-get-started">
          Get started
        </Link>
        <Link className={clsx(styles.button, styles.secondary)} to="/docs/api-reference">
          API reference
        </Link>
        <Link className={clsx(styles.button, styles.light)} href="https://kepler.gl/demo">
          Open the demo
        </Link>
      </div>
      <img
        className={styles.image}
        src={`${IMAGE_ROOT}/kepler.gl-hexagon.png`}
        alt="Hexagon layer on a dark map in kepler.gl"
        width={800}
        height={515}
      />
    </main>
  );
}
