// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {getAnimatedVisibility, DEFAULT_ANNOTATION_ELEVATION} from '@kepler.gl/utils';

import {
  addAnnotation,
  duplicateAnnotation,
  receiveMapConfig,
  setSelectedAnnotation,
  updateAnnotation
} from '@kepler.gl/actions';
import {AnnotationKind} from '@kepler.gl/constants';
import {
  getLayerZoomOpacityFactor,
  getZoomOpacityAnnotationTargetId,
  INITIAL_VIS_STATE,
  visStateReducer
} from '@kepler.gl/reducers';
import {visStateSchema} from '@kepler.gl/schemas';
import {$getRoot, createEditor} from 'lexical';
import {
  getAddAnnotationCommand,
  getListAnnotationsCommand,
  getRemoveAnnotationCommand,
  getUpdateAnnotationCommand
} from './annotations-command';
import {getZoomFadeCommand} from './zoom-fade-command';
import type {KeplerContext, RoomCommand, RoomCommandResult} from './types';

const text = {
  id: 'civic-center',
  kind: 'text',
  anchorPoint: [-122.4, 37.8],
  label: 'Civic Center'
};

function setup(initialState = INITIAL_VIS_STATE) {
  let visState = initialState;
  const dispatch = jest.fn(action => {
    visState = visStateReducer(visState, action);
  });
  const context = {getVisState: () => visState, dispatch} as unknown as KeplerContext;
  return {context, dispatch};
}

async function execute(command: RoomCommand, input?: unknown) {
  return (await command.execute({} as any, input)) as RoomCommandResult<any>;
}

test('lists annotations for zoom fades and creates saved text and ruler via the reducers', async () => {
  const {context, dispatch} = setup();
  const list = getListAnnotationsCommand(context);
  const add = getAddAnnotationCommand(context);
  expect((await execute(list)).data.annotations).toEqual([]);
  expect(dispatch).not.toHaveBeenCalled();
  expect(await execute(add, text)).toMatchObject({success: true, data: {id: text.id}});
  expect(context.getVisState()).toMatchObject({
    selectedAnnotationId: null,
    isEditingAnnotationText: false
  });
  const ruler = {
    id: 'crossing',
    kind: 'ruler',
    anchorPoint: [-122, 38, 12],
    endPoint: [-123, 38, 16],
    mapIndex: 1
  };
  expect(await execute(add, ruler)).toMatchObject({success: true});
  expect(context.getVisState().annotations[0]).toMatchObject({
    ...ruler,
    kind: AnnotationKind.RULER,
    showCustomText: false,
    showDistance: true
  });
  expect((await execute(list, {})).data.annotations).toMatchObject([
    {...ruler, label: '', isVisible: true},
    {...text, isVisible: true}
  ]);
  const fade = getZoomFadeCommand(context);
  expect(
    await execute(fade, {
      enabled: true,
      controllers: [
        {id: 'detail', annotationIds: [text.id], stops: {appear: 2, full: 4, fade: 8, gone: 10}}
      ]
    })
  ).toMatchObject({success: true});
});

test('preserves a shared annotation through a kind change and accepts a single-pane assignment', async () => {
  const {context, dispatch} = setup();
  await execute(getAddAnnotationCommand(context), {...text, showOnBothMaps: true});
  dispatch(updateAnnotation(text.id, {kind: AnnotationKind.POINT}));
  const list = getListAnnotationsCommand(context);
  expect((await execute(list)).data.annotations).toMatchObject([
    {id: text.id, kind: 'point', showOnBothMaps: true, mapIndex: 0}
  ]);

  await execute(getUpdateAnnotationCommand(context), {id: text.id, mapIndex: 1});
  const [updated] = (await execute(list)).data.annotations;
  expect(updated.mapIndex).toBe(1);
  expect(updated).not.toHaveProperty('showOnBothMaps');
});

test.each([
  {...text, anchorPoint: [37, 122]},
  {...text, anchorPoint: [0, 0, Infinity]},
  {...text, label: ' '},
  {...text, endPoint: [0, 0]},
  {...text, kind: 'ruler'},
  {...text, mapIndex: 2},
  {...text, editorState: {}}
])('rejects invalid inputs without mutating the map: %j', async input => {
  const {context, dispatch} = setup();
  expect((await execute(getAddAnnotationCommand(context), input)).success).toBe(false);
  expect(dispatch).not.toHaveBeenCalled();
});

test('rejects ids with a colon before dispatching', async () => {
  const {context, dispatch} = setup();
  expect(await execute(getAddAnnotationCommand(context), {...text, id: 'poi:city'})).toMatchObject({
    success: false,
    error: expect.stringContaining('Annotation id must not contain a colon')
  });
  expect(dispatch).not.toHaveBeenCalled();
});

test('rejects duplicate ids and leaves an already-selected editor intact', async () => {
  const {context, dispatch} = setup();
  const add = getAddAnnotationCommand(context);
  await execute(add, text);
  dispatch(setSelectedAnnotation(text.id, true));
  expect(context.getVisState()).toMatchObject({
    selectedAnnotationId: text.id,
    isEditingAnnotationText: true
  });
  const callCount = dispatch.mock.calls.length;
  expect((await execute(add, {...text, label: 'Unwanted overwrite'})).error).toMatch(
    /already exists/
  );
  expect(dispatch).toHaveBeenCalledTimes(callCount);
  expect((await execute(add, {...text, id: 'next'})).success).toBe(true);
  expect(context.getVisState()).toMatchObject({
    selectedAnnotationId: text.id,
    isEditingAnnotationText: true
  });
});

function readRenderedText(editorState) {
  const editor = createEditor({
    onError: error => {
      throw error;
    }
  });
  editor.setEditorState(editor.parseEditorState(editorState));
  return editor.getEditorState().read(() => $getRoot().getTextContent());
}

function roundTrip(context: KeplerContext) {
  const saved = JSON.parse(JSON.stringify(visStateSchema.v1.save(context.getVisState() as any)));
  const loaded = visStateSchema.v1.load(saved.visState);
  const restored = setup();
  restored.dispatch(receiveMapConfig(loaded, {}));
  return restored;
}

