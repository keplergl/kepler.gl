// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {EmitterParticleSettings} from './emitter-particle-layer';

export type EmitterEffect =
  | 'volcano'
  | 'wildfire'
  | 'stack'
  | 'geyser'
  | 'fountain'
  | 'waterfall'
  | 'rain'
  | 'thunderstorm'
  | 'lightning'
  | 'aurora'
  | 'tornado'
  | 'dustStorm';

/** The soft cloud, or what moves fast: lava, flames, water, rain or lightning. */
export type EmitterPartGroup = 'plume' | 'jet';

export type EmitterPart = {
  id: string;
  /** The switch that hides the part. Parts without a group are always drawn. */
  group?: EmitterPartGroup;
  /** Number of particles, relative to `particlesPerEmitter`. */
  share: number;
  /** Adds light instead of covering what is behind. */
  glow?: boolean;
  /** Whether the wind moves this part. */
  drifts?: boolean;
  /** Whether the part extends over the width of the source, across its facing direction. */
  spansWidth?: boolean;
  /**
   * Colors the part with the layer color: brightness and opacity (0-255) at birth and at the end.
   * Colors in `props` take precedence, and parts without a tint have only those.
   */
  tint?: {start: [number, number]; end: [number, number]};
  props: EmitterParticleSettings;
};

type EmitterEffectSettings = {
  /** Suggested layer color. */
  color: [number, number, number];
  /** Suggested width or diameter in meters, for effects that have one. */
  width?: number;
  /** Whether a value of zero in the data means that there is nothing to draw. */
  isOffAtZero?: boolean;
  parts: EmitterPart[];
};

export const DEFAULT_EMITTER_EFFECT: EmitterEffect = 'volcano';

const RAIN: EmitterPart = {
  id: 'rain',
  group: 'jet',
  share: 3,
  drifts: true,
  spansWidth: true,
  props: {
    motion: 'fall',
    isRound: true,
    lifetime: 1.5,
    startColor: [150, 184, 216, 190],
    endColor: [150, 184, 216, 160],
    hotColor: [150, 184, 216, 255],
    sizeRange: [0.004, 0.004],
    sizeMinPixels: 0.8,
    ventRadius: 0,
    spread: 0,
    streak: 0.2
  }
};

