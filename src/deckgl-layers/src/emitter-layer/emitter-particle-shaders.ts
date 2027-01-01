// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/** Most parts that one effect can consist of. */
export const MAX_PARTS = 3;

// Integers default to different precisions in the two stages, which would fail to link.
const uniformBlock = `\
struct EmitterPart {
  vec4 startColor;
  vec4 endColor;
  vec4 hotColor;
  vec2 size;
  float heightScale;
  float birthPhase;
  float birthInterval;
  float lifetime;
  float ventRadius;
  float spread;
  float umbrella;
  float streak;
  float burst;
  float sizeMinPixels;
  float sizeMaxPixels;
  float minPeak;
  float landsAtVent;
  float isRound;
  float drifts;
  float spansWidth;
  float cover;
  float flash;
  highp int birthIndex;
  highp int motion;
  highp int firstParticle;
};

layout(std140) uniform emitterUniforms {
  EmitterPart parts[${MAX_PARTS}];
  float time;
  float loopPhase;
  float strikePhase;
  highp int strikeIndex;
} emitter;
`;

/** Values of the `motion` uniform. */
export const MOTIONS = {
  plume: 0,
  ballistic: 1,
  fall: 2,
  cloud: 3,
  bolt: 4,
  curtain: 5,
  vortex: 6,
  wall: 7
};

/** Every emitter gets at most one lightning strike in this many seconds. */
export const STRIKE_SECONDS = 3;
/** Slow waves repeat after this many seconds. */
export const LOOP_SECONDS = 240;

const partUniformTypes = {
  startColor: 'vec4<f32>',
  endColor: 'vec4<f32>',
  hotColor: 'vec4<f32>',
  size: 'vec2<f32>',
  heightScale: 'f32',
  birthPhase: 'f32',
  birthInterval: 'f32',
  lifetime: 'f32',
  ventRadius: 'f32',
  spread: 'f32',
  umbrella: 'f32',
  streak: 'f32',
  burst: 'f32',
  sizeMinPixels: 'f32',
  sizeMaxPixels: 'f32',
  minPeak: 'f32',
  landsAtVent: 'f32',
  isRound: 'f32',
  drifts: 'f32',
  spansWidth: 'f32',
  cover: 'f32',
  flash: 'f32',
  birthIndex: 'i32',
  motion: 'i32',
  firstParticle: 'i32'
} as const;

export const emitterUniforms = {
  name: 'emitter',
  vs: uniformBlock,
  fs: uniformBlock,
  uniformTypes: {
    parts: [partUniformTypes, MAX_PARTS],
    time: 'f32',
    loopPhase: 'f32',
    strikePhase: 'f32',
    strikeIndex: 'i32'
  } as const
};