test.each([false, true])(
  'reports displayed text when listing and restyling a native duplicate (rich text: %s)',
  async richText => {
    const {context, dispatch} = setup();
    const label = 'Hawaiʻi\n\nBig Island';
    if (richText) {
      await execute(getAddAnnotationCommand(context), {...text, label, fontSize: 24});
    } else {
      dispatch(addAnnotation({id: text.id, kind: AnnotationKind.TEXT, label}));
    }
    dispatch(duplicateAnnotation(text.id));
    const duplicate = context.getVisState().annotations[0];
    const displayedText = richText ? readRenderedText(duplicate.editorState) : `Copy of ${label}`;
    expect(duplicate.label).toBe(`Copy of ${label}`);
    dispatch.mockClear();
    expect((await execute(getListAnnotationsCommand(context))).data.annotations[0]).toMatchObject({
      id: duplicate.id,
      label: displayedText
    });
    expect(dispatch).not.toHaveBeenCalled();

    expect(
      await execute(getUpdateAnnotationCommand(context), {id: duplicate.id, fontSize: 40})
    ).toMatchObject({success: true, data: {id: duplicate.id, label: displayedText, fontSize: 40}});
    const restyled = context.getVisState().annotations[0];
    expect(restyled.label).toBe(duplicate.label);
    expect(readRenderedText(restyled.editorState)).toBe(displayedText);
  }
);

test('round-trips a styled geographic island callout and keeps placement and fade after text and size edits', async () => {
  let {context, dispatch} = setup();
  const island = {
    id: 'hawaii',
    kind: 'point',
    anchorPoint: [-155.5, 19.6, 30],
    label: 'Hawaiʻi',
    fontSize: 32,
    textColor: '#FFEEDD',
    textAlign: 'center',
    textSide: 'left',
    textVerticalPosition: 'above',
    armLength: 80,
    lineColor: '#112233',
    lineWidth: 3,
    mapIndex: 1
  };
  expect(await execute(getAddAnnotationCommand(context), island)).toMatchObject({
    success: true,
    data: {...island, angle: -135, isVisible: true}
  });
  dispatch(
    updateAnnotation(island.id, {
      autoSize: false,
      textWidth: 300,
      textHeight: 100,
      propertyTransitions: {
        opacity: [
          {
            id: 'fade-in',
            startTimeMs: 0,
            endTimeMs: 500,
            startValue: 0,
            endValue: 1,
            easing: 'linear'
          }
        ]
      }
    })
  );
  expect(
    (
      await execute(getZoomFadeCommand(context), {
        enabled: true,
        controllers: [
          {
            id: 'islands',
            annotationIds: [island.id],
            stops: {appear: 2, full: 4, fade: 8, gone: 10}
          }
        ]
      })
    ).success
  ).toBe(true);
  ({context, dispatch} = roundTrip(context));
  const before = context.getVisState().annotations[0];
  const interactionConfig = context.getVisState().interactionConfig;
  const update = getUpdateAnnotationCommand(context);
  expect(await execute(update, {id: island.id, label: 'Island of Hawaiʻi'})).toMatchObject({
    success: true,
    data: {...island, label: 'Island of Hawaiʻi'}
  });
  expect(await execute(update, {id: island.id, fontSize: 48})).toMatchObject({
    success: true,
    data: {...island, label: 'Island of Hawaiʻi', fontSize: 48}
  });
  const edited = context.getVisState().annotations[0];
  expect(edited).toEqual({...before, label: 'Island of Hawaiʻi', editorState: edited.editorState});
  expect(readRenderedText(edited.editorState)).toBe('Island of Hawaiʻi');
  expect(context.getVisState().interactionConfig).toBe(interactionConfig);
  ({context} = roundTrip(context));
  const listed = (await execute(getListAnnotationsCommand(context))).data.annotations;
  expect(listed).toHaveLength(1);
  expect(listed[0]).toMatchObject({
    ...island,
    label: 'Island of Hawaiʻi',
    fontSize: 48,
    angle: -135
  });
  expect(context.getVisState().annotations[0]).toEqual(edited);
  const target = getZoomOpacityAnnotationTargetId(island.id);
  for (const [zoom, opacity] of [
    [1, 0],
    [3, 0.5],
    [6, 1],
    [9, 0.5],
    [11, 0]
  ]) {
    expect(getLayerZoomOpacityFactor(target, zoom, context.getVisState().interactionConfig)).toBe(
      opacity
    );
  }
});

test('updates leader placement like the panel while preserving the anchor and existing editor', async () => {
  const {context, dispatch} = setup();
  const add = getAddAnnotationCommand(context);
  const update = getUpdateAnnotationCommand(context);
  const point = {...text, kind: 'point'};
  const created = await execute(add, point);
  expect(created.data).toMatchObject({
    fontSize: 14,
    textColor: '#FFFFFF',
    textAlign: 'left',
    angle: -45
  });
  dispatch(setSelectedAnnotation(point.id, true));
  const editorState = context.getVisState().annotations[0].editorState;
  expect(
    await execute(update, {
      id: point.id,
      textSide: 'left',
      textVerticalPosition: 'below',
      armLength: 0
    })
  ).toMatchObject({
    success: true,
    data: {
      anchorPoint: point.anchorPoint,
      textSide: 'left',
      textVerticalPosition: 'below',
      angle: 135,
      armLength: 0
    }
  });
  expect(await execute(update, {id: point.id, angle: 30})).toMatchObject({
    success: true,
    data: {textSide: 'right', textVerticalPosition: 'below', angle: 30}
  });
  expect(context.getVisState().annotations[0].editorState).toBe(editorState);
  expect(context.getVisState()).toMatchObject({
    selectedAnnotationId: point.id,
    isEditingAnnotationText: true
  });
});

test.each([AnnotationKind.TEXT, AnnotationKind.ARROW, AnnotationKind.CIRCLE, AnnotationKind.RULER])(
  'updates existing native %s annotations without changing kind or other properties',
  async kind => {
    const {context, dispatch} = setup();
    dispatch(
      addAnnotation({id: 'existing:annotation', kind, label: 'Before', anchorPoint: [20, 10, 5]})
    );
    const original = context.getVisState().annotations[0];
    expect(
      await execute(getUpdateAnnotationCommand(context), {
        id: original.id,
        label: 'After',
        fontSize: 24,
        textColor: '#123456',
        textAlign: 'right'
      })
    ).toMatchObject({
      success: true,
      data: {id: original.id, kind: kind.toLowerCase(), label: 'After'}
    });
    const edited = context.getVisState().annotations[0];
    expect(edited).toEqual({...original, label: 'After', editorState: edited.editorState});
    expect(readRenderedText(edited.editorState)).toBe('After');
  }
);

test('updates ruler endpoints and caption visibility without losing the other endpoint', async () => {
  const {context} = setup();
  await execute(getAddAnnotationCommand(context), {
    ...text,
    kind: 'ruler',
    endPoint: [-123, 38, 10]
  });
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: text.id,
      endPoint: [-124, 39, 20],
      showCustomText: false,
      showDistance: false
    })
  ).toMatchObject({
    success: true,
    data: {
      anchorPoint: text.anchorPoint,
      endPoint: [-124, 39, 20],
      showCustomText: false,
      showDistance: false
    }
  });
});

