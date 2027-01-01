// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {lazy, PureComponent, Suspense} from 'react';
import {ThemeProvider} from 'styled-components';
import Window from 'global/window';

import {theme} from '../styles';
import {SECTIONS} from '../content';
import Hero from './hero';
import Showcase from './showcase';
import Examples from './examples';
import Tutorials from './tutorials';
import Walkthrough from './walkthrough';
import Features from './features';
import Ecosystems from './ecosystems';
import Studio from './studio';
import Desktop from './desktop';
import Footer from './footer';
import Section from './common/section';
import Header from './header';
import Announcement from '../../../examples/demo-app/src/components/announcement';

// The banner imports kepler.gl components, so load it only when it is shown.
const Banner = lazy(() => import('../../../examples/demo-app/src/components/banner'));

const BannerKey = 'kgHideBanner-iiba';
const BannerHeight = 30;
const BACKGROUND_COLOR = '#2E7CF6';

const SECTION_CONTENT = {
  showcase: Showcase,
  walkthrough: Walkthrough,
  features: Features,
  examples: Examples,
  tutorials: Tutorials,
  ecosystems: Ecosystems,
  studio: Studio,
  desktop: Desktop
};

export default class Home extends PureComponent {
  state = {
    showBanner: false
  };

  componentDidMount() {
    // delay 2s to show the banner
    // if (!window.localStorage.getItem(BannerKey)) {
    //   window.setTimeout(this._showBanner, 3000);
    // }
  }

  _showBanner = () => {
    this.setState({showBanner: true});
  };

  _hideBanner = () => {
    this.setState({showBanner: false});
  };

  _disableBanner = () => {
    this._hideBanner();
    Window.localStorage.setItem(BannerKey, 'true');
  };

  render() {
    return (
      <ThemeProvider theme={theme}>
        <div>
          {this.state.showBanner ? (
            <Suspense fallback={null}>
              <Banner
                show={this.state.showBanner}
                height={BannerHeight}
                bgColor={BACKGROUND_COLOR}
                onClose={this._hideBanner}
              >
                <Announcement onDisable={this._disableBanner} />
              </Banner>
            </Suspense>
          ) : null}
          <Header />
          <Hero />
          {SECTIONS.map(({id, title, description, icon, isDark, background}, i) => {
            const SectionContent = SECTION_CONTENT[id];
            return (
              <Section
                key={`section-${i}`}
                title={title}
                description={description}
                icon={icon}
                isDark={isDark}
                background={background}
              >
                <SectionContent />
              </Section>
            );
          })}
          <Footer />
        </div>
      </ThemeProvider>
    );
  }
}