// One instance is one emitter. The particles of all its parts are the vertices of a single draw (six
// per particle), so an emitter is finished before the next one starts and covers it. Per-row
// attributes, picking and the GPU filter work as they do for any other layer.
export const vs = `\
#version 300 es
#define SHADER_NAME emitter-particle-layer-vertex-shader

in vec3 instancePositions;
in vec3 instancePositions64Low;
in float instanceHeights;
in vec2 instanceDrifts;
in float instanceWidths;
in float instanceFacings;
in float instanceIntensities;
in vec2 instanceActiveTimes;
in float instanceSeeds;

out vec4 vColor;
out vec2 vUv;
out float vHeat;
out float vSeed;
flat out highp int vPart;

// The part that the current particle belongs to.
EmitterPart part;
// The current lightning strike of the emitter, its brightness, and the branch of the bolt.
int strike;
float strikeGlow;
int boltBranch;

const float TAU = 6.28318530718;
const int MOTION_PLUME = ${MOTIONS.plume};
const int MOTION_BALLISTIC = ${MOTIONS.ballistic};
const int MOTION_FALL = ${MOTIONS.fall};
const int MOTION_CLOUD = ${MOTIONS.cloud};
const int MOTION_BOLT = ${MOTIONS.bolt};
const int MOTION_CURTAIN = ${MOTIONS.curtain};
const int MOTION_VORTEX = ${MOTIONS.vortex};
const int MOTION_WALL = ${MOTIONS.wall};
const vec2 CORNERS[6] = vec2[6](
  vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0),
  vec2(-1.0, 1.0), vec2(1.0, -1.0), vec2(1.0, 1.0)
);

uvec4 emitter_pcg4d(uvec4 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return v;
}

vec4 emitter_random(int birth, int stream) {
  uvec4 bits = emitter_pcg4d(uvec4(uint(birth), uint(instanceSeeds), uint(stream), 7u));
  return vec4(bits >> 8u) / 16777216.0;
}

// Emission strength that wanders over consecutive births, giving puffs instead of a steady jet.
float emitter_burst(int birth) {
  const int LENGTH = 48;
  int cell = birth / LENGTH;
  float f = smoothstep(0.0, 1.0, float(birth - cell * LENGTH) / float(LENGTH));
  float strength = mix(emitter_random(cell, 9).x, emitter_random(cell + 1, 9).x, f);
  return mix(1.0, strength * strength, part.burst);
}

// Finds the current strike. A second, weaker flash follows the first one.
void emitter_find_strike() {
  float phase = emitter.strikePhase + emitter_random(0, 20).x;
  strike = emitter.strikeIndex + int(floor(phase));
  vec4 r = emitter_random(strike, 21);
  float seconds = (fract(phase) - 0.6 * r.x) * ${STRIKE_SECONDS.toFixed(1)};
  float next = seconds - mix(0.25, 0.4, r.y);
  strikeGlow = seconds < 0.0 || r.w >= instanceIntensities
    ? 0.0 : max(exp(-6.0 * seconds), next < 0.0 ? 0.0 : 0.7 * exp(-5.0 * next));
}

// Wave that travels slowly and stays smooth after hours. cycles is a whole number per loop.
float emitter_wave(float x, float cycles, float shift) {
  return sin(x + TAU * (cycles * emitter.loopPhase + shift));
}

// Buoyant ash: fast at the vent, slowing with height, then spreading sideways and drifting.
// Returned in units of the emitter height, without drift.
vec3 emitter_plume(float age, vec4 r, vec4 r2) {
  float rise = (1.0 - exp(-2.6 * age)) / (1.0 - exp(-2.6));
  float z = rise * mix(0.72, 1.08, r2.x);
  float angle = r.x * TAU + age * mix(-1.5, 1.5, r2.y);
  float radius = sqrt(r.y) * (
    part.ventRadius + part.spread * z + part.umbrella * smoothstep(0.35, 1.0, age)
  );
  vec2 swirl = vec2(sin(age * 9.0 + r2.z * TAU), cos(age * 7.0 + r2.w * TAU)) * 0.03 * age;
  return vec3(vec2(cos(angle), sin(angle)) * radius + swirl, z);
}

// Lava or water: a parabola whose flight time follows from its peak height.
vec3 emitter_arc(float age, vec4 r) {
  float peak = mix(part.minPeak, 1.0, r.z * r.z);
  float t = age / (0.42 * sqrt(peak));
  float z = peak * (1.0 - (t - 1.0) * (t - 1.0));
  float radius = part.ventRadius * sqrt(r.y) + part.spread * mix(0.15, 1.0, r.y) * age;
  return vec3(vec2(cos(r.x * TAU), sin(r.x * TAU)) * radius, z);
}

// Falling water leaves the lip with some speed and lands in front of the emitter's position. Rain,
// the round case, falls at a constant speed.
vec3 emitter_fall(float age, vec4 r, vec2 facing) {
  float z = 1.0 - age * mix(part.isRound > 0.5 ? 1.0 : 0.45, 1.0, age);
  float jitter = part.ventRadius * (r.y - 0.5) * (1.0 + age);
  return vec3(facing * (part.spread * (age - 1.0) + jitter), z);
}

// Height of a cloud particle above the flat base, in units of the emitter height. The cloud is
// thickest in the middle. place is the position inside the source, from -0.5 to 0.5.
float emitter_cloud_level(float height, vec2 place, vec4 r) {
  float thickness = part.spread * min(1.0, instanceWidths / height);
  return thickness * max(0.0, 1.0 - 4.0 * dot(place, place)) * r.z;
}

vec3 emitter_cloud(float age, float height, vec2 place, vec4 r, vec4 r2) {
  float angle = r2.x * TAU + age * 3.0;
  vec2 churn = vec2(cos(angle), sin(angle)) * 0.05 * min(1.0, instanceWidths / height);
  return vec3(churn, 1.0 + emitter_cloud_level(height, place, r));
}

// Zigzag with ever smaller and more frequent turns.
vec2 emitter_zigzag(float u, int stream) {
  vec2 sum = vec2(0.0);
  float turns = 3.0;
  float size = 0.22;
  for (int i = 0; i < 4; i++) {
    int turn = int(floor(u * turns));
    int first = strike * 64;
    vec2 from = emitter_random(first + turn, stream + i).xy;
    vec2 to = emitter_random(first + turn + 1, stream + i).xy;
    sum += (mix(from, to, u * turns - float(turn)) - 0.5) * size;
    turns *= 2.3;
    size *= 0.45;
  }
  return sum;
}

// Point of a bolt, from the cloud (0) to the ground or the tip of a branch (1).
vec3 emitter_bolt(float u) {
  vec2 end = emitter_zigzag(1.0, 30);
  if (boltBranch == 0) return vec3(emitter_zigzag(u, 30) - end, 1.0 - u);
  vec4 r = emitter_random(strike * 8 + boltBranch, 22);
  float fork = mix(0.1, 0.7, r.x);
  float reach = (1.0 - fork) * mix(0.35, 0.8, r.y);
  float angle = r.z * TAU;
  int stream = 30 + boltBranch * 4;
  vec2 bend = (emitter_zigzag(u, stream) - emitter_zigzag(0.0, stream)) * reach;
  return vec3(
    emitter_zigzag(fork, 30) - end + vec2(cos(angle), sin(angle)) * reach * u * 0.7 + bend,
    1.0 - fork - reach * u
  );
}

// Polar lights: rays above a folded line. u is the position along the ray, from its base.
vec3 emitter_curtain(float u, vec2 place, vec4 r, vec4 r2, vec2 facing, float height) {
  float sheet = floor(r2.x * 2.0);
  float x = place.x * TAU;
  vec4 shift = emitter_random(int(sheet), 23);
  float fold = 0.11 * emitter_wave(x * 1.3, 5.0, shift.x) + 0.05 * emitter_wave(x * 3.1, -9.0, shift.y)
    + 0.018 * emitter_wave(x * 9.0, 16.0, shift.z) + 0.22 * sheet;
  float reach = part.spread * mix(0.55, 1.0, r2.y);
  return vec3(facing * fold * instanceWidths / height, 1.0 + 0.04 * r.y + reach * u);
}

// How bright the lights are at a place: patches that travel along the curtain.
float emitter_curtain_light(vec2 place, vec4 r2) {
  float shift = emitter_random(int(floor(r2.x * 2.0)), 23).w;
  float x = place.x * TAU;
  float patches = 0.5 + 0.3 * emitter_wave(x * 1.7, 11.0, shift)
    + 0.2 * emitter_wave(x * 4.3, -23.0, shift * 3.0);
  return mix(0.12, 1.0, patches * patches) * smoothstep(0.5, 0.36, abs(place.x));
}

// Tornado: air that circles a swaying axis, faster where the funnel is narrow.
vec3 emitter_vortex(float age, vec4 r, vec4 r2) {
  float z = min(1.0, r.x + 0.12 * age);
  float radius = (part.ventRadius + part.spread * pow(z, 3.0))
    * mix(mix(0.8, 0.2, z), 1.1, sqrt(r.z));
  float speed = 4.5 / (0.6 + 2.0 * z);
  float angle = r.y * TAU + age * part.lifetime * speed;
  vec2 axis = 0.09 * z * vec2(
    emitter_wave(z * 4.0, 31.0, r2.x * 0.02), emitter_wave(z * 3.0 + 1.0, 23.0, r2.x * 0.02)
  );
  return vec3(axis + vec2(cos(angle), sin(angle)) * radius, z);
}

// Dust storm: a wall with a billowing top that rolls forward.
vec3 emitter_wall(float age, float height, vec2 place, vec4 r, vec4 r2, vec2 facing) {
  float x = place.x * instanceWidths / height;
  float shift = emitter_random(0, 24).x;
  float top = 0.72 + 0.15 * emitter_wave(x * 2.3, 3.0, shift)
    + 0.1 * emitter_wave(x * 5.1, -5.0, shift * 7.0);
  // The ends of the wall are lower.
  top *= sqrt(max(0.0, 1.0 - pow(abs(place.x) * 2.0, 4.0)));
  float z = pow(r.x, 1.3) * top;
  float front = 0.12 * emitter_wave(x * 3.7, 4.0, shift * 3.0) - 0.5 * z * z;
  float roll = r2.x * TAU - age * 5.0;
  vec2 turn = 0.07 * vec2(cos(roll), sin(roll));
  return vec3(facing * (front - part.spread * r.y * r.y + turn.x + 0.12 * age), max(0.0, z + turn.y));
}

// Position relative to the emitter, in meters. For rays and bolts, age is the position along them.
vec3 emitter_offset(float age, float height, vec2 place, vec4 r, vec4 r2) {
  float bearing = radians(instanceFacings);
  vec2 facing = vec2(sin(bearing), cos(bearing));
  vec3 path = part.motion == MOTION_FALL ? emitter_fall(age, r, facing)
    : part.motion == MOTION_BALLISTIC ? emitter_arc(age, r)
    : part.motion == MOTION_CLOUD ? emitter_cloud(age, height, place, r, r2)
    : part.motion == MOTION_BOLT ? emitter_bolt(age)
    : part.motion == MOTION_CURTAIN ? emitter_curtain(age, place, r, r2, facing, height)
    : part.motion == MOTION_VORTEX ? emitter_vortex(age, r, r2)
    : part.motion == MOTION_WALL ? emitter_wall(age, height, place, r, r2, facing)
    : emitter_plume(age, r, r2);
  // Rain is already carried by the wind when it leaves the cloud.
  float carried = part.motion == MOTION_FALL ? age
    : part.motion == MOTION_VORTEX ? pow(path.z, 1.5) : pow(age, 1.5);
  path.xy += part.drifts * instanceDrifts * carried;
  vec3 offset = path * height;
  offset.xy += (part.isRound > 0.5 ? place : vec2(facing.y, -facing.x) * place.x)
    * part.spansWidth * instanceWidths;
  // On the globe, deck.gl orients offsets west-south-up instead of east-north-up.
  if (project.projectionMode == PROJECTION_MODE_GLOBE) offset.xy = -offset.xy;
  return offset;
}

void main(void) {
  geometry.worldPosition = instancePositions;
  geometry.pickingColor = picking_getPickingColorFromInstanceID();

  int particle = gl_VertexID / 6;
  int partIndex = 0;
  for (int i = 1; i < ${MAX_PARTS}; i++) {
    if (particle >= emitter.parts[i].firstParticle) partIndex = i;
  }
  part = emitter.parts[partIndex];
  particle -= part.firstParticle;
  vPart = partIndex;
  vec2 corner = CORNERS[gl_VertexID % 6];
  int birth = (part.birthIndex - particle) & 0x7fffffff;
  float ageSeconds = (part.birthPhase + float(particle)) * part.birthInterval;
  float age = ageSeconds / part.lifetime;
  float birthTime = emitter.time - ageSeconds;
  vec4 r = emitter_random(birth, 1);
  vec4 r2 = emitter_random(birth, 2);

  bool isBolt = part.motion == MOTION_BOLT;
  // Rays and bolts are lines between two points instead of puffs.
  bool isLine = isBolt || part.motion == MOTION_CURTAIN;
  strikeGlow = 0.0;
  if (isBolt || part.flash > 0.0) emitter_find_strike();
  if (isBolt) {
    // All pieces of a bolt appear together.
    age = 0.0;
    birthTime = emitter.time;
  }

  bool hidden = age >= 1.0
    || !(instanceHeights > 0.0)
    || birthTime < instanceActiveTimes.x
    || birthTime > instanceActiveTimes.y
    || (isBolt ? strikeGlow < 0.01 : r.w >= instanceIntensities * emitter_burst(birth));

  float height = instanceHeights * part.heightScale;
  vec4 r3 = isBolt ? emitter_random(strike, 25) : emitter_random(birth, 3);
  vec2 place = part.isRound > 0.5
    ? 0.5 * sqrt(r3.x) * vec2(cos(r3.y * TAU), sin(r3.y * TAU))
    : vec2(r3.x - 0.5, 0.0);
  hidden = hidden || (part.isRound > 0.5 && !(instanceWidths > 0.0));

  // Start and end of a line. Half of a bolt's pieces form its trunk, the others its branches.
  vec2 line = vec2(0.0, 1.0);
  boltBranch = 0;
  if (isBolt) {
    const int BRANCHES = 5;
    int pieces = max(1, int(part.lifetime / part.birthInterval + 0.5));
    int trunk = (pieces + 1) / 2;
    int length = max(1, (pieces - trunk) / BRANCHES);
    int piece = particle;
    if (particle >= trunk) {
      piece = (particle - trunk) % length;
      boltBranch = 1 + (particle - trunk) / length;
      hidden = hidden || boltBranch > BRANCHES;
    }
    line = vec2(piece, piece + 1) / float(boltBranch == 0 ? trunk : length);
  }
  vec3 offsetMeters = emitter_offset(isLine ? line.y : age, height, place, r, r2);
  // Without this, arcs that start on flat ground would continue below the basemap.
  hidden = hidden || offsetMeters.z < (part.landsAtVent > 0.5 ? 0.0 : -instancePositions.z);

  if (hidden) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    vColor = vec4(0.0);
    vUv = vec2(0.0);
    vHeat = 0.0;
    vSeed = 0.0;
    return;
  }

  vec4 clip = project_position_to_clipspace(
    instancePositions, instancePositions64Low, project_size(offsetMeters), geometry.position
  );
  gl_Position = clip;
  DECKGL_FILTER_GL_POSITION(gl_Position, geometry);

  float level = offsetMeters.z / height;
  float growth = part.motion == MOTION_VORTEX ? level * level
    : isBolt ? (boltBranch == 0 ? 0.0 : 1.0) : sqrt(age);
  float sizeFraction = mix(part.size.x, part.size.y, growth) * (isBolt ? 1.0 : mix(0.7, 1.3, r2.z));
  // Larger particles let a wide source stay covered by the same number of them. The size of a cloud
  // follows its diameter, however high it is.
  float reference = part.motion == MOTION_CLOUD
    ? sqrt(instanceWidths * min(height, instanceWidths))
    : part.motion == MOTION_CURTAIN ? instanceWidths
    : sqrt(height * max(height, part.spansWidth * instanceWidths));
  float radiusPixels = clamp(
    project_size_to_pixel(sizeFraction * reference),
    part.sizeMinPixels, part.sizeMaxPixels
  );

  vec2 along = vec2(0.0, 1.0);
  float stretch = 0.0;
  if (part.streak > 0.0 || isLine) {
    // Point the quad along the on-screen motion and trail it back to a slightly earlier position.
    // Extensions may have moved gl_Position (the globe transition does), so compare unmoved points.
    float ageBefore = isLine ? line.x : max(0.0, age - part.streak / part.lifetime);
    vec3 before = emitter_offset(ageBefore, height, place, r, r2);
    vec4 beforeCommon;
    vec4 beforeClip = project_position_to_clipspace(
      instancePositions, instancePositions64Low, project_size(before), beforeCommon
    );
    vec2 motion = (clip.xy / clip.w - beforeClip.xy / beforeClip.w)
      * project.viewportSize * 0.5 / project.devicePixelRatio;
    stretch = length(motion);
    along = stretch > 0.01 ? motion / stretch : along;
  }
  vec3 offset = vec3(
    vec2(along.y, -along.x) * corner.x * radiusPixels
      + along * (corner.y * radiusPixels - (corner.y < 0.0 ? stretch : 0.0)),
    0.0
  );
  DECKGL_FILTER_SIZE(offset, geometry);
  if (part.streak > 0.0 || isLine) {
    // The trail length is measured on screen, so undo the perspective divide.
    gl_Position.xy += offset.xy / project.viewportSize * project.devicePixelRatio * 2.0
      * gl_Position.w;
  } else {
    gl_Position.xy += project_pixel_size_to_clipspace(offset.xy);
  }

  vUv = corner;
  geometry.uv = corner;
  // For pieces of a bolt: their length in widths, which the ends need to join without a gap.
  vSeed = isBolt ? 0.5 + 0.5 * stretch / radiusPixels / 2.0 : r2.w * 64.0;
  bool isSoft = part.motion == MOTION_PLUME || part.motion >= MOTION_CLOUD;
  vHeat = pow(max(0.0, 1.0 - age * (isSoft ? 9.0 : 1.0)), 2.0);
  // Lava cools down as it flies. Water stays visible until it lands.
  float fade = part.motion == MOTION_PLUME ? smoothstep(0.0, 0.03, age) * pow(1.0 - age, 1.4)
    : part.motion == MOTION_CLOUD ? smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(0.7, 1.0, age))
    : part.motion == MOTION_VORTEX || part.motion == MOTION_WALL
      ? smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.8, 1.0, age))
    : isBolt ? strikeGlow * (boltBranch == 0 ? 1.0 : 0.65 * (1.0 - 0.7 * line.y))
    : part.motion == MOTION_CURTAIN
      ? smoothstep(0.0, 0.3, age) * (1.0 - smoothstep(0.7, 1.0, age))
        * emitter_curtain_light(place, r2)
    : part.motion == MOTION_FALL || part.landsAtVent > 0.5 ? 1.0
    : 1.0 - smoothstep(0.55, 1.0, age);
  vColor = mix(part.startColor, part.endColor, smoothstep(0.0, 0.8, age));
  if (part.motion == MOTION_CLOUD) {
    // Little light reaches the base of a cloud.
    float top = part.spread * min(1.0, instanceWidths / height);
    vColor.rgb *= mix(0.5, 1.05, sqrt(emitter_cloud_level(height, place, r) / max(top, 1e-6)));
  }
  if (part.motion == MOTION_VORTEX || part.motion == MOTION_WALL) {
    vColor.rgb *= mix(0.55, 1.05, sqrt(clamp(level, 0.0, 1.0)));
  }
  if (part.flash > 0.0 && strikeGlow > 0.0) {
    // Lightning lights the cloud up from inside, brightest around the strike.
    vec4 s = emitter_random(strike, 25);
    vec2 center = 0.5 * sqrt(s.x) * vec2(cos(s.y * TAU), sin(s.y * TAU));
    vec2 away = (place - center) * 3.2;
    vColor.rgb += vec3(0.75, 0.82, 1.0) * part.flash * strikeGlow * exp(-dot(away, away));
  }
  vColor.a *= fade * layer.opacity;
  DECKGL_FILTER_COLOR(vColor, geometry);
}
`;