test('removes annotations with the native fade-target and selection cleanup', async () => {
  const {context, dispatch} = setup();
  const add = getAddAnnotationCommand(context);
  await execute(add, text);
  await execute(add, {...text, id: 'other'});
  await execute(getZoomFadeCommand(context), {
    enabled: true,
    controllers: [
      {
        id: 'shared',
        annotationIds: [text.id, 'other'],
        stops: {appear: 2, full: 4, fade: 8, gone: 10}
      }
    ]
  });
  dispatch(setSelectedAnnotation(text.id, true));
  const remove = getRemoveAnnotationCommand(context);
  expect(await execute(remove, {id: 'other'})).toMatchObject({success: true, data: {id: 'other'}});
  expect(context.getVisState()).toMatchObject({
    selectedAnnotationId: text.id,
    isEditingAnnotationText: true
  });
  expect(
    context.getVisState().interactionConfig.zoomOpacity.config.controllers[0].layerIds
  ).toEqual([getZoomOpacityAnnotationTargetId(text.id)]);
  expect(await execute(remove, {id: text.id})).toMatchObject({success: true, data: {id: text.id}});
  expect(context.getVisState()).toMatchObject({
    annotations: [],
    selectedAnnotationId: null,
    isEditingAnnotationText: false
  });
  expect(context.getVisState().interactionConfig.zoomOpacity.config.controllers).toEqual([
    {id: 'shared', layerIds: [], stops: {appear: 2, full: 4, fade: 8, gone: 10}}
  ]);
});

test.each([
  {kind: 'point', label: undefined},
  {kind: 'point', fontSize: 0},
  {kind: 'point', fontSize: Infinity},
  {kind: 'point', textColor: 'red'},
  {kind: 'point', textAlign: 'middle'},
  {kind: 'point', angle: 181},
  {kind: 'point', armLength: -1},
  {kind: 'point', endPoint: [0, 0]},
  {kind: 'text', textSide: 'left'},
  {kind: 'text', showDistance: true}
])('rejects invalid callout settings before creation: %j', async changes => {
  const {context, dispatch} = setup();
  expect((await execute(getAddAnnotationCommand(context), {...text, ...changes})).success).toBe(
    false
  );
  expect(dispatch).not.toHaveBeenCalled();
});

test.each([
  {},
  {id: ''},
  {id: 'missing', label: 'New'},
  {id: text.id},
  {id: text.id, kind: 'point'},
  {id: text.id, label: ''},
  {id: text.id, anchorPoint: [0, 91]},
  {id: text.id, fontSize: -1},
  {id: text.id, textColor: '#nothex'},
  {id: text.id, lineWidth: -1},
  {id: text.id, armLength: 10},
  {id: text.id, endPoint: [0, 0]},
  {id: text.id, editorState: {root: {}}}
])('rejects invalid or missing update targets without mutation: %j', async input => {
  const {context, dispatch} = setup();
  await execute(getAddAnnotationCommand(context), text);
  const before = context.getVisState();
  dispatch.mockClear();
  expect((await execute(getUpdateAnnotationCommand(context), input)).success).toBe(false);
  expect(dispatch).not.toHaveBeenCalled();
  expect(context.getVisState()).toBe(before);
});

test.each([{}, {id: ''}, {id: 'missing'}, {id: text.id, kind: 'text'}])(
  'rejects invalid removal without mutation: %j',
  async input => {
    const {context, dispatch} = setup();
    await execute(getAddAnnotationCommand(context), text);
    dispatch.mockClear();
    expect((await execute(getRemoveAnnotationCommand(context), input)).success).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  }
);

const caption = {
  id: 'date',
  kind: 'text',
  label: 'Current date',
  viewport: {anchor: 'top-left', margin: [24, 24]},
  readout: {type: 'time', format: 'YYYY-MM-DD'}
};

test('creates, lists and updates viewport captions without requiring geographic coordinates', async () => {
  const {context, dispatch} = setup();
  expect(await execute(getAddAnnotationCommand(context), caption)).toMatchObject({success: true});
  expect(context.getVisState().annotations[0]).toMatchObject({
    ...caption,
    kind: AnnotationKind.TEXT,
    anchorPoint: [0, 0]
  });
  const listed = (await execute(getListAnnotationsCommand(context))).data.annotations;
  expect(listed).toMatchObject([{...caption, isVisible: true}]);
  expect(listed[0]).not.toHaveProperty('anchorPoint');
  dispatch(setSelectedAnnotation('date', true));
  const updatedPlacement = {anchor: 'bottom-right', margin: [32, 48]};
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: 'date', viewport: updatedPlacement})
  ).toMatchObject({success: true});
  expect(context.getVisState()).toMatchObject({
    selectedAnnotationId: 'date',
    isEditingAnnotationText: true
  });
  expect(context.getVisState().annotations[0].viewport).toEqual(updatedPlacement);
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: 'date',
      readout: null,
      label: 'Credits'
    })
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations[0].readout).toBeUndefined();
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: 'date',
      viewport: null,
      anchorPoint: [12, 24]
    })
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations[0].viewport).toBeUndefined();
  expect(context.getVisState().annotations[0].anchorPoint).toEqual([12, 24]);
});

test('uses editor fonts for live values and keeps the rest of the style on a font-only edit', async () => {
  const {context} = setup();
  const add = getAddAnnotationCommand(context);
  const input = {
    ...caption,
    id: 'live',
    label: '',
    fontSize: 59,
    textColor: '#FFD18A',
    readout: {type: 'progress', durationMs: 20000}
  };
  expect(await execute(add, {...input, fontFamily: 'Georgia; color: red'})).toMatchObject({
    success: false
  });
  expect(await execute(add, {...input, fontFamily: 'Georgia'})).toMatchObject({
    success: true,
    data: {fontFamily: 'Georgia'}
  });
  const {visState} = JSON.parse(
    JSON.stringify(visStateSchema.v1.save(context.getVisState() as any))
  );
  expect(visStateSchema.v1.load(visState).visState).toMatchObject({
    annotations: [
      {
        editorState: {
          root: {children: [{children: [{style: expect.stringContaining('font-family: Georgia')}]}]}
        }
      }
    ]
  });
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: 'live', fontFamily: 'Arial'})
  ).toMatchObject({
    success: true,
    data: {fontFamily: 'Arial', fontSize: 59, textColor: '#FFD18A', readout: input.readout}
  });
});

test('supports static captions and count readouts from an existing dataset', async () => {
  const {context} = setup();
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...caption,
      id: 'credits',
      readout: undefined,
      label: 'Data source'
    })
  ).toMatchObject({success: true});
  const original = context.getVisState;
  const datasets = {observations: {id: 'observations'}};
  context.getVisState = () => ({...original(), datasets} as any);
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...caption,
      id: 'count',
      label: '',
      readout: {type: 'count', dataId: 'observations'}
    })
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations[0].readout).toEqual({
    type: 'count',
    dataId: 'observations'
  });
});

