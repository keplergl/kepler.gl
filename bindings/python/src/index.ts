// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {WidgetModel} from './types';
import {KeplerGlWidget} from './widget';
import {ConfigSync} from './utils/config-sync';
import './styles.css';

// anywidget calls this once for each widget model, and `render` for each displayed view of it.
export default () => {
  let configSync: ConfigSync;

  return {
    initialize({model}: {model: WidgetModel}) {
      configSync = new ConfigSync(model);
      // Each rendered view owns its subscriptions and cleans them up on unmount.
      return () => configSync.dispose();
    },

    render({model, el}: {model: WidgetModel; el: HTMLElement}) {
      const widget = new KeplerGlWidget(model, el, configSync);
      widget.mount();

      const onDataChange = () => widget.onDataChange();
      const onConfigChange = () => widget.onConfigChange();
      const onHeightChange = () => widget.onHeightChange();

      model.on('change:data', onDataChange);
      model.on('change:config', onConfigChange);
      model.on('change:height', onHeightChange);

      return () => {
        model.off('change:data', onDataChange);
        model.off('change:config', onConfigChange);
        model.off('change:height', onHeightChange);
        widget.unmount();
      };
    }
  };
};
