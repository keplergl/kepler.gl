// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DEFAULT_ANNOTATION_ELEVATION} from '@kepler.gl/utils';

import test from 'tape';
import {AnnotationsSchema, visStateSchemaV1} from '@kepler.gl/schemas';
import {AnnotationKind} from '@kepler.gl/constants';
import {VERSIONS} from '@kepler.gl/schemas';

const annotationPropsV1 = {
  rulerStyle: null,
  labelBackground: null,
  viewport: null,
  readout: null,
  id: null,
  kind: null,
  isVisible: null,
  autoSize: null,
  autoSizeY: null,
  anchorPoint: null,
  label: null,
  editorState: null,
  mapIndex: null,
  lineColor: null,
  lineWidth: null,
  textWidth: null,
  textHeight: null,
  textVerticalAlign: null,
  textSide: null,
  textVerticalPosition: null,
  armLength: null,
  angle: null,
  radiusInMeters: null,
  endPoint: null,
  showCustomText: null,
  showDistance: null
};

const schema = new AnnotationsSchema({
  version: VERSIONS.v1,
  properties: {...annotationPropsV1, geographicReadout: null, elevation: null}
});

const makePointAnnotation = (overrides = {}) => ({
  id: 'ann-point-1',
  kind: AnnotationKind.POINT,
  isVisible: true,
  autoSize: true,
  autoSizeY: true,
  anchorPoint: [10, 20],
  label: 'Point annotation',
  editorState: {
    root: {children: [], direction: null, format: '', indent: 0, type: 'root', version: 1}
  },
  mapIndex: 0,
  lineColor: '#FF0000',
  lineWidth: 3,
  textWidth: 120,
  textHeight: 40,
  textVerticalAlign: 'bottom',
  textSide: 'right',
  textVerticalPosition: 'above',
  armLength: 60,
  angle: -30,
  radiusInMeters: null,
  ...overrides
});

const makeCircleAnnotation = (overrides = {}) => ({
  id: 'ann-circle-1',
  kind: AnnotationKind.CIRCLE,
  isVisible: true,
  autoSize: true,
  autoSizeY: true,
  anchorPoint: [-122.4, 37.8],
  label: 'Circle annotation',
  editorState: null,
  mapIndex: null,
  lineColor: '#00FF00',
  lineWidth: 2,
  textWidth: 0,
  textHeight: 0,
  textVerticalAlign: 'bottom',
  textSide: 'left',
  textVerticalPosition: 'below',
  armLength: 50,
  angle: -45,
  radiusInMeters: 5000,
  ...overrides
});

const makeTextAnnotation = (overrides = {}) => ({
  id: 'ann-text-1',
  kind: AnnotationKind.TEXT,
  isVisible: true,
  autoSize: true,
  autoSizeY: true,
  anchorPoint: [0, 0],
  label: 'Text only',
  editorState: null,
  mapIndex: null,
  lineColor: '#FFFFFF',
  lineWidth: 2,
  textWidth: 100,
  textHeight: 30,
  textVerticalAlign: 'middle',
  armLength: null,
  angle: null,
  radiusInMeters: null,
  ...overrides
});

const makeRulerAnnotation = (overrides = {}) => ({
  id: 'ann-ruler-1',
  kind: AnnotationKind.RULER,
  isVisible: true,
  autoSize: true,
  autoSizeY: true,
  anchorPoint: [-122.4, 37.8, 20],
  endPoint: [-122.39, 37.81, 80],
  label: 'Measured span',
  editorState: null,
  mapIndex: 0,
  lineColor: '#FFFFFF',
  lineWidth: 2,
  textWidth: 120,
  textHeight: 40,
  textVerticalAlign: 'middle',
  showCustomText: false,
  showDistance: true,
  ...overrides
});