test.each([
  {...caption, viewport: {anchor: 'center', margin: [24, 24]}},
  {...caption, viewport: {anchor: 'top', margin: [-1, 24]}},
  {...caption, viewport: {anchor: 'top', margin: [Infinity, 24]}},
  {...caption, viewport: undefined},
  {...caption, readout: {type: 'count', dataId: 'missing'}},
  {...caption, readout: {type: 'count', dataId: '__proto__'}},
  {...caption, readout: {type: 'count', dataId: 'constructor'}},
  {...caption, readout: {type: 'unsupported'}},
  {...caption, kind: 'ruler', endPoint: [1, 1]},
  {...caption, readout: undefined, label: ''}
])('rejects invalid caption creation without mutation: %j', async input => {
  const {context, dispatch} = setup();
  expect((await execute(getAddAnnotationCommand(context), input)).success).toBe(false);
  expect(dispatch).not.toHaveBeenCalled();
});

test('adds and removes a point readout with its coordinates unchanged', async () => {
  const {context} = setup();
  const readout = {type: 'time', format: 'YYYY'};
  const input = {id: 'point-readout', kind: 'point', anchorPoint: [1, 2], label: 'Time', readout};
  const result = await execute(getAddAnnotationCommand(context), input);
  expect(result.success).toBe(true);
  expect(result.data).toMatchObject({anchorPoint: [1, 2], readout});
  const cleared = await execute(getUpdateAnnotationCommand(context), {id: input.id, readout: null});
  expect(cleared.success).toBe(true);
  expect(cleared.data).toMatchObject({anchorPoint: [1, 2], label: 'Time'});
  expect(cleared.data).not.toHaveProperty('readout');
});

test('moves a viewport readout to an explicit geographic anchor', async () => {
  const {context} = setup();
  await execute(getAddAnnotationCommand(context), caption);
  const moved = await execute(getUpdateAnnotationCommand(context), {
    id: caption.id,
    viewport: null,
    anchorPoint: [17, 24]
  });
  expect(moved.success).toBe(true);
  expect(moved.data).toMatchObject({anchorPoint: [17, 24], readout: caption.readout});
  expect(moved.data).not.toHaveProperty('viewport');
});

test('rejects invalid caption updates atomically and preserves authored content', async () => {
  const {context, dispatch} = setup();
  await execute(getAddAnnotationCommand(context), caption);
  const before = context.getVisState();
  dispatch.mockClear();
  for (const input of [
    {id: 'missing', label: 'No annotation'},
    {id: 'date'},
    {id: 'date', viewport: null},
    {id: 'date', viewport: {anchor: 'top', margin: [1]}},
    {id: 'date', readout: {type: 'count', dataId: 'missing'}},
    {id: 'date', readout: {type: 'count', dataId: '__proto__'}}
  ]) {
    expect((await execute(getUpdateAnnotationCommand(context), input)).success).toBe(false);
  }
  expect(dispatch).not.toHaveBeenCalled();
  expect(context.getVisState()).toBe(before);
});

test('ruler label updates preserve explicit visibility, and the visibility setting reveals or hides it', async () => {
  const {context} = setup();
  await execute(getAddAnnotationCommand(context), {
    id: 'ruler',
    kind: 'ruler',
    anchorPoint: [0, 0],
    endPoint: [1, 1]
  });
  expect(context.getVisState().annotations[0].showCustomText).toBe(false);
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: 'ruler',
      label: 'Distance across the bay'
    })
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations[0]).toMatchObject({
    label: 'Distance across the bay',
    showCustomText: false,
    showDistance: true
  });
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: 'ruler', showCustomText: true})
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations[0].showCustomText).toBe(true);
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: 'ruler', showCustomText: false})
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations[0]).toMatchObject({
    label: 'Distance across the bay',
    showCustomText: false,
    showDistance: true
  });
});

test('styled captions retain rendered text, readout, and opacity tracks through placement edits and save/load', async () => {
  let {context, dispatch} = setup();
  const styled = {...caption, fontSize: 28, textColor: '#AABBCC', textAlign: 'center'};
  expect(await execute(getAddAnnotationCommand(context), styled)).toMatchObject({
    success: true,
    data: styled
  });
  const propertyTransitions = {
    opacity: [
      {
        id: 'fade',
        startTimeMs: 0,
        endTimeMs: 1000,
        startValue: 0,
        endValue: 1,
        easing: 'linear'
      }
    ]
  };
  dispatch(updateAnnotation(caption.id, {propertyTransitions} as any));
  ({context, dispatch} = roundTrip(context));
  const before = context.getVisState().annotations[0];
  const placement = {anchor: 'bottom-right', margin: [32, 40]};
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: caption.id,
      viewport: placement
    })
  ).toMatchObject({success: true, data: {...styled, viewport: placement}});
  expect(context.getVisState().annotations[0].editorState).toBe(before.editorState);
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: caption.id,
      label: 'Observation date',
      fontSize: 36,
      readout: {type: 'time', format: 'YYYY-MM'}
    })
  ).toMatchObject({
    success: true,
    data: {
      ...styled,
      viewport: placement,
      label: 'Observation date',
      fontSize: 36,
      readout: {type: 'time', format: 'YYYY-MM'}
    }
  });
  const edited = context.getVisState().annotations[0];
  expect(readRenderedText(edited.editorState)).toBe('Observation date');
  expect(edited.propertyTransitions).toBe(before.propertyTransitions);
  ({context} = roundTrip(context));
  expect(context.getVisState().annotations[0]).toEqual(edited);
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: caption.id,
      viewport: null,
      readout: null,
      anchorPoint: [12, 24]
    })
  ).toMatchObject({
    success: true,
    data: {
      label: 'Observation date',
      fontSize: 36,
      textColor: '#AABBCC',
      textAlign: 'center',
      anchorPoint: [12, 24]
    }
  });
  expect(context.getVisState().annotations[0]).not.toHaveProperty('viewport');
  expect(context.getVisState().annotations[0]).not.toHaveProperty('readout');
  expect(context.getVisState().annotations[0].propertyTransitions).toEqual(propertyTransitions);
});

test('readout-only captions remain editable, but clearing the source requires static label content', async () => {
  const {context, dispatch} = setup();
  await execute(getAddAnnotationCommand(context), {...caption, label: ''});
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: caption.id, fontSize: 36})
  ).toMatchObject({success: true});
  const before = context.getVisState();
  dispatch.mockClear();
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: caption.id, readout: null})
  ).toMatchObject({success: false});
  expect(dispatch).not.toHaveBeenCalled();
  expect(context.getVisState()).toBe(before);
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: caption.id,
      readout: null,
      label: 'Static caption'
    })
  ).toMatchObject({success: true, data: {label: 'Static caption', fontSize: 36}});
  expect(context.getVisState().annotations[0].readout).toBeUndefined();
});