export const EMITTER_EFFECTS: Record<EmitterEffect, EmitterEffectSettings> = {
  volcano: {
    color: [205, 198, 194],
    parts: [
      {
        id: 'ash',
        group: 'plume',
        share: 1,
        drifts: true,
        tint: {start: [0.42, 235], end: [1, 150]},
        props: {
          motion: 'plume',
          lifetime: 14,
          hotColor: [255, 110, 25, 255],
          sizeRange: [0.035, 0.19],
          ventRadius: 0.02,
          spread: 0.12,
          umbrella: 0.22,
          burst: 0.35
        }
      },
      {
        id: 'lava',
        group: 'jet',
        share: 0.8,
        glow: true,
        props: {
          motion: 'ballistic',
          heightScale: 0.32,
          lifetime: 3.2,
          startColor: [255, 150, 40, 255],
          endColor: [225, 45, 8, 255],
          hotColor: [255, 245, 190, 255],
          sizeRange: [0.032, 0.016],
          sizeMinPixels: 1.2,
          ventRadius: 0.04,
          spread: 1.3,
          streak: 0.09,
          burst: 0.7
        }
      }
    ]
  },
  wildfire: {
    color: [158, 148, 140],
    parts: [
      {
        id: 'smoke',
        group: 'plume',
        share: 1,
        drifts: true,
        tint: {start: [0.4, 215], end: [1, 130]},
        props: {
          motion: 'plume',
          lifetime: 16,
          hotColor: [255, 120, 35, 255],
          sizeRange: [0.05, 0.24],
          ventRadius: 0.06,
          spread: 0.2,
          umbrella: 0.16,
          burst: 0.2
        }
      },
      {
        id: 'flames',
        group: 'jet',
        share: 0.35,
        glow: true,
        drifts: true,
        props: {
          motion: 'plume',
          heightScale: 0.16,
          lifetime: 1.4,
          // Kept dim: overlapping flames add up, and would otherwise burn out to white.
          startColor: [255, 105, 20, 95],
          endColor: [200, 35, 5, 110],
          hotColor: [255, 150, 50, 255],
          sizeRange: [0.24, 0.06],
          ventRadius: 0.55,
          spread: 0,
          burst: 0.3
        }
      },
      {
        id: 'embers',
        group: 'jet',
        share: 0.15,
        glow: true,
        drifts: true,
        props: {
          motion: 'plume',
          heightScale: 0.5,
          lifetime: 4,
          startColor: [255, 170, 60, 255],
          endColor: [230, 60, 10, 255],
          hotColor: [255, 235, 180, 255],
          sizeRange: [0.012, 0.006],
          sizeMinPixels: 1.2,
          ventRadius: 0.12,
          spread: 0.25,
          burst: 0.6
        }
      }
    ]
  },
  stack: {
    color: [222, 225, 228],
    parts: [
      {
        id: 'smoke',
        group: 'plume',
        share: 1,
        drifts: true,
        tint: {start: [0.85, 170], end: [1, 90]},
        props: {
          motion: 'plume',
          lifetime: 12,
          sizeRange: [0.02, 0.16],
          ventRadius: 0.008,
          spread: 0.06,
          umbrella: 0.1,
          burst: 0.1
        }
      }
    ]
  },
  geyser: {
    color: [236, 244, 250],
    parts: [
      {
        id: 'steam',
        group: 'plume',
        share: 0.7,
        drifts: true,
        tint: {start: [0.95, 130], end: [1, 70]},
        props: {
          motion: 'plume',
          lifetime: 10,
          sizeRange: [0.04, 0.17],
          ventRadius: 0.015,
          spread: 0.1,
          umbrella: 0.16,
          burst: 0.5
        }
      },
      {
        id: 'water',
        group: 'jet',
        share: 1,
        drifts: true,
        tint: {start: [1, 230], end: [0.9, 160]},
        props: {
          motion: 'ballistic',
          heightScale: 0.7,
          lifetime: 3,
          sizeRange: [0.02, 0.014],
          sizeMinPixels: 1,
          ventRadius: 0.012,
          spread: 0.18,
          streak: 0.1,
          burst: 0.5,
          minPeak: 0.4,
          landsAtVent: true
        }
      }
    ]
  },
  fountain: {
    color: [176, 216, 240],
    parts: [
      {
        id: 'water',
        group: 'jet',
        share: 1.5,
        drifts: true,
        tint: {start: [1, 230], end: [0.9, 170]},
        props: {
          motion: 'ballistic',
          lifetime: 3.2,
          sizeRange: [0.02, 0.014],
          sizeMinPixels: 1,
          ventRadius: 0.015,
          spread: 0.5,
          streak: 0.08,
          minPeak: 0.7,
          landsAtVent: true
        }
      }
    ]
  },
  waterfall: {
    color: [214, 232, 243],
    width: 1000,
    parts: [
      {
        id: 'mist',
        group: 'plume',
        share: 0.4,
        drifts: true,
        spansWidth: true,
        tint: {start: [1, 75], end: [1, 25]},
        props: {
          motion: 'plume',
          heightScale: 0.35,
          lifetime: 7,
          sizeRange: [0.2, 0.5],
          ventRadius: 0.2,
          spread: 0.3,
          umbrella: 0.2
        }
      },
      {
        id: 'water',
        group: 'jet',
        share: 2.5,
        spansWidth: true,
        tint: {start: [1, 170], end: [1, 110]},
        props: {
          motion: 'fall',
          lifetime: 2.6,
          sizeRange: [0.012, 0.024],
          sizeMinPixels: 1,
          ventRadius: 0.03,
          spread: 0.12,
          streak: 0.3,
          burst: 0.2
        }
      }
    ]
  },
  rain: {
    color: [186, 193, 202],
    width: 6000,
    isOffAtZero: true,
    parts: [
      RAIN,
      {
        id: 'cloud',
        group: 'plume',
        share: 0.4,
        drifts: true,
        spansWidth: true,
        tint: {start: [1, 170], end: [1, 170]},
        props: {
          motion: 'cloud',
          isRound: true,
          lifetime: 12,
          sizeRange: [0.12, 0.2],
          spread: 0.45
        }
      }
    ]
  },
  thunderstorm: {
    color: [122, 128, 142],
    width: 8000,
    isOffAtZero: true,
    parts: [
      RAIN,
      {
        // Covers what is behind, or it would be invisible on a pale map.
        id: 'lightning',
        share: 0.2,
        spansWidth: true,
        props: {
          motion: 'bolt',
          isRound: true,
          startColor: [110, 145, 255, 255],
          endColor: [110, 145, 255, 255],
          hotColor: [255, 255, 255, 255],
          sizeRange: [0.05, 0.028],
          sizeMinPixels: 6
        }
      },
      {
        id: 'cloud',
        group: 'plume',
        share: 0.5,
        drifts: true,
        spansWidth: true,
        tint: {start: [1, 185], end: [1, 185]},
        props: {
          motion: 'cloud',
          isRound: true,
          lifetime: 12,
          sizeRange: [0.12, 0.2],
          spread: 0.7,
          flash: 1
        }
      }
    ]
  },
  lightning: {
    color: [110, 145, 255],
    isOffAtZero: true,
    parts: [
      {
        id: 'lightning',
        group: 'jet',
        share: 0.3,
        tint: {start: [1, 255], end: [1, 255]},
        props: {
          motion: 'bolt',
          hotColor: [255, 255, 255, 255],
          sizeRange: [0.05, 0.028],
          sizeMinPixels: 6
        }
      }
    ]
  },
  aurora: {
    color: [70, 255, 150],
    width: 40000,
    isOffAtZero: true,
    parts: [
      {
        id: 'lights',
        group: 'plume',
        share: 1.5,
        glow: true,
        spansWidth: true,
        tint: {start: [1, 90], end: [1, 90]},
        props: {
          motion: 'curtain',
          lifetime: 8,
          endColor: [190, 70, 235, 90],
          sizeRange: [0.01, 0.01],
          spread: 1.5
        }
      }
    ]
  },
  tornado: {
    color: [140, 134, 128],
    parts: [
      {
        id: 'funnel',
        group: 'plume',
        share: 1.6,
        drifts: true,
        tint: {start: [1, 175], end: [1, 175]},
        props: {
          motion: 'vortex',
          lifetime: 5,
          sizeRange: [0.035, 0.13],
          ventRadius: 0.02,
          spread: 0.24
        }
      },
      {
        id: 'debris',
        group: 'jet',
        share: 0.35,
        props: {
          motion: 'vortex',
          heightScale: 0.16,
          lifetime: 4,
          startColor: [132, 108, 84, 170],
          endColor: [150, 126, 100, 120],
          hotColor: [132, 108, 84, 170],
          sizeRange: [0.2, 0.36],
          ventRadius: 0.45,
          spread: 0.6
        }
      }
    ]
  },
  dustStorm: {
    color: [206, 160, 106],
    width: 20000,
    parts: [
      {
        id: 'dust',
        group: 'plume',
        share: 2,
        spansWidth: true,
        tint: {start: [1, 185], end: [1, 185]},
        props: {
          motion: 'wall',
          lifetime: 10,
          sizeRange: [0.08, 0.13],
          spread: 1.4
        }
      }
    ]
  }
};

/** Settings of an effect. A name this version does not know falls back to the default effect. */
export function getEmitterEffect(effect?: string): EmitterEffectSettings {
  return EMITTER_EFFECTS[effect as EmitterEffect] ?? EMITTER_EFFECTS[DEFAULT_EMITTER_EFFECT];
}

/**
 * Parts of an effect that are drawn. An effect made of a single group always draws it: there is
 * nothing to choose from, and a switch left off in another effect would otherwise hide it.
 */
export function getEmitterParts(
  effect?: string,
  {showPlume = true, showJet = true}: {showPlume?: boolean; showJet?: boolean} = {}
): EmitterPart[] {
  const {parts} = getEmitterEffect(effect);
  if (new Set(parts.map(part => part.group)).size === 1) {
    return parts;
  }
  const isShown = {plume: showPlume, jet: showJet};
  return parts.filter(part => !part.group || isShown[part.group]);
}