test('#AnnotationsSchema -> save', t => {
  const annotations = [makePointAnnotation(), makeCircleAnnotation()];

  const saved = schema.save(annotations);

  t.ok(saved.annotations, 'should have annotations key');
  t.equal(saved.annotations.length, 2, 'should save 2 annotations');

  const savedPoint = saved.annotations[0];
  t.equal(savedPoint.id, 'ann-point-1', 'should save id');
  t.equal(savedPoint.kind, AnnotationKind.POINT, 'should save kind');
  t.deepEqual(savedPoint.anchorPoint, [10, 20], 'should save anchorPoint');
  t.equal(savedPoint.label, 'Point annotation', 'should save label');
  t.equal(savedPoint.lineColor, '#FF0000', 'should save lineColor');
  t.equal(savedPoint.armLength, 60, 'should save armLength');
  t.equal(savedPoint.angle, -30, 'should save angle');

  const savedCircle = saved.annotations[1];
  t.equal(savedCircle.kind, AnnotationKind.CIRCLE, 'should save circle kind');
  t.equal(savedCircle.radiusInMeters, 5000, 'should save radiusInMeters');

  t.end();
});

test('#AnnotationsSchema -> load', t => {
  const savedAnnotations = [
    {
      id: 'loaded-1',
      kind: AnnotationKind.ARROW,
      isVisible: true,
      autoSize: true,
      autoSizeY: true,
      anchorPoint: [5, 10],
      label: 'Loaded arrow',
      mapIndex: null,
      lineColor: '#0000FF',
      lineWidth: 4,
      textWidth: 80,
      textHeight: 20,
      textVerticalAlign: 'bottom',
      armLength: 70,
      angle: 45,
      radiusInMeters: null
    }
  ];

  const loaded = schema.load(savedAnnotations);

  t.ok(loaded.annotations, 'should have annotations key');
  t.equal(loaded.annotations.length, 1, 'should load 1 annotation');

  const ann = loaded.annotations[0];
  t.equal(ann.id, 'loaded-1', 'should load id');
  t.equal(ann.kind, AnnotationKind.ARROW, 'should load kind');
  t.deepEqual(ann.anchorPoint, [5, 10], 'should load anchorPoint');
  t.equal(ann.label, 'Loaded arrow', 'should load label');
  t.equal(ann.armLength, 70, 'should load armLength');

  t.end();
});

test('#AnnotationsSchema -> save/load round-trip', t => {
  const original = [
    makePointAnnotation(),
    makeCircleAnnotation(),
    makeTextAnnotation(),
    makeRulerAnnotation()
  ];

  const saved = schema.save(original);
  const loaded = schema.load(saved.annotations);

  t.equal(loaded.annotations.length, 4, 'should round-trip 4 annotations');

  // Check point
  t.equal(loaded.annotations[0].id, 'ann-point-1', 'point id round-trips');
  t.equal(loaded.annotations[0].kind, AnnotationKind.POINT, 'point kind round-trips');
  t.deepEqual(loaded.annotations[0].anchorPoint, [10, 20], 'point anchorPoint round-trips');
  t.equal(loaded.annotations[0].armLength, 60, 'point armLength round-trips');
  t.equal(loaded.annotations[0].textVerticalAlign, 'bottom', 'point textVerticalAlign round-trips');
  t.equal(loaded.annotations[0].textSide, 'right', 'point textSide round-trips');
  t.equal(
    loaded.annotations[0].textVerticalPosition,
    'above',
    'point textVerticalPosition round-trips'
  );
  t.deepEqual(
    loaded.annotations[0].editorState,
    {root: {children: [], direction: null, format: '', indent: 0, type: 'root', version: 1}},
    'point editorState round-trips'
  );

  // Check circle
  t.equal(loaded.annotations[1].id, 'ann-circle-1', 'circle id round-trips');
  t.equal(loaded.annotations[1].radiusInMeters, 5000, 'circle radiusInMeters round-trips');
  t.equal(loaded.annotations[1].textSide, 'left', 'circle textSide round-trips');
  t.equal(
    loaded.annotations[1].textVerticalPosition,
    'below',
    'circle textVerticalPosition round-trips'
  );

  // Check text
  t.equal(loaded.annotations[2].id, 'ann-text-1', 'text id round-trips');
  t.equal(loaded.annotations[2].kind, AnnotationKind.TEXT, 'text kind round-trips');
  t.equal(loaded.annotations[2].textVerticalAlign, 'middle', 'text textVerticalAlign round-trips');

  // Check ruler
  t.equal(loaded.annotations[3].kind, AnnotationKind.RULER, 'ruler kind round-trips');
  t.deepEqual(
    loaded.annotations[3].endPoint,
    [-122.39, 37.81, 80],
    'ruler 3D endPoint round-trips'
  );
  t.equal(loaded.annotations[3].showCustomText, false, 'custom text checkbox round-trips');
  t.equal(loaded.annotations[3].showDistance, true, 'distance checkbox round-trips');

  t.end();
});