test('rejects viewport placement on a geographic point without discarding its styling', async () => {
  const {context, dispatch} = setup();
  await execute(getAddAnnotationCommand(context), {...text, kind: 'point', fontSize: 28});
  const before = context.getVisState();
  dispatch.mockClear();
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: text.id,
      viewport: caption.viewport
    })
  ).toMatchObject({success: false});
  expect(context.getVisState()).toBe(before);
  expect(dispatch).not.toHaveBeenCalled();
});

test('captions remain editable after the referenced count dataset is removed', async () => {
  const {context} = setup();
  const original = context.getVisState;
  let datasets: Record<string, unknown> = {observations: {id: 'observations'}};
  context.getVisState = () => ({...original(), datasets} as any);
  await execute(getAddAnnotationCommand(context), {
    ...caption,
    id: 'count',
    readout: {type: 'count', dataId: 'observations'}
  });
  datasets = {};
  const update = getUpdateAnnotationCommand(context);
  const viewport = {anchor: 'bottom-left', margin: [16, 32]};
  expect(
    await execute(update, {
      id: 'count',
      viewport,
      isVisible: false,
      label: 'Unavailable observations'
    })
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations[0]).toMatchObject({
    viewport,
    isVisible: false,
    label: 'Unavailable observations',
    readout: {type: 'count', dataId: 'observations'}
  });
  expect(
    await execute(update, {id: 'count', readout: {type: 'count', dataId: 'missing'}})
  ).toMatchObject({success: false});
  expect(context.getVisState().annotations[0].readout).toEqual({
    type: 'count',
    dataId: 'observations'
  });
});

test('round-trips styled rulers and backgrounds, merges MCP patches and restores legacy mode', async () => {
  let {context, dispatch} = setup();
  const settings = {
    unit: 'km',
    precision: 1,
    prefix: 'Span ',
    offset: 24,
    dimensionLine: true,
    startLabel: 'A',
    endLabel: 'B'
  };
  const background = {color: '#123456', opacity: 0.7, padding: 8};
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      kind: 'ruler',
      anchorPoint: [-101.869545, 33.553131],
      endPoint: [-101.742203, 33.412521],
      rulerStyle: settings,
      labelBackground: background,
      fontWeight: 'bold',
      fontSize: 32,
      textColor: '#FFD700',
      showCustomText: false
    })
  ).toMatchObject({
    success: true,
    data: {rulerStyle: settings, labelBackground: background, fontWeight: 'bold'}
  });
  ({context, dispatch} = roundTrip(context));
  expect((await execute(getListAnnotationsCommand(context))).data.annotations[0]).toMatchObject({
    rulerStyle: settings,
    labelBackground: background,
    fontWeight: 'bold',
    showCustomText: false
  });
  const original = context.getVisState().annotations[0];
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: text.id, rulerStyle: {precision: 0}})
  ).toMatchObject({success: true, data: {rulerStyle: {...settings, precision: 0}}});
  expect(original).toMatchObject({rulerStyle: settings});
  dispatch(duplicateAnnotation(text.id));
  expect(context.getVisState().annotations[0]).toMatchObject({
    rulerStyle: {...settings, precision: 0},
    labelBackground: background
  });
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: text.id,
      rulerStyle: null,
      labelBackground: null
    })
  ).toMatchObject({success: true});
  const legacy = context.getVisState().annotations.find(a => a.id === text.id)!;
  expect(legacy).not.toHaveProperty('rulerStyle');
  expect(legacy).not.toHaveProperty('labelBackground');
});

test.each([
  {rulerStyle: {unit: 'yards'}},
  {rulerStyle: {precision: -1}},
  {rulerStyle: {precision: 1.5}},
  {rulerStyle: {precision: 7}},
  {rulerStyle: {offset: Infinity}},
  {rulerStyle: {offset: -1}},
  {rulerStyle: {placement: 'left'}},
  {rulerStyle: {prefix: 'x'.repeat(129)}},
  {labelBackground: {color: 'red', opacity: 1, padding: 8}},
  {labelBackground: {color: '#000000', opacity: 2, padding: 8}},
  {labelBackground: {color: '#000000', opacity: 1, padding: -1}},
  {fontWeight: 'heavy'},
  {lineStyle: {dash: 'wavy'}},
  {lineStyle: {dashScale: 0.1}},
  {lineStyle: {dashScale: 5}},
  {lineStyle: {cap: 'square'}},
  {lineStyle: {dash: 'dashed', color: '#000000'}}
])('rejects invalid ruler presentation settings without changing state: %j', async changes => {
  const {context, dispatch} = setup();
  await execute(getAddAnnotationCommand(context), {...text, kind: 'ruler', endPoint: [0, 0]});
  dispatch.mockClear();
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: text.id, ...changes})
  ).toMatchObject({success: false});
  expect(dispatch).not.toHaveBeenCalled();
});

test.each([{rulerStyle: {unit: 'm'}}, {lineStyle: {dash: 'dashed'}}])(
  'rejects ruler-only presentation on a text annotation: %j',
  async changes => {
    const {context, dispatch} = setup();
    expect(await execute(getAddAnnotationCommand(context), {...text, ...changes})).toMatchObject({
      success: false
    });
    expect(dispatch).not.toHaveBeenCalled();
  }
);

test('round-trips ruler line styles, merges patches and restores a solid line', async () => {
  let {context} = setup();
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      kind: 'ruler',
      endPoint: [1, 0],
      lineStyle: {dash: 'dashed'}
    })
  ).toMatchObject({
    success: true,
    data: {lineStyle: {dash: 'dashed', dashScale: 1, cap: 'round'}}
  });
  ({context} = roundTrip(context));
  const listed = (await execute(getListAnnotationsCommand(context))).data.annotations[0];
  expect(listed).toMatchObject({lineStyle: {dash: 'dashed', dashScale: 1, cap: 'round'}});
  expect(listed).not.toHaveProperty('rulerStyle');
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: text.id,
      lineStyle: {cap: 'butt', dashScale: 2}
    })
  ).toMatchObject({success: true, data: {lineStyle: {dash: 'dashed', dashScale: 2, cap: 'butt'}}});
  expect(
    await execute(getUpdateAnnotationCommand(context), {id: text.id, lineStyle: null})
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations[0]).not.toHaveProperty('lineStyle');
});

