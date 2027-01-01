// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    model: 'model',
    intensity: 'intensitat',
    weight: 'pes',
    label: 'etiqueta',
    fillColor: 'color de farciment',
    color: 'color',
    coverage: 'cobertura',
    strokeColor: 'color de traç',
    radius: 'radi',
    outline: 'contorn',
    stroke: 'traç',
    density: 'densitat',
    height: 'alçada',
    elevationOffset: "desplaçament d'elevació",
    fillPattern: 'trama',
    sum: 'suma',
    pointCount: 'Recompte de Punts'
  },
  placeholder: {
    search: 'Cerca',
    selectField: 'Selecciona un camp',
    yAxis: 'Eix Y',
    selectType: 'Selecciona un Tipus',
    selectValue: 'Selecciona un Valor',
    enterValue: 'Introdueix un valor',
    empty: 'buit',
    selectLayer: 'Selecciona una capa',
    endTimeField: 'Selecciona hora de fi'
  },
  misc: {
    by: '',
    valuesIn: 'Valors en',
    valueEquals: 'Valor igual a',
    dataSource: 'Font de dades',
    brushRadius: 'Radi del pinzell (km)',
    showBrush: 'Mostra el pinzell',
    brushArcLineEndpoints: 'Extrems dels arcs i les línies',
    brushEndpoints: {source_target: 'Tots dos', source: 'Inici', target: 'Fi'},
    empty: ' '
  },
  mapLayers: {
    title: 'Capes del mapa',
    label: 'Etiqueta',
    road: 'Carretera',
    border: 'Frontera',
    building: 'Edifici',
    water: 'Aigua',
    land: 'Terra',
    '3dBuilding': 'Edifici 3D',
    background: 'Fons',
    atmosphere: 'Atmosfera',
    hugeHalo: 'Halo gegant',
    hugeHaloRadius: 'Radi de l’halo',
    hugeHaloOpacity: 'Opacitat de l’halo',
    basemap: 'Mapa base',
    adminBorders: 'Límits administratius',
    terminator: 'Dia/nit',
    sunAzimuth: 'Azimut del sol',
    surface: 'Superfície del globus',
    stars: 'Estrelles'
  },
  panel: {
    text: {
      label: 'Etiquetes',
      labelWithId: 'Etiqueta {labelId}',
      fontSize: 'Mida de la font',
      angleField: 'Camp de rotació (graus)',
      fontWeight: 'Pes de la font',
      fontColor: 'Color de la font',
      backgroundColor: 'Color de fons',
      textAnchor: 'Àncora del text',
      alignment: 'Alineació',
      position: {
        label: 'Posició',
        aboveLeft: 'A dalt a l’esquerra',
        above: 'A dalt',
        aboveRight: 'A dalt a la dreta',
        left: 'A l’esquerra',
        center: 'Al centre',
        right: 'A la dreta',
        belowLeft: 'A baix a l’esquerra',
        below: 'A baix',
        belowRight: 'A baix a la dreta'
      },
      addMoreLabel: 'Afegeix una etiqueta',
      showSettings: 'Mostra la configuració de les etiquetes',
      hideSettings: 'Amaga la configuració de les etiquetes',
      removeLabel: 'Elimina l’etiqueta del camp {field}',
      changeField: 'Canvia el camp {field}',
      font: 'Tipus de lletra',
      outlineWidth: 'Amplada del contorn',
      outlineColor: 'Color del contorn',
      collisionEnabled: 'Amaga les etiquetes superposades'
    }
  },
  sidebar: {
    togglePanel: 'Panell lateral',
    panels: {
      layer: 'Capes',
      filter: 'Filtres',
      interaction: 'Interaccions',
      basemap: 'Mapa base',
      annotation: 'Anotacions'
    },
    panelViewToggle: {
      list: 'Visualitza Llista',
      byDataset: 'Visualitza per Conjunt de dades'
    }
  },
  layer: {
    showTilesetBounds: 'Mostra els límits del conjunt de mosaics',
    tilesetExtent: 'Extensió del conjunt de mosaics',
    debug: 'Depuració',
    tilesetBoundsDescription:
      'Només l’extensió de les metadades. Els mosaics poden ser buits dins d’aquests límits o en alguns nivells de zoom; els filtres no canvien aquest contorn.',
    pmtilesBoundsDescription:
      'Gris: límits de les metadades. Blau: cobertura de mosaics indexats, que s’esvaeix en apropar el zoom. La cobertura pot ser incompleta; el contingut dels mosaics no es comprova.',
    tilesetZoomRange: 'Nivells de zoom de l’arxiu: {min}–{max}',
    tilesetBoundsUnavailable: 'Les metadades d’aquest conjunt de mosaics no inclouen els límits.',
    required: 'Requerit*',
    columnModesSeparator: 'O',
    radius: 'Radi',
    color: 'Color',
    fillColor: 'Color de farciment',
    outline: 'Contorn',
    weight: 'Pes',
    propertyBasedOn: '{property} basada en',
    coverage: 'Cobertura',
    stroke: 'Traç',
    strokeWidth: 'Amplada de traç',
    hoverOutlineWidth: 'Amplada del contorn en passar-hi el cursor',
    strokeColor: 'Color de traç',
    polygonOutlineElevationOffsetHint:
      'Els contorns dels polígons s’amaguen mentre hi ha un desplaçament d’elevació definit.',
    polygonOutlineHeightHint:
      'Els contorns dels polígons s’amaguen mentre l’alçada està activada. Utilitza «Mostra la malla de filferro» per ressaltar el contorn dels polígons extrudits.',
    basic: 'Bàsic',
    tooltipFields: 'Camps del suggeriment',
    customTooltipFields: 'Utilitza camps específics de la capa',
    trailLength: 'Longitud del rastre',
    trailLengthDescription: 'Nombre de segons fins que el recorregut desapareix del tot',
    newLayer: 'nova capa',
    elevationByDescription: "Si està desactivat, l'alçada es basa en el recompte de punts",
    colorByDescription: 'Si està desactivat, el color es basa en el recompte de punts',
    aggregateBy: '{field} agregat per',
    '3DModel': 'Model 3D',
    '3DModelURL': 'URL del model 3D personalitzat',
    '3DModelURLDescription': 'URL d’un fitxer .glb o .glTF amb el model 3D.',
    '3DModelSourceModel': 'Model',
    '3DModelSourceUrl': 'URL',
    '3DModelSourceFile': 'Fitxer local',
    '3DModelFile': 'Tria un fitxer',
    '3DModelOptions': 'Opcions del model 3D',
    '3DModelByValueDescription':
      'Cada valor utilitza el model que anomena (un model de la galeria o un URL http(s)) o l’assignat a sota. La resta de valors utilitzen el model de dalt.',
    '3DModelByValueLimit':
      'El camp demana {count} models. Es mostren els {limit} més utilitzats; la resta de punts utilitzen el model de dalt.',
    '3DModelByValueAdd': 'Afegeix un model',
    '3DModelByValueRemove': 'Elimina el model',
    '3DModelByValueScale': 'Multiplicador de la mida del model',
    service: 'Servei',
    layer: 'Capa',
    appearance: 'Aparença',
    apiKey: 'Token d’accés',
    apiKeyPlaceholder: 'Introdueix un token d’accés nou',
    apiKeyHint:
      'El token actual està ocult. Introdueix un token nou i prem Retorn per tornar a carregar aquesta capa.',
    tile3dTokenError:
      'No s’han pogut carregar els mosaics 3D. Pot ser que el token d’accés falti, no sigui vàlid o hagi caducat. Actualitza’l a la configuració de la capa.',
    tile3dTokenErrorField:
      'No s’han pogut carregar els mosaics 3D. Pot ser que el token d’accés falti, no sigui vàlid o hagi caducat. Introdueix un token d’accés nou a continuació.',
    tile3dLoadError:
      'No s’han pogut carregar els mosaics 3D. Comprova l’URL del conjunt de mosaics i torna-ho a provar.',
    bounds: 'Límits',
    variable: 'Variable',
    dimensions: 'Dimensions',
    imageSource: 'Origen de la imatge',
    alignment: 'Alineació',
    placement: 'Col·locació',
    uniqueIdField: 'Camp ID únic',
    hideNulls: 'Amaga els valors nuls',
    hideNullsDescription:
      "Quan està activat, les entitats sense valor de color de farciment s'amaguen. Quan està desactivat, es mostren en gris.",
    type: {
      point: 'punt',
      arc: 'arc',
      line: 'línia',
      grid: 'malla',
      hexbin: 'agrupació hexagonal',
      polygon: 'polígon',
      geojson: 'geojson',
      cluster: 'clúster',
      donut: 'Anell',
      icon: 'icona',
      heatmap: 'mapa de calor',
      contour: 'isolínies',
      voronoi: 'Mosaic de Voronoi',
      hexagon: 'hexàgon',
      hexagonid: 'H3',
      trip: 'viatge',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'camp de flux',
      emitter: 'emissor de partícules',
      '3d': '3D',
      flow: 'flux',
      vectortile: 'mosaic vectorial',
      rastertile: 'mosaic ràster',
      wms: 'WMS',
      arcgisimage: 'Imatge ArcGIS',
      tile3d: 'mosaic 3D',
      bitmap: 'mapa de bits',
      zarr: 'Zarr'
    },
    wms: {
      hover: 'Valor:'
    },
    layerUpdateError:
      "S'ha produït un error durant l'actualització de la capa: {errorMessage}. Assegureu-vos que el format de les dades d’entrada sigui vàlid.",
    interaction: 'Interacció',
    heatmap: 'Mapa de calor',
    aggregation: 'Agregació'
  },
  layerVisConfigs: {
    dashedLines: 'Traços discontinus',
    dashLength: 'Longitud del guió',
    dashLengthDescription:
      'Longitud de cada guió, com a múltiple de la meitat de l’amplada de traç.',
    gapLength: 'Longitud de l’espai',
    gapLengthDescription: 'Espai entre guions, com a múltiple de la meitat de l’amplada de traç.',
    fillPattern: 'Trama de farciment',
    fillPatternSpacing: 'Espaiat de la trama',
    fillPatternSpacingDescription: 'Espai entre les línies o els punts de la trama, en píxels.',
    fillPatternThickness: 'Gruix de la trama',
    fillPatternThicknessDescription:
      'Amplada de les línies o diàmetre dels punts de la trama, en píxels.',
    fillPatternAngle: 'Rotació de la trama',
    fillPatternBackground: 'Farciment darrere la trama',
    fillPatternRange: 'Trames',
    modelRange: 'Models',
    fillPatternOtherValues: 'Altres valors',
    fillPatternAdd: 'Afegeix una trama',
    fillPatternRemove: 'Elimina la trama',
    fillPatternTypes: {
      solid: 'Llisa',
      diagonal: 'Línies diagonals (/)',
      backDiagonal: 'Línies diagonals (\\)',
      crossHatch: 'Diagonals encreuades',
      horizontal: 'Línies horitzontals',
      vertical: 'Línies verticals',
      grid: 'Quadrícula',
      dots: 'Punts'
    },
    donut: {
      composition: 'Composició',
      description:
        'Tria entre 1 i 6 camps numèrics no negatius que representin parts comparables d’un tot. Un sol camp omple l’anell amb el seu color; diversos camps mostren la proporció de cadascun respecte al total. Els valors que falten compten com a zero. Els valors no vàlids s’ignoren i se’n mostra el recompte al suggeriment. Els totals iguals a zero s’amaguen.',
      addField: 'Afegeix un camp numèric',
      missingFields:
        'Un dels camps seleccionats falta o ja no és numèric. Tria un camp de substitució.',
      color: 'Color de {field}',
      label: 'Etiqueta de {field}',
      remove: 'Elimina {field}',
      showTotal: 'Mostra el total al centre',
      total: 'Total dels camps seleccionats',
      pointCount: 'Punts',
      cluster: 'Clúster',
      aggregationDescription:
        'Combina els punts propers en allunyar el zoom. Els camps seleccionats se sumen abans de calcular les proporcions. Els filtres s’apliquen abans d’agrupar. Els valors que falten compten com a zero. Els valors no vàlids s’ignoren a cada camp i se’n mostra el recompte al suggeriment. Els grups amb un total de zero s’amaguen.',
      empty: 'El total és zero; no hi ha cap composició per mostrar.',
      missing:
        'Un dels camps seleccionats no està disponible; no es poden calcular les proporcions ni el total.',
      ignoredValues:
        '{count, plural, one {S’ha ignorat # valor no vàlid.} other {S’han ignorat # valors no vàlids.}}',
      invalid:
        'Els valors superen l’interval numèric admès; les proporcions i el total no estan disponibles.'
    },
    voronoi: {
      bounds: 'Límits de les cel·les',
      boundsPadding: 'Marge dels límits (%)',
      boundsPaddingDescription:
        'Amplia els límits del conjunt de dades per cada costat. Les cel·les representen els punts més propers en la projecció del mapa, no àrees d’influència segons el temps de viatge.'
    },
    angle: 'Angle',
    strokeWidth: 'Amplada del traç (píxels)',
    strokeWidthRange: "Rang d'amplada del traç",
    radius: 'Radi',
    enterCustomValue: 'Introdueix un valor personalitzat',
    useSlider: 'Utilitza el control lliscant',
    sliderAction: '{action}: {setting}',
    fixedRadius: 'Radi fix en metres',
    fixedRadiusDescription: 'Converteix el radi en radi absolut en metres, p. ex. 5 a 5 metres',
    radiusRange: 'Rang de radi',
    clusterRadius: 'Radi del clúster en píxels',
    clusterRadiusInMeters: 'Utilitza metres',
    clusterRadiusInMetersDescription:
      'Agrupa els punts per distància sobre el terreny, independentment del zoom. Els valors del radi en píxels i en metres es desen per separat.',
    clusterRadiusMeters: 'Radi del clúster en metres',
    radiusRangePixels: 'Rang del radi en píxels',
    minClusterSize: 'Mínim de punts per clúster',
    minClusterSizeDescription:
      'Amaga els clústers amb menys punts que aquest valor, p. ex. 2 elimina els d’un sol punt',
    billboard: 'Mode de cartell',
    billboardDescription: 'Orienta la geometria cap a la càmera',
    fadeTrail: 'Esvaeix el rastre',
    useShortestPath: 'Utilitza el camí més curt',
    useShortestPathDescription:
      'Utilitza l’interval de longitud més curt entre punts consecutius del viatge.',
    opacity: 'Opacitat',
    imageUrl: 'URL de la imatge',
    showBounds: 'Mostra els límits',
    editBounds: 'Mou / redimensiona la imatge',
    alignMode: 'Alinea amb el mapa',
    bitmapRotation: 'Rotació',
    editWarp: 'Edita la quadrícula de deformació',
    bitmapWarpHelp:
      'Arrossega un punt de la quadrícula per fer-lo coincidir amb un punt de referència. Arrossega el control blau de sobre la quadrícula per girar la imatge.',
    refineBitmapGrid: 'Refina a 5 × 5',
    resetBitmapGrid: 'Restableix la deformació',
    bitmapEditMode: 'Edita al mapa',
    bitmapEditOff: 'Desactivat',
    bitmapEditMove: 'Mou',
    bitmapEditAlign: 'Alinea',
    bitmapEditWarp: 'Deforma',
    bitmapMoveHelp:
      'Arrossega una cantonada groga per redimensionar la imatge, o el control central per moure-la.',
    bitmapFitToView: 'Ajusta a la vista',
    bitmapFitToHalfView: 'Ajusta a mitja vista',
    boundsWest: 'Oest',
    boundsSouth: 'Sud',
    boundsEast: 'Est',
    boundsNorth: 'Nord',
    pointSize: 'Mida del punt',
    point: {
      drawOrder: 'Ordre de dibuix',
      drawOrderField: 'Valors més alts a sobre',
      visual: 'Aspecte visual',
      glow: 'Resplendor',
      glowExtent: 'Abast',
      glowExtentDescription: 'Radi de l’halo com a múltiple del radi del punt.',
      glowStrength: 'Força',
      pulseRipple: 'Pols / ona',
      pulseMode: 'Efecte',
      pulse: 'Pols',
      ripple: 'Ona',
      pulseSpeed: 'Velocitat (cicles/s)',
      pulseTrigger: 'Activador',
      continuous: 'Continu',
      event: 'A l’hora de l’esdeveniment',
      pulseTimeField: 'Marca de temps de l’esdeveniment',
      fillOpacityField: 'Opacitat basada en',
      fillOpacityScale: 'Escala d’opacitat',
      fillOpacityLinear: 'Lineal',
      fillOpacityRaw: 'Sense processar (0–1)',
      fillOpacityRange: 'Rang d’opacitat (%)',
      pulseDuration: 'Durada (segons de la línia de temps)',
      pulseFilterMissing:
        'Afegeix un filtre d’animació de la línia de temps activat sobre la mateixa columna de marca de temps per reproduir aquest efecte.',
      pulseExpansion: 'Expansió',
      pulseExpansionDescription: 'Radi màxim com a múltiple del radi del punt.'
    },
    coverage: 'Cobertura',
    outline: 'Contorn',
    colorRange: 'Rang de color',
    zarrRescale: 'Rang de valors',
    zarrVariable: 'Variable',
    zarrAxis: 'Eix de la línia de temps',
    zarrFrame: 'Fotograma de la línia de temps',
    zarrDimensionIndexes: 'Dimensions',
    stroke: 'Traç',
    strokeColor: 'Color de traç',
    strokeColorRange: 'Rang de color de traç',
    targetColor: 'Color destí',
    sourceOpacity: 'Opacitat de l’origen',
    targetOpacity: 'Opacitat de la destinació',
    targetArrow: 'Fletxa a la destinació',
    targetArrowDescription: 'Dibuixa una punta de fletxa al final de cada arc o línia',
    targetArrowShape: 'Forma de la fletxa',
    targetArrowSize: 'Mida de la fletxa',
    colorAggregation: 'Agregació de color',
    heightAggregation: "Agregació d'alçada",
    weightAggregation: 'Agregació de pes',
    heatmap: {
      surface: 'Superfície 3D',
      surfaceHeight: 'Alçada màxima (m)',
      surfaceHeightDescription:
        'Alçada màxima de la superfície en metres, independent de la intensitat. Inclina el mapa per veure la superfície. L’alçada representa la densitat, no l’elevació del terreny.',
      surfaceLighting: 'Ombrejat de la superfície',
      surfaceContours: 'Isolínies de la superfície',
      surfaceContourStep: 'Interval de les isolínies',
      surfaceContourStepDescription:
        'Interval de densitat entre isolínies. Els valors més petits mostren més línies.'
    },
    resolutionRange: 'Rang de resolució',
    sizeScale: 'Escala de mida',
    worldUnitSize: 'Mida de la unitat del món',
    elevationScale: "Escala d'elevació",
    elevationOffset: "Desplaçament d'elevació",
    elevationOffsetDescription:
      "Aixeca els polígons extrudits del terra (mateixes unitats que l'alçada)",
    elevationOffsetRange: "Rang de desplaçament d'elevació",
    enableElevationZoomFactor: "Utilitza el factor de zoom d'elevació",
    enableElevationZoomFactorDescription:
      "Ajusta l'alçada / elevació en funció del factor de zoom actual",
    enableHeightZoomFactor: "Utilitza el factor de zoom d'alçada",
    heightScale: "Escala d'alçada",
    coverageRange: 'Rang de cobertura',
    highPrecisionRendering: "Representació d'alta precisió",
    highPrecisionRenderingDescription: "L'alta precisió reduirà el rendiment",
    height: 'Alçada',
    heightDescription: 'Fes clic al botó a dalt a la dreta del mapa per canviar a vista 3D',
    fill: 'Farciment',
    enablePolygonHeight: "Activa l'alçada del polígon",
    showWireframe: 'Mostra la malla de filferro',
    weightIntensity: 'Intensitat de pes',
    intensity: 'Intensitat',
    threshold: 'Llindar',
    zoomScale: 'Escala de zoom',
    heightRange: "Rang d'alçada",
    heightMultiplier: "Multiplicador d'alçada",
    fixedHeight: 'Alçada fixa',
    fixedHeightDescription: "Utilitza l'alçada sense modificacions",
    zeroCountHeight: 'Inicia les alçades de recompte a zero',
    zeroCountHeightDescription:
      'Fa que l’alçada dels hexàgons sigui proporcional al recompte de punts.',
    invertHeight: 'Inverteix l’alçada',
    invertHeightDescription: 'Assigna l’alçada més gran als valors més baixos',
    fixedElevation: 'Elevació fixa',
    fixedElevationDescription: "Utilitza el desplaçament d'elevació sense modificacions",
    allowHover: 'Mostra la informació emergent',
    allowHoverDescription:
      'Mostra o amaga la informació emergent en passar el cursor per sobre de les entitats de la capa',
    flow: {
      fade: 'Esvaïment',
      fadeEnabled: 'Esvaïment',
      fadeAmount: "Quantitat d'esvaïment",
      display: 'Visualització',
      renderingMode: 'Estil de línia',
      renderingModes: {
        straight: 'Recta',
        curved: 'Corba',
        'animated-straight': 'Animada'
      },
      adaptiveScalesEnabled: 'Escales adaptatives',
      clusteringEnabled: 'Agrupació',
      lineThicknessScale: 'Gruix de línia',
      lineCurviness: 'Curvatura',
      locationTotalsEnabled: 'Totals de localització',
      maxTopFlowsDisplayNum: 'Màxim de fluxos principals'
    },
    contour: {
      surface: 'Superfície',
      enable3d: 'Superfície 3D',
      enable3dDescription:
        'Projecta els farciments i contorns de les isolínies existents sobre la superfície suavitzada.',
      elevationScale: 'Multiplicador d’elevació',
      elevationScaleDescription:
        'A 1×, el relleu suavitzat del mínim al màxim és el 10 % de la dimensió més llarga de la quadrícula. Els llindars es mantenen en les unitats originals de les dades.',
      levelsGroup: 'Nivells de les isolínies',
      fillGroup: 'Farciment',
      colorByLevel: 'Acoloreix per nivell',
      customOutlineColor: 'Color del contorn personalitzat',
      weightDescription:
        'Fa la mitjana d’una columna numèrica dins de cada cel·la. Deixa-ho buit per mostrar la densitat de punts (recompte de punts per cel·la).',
      gridResolution: 'Resolució de la quadrícula',
      gridResolutionDescription:
        'Nombre màxim de cel·les al llarg de l’eix geogràfic més llarg. La mida de la cel·la s’adapta als límits de les dades; l’eix més curt s’escala proporcionalment.',
      smoothing: 'Suavitzat',
      smoothingDescription:
        'Suavitzat gaussià en cel·les de la quadrícula. Les cel·les buides aporten zero.',
      levels: 'Nombre de nivells',
      below: 'Omple per sota de cada nivell',
      customRange: 'Rang de nivells personalitzat',
      noValueRange:
        'El pes seleccionat o els recomptes de punts han de tenir un rang finit diferent de zero per poder utilitzar el control lliscant de rang.',
      minimum: 'Nivell mínim',
      maximum: 'Nivell màxim',
      fillOpacity: 'Opacitat',
      thickness: 'Amplada del contorn'
    },
    emitter: {
      emission: 'Emissió',
      wind: 'Vent',
      effect: 'Efecte',
      effects: {
        volcano: 'Volcà',
        wildfire: 'Incendi forestal',
        stack: 'Xemeneia industrial',
        geyser: 'Guèiser',
        fountain: 'Font',
        waterfall: 'Cascada',
        rain: 'Núvol de pluja',
        thunderstorm: 'Tempesta elèctrica',
        lightning: 'Llamp',
        aurora: 'Aurora polar',
        tornado: 'Tornado',
        dustStorm: 'Tempesta de pols'
      },
      ash: 'Cendra',
      smoke: 'Fum',
      steam: 'Vapor',
      mist: 'Boirina',
      cloud: 'Núvol',
      rain: 'Pluja',
      lava: 'Lava',
      flames: 'Flames',
      water: 'Aigua',
      lightning: 'Llamp',
      lights: 'Llums',
      funnel: 'Embut',
      debris: 'Runa',
      dust: 'Pols',
      emissionHeight: 'Alçada (m)',
      emissionHeightRange: 'Rang d’alçada (m)',
      intensity: 'Intensitat',
      intensityRange: 'Rang d’intensitat',
      width: 'Amplada (m)',
      facing: 'Orientació',
      facingDescription: 'Cap on mira el front, en graus en sentit horari des del nord.',
      widthColumn: 'Columna d’amplada (m)',
      diameter: 'Diàmetre (m)',
      diameterColumn: 'Columna de diàmetre (m)',
      facingColumn: 'Columna d’orientació (graus)',
      columnDescription:
        'Els valors s’usen tal com són. Les files sense valor usen l’ajust de dalt.',
      windDirection: 'Direcció (des de)',
      windDirectionDescription: 'Graus en sentit horari des del nord. 270 és vent de l’oest.',
      windStrength: 'Força',
      windStrengthDescription: 'Quant es desplaça el plomall, com a múltiple de la seva alçada.',
      particlesPerEmitter: 'Partícules per focus'
    },
    flowField: {
      streamlines: 'Línies de corrent',
      showTrails: 'Mostra els rastres',
      animation: 'Animació',
      field: 'Camp',
      colorGroupDescription:
        'Un sol color de capa, o una paleta de velocitat quan Acoloreix per velocitat està activat.',
      linesPerScreen: 'Línies per pantalla',
      linesPerScreenDescription:
        'Nombre desitjat de línies de corrent a la vista actual. Com més alt, més densitat.',
      zoomResponse: 'Resposta al zoom',
      zoomResponseDescription:
        '0 manté el mateix nombre de línies a la pantalla en canviar el zoom. 1 manté l’espaiat geogràfic (hi ha menys línies en apropar el zoom). Els valors intermedis combinen tots dos comportaments.',
      strokeWidth: 'Amplada de traç',
      strokeWidthDescription: 'Amplada de cada línia de corrent, en píxels.',
      colorBySpeed: 'Acoloreix per velocitat',
      colorBySpeedDescription:
        'Acoloreix les línies de corrent per velocitat amb la paleta. Si està desactivat, s’utilitza un sol color de capa.',
      opacityDescription: 'Transparència de les línies de corrent.',
      trailLength: 'Longitud del rastre',
      trailLengthDescription: 'Longitud visible del rastre com a percentatge del cicle d’animació.',
      cycle: 'Cicle',
      cycleDescription: 'Durada d’un bucle d’animació complet, en segons.',
      lineLifetime: 'Durada de la línia',
      lineLifetimeDescription:
        'Quant de temps es manté visible cada rastre, com a fracció del cicle (1 = tot el cicle).',
      seamlessLoop: 'Bucle continu',
      seamlessLoopDescription:
        'Repeteix els rastres perquè no desapareguin de cop al final del cicle.',
      smoothing: 'Suavitzat',
      smoothingDescription:
        'Difumina u/v sobre aquest nombre de cel·les veïnes. 0 utilitza les mostres sense processar i no omple les cel·les buides.',
      gridResolution: 'Resolució de la quadrícula',
      gridResolutionDescription:
        'Nombre desitjat de cel·les al llarg de l’eix geogràfic més llarg del camp. Un valor més baix és menys detallat i més ràpid; un de més alt conserva més detall.',
      elevationMultiplier: 'Multiplicador d’elevació',
      elevationMultiplierDescription:
        'Escala l’alçada del camí a partir de la columna d’altitud/elevació. 1 són metres reals; els valors més alts exageren el relleu en 3D.',
      customElevation: 'elevació personalitzada',
      debugGrid: 'Quadrícula de depuració',
      debugGridDescription:
        'Dibuixa la quadrícula de flux i ressalta les cel·les que tenen dades. És útil quan les línies de corrent són escasses o no se’n veuen.'
    },
    showNeighborOnHover: 'Ressalta veïns en passar el cursor',
    showHighlightColor: 'Mostra color de ressaltat',
    darkModeEnabled: 'Mapa base fosc',
    transparentBackground: 'Fons transparent',
    scenegraphColorEnabled: 'Aplica el color',
    scenegraphUseTrailColor: 'Utilitza el color del rastre',
    adjustRoll: 'Ajusta el balanceig',
    adjustPitch: 'Ajusta el capcineig',
    adjustYaw: 'Ajusta la guinyada',
    adjustSize: 'Escala de mides',
    adjustSizeDescription:
      'La mida s’escala per un factor de 2^x, on x és el valor del control lliscant. Zero vol dir sense escalar.',
    invertRoll: 'Inverteix el balanceig',
    invertPitch: 'Inverteix el capcineig',
    invertYaw: 'Inverteix la guinyada',
    fixedRoll: 'Balanceig basat en',
    fixedPitch: 'Capcineig basat en',
    fixedYaw: 'Guinyada basada en',
    fixedRollDescription:
      'Selecciona una columna amb els valors de balanceig. Zero és anivellat. Un valor positiu inclina cap a la dreta.',
    fixedPitchDescription:
      'Selecciona una columna amb els valors de capcineig. Zero és anivellat. Un valor positiu inclina cap amunt.',
    fixedYawDescription:
      'Selecciona una columna amb els valors de guinyada. Zero és el nord. Un valor positiu gira en sentit horari des del nord.'
  },
  layerManager: {
    addData: 'Afegeix Dades',
    addLayer: 'Afegeix Capa',
    layerBlending: 'Combinació de capes',
    overlayBlending: 'Combinació de superposició',
    globeUnsupported: 'La capa {layerType} no és compatible amb el mode Globus'
  },
  mapManager: {
    mapStyle: 'Estil de mapa',
    addMapStyle: 'Afegeix estil de mapa',
    '3dBuildingColor': 'Color dels edificis 3D',
    backgroundColor: 'Color de fons',
    globeLayers: 'Capes del globus'
  },
  effectManager: {
    effects: 'Efectes',
    addEffect: 'Afegeix efecte',
    pickDateTime: 'Selecciona data/hora',
    currentTime: 'Hora actual',
    pickCurrrentTime: 'Selecciona hora actual',
    date: 'Data',
    time: 'Hora',
    timezone: 'Zona horària'
  },
  annotationManager: {
    title: 'Anotacions',
    addAnnotation: 'Afegeix',
    mapPane: 'Tauler del mapa',
    pane: {both: 'Tots dos', left: 'Esquerre', right: 'Dret'},
    type: 'Tipus',
    lineWidth: 'Amplada de línia',
    color: 'Color',
    textColor: 'Color del text',
    customText: 'Text personalitzat',
    distance: 'Distància',
    textSide: 'Costat del text',
    textPlacement: 'Col·locació'
  },
  effectDescription: {
    lightAndShadow:
      "Simula il·luminació solar realista i ombres basades en l'hora del dia i la ubicació geogràfica. Intensitat d'ombra, colors de llum solar i ambiental ajustables.",
    ink: "Aplica un estil artístic de tinta que enfosqueix les vores i crea una aparença dibuixada a mà. Ajusta la intensitat per controlar l'efecte.",
    brightnessContrast:
      'Ajusta la brillantor i el contrast generals del mapa. Utilitza valors positius per augmentar la brillantor o el contrast, valors negatius per enfosquir o aplanar la imatge.',
    hueSaturation:
      'Canvia el to de color i ajusta la saturació de tot el mapa. Útil per crear temes de color o desaturar la vista.',
    vibrance:
      'Augmenta selectivament la intensitat dels colors apagats sense sobresaturar els ja vius. Produeix una millora de color més natural que la saturació.',
    sepia:
      "Aplica un to marró càlid reminiscent de fotografies antigues. Controla la quantitat per barrejar entre els colors originals i l'aspecte sèpia.",
    dotScreen:
      "Converteix la imatge en un patró de punts monocroms, semblant a la impressió de mitjos tons de diari. Ajusta l'angle, la mida dels punts i la posició central.",
    colorHalftone:
      "Simula la impressió de mitjos tons de color CMYK amb patrons de punts separats per a cada canal de color. Controla l'angle, la mida dels punts i la posició central.",
    noise:
      'Afegeix soroll aleatori estil gra de pel·lícula al mapa. Útil per a una estètica texturitzada i analògica o per reduir el banding de color.',
    triangleBlur:
      'Aplica un desenfocament suau de tipus gaussià uniformement al mapa. Controla el radi de desenfocament per ajustar el nivell de suavitat.',
    zoomBlur:
      "Crea un desenfocament de moviment radial que emana d'un punt central, simulant un zoom de càmera. Ajusta la intensitat i la posició central.",
    tiltShift:
      "Simula un efecte de lent tilt-shift que desenfoca les àrees fora d'una banda focal, creant un aspecte de maqueta en miniatura. Estableix la banda focal amb posicions d'inici/fi.",
    edgeWork:
      'Ressalta les vores estructurals de la imatge utilitzant un estil artístic de dibuix al carbó. Ajusta el radi de detecció per controlar el gruix de la línia.',
    vignette:
      "Enfosqueix les cantonades i vores del mapa, dirigint l'atenció cap al centre. Controla la quantitat d'enfosquiment i el radi de l'àrea clara.",
    magnify:
      "Crea una superposició de lupa circular en una posició configurable. Ajusta la mida, el nivell de zoom i l'amplada de la vora.",
    hexagonalPixelate:
      "Substitueix la imatge per una quadrícula de mosaic hexagonal, cadascun omplert amb el color mitjà de l'àrea que cobreix. Ajusta l'escala del mosaic.",
    distanceFog:
      "Desvaneix els objectes llunyans en un color de boira basat en la seva profunditat respecte a la càmera, millorant la sensació de profunditat. Controla la densitat, la distància d'inici, l'abast i el color de la boira.",
    surfaceFog:
      "Renderitza boira o aigua reflectora a una elevació determinada. Ajusta l'elevació, el gruix de la transició, la densitat i el color."
  },
  layerConfiguration: {
    defaultDescription: 'Calcula {property} segons el camp seleccionat',
    howTo: 'Com funciona',
    showColorChart: 'Mostra gràfic de colors',
    hideColorChart: 'Amaga gràfic de colors'
  },
  filterManager: {
    addFilter: 'Afegeix Filtre',
    timeFilterSync: 'Conjunts sincronitzats',
    timeLayerSync: 'Vincula amb la línia de temps de la capa',
    timeLayerUnsync: 'Desvincula de la línia de temps de la capa',
    column: 'Columna',
    timeIntervalEndField: 'Hora de fi',
    timeIntervalEndFieldHint:
      'Opcional. Les entitats romanen visibles mentre la finestra de reproducció se superposa a aquest interval.',
    filterOut: 'Exclou',
    filterOutHelp: 'Ajuda sobre l’exclusió',
    filterOutHint: 'Amaga les files que coincideixen amb aquest filtre i conserva la resta.',
    timezone: 'Zona horària',
    selectTimezone: 'Selecciona la zona horària de visualització',
    timeFormat: 'Format d’hora',
    groupBy: 'Agrupa per',
    groupByField: 'Agrupa per camp',
    maxGroups: 'Nombre màxim de grups',
    groupOthers: 'Agrupa la resta',
    seriesColors: 'Colors',
    allGroups: 'Tots'
  },
  datasetTitle: {
    showDataTable: 'Mostra taula de dades',
    moreSettings: 'Més opcions de configuració',
    removeDataset: 'Elimina conjunt de dades',
    rename: 'Canvia el nom',
    renameDataset: 'Canvia el nom del conjunt de dades',
    refreshDataset: 'Actualitza el conjunt de dades',
    refreshFailed: 'Error d’actualització',
    missingLocalPMTiles:
      'Falta el fitxer PMTiles local. Carrega el fitxer original amb el mateix nom a Afegeix Dades → Carrega arxius per mostrar aquest conjunt de dades.',
    refreshSettings: 'Configuració d’actualització',
    refreshOff: 'Desactivat',
    refresh10s: '10s',
    refresh15s: '15s',
    refresh1m: '1 min',
    refresh5m: '5 min',
    refresh15m: '15 min',
    refreshCustom: 'Personalitzat'
  },
  datasetOps: {
    replace: 'Substitueix',
    groupBy: 'Agrupa per',
    groupByHelp:
      'Crea grups per combinar les dades segons un camp seleccionat. El resultat s’afegirà com a conjunt de dades nou.',
    groupByField: 'Agrupa per camp',
    groupByFieldHelp: 'Selecciona el camp que s’utilitza per crear els grups.',
    aggregations: 'Agregacions',
    aggregationRules: 'Regles d’agregació',
    aggregationRulesHelp: 'Descriu les regles d’agregació per combinar les dades de cada columna.',
    join: 'Unió',
    joinHelp:
      'Combina files de dos conjunts de dades segons un camp comú. El resultat s’afegirà com a conjunt de dades nou.',
    spatialJoin: 'Unió espacial',
    spatialJoinHelp:
      'Combina les columnes d’un conjunt de dades amb les d’un altre segons la seva relació espacial. Per fer una unió espacial, selecciona les columnes geogràfiques de tots dos conjunts de dades i el tipus d’operació d’unió espacial. El resultat serà un conjunt de dades unit nou.',
    columnsToInclude: 'Columnes per incloure',
    columnsToIncludeHelp:
      'Selecciona i modifica les columnes que s’inclouran al conjunt de dades unit.',
    selectAll: 'Selecciona-ho tot',
    unselectAll: 'Desselecciona-ho tot',
    resultName: 'Nom del resultat',
    back: 'Enrere',
    run: 'Executa',
    cancel: 'Cancel·la',
    leftKey: 'Clau esquerra',
    rightKey: 'Clau dreta',
    leftDataset: 'Esquerra',
    leftDatasetHelp: 'Selecciona el conjunt de dades de l’esquerra de la unió',
    leftFieldHelp: 'Selecciona el camp comú del conjunt de dades de l’esquerra',
    rightDataset: 'Dreta',
    rightDatasetHelp: 'Selecciona el conjunt de dades de la dreta de la unió',
    rightFieldHelp: 'Selecciona el camp comú del conjunt de dades de la dreta',
    joinTypeLabel: 'Tipus d’unió',
    targetDataset: 'Conjunt de dades de destinació',
    targetDatasetHelp:
      'Selecciona el conjunt de dades que conservarà una fila de sortida per entitat. Les entitats coincidents del conjunt de dades d’unió s’agreguen en aquesta fila.',
    joinDataset: 'Conjunt de dades d’unió',
    joinDatasetHelp:
      'Selecciona el conjunt de dades que es combinarà amb el de destinació segons la relació espacial.',
    joinOperation: 'Operació d’unió',
    joinOperationHelp:
      'Interseca: comparteixen algun espai. Dins: la destinació és completament dins de la unió. Igual: ocupen el mateix espai. Creua: comparteixen alguns punts interiors, però no tots. Se superposa: comparteixen espai i cap no conté l’altra. Toca: comparteixen un límit, però no els interiors.',
    geometryColumn: 'Columna de geometria',
    leftGeometry: 'Geometria esquerra',
    rightGeometry: 'Geometria dreta',
    predicate: 'Predicat',
    predicateOption: {
      intersects: 'Interseca',
      equals: 'Igual',
      crosses: 'Creua',
      overlaps: 'Se superposa',
      within: 'Dins',
      touches: 'Toca'
    },
    predicateHelp: {
      intersects: 'Cert quan les geometries comparteixen algun punt interior o del límit.',
      equals: 'Cert quan les geometries ocupen el mateix espai.',
      crosses:
        'Cert quan les geometries comparteixen espai interior però cap no conté l’altra; normalment, una línia que creua un polígon o una altra línia.',
      overlaps:
        'Cert quan les geometries comparteixen espai interior, tenen la mateixa dimensió i cap no conté l’altra.',
      within: 'Cert quan la geometria de destinació és completament dins de la geometria d’unió.',
      touches: 'Cert quan les geometries comparteixen un límit però no els interiors.'
    },
    joinType: {
      left: 'Esquerra',
      inner: 'Interna',
      full: 'Completa',
      leftHelp:
        'Unió esquerra: retorna totes les files de l’esquerra i les files coincidents de la dreta.',
      innerHelp:
        'Unió interna: retorna les files que tenen valors coincidents a totes dues bandes.',
      fullHelp:
        'Unió completa: retorna totes les files quan hi ha una coincidència a l’esquerra o a la dreta.'
    },
    aggregation: {
      count: 'Recompte',
      sum: 'Suma',
      average: 'Mitjana',
      maximum: 'Màx.',
      minimum: 'Mín.',
      median: 'Mediana',
      countUnique: 'Únics',
      merge: 'Fusió'
    },
    centroids: 'Polígons a centroides',
    centroidsHelp:
      'Crea un punt per fila al centroide de la seva geometria. El resultat s’afegeix com a conjunt de dades nou amb columnes de latitud i longitud.',
    centroidsGeometryHelp:
      'Columna amb les formes que es convertiran. Els polígons fan servir el centre d’àrea, que pot quedar fora d’una forma còncava. Les files sense una geometria vàlida conserven coordenades buides.',
    suitability: 'Anàlisi d’idoneïtat',
    suitabilityHelp:
      'Classifica les files segons una combinació ponderada de columnes numèriques. El resultat s’afegeix com a conjunt de dades nou amb una columna de puntuació. La capa nova s’acoloreix segons aquesta columna quan és possible.',
    suitabilityWeights: 'Camps i pesos',
    suitabilityWeightsHelp:
      'Tria les columnes numèriques que contribueixen a la puntuació i la importància de cadascuna. La puntuació d’una fila queda en blanc quan falta un valor en alguna de les columnes seleccionades.',
    suitabilityStandardization: 'Opcions de puntuació',
    suitabilityStandardizationHelp:
      'L’estandardització fa comparables les columnes mesurades en escales diferents abans de combinar-les.',
    weightStandardization: 'Estandardització dels pesos',
    dataStandardization: 'Estandardització de les dades',
    scoreColumn: 'Columna de puntuació',
    weightStandardizationOption: {raw: 'Sense processar', normalize: 'Normalitza'},
    dataStandardizationOption: {raw: 'Sense processar', range: 'Rang', zScore: 'Puntuació Z'}
  },
  datasetInfo: {
    rowCount: '{rowCount} files',
    vectorTile: 'Mosaic vectorial',
    rasterTile: 'Mosaic ràster',
    wmsTile: 'Mosaic WMS',
    arcgisImage: 'Imatge ArcGIS',
    tile3d: 'Mosaic 3D',
    bitmap: 'Imatge de mapa de bits',
    zarr: 'Zarr',
    remoteFile: '{rowCount} files (remot)',
    refreshInterval: 'Actualització',
    refreshCustomSeconds: 'Segons',
    refreshing: 'S’està actualitzant…',
    refreshingPercent: 'S’està actualitzant {percent}%'
  },
  tooltip: {
    hideLayer: 'oculta la capa',
    showLayer: 'mostra la capa',
    layerHiddenByGroup: 'Mostra primer el grup de capes',
    hideFeature: "Amaga l'entitat",
    showFeature: "Mostra l'entitat",
    hide: 'amaga',
    show: 'mostra',
    removeLayer: 'Elimina capa',
    duplicateLayer: 'Duplica capa',
    zoomToLayer: 'Apropa a la capa',
    resetAfterError: "Intenta activar la capa després d'un error",
    layerSettings: 'Configuració de capa',
    moreOptions: 'Més opcions',
    createLayerGroup: 'Crea un grup de capes',
    removeLayerGroup: 'Elimina el grup',
    removeLayerGroupNamed: 'Elimina el grup {name}',
    toggleLayerGroupVisibility: 'Mostra o amaga el grup',
    showLayerGroupNamed: 'Mostra el grup {name}',
    toggleLayerGroupContent: 'Mostra o amaga el contingut del grup',
    layerGroupContentNamed: 'Mostra les capes del grup {name}',
    interactionSettings: 'Configuració de la interacció',
    closePanel: 'Tanca el panell actual',
    floatingFilter: 'Mostra o amaga el filtre flotant',
    switchToDualView: 'Canvia a la vista de mapa dual',
    selectSplitMode: 'Selecciona el mode de vista del mapa',
    singleView: 'Únic',
    dualView: 'Doble',
    swipeView: 'Comparar',
    showLegend: 'mostra llegenda',
    showMapInfo: 'Mostra la informació del mapa',
    hideMapInfo: 'Minimitza la informació del mapa',
    disable3DMap: 'Desactiva mapa 3D',
    globeMap: 'Mapa de globus',
    disableGlobeMap: 'Desactiva el mapa de globus',
    viewMode: 'Mode de vista',
    top: 'Vista superior',
    DrawOnMap: 'Dibuixa al mapa',
    copyAllSketches: 'Copia tots els esbossos al porta-retalls com a GeoJSON',
    convertToLayer: 'Converteix els esbossos en una capa GeoJSON i esborra el dibuix',
    selectLocale: 'Selecciona idioma',
    switchToLightTheme: 'Canvia al tema clar',
    switchToDarkTheme: 'Canvia al tema fosc',
    switchToSpaceTheme: 'Canvia al tema espacial',
    enterFullscreen: 'Entra a pantalla completa',
    exitFullscreen: 'Surt de la pantalla completa',
    showAiAssistantPanel: "Mostra l'assistent d'IA",
    hideAiAssistantPanel: "Amaga l'assistent d'IA",
    hideLayerPanel: 'Amaga el panell de capes',
    showLayerPanel: 'Mostra el panell de capes',
    moveToTop: 'Mou a dalt de tot de les capes de dades',
    selectBaseMapStyle: 'Selecciona estil de mapa base',
    removeBaseMapStyle: 'Elimina estil de mapa base',
    delete: 'Esborra',
    timePlayback: 'Reproducció de temps',
    timeFilterSync: 'Afegeix un filtre sincronitzat',
    cloudStorage: 'Emmagatzematge al núvol',
    '3DMap': 'Mapa 3D',
    animationByWindow: 'Finestra Temporal Mòbil',
    animationByIncremental: 'Finestra Temporal Incremental',
    animationByInterval: 'Pas per interval',
    movingWindow: 'Finestra mòbil',
    cumulativeWindow: 'Acumulativa',
    singleInterval: 'Interval únic',
    loopPlayback: 'Reproducció en bucle',
    previousInterval: 'Interval anterior',
    nextInterval: 'Interval següent',
    speed: 'velocitat',
    play: 'reproduir',
    pause: 'pausar',
    reset: 'restablir',
    export: 'exportar',
    videoExport: 'Exportació de vídeo',
    settings: 'Configuració',
    timeLayerSync: 'Vincula amb la línia de temps de la capa',
    timeLayerUnsync: 'Desvincula de la línia de temps de la capa',
    syncTimelineStart: 'Inici del període de temps del filtre actual',
    syncTimelineEnd: 'Fi del període de temps del filtre actual',
    showEffectPanel: "Mostra el panell d'efectes",
    hideEffectPanel: "Amaga el panell d'efectes",
    showChartPanel: 'Mostra els gràfics',
    hideChartPanel: 'Amaga els gràfics',
    showAnnotationPanel: 'Mostra les anotacions',
    hideAnnotationPanel: 'Amaga les anotacions',
    removeAnnotation: "Elimina l'anotació",
    duplicateAnnotation: "Duplica l'anotació",
    hideAnnotation: "Amaga l'anotació",
    showAnnotation: "Mostra l'anotació",
    annotationSettings: "Configuració de l'anotació",
    removeEffect: "Elimina l'efecte",
    disableEffect: "Desactiva l'efecte",
    effectSettings: "Configuració de l'efecte",
    chartSettings: 'Configuració del gràfic',
    removeChart: 'Elimina el gràfic',
    pinChart: 'Fixa el gràfic',
    unpinChart: 'Deixa de fixar el gràfic',
    showChartCaption: 'Mostra el peu del gràfic',
    hideChartCaption: 'Amaga el peu del gràfic',
    editLayerJson: 'Edita JSON de la capa',
    editFilterJson: 'Edita JSON del filtre',
    editEffectJson: "Edita JSON de l'efecte",
    editViewportJson: 'Edita JSON de la vista',
    editAnimationJson: "Edita JSON de l'animació",
    editChartJson: 'Edita JSON del gràfic'
  },
  toolbar: {
    exportImage: 'Exporta imatge',
    exportData: 'Exporta dades',
    exportMap: 'Exporta mapa',
    exportVideo: 'Exporta Vídeo',
    shareMapURL: 'Comparteix URL del mapa',
    saveMap: 'Desa mapa',
    select: 'selecciona',
    point: 'punt',
    line: 'línia',
    polygon: 'polígon',
    rectangle: 'rectangle',
    circle: 'cercle',
    lasso: 'llaç',
    copyAll: 'Copia-ho tot',
    convertToLayer: 'Converteix\na capa',
    hide: 'amaga',
    show: 'mostra',
    ...LOCALES
  },
  editor: {
    filterLayer: 'Filtra capes',
    filterLayerDisabled: 'Les geometries no poligonals no es poden utilitzar per filtrar',
    copyGeometry: 'Copia geometria',
    bandMeans: 'Mitjanes de les bandes',
    bandMeansOfLayer: 'Mitjanes de les bandes de {layerName}',
    bandMeansCoverage: 'Mitjana de {count, number} píxels carregats dins del dibuix.',
    noBandMeans: 'No hi ha píxels ràster carregats dins del dibuix.',
    extractData: 'Extreu dades',
    extractFromLayer: 'de la capa {layerName}',
    editProperties: 'Edita propietats',
    propertyName: 'Propietat',
    propertyValue: 'Valor',
    removeProperty: 'Suprimeix la propietat',
    polygonFilter: 'Filtre de polígon',
    noLayersToFilter: 'No hi ha capes per filtrar',
    noLayersToExtract: 'No hi ha capes per extreure'
  },
  chartPanel: {
    add: 'Afegeix',
    addChart: 'Afegeix un gràfic',
    selectType: 'Selecciona el tipus de gràfic',
    empty: 'Afegeix un gràfic per resumir les dades actuals del mapa.',
    dataset: 'Conjunt de dades',
    layer: 'Capa',
    field: 'Camp',
    xAxis: 'Eix X',
    yAxis: 'Eix Y',
    value: 'Valor',
    idField: 'Camp d’ID de l’entitat',
    aggregation: 'Agregació',
    period: 'Període',
    color: 'Color',
    colorBy: 'Acoloreix per',
    colors: 'Colors',
    options: 'Opcions',
    pinned: 'Fixat',
    formatTicks: 'Formata les marques',
    applyFilters: 'Aplica els filtres del mapa',
    crossFilter: 'Filtre creuat amb el mapa',
    configure: 'Configura'
  },
  exportVideoModal: {
    animation: 'Animació',
    settings: 'Configuració'
  },
  modal: {
    title: {
      deleteDataset: 'Esborra conjunt de dades',
      addDataToMap: 'Afegeix dades al mapa',
      replaceDataset: 'Substitueix el conjunt de dades',
      exportImage: 'Exporta imatge',
      exportData: 'Exporta dades',
      exportMap: 'Exporta mapa',
      addCustomMapboxStyle: 'Afegeix un estil de mapa personalitzat',
      saveMap: 'Desa mapa',
      shareURL: 'Comparteix URL',
      exportVideo: 'Exporta Vídeo'
    },
    button: {
      delete: 'Esborra',
      download: 'Descarrega',
      export: 'Exporta',
      addStyle: 'Afegeix estil',
      save: 'Desa',
      defaultCancel: 'Cancel·la',
      defaultConfirm: 'Confirma',
      replace: 'Substitueix'
    },
    exportFileName: {
      title: 'Nom del fitxer',
      subtitle: 'El tipus de fitxer s’afegeix automàticament.',
      placeholder: 'kepler.gl'
    },
    exportImage: {
      ratioTitle: 'Ràtio',
      ratioDescription: 'Escull la ràtio per a diversos usos.',
      ratioOriginalScreen: 'Pantalla original',
      ratioCustom: 'Personalitzat',
      ratio4_3: '4:3',
      ratio16_9: '16:9',
      resolutionTitle: 'Resolució',
      resolutionDescription: 'Alta resolució és millor per a les impressions.',
      resolutionPlaceholder: 'Selecciona resolució...',
      customWidth: 'Amplada (px)',
      customHeight: 'Alçada (px)',
      applyDimensions: 'Actualitza la previsualització',
      customResolutionLimits:
        'Introdueix píxels enters, d’1 a {edge, number} per costat i fins a {pixels, number} en total.',
      customDimensionMin: 'Introdueix com a mínim 1 píxel.',
      customDimensionMax: 'Introdueix com a màxim {edge, number} píxels.',
      customDimensionInteger: 'Introdueix un nombre enter de píxels.',
      customDimensionArea:
        'Redueix l’amplada o l’alçada per no superar els {pixels, number} píxels en total.',
      optionsTitle: 'Opcions',
      transparentBackground: 'Fons transparent',
      transparentBackgroundHelp: 'Amaga el mapa base',
      mapLegendTitle: 'Llegenda del mapa',
      mapLegendAdd: 'Afegeix la llegenda al mapa',
      chartsTitle: 'Gràfics',
      chartsAdd: 'Afegeix gràfics al mapa',
      preparingPreview:
        'S’està preparant la previsualització de la imatge. La descàrrega no estarà disponible fins que estigui a punt.'
    },
    exportVideo: {
      animation: 'Animació',
      settings: 'Configuració'
    },
    exportData: {
      datasetTitle: 'Conjunt de dades',
      datasetSubtitle: 'Escull els conjunts de dades que vols exportar',
      allDatasets: 'Tots',
      dataTypeTitle: 'Tipus de dades',
      dataTypeSubtitle: 'Escull el tipus de dades que vols exportar',
      filterDataTitle: 'Filtra dades',
      filterDataSubtitle: 'Pots escollir exportar les dades originals o les filtrades',
      filteredData: 'Dades filtrades',
      unfilteredData: 'Dades sense filtrar',
      fileCount: '{fileCount} Arxius',
      rowCount: '{rowCount} files',
      tiledDatasetWarning:
        "* L'exportació de dades per a conjunts de dades en mosaic no és compatible"
    },
    dataTable: {
      addColumn: 'Afegeix una columna',
      columnName: 'Nom de la columna',
      sqlExpression: 'Expressió SQL',
      sqlExpressionHelp:
        'Qualsevol expressió SQL de DuckDB que retorni un valor per fila, per exemple price / area',
      calculating: 'S’està calculant...',
      show: 'Mostra',
      allData: 'Totes les dades',
      filteredData: 'Dades filtrades',
      sortColumn: 'Ordena {column}',
      formatColumn: 'Formata {column}',
      columnOptions: 'Opcions de {column}',
      sortedAscending: 'Ordre ascendent',
      sortedDescending: 'Ordre descendent',
      rowCount: '{rowCount, plural, one {# fila} other {# files}}'
    },
    deleteData: {
      warning: "estàs a punt d'esborrar aquest conjunt de dades. Afectarà {length} capes",
      syncedRangeReset:
        'Si esborres aquest conjunt de dades, un filtre numèric sincronitzat es restablirà a tot el rang restant.'
    },
    addStyle: {
      publishTitle:
        "2. Si has introduït una URL d'estil de Mapbox al pas 1, publica el teu estil a Mapbox o proporciona el token d'accés. (Opcional)",
      publishSubtitle1: 'Pots crear el teu propi estil de mapa a',
      publishSubtitle2: 'i',
      publishSubtitle3: 'publicar',
      publishSubtitle4: "l'estil.",
      publishSubtitle5: 'Per utilitzar un estil privat, enganxa el teu',
      publishSubtitle6: "token d'accés",
      publishSubtitle7:
        'aquí. *kepler.gl és una aplicació client, les dades romanen al teu navegador.',
      exampleToken: 'p.ex. pk.abcdefg.xxxxxx',
      pasteTitle: "1. Enganxa la URL de l'estil",
      pasteSubtitle0: "La URL de l'estil pot ser una",
      pasteSubtitle1: 'Què és una',
      pasteSubtitle2: "URL d'estil de Mapbox",
      pasteSubtitle3: 'o un style.json que utilitzi la',
      pasteSubtitle4: "especificació d'estil de Mapbox GL",
      namingTitle: '3. Posa nom al teu estil'
    },
    shareMap: {
      title: 'Comparteix mapa',
      shareUriTitle: 'Comparteix URL del mapa',
      shareUriSubtitle: 'Genera una URL del mapa per compartir amb altres persones',
      cloudTitle: 'Emmagatzematge al núvol',
      cloudSubtitle: 'Accedeix i carrega dades de mapa al teu emmagatzematge al núvol personal',
      shareDisclaimer:
        "kepler.gl desarà les dades del mapa al teu emmagatzematge personal al núvol, només qui tingui la URL podrà accedir al mapa i a les dades. Pots editar/esborrar l'arxiu de dades en el teu compte al núvol en qualsevol moment.",
      gotoPage: 'Ves a la teva pàgina de {currentProvider} de Kepler.gl'
    },
    statusPanel: {
      mapUploading: "S'està pujant el mapa",
      error: 'Error'
    },
    saveMap: {
      title: 'Emmagatzematge al núvol',
      subtitle: 'Accedeix per desar el mapa al teu emmagatzematge al núvol'
    },
    providerSelect: {
      disclaimer:
        'Inicia la sessió amb el teu compte. Els mapes es desen al teu emmagatzematge personal del proveïdor que triïs, no a Kepler.gl.'
    },
    exportMap: {
      formatTitle: 'Format de mapa',
      formatSubtitle: 'Escull el format amb què vols exportar el teu mapa',
      formatHelpLabel: 'Quant als formats HTML i JSON',
      formatHtmlHelp: 'Un mapa interactiu autònom que pots obrir en un navegador.',
      formatJsonHelp: 'Dades i configuració del mapa que pots tornar a obrir a kepler.gl.',
      destinationTitle: 'Destinació',
      localPMTilesNotice:
        'Els fitxers PMTiles locals es queden al teu dispositiu. Després d’obrir el mapa exportat, utilitza Afegeix Dades → Carrega arxius per tornar a afegir els fitxers amb els noms originals.',
      mapDetailsTitle: 'Detalls del mapa',
      nameTitle: 'Nom',
      descriptionTitle: 'Descripció',
      appNameTitle: 'Nom de l’aplicació',
      appNameColorTitle: 'Color del nom de l’aplicació',
      appWebsiteTitle: 'Lloc web',
      appIconTitle: 'URL de la icona',
      appIconHelpLabel: 'Requisits de la icona',
      appIconHelp:
        'Utilitza un URL HTTP(S) directe i accessible públicament d’una imatge, com ara SVG o PNG. Les icones s’ajusten a 22 × 15 px i mantenen les proporcions. Es recomana un fons transparent. Deixa-ho en blanc per utilitzar la icona predeterminada de kepler.gl.',
      brandingPreviewTitle: 'Previsualització',
      includeApiKeysTitle: 'Claus d’API de les capes',
      includeApiKeys: 'Inclou les claus d’API de les capes',
      includeApiKeysHelpLabel: 'Quant a les claus d’API de les capes',
      includeApiKeysSubtitle:
        'Si no està marcat, els tokens d’accés desats a les capes s’eliminen del fitxer exportat.',
      exposedKeys:
        'Aquests elements contenen claus d’accés que pot llegir qualsevol persona que tingui el fitxer exportat: {names}.',
      html: {
        selection: 'Exporta el teu mapa com un arxiu HTML interactiu.',
        localPMTilesEditMode:
          'Tria “{mode}” abans d’exportar per permetre carregar fitxers al mapa HTML.',
        tokenTitle: "Token d'accés de Mapbox",
        tokenSubtitle: "Utilitza el teu token d'accés de Mapbox a l'arxiu HTML (opcional)",
        tokenPlaceholder: "Enganxa el teu token d'accés a Mapbox",
        tokenMisuseWarning:
          '* Si no proporciones el teu propi token, el mapa podria fallar en qualsevol moment quan reemplacem el nostre token per evitar abusos. ',
        tokenSecurityWarning:
          "* Avís: el teu token de Mapbox s'incrustarà a l'arxiu HTML exportat. Qualsevol persona amb accés a aquest arxiu podrà veure i utilitzar el teu token. Utilitza un token d'abast limitat amb restriccions d'URL quan sigui possible. ",
        tokenSharedNotice:
          'Si aquest mapa utilitza Mapbox i no proporciones el teu propi token, és possible que deixi de mostrar-se quan canviï el token compartit.',
        tokenEmbeddedNotice:
          'El teu token de Mapbox serà visible per a qualsevol persona que tingui l’HTML exportat. Utilitza un token amb permisos limitats i restriccions d’URL.',
        tokenDisclaimer:
          'Pots canviar el token de Mapbox més endavant fent servir aquestes instruccions: ',
        tokenUpdate: 'Descobreix com actualitzar el token.',
        modeTitle: 'Mode del mapa',
        modeSubtitle1: 'Tria què poden fer els espectadors.',
        modeSubtitle2: 'Més informació',
        modeHelpLabel: 'Quant als modes del mapa',
        modeReadHelp:
          'Amaga els controls d’edició; qui el visualitzi encara podrà explorar el mapa.',
        modeEditHelp:
          'Mostra els controls d’edició perquè qui el visualitzi pugui canviar el mapa.',
        modeDescription: 'Permet als usuaris {mode} el mapa',
        read: 'Només veure',
        edit: 'Veure i editar'
      },
      publish: {
        title: 'Publica al web',
        subtitle: 'Crea una pàgina pública al teu propi compte.',
        helpLabel: 'Quant a la publicació',
        howTitle: 'Com funciona',
        howHelp:
          'Inicia la sessió en un servei d’allotjament, com ara Hugging Face. El navegador envia la pàgina directament al teu compte, on qualsevol persona la pot obrir; kepler.gl no en guarda cap còpia.',
        whatTitle: 'Què es publica',
        whatHelp:
          'La mateixa pàgina interactiva que l’exportació HTML: totes les dades carregades, incloses les files amagades pels filtres, amb les capes, la configuració, el nom i la descripció del mapa. Els fitxers remots vinculats al mapa es publiquen com a enllaços.',
        keysTitle: 'Claus d’accés',
        keysHelp:
          'La pàgina també conté el teu token de Mapbox si l’has introduït, els tokens dels estils de mapa personalitzats i les claus incloses a les adreces de tessel·les, fitxers o estils de mapa. «Inclou les claus d’API de les capes» només controla els tokens introduïts per separat per a les tessel·les 3D.',
        afterTitle: 'Després de publicar',
        afterHelp:
          'Podràs trobar la pàgina més endavant al teu compte del servei d’allotjament (a Hugging Face, als teus Spaces). Els canvis al mapa no apareixen a la pàgina fins que el tornis a publicar. Les versions substituïdes poden quedar a l’historial de la pàgina. Per eliminar les dades del tot, elimina la pàgina des del teu compte del servei d’allotjament.',
        warning:
          'Qualsevol persona pot obrir la pàgina publicada i llegir totes les dades del mapa, inclosos el token de Mapbox o les claus d’API de les capes que contingui l’exportació.',
        tokenRequired:
          'Aquest mapa utilitza un mapa base de Mapbox. Introdueix més amunt el teu propi token d’accés de Mapbox per publicar-lo.',
        exposedKeys: 'Aquests elements contenen claus d’accés que seran públiques: {names}.',
        publish: 'Publica',
        conflict:
          'Ja tens una pàgina amb aquest nom. Substitueix-la o canvia el nom del fitxer per publicar una pàgina diferent.',
        replace: 'Substitueix la pàgina',
        published: 'El teu mapa s’ha publicat',
        manage: 'Gestiona la pàgina'
      },
      json: {
        configTitle: 'Configuració del mapa',
        configDisclaimer:
          "La configuració del mapa s'inclourà a l'arxiu Json. Si utilitzes kepler.gl a la teva pròpia app, pots copiar aquesta configuració i passar-la a ",
        selection:
          'Exporta les dades del mapa i la configuració en un sol arxiu Json. Més endavant pots obrir aquest mateix mapa carregant aquest mateix arxiu a kepler.gl.',
        disclaimer:
          "* La configuració del mapa està vinculada als conjunts de dades carregats. ‘dataId’ s'utilitza per lligar capes, filtres i informació emergent a un conjunt de dades específic. Quan passis aquesta configuració a addDataToMap, assegura't que l'identificador del conjunt de dades coincideixi amb els ‘dataId’ d'aquesta configuració."
      }
    },
    loadingDialog: {
      loading: 'Carregant...'
    },
    replaceDataset: {
      removeOriginal: 'Elimina {datasetName}',
      removeOriginalHint:
        'Les capes i els filtres passen al conjunt de dades nou. El conjunt de dades original s’elimina del mapa.'
    },
    loadData: {
      upload: 'Carrega arxius',
      tileset: 'Conjunt de mosaics',
      pasteData: 'Enganxa',
      pasteLabel: 'Enganxa les dades',
      pasteHelp:
        'Formats compatibles: <strong>GeoJSON</strong>, <strong>CSV</strong> amb capçaleres i <strong>ID de cel·les H3</strong> separats per comes o espais en blanc.',
      pasteHelpWithoutH3:
        'Formats compatibles: <strong>GeoJSON</strong> i <strong>CSV</strong> amb capçaleres.',
      pasteCsvLabel: 'CSV enganxat',
      pasteGeojsonLabel: 'GeoJSON enganxat',
      pasteInvalidCsv: 'Introdueix un CSV amb capçaleres de columna i almenys una fila de dades.',
      pasteInvalidGeojson: 'Introdueix un GeoJSON vàlid amb almenys una geometria.',
      pasteH3Unavailable: 'Les llistes d’ID de cel·les H3 no estan activades en aquesta aplicació.',
      h3Label: 'ID de cel·les H3',
      h3Invalid:
        '{count, plural, one {# ID de cel·la H3 no vàlid} other {# ID de cel·les H3 no vàlids}}: {examples}',
      pasteTooLong: 'Enganxa com a màxim {limit, number} caràcters cada vegada.',
      storageShort: 'Des de l’emmagatzematge',
      storage: "Carrega des de l'emmagatzematge",
      autoCreateLayers: 'Crea capes automàticament',
      autoCreateLayersInfo:
        'kepler.gl detectarà les capes automàticament si els noms de les columnes del fitxer segueixen determinades convencions.',
      processingLayers: 'S’estan processant les dades per a les capes',
      readyToAdd: 'A punt per afegir',
      copyError: 'Copia l’error',
      copied: 'Copiat'
    },
    tripInfo: {
      title: 'Crea viatges a partir de GeoJson',
      description1:
        "Per animar la ruta, les dades GeoJSON han de contenir `LineString` en la geometria de l'entitat, i les coordenades de LineString han de tenir 4 elements amb el format\n```json\n[longitude, latitude, altitude, timestamp]\n```\nEl 4t element és una marca de temps. Els formats de marca de temps vàlids inclouen unix en segons, com `1564184363`, o en mil·lisegons, com `1564184363000`.",
      example: 'Exemple de GeoJSON',
      exampleTable: 'Exemple de CSV',
      titleTable: "Crea viatges a partir d'una llista de punts",
      descriptionTable1:
        'Els viatges es poden crear unint una llista de punts de latitud i longitud, ordenant per marques de temps i agrupant per identificadors únics.'
    },
    iconInfo: {
      title: 'Com dibuixar icones',
      description1:
        "En el teu CSV crea una columna i posa-hi el nom de la icona que vols dibuixar. Pots deixar la cel·la buida quan no vulguis que es mostri per a certs punts. Quan la columna s'anomena",
      code: 'icon',
      description2: " kepler.gl crearà automàticament una capa d'icones.",
      example: 'Exemple:',
      icons: 'Icones'
    },
    polygonInfo: {
      title: "Crea una capa de polígons a partir d'entitats GeoJSON",
      titleTable: 'Crea un camí a partir de punts',
      description:
        'Els polígons es poden crear a partir de\n__1. Una col·lecció d’entitats GeoJSON (Feature Collection)__\n__2. Un CSV amb una columna de geometria__\n\n### 1. Crea polígons a partir d’un fitxer GeoJSON\n\nQuan carregues un fitxer GeoJSON que conté una FeatureCollection, es crea automàticament una capa de polígons\n\nExemple de GeoJSON\n```json\n{\n  "type": "FeatureCollection",\n  "features": [{\n      "type": "Feature",\n      "geometry": {\n          "type": "Point",\n          "coordinates": [102.0, 0.5]\n      },\n      "properties": {\n          "prop0": "value0"\n      }\n  }, {\n      "type": "Feature",\n      "geometry": {\n          "type": "LineString",\n          "coordinates": [\n              [102.0, 0.0],\n              [103.0, 1.0],\n              [104.0, 0.0],\n              [105.0, 1.0]\n          ]\n      },\n      "properties": {\n        "prop0": "value0"\n      }\n  }]\n}\n```\n\n### 2. Crea polígons a partir d’una columna de geometria d’una taula CSV\nLes geometries (Polygon, Point, LineString, etc.) es poden incrustar en un CSV com a cadena amb format `GeoJSON` o `WKT`.\n\n#### 2.1 Cadena `GeoJSON`\nExemple de data.csv amb una cadena `GeoJSON`\n```txt\nid,_geojson\n1,"{""type"":""Polygon"",""coordinates"":[[[-74.158491,40.835947],[-74.157914,40.83902]]]}"\n```\n\n#### 2.2 Cadena `WKT`\nExemple de data.csv amb una cadena `WKT`\nLa representació [Well-Known Text (WKT)](https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format) dels valors de geometria està pensada per intercanviar dades de geometria en format ASCII.\n\nExemple de data.csv amb WKT\n```txt\nid,_geojson\n1,"POLYGON((0 0,10 0,10 10,0 10,0 0),(5 5,7 5,7 7,5 7, 5 5))"\n```\n',
      descriptionTable: `Els camins es poden crear unint una llista de punts de latitud i longitud, ordenant per un camp d'índex (p.ex. marca de temps) i agrupant per identificadors únics.

  ### Columnes de la capa:
  - **id**: - *obligatori*&nbsp;- Una columna \`id\` s'utilitza per agrupar punts. Els punts amb el mateix id s'uniran en un únic camí.
  - **lat**: - *obligatori*&nbsp;- La latitud del punt
  - **lon**: - *obligatori*&nbsp;- La longitud del punt
  - **alt**: - *opcional*&nbsp;- L'altitud del punt
  - **sort by**: - *opcional*&nbsp;- Una columna \`sort by\` s'utilitza per ordenar els punts; si no s'especifica, els punts s'ordenaran per índex de fila.
`,
      exampleTable: 'Exemple de CSV'
    },
    storageMapViewer: {
      lastModified: 'Darrera modificació fa {lastUpdated}',
      back: 'Enrere'
    },
    overwriteMap: {
      title: 'Desant mapa...',
      alreadyExists: 'ja existeix a {mapSaved}. El vols sobreescriure?'
    },
    loadStorageMap: {
      back: 'Enrere',
      goToPage: 'Ves a la teva pàgina {displayName} de Kepler.gl',
      storageMaps: 'Emmagatzematge / Mapes',
      noSavedMaps: 'Cap mapa desat encara',
      searchMaps: 'Cerca mapes desats per títol',
      noMatchingMaps: 'Cap mapa desat coincideix amb la cerca',
      foursquareStorageMessage:
        "Només es mostren aquí els mapes desats amb l'opció Kepler.gl > Desar > Emmagatzematge de Foursquare"
    }
  },
  header: {
    visibleLayers: 'Capes visibles',
    layerLegend: 'Llegenda de capes',
    annotations: 'Anotacions',
    charts: 'Gràfics'
  },
  interactions: {
    tooltip: 'Informació emergent',
    brush: 'Pinzell',
    coordinate: 'Coordenades',
    annotation: 'Anotacions',
    addAnnotation: 'Afegeix una anotació',
    measureDistance: 'Mesura la distància',
    showAnnotations: 'Mostra les anotacions',
    hideAnnotations: 'Amaga les anotacions',
    copyCoordinate: 'Copia les coordenades',
    coordinateCopied: 'Copiat',
    locationInfo: 'Informació de la ubicació',
    locationInfoLoading: 'Cercant la ubicació…',
    locationInfoEmpty: "No s'ha trobat cap ubicació",
    locationInfoError: 'La cerca ha fallat. Torna-ho a provar',
    copyLocation: 'Copia la ubicació',
    geocoder: 'Geocodificador',
    mapInfo: 'Informació del mapa',
    additionalAttributions: 'Atribució addicional',
    attributionLabel: 'Etiqueta del crèdit',
    attributionDetails: 'URL o informació addicional (opcional)',
    addAttribution: 'Afegeix una atribució',
    editAttribution: 'Edita {title}',
    removeAttribution: 'Elimina {title}',
    mapInfoHint: 'El nom i la descripció es mostren en una targeta a la dreta del mapa.',
    mapInfoName: 'Nom',
    mapInfoDescription: 'Descripció',
    mapInfoDescriptionHelp: 'Afegeix un enllaç amb [etiqueta](https://example.com).',
    legend: 'Llegenda',
    legendHint: 'Tria quines capes apareixen a la llegenda. Les capes segueixen al mapa.',
    legendEmpty: 'Afegeix una capa per triar què apareix a la llegenda.',
    legendHiddenByGroup: 'Oculta perquè un grup està exclòs de la llegenda',
    legendHighlightRanges: 'Ressalta el rang seleccionat',
    legendFadeOtherLayers: 'Esvaeix també les altres capes',
    legendHideInvisible: 'No mostris les capes ocultes a la llegenda',
    legendAllLayers: 'Totes les capes',
    fadeOnZoom: 'Esvaïment amb el zoom',
    fadeOnZoomHint: 'Defineix un rang de zoom per esvair capes i anotacions.',
    fadeOnZoomAdd: 'Afegeix un controlador',
    fadeOnZoomLayers: 'Capes i anotacions',
    fadeOnZoomAppear: 'Aparició',
    fadeOnZoomFullStart: 'Inici de visibilitat total',
    fadeOnZoomFullEnd: 'Fi de visibilitat total',
    fadeOnZoomDisappear: 'Desaparició',
    fadeOnZoomDelete: 'Elimina el controlador'
  },
  camera: {
    enableBookmarks: 'Activa els marcadors',
    copyCoordinates: 'Copia les coordenades',
    copiedCoordinates: 'Coordenades copiades',
    copyFailed: 'No s’han pogut copiar les coordenades',
    animation: 'Animació de càmera',
    animationAndBookmarks: 'Animació i marcadors',
    animationHint: 'Anima el mapa entre vistes desades.',
    enableAnimation: 'Activa l’animació de càmera',
    stop: 'Parada',
    stopName: 'Nom de la parada',
    stopTrack: 'Parades de l’animació',
    holdSegment: 'Espera',
    travelSegment: 'Desplaçament',
    pickCurrentLocation: 'Tria la ubicació actual',
    currentView: 'Vista actual',
    addStop: 'Afegeix una parada',
    endOfTour: 'Fi del recorregut',
    hold: 'Espera (s)',
    travel: 'Desplaçament a la següent (s)',
    travelToFirst: 'Desplaçament a la primera (s)',
    loop: 'Torna a la primera parada en bucle',
    duplicate: 'Duplica',
    goToStop: 'Ves a la parada',
    scrub: 'Temps del recorregut de càmera',
    elapsed: 'Temps transcorregut',
    duration: 'Durada del recorregut',
    pause: 'Pausa',
    play: 'Reprodueix',
    restart: 'Reinicia',
    bookmarks: 'Marcadors',
    bookmark: 'Marcador',
    bookmarkName: 'Nom del marcador',
    reorderBookmark: 'Reordena el marcador',
    captureBookmark: 'Afegeix un marcador',
    bookmarksHint: 'Desa vistes per tornar-hi més tard.',
    singleMap: 'Utilitza un únic mapa 2D o 3D per editar les vistes de càmera.',
    goTo: 'Ves-hi',
    updateView: 'Actualitza la vista',
    up: 'Amunt',
    down: 'Avall',
    delete: 'Esborra'
  },
  layerBlending: {
    title: 'Combinació de capes',
    additive: 'additiva',
    normal: 'normal',
    subtractive: 'sostractiva'
  },
  overlayBlending: {
    title: 'Combinació de superposició del mapa',
    description: 'Combina les capes amb el mapa base perquè ambdós siguin visibles.',
    screen: 'mapa base fosc',
    normal: 'normal',
    darken: 'mapa base clar'
  },
  columns: {
    title: 'Columnes',
    lat: 'lat',
    lng: 'lon',
    altitude: 'altitud',
    alt: 'altitud',
    id: 'id',
    timestamp: 'temps',
    icon: 'icona',
    angle: 'angle (graus)',
    geojson: 'geojson',
    geoarrow: 'geoarrow',
    geoarrow0: 'geoarrow origen',
    geoarrow1: 'geoarrow destinació',
    token: 'token',
    sortBy: 'ordenar per',
    neighbors: 'veïns',
    arc: {
      lat0: 'lat origen o id hex',
      lng0: 'lng origen o id hex',
      lat1: 'lat destinació o id hex',
      lng1: 'lng destinació o id hex'
    },
    line: {
      alt0: 'altitud origen',
      alt1: 'altitud destinació'
    },
    grid: {
      worldUnitSize: 'Mida de malla (km)'
    },
    hexagon: {
      worldUnitSize: "Radi d'hexàgon (km)"
    },
    contour: {
      lat: 'Latitud',
      lng: 'Longitud',
      value: 'Valor',
      weight: 'Pes',
      density: 'Recompte de punts'
    },
    hex_id: 'id hex',
    flowField: {
      u: 'U (cap a l’est)',
      v: 'V (cap al nord)',
      speed: 'Velocitat',
      direction: 'Direcció (des de)'
    },
    flow: {
      source: {
        lat: 'lat origen',
        lng: 'lng origen',
        name: 'nom origen',
        h3: 'H3 origen'
      },
      target: {
        lat: 'lat destinació',
        lng: 'lng destinació',
        name: 'nom destinació',
        h3: 'H3 destinació'
      },
      count: 'recompte'
    }
  },
  color: {
    customPalette: 'Paleta personalitzada',
    hexColors: 'Colors hexadecimals',
    hexColorsInvalid: 'Introdueix colors hexadecimals de sis dígits separats per comes o espais.',
    hexColorsCount: 'Introdueix entre 2 i {max} colors.',
    hexColorsMatch:
      'Introdueix {count} colors perquè coincideixin amb els intervals de color existents.',
    hexColorsLabelConflict:
      'Conserva els intervals amb etiquetes de llegenda personalitzades i utilitza-hi colors diferents.',
    steps: 'passos',
    type: 'tipus',
    colorBlindSafe: 'Segur per a daltònics',
    reversed: 'invertida',
    disableStepReason:
      'No es pot canviar el nombre de passos amb talls de color personalitzats, utilitza la paleta personalitzada per editar els passos',
    preset: 'Colors predefinits',
    picker: 'Selector de color'
  },
  scale: {
    colorScale: 'Escala de color',
    sizeScale: 'Escala de mida',
    strokeScale: 'Escala de traç',
    strokeColorScale: 'Escala de color de traç',
    fillPatternScale: 'Escala de trama',
    scale: 'Escala'
  },
  fileUploader: {
    message: 'Arrossega i deixa anar els teus arxius aquí',
    chromeMessage:
      "*Els arxius s'analitzen al navegador. Els arxius grans poden esgotar la memòria; utilitza un conjunt de mosaics per a conjunts de dades molt grans.",
    disclaimer:
      "*kepler.gl és una aplicació del costat del client que no utilitza cap servidor. Les dades només existeixen a la teva màquina/navegador. No s'envien dades ni mapes a cap servidor.",
    configUploadMessage:
      "Carrega un arxiu compatible o un mapa desat en **Json**. Més informació sobre [**formats d'arxiu compatibles**]",
    replaceUploadMessage:
      'Carrega un fitxer compatible. Més informació sobre els [**formats de fitxer compatibles**]',
    browseFiles: 'explora els teus arxius',
    uploading: 'Carregant',
    downloading: 'Descarregant',
    fileNotSupported: "L'arxiu {errorFiles} no és compatible.",
    or: 'o',
    dropMessage: 'Arrossega i deixa anar els teus arxius aquí, {browse}, o',
    toAdd: 'Per afegir al mapa',
    includeDataset: 'Inclou {name}',
    largeDataset: 'Gran',
    largeDatasetWarning:
      'Aquest conjunt de dades és gran. Pot esgotar la memòria, la creació de capes pot trigar molt i la renderització pot anar lenta.',
    columnTypes: 'Tipus de columna',
    changeColumnTypes: 'Canvia els tipus de columna de {name}',
    applyColumnTypes: 'Aplica',
    unconvertedValues:
      '{count, plural, one {# valor no s’ajusta al tipus de la seva columna i quedarà buit} other {# valors no s’ajusten al tipus de la seva columna i quedaran buits}}',
    readyToAdd: '{size} - Fitxer a punt per afegir al mapa',
    readyToAddNoSize: 'Fitxer a punt per afegir al mapa',
    loadingProgress: 'S’està carregant ({loaded} / {total})',
    loading: 'Carregant...',
    unableToLoad: 'No s’ha pogut carregar el fitxer',
    unsupported: 'Tipus o format de fitxer no compatible',
    addImageSeparately: 'Deixa anar les imatges d’una en una per afegir-les com a mapa de bits',
    addFilesBeforeImage:
      'Afegeix primer els altres fitxers i després deixa anar aquesta imatge tota sola',
    urlPlaceholder: 'Introdueix l’URL del conjunt de dades',
    fetch: 'Carrega',
    addUrl: 'Afegeix',
    format: 'Format',
    formatAuto: 'Automàtic',
    cors: 'L’URL ha de permetre [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS).'
  },
  tilesetSetup: {
    header: 'Configura mosaics vectorials',
    rasterTileHeader: 'Configura mosaics ràster',
    addTilesetText: 'Afegeix un conjunt de mosaics'
  },
  geocoder: {
    title: 'Introdueix una adreça o coordenades, ex. 37.79,-122.40',
    limitSearch: 'Limita la cerca a la vista',
    showLocationInfo: 'Informació de la ubicació al menú del mapa',
    pinColor: 'Color de l’agulla',
    focusMode: 'Enfocament del resultat',
    focusModes: {fitBounds: 'Ajusta a l’àrea del resultat', centerPin: 'Centra en l’agulla'}
  },
  fieldSelector: {
    reorderField: 'Reordena {field}',
    clearAll: 'Esborra-ho tot',
    formatting: 'Format'
  },
  compare: {
    modeLabel: 'Mode Comparació',
    typeLabel: 'Tipus de Comparació',
    types: {
      absolute: 'Absoluta',
      relative: 'Relativa'
    }
  },
  mapAttribution: {sourceCredits: 'Crèdits de les fonts'},
  mapPopover: {
    primary: 'Principal',
    editValues: 'Edita els valors',
    invalidValue: 'Introduïu un valor vàlid ({type})',
    bandValues: 'Valors de les bandes',
    rgbaChannels: 'Canals RGBA',
    reportedValues: 'Valors notificats',
    variableOverTime: '{variable} al llarg del temps',
    loadingSeries: 'S’està carregant la sèrie temporal…',
    partialSeries:
      'Es mostren {count, number} de {total, number} passos de temps al voltant de l’hora actual.',
    emptySeries: 'No hi ha dades en aquesta ubicació.',
    failedSeries: 'No s’ha pogut carregar la sèrie temporal.',
    variableByDimension: '{variable} per {dimension}',
    partialProfile:
      'Es mostren {count, number} de {total, number} nivells al voltant del nivell actual.',
    loadingProfile: 'S’està carregant el perfil…',
    failedProfile: 'No s’ha pogut carregar el perfil.'
  },
  density: 'densitat',
  'Bug Report': "Informe d'errors",
  'User Guide': "Guia d'usuari",
  Save: 'Desa',
  Share: 'Comparteix',
  flow: {
    tooltip: {
      location: {
        name: 'Nom',
        incomingCount: 'Entrants',
        outgoingCount: 'Sortints',
        internalCount: 'Interns'
      },
      flow: {
        sourceName: 'Origen',
        targetName: 'Destinació',
        count: 'Recompte'
      }
    }
  },
  jsonEditor: {
    apply: 'Aplica',
    format: 'Formata',
    reset: 'Restableix',
    configApplied: 'Configuració aplicada',
    applyFailed: 'No s’ha pogut aplicar la configuració',
    textarea: 'Configuració JSON'
  },
  mapLegend: {
    min: 'Mín.',
    max: 'Màx.',
    layers: {
      contour: {levels: 'Nivells de les isolínies'},
      line: {
        singleColor: {
          sourceColor: 'Origen',
          targetColor: 'Destinació'
        }
      },
      arc: {
        singleColor: {
          sourceColor: 'Origen',
          targetColor: 'Destinació'
        }
      },
      default: {
        singleColor: {
          color: 'Color de farciment',
          strokeColor: 'Contorn'
        }
      }
    }
  }
};
