// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {WidgetModel} from './types';
import {KeplerGlWidget} from './widget';
import './styles.css';

export default {
  initialize(_context: {model: WidgetModel}) {
    // Each rendered view owns its subscriptions and cleans them up on unmount.
    return () => undefined;
  },

  render({model, el}: {model: WidgetModel; el: HTMLElement}) {
    const widget = new KeplerGlWidget(model, el);
    widget.mount();

    const onDataChange = () => widget.onDataChange();
    const onConfigChange = () => widget.onConfigChange();
    const onHeightChange = () => widget.onHeightChange();
    const onMessage = (message: unknown) => widget.onMessage(message);

    model.on('change:data', onDataChange);
    model.on('change:config', onConfigChange);
    model.on('change:height', onHeightChange);
    model.on('msg:custom', onMessage);

    return () => {
      model.off('change:data', onDataChange);
      model.off('change:config', onConfigChange);
      model.off('change:height', onHeightChange);
      model.off('msg:custom', onMessage);
      widget.unmount();
    };
  }
};