test('creates a multi-segment ruler, lists its path and returns it to one segment', async () => {
  let {context} = setup();
  const created = await execute(getAddAnnotationCommand(context), {
    ...text,
    kind: 'ruler',
    endPoint: [1, 1],
    waypoints: [
      [1, 0],
      [1, 0.5, 20]
    ]
  });
  expect(created).toMatchObject({
    success: true,
    data: {
      waypoints: [
        [1, 0],
        [1, 0.5, 20]
      ],
      endPoint: [1, 1]
    }
  });
  ({context} = roundTrip(context));
  const listed = (await execute(getListAnnotationsCommand(context))).data.annotations[0];
  expect(listed.waypoints).toEqual([
    [1, 0],
    [1, 0.5, 20]
  ]);
  const straight = await execute(getUpdateAnnotationCommand(context), {
    id: text.id,
    waypoints: null
  });
  expect(straight).toMatchObject({success: true});
  expect(straight.data).not.toHaveProperty('waypoints');
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      id: 'not-a-ruler',
      kind: 'point',
      waypoints: [[1, 0]]
    })
  ).toMatchObject({success: false});
});

test('smooths a multi-segment ruler, lists the amount and straightens it at zero', async () => {
  let {context} = setup();
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      kind: 'ruler',
      endPoint: [2, 0],
      waypoints: [[1, 1]],
      smoothing: 0.75
    })
  ).toMatchObject({success: true, data: {smoothing: 0.75}});
  ({context} = roundTrip(context));
  const listed = (await execute(getListAnnotationsCommand(context))).data.annotations[0];
  expect(listed.smoothing).toBe(0.75);
  const straight = await execute(getUpdateAnnotationCommand(context), {id: text.id, smoothing: 0});
  expect(straight).toMatchObject({success: true});
  expect(straight.data).not.toHaveProperty('smoothing');
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      id: 'not-a-ruler',
      kind: 'point',
      smoothing: 0.5
    })
  ).toMatchObject({success: false});
});

test('bends ruler segments into arcs, lists them and straightens them with an empty list', async () => {
  let {context} = setup();
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      kind: 'ruler',
      endPoint: [2, 0],
      waypoints: [[1, 1]],
      segmentCurvature: [0.3, -0.5, 0.9]
    })
  ).toMatchObject({success: true, data: {segmentCurvature: [0.3, -0.5]}});
  ({context} = roundTrip(context));
  const listed = (await execute(getListAnnotationsCommand(context))).data.annotations[0];
  expect(listed.segmentCurvature).toEqual([0.3, -0.5]);
  const straight = await execute(getUpdateAnnotationCommand(context), {
    id: text.id,
    segmentCurvature: []
  });
  expect(straight).toMatchObject({success: true});
  expect(straight.data).not.toHaveProperty('segmentCurvature');
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      id: 'too-curved',
      kind: 'ruler',
      endPoint: [2, 0],
      segmentCurvature: [1.5]
    })
  ).toMatchObject({success: false});
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      id: 'not-a-ruler',
      kind: 'point',
      segmentCurvature: [0.5]
    })
  ).toMatchObject({success: false});
});

test('draws a ruler as arrows and drops their settings with the arrows', async () => {
  let {context} = setup();
  const lineStyle = {dash: 'arrows', arrowScale: 2, arrowWidth: 0.5, arrowSpacing: 3};
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      kind: 'ruler',
      endPoint: [1, 0],
      lineStyle
    })
  ).toMatchObject({success: true, data: {lineStyle}});
  ({context} = roundTrip(context));
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: text.id,
      lineStyle: {arrowScale: 100}
    })
  ).toMatchObject({success: false});
  const dashed = await execute(getUpdateAnnotationCommand(context), {
    id: text.id,
    lineStyle: {dash: 'dashed'}
  });
  expect(dashed.data.lineStyle).toEqual({dash: 'dashed', dashScale: 1, cap: 'round'});
});

test('adds ruler end markers, keeps them through partial patches and removes them', async () => {
  let {context} = setup();
  expect(
    await execute(getAddAnnotationCommand(context), {
      ...text,
      kind: 'ruler',
      endPoint: [1, 0],
      lineStyle: {endMarker: 'arrow', markerScale: 1.5}
    })
  ).toMatchObject({
    success: true,
    data: {lineStyle: {dash: 'solid', endMarker: 'arrow', markerScale: 1.5}}
  });
  ({context} = roundTrip(context));
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: text.id,
      lineStyle: {dash: 'dashed', startMarker: 'tick'}
    })
  ).toMatchObject({
    success: true,
    data: {
      lineStyle: {dash: 'dashed', startMarker: 'tick', endMarker: 'arrow', markerScale: 1.5}
    }
  });
  const removed = await execute(getUpdateAnnotationCommand(context), {
    id: text.id,
    lineStyle: {startMarker: 'none', endMarker: 'none'}
  });
  expect(removed).toMatchObject({success: true});
  expect(removed.data.lineStyle).toEqual({dash: 'dashed', dashScale: 1, cap: 'round'});
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: text.id,
      lineStyle: {endMarker: 'chevron'}
    })
  ).toMatchObject({success: false});
});

test('creates, patches, duplicates and reopens a point elevation callout with a captured source', async () => {
  const {context, dispatch} = setup();
  const elevation = {
    ...DEFAULT_ANNOTATION_ELEVATION,
    value: 7448.36,
    datum: 'MSL',
    display: 'both' as const,
    field: {dataId: 'detections', name: 'altitude'},
    reference: {value: 990, unit: 'm' as const, datum: 'MSL'}
  };
  const input = {
    id: 'lightning',
    kind: 'point',
    anchorPoint: [-101.830429, 33.518337, 9000],
    elevation,
    fontSize: 24
  };
  expect(await execute(getAddAnnotationCommand(context), input)).toMatchObject({
    success: true,
    data: {elevation, anchorPoint: input.anchorPoint}
  });
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: input.id,
      elevation: {guide: 'solid', precision: 3}
    })
  ).toMatchObject({success: true, data: {elevation: {...elevation, guide: 'solid', precision: 3}}});
  const restored = roundTrip(context);
  expect(
    (await execute(getListAnnotationsCommand(restored.context))).data.annotations[0]
  ).toMatchObject({
    id: input.id,
    anchorPoint: input.anchorPoint,
    elevation: {...elevation, guide: 'solid', precision: 3}
  });
  dispatch(duplicateAnnotation(input.id));
  expect(context.getVisState().annotations[0]).toMatchObject({
    elevation: {...elevation, guide: 'solid', precision: 3}
  });
  expect(context.getVisState().annotations[0].id).not.toBe(input.id);
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: input.id,
      elevation: {field: null, value: -1000}
    })
  ).toMatchObject({success: true, data: {elevation: {value: -1000}}});
  const point = context.getVisState().annotations.find(a => a.id === input.id) as any;
  expect(point.elevation).not.toHaveProperty('field');
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: input.id,
      label: 'Static',
      elevation: null
    })
  ).toMatchObject({success: true});
  expect(
    (await execute(getListAnnotationsCommand(context))).data.annotations.find(
      a => a.id === input.id
    )
  ).not.toHaveProperty('elevation');
});