test('#AnnotationsSchema -> save empty annotations', t => {
  const saved = schema.save([]);

  t.ok(saved.annotations, 'should have annotations key');
  t.equal(saved.annotations.length, 0, 'should save empty array');

  t.end();
});

test('#AnnotationsSchema -> saves only known properties', t => {
  const annotation = {
    ...makePointAnnotation(),
    unknownProp: 'should be stripped',
    anotherExtra: 123
  };

  const saved = schema.save([annotation]);
  const savedAnn = saved.annotations[0];

  t.notOk('unknownProp' in savedAnn, 'should not save unknown properties');
  t.notOk('anotherExtra' in savedAnn, 'should not save extra properties');
  t.ok('id' in savedAnn, 'should save known property: id');
  t.ok('kind' in savedAnn, 'should save known property: kind');

  t.end();
});

test('#AnnotationsSchema -> 3D anchorPoint round-trips', t => {
  const original = [makePointAnnotation({anchorPoint: [-122.4, 37.8, 120]})];
  const saved = schema.save(original);
  const loaded = schema.load(saved.annotations);

  t.deepEqual(
    saved.annotations[0].anchorPoint,
    [-122.4, 37.8, 120],
    'should save [lng, lat, altitude]'
  );
  t.deepEqual(
    loaded.annotations[0].anchorPoint,
    [-122.4, 37.8, 120],
    'should load [lng, lat, altitude]'
  );

  t.end();
});

test('#AnnotationsSchema -> Both round-trips once and falls back to Left in older maps', t => {
  const shared = makeTextAnnotation({mapIndex: 0, showOnBothMaps: true});
  const right = makePointAnnotation({mapIndex: 1});
  const legacy = makeCircleAnnotation();
  const {visState} = visStateSchemaV1.save({annotations: [shared, right, legacy]});
  const wire = JSON.parse(JSON.stringify(visState));
  t.deepEqual(visStateSchemaV1.load(wire).visState.annotations, [shared, right, legacy]);
  const oldSchema = new AnnotationsSchema({version: VERSIONS.v1, properties: annotationPropsV1});
  const old = oldSchema.load(wire.annotations).annotations;
  t.deepEqual(
    old.map(a => a.mapIndex ?? 0),
    [0, 1, 0],
    'old readers retain pane assignments'
  );
  t.notOk('showOnBothMaps' in old[0], 'old readers ignore the new field');
  t.end();
});

test('#AnnotationsSchema -> viewport captions and readouts round-trip', t => {
  const annotations = [
    makeTextAnnotation({viewport: {anchor: 'bottom-right', margin: [24, 32]}}),
    makeTextAnnotation({
      id: 'date',
      viewport: {anchor: 'top', margin: [12, 16]},
      readout: {type: 'time', format: 'YYYY-MM-DD'}
    }),
    makeTextAnnotation({
      id: 'count',
      viewport: {anchor: 'left', margin: [20, 40]},
      readout: {type: 'count', dataId: 'observations'}
    }),
    makeTextAnnotation({
      id: 'map-count',
      readout: {type: 'count', dataId: 'observations'}
    })
  ];
  const saved = schema.save(annotations).annotations;
  t.notOk(
    saved[3].readout,
    'older loaders will not mistake geographic data for an invalid caption'
  );
  t.deepEqual(
    saved[3].anchorPoint,
    annotations[3].anchorPoint,
    'older loaders still see its location'
  );
  const wire = JSON.parse(JSON.stringify(saved));
  const oldSchema = new AnnotationsSchema({version: VERSIONS.v1, properties: annotationPropsV1});
  const legacyReadout = oldSchema.load(wire).annotations[3];
  t.notOk(legacyReadout.readout, 'the old schema treats the annotation as static');
  t.equal(legacyReadout.label, annotations[3].label, 'the old schema keeps the authored label');
  const loaded = schema.load(wire).annotations;
  loaded.forEach((annotation, index) => {
    t.deepEqual(annotation.viewport, annotations[index].viewport, 'preserves placement');
    t.deepEqual(annotation.readout, annotations[index].readout, 'preserves content source');
  });
  const legacy = schema.load(schema.save([makeTextAnnotation()]).annotations).annotations[0];
  t.notOk(legacy.viewport, 'legacy text stays geographic');
  t.notOk(legacy.readout, 'legacy text remains static');
  t.end();
});

