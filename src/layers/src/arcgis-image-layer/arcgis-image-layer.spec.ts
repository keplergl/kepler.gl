// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ArcGISImageDatasetMetadata, DatasetType, REMOTE_TILE} from '@kepler.gl/constants';
import {ArcGISImageSource} from '@kepler.gl/deckgl-layers';
import {KeplerTable} from '@kepler.gl/table';

import ArcGISImageLayer from './arcgis-image-layer';

const states = {name: '2', title: 'States'};
const metadata: ArcGISImageDatasetMetadata = {
  type: REMOTE_TILE,
  serviceType: 'MapServer',
  serviceUrl: 'https://example.com/arcgis/rest/services/USA/MapServer',
  label: 'USA',
  attribution: 'Esri',
  bounds: [-178, 18, -66, 71],
  queryable: true,
  layers: [{name: '', title: 'Default view'}, states]
};

function makeDataset(overrides: Partial<ArcGISImageDatasetMetadata> = {}, type?: string) {
  const table = new KeplerTable({
    info: {id: 'arcgis', type: type ?? DatasetType.ARCGIS_IMAGE, label: 'My service'},
    color: [1, 2, 3],
    metadata: {...metadata, ...overrides}
  } as any);
  return table.updateSchema({fields: [], rows: []});
}

function render(layer: ArcGISImageLayer, dataset = makeDataset(), callbacks = {}, mapState = {}) {
  const datasets = {[dataset.id]: dataset};
  const data = layer.formatLayerData(datasets, undefined, {} as any);
  return layer.renderLayer({
    data,
    idx: 0,
    gpuFilter: {filterRange: [], filterValueUpdateTriggers: {}},
    interactionConfig: {tooltip: {enabled: true, config: {}}, brush: {enabled: false, config: {}}},
    mapState,
    animationConfig: {},
    layerCallbacks: callbacks,
    visible: true
  })[0];
}

const makeLayer = (props = {}) =>
  new ArcGISImageLayer({id: 'a', dataId: 'arcgis', ...props} as any);

afterEach(() => jest.restoreAllMocks());

describe('ArcGISImageLayer', () => {
  it('is suggested only for ArcGIS datasets, with the sublayer from the URL selected', () => {
    expect(ArcGISImageLayer.findDefaultLayerProps(makeDataset({}, DatasetType.WMS_TILE))).toEqual({
      props: []
    });
    const {props} = ArcGISImageLayer.findDefaultLayerProps(makeDataset({defaultLayer: '2'}));
    expect(props).toEqual([{label: 'My service', arcgisLayer: states}]);
    expect(makeLayer(props[0]).config.visConfig.arcgisLayer).toEqual(states);
  });

  it('renders the selected sublayer and frames the service', () => {
    const layer = makeLayer({arcgisLayer: states});
    const deckLayer = render(layer);
    expect(deckLayer.props.layers).toEqual(['2']);
    expect(deckLayer.props.data).toBeInstanceOf(ArcGISImageSource);
    expect(layer.meta.bounds).toEqual(metadata.bounds);
    expect(layer.meta.attribution).toEqual({title: 'Esri', url: metadata.serviceUrl});
  });

  it('reuses the image source until the service changes, so images are not reloaded', () => {
    const layer = makeLayer();
    const {data} = render(layer).props;
    layer.updateLayerVisConfig({opacity: 0.2});
    expect(render(layer).props.data).toBe(data);
    const other = makeDataset({serviceUrl: 'https://example.com/rest/services/B/MapServer'});
    expect(render(layer, other).props.data).not.toBe(data);
  });

  it('uses the layer blending mode that the globe passes to each layer', () => {
    const additive = {blend: true, blendColorSrcFactor: 'src-alpha', blendColorDstFactor: 'one'};
    const mapState = {globe: {enabled: true}, layerParameters: additive};
    const deckLayer = render(makeLayer(), makeDataset(), {}, mapState);
    expect(deckLayer.props.parameters).toMatchObject(additive);
  });

  it('renders nothing without service metadata', () => {
    expect(makeLayer().renderLayer({data: {metadata: null}})).toEqual([]);
  });

  it('can be queried only when hover is on and the service supports it', () => {
    const layer = makeLayer();
    expect(render(layer).props.pickable).toBe(false);
    layer.updateLayerVisConfig({allowHover: true});
    expect(render(layer).props.pickable).toBe(true);
    expect(render(layer, makeDataset({queryable: false})).props.pickable).toBe(false);
  });

  it('identifies the clicked point in the picked panel and reports failures as no data', async () => {
    const layer = makeLayer();
    const {data} = render(layer).props;
    const onWMSFeatureInfo = jest.fn();
    const rows = [{name: 'NAME', value: 'California'}];
    const identify = jest.spyOn(data as ArcGISImageSource, 'identify').mockResolvedValue(rows);
    const coordinate = [-122, 37];
    const bbox = [-123, 36, -121, 38];
    const picked: any = {
      coordinate,
      layer: {
        state: {
          lastRequestParameters: {bbox, srs: 'EPSG:4326', width: 800, height: 400, layers: ['2']}
        }
      }
    };
    await layer._onClick({onWMSFeatureInfo}, picked);
    expect(identify).toHaveBeenCalledWith({
      coordinate,
      bbox,
      srs: 'EPSG:4326',
      width: 800,
      height: 400,
      layer: '2'
    });
    expect(onWMSFeatureInfo).toHaveBeenLastCalledWith({featureInfo: rows, coordinate});

    jest.spyOn(console, 'warn').mockImplementation();
    identify.mockRejectedValue(new Error('offline'));
    await layer._onClick({onWMSFeatureInfo}, picked);
    expect(onWMSFeatureInfo).toHaveBeenLastCalledWith({featureInfo: null, coordinate});
  });
});