export const fs = `\
#version 300 es
#define SHADER_NAME emitter-particle-layer-fragment-shader
precision highp float;

const int MOTION_PLUME = ${MOTIONS.plume};
const int MOTION_CLOUD = ${MOTIONS.cloud};
const int MOTION_BOLT = ${MOTIONS.bolt};
const int MOTION_CURTAIN = ${MOTIONS.curtain};

in vec4 vColor;
in vec2 vUv;
in float vHeat;
in float vSeed;
flat in highp int vPart;

out vec4 fragColor;

float emitter_hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float emitter_noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(emitter_hash(i), emitter_hash(i + vec2(1.0, 0.0)), f.x),
    mix(emitter_hash(i + vec2(0.0, 1.0)), emitter_hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main(void) {
  EmitterPart part = emitter.parts[vPart];
  geometry.uv = vUv;
  bool isLine = part.motion == MOTION_BOLT || part.motion == MOTION_CURTAIN;
  float d = isLine ? abs(vUv.x) : length(vUv);
  if (d >= 1.0 || vColor.a <= 0.0) discard;

  if (part.motion == MOTION_BOLT) {
    // A white channel in a colored glow. The ends of neighboring pieces overlap and add up to one.
    float core = smoothstep(0.16, 0.06, d);
    float joint = min(1.0, (1.0 - abs(vUv.y)) * vSeed);
    fragColor = vec4(
      mix(vColor.rgb, part.hotColor.rgb, core),
      vColor.a * joint * max(core, 0.45 * pow(1.0 - d, 2.0))
    );
  } else if (part.motion == MOTION_CURTAIN) {
    // Sharp at the base, and fading out upwards while the color changes.
    float up = vUv.y * 0.5 + 0.5;
    float light = smoothstep(0.0, 0.1, up) * pow(1.0 - up, 1.6) * pow(1.0 - d * d, 2.0);
    vec3 color = mix(part.startColor.rgb, part.endColor.rgb, smoothstep(0.15, 0.75, up));
    fragColor = vec4(color, vColor.a * light);
  } else if (part.motion != MOTION_PLUME && part.motion < MOTION_CLOUD) {
    float core = pow(1.0 - d, 1.5);
    fragColor = vec4(mix(vColor.rgb, part.hotColor.rgb, vHeat * core), vColor.a * core);
  } else {
    vec2 p = vUv * 2.0 + vSeed;
    float n = emitter_noise(p) * 0.6 + emitter_noise(p * 2.3 + 11.0) * 0.4;
    float density = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.7) * smoothstep(1.0, 0.8, d);
    // Shade each puff as a lumpy sphere lit from the upper left.
    vec3 normal = normalize(vec3(vUv + (n - 0.5) * 0.8, sqrt(1.0 - d * d) + 0.2));
    float light = max(0.0, dot(normal, normalize(vec3(-0.5, 0.7, 0.5))));
    vec3 ash = vColor.rgb * mix(0.45, 1.25, light);
    fragColor = vec4(mix(ash, part.hotColor.rgb, vHeat * n), vColor.a * density);
  }
  if (fragColor.a < 0.004) discard;
  DECKGL_FILTER_COLOR(fragColor, geometry);
  if (picking.isActive < 0.5) {
    // Premultiplied, so that one draw can mix particles that cover with particles that glow: the
    // less a particle covers what is behind it, the more it adds light instead.
    fragColor = vec4(fragColor.rgb * fragColor.a, fragColor.a * part.cover);
  }
}
`;
