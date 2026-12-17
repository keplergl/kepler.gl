// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {AnnotationKind} from '@kepler.gl/constants';
import type {
  AnnotationReadout,
  SavedLayer,
  TextAnnotation,
  ViewportAnnotationAnchor
} from '@kepler.gl/types';
import {buildAnnotationEditorState} from './annotation-text';

export const presentationTemplates = ['Minimal', 'Editorial', 'Dashboard', 'Cinematic'] as const;
type Template = (typeof presentationTemplates)[number];

// Templates expand to ordinary text annotations. No template reference is needed on reload.
function text(
  label: string,
  anchor: ViewportAnnotationAnchor,
  y: number,
  size: number,
  readout?: AnnotationReadout
): Partial<TextAnnotation> {
  return {
    kind: AnnotationKind.TEXT,
    label,
    viewport: {anchor, margin: [24, y]},
    anchorPoint: [0, 0],
    ...(readout ? {readout} : {}),
    labelBackground: {color: '#081420', opacity: 0.82, padding: 8},
    editorState: buildAnnotationEditorState(
      {label},
      {
        label,
        fontSize: size,
        fontWeight: size >= 22 ? 'bold' : 'normal',
        textColor: size >= 22 ? '#fff6e4' : '#ffdc9f',
        textAlign: anchor === 'bottom' ? 'center' : 'left'
      }
    )
  };
}

export function makePresentation(
  template: Template,
  title: string,
  dataId?: string,
  durationMs = 20000
) {
  const heading = text(title, 'top-left', 24, 26);
  const source = text('Data source', 'bottom-left', 24, 14);
  const count = text(
    'Filtered records',
    'top-left',
    104,
    18,
    dataId ? {type: 'count', dataId} : undefined
  );
  const progress = text('Progress', 'bottom-right', 24, 14, {type: 'progress', durationMs});
  switch (template) {
    case 'Minimal':
      return [heading, source];
    case 'Editorial':
      return [
        text('MAP STORY', 'top-left', 24, 14),
        text(title, 'top-left', 78, 30),
        text('Subtitle', 'top-left', 150, 16),
        text('Caption', 'left', 0, 18),
        source,
        progress
      ];
    case 'Dashboard':
      return [heading, count, text('Data time', 'top-right', 24, 18, {type: 'time'}), progress];
    case 'Cinematic':
      return [text(title, 'bottom', 94, 24), text('Caption', 'bottom', 28, 16), progress];
  }
}

// The experimental H3 project stored screen text in layer options. Import it
// once as editable annotations. Generated IDs make repeated imports idempotent.
export function legacyReliefCaptions(layer: SavedLayer, durationMs: number) {
  const v = layer?.config?.visConfig;
  if (
    layer?.type !== 'hexagonId' ||
    v?.shadedRelief !== true ||
    typeof v.reliefTitle !== 'string' ||
    !v.reliefTitle.trim()
  )
    return [];
  const entries: Partial<TextAnnotation>[] = [];
  const add = (label: unknown, anchor: ViewportAnnotationAnchor, y: number, size: number) => {
    if (typeof label === 'string' && label.trim()) entries.push(text(label, anchor, y, size));
  };
  add(v.reliefHeader, 'top-left', 20, 14);
  add(v.reliefTag, 'top-right', 20, 14);
  add(v.reliefTitle.split('|').join('\n'), 'top-left', 66, 32);
  add(v.reliefSubtitle, 'top-left', 174, 14);
  add(v.reliefSource, 'bottom-left', 20, 12);
  add(v.reliefCredit, 'bottom-right', 20, 12);
  entries.push(
    text('Simulated sea level', 'top-left', 228, 20, {
      type: 'layer',
      layerId: layer.id,
      metric: 'waterLevel'
    })
  );
  entries.push(
    text('Exposed hexagons', 'top-left', 314, 18, {
      type: 'layer',
      layerId: layer.id,
      metric: 'exposedCells'
    })
  );
  const lines =
    typeof v.reliefCaptions === 'string'
      ? v.reliefCaptions.split('|').filter(Boolean).slice(0, 3)
      : [];
  const track = layer.config.propertyTransitions?.waterLevel?.[0];
  const start = track?.startTimeMs ?? 0,
    end = track?.endTimeMs ?? durationMs;
  const boundary = (fraction: number) => {
    if (track && (track.easing ?? 'easeInOut') === 'easeInOut') {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2;
        if (m * m * (3 - 2 * m) < fraction) lo = m;
        else hi = m;
      }
      fraction = hi;
    }
    return Math.round(start + (end - start) * fraction);
  };
  const times = [0, boundary(0.2), boundary(0.74)];
  lines.forEach((line: string, i: number) => {
    const item = text(line, 'bottom-left', 100, 15);
    item.isVisible = i === 0;
    const fade = (t: number, show: boolean) => ({
      id: 'fade-' + t,
      startTimeMs: Math.max(0, t - 150),
      endTimeMs: t,
      easing: 'linear' as const,
      startValue: show ? 0 : 1,
      endValue: show ? 1 : 0
    });
    const toggle = (time: number, show: boolean) => ({
      ...fade(time, show),
      id: 'visibility-' + time,
      startTimeMs: time
    });
    item.propertyTransitions = {
      isVisible: [
        ...(i ? [toggle(Math.max(0, times[i] - 150), true)] : []),
        ...(i < lines.length - 1 ? [toggle(times[i + 1], false)] : [])
      ],
      opacity: [
        ...(i ? [fade(times[i], true)] : []),
        ...(i < lines.length - 1 ? [fade(times[i + 1], false)] : [])
      ]
    };
    entries.push(item);
  });
  return entries.map((item, i) => ({
    ...item,
    id: 'relief-' + layer.id + '-' + i,
    isVisible: item.isVisible ?? true,
    autoSize: true,
    autoSizeY: true,
    textWidth: 220,
    textHeight: 0,
    lineWidth: 1,
    lineColor: '#ffffff'
  }));
}