test('#AnnotationsSchema -> styled rulers preserve presentation and endpoints', t => {
  const rulerStyle = {
    unit: 'km',
    precision: 1,
    prefix: 'Span ',
    suffix: '',
    placement: 'below',
    offset: 24,
    dimensionLine: true,
    startLabel: 'A',
    endLabel: 'B'
  };
  const labelBackground = {color: '#123456', opacity: 0.7, padding: 8};
  const ruler = makeRulerAnnotation({rulerStyle, labelBackground});
  const saved = JSON.parse(
    JSON.stringify(schema.save([ruler, makeRulerAnnotation({id: 'legacy'})]))
  );
  const loaded = schema.load(saved.annotations).annotations;
  t.deepEqual(loaded[0].rulerStyle, rulerStyle, 'presentation round-trips');
  t.deepEqual(loaded[0].labelBackground, labelBackground, 'background round-trips');
  t.deepEqual(loaded[0].anchorPoint, ruler.anchorPoint, 'start endpoint round-trips');
  t.deepEqual(loaded[0].endPoint, ruler.endPoint, 'end endpoint round-trips');
  t.notOk(loaded[1].rulerStyle, 'legacy ruler does not opt in');
  t.notOk(loaded[1].labelBackground, 'legacy background stays transparent');
  t.end();
});

test('#AnnotationsSchema -> ruler line styles round-trip and old readers ignore them', t => {
  const lineStyle = {dash: 'dotted', dashScale: 1.5, cap: 'butt'};
  const dashed = makeRulerAnnotation({lineStyle});
  const legacy = makeRulerAnnotation({id: 'legacy'});
  const {visState} = visStateSchemaV1.save({annotations: [dashed, legacy]});
  const wire = JSON.parse(JSON.stringify(visState));
  const loaded = visStateSchemaV1.load(wire).visState.annotations;
  t.deepEqual(loaded[0].lineStyle, lineStyle, 'line style round-trips');
  t.notOk('rulerStyle' in loaded[0], 'a dashed line does not opt in to styled distance');
  t.notOk('lineStyle' in loaded[1], 'legacy ruler stays solid');
  const oldSchema = new AnnotationsSchema({version: VERSIONS.v1, properties: annotationPropsV1});
  const old = oldSchema.load(wire.annotations).annotations[0];
  t.notOk('lineStyle' in old, 'old readers ignore the new field');
  t.deepEqual(old.endPoint, dashed.endPoint, 'old readers still load the ruler');
  t.end();
});

test('#AnnotationsSchema -> ruler waypoints round-trip and old readers keep a straight ruler', t => {
  const waypoints = [
    [-122.395, 37.8],
    [-122.395, 37.805, 50]
  ];
  const path = makeRulerAnnotation({waypoints});
  const legacy = makeRulerAnnotation({id: 'legacy'});
  const {visState} = visStateSchemaV1.save({annotations: [path, legacy]});
  const wire = JSON.parse(JSON.stringify(visState));
  const loaded = visStateSchemaV1.load(wire).visState.annotations;
  t.deepEqual(loaded[0].waypoints, waypoints, 'waypoints round-trip in order');
  t.notOk('waypoints' in loaded[1], 'a straight ruler saves no waypoints');
  const oldSchema = new AnnotationsSchema({version: VERSIONS.v1, properties: annotationPropsV1});
  const old = oldSchema.load(wire.annotations).annotations[0];
  t.deepEqual(
    [old.anchorPoint, old.endPoint],
    [path.anchorPoint, path.endPoint],
    'old readers still load the first and last points'
  );
  t.end();
});

