// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    model: 'モデル',
    intensity: '強度',
    weight: '重み',
    label: 'ラベル',
    fillColor: '塗りつぶしの色',
    color: '色',
    coverage: 'カバー率',
    strokeColor: '線の色',
    radius: '半径',
    outline: '輪郭線',
    stroke: '線',
    density: '密度',
    height: '高さ',
    elevationOffset: '標高オフセット',
    fillPattern: 'パターン',
    sum: '合計',
    pointCount: '点の数'
  },
  placeholder: {
    search: '検索',
    selectField: 'フィールドを選択',
    yAxis: 'Y軸',
    selectType: 'タイプを選択',
    selectValue: '値を選択',
    enterValue: '値を入力',
    empty: '空',
    selectLayer: 'レイヤを選択',
    endTimeField: '終了時刻を選択'
  },
  misc: {
    by: '',
    valuesIn: '値が次に含まれる',
    valueEquals: '値が次に等しい',
    dataSource: 'データソース',
    brushRadius: 'ブラシ半径 (km)',
    showBrush: 'ブラシを表示',
    brushArcLineEndpoints: 'アークと線の端点',
    brushEndpoints: {source_target: '両方', source: '始点', target: '終点'},
    empty: ' '
  },
  mapLayers: {
    title: '地図レイヤ',
    label: 'ラベル',
    road: '道路',
    border: '境界線',
    building: '建物',
    water: '水',
    land: '地面',
    '3dBuilding': '3D建物',
    background: '背景',
    atmosphere: '大気',
    hugeHalo: '大きなハロー',
    hugeHaloRadius: 'ハローの半径',
    hugeHaloOpacity: 'ハローの不透明度',
    basemap: 'ベースマップ',
    adminBorders: '行政界',
    terminator: '昼/夜',
    sunAzimuth: '太陽の方位角',
    surface: '地球の表面',
    stars: '星'
  },
  panel: {
    text: {
      label: 'ラベル',
      labelWithId: 'ラベル {labelId}',
      fontSize: '文字サイズ',
      angleField: '回転フィールド (度)',
      fontWeight: 'フォントの太さ',
      fontColor: '文字色',
      textAnchor: '文字左右',
      alignment: '文字上下',
      position: {
        label: '位置',
        aboveLeft: '左上',
        above: '上',
        aboveRight: '右上',
        left: '左',
        center: '中央',
        right: '右',
        belowLeft: '左下',
        below: '下',
        belowRight: '右下'
      },
      addMoreLabel: 'ラベルを追加',
      showSettings: 'ラベル設定を表示',
      hideSettings: 'ラベル設定を非表示',
      removeLabel: '{field} のラベルを削除',
      changeField: 'フィールド {field} を変更',
      font: 'フォント',
      backgroundColor: '背景色',
      outlineWidth: '輪郭線の幅',
      outlineColor: '輪郭線の色',
      collisionEnabled: '重なったラベルを非表示'
    }
  },
  sidebar: {
    togglePanel: 'サイドパネル',
    panels: {
      layer: 'レイヤ',
      filter: 'フィルター',
      interaction: 'インタラクション',
      basemap: 'ベースマップ',
      annotation: 'アノテーション'
    },
    panelViewToggle: {
      list: 'リスト表示',
      byDataset: 'データセット別表示'
    }
  },
  layer: {
    showTilesetBounds: 'タイルセットの範囲を表示',
    tilesetExtent: 'タイルセットの範囲',
    debug: 'デバッグ',
    tilesetBoundsDescription:
      'メタデータ上の範囲のみを示します。この範囲内や一部のズームレベルではタイルが空の場合があります。フィルターを適用してもこの輪郭線は変わりません。',
    pmtilesBoundsDescription:
      '灰色：メタデータ上の範囲。青：インデックスに登録されたタイルの範囲（ズームインすると薄くなります）。範囲は不完全な場合があり、タイルの内容は確認されません。',
    tilesetZoomRange: 'アーカイブのズームレベル: {min}–{max}',
    tilesetBoundsUnavailable: 'このタイルセットのメタデータには範囲の情報がありません。',
    required: '必須*',
    radius: '半径',
    color: '色',
    fillColor: '塗りつぶしの色',
    outline: '輪郭線',
    weight: '重み',
    propertyBasedOn: '{property}の基準',
    coverage: 'カバー率',
    stroke: '線',
    strokeWidth: '線の太さ',
    hoverOutlineWidth: 'ホバー時の輪郭の太さ',
    strokeColor: '線の色',
    polygonOutlineElevationOffsetHint:
      '標高オフセットが設定されている間、ポリゴンの輪郭線は表示されません。',
    polygonOutlineHeightHint:
      '高さが有効な間、ポリゴンの輪郭線は表示されません。押し出したポリゴンの輪郭を表示するには「ワイヤーフレームを表示」を使用してください。',
    basic: '基本設定',
    tooltipFields: 'ツールチップのフィールド',
    customTooltipFields: 'レイヤ固有のフィールドを使用',
    trailLength: '軌跡の長さ',
    trailLengthDescription: '軌跡が完全に消えるまでの秒数',
    newLayer: '新しいレイヤ',
    elevationByDescription: 'オフの場合、高さは点の数に応じて決まります',
    colorByDescription: 'オフの場合、色は点の数に応じて決まります',
    aggregateBy: '{field}を以下で集計: ',
    '3DModel': '3Dモデル',
    '3DModelURL': 'カスタム3DモデルのURL',
    '3DModelURLDescription': '3Dモデルを含む.glbまたは.glTFファイルのURL。',
    '3DModelSourceModel': 'モデル',
    '3DModelSourceUrl': 'URL',
    '3DModelSourceFile': 'ローカルファイル',
    '3DModelFile': 'ファイルを選択',
    '3DModelOptions': '3Dモデルのオプション',
    '3DModelByValueDescription':
      '各値は、値が示すモデル（ギャラリーのモデルまたは http(s) の URL）か、下で割り当てたモデルを使用します。その他の値は上のモデルを使用します。',
    '3DModelByValueLimit':
      'このフィールドには {count} 個のモデルが必要です。使用頻度の高い {limit} 個を表示し、その他のポイントは上のモデルを使用します。',
    '3DModelByValueAdd': 'モデルを追加',
    '3DModelByValueRemove': 'モデルを削除',
    '3DModelByValueScale': 'モデルサイズの倍率',
    columnModesSeparator: 'または',
    service: 'サービス',
    layer: 'レイヤ',
    appearance: '外観',
    apiKey: 'アクセストークン',
    apiKeyPlaceholder: '新しいアクセストークンを入力',
    apiKeyHint:
      '現在のトークンは非表示です。新しいトークンを入力してEnterキーを押すと、このレイヤが再読み込みされます。',
    tile3dTokenError:
      '3Dタイルを読み込めませんでした。アクセストークンが未設定、無効、または期限切れの可能性があります。レイヤ設定で更新してください。',
    tile3dTokenErrorField:
      '3Dタイルを読み込めませんでした。アクセストークンが未設定、無効、または期限切れの可能性があります。新しいアクセストークンを以下に入力してください。',
    tile3dLoadError:
      '3Dタイルを読み込めませんでした。タイルセットのURLを確認して、もう一度お試しください。',
    bounds: '範囲',
    variable: '変数',
    dimensions: '次元',
    imageSource: '画像ソース',
    alignment: '位置合わせ',
    placement: '配置',
    uniqueIdField: '一意IDフィールド',
    hideNulls: 'Null値を非表示',
    hideNullsDescription:
      'オンにすると、塗りつぶし色の値がないフィーチャは非表示になります。オフの場合は灰色で表示されます。',
    type: {
      point: 'ポイント',
      arc: 'アーク',
      line: 'ライン',
      grid: 'グリッド',
      hexbin: '六角形ビン',
      polygon: 'ポリゴン',
      geojson: 'geojson',
      cluster: 'クラスター',
      donut: 'ドーナツ',
      icon: 'アイコン',
      heatmap: 'ヒートマップ',
      contour: '等値線',
      voronoi: 'ボロノイモザイク',
      hexagon: '六角形',
      hexagonid: 'H3',
      trip: 'トリップ',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'フローフィールド',
      emitter: 'パーティクルエミッター',
      '3d': '3D',
      flow: 'フロー',
      vectortile: 'ベクタータイル',
      rastertile: 'ラスタータイル',
      wms: 'WMS',
      arcgisimage: 'ArcGIS画像',
      tile3d: '3D タイル',
      bitmap: 'ビットマップ',
      zarr: 'Zarr'
    },
    wms: {
      hover: '値:'
    },
    layerUpdateError:
      'レイヤ更新中にエラーが発生しました: {errorMessage}。入力データの形式が正しいことを確認してください。',
    interaction: 'インタラクション',
    heatmap: 'ヒートマップ',
    aggregation: '集計'
  },
  layerVisConfigs: {
    dashedLines: '破線',
    dashLength: '破線の長さ',
    dashLengthDescription: '破線の1区切りの長さ（線の太さの半分に対する倍率）。',
    gapLength: '隙間の長さ',
    gapLengthDescription: '破線の区切り同士の隙間（線の太さの半分に対する倍率）。',
    fillPattern: '塗りつぶしパターン',
    fillPatternSpacing: 'パターンの間隔',
    fillPatternSpacingDescription: 'パターンの線またはドットの間隔（ピクセル単位）。',
    fillPatternThickness: 'パターンの太さ',
    fillPatternThicknessDescription: 'パターンの線の太さまたはドットの直径（ピクセル単位）。',
    fillPatternAngle: 'パターンの回転',
    fillPatternBackground: 'パターンの背面を塗りつぶす',
    fillPatternRange: 'パターン',
    modelRange: 'モデル',
    fillPatternOtherValues: 'その他の値',
    fillPatternAdd: 'パターンを追加',
    fillPatternRemove: 'パターンを削除',
    fillPatternTypes: {
      solid: '単色',
      diagonal: '斜線 (/)',
      backDiagonal: '斜線 (\\)',
      crossHatch: 'クロスハッチ',
      horizontal: '横線',
      vertical: '縦線',
      grid: 'グリッド',
      dots: 'ドット'
    },
    donut: {
      composition: '構成',
      description:
        '全体を構成する、互いに比較可能な0以上の数値フィールドを1～6個選択します。1個の場合はリング全体がその色で塗りつぶされ、複数の場合は合計に対する割合が表示されます。欠損値は0として扱われます。無効な値は無視され、その数がツールチップに表示されます。合計が0のものは表示されません。',
      addField: '数値フィールドを追加',
      missingFields:
        '選択したフィールドが存在しないか、数値ではなくなっています。代わりのフィールドを選択してください。',
      color: '{field}の色',
      label: '{field}のラベル',
      remove: '{field}を削除',
      showTotal: '中央に合計を表示',
      total: '選択したフィールドの合計',
      pointCount: 'ポイント',
      cluster: 'クラスター',
      aggregationDescription:
        'ズームアウトすると近くのポイントをまとめます。選択したフィールドを合計してから割合を計算します。フィルターはグループ化の前に適用されます。欠損値は0として扱われます。無効な値はフィールドごとに無視され、その数がツールチップに表示されます。合計が0のグループは表示されません。',
      empty: '合計が0のため、表示できる構成がありません。',
      missing: '選択したフィールドが利用できないため、割合と合計を計算できません。',
      ignoredValues: '{count, plural, other {無効な値#個を無視しました。}}',
      invalid: '値が対応する数値範囲を超えているため、割合と合計を表示できません。'
    },
    voronoi: {
      bounds: 'セルの範囲',
      boundsPadding: '範囲の余白 (%)',
      boundsPaddingDescription:
        'データセットの範囲を各辺で拡張します。セルは地図投影上で最も近い地点を表すもので、移動時間に基づく圏域ではありません。'
    },
    angle: '角度',
    strokeWidth: '線の太さ (ピクセル)',
    strokeWidthRange: '線の太さの範囲',
    radius: '半径',
    enterCustomValue: 'カスタム値を入力',
    useSlider: 'スライダーを使用',
    sliderAction: '{setting}: {action}',
    fixedRadius: '半径をメートルで固定',
    fixedRadiusDescription: '半径をメートル単位の絶対半径に変換します（例: 5 → 5メートル）',
    radiusRange: '半径の範囲',
    clusterRadius: 'クラスターの半径[ピクセル]',
    clusterRadiusInMeters: 'メートルを使用',
    clusterRadiusInMetersDescription:
      'ズームに関係なく、地上距離でポイントをグループ化します。ピクセルとメートルの半径の値は別々に保存されます。',
    clusterRadiusMeters: 'クラスターの範囲[メートル]',
    radiusRangePixels: '半径の範囲[ピクセル]',
    minClusterSize: 'クラスターあたりの最小ポイント数',
    minClusterSizeDescription:
      'これより少ないポイント数のクラスターを非表示にします。例: 2 で単一ポイントのクラスターを除外',
    billboard: 'ビルボードモード',
    billboardDescription: 'ジオメトリをカメラに向けます',
    fadeTrail: '軌跡をフェード',
    useShortestPath: '最短経路を使用',
    useShortestPathDescription:
      '連続するトリップのポイント間で、経度差が小さい方の経路を使用します。',
    opacity: '不透明度',
    imageUrl: '画像のURL',
    showBounds: '範囲を表示',
    editBounds: '画像を移動/サイズ変更',
    alignMode: '地図に合わせる',
    bitmapRotation: '回転',
    editWarp: '変形グリッドを編集',
    bitmapWarpHelp:
      'グリッドの点をドラッグして目印の位置に合わせます。グリッドの上にある青いハンドルをドラッグすると画像が回転します。',
    refineBitmapGrid: '5 × 5に細分化',
    resetBitmapGrid: '変形をリセット',
    bitmapEditMode: '地図上で編集',
    bitmapEditOff: 'オフ',
    bitmapEditMove: '移動',
    bitmapEditAlign: '位置合わせ',
    bitmapEditWarp: '変形',
    bitmapMoveHelp:
      '黄色の角をドラッグすると画像のサイズを変更でき、中央のハンドルをドラッグすると移動できます。',
    bitmapFitToView: 'ビューに合わせる',
    bitmapFitToHalfView: 'ビューの半分に合わせる',
    boundsWest: '西',
    boundsSouth: '南',
    boundsEast: '東',
    boundsNorth: '北',
    coverage: 'カバー率',
    outline: '輪郭線',
    colorRange: '色の範囲',
    zarrRescale: '値の範囲',
    zarrVariable: '変数',
    zarrAxis: 'タイムラインの軸',
    zarrFrame: 'タイムラインのフレーム',
    zarrDimensionIndexes: '次元',
    stroke: '線',
    strokeColor: '線の色',
    strokeColorRange: '線の色の範囲',
    targetColor: '終点の色',
    sourceOpacity: '始点の不透明度',
    targetOpacity: '終点の不透明度',
    targetArrow: '終点の矢印',
    targetArrowDescription: '各アークまたは線の終点に矢じりを描画します',
    targetArrowShape: '矢印の形状',
    targetArrowSize: '矢印のサイズ',
    colorAggregation: '色の集計',
    heightAggregation: '高さの集計',
    weightAggregation: '重みの集計',
    heatmap: {
      surface: '3Dサーフェス',
      surfaceHeight: '最大の高さ (m)',
      surfaceHeightDescription:
        'サーフェスの最大の高さ（メートル単位）。強度とは独立しています。サーフェスを見るには地図を傾けてください。高さは密度を表し、地形の標高ではありません。',
      surfaceLighting: 'サーフェスの陰影',
      surfaceContours: 'サーフェスの等値線',
      surfaceContourStep: '等値線の間隔',
      surfaceContourStepDescription:
        '等値線同士の密度の間隔。値が小さいほど多くの線が表示されます。'
    },
    resolutionRange: '解像度の範囲',
    sizeScale: 'サイズのスケール',
    worldUnitSize: 'ワールド単位のサイズ',
    elevationScale: '標高のスケール',
    elevationOffset: '標高オフセット',
    elevationOffsetDescription: '押し出したポリゴンを地面から持ち上げます（高さと同じ単位）',
    elevationOffsetRange: '標高オフセットの範囲',
    enableElevationZoomFactor: '標高ズーム係数を使用する',
    enableElevationZoomFactorDescription: '現在のズーム率に基づいて高さ/標高を調整します',
    enableHeightZoomFactor: '高さズーム係数を使用する',
    heightScale: '高さのスケール',
    coverageRange: 'カバー率の範囲',
    highPrecisionRendering: '高精度レンダリング',
    highPrecisionRenderingDescription: '高精度にすると速度は低下します',
    height: '高さ',
    heightDescription: '3Dビューに切り替えるには地図右上のボタンをクリックします',
    fill: '塗りつぶし',
    enablePolygonHeight: 'ポリゴンの高さを有効にする',
    showWireframe: 'ワイヤーフレームを表示',
    weightIntensity: '重みづけの強さ',
    intensity: '強度',
    threshold: 'しきい値',
    zoomScale: 'ズームのスケール',
    heightRange: '高さの範囲',
    heightMultiplier: '高さ乗数',
    fixedHeight: '固定高さ',
    fixedHeightDescription: '高さを変更せずに使用する',
    zeroCountHeight: '点の数の高さを0から開始',
    zeroCountHeightDescription: '六角形の高さを点の数に比例させます。',
    invertHeight: '高さを反転',
    invertHeightDescription: '最小の値を最大の高さに割り当てます',
    fixedElevation: '固定標高',
    fixedElevationDescription: '標高オフセットを変更せずに使用する',
    allowHover: 'ツールチップを表示',
    allowHoverDescription:
      'レイヤのフィーチャにホバーしたときにツールチップを表示または非表示にする',
    flow: {
      fade: 'フェード',
      fadeEnabled: 'フェード',
      fadeAmount: 'フェード量',
      display: '表示',
      renderingMode: 'ラインスタイル',
      renderingModes: {
        straight: 'ストレート',
        curved: 'カーブ',
        'animated-straight': 'アニメーション'
      },
      adaptiveScalesEnabled: 'アダプティブスケール',
      clusteringEnabled: 'クラスタリング',
      lineThicknessScale: '線の太さ',
      lineCurviness: '曲がり具合',
      locationTotalsEnabled: 'ロケーション合計',
      maxTopFlowsDisplayNum: '最大表示フロー数'
    },
    contour: {
      surface: 'サーフェス',
      enable3d: '3Dサーフェス',
      enable3dDescription: '既存の等値線の塗りつぶしと輪郭線を、平滑化したサーフェスに重ねます。',
      elevationScale: '標高乗数',
      elevationScaleDescription:
        '1×の場合、平滑化後の最小値から最大値までの起伏は、グリッドの最も長い辺の10%になります。しきい値は元のデータの単位のままです。',
      levelsGroup: '等値線のレベル',
      fillGroup: '塗りつぶし',
      colorByLevel: 'レベルで色分け',
      customOutlineColor: 'カスタム輪郭線の色',
      weightDescription:
        '各セル内で数値列を平均します。空のままにすると、ポイントの密度（セルあたりの点の数）が表示されます。',
      gridResolution: 'グリッドの解像度',
      gridResolutionDescription:
        '地理的に長い方の軸に沿ったセルの最大数。セルのサイズはデータの範囲に合わせて調整され、短い方の軸は比例して決まります。',
      smoothing: '平滑化',
      smoothingDescription: 'グリッドセル単位のガウシアン平滑化。空のセルは0として計算されます。',
      levels: 'レベル数',
      below: '各レベルより下を塗りつぶす',
      customRange: 'カスタムレベル範囲',
      noValueRange:
        '範囲スライダーを使用するには、選択した重みまたは点の数が0でない有限の範囲を持つ必要があります。',
      minimum: '最小レベル',
      maximum: '最大レベル',
      fillOpacity: '不透明度',
      thickness: '輪郭線の幅'
    },
    emitter: {
      emission: '噴出',
      wind: '風',
      effect: 'エフェクト',
      effects: {
        volcano: '火山',
        wildfire: '山火事',
        stack: '工場の煙突',
        geyser: '間欠泉',
        fountain: '噴水',
        waterfall: '滝',
        rain: '雨雲',
        thunderstorm: '雷雨',
        lightning: '雷',
        aurora: 'オーロラ',
        tornado: '竜巻',
        dustStorm: '砂嵐'
      },
      ash: '火山灰',
      smoke: '煙',
      steam: '蒸気',
      mist: '水煙',
      cloud: '雲',
      rain: '雨',
      lava: '溶岩',
      flames: '炎',
      water: '水',
      lightning: '雷',
      lights: '光',
      funnel: '漏斗雲',
      debris: '飛散物',
      dust: '砂塵',
      emissionHeight: '高さ (m)',
      emissionHeightRange: '高さの範囲 (m)',
      intensity: '強度',
      intensityRange: '強度の範囲',
      width: '幅 (m)',
      facing: '向き',
      facingDescription: '正面が向いている方向。北から時計回りの角度です。',
      widthColumn: '幅の列 (m)',
      diameter: '直径 (m)',
      diameterColumn: '直径の列 (m)',
      facingColumn: '向きの列 (度)',
      columnDescription: '値はそのまま使用されます。値のない行には上の設定が使われます。',
      windDirection: '風向 (風上側)',
      windDirectionDescription: '北から時計回りの角度。270は西風です。',
      windStrength: '強さ',
      windStrengthDescription: '噴煙が流れる距離（噴煙の高さに対する倍数）。',
      particlesPerEmitter: '噴出口あたりの粒子数'
    },
    flowField: {
      streamlines: '流線',
      showTrails: '軌跡を表示',
      animation: 'アニメーション',
      field: '場',
      colorGroupDescription:
        'レイヤの単一色。「速度で色分け」がオンの場合は速度のパレットを使用します。',
      linesPerScreen: '画面あたりの線の数',
      linesPerScreenDescription: '現在のビューに表示する流線の目標数。値が大きいほど密になります。',
      zoomResponse: 'ズームへの応答',
      zoomResponseDescription:
        '0の場合、ズームしても画面上の線の数は変わりません。1の場合、地理的な間隔が維持されます（ズームインすると線がまばらになります）。中間の値では両者を混合します。',
      strokeWidth: '線の太さ',
      strokeWidthDescription: '各流線の太さ（ピクセル単位）。',
      colorBySpeed: '速度で色分け',
      colorBySpeedDescription:
        'パレットを使用して流線を速度で色分けします。オフの場合はレイヤの単一色を使用します。',
      opacityDescription: '流線の透明度。',
      trailLength: '軌跡の長さ',
      trailLengthDescription: '表示される軌跡の長さ（アニメーション周期に対する割合、%）。',
      cycle: '周期',
      cycleDescription: 'アニメーション1ループの長さ（秒単位）。',
      lineLifetime: '線の表示時間',
      lineLifetimeDescription: '各軌跡が表示され続ける時間（周期に対する比率、1 = 周期全体）。',
      seamlessLoop: 'シームレスループ',
      seamlessLoopDescription: '周期の終わりで軌跡が突然消えないように繰り返します。',
      smoothing: '平滑化',
      smoothingDescription:
        'u/vをこの数の隣接セルにわたってぼかします。0の場合は生のサンプルを使用し、空のセルは補完しません。',
      gridResolution: 'グリッドの解像度',
      gridResolutionDescription:
        '場の地理的に長い方の軸に沿ったセルの目標数。小さいほど粗く高速になり、大きいほど細部が保たれます。',
      elevationMultiplier: '標高乗数',
      elevationMultiplierDescription:
        '高度/標高の列に基づくパスの高さを拡大縮小します。1は実際のメートル値で、値を大きくすると3Dでの起伏が強調されます。',
      customElevation: 'カスタム標高',
      debugGrid: 'デバッググリッド',
      debugGridDescription:
        '流れのグリッドを描画し、データのあるセルをハイライトします。流線がまばらな場合や表示されない場合に便利です。'
    },
    showNeighborOnHover: 'ホバー時に隣接要素をハイライト',
    showHighlightColor: 'ハイライトカラーを表示',
    darkModeEnabled: 'ダークベースマップ',
    transparentBackground: '透明な背景',
    scenegraphColorEnabled: '色を適用',
    scenegraphUseTrailColor: '軌跡の色を使用',
    adjustRoll: 'ロールを調整',
    adjustPitch: 'ピッチを調整',
    adjustYaw: 'ヨーを調整',
    adjustSize: 'サイズのスケール',
    adjustSizeDescription:
      'サイズは2^x倍に拡大縮小されます（xはスライダーの値）。0の場合は拡大縮小しません。',
    invertRoll: 'ロールを反転',
    invertPitch: 'ピッチを反転',
    invertYaw: 'ヨーを反転',
    fixedRoll: 'ロールの基準',
    fixedPitch: 'ピッチの基準',
    fixedYaw: 'ヨーの基準',
    fixedRollDescription: 'ロールの値を含む列を選択します。0は水平、正の値は右への傾きです。',
    fixedPitchDescription: 'ピッチの値を含む列を選択します。0は水平、正の値は機首上げです。',
    fixedYawDescription: 'ヨーの値を含む列を選択します。0は北、正の値は北から時計回りです。',
    pointSize: 'ポイントサイズ',
    point: {
      drawOrder: '描画順',
      drawOrderField: '大きい値を手前に表示',
      visual: '視覚効果',
      glow: 'グロー',
      glowExtent: '広がり',
      glowExtentDescription: 'ハローの半径（ポイントの半径に対する倍率）。',
      glowStrength: '強さ',
      pulseRipple: 'パルス/波紋',
      pulseMode: 'エフェクト',
      pulse: 'パルス',
      ripple: '波紋',
      pulseSpeed: '速度 (回/秒)',
      pulseTrigger: 'トリガー',
      continuous: '連続',
      event: 'イベント発生時',
      pulseTimeField: 'イベントのタイムスタンプ',
      fillOpacityField: '不透明度の基準',
      fillOpacityScale: '不透明度のスケール',
      fillOpacityLinear: '線形',
      fillOpacityRaw: '生の値 (0–1)',
      fillOpacityRange: '不透明度の範囲 (%)',
      pulseDuration: '継続時間 (タイムラインの秒数)',
      pulseFilterMissing:
        'このエフェクトを再生するには、同じタイムスタンプ列に対して有効なタイムラインアニメーションフィルターを追加してください。',
      pulseExpansion: '拡大率',
      pulseExpansionDescription: '最大半径（ポイントの半径に対する倍率）。'
    }
  },
  layerManager: {
    addData: 'データ追加',
    addLayer: 'レイヤ追加',
    layerBlending: 'レイヤのブレンド',
    overlayBlending: 'オーバーレイブレンド',
    globeUnsupported: '{layerType}レイヤは地球儀モードではサポートされていません'
  },
  mapManager: {
    mapStyle: 'マップスタイル',
    addMapStyle: 'マップスタイル追加',
    '3dBuildingColor': '3D建物の色',
    backgroundColor: '背景色',
    globeLayers: '地球儀レイヤ'
  },
  effectManager: {
    effects: 'エフェクト',
    addEffect: 'エフェクトを追加',
    pickDateTime: '日時を選択',
    currentTime: '現在時刻',
    pickCurrrentTime: '現在時刻を選択',
    date: '日付',
    time: '時刻',
    timezone: 'タイムゾーン'
  },
  annotationManager: {
    title: 'アノテーション',
    addAnnotation: '追加',
    mapPane: '地図ペイン',
    pane: {both: '両方', left: '左', right: '右'},
    type: 'タイプ',
    lineWidth: '線幅',
    color: '色',
    textColor: 'テキストの色',
    customText: 'カスタムテキスト',
    distance: '距離',
    textSide: 'テキストの位置',
    textPlacement: '配置'
  },
  effectDescription: {
    lightAndShadow:
      '時刻と地理的位置に基づいてリアルな太陽光と影の投影をシミュレートします。影の強さ、太陽光と環境光の色を調整できます。',
    ink: '縁を暗くして手描きの外観を作成する水墨画風のアートスタイルを適用します。強度を調整して効果の程度を制御します。',
    brightnessContrast:
      'マップ全体の明るさとコントラストを調整します。正の値で明るさやコントラストを上げ、負の値で暗くしたり平坦化します。',
    hueSaturation:
      '色相を変更し、マップ全体の彩度を調整します。カラーテーマの作成やビューの彩度を下げるのに便利です。',
    vibrance:
      '既に鮮やかな色を過度に飽和させることなく、くすんだ色の強度を選択的に高めます。彩度よりも自然な色の向上を生み出します。',
    sepia:
      '古い写真を思わせる温かみのある茶色のトーンを適用します。元の色とセピア調の間のブレンド量を制御します。',
    dotScreen:
      '画像をモノクロのドットパターンに変換し、新聞のハーフトーン印刷に似た効果を出します。角度、ドットサイズ、中心位置を調整します。',
    colorHalftone:
      '各カラーチャンネルに個別のドットパターンを使用してCMYKカラーハーフトーン印刷をシミュレートします。角度、ドットサイズ、中心位置を制御します。',
    noise:
      'マップ全体にフィルムグレインスタイルのランダムノイズを追加します。テクスチャのあるアナログ的な美観の作成やカラーバンディングの軽減に便利です。',
    triangleBlur:
      'マップ全体に滑らかなガウシアン風のブラーを均一に適用します。ブラー半径を制御してソフトさのレベルを調整します。',
    zoomBlur:
      '中心点から放射状に広がるモーションブラーを作成し、カメラズームをシミュレートします。強度と中心位置を調整します。',
    tiltShift:
      'フォーカルバンドの外側の領域をぼかすティルトシフトレンズ効果をシミュレートし、ミニチュアモデルのような外観を作成します。開始/終了位置でフォーカルバンドを設定します。',
    edgeWork:
      '芸術的な木炭スケッチスタイルを使用して画像の構造的なエッジをハイライトします。検出半径を調整して線の太さを制御します。',
    vignette:
      'マップの角と縁を暗くし、中心に注目を集めます。暗くする量とクリアエリアの半径を制御します。',
    magnify:
      '設定可能な位置に円形の拡大鏡オーバーレイを作成します。サイズ、ズームレベル、ボーダー幅を調整します。',
    hexagonalPixelate:
      '画像を六角形タイルのグリッドに置き換え、各タイルがカバーする領域の平均色で塗りつぶします。タイルのスケールを調整します。',
    distanceFog:
      'カメラからの深度に基づいて遠くのオブジェクトをフォグカラーにフェードさせ、奥行き感を高めます。密度、開始距離、範囲、フォグカラーを制御します。',
    surfaceFog:
      '設定した高度に霧または反射する水面をレンダリングします。高度、遷移の厚さ、密度、色を調整します。'
  },
  layerConfiguration: {
    defaultDescription: '選択されたフィールドに基づいて{property}を計算します',
    howTo: '使い方',
    showColorChart: 'カラーチャートを表示',
    hideColorChart: 'カラーチャートを非表示'
  },
  filterManager: {
    addFilter: 'フィルター追加',
    timeFilterSync: '同期データセット',
    timeLayerSync: 'レイヤタイムラインにリンク',
    timeLayerUnsync: 'レイヤタイムラインのリンクを解除',
    column: '列',
    timeIntervalEndField: '終了時刻',
    timeIntervalEndFieldHint:
      '任意。再生ウィンドウがこの期間と重なっている間、フィーチャは表示されたままになります。',
    filterOut: '除外',
    filterOutHelp: '除外のヘルプ',
    filterOutHint: 'このフィルターに一致する行を非表示にし、残りを表示します。',
    timezone: 'タイムゾーン',
    selectTimezone: '表示タイムゾーンを選択',
    timeFormat: '時刻の形式',
    groupBy: 'グループ化',
    groupByField: 'グループ化するフィールド',
    maxGroups: '最大グループ数',
    groupOthers: 'その他をまとめる',
    seriesColors: '色',
    allGroups: '全て'
  },
  datasetTitle: {
    showDataTable: 'データ表を表示',
    moreSettings: 'その他の設定',
    removeDataset: 'データセットを削除',
    rename: '名前を変更',
    renameDataset: 'データセットの名前を変更',
    refreshDataset: 'データセットを更新',
    refreshFailed: '更新に失敗しました',
    missingLocalPMTiles:
      'ローカルのPMTilesファイルが見つかりません。このデータセットを表示するには、「データ追加」→「ファイルをロード」で元のファイルを同じファイル名でアップロードしてください。',
    refreshSettings: '更新設定',
    refreshOff: 'オフ',
    refresh10s: '10秒',
    refresh15s: '15秒',
    refresh1m: '1分',
    refresh5m: '5分',
    refresh15m: '15分',
    refreshCustom: 'カスタム'
  },
  datasetOps: {
    replace: '置換',
    groupBy: 'グループ化',
    groupByHelp:
      '選択したフィールドに基づいてグループを作成し、データをまとめます。結果は新しいデータセットとして追加されます。',
    groupByField: 'グループ化するフィールド',
    groupByFieldHelp: 'グループの作成に使用するフィールドを選択します。',
    aggregations: '集計',
    aggregationRules: '集計ルール',
    aggregationRulesHelp: '各列のデータをまとめるための集計ルールを指定します。',
    join: '結合',
    joinHelp:
      '共通のフィールドに基づいて2つのデータセットの行を結合します。結果は新しいデータセットとして追加されます。',
    spatialJoin: '空間結合',
    spatialJoinHelp:
      '空間的な関係に基づいて、あるデータセットの列を別のデータセットに結合します。空間結合を実行するには、両方のデータセットのジオメトリ列と、実行する空間結合の種類を選択します。結果は結合された新しいデータセットになります。',
    columnsToInclude: '含める列',
    columnsToIncludeHelp: '結合後のデータセットに含める列を選択・変更します。',
    selectAll: 'すべて選択',
    unselectAll: 'すべて選択解除',
    resultName: '結果の名称',
    back: '戻る',
    run: '実行',
    cancel: 'キャンセル',
    leftKey: '左のキー',
    rightKey: '右のキー',
    leftDataset: '左',
    leftDatasetHelp: '左側で結合するデータセットを選択',
    leftFieldHelp: '左のデータセットの共通フィールドを選択',
    rightDataset: '右',
    rightDatasetHelp: '右側で結合するデータセットを選択',
    rightFieldHelp: '右のデータセットの共通フィールドを選択',
    joinTypeLabel: '結合の種類',
    targetDataset: '結合先データセット',
    targetDatasetHelp:
      'フィーチャごとに1行を出力するデータセットを選択します。結合元データセットの一致するフィーチャは、その行に集計されます。',
    joinDataset: '結合元データセット',
    joinDatasetHelp: '空間的な関係に基づいて結合先データセットに結合するデータセットを選択します。',
    joinOperation: '結合操作',
    joinOperationHelp:
      '交差：空間の一部を共有します。含まれる：結合先が結合元の内側に完全に含まれます。一致：同じ空間を占めます。横断：内部の点の一部を共有しますが、すべてではありません。重複：空間を共有し、どちらも他方を含みません。接触：境界を共有しますが、内部は共有しません。',
    geometryColumn: 'ジオメトリ列',
    leftGeometry: '左のジオメトリ',
    rightGeometry: '右のジオメトリ',
    predicate: '空間関係',
    predicateOption: {
      intersects: '交差',
      equals: '一致',
      crosses: '横断',
      overlaps: '重複',
      within: '含まれる',
      touches: '接触'
    },
    predicateHelp: {
      intersects: 'ジオメトリが内部または境界の一部を共有する場合に真になります。',
      equals: 'ジオメトリが同じ空間を占める場合に真になります。',
      crosses:
        'ジオメトリが内部の空間を共有し、どちらも他方を含まない場合に真になります。通常は、線がポリゴンや別の線を横切る場合です。',
      overlaps:
        'ジオメトリが内部の空間を共有し、次元が同じで、どちらも他方を含まない場合に真になります。',
      within: '結合先のジオメトリが結合元のジオメトリの内側に完全に含まれる場合に真になります。',
      touches: 'ジオメトリが境界を共有し、内部は共有しない場合に真になります。'
    },
    joinType: {
      left: '左結合',
      inner: '内部結合',
      full: '完全結合',
      leftHelp: '左結合：左のすべての行と、右の一致する行を返します。',
      innerHelp: '内部結合：両方で値が一致する行を返します。',
      fullHelp: '完全結合：左右いずれかに一致がある場合、すべての行を返します。'
    },
    aggregation: {
      count: '件数',
      sum: '合計',
      average: '平均',
      maximum: '最大',
      minimum: '最小',
      median: '中央値',
      countUnique: 'ユニーク数',
      merge: 'マージ'
    },
    centroids: 'ポリゴンを重心点に変換',
    centroidsHelp:
      '各行のジオメトリの重心に点を作成します。結果は緯度と経度の列を含む新しいデータセットとして追加されます。',
    centroidsGeometryHelp:
      '変換する図形の列です。ポリゴンには面積重心を使用するため、凹んだ形状では外側になることがあります。有効なジオメトリがない行は座標が空のまま残ります。',
    suitability: '適合性分析',
    suitabilityHelp:
      '数値列の重み付きの組み合わせで行を順位付けします。結果はスコア列を含む新しいデータセットとして追加されます。可能な場合、新しいレイヤはその列で色分けされます。',
    suitabilityWeights: 'フィールドと重み',
    suitabilityWeightsHelp:
      'スコアに反映する数値列と、それぞれの重要度を選択します。選択した列のいずれかに値がない行のスコアは空白になります。',
    suitabilityStandardization: 'スコアのオプション',
    suitabilityStandardizationHelp:
      '標準化により、異なる尺度で測定された列を、組み合わせる前に比較可能な状態に揃えます。',
    weightStandardization: '重みの標準化',
    dataStandardization: 'データの標準化',
    scoreColumn: 'スコア列',
    weightStandardizationOption: {raw: '生の値', normalize: '正規化'},
    dataStandardizationOption: {raw: '生の値', range: '範囲', zScore: 'Zスコア'}
  },
  datasetInfo: {
    rowCount: '{rowCount}行',
    vectorTile: 'ベクタータイル',
    rasterTile: 'ラスタータイル',
    wmsTile: 'WMSタイル',
    arcgisImage: 'ArcGIS画像',
    tile3d: '3Dタイル',
    bitmap: 'ビットマップ画像',
    zarr: 'Zarr',
    remoteFile: '{rowCount}行（リモート）',
    refreshInterval: '更新',
    refreshCustomSeconds: '秒',
    refreshing: '更新中…',
    refreshingPercent: '更新中 {percent}%'
  },
  tooltip: {
    hideLayer: 'レイヤを非表示',
    showLayer: 'レイヤを表示',
    layerHiddenByGroup: '先にレイヤグループを表示してください',
    hideFeature: 'フィーチャを非表示',
    showFeature: 'フィーチャを表示',
    hide: '非表示にする',
    show: '表示する',
    removeLayer: 'レイヤを削除',
    duplicateLayer: 'レイヤを複製',
    zoomToLayer: 'レイヤにズーム',
    layerSettings: 'レイヤ設定',
    moreOptions: 'その他のオプション',
    createLayerGroup: 'レイヤグループを作成',
    removeLayerGroup: 'グループを削除',
    removeLayerGroupNamed: 'グループ「{name}」を削除',
    toggleLayerGroupVisibility: 'グループの表示/非表示を切り替え',
    showLayerGroupNamed: 'グループ「{name}」を表示',
    toggleLayerGroupContent: 'グループの内容を開閉',
    layerGroupContentNamed: 'グループ「{name}」内のレイヤを表示',
    interactionSettings: 'インタラクション設定',
    closePanel: 'このパネルを閉じる',
    floatingFilter: 'フローティングフィルターを切り替え',
    switchToDualView: 'デュアルビューに切り替え',
    selectSplitMode: 'マップ表示モードを選択',
    singleView: 'シングル',
    dualView: 'デュアル',
    swipeView: 'スワイプ',
    showLegend: '凡例を表示',
    showMapInfo: '地図情報を表示',
    hideMapInfo: '地図情報を最小化',
    disable3DMap: '3D地図を無効化',
    globeMap: '地球儀表示',
    disableGlobeMap: '地球儀表示を無効化',
    viewMode: '表示モード',
    top: '上面',
    DrawOnMap: '地図上に図形を描画',
    copyAllSketches: 'すべてのスケッチを GeoJSON としてクリップボードにコピー',
    convertToLayer: 'スケッチを GeoJSON レイヤに変換し、描画をクリア',
    selectLocale: '言語設定',
    switchToLightTheme: 'ライトテーマに切り替え',
    switchToDarkTheme: 'ダークテーマに切り替え',
    switchToSpaceTheme: 'スペーステーマに切り替え',
    enterFullscreen: '全画面表示にする',
    exitFullscreen: '全画面表示を終了',
    showAiAssistantPanel: 'AI アシスタントを表示',
    hideAiAssistantPanel: 'AI アシスタントを非表示',
    hideLayerPanel: 'レイヤパネルを非表示',
    showLayerPanel: 'レイヤパネルを表示',
    moveToTop: 'データレイヤの手前に移動',
    selectBaseMapStyle: 'ベースマップのスタイルを選択',
    delete: '削除',
    timePlayback: '時系列で再生',
    cloudStorage: 'クラウドストレージ',
    '3DMap': '3D地図',
    animationByWindow: '移動する時間枠',
    animationByIncremental: '累積する時間枠',
    animationByInterval: '間隔ごとに進む',
    movingWindow: '移動ウィンドウ',
    cumulativeWindow: '累積',
    singleInterval: '単一区間',
    loopPlayback: 'ループ再生',
    previousInterval: '前の区間',
    nextInterval: '次の区間',
    speed: '速度',
    play: '再生',
    pause: '一時停止',
    reset: 'リセット',
    export: 'エクスポート',
    videoExport: 'ビデオのエクスポート',
    settings: '設定',
    resetAfterError: 'エラー後にレイヤを有効にしてみる',
    removeBaseMapStyle: 'ベースマップスタイルを削除',
    timeFilterSync: '同期フィルターを追加',
    syncTimelineStart: '現在のフィルター期間の開始',
    syncTimelineEnd: '現在のフィルター期間の終了',
    showEffectPanel: 'エフェクトパネルを表示',
    hideEffectPanel: 'エフェクトパネルを非表示',
    showChartPanel: 'チャートを表示',
    hideChartPanel: 'チャートを非表示',
    showAnnotationPanel: 'アノテーションを表示',
    hideAnnotationPanel: 'アノテーションを非表示',
    removeAnnotation: 'アノテーションを削除',
    duplicateAnnotation: 'アノテーションを複製',
    hideAnnotation: 'アノテーションを非表示',
    showAnnotation: 'アノテーションを表示',
    annotationSettings: 'アノテーション設定',
    removeEffect: 'エフェクトを削除',
    disableEffect: 'エフェクトを無効化',
    effectSettings: 'エフェクト設定',
    chartSettings: 'チャート設定',
    removeChart: 'チャートを削除',
    pinChart: 'チャートをピン留め',
    unpinChart: 'チャートのピン留めを解除',
    showChartCaption: 'キャプションを表示',
    hideChartCaption: 'キャプションを非表示',
    editLayerJson: 'レイヤJSONを編集',
    editFilterJson: 'フィルターJSONを編集',
    editEffectJson: 'エフェクトJSONを編集',
    editViewportJson: 'ビューポートJSONを編集',
    editAnimationJson: 'アニメーションJSONを編集',
    editChartJson: 'チャートJSONを編集',
    timeLayerSync: 'レイヤタイムラインにリンク',
    timeLayerUnsync: 'レイヤタイムラインのリンクを解除'
  },
  toolbar: {
    exportImage: '画像を出力',
    exportData: 'データを出力',
    exportMap: '地図を出力',
    exportVideo: 'ビデオをエクスポート',
    shareMapURL: '地図のURLを共有',
    saveMap: '地図を保存',
    select: '選択',
    point: 'ポイント',
    line: 'ライン',
    polygon: 'ポリゴン',
    rectangle: '長方形',
    circle: '円',
    lasso: 'なげなわ',
    copyAll: 'すべてコピー',
    convertToLayer: 'レイヤに\n変換',
    hide: '非表示',
    show: '表示',
    ...LOCALES
  },
  editor: {
    filterLayer: 'レイヤをフィルター',
    filterLayerDisabled: 'ポリゴン以外のジオメトリはフィルタリングに使用できません',
    copyGeometry: 'ジオメトリをコピー',
    bandMeans: 'バンド平均',
    bandMeansOfLayer: '{layerName}のバンド平均',
    bandMeansCoverage: '図形内の読み込み済みピクセル{count, number}個の平均。',
    noBandMeans: '図形内に読み込み済みのラスターピクセルがありません。',
    extractData: 'データを抽出',
    extractFromLayer: '{layerName} レイヤから',
    editProperties: 'プロパティを編集',
    propertyName: 'プロパティ',
    propertyValue: '値',
    removeProperty: 'プロパティを削除',
    polygonFilter: 'ポリゴンフィルター',
    noLayersToFilter: 'フィルターするレイヤがありません',
    noLayersToExtract: '抽出できるレイヤがありません'
  },
  chartPanel: {
    add: '追加',
    addChart: 'チャートを追加',
    selectType: 'チャートの種類を選択',
    empty: 'チャートを追加して、現在の地図データを要約しましょう。',
    dataset: 'データセット',
    layer: 'レイヤ',
    field: 'フィールド',
    xAxis: 'X軸',
    yAxis: 'Y軸',
    value: '値',
    idField: 'フィーチャIDフィールド',
    aggregation: '集計',
    period: '期間',
    color: '色',
    colorBy: '色分けの基準',
    colors: '色',
    options: 'オプション',
    pinned: 'ピン留め済み',
    formatTicks: '目盛りの形式',
    applyFilters: '地図のフィルターを適用',
    crossFilter: '地図をクロスフィルター',
    configure: '設定'
  },
  exportVideoModal: {
    animation: 'アニメーション',
    settings: '設定'
  },
  modal: {
    title: {
      deleteDataset: 'データセットを削除',
      addDataToMap: '地図にデータを追加',
      replaceDataset: 'データセットを置換',
      exportImage: '画像を出力',
      exportData: 'データを出力',
      exportMap: '地図を出力',
      addCustomMapboxStyle: 'カスタムマップスタイルを追加',
      saveMap: '地図を保存',
      shareURL: 'URLを共有',
      exportVideo: 'ビデオをエクスポート'
    },
    button: {
      delete: '削除',
      download: 'ダウンロード',
      export: '出力',
      addStyle: 'スタイル追加',
      save: '保存',
      defaultCancel: 'キャンセル',
      defaultConfirm: '確認',
      replace: '置換'
    },
    exportFileName: {
      title: 'ファイル名',
      subtitle: 'ファイルの拡張子は自動的に追加されます。',
      placeholder: 'kepler.gl'
    },
    exportImage: {
      ratioTitle: '縦横比',
      ratioDescription: '用途に適した縦横比を選択します。',
      ratioOriginalScreen: '元のスクリーンサイズ',
      ratioCustom: 'カスタム',
      ratio4_3: '4:3',
      ratio16_9: '16:9',
      resolutionTitle: '解像度',
      resolutionDescription: '印刷には高解像度が適しています。',
      resolutionPlaceholder: '解像度を選択...',
      customWidth: '幅 (px)',
      customHeight: '高さ (px)',
      applyDimensions: 'プレビューを更新',
      customResolutionLimits:
        'ピクセル数を整数で入力してください（各辺1～{edge, number}、合計{pixels, number}まで）。',
      customDimensionMin: '1ピクセル以上を入力してください。',
      customDimensionMax: '{edge, number}ピクセル以下を入力してください。',
      customDimensionInteger: 'ピクセル数を整数で入力してください。',
      customDimensionArea:
        '合計{pixels, number}ピクセル以内に収まるように、幅または高さを小さくしてください。',
      optionsTitle: 'オプション',
      transparentBackground: '透明な背景',
      transparentBackgroundHelp: 'ベースマップを非表示',
      mapLegendTitle: '地図の凡例',
      mapLegendAdd: '地図に凡例を追加',
      chartsTitle: 'チャート',
      chartsAdd: '地図にチャートを追加',
      preparingPreview: '画像のプレビューを準備しています。完了するまでダウンロードできません。'
    },
    exportVideo: {
      animation: 'アニメーション',
      settings: '設定'
    },
    exportData: {
      datasetTitle: 'データセット',
      datasetSubtitle: 'エクスポートしたいデータセットを選択します',
      allDatasets: '全て',
      dataTypeTitle: 'データ形式',
      dataTypeSubtitle: 'エクスポートしたいデータ形式を選択します',
      filterDataTitle: 'データのフィルター',
      filterDataSubtitle:
        '元データ（フィルターなし）とフィルター済データのどちらをエクスポートするか選択します',
      filteredData: 'フィルター済データ',
      unfilteredData: 'フィルターなしのデータ',
      fileCount: '{fileCount}個のファイル',
      rowCount: '{rowCount}行',
      tiledDatasetWarning: '* タイルデータセットのデータエクスポートはサポートされていません'
    },
    dataTable: {
      addColumn: '列を追加',
      columnName: '列名',
      sqlExpression: 'SQL 式',
      sqlExpressionHelp: '行ごとに 1 つの値を返す DuckDB の SQL 式（例: price / area）',
      calculating: '計算中...',
      show: '表示',
      allData: 'すべてのデータ',
      filteredData: 'フィルター済データ',
      sortColumn: '{column}を並べ替え',
      formatColumn: '{column}の形式を設定',
      columnOptions: '{column}のオプション',
      sortedAscending: '昇順で並べ替え済み',
      sortedDescending: '降順で並べ替え済み',
      rowCount: '{rowCount, plural, other {#行}}'
    },
    deleteData: {
      warning: 'このデータセットを削除します。{length}個のレイヤに影響します。',
      syncedRangeReset:
        'このデータセットを削除すると、同期中の数値フィルターは残りのデータの全範囲にリセットされます。'
    },
    addStyle: {
      publishTitle:
        '2. ステップ1でMapboxのスタイルURLを指定した場合、Mapboxでスタイルを公開するか、アクセストークンを以下に入力します（オプション）',
      publishSubtitle1: '独自のスタイルを',
      publishSubtitle2: 'で作成し、',
      publishSubtitle3: '公開',
      publishSubtitle4: 'することができます',
      publishSubtitle5: '非公開のスタイルを使用するには、自身の',
      publishSubtitle6: 'アクセストークン',
      publishSubtitle7:
        'をここに入力します。*kepler.glはクライアント上で動作するため、データはご自身のブラウザに保持されます。',
      exampleToken: '例) pk.abcdefg.xxxxxx',
      pasteTitle: '1. スタイルのURLをペースト',
      pasteSubtitle0: 'スタイルのURLはMapboxの',
      pasteSubtitle1: '次の説明を参照：',
      pasteSubtitle2: 'スタイルURL',
      pasteSubtitle3: 'を指定するか、Mapbox GLの仕様に沿ったstyle.jsonのURLを指定します：',
      pasteSubtitle4: 'Mapbox GL スタイル仕様',
      namingTitle: '3. スタイルの名称を設定'
    },
    shareMap: {
      title: '地図を共有',
      shareUriTitle: '地図のURLを共有',
      shareUriSubtitle: '共有用に地図のURLを生成',
      cloudTitle: 'クラウドストレージ',
      cloudSubtitle: 'ログインして地図データを個人用クラウドストレージにアップロード',
      shareDisclaimer:
        'kepler.glは作成した地図をあなたのクラウドストレージに保存するため、そのURLを知っている人のみが地図やそのデータにアクセス可能です。' +
        'クラウドストレージのアカウントでいつでもデータファイルを編集/削除することができます。',
      gotoPage: 'Kepler.glの{currentProvider}ページに移動'
    },
    statusPanel: {
      mapUploading: '地図をアップロード中',
      error: 'エラー'
    },
    saveMap: {
      title: 'クラウドストレージ',
      subtitle: '地図を個人用クラウドストレージに保存するためにログインする'
    },
    providerSelect: {
      disclaimer:
        'ご自身のアカウントでログインします。マップは選択したプロバイダーの個人ストレージに保存され、Kepler.gl 上には保存されません。'
    },
    exportMap: {
      formatTitle: '地図の形式',
      formatSubtitle: '地図の出力形式を選択します',
      formatHelpLabel: 'HTML形式とJSON形式について',
      formatHtmlHelp: 'ブラウザで開ける、単体で動作するインタラクティブな地図です。',
      formatJsonHelp: 'kepler.glで再び開くことができる地図データと設定です。',
      destinationTitle: '出力先',
      localPMTilesNotice:
        'ローカルのPMTilesファイルはお使いのデバイスに残ります。出力した地図を開いた後、「データ追加」→「ファイルをロード」で元のファイル名のままファイルを追加し直してください。',
      mapDetailsTitle: '地図の詳細',
      nameTitle: '名称',
      descriptionTitle: '説明',
      appNameTitle: 'アプリケーション名',
      appNameColorTitle: 'アプリケーション名の色',
      appWebsiteTitle: 'ウェブサイト',
      appIconTitle: 'アイコンのURL',
      appIconHelpLabel: 'アイコンの要件',
      appIconHelp:
        'SVGやPNGなどの画像への、公開アクセス可能な直接のHTTP(S) URLを使用してください。アイコンは縦横比を保ったまま22 × 15 pxに収まるように表示されます。透明な背景を推奨します。空白のままにすると、デフォルトのkepler.glアイコンが使用されます。',
      brandingPreviewTitle: 'プレビュー',
      includeApiKeysTitle: 'レイヤのAPIキー',
      includeApiKeys: 'レイヤのAPIキーを含める',
      includeApiKeysHelpLabel: 'レイヤのAPIキーについて',
      includeApiKeysSubtitle:
        'チェックを外すと、レイヤに保存されたアクセストークンは出力ファイルから削除されます。',
      exposedKeys:
        '次の項目には、出力ファイルを持つ人なら誰でも読み取れるアクセスキーが含まれています：{names}',
      html: {
        selection: '地図をインタラクティブなHTMLファイルとして出力します。',
        localPMTilesEditMode:
          'HTML地図でアップロードを有効にするには、出力する前に「{mode}」を選択してください。',
        tokenTitle: 'Mapboxアクセストークン',
        tokenSubtitle: 'HTMLファイルで自分のMapboxアクセストークンを使用します (オプション)',
        tokenPlaceholder: '自分のMapboxアクセストークンをここに貼り付け',
        tokenMisuseWarning:
          '* 自分のトークンを使用しない場合は、デフォルトのトークンが悪用防止のために更新され、地図が表示されなくなる可能性があります。  ',
        tokenSecurityWarning:
          '* 警告：MapboxトークンはエクスポートされたHTMLファイルに埋め込まれます。このファイルにアクセスできる人は誰でもトークンを確認・使用できます。可能な場合はURL制限付きのスコープトークンを使用してください。',
        tokenSharedNotice:
          'この地図がMapboxを使用していて、自分のトークンを指定しない場合、共有トークンの変更時に地図が表示されなくなる可能性があります。',
        tokenEmbeddedNotice:
          'Mapboxトークンは、出力したHTMLを入手した人なら誰でも見ることができます。URL制限付きのスコープトークンを使用してください。',
        tokenDisclaimer: 'Mapboxのトークンは下記の方法に従って後から変更することも可能です：',
        tokenUpdate: 'トークンの更新方法を見る',
        modeTitle: '地図のモード',
        modeSubtitle1: '閲覧者ができる操作を選択します。',
        modeSubtitle2: '詳細',
        modeHelpLabel: '地図のモードについて',
        modeReadHelp:
          '編集用のコントロールを非表示にします。閲覧者は引き続き地図を操作して見ることができます。',
        modeEditHelp: '編集用のコントロールを表示し、閲覧者が地図を変更できるようにします。',
        modeDescription: 'ユーザーに地図の{mode}を許可',
        read: '閲覧のみ',
        edit: '閲覧と編集'
      },
      publish: {
        title: 'ウェブに公開',
        subtitle: '自分のアカウントに公開ページを作成します。',
        helpLabel: '公開について',
        howTitle: '仕組み',
        howHelp:
          'Hugging Faceなどのホスティングサービスにログインします。ページはブラウザからそのサービスの自分のアカウントに直接送信され、誰でも開けるようになります。kepler.glにはコピーが残りません。',
        whatTitle: '公開される内容',
        whatHelp:
          'HTML出力と同じインタラクティブなページです。フィルタで非表示の行を含む読み込み済みのすべてのデータと、レイヤ、地図の設定、名前、説明が含まれます。地図にリンクされたリモートファイルは、リンクとして公開されます。',
        keysTitle: 'アクセスキー',
        keysHelp:
          'ページには、入力した自分のMapboxトークン、カスタム地図スタイルのトークン、タイルセット・ファイル・地図スタイルのアドレスに含まれるキーも含まれます。「レイヤのAPIキーを含める」で制御できるのは、3Dタイル用に個別に入力したトークンのみです。',
        afterTitle: '公開後',
        afterHelp:
          '公開したページは、後からホスティングサービスのアカウントで確認できます（Hugging FaceではSpaces内）。地図への変更は、再度公開するまでページに反映されません。置換前のバージョンはページの履歴に残る場合があります。データを完全に削除するには、ホスティングサービスのアカウントからページを削除してください。',
        warning:
          '公開したページは誰でも開くことができ、出力に含まれるMapboxトークンやレイヤのAPIキーを含め、すべての地図データを読み取ることができます。',
        tokenRequired:
          'この地図はMapboxのベースマップを使用しています。公開するには、上の欄に自分のMapboxアクセストークンを入力してください。',
        exposedKeys: '次の項目には、公開されるアクセスキーが含まれています：{names}',
        publish: '公開',
        conflict:
          '同じ名前のページがすでにあります。置換するか、ファイル名を変更して別のページとして公開してください。',
        replace: 'ページを置換',
        published: '地図を公開しました',
        manage: 'ページを管理'
      },
      json: {
        configTitle: '地図の設定',
        configDisclaimer:
          '地図の設定はJsonファイルに含まれます。ご自身のアプリケーションでkepler.glを使用している場合、この設定をコピーして次に渡すことができます：',
        selection:
          '現在の地図データと設定を単一のjsonファイルに出力します。このファイルをkepler.glにアップロードすることで、同じ地図を後から開くことが可能になります。',
        disclaimer:
          '* 地図の設定は読み込まれたデータセットとセットになっています。‘dataId’によってレイヤ、フィルター、ツールチップは特定のデータセットに紐づけられます。 ' +
          'この設定をaddDataToMapに渡す際は、データセットIDがこの設定内のdataIdと一致するようにしてください。'
      }
    },
    loadingDialog: {
      loading: 'ロード中...'
    },
    replaceDataset: {
      removeOriginal: '{datasetName}を削除',
      removeOriginalHint:
        'レイヤとフィルターは新しいデータセットに移行します。元のデータセットは地図から削除されます。'
    },
    loadData: {
      upload: 'ファイルをロード',
      tileset: 'タイルセット',
      pasteData: '貼り付け',
      pasteLabel: 'データを貼り付け',
      pasteHelp:
        '対応形式：<strong>GeoJSON</strong>、ヘッダー付きの<strong>CSV</strong>、カンマまたは空白で区切られた<strong>H3セルID</strong>。',
      pasteHelpWithoutH3:
        '対応形式：<strong>GeoJSON</strong>、ヘッダー付きの<strong>CSV</strong>。',
      pasteCsvLabel: '貼り付けたCSV',
      pasteGeojsonLabel: '貼り付けたGeoJSON',
      pasteInvalidCsv: '列ヘッダーと1行以上のデータを含むCSVを入力してください。',
      pasteInvalidGeojson: '1つ以上のジオメトリを含む有効なGeoJSONを入力してください。',
      pasteH3Unavailable: 'このアプリではH3セルIDのリストは有効になっていません。',
      h3Label: 'H3セルID',
      h3Invalid: '{count, plural, other {無効なH3セルID#個}}: {examples}',
      pasteTooLong: '一度に貼り付けられるのは{limit, number}文字までです。',
      storageShort: 'ストレージから',
      storage: 'ストレージからロード',
      autoCreateLayers: 'レイヤを自動作成',
      autoCreateLayersInfo:
        'ファイルの列名が特定の命名規則に従っている場合、kepler.glはレイヤを自動検出します。',
      processingLayers: 'レイヤ用のデータを処理中',
      readyToAdd: '追加できます',
      copyError: 'エラーをコピー',
      copied: 'コピーしました'
    },
    tripInfo: {
      title: 'GeoJsonからトリップを作成',
      description1:
        '経路をアニメーション化するには、GeoJSONデータのフィーチャのジオメトリに `LineString` が含まれ、LineStringの座標が次の形式の4つの要素を持つ必要があります\n```json\n[longitude, latitude, altitude, timestamp]\n```\n4番目の要素はタイムスタンプです。有効なタイムスタンプ形式は、`1564184363` のような秒単位のunix時間、または `1564184363000` のようなミリ秒単位のunix時間です。',
      example: 'GeoJSONの例',
      exampleTable: 'CSVの例',
      titleTable: 'ポイントリストからトリップを作成',
      descriptionTable1:
        'トリップは緯度と経度のポイントリストを結合し、タイムスタンプで並べ替え、一意のIDでグループ化して作成できます。'
    },
    iconInfo: {
      title: 'アイコンの描画方法',
      description1:
        'CSVファイルに列を作成し、描画したいアイコンの名称を記載します。アイコンの描画が不要な点があれば、セルを空白にすることも可能です。列名が',
      code: 'icon',
      description2: 'の場合、kepler.glは自動的にアイコンレイヤを作成します。',
      example: '例:',
      icons: 'アイコン一覧'
    },
    polygonInfo: {
      title: 'GeoJSONフィーチャからポリゴンレイヤを作成',
      titleTable: 'ポイントからパスを作成',
      description:
        'ポリゴンは以下から作成できます\n__1. GeoJSONのFeatureCollection__\n__2. ジオメトリ列を含むCSV__\n\n### 1. GeoJSONファイルからポリゴンを作成\n\nFeatureCollectionを含むGeoJSONファイルをアップロードすると、ポリゴンレイヤが自動的に作成されます\n\nGeoJSONの例\n```json\n{\n  "type": "FeatureCollection",\n  "features": [{\n      "type": "Feature",\n      "geometry": {\n          "type": "Point",\n          "coordinates": [102.0, 0.5]\n      },\n      "properties": {\n          "prop0": "value0"\n      }\n  }, {\n      "type": "Feature",\n      "geometry": {\n          "type": "LineString",\n          "coordinates": [\n              [102.0, 0.0],\n              [103.0, 1.0],\n              [104.0, 0.0],\n              [105.0, 1.0]\n          ]\n      },\n      "properties": {\n        "prop0": "value0"\n      }\n  }]\n}\n```\n\n### 2. CSVテーブルのジオメトリ列からポリゴンを作成\nジオメトリ（Polygon、Point、LineStringなど）は、`GeoJSON`または`WKT`形式の文字列としてCSVに埋め込むことができます。\n\n#### 2.1 `GeoJSON`文字列\n`GeoJSON`文字列を含むdata.csvの例\n```txt\nid,_geojson\n1,"{""type"":""Polygon"",""coordinates"":[[[-74.158491,40.835947],[-74.157914,40.83902]]]}"\n```\n\n#### 2.2 `WKT`文字列\n`WKT`文字列を含むdata.csvの例\n[The Well-Known Text (WKT)](https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format) によるジオメトリ値の表現は、ジオメトリデータをASCII形式で交換するために設計されています。\n\nWKTを含むdata.csvの例\n```txt\nid,_geojson\n1,"POLYGON((0 0,10 0,10 10,0 10,0 0),(5 5,7 5,7 7,5 7, 5 5))"\n```\n',
      descriptionTable: `パスは緯度と経度のポイントリストを結合し、インデックスフィールド（例：タイムスタンプ）で並べ替え、一意のIDでグループ化して作成できます。

  ### レイヤ列：
  - **id**: - *必須*&nbsp;- \`id\` 列はポイントのグループ化に使用されます。同じidを持つポイントは1つのパスに結合されます。
  - **lat**: - *必須*&nbsp;- ポイントの緯度
  - **lon**: - *必須*&nbsp;- ポイントの経度
  - **alt**: - *任意*&nbsp;- ポイントの高度
  - **sort by**: - *任意*&nbsp;- \`sort by\` 列はポイントの並べ替えに使用されます。指定しない場合、ポイントは行インデックス順に並べ替えられます。
`,
      exampleTable: 'CSVの例'
    },
    storageMapViewer: {
      lastModified: '最終編集：{lastUpdated} 前',
      back: '戻る'
    },
    overwriteMap: {
      title: '地図を保存中...',
      alreadyExists: '既に{mapSaved}に存在します。上書きしますか？'
    },
    loadStorageMap: {
      back: '戻る',
      goToPage: 'Kepler.glの{displayName}ページに移動',
      storageMaps: 'ストレージ / 地図',
      noSavedMaps: '保存済の地図はまだありません',
      searchMaps: '保存済の地図をタイトルで検索',
      noMatchingMaps: '検索に一致する保存済の地図はありません',
      foursquareStorageMessage:
        'Kepler.gl > 保存 > Foursquareストレージ オプションで保存されたマップのみがここに表示されます'
    }
  },
  header: {
    visibleLayers: '表示中のレイヤ',
    layerLegend: '凡例',
    annotations: 'アノテーション',
    charts: 'チャート'
  },
  interactions: {
    tooltip: 'ツールチップ',
    brush: 'ブラシ',
    coordinate: '座標',
    annotation: 'アノテーション',
    addAnnotation: 'アノテーションを追加',
    measureDistance: '距離を測定',
    showAnnotations: 'アノテーションを表示',
    hideAnnotations: 'アノテーションを非表示',
    copyCoordinate: '座標をコピー',
    coordinateCopied: 'コピーしました',
    locationInfo: '位置情報',
    locationInfoLoading: '位置情報を検索中…',
    locationInfoEmpty: '位置情報が見つかりません',
    locationInfoError: '検索に失敗しました。もう一度お試しください',
    copyLocation: '位置情報をコピー',
    geocoder: 'ジオコーダー',
    mapInfo: '地図情報',
    additionalAttributions: '追加の帰属表示',
    attributionLabel: 'クレジットのラベル',
    attributionDetails: 'URLまたは補足情報（任意）',
    addAttribution: '帰属表示を追加',
    editAttribution: '{title}を編集',
    removeAttribution: '{title}を削除',
    mapInfoHint: '名称と説明は、地図の右側のカードに表示されます。',
    mapInfoName: '名称',
    mapInfoDescription: '説明',
    mapInfoDescriptionHelp: '[ラベル](https://example.com)の形式でリンクを追加できます。',
    legend: '凡例',
    legendHint: '凡例に表示するレイヤを選びます。マップ上のレイヤはそのままです。',
    legendEmpty: 'レイヤを追加すると、凡例に表示する項目を選べます。',
    legendHiddenByGroup: 'グループが凡例から除外されているため非表示です',
    legendHighlightRanges: '選択した範囲をハイライト',
    legendFadeOtherLayers: '他のレイヤもフェード',
    legendHideInvisible: '非表示のレイヤを凡例に表示しない',
    legendAllLayers: 'すべてのレイヤ',
    fadeOnZoom: 'ズームでフェード',
    fadeOnZoomHint: 'レイヤとアノテーションをフェードさせるズーム範囲を設定します。',
    fadeOnZoomAdd: 'コントローラーを追加',
    fadeOnZoomLayers: 'レイヤとアノテーション',
    fadeOnZoomAppear: '出現',
    fadeOnZoomFullStart: '完全表示の開始',
    fadeOnZoomFullEnd: '完全表示の終了',
    fadeOnZoomDisappear: '消失',
    fadeOnZoomDelete: 'コントローラーを削除'
  },
  camera: {
    enableBookmarks: 'ブックマークを有効にする',
    copyCoordinates: '座標をコピー',
    copiedCoordinates: '座標をコピーしました',
    copyFailed: '座標をコピーできませんでした',
    animation: 'カメラアニメーション',
    animationAndBookmarks: 'アニメーションとブックマーク',
    animationHint: '保存したビューの間で地図をアニメーション表示します。',
    enableAnimation: 'カメラアニメーションを有効にする',
    stop: '停止地点',
    stopName: '停止地点の名称',
    stopTrack: 'アニメーションの停止地点',
    holdSegment: '滞在',
    travelSegment: '移動',
    pickCurrentLocation: '現在の位置を選択',
    currentView: '現在のビュー',
    addStop: '停止地点を追加',
    endOfTour: 'ツアーの終わり',
    hold: '滞在 (秒)',
    travel: '次への移動 (秒)',
    travelToFirst: '最初への移動 (秒)',
    loop: '最初の停止地点に戻ってループ',
    duplicate: '複製',
    goToStop: '停止地点へ移動',
    scrub: 'カメラツアーの時間',
    elapsed: '経過時間',
    duration: 'ツアーの長さ',
    pause: '一時停止',
    play: '再生',
    restart: '最初から再生',
    bookmarks: 'ブックマーク',
    bookmark: 'ブックマーク',
    bookmarkName: 'ブックマークの名称',
    reorderBookmark: 'ブックマークを並べ替え',
    captureBookmark: 'ブックマークを追加',
    bookmarksHint: '後で再表示できるようにビューを保存します。',
    singleMap: 'カメラビューを編集するには、単一の2Dまたは3D地図を使用してください。',
    goTo: 'ここへ移動',
    updateView: 'ビューを更新',
    up: '上へ',
    down: '下へ',
    delete: '削除'
  },
  layerBlending: {
    title: 'レイヤのブレンド',
    additive: '加算',
    normal: '通常',
    subtractive: '減算'
  },
  overlayBlending: {
    title: 'マップオーバーレイブレンド',
    description: 'レイヤとベースマップをブレンドして両方を表示します。',
    screen: 'ダークベースマップ',
    normal: '通常',
    darken: 'ライトベースマップ'
  },
  columns: {
    title: '列',
    lat: '緯度',
    lng: '経度',
    altitude: '高度',
    alt: '高度',
    id: 'id',
    timestamp: '時間',
    icon: 'アイコン',
    angle: '角度 (度)',
    geojson: 'geojson',
    geoarrow: 'geoarrow',
    geoarrow0: 'geoarrow 始点',
    geoarrow1: 'geoarrow 終点',
    token: 'トークン',
    sortBy: '並べ替え',
    neighbors: '隣接',
    arc: {
      lat0: '始点の緯度または六角形ID',
      lng0: '始点の経度または六角形ID',
      lat1: '終点の緯度または六角形ID',
      lng1: '終点の経度または六角形ID'
    },
    line: {
      alt0: '始点の高度',
      alt1: '終点の高度'
    },
    grid: {
      worldUnitSize: 'グリッドサイズ (km)'
    },
    hexagon: {
      worldUnitSize: '六角形の半径 (km)'
    },
    contour: {lat: '緯度', lng: '経度', value: '値', weight: '重み', density: '点の数'},
    hex_id: '六角形ID',
    flowField: {u: 'U (東向き)', v: 'V (北向き)', speed: '速度', direction: '方向 (流れの起点側)'},
    flow: {
      source: {
        lat: '始点の緯度',
        lng: '始点の経度',
        name: '始点の名称',
        h3: '始点の H3'
      },
      target: {
        lat: '終点の緯度',
        lng: '終点の経度',
        name: '終点の名称',
        h3: '終点の H3'
      },
      count: '件数'
    }
  },
  color: {
    customPalette: 'カスタムパレット',
    hexColors: '16進数カラー',
    hexColorsInvalid: '6桁の16進数カラーをカンマまたはスペースで区切って入力してください。',
    hexColorsCount: '2～{max}色を入力してください。',
    hexColorsMatch: '既存の色の区分に合わせて{count}色を入力してください。',
    hexColorsLabelConflict:
      '凡例にカスタムラベルがある区分は残し、それぞれ異なる色を使用してください。',
    steps: '段階数',
    type: 'タイプ',
    reversed: '反転',
    colorBlindSafe: '色覚多様性に対応',
    disableStepReason:
      'カスタムカラーブレークでは段階数を変更できません。段階を編集するにはカスタムパレットを使用してください',
    preset: 'プリセットカラー',
    picker: 'カラーピッカー'
  },
  scale: {
    colorScale: 'カラースケール',
    sizeScale: 'サイズのスケール',
    strokeScale: '線のスケール',
    strokeColorScale: '線の色のスケール',
    fillPatternScale: 'パターンのスケール',
    scale: 'スケール'
  },
  fileUploader: {
    message: 'ここにファイルをドロップ（複数可）',
    chromeMessage:
      '*ファイルはブラウザ内で解析されます。大きなファイルはメモリ不足になることがあります。非常に大きなデータセットにはタイルセットを使用してください。',
    disclaimer:
      '*kepler.glはクライアント上で動作します。データは自身の機器・ブラウザにのみ保持されます。' +
      '情報や地図データは、いかなるサーバーにも送信されません。',
    configUploadMessage:
      '対応ファイルまたは保存済地図の**Json**をアップロードします。詳細は以下を参照してください：[**対応ファイル形式**]',
    replaceUploadMessage:
      '対応ファイルをアップロードします。詳細は以下を参照してください：[**対応ファイル形式**]',
    browseFiles: 'デバイスのファイルを選択',
    uploading: 'アップロード中',
    downloading: 'ダウンロード中',
    fileNotSupported: '{errorFiles} はサポートされていないファイルです。',
    or: 'または',
    dropMessage: 'ここにファイルをドロップ（複数可）、{browse}、または',
    toAdd: '地図に追加するファイル',
    includeDataset: '{name}を含める',
    largeDataset: '大容量',
    largeDatasetWarning:
      'このデータセットは大容量です。メモリ不足になったり、レイヤの作成に時間がかかったり、描画が遅くなったりする可能性があります。',
    columnTypes: '列の型',
    changeColumnTypes: '{name} の列の型を変更',
    applyColumnTypes: '適用',
    unconvertedValues: '{count, plural, other {# 個の値が列の型に合わないため、空になります}}',
    readyToAdd: '{size} - ファイルを地図に追加できます',
    readyToAddNoSize: 'ファイルを地図に追加できます',
    loadingProgress: 'ロード中 ({loaded} / {total})',
    loading: 'ロード中...',
    unableToLoad: 'ファイルをロードできません',
    unsupported: 'サポートされていないファイルの種類または形式です',
    addImageSeparately: '画像をビットマップとして追加するには、1つずつドロップしてください',
    addFilesBeforeImage: '先に他のファイルを追加してから、この画像を単独でドロップしてください',
    urlPlaceholder: 'データセットの URL を入力',
    fetch: '取得',
    addUrl: '追加',
    format: '形式',
    formatAuto: '自動',
    cors: 'URL は [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS) を許可する必要があります。'
  },
  geocoder: {
    title: '住所または座標を入力（例： 37.79,-122.40）',
    limitSearch: '検索を表示範囲に限定',
    showLocationInfo: '地図メニューに位置情報を表示',
    pinColor: 'ピンの色',
    focusMode: '検索結果の表示方法',
    focusModes: {fitBounds: '結果の範囲に合わせる', centerPin: 'ピンを中央に表示'}
  },
  fieldSelector: {
    reorderField: '{field}を並べ替え',
    clearAll: '全て解除',
    formatting: '値の形式'
  },
  compare: {
    modeLabel: '比較モード',
    typeLabel: '比較方式',
    types: {
      absolute: '絶対',
      relative: '相対'
    }
  },
  mapAttribution: {sourceCredits: 'データソースのクレジット'},
  mapPopover: {
    primary: 'プライマリ',
    editValues: '値を編集',
    invalidValue: '有効な値を入力してください（{type}）',
    bandValues: 'バンド値',
    rgbaChannels: 'RGBAチャンネル',
    reportedValues: '報告値',
    variableOverTime: '{variable}の時間変化',
    loadingSeries: '時系列をロード中…',
    partialSeries:
      '現在時刻の前後、{total, number}個中{count, number}個の時間ステップを表示しています。',
    emptySeries: 'この位置にはデータがありません。',
    failedSeries: '時系列をロードできませんでした。',
    variableByDimension: '{dimension}別の{variable}',
    partialProfile:
      '現在のレベルの前後、{total, number}個中{count, number}個のレベルを表示しています。',
    loadingProfile: 'プロファイルをロード中…',
    failedProfile: 'プロファイルをロードできませんでした。'
  },
  density: '密度',
  'Bug Report': 'バグを報告',
  'User Guide': 'ユーザーガイド',
  Save: '保存',
  Share: '共有',
  flow: {
    tooltip: {
      location: {
        name: '名称',
        incomingCount: '流入',
        outgoingCount: '流出',
        internalCount: '内部'
      },
      flow: {
        sourceName: '出発地',
        targetName: '目的地',
        count: '件数'
      }
    }
  },
  jsonEditor: {
    apply: '適用',
    format: '整形',
    reset: 'リセット',
    configApplied: '設定を適用しました',
    applyFailed: '設定を適用できませんでした',
    textarea: 'JSON設定'
  },
  tilesetSetup: {
    header: 'ベクタータイルの設定',
    rasterTileHeader: 'ラスタータイルの設定',
    addTilesetText: 'タイルセットを追加'
  },
  mapLegend: {
    min: '最小',
    max: '最大',
    layers: {
      contour: {levels: '等値線のレベル'},
      line: {
        singleColor: {
          sourceColor: '始点',
          targetColor: '終点'
        }
      },
      arc: {
        singleColor: {
          sourceColor: '始点',
          targetColor: '終点'
        }
      },
      default: {
        singleColor: {
          color: '塗りつぶしの色',
          strokeColor: '輪郭線'
        }
      }
    }
  }
};
