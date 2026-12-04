// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {WidgetModel} from './types';
import {KeplerGlWidget} from './widget';
import './styles.css';

export default {
  initialize({model}: {model: WidgetModel}) {
    return () => {};
  },

  render({model, el}: {model: WidgetModel; el: HTMLElement}) {
    const widget = new KeplerGlWidget(model, el);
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
