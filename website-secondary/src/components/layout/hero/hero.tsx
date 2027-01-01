// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {useEffect, useState} from 'react';
import type {ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';

import styles from './hero.module.css';

const IMAGE_ROOT = 'https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/website/hero';
const HERO_IMAGES = ['hexagon', 'points', 'contours'].map(
  name => `${IMAGE_ROOT}/kepler.gl-${name}.png`
);

export default function HeroSection(): ReactNode {
  const [currentImage, setCurrentImage] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const interval = setInterval(
      () => setCurrentImage(index => (index + 1) % HERO_IMAGES.length),
      5000
    );
    return () => clearInterval(interval);
  }, []);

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
      <div className={styles.images} role="img" aria-label="Maps made with kepler.gl">
        {HERO_IMAGES.map((src, index) => (
          <img
            key={src}
            src={src}
            alt=""
            className={clsx(styles.image, index === currentImage && styles.visible)}
          />
        ))}
      </div>
    </main>
  );
}
