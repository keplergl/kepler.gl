// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {VIS_STATE_MERGERS} from '@kepler.gl/reducers';

const TEST_CASES = [
  {
    testMessage: 'interactionConfig preserves the first explicit brushing endpoint',
    propName: 'interactionConfig',
    configsToMerge: [
      {brush: {enabled: true, size: 3}},
      {brush: {enabled: true, size: 2, endpoint: 'target'}},
      {brush: {enabled: true, size: 5, endpoint: 'source'}}
    ],
    expected: {brush: {enabled: true, size: 5, endpoint: 'target'}}
  },
  {
    testMessage: 'interactionConfig preserves the first explicit geocoder result focus',
    propName: 'interactionConfig',
    configsToMerge: [
      {geocoder: {enabled: false}},
      {geocoder: {enabled: true, focusMode: 'centerPin'}},
      {geocoder: {enabled: true, focusMode: 'fitBounds'}}
    ],
    expected: {geocoder: {enabled: true, limitSearch: false, focusMode: 'centerPin'}}
  },
  {
    testMessage: 'interactionConfig keeps location info on when any map turned it on',
    propName: 'interactionConfig',
    configsToMerge: [
      {geocoder: {enabled: true, showLocationInfo: false}},
      {geocoder: {enabled: true, showLocationInfo: true}}
    ],
    expected: {geocoder: {enabled: true, limitSearch: false, showLocationInfo: true}}
  },
  {
    testMessage:
      "interactionConfig (with input configs' tooltips.fieldsToShow with no repeated fields)",
    propName: 'interactionConfig',
    configsToMerge: [
      {
        tooltip: {
          enabled: true,
          fieldsToShow: {
            'point-dataset': [
              {name: 'DateTime', format: null},
              {name: 'Latitude', format: null},
              {name: 'Longitude', format: null}
            ],
            'trip-dataset': [{name: 'vendor', format: null}]
          },
          timezone: 'America/Guayaquil',
          compareMode: true,
          compareType: 'absolute'
        },
        geocoder: {enabled: true, color: [255, 0, 0]},
        brush: {enabled: true, size: 0.5},
        coordinate: {enabled: false}
      },
      {
        tooltip: {
          enabled: true,
          fieldsToShow: {
            'trip-dataset': [{name: 'customer', format: null}]
          },
          timezone: 'UTC',
          compareMode: true,
          compareType: 'relative'
        },
        geocoder: {enabled: true, color: [0, 128, 255]},
        brush: {enabled: true, size: 2},
        coordinate: {enabled: false}
      },
      {
        tooltip: {
          enabled: true,
          fieldsToShow: {},
          timezone: 'America/Guayaquil',
          compareMode: true,
          compareType: 'relative'
        },
        geocoder: {enabled: false},
        brush: {enabled: true, size: 3},
        coordinate: {enabled: false}
      },
      {
        tooltip: {
          enabled: false,
          fieldsToShow: {},
          timezone: null,
          compareMode: false,
          compareType: 'relative'
        },
        geocoder: {enabled: false},
        brush: {enabled: false, size: 1},
        coordinate: {enabled: false}
      }
    ],
    expected: {
      tooltip: {
        enabled: true,
        fieldsToShow: {
          'point-dataset': [
            {name: 'DateTime', format: null},
            {name: 'Latitude', format: null},
            {name: 'Longitude', format: null}
          ],
          'trip-dataset': [
            {name: 'vendor', format: null},
            {name: 'customer', format: null}
          ]
        },
        timezone: 'America/Guayaquil',
        compareMode: true,
        compareType: 'relative'
      },
      geocoder: {enabled: true, limitSearch: false, color: [255, 0, 0]},
      brush: {enabled: true, size: 3},
      coordinate: {enabled: false}
    }
  },
  {
    testMessage:
      "interactionConfig (with input configs' tooltips.fieldsToShow with some repeated fields)",
    propName: 'interactionConfig',
    configsToMerge: [
      {
        tooltip: {
          enabled: true,
          fieldsToShow: {
            'point-dataset': [
              {name: 'DateTime', format: null},
              {name: 'Latitude', format: null},
              {name: 'Longitude', format: null}
            ],
            'trip-dataset': [{name: 'vendor', format: null}]
          },
          compareMode: true,
          compareType: 'absolute'
        },
        geocoder: {enabled: true},
        brush: {enabled: true, size: 0.5},
        coordinate: {enabled: false}
      },
      {
        tooltip: {
          enabled: true,
          fieldsToShow: {
            'trip-dataset': [
              {name: 'customer', format: null},
              {name: 'vendor', format: null}
            ],
            'point-dataset': [
              {name: 'DateTime', format: null},
              {name: 'Latitude', format: null},
              {name: 'Longitude', format: null}
            ]
          },
          compareMode: true,
          compareType: 'relative'
        },
        geocoder: {enabled: true},
        brush: {enabled: true, size: 2},
        coordinate: {enabled: false}
      },
      {
        tooltip: {
          enabled: true,
          fieldsToShow: {},
          compareMode: true,
          compareType: 'relative'
        },
        geocoder: {enabled: false},
        brush: {enabled: true, size: 3},
        coordinate: {enabled: false}
      }
    ],
    expected: {
      tooltip: {
        enabled: true,
        fieldsToShow: {
          'point-dataset': [
            {name: 'DateTime', format: null},
            {name: 'Latitude', format: null},
            {name: 'Longitude', format: null}
          ],
          'trip-dataset': [
            {name: 'vendor', format: null},
            {name: 'customer', format: null}
          ]
        },
        compareMode: true,
        compareType: 'relative'
      },
      geocoder: {enabled: true, limitSearch: false},
      brush: {enabled: true, size: 3},
      coordinate: {enabled: false}
    }
  },
  {
    testMessage: 'interactionConfig (with an explicitly null tooltip timezone)',
    propName: 'interactionConfig',
    configsToMerge: [
      {
        tooltip: {
          enabled: true,
          fieldsToShow: {},
          timezone: null,
          compareMode: false,
          compareType: 'absolute'
        }
      },
      {
        tooltip: {
          enabled: false,
          fieldsToShow: {},
          compareMode: false,
          compareType: 'absolute'
        }
      }
    ],
    expected: {
      tooltip: {
        enabled: true,
        fieldsToShow: {},
        timezone: null,
        compareMode: false,
        compareType: 'absolute'
      }
    }
  },
  {
    testMessage: 'interactionConfig (legend present only on later configs)',
    propName: 'interactionConfig',
    configsToMerge: [
      {
        tooltip: {enabled: true, fieldsToShow: {}, compareMode: false, compareType: 'absolute'},
        brush: {enabled: false, size: 0.5},
        coordinate: {enabled: false}
      },
      {
        tooltip: {enabled: false, fieldsToShow: {}, compareMode: false, compareType: 'absolute'},
        brush: {enabled: false, size: 0.5},
        coordinate: {enabled: false},
        legend: {
          enabled: true,
          hideInvisibleLayers: true,
          highlightRanges: true,
          fadeOtherLayers: true
        }
      }
    ],
    expected: {
      tooltip: {
        enabled: true,
        fieldsToShow: {},
        compareMode: false,
        compareType: 'absolute'
      },
      brush: {enabled: false, size: 0.5},
      coordinate: {enabled: false},
      legend: {
        enabled: true,
        hideInvisibleLayers: true,
        highlightRanges: true,
        fadeOtherLayers: true
      }
    }
  },
  {
    testMessage: 'layerBlending (with a majority of "additive" values)',
    propName: 'layerBlending',
    configsToMerge: ['normal', 'additive', 'additive'],
    expected: 'additive'
  },
  {
    testMessage: 'layerBlending (with all undefined or null values)',
    propName: 'layerBlending',
    configsToMerge: [undefined, null, undefined],
    expected: null
  },
  {
    testMessage: 'overlayBlending (with 3 unique values)',
    propName: 'overlayBlending',
    configsToMerge: ['normal', 'screen', 'darken'],
    expected: 'normal'
  },
  {
    testMessage: 'overlayBlending (with some undefined values)',
    propName: 'overlayBlending',
    configsToMerge: [undefined, 'darken', undefined, 'darken', 'screen', undefined],
    expected: 'darken'
  },
  {
    testMessage: 'animationConfig',
    propName: 'animationConfig',
    configsToMerge: [
      {currentTime: 500, speed: 1},
      {currentTime: 100, speed: 5}
    ],
    expected: {currentTime: 100, speed: 1, timeFormat: null, timezone: null}
  },
  {
    testMessage: 'animationConfig with timezone and time format',
    propName: 'animationConfig',
    configsToMerge: [
      {currentTime: 500, speed: 1, timeFormat: 'L LTS', timezone: 'America/Guayaquil'},
      {currentTime: 300, speed: 2, timeFormat: null, timezone: 'UTC'},
      {currentTime: 100, speed: 5, timeFormat: null, timezone: 'America/Guayaquil'},
      {currentTime: 200, speed: 3}
    ],
    expected: {currentTime: 100, speed: 1, timeFormat: 'L LTS', timezone: 'America/Guayaquil'}
  },
  {
    testMessage:
      'interactionConfig zoomOpacity concatenates controllers and drops duplicate layer ids',
    propName: 'interactionConfig',
    configsToMerge: [
      {
        zoomOpacity: {
          enabled: false,
          controllers: [
            {
              id: 'c1',
              layerIds: ['l1', 'l2'],
              stops: {appear: 1, full: 3, fade: 8, gone: 12}
            }
          ]
        }
      },
      {
        zoomOpacity: {
          enabled: true,
          controllers: [
            {
              id: 'c2',
              layerIds: ['l2', 'l3'],
              stops: {appear: 4, full: 6, fade: 10, gone: 14}
            }
          ]
        }
      }
    ],
    expected: {
      zoomOpacity: {
        enabled: true,
        controllers: [
          {
            id: 'c1',
            layerIds: ['l1', 'l2'],
            stops: {appear: 1, full: 3, fade: 8, gone: 12}
          },
          {
            id: 'c2',
            layerIds: ['l3'],
            stops: {appear: 4, full: 6, fade: 10, gone: 14}
          }
        ]
      }
    }
  },
  {
    testMessage: 'editor',
    propName: 'editor',
    configsToMerge: [
      {features: [], visible: undefined},
      {features: [{foo: 'bar'}], visible: true},
      {features: [{foo: 'bar'}, {abc: 'def'}], visible: false}
    ],
    expected: {
      features: [{foo: 'bar'}, {foo: 'bar'}, {abc: 'def'}],
      visible: true
    }
  }
];

describe('VisStateMergers: combineConfigs', () => {
  test.each(TEST_CASES)('$testMessage', ({propName, configsToMerge, expected}) => {
    const {combineConfigs} = VIS_STATE_MERGERS.find(
      m => m.prop === propName && typeof m.combineConfigs === 'function'
    );

    expect(combineConfigs(configsToMerge)).toEqual(expected);
  });
});