test.each([
  {unit: 'yards'},
  {source: 'terrain'},
  {field: {dataId: ' ', name: 'altitude'}},
  {value: Infinity},
  {precision: -1},
  {precision: 1.5},
  {datum: ''},
  {reference: {value: null, unit: 'm', datum: 'MSL'}},
  {reference: {value: 0, unit: 'm', datum: 'MSL', displayZ: NaN}}
])('rejects invalid elevation settings without changing state: %j', async elevation => {
  const {context, dispatch} = setup();
  expect(
    await execute(getAddAnnotationCommand(context), {...text, kind: 'point', elevation})
  ).toMatchObject({success: false});
  expect(dispatch).not.toHaveBeenCalled();
});

test('rejects elevation on other annotation types and clears the captured value when its source field changes', async () => {
  const {context, dispatch} = setup();
  expect(
    await execute(getAddAnnotationCommand(context), {...text, elevation: {value: 10}})
  ).toMatchObject({success: false});
  expect(dispatch).not.toHaveBeenCalled();
  await execute(getAddAnnotationCommand(context), {...text, kind: 'point', elevation: {value: 10}});
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id: text.id,
      elevation: {field: {dataId: 'data', name: 'height'}}
    })
  ).toMatchObject({success: true, data: {elevation: {value: null}}});
});

test('map-height mode survives save/load and anchor updates without rewriting stored measurements', async () => {
  const {context} = setup();
  const id = 'map-height';
  expect(
    await execute(getAddAnnotationCommand(context), {
      id,
      kind: 'point',
      anchorPoint: [1, 2, 9000],
      elevation: {source: 'map', value: 7448.36, datum: 'MSL'}
    })
  ).toMatchObject({
    success: true,
    data: {elevation: {source: 'map', value: 7448.36, outputUnit: 'm'}}
  });
  const restored = roundTrip(context).context;
  expect(
    await execute(getUpdateAnnotationCommand(restored), {id, anchorPoint: [1, 2, -1000]})
  ).toMatchObject({
    success: true,
    data: {anchorPoint: [1, 2, -1000], elevation: {source: 'map', value: 7448.36}}
  });
  expect(
    await execute(getUpdateAnnotationCommand(restored), {id, elevation: {source: 'measurement'}})
  ).toMatchObject({
    success: true,
    data: {elevation: {source: 'measurement', value: 7448.36, datum: 'MSL'}}
  });
});

test('MCP requests and refreshes terrain without inventing a height, and saved samples survive reopen', async () => {
  const {context, dispatch} = setup();
  const id = 'terrain-height';
  const request = {source: 'terrain', datum: 'MSL'};
  const pending = {...request, value: null, unit: 'm'};
  expect(
    await execute(getAddAnnotationCommand(context), {
      id,
      kind: 'point',
      anchorPoint: [1, 2, 9000],
      elevation: {
        source: 'measurement',
        value: 7448.36,
        datum: 'MSL',
        display: 'both',
        reference: request
      }
    })
  ).toMatchObject({success: true, data: {elevation: {reference: pending}}});
  const point = context.getVisState().annotations[0];
  const sampled = {...pending, value: 990, displayZ: 2970, coordinate: [1, 2], sourceId: 'dem'};
  dispatch(updateAnnotation(id, {elevation: {...point.elevation, reference: sampled}}));
  const restored = roundTrip(context).context;
  expect((await execute(getListAnnotationsCommand(restored))).data.annotations[0]).toMatchObject({
    elevation: {reference: sampled}
  });
  expect(
    await execute(getUpdateAnnotationCommand(restored), {id, elevation: {precision: 3}})
  ).toMatchObject({success: true, data: {elevation: {reference: sampled}}});
  expect(
    await execute(getUpdateAnnotationCommand(restored), {id, elevation: {reference: request}})
  ).toMatchObject({success: true, data: {elevation: {reference: pending}}});
  expect(
    await execute(getUpdateAnnotationCommand(context), {id, anchorPoint: [2, 3, 9000]})
  ).toMatchObject({success: true, data: {elevation: {reference: {...pending, sourceId: 'dem'}}}});
  const movedContext = roundTrip(context).context;
  expect(
    (await execute(getListAnnotationsCommand(movedContext))).data.annotations[0].elevation.reference
  ).toEqual({
    ...pending,
    sourceId: 'dem'
  });
  const refreshed = await execute(getUpdateAnnotationCommand(movedContext), {
    id,
    elevation: {reference: {source: 'terrain', datum: 'NAVD88'}}
  });
  expect(refreshed.success).toBe(true);
  expect(refreshed.data.elevation.reference).toEqual({...pending, datum: 'NAVD88'});
});

test('creates a standalone vertical scale, patches, duplicates, reopens and removes it', async () => {
  const {context, dispatch} = setup();
  const id = 'signed-scale';
  const verticalScale = {
    min: -1,
    max: 1,
    tickSpacing: 1,
    unit: 'km',
    precision: 1,
    displayMin: 0,
    displayMax: 6000
  };
  expect(
    await execute(getAddAnnotationCommand(context), {
      id,
      kind: 'point',
      anchorPoint: [1, 2],
      verticalScale
    })
  ).toMatchObject({success: true, data: {verticalScale, label: ''}});
  expect(
    await execute(getUpdateAnnotationCommand(context), {id, verticalScale: {precision: 2}})
  ).toMatchObject({success: true, data: {verticalScale: {...verticalScale, precision: 2}}});
  const restored = roundTrip(context);
  expect(
    (await execute(getListAnnotationsCommand(restored.context))).data.annotations[0]
  ).toMatchObject({verticalScale: {...verticalScale, precision: 2}});
  dispatch(duplicateAnnotation(id));
  expect(context.getVisState().annotations[0]).toMatchObject({
    verticalScale: {...verticalScale, precision: 2}
  });
  expect((context.getVisState().annotations[0] as any).verticalScale).not.toBe(
    (context.getVisState().annotations[1] as any).verticalScale
  );
  expect(
    await execute(getUpdateAnnotationCommand(context), {id, verticalScale: null})
  ).toMatchObject({success: false});
  expect(
    await execute(getUpdateAnnotationCommand(context), {id, label: 'Static', verticalScale: null})
  ).toMatchObject({success: true});
  expect(context.getVisState().annotations.find(a => a.id === id)).not.toHaveProperty(
    'verticalScale'
  );
});

test.each([
  {max: 0},
  {tickSpacing: 0},
  {tickSpacing: 0.001},
  {unit: 'yards'},
  {displayMin: 0},
  {displayMin: 100, displayMax: 0}
])('rejects invalid scale without changing state %j', async verticalScale => {
  const {context} = setup();
  const before = context.getVisState();
  expect(
    await execute(getAddAnnotationCommand(context), {...text, kind: 'point', verticalScale})
  ).toMatchObject({success: false});
  expect(context.getVisState()).toBe(before);
});

