// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {isObject} from './utils';
import Console from 'global/console';

// Flat messages since react-intl does not seem to support nested structures
// Adapted from https://medium.com/siren-apparel-press/internationalization-and-localization-of-sirenapparel-eu-sirenapparel-us-and-sirenapparel-asia-ddee266066a2
export const flattenMessages = (nestedMessages, prefix = '') => {
  return Object.keys(nestedMessages).reduce((messages, key) => {
    const value = nestedMessages[key];
    const prefixedKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      messages[prefixedKey] = value;
    } else {
      Object.assign(messages, flattenMessages(value, prefixedKey));
    }
    return messages;
  }, {});
};

function mergeOverrides(messages, overrides) {
  const merged = {...messages, ...overrides};
  // A custom storage tab name applies at every width unless it has its own compact label.
  if ('modal.loadData.storage' in overrides && !('modal.loadData.storageShort' in overrides)) {
    delete merged['modal.loadData.storageShort'];
  }
  return merged;
}

export const mergeMessages = (defaultMessages, userMessages) => {
  if (!isObject(userMessages) || !isObject(userMessages.en)) {
    Console.error(
      'message should be an object and contain at least the `en` translation. Read more at https://docs.kepler.gl/docs/api-reference/localization'
    );

    return defaultMessages;
  }

  const userEnFlat = flattenMessages(userMessages.en);
  return Object.fromEntries(
    Object.keys(defaultMessages).map(locale => {
      const messages = mergeOverrides(defaultMessages[locale], userEnFlat);
      const overrides = locale !== 'en' && userMessages[locale];
      return [locale, overrides ? mergeOverrides(messages, flattenMessages(overrides)) : messages];
    })
  );
};