test('#AnnotationsSchema -> ruler smoothing round-trips and old readers keep the straight path', t => {
  const curve = makeRulerAnnotation({waypoints: [[-122.395, 37.8]], smoothing: 0.6});
  const straight = makeRulerAnnotation({id: 'straight', waypoints: [[-122.395, 37.8]]});
  const {visState} = visStateSchemaV1.save({annotations: [curve, straight]});
  const wire = JSON.parse(JSON.stringify(visState));
  const loaded = visStateSchemaV1.load(wire).visState.annotations;
  t.equal(loaded[0].smoothing, 0.6, 'smoothing round-trips');
  t.notOk('smoothing' in loaded[1], 'a straight path saves no smoothing');
  const oldSchema = new AnnotationsSchema({version: VERSIONS.v1, properties: annotationPropsV1});
  const old = oldSchema.load(wire.annotations).annotations[0];
  t.notOk('smoothing' in old, 'old readers ignore the curve');
  t.deepEqual(old.endPoint, curve.endPoint, 'old readers still load the ruler');
  t.end();
});

test('#AnnotationsSchema -> ruler arcs round-trip and old readers keep the straight path', t => {
  const arc = makeRulerAnnotation({waypoints: [[-122.395, 37.8]], segmentCurvature: [0.3, -0.2]});
  const straight = makeRulerAnnotation({id: 'straight', waypoints: [[-122.395, 37.8]]});
  const {visState} = visStateSchemaV1.save({annotations: [arc, straight]});
  const wire = JSON.parse(JSON.stringify(visState));
  const loaded = visStateSchemaV1.load(wire).visState.annotations;
  t.deepEqual(loaded[0].segmentCurvature, [0.3, -0.2], 'arcs round-trip');
  t.notOk('segmentCurvature' in loaded[1], 'a straight path saves no arcs');
  const oldSchema = new AnnotationsSchema({version: VERSIONS.v1, properties: annotationPropsV1});
  const old = oldSchema.load(wire.annotations).annotations[0];
  t.notOk('segmentCurvature' in old, 'old readers ignore the arcs');
  t.deepEqual(old.endPoint, arc.endPoint, 'old readers still load the ruler');
  t.end();
});

test('#AnnotationsSchema -> point elevation round-trips independently from drawing altitude', t => {
  const elevation = {
    ...DEFAULT_ANNOTATION_ELEVATION,
    value: -1000,
    datum: 'MSL',
    field: {dataId: 'data', name: 'elevation'},
    reference: {value: 0, unit: 'm', datum: 'MSL', displayZ: 5900}
  };
  const annotation = makePointAnnotation({anchorPoint: [10, 20, 4900], elevation});
  const saved = JSON.parse(
    JSON.stringify(schema.save([annotation, makePointAnnotation({id: 'legacy'})]))
  );
  const loaded = schema.load(saved.annotations).annotations;
  t.deepEqual(loaded[0].elevation, elevation, 'source, datum, format and guide round-trip');
  t.deepEqual(loaded[0].anchorPoint, annotation.anchorPoint, 'drawing height stays separate');
  t.notOk(loaded[1].elevation, 'legacy point stays unchanged');
  const oldSchema = new AnnotationsSchema({version: VERSIONS.v1, properties: annotationPropsV1});
  t.notOk(
    oldSchema.load(saved.annotations).annotations[0].elevation,
    'older schemas ignore optional settings'
  );
  t.end();
});

test('#AnnotationsSchema -> map height mode and anchor survive JSON save/load', t => {
  const elevation = {...DEFAULT_ANNOTATION_ELEVATION, source: 'map', outputUnit: 'm'};
  const annotation = makePointAnnotation({anchorPoint: [10, 20, -1000], elevation});
  const saved = JSON.parse(JSON.stringify(schema.save([annotation])));
  const loaded = schema.load(saved.annotations).annotations[0];
  t.deepEqual(loaded.elevation, elevation, 'explicit map-height mode round-trips');
  t.deepEqual(loaded.anchorPoint, annotation.anchorPoint, 'negative drawing height round-trips');
  t.end();
});