test('rejects vertical scales on non-point annotations', async () => {
  const {context} = setup();
  expect(
    await execute(getAddAnnotationCommand(context), {...text, verticalScale: {}})
  ).toMatchObject({success: false});
});

test('a terrain request converts map-height mode and rejects an explicit conflicting map mode', async () => {
  const {context} = setup();
  const id = 'map-to-terrain';
  await execute(getAddAnnotationCommand(context), {
    id,
    kind: 'point',
    anchorPoint: [1, 2, 9000],
    elevation: {source: 'map', value: 7448.36, datum: 'MSL'}
  });
  const before = context.getVisState();
  const reference = {source: 'terrain', datum: 'MSL'};
  expect(
    await execute(getUpdateAnnotationCommand(context), {id, elevation: {source: 'map', reference}})
  ).toMatchObject({success: false, error: expect.stringContaining('measurement mode')});
  expect(context.getVisState()).toBe(before);
  expect(
    await execute(getUpdateAnnotationCommand(context), {
      id,
      elevation: {reference, display: 'both'}
    })
  ).toMatchObject({
    success: true,
    data: {
      elevation: {
        source: 'measurement',
        value: 7448.36,
        reference: {...reference, value: null, unit: 'm'}
      }
    }
  });
});

test('a partial scale patch on a point without a scale returns the documented defaults', async () => {
  const {context} = setup();
  const id = 'new-default-scale';
  await execute(getAddAnnotationCommand(context), {...text, id, kind: 'point'});
  expect(
    await execute(getUpdateAnnotationCommand(context), {id, verticalScale: {precision: 2}})
  ).toMatchObject({
    success: true,
    data: {verticalScale: {min: 0, max: 1000, tickSpacing: 250, unit: 'm', precision: 2}}
  });
});

test('validates aggregate and layer bindings before dispatch and preserves them in saved annotations', async () => {
  const {context} = setup();
  const original = context.getVisState;
  context.getVisState = () =>
    ({
      ...original(),
      datasets: {
        obs: {
          fields: [
            {name: 'x', type: 'real'},
            {name: 'label', type: 'string'}
          ]
        }
      }
    } as any);
  const readout = {type: 'aggregate', operation: 'sum', dataId: 'obs', field: 'x', format: 'usd'};
  const add = (source: unknown) =>
    execute(getAddAnnotationCommand(context), {...caption, readout: source});
  for (const bad of [
    {...readout, field: 'label'},
    {...readout, operation: 'eval'},
    {type: 'layer', layerId: 'gone', metric: 'x'}
  ])
    expect(await add(bad)).toMatchObject({success: false});
  expect(await add(readout)).toMatchObject({success: true});
  const saved = JSON.parse(JSON.stringify(visStateSchema.v1.save(original() as any)));
  expect(visStateSchema.v1.load(saved.visState).visState).toMatchObject({annotations: [{readout}]});
});

test('binds an existing numeric filter and restores its bound from a saved caption', async () => {
  const {context} = setup();
  const original = context.getVisState;
  context.getVisState = () =>
    ({
      ...original(),
      filters: [{id: 'depth', type: 'range', domain: [-5, 4], value: [0, 4]}]
    } as any);
  const readout = {
    type: 'range',
    filterId: 'depth',
    property: 'rangeMin',
    format: 'integer',
    suffix: ' m'
  };
  const add = (source: unknown) =>
    execute(getAddAnnotationCommand(context), {...caption, readout: source});
  expect(await add({...readout, filterId: 'missing'})).toMatchObject({success: false});
  expect(await add({...readout, suffix: 'x'.repeat(129)})).toMatchObject({success: false});
  expect(await add({...readout, property: 'dataTime'})).toMatchObject({success: false});
  expect(await add(readout)).toMatchObject({success: true});
  const saved = JSON.parse(JSON.stringify(visStateSchema.v1.save(original() as any)));
  expect(saved.visState.annotations[0].presentationReadout).toEqual(readout);
  expect(visStateSchema.v1.load(saved.visState).visState).toMatchObject({annotations: [{readout}]});
});

test('new readouts retain static labels for older loaders and restore on new builds', async () => {
  const {context} = setup();
  const readout = {type: 'progress', durationMs: 16000};
  expect(await execute(getAddAnnotationCommand(context), {...caption, readout})).toMatchObject({
    success: true
  });
  const {visState} = JSON.parse(
    JSON.stringify(visStateSchema.v1.save(context.getVisState() as any))
  );
  expect(visState.annotations[0]).not.toHaveProperty('readout');
  expect(visState.annotations[0]).toMatchObject({
    label: caption.label,
    presentationReadout: readout
  });
  expect(visStateSchema.v1.load(visState).visState).toMatchObject({annotations: [{readout}]});
});
test('imports the experimental H3 title and layer metrics only once', () => {
  const visState = {
    layers: [
      {
        id: 'ridge',
        type: 'hexagonId',
        config: {
          dataId: 'data',
          columns: {hex_id: 'hex_id'},
          visConfig: {shadedRelief: true, reliefTitle: 'Beneath|Hawaiʻi', reliefHeader: 'DAY 20'}
        },
        visualChannels: {}
      }
    ]
  };
  const first = visStateSchema.v1.load(visState as any).visState as any;
  expect(first.annotations.map(a => a.label)).toEqual([
    'DAY 20',
    'Beneath\nHawaiʻi',
    'Simulated sea level',
    'Exposed hexagons'
  ]);
  expect(first.annotations[3].readout).toEqual({
    type: 'layer',
    layerId: 'ridge',
    metric: 'exposedCells'
  });
  const again = visStateSchema.v1.load({...visState, annotations: first.annotations} as any)
    .visState as any;
  expect(again.annotations).toHaveLength(4);
  expect(first.annotations[1].textHeight).toBeFalsy();
  const old = visState.layers[0];
  const track = {id: 'water', startTimeMs: 0, endTimeMs: 10000, startValue: 0, endValue: -5000};
  const migrated = visStateSchema.v1.load({
    layers: [
      {
        ...old,
        config: {
          ...old.config,
          propertyTransitions: {waterLevel: [track]},
          visConfig: {...old.config.visConfig, reliefCaptions: 'start|middle|end'}
        }
      }
    ]
  } as any).visState as any;
  const lines = migrated.annotations.slice(-3);
  for (const line of lines) expect(720 - 2 * line.viewport.margin[1]).toBeGreaterThan(0);
  const visible = (t: number | null) =>
    lines.filter(a => getAnimatedVisibility(a, t)).map(a => a.label);
  expect(visible(null)).toEqual(['start']);
  expect(visible(2300)).toEqual(['start']);
  expect(visible(5000)).toEqual(['middle']);
  expect(visible(9000)).toEqual(['end']);
  expect(visible(0)).toEqual(['start']);
});
