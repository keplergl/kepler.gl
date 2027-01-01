// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    model: 'modelo',
    intensity: 'intensidad',
    weight: 'peso',
    label: 'etiqueta',
    fillColor: 'color de relleno',
    color: 'color',
    coverage: 'cobertura',
    strokeColor: 'color de trazo',
    radius: 'radio',
    outline: 'contorno',
    stroke: 'trazo',
    density: 'densidad',
    height: 'altura',
    elevationOffset: 'desplazamiento de elevación',
    fillPattern: 'patrón',
    sum: 'suma',
    pointCount: 'Recuento de puntos'
  },
  placeholder: {
    search: 'Búsqueda',
    selectField: 'Selecciona un campo',
    yAxis: 'Eje Y',
    selectType: 'Selecciona un Tipo',
    selectValue: 'Selecciona un Valor',
    enterValue: 'Introduce un valor',
    empty: 'vacío',
    selectLayer: 'Selecciona una capa',
    endTimeField: 'Selecciona hora de fin'
  },
  misc: {
    by: '',
    valuesIn: 'Valores en',
    valueEquals: 'Valor igual a',
    dataSource: 'Fuente de datos',
    brushRadius: 'Radio del pincel (km)',
    showBrush: 'Mostrar pincel',
    brushArcLineEndpoints: 'Extremos de arcos y líneas',
    brushEndpoints: {source_target: 'Ambos', source: 'Inicio', target: 'Fin'},
    empty: ' '
  },
  mapLayers: {
    title: 'Capas del mapa',
    label: 'Etiqueta',
    road: 'Carretera',
    border: 'Frontera',
    building: 'Edificio',
    water: 'Agua',
    land: 'Tierra',
    '3dBuilding': 'Edificio 3D',
    background: 'Fondo',
    atmosphere: 'Atmósfera',
    hugeHalo: 'Halo gigante',
    hugeHaloRadius: 'Radio del halo',
    hugeHaloOpacity: 'Opacidad del halo',
    basemap: 'Mapa base',
    adminBorders: 'Fronteras administrativas',
    terminator: 'Día/noche',
    sunAzimuth: 'Acimut solar',
    surface: 'Superficie del globo',
    stars: 'Estrellas'
  },
  panel: {
    text: {
      label: 'Etiquetas',
      labelWithId: 'Etiqueta {labelId}',
      fontSize: 'Tamaño de fuente',
      angleField: 'Campo de rotación (grados)',
      fontWeight: 'Peso de fuente',
      fontColor: 'Color de fuente',
      backgroundColor: 'Color de fondo',
      textAnchor: 'Anclaje del texto',
      alignment: 'Alineación',
      position: {
        label: 'Posición',
        aboveLeft: 'Arriba a la izquierda',
        above: 'Arriba',
        aboveRight: 'Arriba a la derecha',
        left: 'A la izquierda',
        center: 'Centro',
        right: 'A la derecha',
        belowLeft: 'Abajo a la izquierda',
        below: 'Abajo',
        belowRight: 'Abajo a la derecha'
      },
      addMoreLabel: 'Añadir etiqueta',
      showSettings: 'Mostrar la configuración de las etiquetas',
      hideSettings: 'Ocultar la configuración de las etiquetas',
      removeLabel: 'Eliminar la etiqueta del campo {field}',
      changeField: 'Cambiar el campo {field}',
      font: 'Fuente',
      outlineWidth: 'Ancho del contorno',
      outlineColor: 'Color del contorno',
      collisionEnabled: 'Ocultar etiquetas superpuestas'
    }
  },
  sidebar: {
    togglePanel: 'Panel lateral',
    panels: {
      layer: 'Capas',
      filter: 'Filtros',
      interaction: 'Interacciones',
      basemap: 'Mapa base',
      annotation: 'Anotaciones'
    },
    panelViewToggle: {
      list: 'Ver Lista',
      byDataset: 'Ver por Conjunto de datos'
    }
  },
  layer: {
    showTilesetBounds: 'Mostrar límites del conjunto de mosaicos',
    tilesetExtent: 'Extensión del conjunto de mosaicos',
    debug: 'Depuración',
    tilesetBoundsDescription:
      'Solo la extensión indicada en los metadatos. Puede haber mosaicos vacíos dentro de estos límites o en algunos niveles de zoom; los filtros no modifican este contorno.',
    pmtilesBoundsDescription:
      'Gris: límites de los metadatos. Azul: cobertura de los mosaicos indexados, que se atenúa al acercar el zoom. La cobertura puede estar incompleta; no se comprueba el contenido de los mosaicos.',
    tilesetZoomRange: 'Niveles de zoom del archivo: {min}–{max}',
    tilesetBoundsUnavailable: 'Los metadatos de este conjunto de mosaicos no incluyen los límites.',
    required: 'Requerido*',
    columnModesSeparator: 'O',
    radius: 'Radio',
    color: 'Color',
    fillColor: 'Color de relleno',
    outline: 'Contorno',
    weight: 'Peso',
    propertyBasedOn: '{property} basado en',
    coverage: 'Cobertura',
    stroke: 'Trazo',
    strokeWidth: 'Grosor de trazo',
    hoverOutlineWidth: 'Grosor del contorno al pasar el cursor',
    strokeColor: 'Color de trazo',
    polygonOutlineElevationOffsetHint:
      'Los contornos de los polígonos se ocultan cuando hay un desplazamiento de elevación.',
    polygonOutlineHeightHint:
      'Los contornos de los polígonos se ocultan cuando la altura está activada. Usa Mostrar estructura alámbrica para delinear los polígonos extruidos.',
    basic: 'Básico',
    tooltipFields: 'Campos de la información emergente',
    customTooltipFields: 'Usar campos específicos de la capa',
    trailLength: 'Longitud de la estela',
    trailLengthDescription: 'Número de segundos hasta que el recorrido desaparezca por completo',
    newLayer: 'nueva capa',
    elevationByDescription: 'Si está desactivado, la altura se basa en el recuento de puntos',
    colorByDescription: 'Si está desactivado, el color se basa en el recuento de puntos',
    aggregateBy: '{field} agregado por',
    '3DModel': 'Modelo 3D',
    '3DModelURL': 'URL del modelo 3D personalizado',
    '3DModelURLDescription': 'URL de un archivo .glb o .glTF con el modelo 3D.',
    '3DModelSourceModel': 'Modelo',
    '3DModelSourceUrl': 'URL',
    '3DModelSourceFile': 'Archivo local',
    '3DModelFile': 'Elegir archivo',
    '3DModelOptions': 'Opciones del modelo 3D',
    '3DModelByValueDescription':
      'Cada valor usa el modelo que nombra (un modelo de la galería o una URL http(s)) o el asignado abajo. Los demás valores usan el modelo de arriba.',
    '3DModelByValueLimit':
      'El campo pide {count} modelos. Se muestran los {limit} más usados; los demás puntos usan el modelo de arriba.',
    '3DModelByValueAdd': 'Añadir modelo',
    '3DModelByValueRemove': 'Eliminar modelo',
    '3DModelByValueScale': 'Multiplicador del tamaño del modelo',
    service: 'Servicio',
    layer: 'Capa',
    appearance: 'Apariencia',
    apiKey: 'Token de acceso',
    apiKeyPlaceholder: 'Introduce un nuevo token de acceso',
    apiKeyHint:
      'El token actual está oculto. Introduce uno nuevo y pulsa Intro para volver a cargar esta capa.',
    tile3dTokenError:
      'No se pudieron cargar los mosaicos 3D. Es posible que el token de acceso falte, no sea válido o haya caducado. Actualízalo en la configuración de la capa.',
    tile3dTokenErrorField:
      'No se pudieron cargar los mosaicos 3D. Es posible que el token de acceso falte, no sea válido o haya caducado. Introduce un nuevo token de acceso abajo.',
    tile3dLoadError:
      'No se pudieron cargar los mosaicos 3D. Comprueba la URL del conjunto de mosaicos e inténtalo de nuevo.',
    bounds: 'Límites',
    variable: 'Variable',
    dimensions: 'Dimensiones',
    imageSource: 'Origen de la imagen',
    alignment: 'Alineación',
    placement: 'Colocación',
    uniqueIdField: 'Campo ID único',
    hideNulls: 'Ocultar valores nulos',
    hideNullsDescription:
      'Cuando está activado, las entidades sin valor de color de relleno se ocultan. Cuando está desactivado, se muestran en gris.',
    type: {
      point: 'punto',
      arc: 'arco',
      line: 'línea',
      grid: 'malla',
      hexbin: 'agrupación hexagonal',
      polygon: 'polígono',
      geojson: 'geojson',
      cluster: 'clúster',
      donut: 'Anillo',
      icon: 'icono',
      heatmap: 'mapa de calor',
      contour: 'isolíneas',
      voronoi: 'Mosaico de Voronoi',
      hexagon: 'hexágono',
      hexagonid: 'H3',
      trip: 'viaje',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'campo de flujo',
      emitter: 'emisor de partículas',
      '3d': '3D',
      flow: 'flujo',
      vectortile: 'mosaico vectorial',
      rastertile: 'mosaico ráster',
      wms: 'WMS',
      arcgisimage: 'Imagen ArcGIS',
      tile3d: 'mosaico 3D',
      bitmap: 'mapa de bits',
      zarr: 'Zarr'
    },
    wms: {
      hover: 'Valor:'
    },
    layerUpdateError:
      'Se produjo un error durante la actualización de la capa: {errorMessage}. Asegúrese de que el formato de los datos de entrada sea válido.',
    interaction: 'Interacción',
    heatmap: 'Mapa de calor',
    aggregation: 'Agregación'
  },
  layerVisConfigs: {
    dashedLines: 'Trazos discontinuos',
    dashLength: 'Longitud del guion',
    dashLengthDescription: 'Longitud de cada guion, como múltiplo de la mitad del grosor de trazo.',
    gapLength: 'Longitud del espacio',
    gapLengthDescription: 'Espacio entre guiones, como múltiplo de la mitad del grosor de trazo.',
    fillPattern: 'Patrón de relleno',
    fillPatternSpacing: 'Espaciado del patrón',
    fillPatternSpacingDescription: 'Espacio entre las líneas o los puntos del patrón, en píxeles.',
    fillPatternThickness: 'Grosor del patrón',
    fillPatternThicknessDescription:
      'Grosor de las líneas o diámetro de los puntos del patrón, en píxeles.',
    fillPatternAngle: 'Rotación del patrón',
    fillPatternBackground: 'Relleno detrás del patrón',
    fillPatternRange: 'Patrones',
    modelRange: 'Modelos',
    fillPatternOtherValues: 'Otros valores',
    fillPatternAdd: 'Añadir patrón',
    fillPatternRemove: 'Eliminar patrón',
    fillPatternTypes: {
      solid: 'Sólido',
      diagonal: 'Líneas diagonales (/)',
      backDiagonal: 'Líneas diagonales (\\)',
      crossHatch: 'Rayado cruzado',
      horizontal: 'Líneas horizontales',
      vertical: 'Líneas verticales',
      grid: 'Cuadrícula',
      dots: 'Puntos'
    },
    donut: {
      composition: 'Composición',
      description:
        'Elige de 1 a 6 campos numéricos no negativos que representen partes comparables de un todo. Un solo campo rellena el anillo con su color; varios campos muestran su proporción del total. Los valores ausentes cuentan como cero. Los valores no válidos se ignoran y se contabilizan en la información emergente. Los totales iguales a cero se ocultan.',
      addField: 'Añadir campo numérico',
      missingFields:
        'Un campo seleccionado no existe o ya no es numérico. Elige otro campo que lo sustituya.',
      color: 'Color de {field}',
      label: 'Etiqueta de {field}',
      remove: 'Eliminar {field}',
      showTotal: 'Mostrar el total en el centro',
      total: 'Total de los campos seleccionados',
      pointCount: 'Puntos',
      cluster: 'Clúster',
      aggregationDescription:
        'Combina los puntos cercanos al alejar el zoom. Los campos seleccionados se suman antes de calcular las proporciones. Los filtros se aplican antes de agrupar. Los valores ausentes cuentan como cero. Los valores no válidos se ignoran en cada campo y se contabilizan en la información emergente. Los grupos con total cero se ocultan.',
      empty: 'El total es cero; no hay composición que mostrar.',
      missing:
        'Un campo seleccionado no está disponible; no se pueden calcular las proporciones ni el total.',
      ignoredValues:
        '{count, plural, one {# valor no válido ignorado.} other {# valores no válidos ignorados.}}',
      invalid:
        'Los valores superan el rango numérico admitido; las proporciones y el total no están disponibles.'
    },
    voronoi: {
      bounds: 'Límites de las celdas',
      boundsPadding: 'Margen de los límites (%)',
      boundsPaddingDescription:
        'Amplía los límites del conjunto de datos por cada lado. Las celdas representan los puntos más cercanos en la proyección del mapa, no áreas de influencia por tiempo de viaje.'
    },
    angle: 'Ángulo',
    strokeWidth: 'Ancho del trazo (píxeles)',
    strokeWidthRange: 'Rango del ancho del trazo',
    radius: 'Radio',
    enterCustomValue: 'Introducir valor personalizado',
    useSlider: 'Usar control deslizante',
    sliderAction: '{action}: {setting}',
    fixedRadius: 'Radio fijo en metros',
    fixedRadiusDescription: 'Convertir el radio en radio absoluto en metros, p. ej. 5 a 5 metros',
    radiusRange: 'Rango de radio',
    clusterRadius: 'Radio del clúster en píxeles',
    clusterRadiusInMeters: 'Usar metros',
    clusterRadiusInMetersDescription:
      'Agrupa los puntos por distancia sobre el terreno, independientemente del zoom. Los valores del radio en píxeles y en metros se guardan por separado.',
    clusterRadiusMeters: 'Radio del clúster en metros',
    radiusRangePixels: 'Rango del radio en píxeles',
    minClusterSize: 'Mínimo de puntos por clúster',
    minClusterSizeDescription:
      'Oculta los clústeres con menos puntos que este valor, p. ej. 2 elimina los de un solo punto',
    billboard: 'Modo cartel',
    billboardDescription: 'Oriente la geometría hacia la cámara',
    fadeTrail: 'Desvanecer estela',
    useShortestPath: 'Usar la ruta más corta',
    useShortestPathDescription:
      'Usa el intervalo de longitud más corto entre puntos consecutivos del viaje.',
    opacity: 'Opacidad',
    imageUrl: 'URL de la imagen',
    showBounds: 'Mostrar límites',
    editBounds: 'Mover / redimensionar imagen',
    alignMode: 'Alinear con el mapa',
    bitmapRotation: 'Rotación',
    editWarp: 'Editar malla de deformación',
    bitmapWarpHelp:
      'Arrastra un punto de la malla para hacerlo coincidir con un punto de referencia. Arrastra el control azul situado sobre la malla para girar la imagen.',
    refineBitmapGrid: 'Refinar a 5 × 5',
    resetBitmapGrid: 'Restablecer deformación',
    bitmapEditMode: 'Editar en el mapa',
    bitmapEditOff: 'Desactivado',
    bitmapEditMove: 'Mover',
    bitmapEditAlign: 'Alinear',
    bitmapEditWarp: 'Deformar',
    bitmapMoveHelp:
      'Arrastra una esquina amarilla para redimensionar la imagen o el control central para moverla.',
    bitmapFitToView: 'Ajustar a la vista',
    bitmapFitToHalfView: 'Ajustar a media vista',
    boundsWest: 'Oeste',
    boundsSouth: 'Sur',
    boundsEast: 'Este',
    boundsNorth: 'Norte',
    pointSize: 'Tamaño del punto',
    point: {
      drawOrder: 'Orden de dibujo',
      drawOrderField: 'Valores más altos encima',
      visual: 'Aspecto visual',
      glow: 'Resplandor',
      glowExtent: 'Extensión',
      glowExtentDescription: 'Radio del halo como múltiplo del radio del punto.',
      glowStrength: 'Intensidad',
      pulseRipple: 'Pulso / Onda',
      pulseMode: 'Efecto',
      pulse: 'Pulso',
      ripple: 'Onda',
      pulseSpeed: 'Velocidad (ciclos/s)',
      pulseTrigger: 'Activación',
      continuous: 'Continua',
      event: 'A la hora del evento',
      pulseTimeField: 'Marca de tiempo del evento',
      fillOpacityField: 'Opacidad basada en',
      fillOpacityScale: 'Escala de opacidad',
      fillOpacityLinear: 'Lineal',
      fillOpacityRaw: 'Sin procesar (0–1)',
      fillOpacityRange: 'Rango de opacidad (%)',
      pulseDuration: 'Duración (segundos de la línea de tiempo)',
      pulseFilterMissing:
        'Añade un filtro de animación activado en la línea de tiempo, sobre la misma columna de marca de tiempo, para reproducir este efecto.',
      pulseExpansion: 'Expansión',
      pulseExpansionDescription: 'Radio máximo como múltiplo del radio del punto.'
    },
    coverage: 'Cobertura',
    outline: 'Contorno',
    colorRange: 'Rango de color',
    zarrRescale: 'Rango de valores',
    zarrVariable: 'Variable',
    zarrAxis: 'Eje de la línea de tiempo',
    zarrFrame: 'Fotograma de la línea de tiempo',
    zarrDimensionIndexes: 'Dimensiones',
    stroke: 'Trazo',
    strokeColor: 'Color de trazo',
    strokeColorRange: 'Rango de color de trazo',
    targetColor: 'Color destino',
    sourceOpacity: 'Opacidad de origen',
    targetOpacity: 'Opacidad de destino',
    targetArrow: 'Flecha de destino',
    targetArrowDescription: 'Dibuja una punta de flecha al final de cada arco o línea',
    targetArrowShape: 'Forma de la flecha',
    targetArrowSize: 'Tamaño de la flecha',
    colorAggregation: 'Agregación de color',
    heightAggregation: 'Agregación de la altura',
    weightAggregation: 'Agregación del peso',
    heatmap: {
      surface: 'Superficie 3D',
      surfaceHeight: 'Altura máxima (m)',
      surfaceHeightDescription:
        'Altura máxima de la superficie en metros, independiente de la intensidad. Inclina el mapa para ver la superficie. La altura representa la densidad, no la elevación del terreno.',
      surfaceLighting: 'Sombreado de la superficie',
      surfaceContours: 'Isolíneas de la superficie',
      surfaceContourStep: 'Intervalo entre isolíneas',
      surfaceContourStepDescription:
        'Intervalo de densidad entre isolíneas. Los valores más bajos muestran más líneas.'
    },
    resolutionRange: 'Rango de resolución',
    sizeScale: 'Escala de tamaño',
    worldUnitSize: 'Tamaño de la unidad del mundo',
    elevationScale: 'Escala de elevación',
    elevationOffset: 'Desplazamiento de elevación',
    elevationOffsetDescription:
      'Eleva los polígonos extruidos del suelo (mismas unidades que la altura)',
    elevationOffsetRange: 'Rango de desplazamiento de elevación',
    enableElevationZoomFactor: 'Usar factor de zoom de elevación',
    enableElevationZoomFactorDescription:
      'Ajuste la altura / elevación según el factor de zoom actual',
    enableHeightZoomFactor: 'Usar factor de zoom de altura',
    heightScale: 'Escala de altura',
    coverageRange: 'Rango de cobertura',
    highPrecisionRendering: 'Representación de alta precisión',
    highPrecisionRenderingDescription: 'La alta precisión reducirá el rendimiento',
    height: 'Altura',
    heightDescription:
      'Haz clic en el botón de arriba a la derecha del mapa para cambiar a vista 3D',
    fill: 'Relleno',
    enablePolygonHeight: 'Activar la altura del polígono',
    showWireframe: 'Mostrar estructura alámbrica',
    weightIntensity: 'Intensidad de peso',
    intensity: 'Intensidad',
    threshold: 'Umbral',
    zoomScale: 'Escala de zoom',
    heightRange: 'Rango de alturas',
    heightMultiplier: 'Multiplicador de altura',
    fixedHeight: 'Altura fija',
    fixedHeightDescription: 'Usar altura sin modificaciones',
    zeroCountHeight: 'Iniciar las alturas por recuento en cero',
    zeroCountHeightDescription:
      'Hace que la altura de los hexágonos sea proporcional al recuento de puntos.',
    invertHeight: 'Invertir altura',
    invertHeightDescription: 'Asigna la mayor altura a los valores más bajos',
    fixedElevation: 'Elevación fija',
    fixedElevationDescription: 'Usar el desplazamiento de elevación sin modificaciones',
    allowHover: 'Mostrar descripción emergente',
    allowHoverDescription:
      'Mostrar u ocultar la descripción emergente al pasar el cursor sobre las entidades de la capa',
    flow: {
      fade: 'Desvanecimiento',
      fadeEnabled: 'Desvanecimiento',
      fadeAmount: 'Cantidad de desvanecimiento',
      display: 'Visualización',
      renderingMode: 'Estilo de línea',
      renderingModes: {
        straight: 'Recta',
        curved: 'Curva',
        'animated-straight': 'Animada'
      },
      adaptiveScalesEnabled: 'Escalas adaptativas',
      clusteringEnabled: 'Agrupación',
      lineThicknessScale: 'Grosor de línea',
      lineCurviness: 'Curvatura',
      locationTotalsEnabled: 'Totales de ubicación',
      maxTopFlowsDisplayNum: 'Máx. flujos principales'
    },
    contour: {
      surface: 'Superficie',
      enable3d: 'Superficie 3D',
      enable3dDescription:
        'Proyecta los rellenos y contornos de las isolíneas sobre la superficie suavizada.',
      elevationScale: 'Multiplicador de elevación',
      elevationScaleDescription:
        'Con 1×, el relieve suavizado entre el mínimo y el máximo equivale al 10 % de la dimensión más larga de la malla. Los umbrales se mantienen en las unidades originales de los datos.',
      levelsGroup: 'Niveles de isolíneas',
      fillGroup: 'Relleno',
      colorByLevel: 'Colorear por nivel',
      customOutlineColor: 'Color de contorno personalizado',
      weightDescription:
        'Calcula la media de una columna numérica en cada celda. Déjalo vacío para mostrar la densidad de puntos (recuento de puntos por celda).',
      gridResolution: 'Resolución de la malla',
      gridResolutionDescription:
        'Número máximo de celdas a lo largo del eje geográfico más largo. El tamaño de celda se adapta a los límites de los datos; el eje más corto se escala proporcionalmente.',
      smoothing: 'Suavizado',
      smoothingDescription:
        'Suavizado gaussiano en celdas de la malla. Las celdas vacías aportan cero.',
      levels: 'Número de niveles',
      below: 'Rellenar por debajo de cada nivel',
      customRange: 'Rango de niveles personalizado',
      noValueRange:
        'El peso seleccionado o los recuentos de puntos deben tener un rango finito distinto de cero para usar el control deslizante de rango.',
      minimum: 'Nivel mínimo',
      maximum: 'Nivel máximo',
      fillOpacity: 'Opacidad',
      thickness: 'Grosor del contorno'
    },
    emitter: {
      emission: 'Emisión',
      wind: 'Viento',
      effect: 'Efecto',
      effects: {
        volcano: 'Volcán',
        wildfire: 'Incendio forestal',
        stack: 'Chimenea industrial',
        geyser: 'Géiser',
        fountain: 'Fuente',
        waterfall: 'Cascada',
        rain: 'Nube de lluvia',
        thunderstorm: 'Tormenta eléctrica',
        lightning: 'Rayo',
        aurora: 'Aurora polar',
        tornado: 'Tornado',
        dustStorm: 'Tormenta de polvo'
      },
      ash: 'Ceniza',
      smoke: 'Humo',
      steam: 'Vapor',
      mist: 'Bruma',
      cloud: 'Nube',
      rain: 'Lluvia',
      lava: 'Lava',
      flames: 'Llamas',
      water: 'Agua',
      lightning: 'Rayo',
      lights: 'Luces',
      funnel: 'Embudo',
      debris: 'Escombros',
      dust: 'Polvo',
      emissionHeight: 'Altura (m)',
      emissionHeightRange: 'Rango de altura (m)',
      intensity: 'Intensidad',
      intensityRange: 'Rango de intensidad',
      width: 'Anchura (m)',
      facing: 'Orientación',
      facingDescription: 'Hacia dónde mira el frente, en grados en sentido horario desde el norte.',
      widthColumn: 'Columna de anchura (m)',
      diameter: 'Diámetro (m)',
      diameterColumn: 'Columna de diámetro (m)',
      facingColumn: 'Columna de orientación (grados)',
      columnDescription:
        'Los valores se usan tal cual. Las filas sin valor usan el ajuste de arriba.',
      windDirection: 'Dirección (desde)',
      windDirectionDescription:
        'Grados en sentido horario desde el norte. 270 es viento del oeste.',
      windStrength: 'Fuerza',
      windStrengthDescription: 'Cuánto se desplaza el penacho, como múltiplo de su altura.',
      particlesPerEmitter: 'Partículas por foco'
    },
    flowField: {
      streamlines: 'Líneas de flujo',
      showTrails: 'Mostrar estelas',
      animation: 'Animación',
      field: 'Campo',
      colorGroupDescription:
        'Un solo color para la capa, o una paleta de velocidad cuando Colorear por velocidad está activado.',
      linesPerScreen: 'Líneas por pantalla',
      linesPerScreenDescription:
        'Número aproximado de líneas de flujo en la vista actual. Un valor más alto aumenta la densidad.',
      zoomResponse: 'Respuesta al zoom',
      zoomResponseDescription:
        '0 mantiene el mismo número de líneas en pantalla al cambiar el zoom. 1 mantiene el espaciado geográfico (hay menos líneas al acercar el zoom). Los valores intermedios combinan ambos.',
      strokeWidth: 'Grosor de trazo',
      strokeWidthDescription: 'Grosor de cada línea de flujo, en píxeles.',
      colorBySpeed: 'Colorear por velocidad',
      colorBySpeedDescription:
        'Colorea las líneas de flujo según la velocidad con la paleta. Si está desactivado, se usa un solo color para la capa.',
      opacityDescription: 'Transparencia de las líneas de flujo.',
      trailLength: 'Longitud de la estela',
      trailLengthDescription:
        'Longitud visible de la estela como porcentaje del ciclo de animación.',
      cycle: 'Ciclo',
      cycleDescription: 'Duración de un bucle completo de la animación, en segundos.',
      lineLifetime: 'Duración de las líneas',
      lineLifetimeDescription:
        'Tiempo que cada estela permanece visible, como fracción del ciclo (1 = el ciclo completo).',
      seamlessLoop: 'Bucle continuo',
      seamlessLoopDescription:
        'Repite las estelas para que no desaparezcan de golpe al final del ciclo.',
      smoothing: 'Suavizado',
      smoothingDescription:
        'Suaviza u/v sobre este número de celdas vecinas. 0 usa las muestras sin procesar y no rellena las celdas vacías.',
      gridResolution: 'Resolución de la malla',
      gridResolutionDescription:
        'Número aproximado de celdas a lo largo del eje geográfico más largo del campo. Un valor más bajo es menos detallado y más rápido; uno más alto conserva más detalle.',
      elevationMultiplier: 'Multiplicador de elevación',
      elevationMultiplierDescription:
        'Escala la altura de las trayectorias a partir de la columna de altitud/elevación. 1 equivale a metros reales; los valores más altos exageran el relieve en 3D.',
      customElevation: 'elevación personalizada',
      debugGrid: 'Malla de depuración',
      debugGridDescription:
        'Dibuja la malla de flujo y resalta las celdas que contienen datos. Es útil cuando las líneas de flujo se ven escasas o vacías.'
    },
    showNeighborOnHover: 'Resaltar vecinos al pasar el cursor',
    showHighlightColor: 'Mostrar color de resaltado',
    darkModeEnabled: 'Mapa base oscuro',
    transparentBackground: 'Fondo transparente',
    scenegraphColorEnabled: 'Aplicar color',
    scenegraphUseTrailColor: 'Usar color de la estela',
    adjustRoll: 'Ajustar alabeo',
    adjustPitch: 'Ajustar cabeceo',
    adjustYaw: 'Ajustar guiñada',
    adjustSize: 'Escala de tamaño',
    adjustSizeDescription:
      'El tamaño se escala por un factor de 2^x, donde x es el valor del control deslizante. Cero significa sin escalado.',
    invertRoll: 'Invertir alabeo',
    invertPitch: 'Invertir cabeceo',
    invertYaw: 'Invertir guiñada',
    fixedRoll: 'Alabeo basado en',
    fixedPitch: 'Cabeceo basado en',
    fixedYaw: 'Guiñada basada en',
    fixedRollDescription:
      'Selecciona una columna con los valores de alabeo. Cero es nivelado. Un valor positivo inclina hacia la derecha.',
    fixedPitchDescription:
      'Selecciona una columna con los valores de cabeceo. Cero es nivelado. Un valor positivo eleva el morro.',
    fixedYawDescription:
      'Selecciona una columna con los valores de guiñada. Cero es el norte. Un valor positivo gira en sentido horario desde el norte.'
  },
  layerManager: {
    addData: 'Añadir datos',
    addLayer: 'Añadir capa',
    layerBlending: 'Combinación de capas',
    overlayBlending: 'Combinación de superposición',
    globeUnsupported: 'La capa {layerType} no es compatible con el modo globo'
  },
  mapManager: {
    mapStyle: 'Estilo de mapa',
    addMapStyle: 'Añadir estilo de mapa',
    '3dBuildingColor': 'Color de los edificios 3D',
    backgroundColor: 'Color de fondo',
    globeLayers: 'Capas del globo'
  },
  effectManager: {
    effects: 'Efectos',
    addEffect: 'Añadir efecto',
    pickDateTime: 'Seleccionar fecha/hora',
    currentTime: 'Hora actual',
    pickCurrrentTime: 'Seleccionar hora actual',
    date: 'Fecha',
    time: 'Hora',
    timezone: 'Zona horaria'
  },
  annotationManager: {
    title: 'Anotaciones',
    addAnnotation: 'Añadir',
    mapPane: 'Panel del mapa',
    pane: {both: 'Ambos', left: 'Izquierdo', right: 'Derecho'},
    type: 'Tipo',
    lineWidth: 'Ancho de línea',
    color: 'Color',
    textColor: 'Color del texto',
    customText: 'Texto personalizado',
    distance: 'Distancia',
    textSide: 'Lado del texto',
    textPlacement: 'Colocación'
  },
  effectDescription: {
    lightAndShadow:
      'Simula iluminación solar realista y proyección de sombras basada en la hora del día y la ubicación geográfica. Intensidad de sombra, colores de luz solar y ambiental ajustables.',
    ink: 'Aplica un estilo artístico de tinta que oscurece los bordes y crea una apariencia dibujada a mano. Ajusta la intensidad para controlar el efecto.',
    brightnessContrast:
      'Ajusta el brillo y contraste generales del mapa. Usa valores positivos para aumentar el brillo o el contraste, valores negativos para oscurecer o aplanar la imagen.',
    hueSaturation:
      'Cambia el tono de color y ajusta la saturación en todo el mapa. Útil para crear temas de color o desaturar la vista.',
    vibrance:
      'Aumenta selectivamente la intensidad de los colores apagados sin sobresaturar los ya vivos. Produce una mejora de color más natural que la saturación.',
    sepia:
      'Aplica un tono marrón cálido reminiscente de fotografías antiguas. Controla la cantidad para mezclar entre los colores originales y el aspecto sepia.',
    dotScreen:
      'Convierte la imagen en un patrón de puntos monocromos, similar a la impresión de semitonos de periódico. Ajusta el ángulo, el tamaño de los puntos y la posición central.',
    colorHalftone:
      'Simula la impresión de semitonos de color CMYK con patrones de puntos separados para cada canal de color. Controla el ángulo, el tamaño de los puntos y la posición central.',
    noise:
      'Añade ruido aleatorio estilo grano de película al mapa. Útil para una estética texturizada y analógica o para reducir el banding de color.',
    triangleBlur:
      'Aplica un desenfoque suave de tipo gaussiano uniformemente en el mapa. Controla el radio de desenfoque para ajustar el nivel de suavidad.',
    zoomBlur:
      'Crea un desenfoque de movimiento radial que emana de un punto central, simulando un zoom de cámara. Ajusta la intensidad y la posición central.',
    tiltShift:
      'Simula un efecto de lente tilt-shift que desenfoca las áreas fuera de una banda focal, creando un aspecto de maqueta en miniatura. Establece la banda focal con posiciones de inicio/fin.',
    edgeWork:
      'Resalta los bordes estructurales de la imagen usando un estilo artístico de dibujo al carbón. Ajusta el radio de detección para controlar el grosor de la línea.',
    vignette:
      'Oscurece las esquinas y bordes del mapa, dirigiendo la atención hacia el centro. Controla la cantidad de oscurecimiento y el radio del área clara.',
    magnify:
      'Crea una superposición de lupa circular en una posición configurable. Ajusta el tamaño, el nivel de zoom y el ancho del borde.',
    hexagonalPixelate:
      'Reemplaza la imagen con una cuadrícula de mosaicos hexagonales, cada uno relleno con el color promedio del área que cubre. Ajusta la escala del mosaico.',
    distanceFog:
      'Desvanece los objetos distantes en un color de niebla basado en su profundidad desde la cámara, mejorando la sensación de profundidad. Controla la densidad, la distancia de inicio, el rango y el color de la niebla.',
    surfaceFog:
      'Renderiza niebla o agua reflectante a una elevación determinada. Ajusta la elevación, el grosor de la transición, la densidad y el color.'
  },
  layerConfiguration: {
    defaultDescription: 'Calcular {property} según el campo seleccionado',
    howTo: 'Cómo funciona',
    showColorChart: 'Mostrar gráfico de colores',
    hideColorChart: 'Ocultar gráfico de colores'
  },
  filterManager: {
    addFilter: 'Añadir filtro',
    timeFilterSync: 'Conjuntos sincronizados',
    timeLayerSync: 'Vincular con la línea de tiempo de la capa',
    timeLayerUnsync: 'Desvincular de la línea de tiempo de la capa',
    column: 'Columna',
    timeIntervalEndField: 'Hora de fin',
    timeIntervalEndFieldHint:
      'Opcional. Las entidades permanecen visibles mientras la ventana de reproducción se superpone a este intervalo.',
    filterOut: 'Excluir',
    filterOutHelp: 'Ayuda sobre Excluir',
    filterOutHint: 'Oculta las filas que coinciden con este filtro y conserva el resto.',
    timezone: 'Zona horaria',
    selectTimezone: 'Seleccionar zona horaria de visualización',
    timeFormat: 'Formato de hora',
    groupBy: 'Agrupar por',
    groupByField: 'Agrupar por campo',
    maxGroups: 'Número máximo de grupos',
    groupOthers: 'Agrupar los demás',
    seriesColors: 'Colores',
    allGroups: 'Todos'
  },
  datasetTitle: {
    showDataTable: 'Mostrar la tabla de datos',
    moreSettings: 'Más opciones de configuración',
    removeDataset: 'Eliminar conjunto de datos',
    rename: 'Cambiar nombre',
    renameDataset: 'Cambiar nombre del conjunto de datos',
    refreshDataset: 'Actualizar conjunto de datos',
    refreshFailed: 'Error al actualizar',
    missingLocalPMTiles:
      'Falta el archivo PMTiles local. Carga el archivo original con el mismo nombre en Añadir datos → Cargar archivos para mostrar este conjunto de datos.',
    refreshSettings: 'Ajustes de actualización',
    refreshOff: 'Desactivado',
    refresh10s: '10s',
    refresh15s: '15s',
    refresh1m: '1 min',
    refresh5m: '5 min',
    refresh15m: '15 min',
    refreshCustom: 'Personalizado'
  },
  datasetOps: {
    replace: 'Reemplazar',
    groupBy: 'Agrupar por',
    groupByHelp:
      'Crea grupos para combinar datos según un campo seleccionado. El resultado se añadirá como un nuevo conjunto de datos.',
    groupByField: 'Agrupar por campo',
    groupByFieldHelp: 'Selecciona el campo que se usará para crear los grupos.',
    aggregations: 'Agregaciones',
    aggregationRules: 'Reglas de agregación',
    aggregationRulesHelp:
      'Define las reglas de agregación para combinar los datos de cada columna.',
    join: 'Unión',
    joinHelp:
      'Combina filas de dos conjuntos de datos según un campo común. El resultado se añadirá como un nuevo conjunto de datos.',
    spatialJoin: 'Unión espacial',
    spatialJoinHelp:
      'Combina columnas de un conjunto de datos con otro según su relación espacial. Para realizar una unión espacial, selecciona las columnas geográficas de ambos conjuntos de datos y el tipo de operación de unión espacial. El resultado será un nuevo conjunto de datos unido.',
    columnsToInclude: 'Columnas que incluir',
    columnsToIncludeHelp:
      'Selecciona y modifica las columnas que se incluirán en el conjunto de datos unido.',
    selectAll: 'Seleccionar todo',
    unselectAll: 'Deseleccionar todo',
    resultName: 'Nombre del resultado',
    back: 'Atrás',
    run: 'Ejecutar',
    cancel: 'Cancelar',
    leftKey: 'Clave izquierda',
    rightKey: 'Clave derecha',
    leftDataset: 'Izquierdo',
    leftDatasetHelp: 'Selecciona el conjunto de datos izquierdo de la unión',
    leftFieldHelp: 'Selecciona el campo común del conjunto de datos izquierdo',
    rightDataset: 'Derecho',
    rightDatasetHelp: 'Selecciona el conjunto de datos derecho de la unión',
    rightFieldHelp: 'Selecciona el campo común del conjunto de datos derecho',
    joinTypeLabel: 'Tipo de unión',
    targetDataset: 'Conjunto de datos de destino',
    targetDatasetHelp:
      'Selecciona el conjunto de datos que conservará una fila de salida por entidad. Las entidades coincidentes del conjunto de datos de unión se agregan en esa fila.',
    joinDataset: 'Conjunto de datos de unión',
    joinDatasetHelp:
      'Selecciona el conjunto de datos que se combinará con el de destino según la relación espacial.',
    joinOperation: 'Operación de unión',
    joinOperationHelp:
      'Interseca: comparten algún espacio. Dentro de: el destino está completamente dentro del conjunto de datos de unión. Igual a: ocupan el mismo espacio. Cruza: comparten algunos puntos interiores, pero no todos. Se superpone: comparten espacio y ninguna contiene a la otra. Toca: comparten un límite, pero no los interiores.',
    geometryColumn: 'Columna de geometría',
    leftGeometry: 'Geometría izquierda',
    rightGeometry: 'Geometría derecha',
    predicate: 'Predicado',
    predicateOption: {
      intersects: 'Interseca',
      equals: 'Igual a',
      crosses: 'Cruza',
      overlaps: 'Se superpone',
      within: 'Dentro de',
      touches: 'Toca'
    },
    predicateHelp: {
      intersects: 'Verdadero cuando las geometrías comparten parte del interior o del límite.',
      equals: 'Verdadero cuando las geometrías ocupan el mismo espacio.',
      crosses:
        'Verdadero cuando las geometrías comparten espacio interior, pero ninguna contiene a la otra; normalmente, una línea que cruza un polígono u otra línea.',
      overlaps:
        'Verdadero cuando las geometrías comparten espacio interior, tienen la misma dimensión y ninguna contiene a la otra.',
      within:
        'Verdadero cuando la geometría de destino está completamente dentro de la geometría de unión.',
      touches: 'Verdadero cuando las geometrías comparten un límite, pero no sus interiores.'
    },
    joinType: {
      left: 'Izquierda',
      inner: 'Interna',
      full: 'Completa',
      leftHelp:
        'Unión izquierda: devuelve todas las filas del conjunto izquierdo y las filas coincidentes del derecho.',
      innerHelp: 'Unión interna: devuelve las filas con valores coincidentes en ambos conjuntos.',
      fullHelp:
        'Unión completa: devuelve todas las filas cuando hay una coincidencia en el conjunto izquierdo o en el derecho.'
    },
    aggregation: {
      count: 'Recuento',
      sum: 'Suma',
      average: 'Media',
      maximum: 'Máx.',
      minimum: 'Mín.',
      median: 'Mediana',
      countUnique: 'Únicos',
      merge: 'Combinar'
    },
    centroids: 'Polígonos a centroides',
    centroidsHelp:
      'Crea un punto por fila en el centroide de su geometría. El resultado se añade como un nuevo conjunto de datos con columnas de latitud y longitud.',
    centroidsGeometryHelp:
      'Columna con las formas que se convertirán. Los polígonos usan su centro de área, que puede quedar fuera de una forma cóncava. Las filas sin una geometría válida conservan coordenadas vacías.',
    suitability: 'Análisis de idoneidad',
    suitabilityHelp:
      'Clasifica las filas mediante una combinación ponderada de columnas numéricas. El resultado se añade como un nuevo conjunto de datos con una columna de puntuación. Cuando es posible, la nueva capa se colorea según esa columna.',
    suitabilityWeights: 'Campos y pesos',
    suitabilityWeightsHelp:
      'Elige las columnas numéricas que contribuyen a la puntuación y la importancia de cada una. La puntuación de una fila queda en blanco si falta un valor en alguna de las columnas seleccionadas.',
    suitabilityStandardization: 'Opciones de puntuación',
    suitabilityStandardizationHelp:
      'La estandarización hace comparables las columnas medidas en escalas distintas antes de combinarlas.',
    weightStandardization: 'Estandarización de pesos',
    dataStandardization: 'Estandarización de datos',
    scoreColumn: 'Columna de puntuación',
    weightStandardizationOption: {raw: 'Sin procesar', normalize: 'Normalizar'},
    dataStandardizationOption: {raw: 'Sin procesar', range: 'Rango', zScore: 'Puntuación Z'}
  },
  datasetInfo: {
    rowCount: '{rowCount} filas',
    vectorTile: 'Mosaico vectorial',
    rasterTile: 'Mosaico ráster',
    wmsTile: 'Mosaico WMS',
    arcgisImage: 'Imagen ArcGIS',
    tile3d: 'Mosaico 3D',
    bitmap: 'Imagen de mapa de bits',
    zarr: 'Zarr',
    remoteFile: '{rowCount} filas (remoto)',
    refreshInterval: 'Actualización',
    refreshCustomSeconds: 'Segundos',
    refreshing: 'Actualizando…',
    refreshingPercent: 'Actualizando {percent}%'
  },
  tooltip: {
    hideLayer: 'Ocultar la capa',
    showLayer: 'Mostrar la capa',
    layerHiddenByGroup: 'Muestra primero el grupo de capas',
    hideFeature: 'Ocultar la entidad',
    showFeature: 'Mostrar la entidad',
    hide: 'Ocultar',
    show: 'Mostrar',
    removeLayer: 'Eliminar capa',
    duplicateLayer: 'Duplicar capa',
    zoomToLayer: 'Acercar a la capa',
    resetAfterError: 'Intenta activar la capa después de un error',
    layerSettings: 'Configuración de capa',
    moreOptions: 'Más opciones',
    createLayerGroup: 'Crear grupo de capas',
    removeLayerGroup: 'Eliminar grupo',
    removeLayerGroupNamed: 'Eliminar grupo {name}',
    toggleLayerGroupVisibility: 'Mostrar u ocultar grupo',
    showLayerGroupNamed: 'Mostrar grupo {name}',
    toggleLayerGroupContent: 'Mostrar u ocultar contenido del grupo',
    layerGroupContentNamed: 'Mostrar capas del grupo {name}',
    interactionSettings: 'Configuración de interacción',
    closePanel: 'Cerrar el panel actual',
    floatingFilter: 'Mostrar u ocultar filtro flotante',
    switchToDualView: 'Cambiar a la vista de mapa dual',
    selectSplitMode: 'Seleccionar modo de vista del mapa',
    singleView: 'Único',
    dualView: 'Doble',
    swipeView: 'Comparar',
    showLegend: 'Mostrar leyenda',
    showMapInfo: 'Mostrar información del mapa',
    hideMapInfo: 'Minimizar información del mapa',
    disable3DMap: 'Desactivar mapa 3D',
    globeMap: 'Mapa de globo',
    disableGlobeMap: 'Desactivar mapa de globo',
    viewMode: 'Modo de vista',
    top: 'Vista superior',
    DrawOnMap: 'Dibujar en el mapa',
    copyAllSketches: 'Copiar todos los bocetos al portapapeles como GeoJSON',
    convertToLayer: 'Convertir los bocetos en una capa GeoJSON y borrar el dibujo',
    selectLocale: 'Seleccionar idioma',
    switchToLightTheme: 'Cambiar a tema claro',
    switchToDarkTheme: 'Cambiar a tema oscuro',
    switchToSpaceTheme: 'Cambiar a tema espacial',
    enterFullscreen: 'Entrar en pantalla completa',
    exitFullscreen: 'Salir de pantalla completa',
    showAiAssistantPanel: 'Mostrar el asistente de IA',
    hideAiAssistantPanel: 'Ocultar el asistente de IA',
    hideLayerPanel: 'Ocultar el panel de capas',
    showLayerPanel: 'Mostrar el panel de capas',
    moveToTop: 'Mover encima de las capas de datos',
    selectBaseMapStyle: 'Seleccionar estilo de mapa base',
    removeBaseMapStyle: 'Eliminar estilo de mapa base',
    delete: 'Borrar',
    timePlayback: 'Reproducción temporal',
    timeFilterSync: 'Añadir filtro sincronizado',
    cloudStorage: 'Almacenamiento en la nube',
    '3DMap': 'Mapa 3D',
    animationByWindow: 'Ventana Temporal Móvil',
    animationByIncremental: 'Ventana Temporal Incremental',
    animationByInterval: 'Paso por intervalo',
    movingWindow: 'Ventana móvil',
    cumulativeWindow: 'Acumulativa',
    singleInterval: 'Intervalo único',
    loopPlayback: 'Reproducir en bucle',
    previousInterval: 'Intervalo anterior',
    nextInterval: 'Intervalo siguiente',
    speed: 'velocidad',
    play: 'reproducir',
    pause: 'pausar',
    reset: 'restablecer',
    export: 'exportar',
    videoExport: 'Exportación de vídeo',
    settings: 'Configuración',
    timeLayerSync: 'Vincular con la línea de tiempo de la capa',
    timeLayerUnsync: 'Desvincular de la línea de tiempo de la capa',
    syncTimelineStart: 'Inicio del período de tiempo del filtro actual',
    syncTimelineEnd: 'Fin del período de tiempo del filtro actual',
    showEffectPanel: 'Mostrar panel de efectos',
    hideEffectPanel: 'Ocultar panel de efectos',
    showChartPanel: 'Mostrar gráficos',
    hideChartPanel: 'Ocultar gráficos',
    showAnnotationPanel: 'Mostrar anotaciones',
    hideAnnotationPanel: 'Ocultar anotaciones',
    removeAnnotation: 'Eliminar anotación',
    duplicateAnnotation: 'Duplicar anotación',
    hideAnnotation: 'Ocultar anotación',
    showAnnotation: 'Mostrar anotación',
    annotationSettings: 'Configuración de anotación',
    removeEffect: 'Eliminar efecto',
    disableEffect: 'Desactivar efecto',
    effectSettings: 'Configuración de efecto',
    chartSettings: 'Configuración del gráfico',
    removeChart: 'Eliminar gráfico',
    pinChart: 'Fijar gráfico',
    unpinChart: 'Desfijar gráfico',
    showChartCaption: 'Mostrar descripción',
    hideChartCaption: 'Ocultar descripción',
    editLayerJson: 'Editar JSON de la capa',
    editFilterJson: 'Editar JSON del filtro',
    editEffectJson: 'Editar JSON del efecto',
    editViewportJson: 'Editar JSON de la vista',
    editAnimationJson: 'Editar JSON de la animación',
    editChartJson: 'Editar JSON del gráfico'
  },
  toolbar: {
    exportImage: 'Exportar imagen',
    exportData: 'Exportar datos',
    exportMap: 'Exportar mapa',
    exportVideo: 'Exportar Vídeo',
    shareMapURL: 'Compartir el enlace del mapa',
    saveMap: 'Guardar mapa',
    select: 'seleccionar',
    point: 'punto',
    line: 'línea',
    polygon: 'polígono',
    rectangle: 'rectángulo',
    circle: 'círculo',
    lasso: 'lazo',
    copyAll: 'Copiar todo',
    convertToLayer: 'Convertir\na capa',
    hide: 'ocultar',
    show: 'mostrar',
    ...LOCALES
  },
  editor: {
    filterLayer: 'Filtrar capas',
    filterLayerDisabled: 'Las geometrías no poligonales no se pueden usar para filtrar',
    copyGeometry: 'Copiar geometría',
    bandMeans: 'Medias por banda',
    bandMeansOfLayer: 'Medias por banda de {layerName}',
    bandMeansCoverage: 'Media de {count, number} píxeles cargados dentro del dibujo.',
    noBandMeans: 'No hay píxeles ráster cargados dentro del dibujo.',
    extractData: 'Extraer datos',
    extractFromLayer: 'de la capa {layerName}',
    editProperties: 'Editar propiedades',
    propertyName: 'Propiedad',
    propertyValue: 'Valor',
    removeProperty: 'Quitar propiedad',
    polygonFilter: 'Filtro de polígono',
    noLayersToFilter: 'No hay capas para filtrar',
    noLayersToExtract: 'No hay capas para extraer'
  },
  chartPanel: {
    add: 'Añadir',
    addChart: 'Añadir gráfico',
    selectType: 'Seleccionar tipo de gráfico',
    empty: 'Añade un gráfico para resumir los datos actuales del mapa.',
    dataset: 'Conjunto de datos',
    layer: 'Capa',
    field: 'Campo',
    xAxis: 'Eje X',
    yAxis: 'Eje Y',
    value: 'Valor',
    idField: 'Campo de id de entidad',
    aggregation: 'Agregación',
    period: 'Período',
    color: 'Color',
    colorBy: 'Colorear por',
    colors: 'Colores',
    options: 'Opciones',
    pinned: 'Fijado',
    formatTicks: 'Formato de las marcas',
    applyFilters: 'Aplicar filtros del mapa',
    crossFilter: 'Filtrar el mapa desde el gráfico',
    configure: 'Configurar'
  },
  exportVideoModal: {
    animation: 'Animación',
    settings: 'Configuración'
  },
  modal: {
    title: {
      deleteDataset: 'Borrar conjunto de datos',
      addDataToMap: 'Añadir datos al mapa',
      replaceDataset: 'Reemplazar conjunto de datos',
      exportImage: 'Exportar imagen',
      exportData: 'Exportar datos',
      exportMap: 'Exportar mapa',
      exportVideo: 'Exportar Vídeo',
      addCustomMapboxStyle: 'Añadir estilo de mapa personalizado',
      saveMap: 'Guardar mapa',
      shareURL: 'Compartir enlace'
    },
    button: {
      delete: 'Borrar',
      download: 'Descargar',
      export: 'Exportar',
      addStyle: 'Añadir estilo',
      save: 'Guardar',
      defaultCancel: 'Cancelar',
      defaultConfirm: 'Confirmar',
      replace: 'Reemplazar'
    },
    exportFileName: {
      title: 'Nombre del archivo',
      subtitle: 'El tipo de archivo se añade automáticamente.',
      placeholder: 'kepler.gl'
    },
    exportImage: {
      ratioTitle: 'Proporción',
      ratioDescription: 'Elige la proporción para distintos usos.',
      ratioOriginalScreen: 'Pantalla original',
      ratioCustom: 'Personalizado',
      ratio4_3: '4:3',
      ratio16_9: '16:9',
      resolutionTitle: 'Resolución',
      resolutionDescription: 'Una alta resolución es mejor para las impresiones.',
      resolutionPlaceholder: 'Seleccionar resolución...',
      customWidth: 'Ancho (px)',
      customHeight: 'Alto (px)',
      applyDimensions: 'Actualizar vista previa',
      customResolutionLimits:
        'Introduce píxeles enteros, de 1 a {edge, number} por lado y hasta {pixels, number} en total.',
      customDimensionMin: 'Introduce al menos 1 píxel.',
      customDimensionMax: 'Introduce como máximo {edge, number} píxeles.',
      customDimensionInteger: 'Introduce un número entero de píxeles.',
      customDimensionArea:
        'Reduce el ancho o el alto para no superar {pixels, number} píxeles en total.',
      optionsTitle: 'Opciones',
      transparentBackground: 'Fondo transparente',
      transparentBackgroundHelp: 'Ocultar mapa base',
      mapLegendTitle: 'Leyenda del mapa',
      mapLegendAdd: 'Añadir leyenda al mapa',
      chartsTitle: 'Gráficos',
      chartsAdd: 'Añadir gráficos al mapa',
      preparingPreview:
        'Preparando la vista previa de la imagen. La descarga no estará disponible hasta que esté lista.'
    },
    exportVideo: {
      animation: 'Animación',
      settings: 'Configuración'
    },
    exportData: {
      datasetTitle: 'Conjunto de datos',
      datasetSubtitle: 'Elige los conjuntos de datos que quieres exportar',
      allDatasets: 'Todos',
      dataTypeTitle: 'Tipo de datos',
      dataTypeSubtitle: 'Elige el tipo de datos que quieres exportar',
      filterDataTitle: 'Filtrar datos',
      filterDataSubtitle: 'Puedes elegir entre exportar los datos originales o los filtrados',
      filteredData: 'Datos filtrados',
      unfilteredData: 'Datos sin filtrar',
      fileCount: '{fileCount} Archivos',
      rowCount: '{rowCount} Filas',
      tiledDatasetWarning:
        '* La exportación de datos para conjuntos de datos en mosaico no es compatible'
    },
    dataTable: {
      addColumn: 'Añadir columna',
      columnName: 'Nombre de la columna',
      sqlExpression: 'Expresión SQL',
      sqlExpressionHelp:
        'Cualquier expresión SQL de DuckDB que devuelva un valor por fila, por ejemplo price / area',
      calculating: 'Calculando...',
      show: 'Mostrar',
      allData: 'Todos los datos',
      filteredData: 'Datos filtrados',
      sortColumn: 'Ordenar {column}',
      formatColumn: 'Dar formato a {column}',
      columnOptions: 'Opciones de {column}',
      sortedAscending: 'Orden ascendente',
      sortedDescending: 'Orden descendente',
      rowCount: '{rowCount, plural, one {# fila} other {# filas}}'
    },
    deleteData: {
      warning: 'estás a punto de borrar este conjunto de datos. Afectará a {length} capas',
      syncedRangeReset:
        'Al borrar este conjunto de datos, un filtro numérico sincronizado se restablecerá al rango completo restante.'
    },
    addStyle: {
      publishTitle:
        '2. Si has introducido una URL de estilo de Mapbox en el paso 1, publica tu estilo en Mapbox o proporciona el token de acceso. (Opcional)',
      publishSubtitle1: 'Puedes crear tu propio estilo de mapa en',
      publishSubtitle2: 'y',
      publishSubtitle3: 'publicar',
      publishSubtitle4: 'el estilo.',
      publishSubtitle5: 'Para utilizar un estilo privado, pega tu',
      publishSubtitle6: 'token de acceso',
      publishSubtitle7:
        'aquí. *kepler.gl es una aplicación cliente, los datos se quedan en tu navegador.',
      exampleToken: 'p.e. pk.abcdefg.xxxxxx',
      pasteTitle: '1. Pega la URL del estilo',
      pasteSubtitle0: 'La URL del estilo puede ser una',
      pasteSubtitle1: 'Qué es una',
      pasteSubtitle2: 'URL de estilo de Mapbox',
      pasteSubtitle3: 'o un style.json que use la',
      pasteSubtitle4: 'especificación de estilos de Mapbox GL',
      namingTitle: '3. Pon nombre a tu estilo'
    },
    shareMap: {
      title: 'Compartir mapa',
      shareUriTitle: 'Compartir el enlace del mapa',
      shareUriSubtitle: 'Generar un enlace del mapa para compartir con otros',
      cloudTitle: 'Almacenamiento en la nube',
      cloudSubtitle:
        'Inicia sesión y sube los datos del mapa a tu almacenamiento personal en la nube',
      shareDisclaimer:
        'kepler.gl guardará los datos del mapa en tu almacenamiento personal en la nube; solo quien tenga la URL podrá acceder al mapa y a los datos. Puedes editar/borrar el archivo de datos en tu cuenta en la nube en cualquier momento.',
      gotoPage: 'Ve a tu página de {currentProvider} de Kepler.gl'
    },
    statusPanel: {
      mapUploading: 'Subiendo el mapa',
      error: 'Error'
    },
    saveMap: {
      title: 'Almacenamiento en la nube',
      subtitle: 'Inicia sesión para guardar el mapa en tu almacenamiento personal en la nube'
    },
    providerSelect: {
      disclaimer:
        'Inicia sesión con tu propia cuenta. Los mapas se guardan en tu almacenamiento personal del proveedor que elijas, no en Kepler.gl.'
    },
    exportMap: {
      formatTitle: 'Formato de mapa',
      formatSubtitle: 'Elige un formato de exportación',
      formatHelpLabel: 'Acerca de los formatos HTML y JSON',
      formatHtmlHelp: 'Un mapa interactivo independiente que puedes abrir en un navegador.',
      formatJsonHelp: 'Datos y configuración del mapa que puedes volver a abrir en kepler.gl.',
      destinationTitle: 'Destino',
      localPMTilesNotice:
        'Los archivos PMTiles locales permanecen en tu dispositivo. Después de abrir el mapa exportado, usa Añadir datos → Cargar archivos para volver a añadir los archivos con sus nombres originales.',
      mapDetailsTitle: 'Detalles del mapa',
      nameTitle: 'Nombre',
      descriptionTitle: 'Descripción',
      appNameTitle: 'Nombre de la aplicación',
      appNameColorTitle: 'Color del nombre de la aplicación',
      appWebsiteTitle: 'Sitio web',
      appIconTitle: 'URL del icono',
      appIconHelpLabel: 'Requisitos del icono',
      appIconHelp:
        'Usa una URL HTTP(S) directa y de acceso público a una imagen, por ejemplo SVG o PNG. Los iconos se ajustan a 22 × 15 px y conservan sus proporciones. Se recomienda un fondo transparente. Déjalo en blanco para usar el icono predeterminado de kepler.gl.',
      brandingPreviewTitle: 'Vista previa',
      includeApiKeysTitle: 'Claves de API de las capas',
      includeApiKeys: 'Incluir claves de API de las capas',
      includeApiKeysHelpLabel: 'Acerca de las claves de API de las capas',
      includeApiKeysSubtitle:
        'Si no está marcado, los tokens de acceso guardados en las capas se eliminan del archivo exportado.',
      exposedKeys:
        'Estos elementos contienen claves de acceso que puede leer cualquier persona que tenga el archivo exportado: {names}.',
      html: {
        selection: 'Exportar tu mapa como un archivo HTML interactivo.',
        localPMTilesEditMode:
          'Elige “{mode}” antes de exportar para permitir la carga de archivos en el mapa HTML.',
        tokenTitle: 'Token de acceso de Mapbox',
        tokenSubtitle: 'Utiliza tu propio token de acceso de Mapbox en el archivo HTML (opcional)',
        tokenPlaceholder: 'Pega tu token de acceso de Mapbox',
        tokenMisuseWarning:
          '* Si no proporcionas tu propio token, el mapa podría fallar en cualquier momento cuando reemplacemos nuestro token para evitar abusos. ',
        tokenSecurityWarning:
          '* Advertencia: tu token de Mapbox se incrustará en el archivo HTML exportado. Cualquier persona con acceso a este archivo podrá ver y usar tu token. Utiliza un token de alcance limitado con restricciones de URL cuando sea posible. ',
        tokenSharedNotice:
          'Si este mapa usa Mapbox y no proporcionas tu propio token, es posible que deje de mostrarse cuando cambie el token compartido.',
        tokenEmbeddedNotice:
          'Tu token de Mapbox será visible para cualquiera que tenga el HTML exportado. Usa un token con permisos limitados y restricciones de URL.',
        tokenDisclaimer:
          'Puedes cambiar el token de Mapbox posteriormente utilizando estas instrucciones: ',
        tokenUpdate: 'Descubre cómo actualizar el token.',
        modeTitle: 'Modo del mapa',
        modeSubtitle1: 'Elige qué pueden hacer los espectadores.',
        modeSubtitle2: 'Más información',
        modeHelpLabel: 'Acerca de los modos del mapa',
        modeReadHelp:
          'Oculta los controles de edición; los usuarios pueden seguir explorando el mapa.',
        modeEditHelp:
          'Muestra los controles de edición para que los usuarios puedan modificar el mapa.',
        modeDescription: 'Permitir a los usuarios {mode} el mapa',
        read: 'Solo ver',
        edit: 'Ver y editar'
      },
      publish: {
        title: 'Publicar en la web',
        subtitle: 'Crea una página pública en tu propia cuenta.',
        helpLabel: 'Acerca de la publicación',
        howTitle: 'Cómo funciona',
        howHelp:
          'Inicia sesión en un servicio de alojamiento, como Hugging Face. Tu navegador envía la página directamente a tu cuenta, donde cualquiera puede abrirla; kepler.gl no guarda ninguna copia.',
        whatTitle: 'Qué se publica',
        whatHelp:
          'La misma página interactiva que la exportación HTML: todos los datos cargados, incluidas las filas ocultas por filtros, con las capas, los ajustes, el nombre y la descripción del mapa. Los archivos remotos vinculados al mapa se publican como enlaces.',
        keysTitle: 'Claves de acceso',
        keysHelp:
          'La página también contiene tu token de Mapbox si lo has introducido, los tokens de los estilos de mapa personalizados y las claves incluidas en las direcciones de teselas, archivos o estilos de mapa. «Incluir claves de API de las capas» solo controla los tokens introducidos por separado para las teselas 3D.',
        afterTitle: 'Después de publicar',
        afterHelp:
          'Podrás encontrar la página más adelante en tu cuenta del servicio de alojamiento (en Hugging Face, en tus Spaces). Los cambios en el mapa no aparecen en la página hasta que vuelvas a publicarlo. Las versiones reemplazadas pueden permanecer en el historial de la página. Para eliminar los datos por completo, elimina la página desde tu cuenta del servicio de alojamiento.',
        warning:
          'Cualquiera puede abrir la página publicada y leer todos los datos del mapa, incluidos el token de Mapbox o las claves de API de las capas que contenga la exportación.',
        tokenRequired:
          'Este mapa usa un mapa base de Mapbox. Introduce arriba tu propio token de acceso de Mapbox para publicarlo.',
        exposedKeys: 'Estos elementos contienen claves de acceso que serán públicas: {names}.',
        publish: 'Publicar',
        conflict:
          'Ya tienes una página con este nombre. Reemplázala o cambia el nombre del archivo para publicar una página distinta.',
        replace: 'Reemplazar página',
        published: 'Tu mapa está publicado',
        manage: 'Gestionar página'
      },
      json: {
        configTitle: 'Configuración del mapa',
        configDisclaimer:
          'La configuración del mapa se incluirá en el archivo Json. Si utilizas kepler.gl en tu propia app, puedes copiar esta configuración y pasarla a ',
        selection:
          'Exportar los datos del mapa y la configuración en un solo archivo Json. Posteriormente puedes abrir este mismo mapa cargando este mismo archivo a kepler.gl.',
        disclaimer:
          '* La configuración del mapa está vinculada a los conjuntos de datos cargados. ‘dataId’ se utiliza para vincular capas, filtros y descripciones emergentes a un conjunto de datos específico. Cuando pases esta configuración a addDataToMap, asegúrate de que el identificador del conjunto de datos coincida con los ‘dataId’ de esta configuración.'
      }
    },
    loadingDialog: {
      loading: 'Cargando...'
    },
    replaceDataset: {
      removeOriginal: 'Eliminar {datasetName}',
      removeOriginalHint:
        'Las capas y los filtros pasan al nuevo conjunto de datos. El conjunto de datos original se elimina del mapa.'
    },
    loadData: {
      upload: 'Cargar archivos',
      tileset: 'Conjunto de mosaicos',
      pasteData: 'Pegar',
      pasteLabel: 'Pegar datos',
      pasteHelp:
        'Formatos compatibles: <strong>GeoJSON</strong>, <strong>CSV</strong> con encabezados e <strong>ID de celdas H3</strong> separados por comas o espacios en blanco.',
      pasteHelpWithoutH3:
        'Formatos compatibles: <strong>GeoJSON</strong> y <strong>CSV</strong> con encabezados.',
      pasteCsvLabel: 'CSV pegado',
      pasteGeojsonLabel: 'GeoJSON pegado',
      pasteInvalidCsv: 'Introduce un CSV con encabezados de columna y al menos una fila de datos.',
      pasteInvalidGeojson: 'Introduce un GeoJSON válido con al menos una geometría.',
      pasteH3Unavailable: 'Las listas de ID de celdas H3 no están habilitadas en esta aplicación.',
      h3Label: 'ID de celdas H3',
      h3Invalid:
        '{count, plural, one {# ID de celda H3 no válido} other {# ID de celdas H3 no válidos}}: {examples}',
      pasteTooLong: 'Pega como máximo {limit, number} caracteres a la vez.',
      storageShort: 'Desde almacenamiento',
      storage: 'Cargar desde almacenamiento',
      autoCreateLayers: 'Crear capas automáticamente',
      autoCreateLayersInfo:
        'kepler.gl detectará automáticamente las capas si los nombres de las columnas de tu archivo siguen ciertas convenciones.',
      processingLayers: 'Procesando datos para las capas',
      readyToAdd: 'Listo para añadir',
      copyError: 'Copiar error',
      copied: 'Copiado'
    },
    tripInfo: {
      title: 'Crear viajes a partir de GeoJson',
      titleTable: 'Crear viajes a partir de una lista de puntos',
      description1:
        'Para animar la ruta, los datos GeoJSON deben contener `LineString` en la geometría de la entidad, y las coordenadas de LineString deben tener 4 elementos con el formato\n```json\n[longitude, latitude, altitude, timestamp]\n```\nEl 4.º elemento es una marca de tiempo. Los formatos de marca de tiempo válidos incluyen unix en segundos, como `1564184363`, o en milisegundos, como `1564184363000`.',
      descriptionTable1:
        'Los viajes se pueden crear uniendo una lista de puntos de latitud y longitud, ordenando por marcas de tiempo y agrupando por identificadores únicos.',
      example: 'Ejemplo de GeoJSON',
      exampleTable: 'CSV de ejemplo'
    },
    iconInfo: {
      title: 'Cómo dibujar iconos',
      description1:
        'En tu CSV crea una columna y pon el nombre del icono que quieres dibujar. Puedes dejar la celda vacía cuando no quieras que se muestre para ciertos puntos. Cuando la columna se llama',
      code: 'icon',
      description2: ' kepler.gl creará automáticamente una capa de iconos.',
      example: 'Ejemplo:',
      icons: 'Iconos'
    },
    polygonInfo: {
      title: 'Crear capa de polígonos a partir de entidades GeoJSON',
      titleTable: 'Crear ruta a partir de puntos',
      description:
        'Los polígonos se pueden crear a partir de\n__1. Una Feature Collection de GeoJSON__\n__2. Un CSV que contiene una columna de geometría__\n\n### 1. Crear polígonos a partir de un archivo GeoJSON\n\nAl cargar un archivo GeoJSON que contiene una FeatureCollection, se crea automáticamente una capa de polígonos\n\nGeoJSON de ejemplo\n```json\n{\n  "type": "FeatureCollection",\n  "features": [{\n      "type": "Feature",\n      "geometry": {\n          "type": "Point",\n          "coordinates": [102.0, 0.5]\n      },\n      "properties": {\n          "prop0": "value0"\n      }\n  }, {\n      "type": "Feature",\n      "geometry": {\n          "type": "LineString",\n          "coordinates": [\n              [102.0, 0.0],\n              [103.0, 1.0],\n              [104.0, 0.0],\n              [105.0, 1.0]\n          ]\n      },\n      "properties": {\n        "prop0": "value0"\n      }\n  }]\n}\n```\n\n### 2. Crear polígonos a partir de una columna de geometría en una tabla CSV\nLas geometrías (Polygons, Points, LineStrings, etc.) se pueden incluir en un CSV como una cadena con formato `GeoJSON` o `WKT`.\n\n#### 2.1 Cadena `GeoJSON`\nEjemplo de data.csv con una cadena `GeoJSON`\n```txt\nid,_geojson\n1,"{""type"":""Polygon"",""coordinates"":[[[-74.158491,40.835947],[-74.157914,40.83902]]]}"\n```\n\n#### 2.2 Cadena `WKT`\nEjemplo de data.csv con una cadena `WKT`\nLa representación [Well-Known Text (WKT)](https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format) de valores geométricos está diseñada para intercambiar datos de geometría en formato ASCII.\n\nEjemplo de data.csv con WKT\n```txt\nid,_geojson\n1,"POLYGON((0 0,10 0,10 10,0 10,0 0),(5 5,7 5,7 7,5 7, 5 5))"\n```\n',
      descriptionTable: `Las rutas se pueden crear uniendo una lista de puntos de latitud y longitud, ordenando por un campo de índice (p.ej. marca de tiempo) y agrupando por identificadores únicos.

  ### Columnas de la capa:
  - **id**: - *obligatorio*&nbsp;- Una columna \`id\` se usa para agrupar puntos. Los puntos con el mismo id se unirán en una sola ruta.
  - **lat**: - *obligatorio*&nbsp;- La latitud del punto
  - **lon**: - *obligatorio*&nbsp;- La longitud del punto
  - **alt**: - *opcional*&nbsp;- La altitud del punto
  - **sort by**: - *opcional*&nbsp;- Una columna \`sort by\` se usa para ordenar los puntos; si no se especifica, los puntos se ordenarán por índice de fila.
`,
      exampleTable: 'Ejemplo de CSV'
    },
    storageMapViewer: {
      lastModified: 'Última modificación hace {lastUpdated}',
      back: 'Atrás'
    },
    overwriteMap: {
      title: 'Guardando el mapa...',
      alreadyExists: 'ya existe en {mapSaved}. ¿Quieres sobrescribirlo?'
    },
    loadStorageMap: {
      back: 'Atrás',
      goToPage: 'Ve a tu página {displayName} de Kepler.gl',
      storageMaps: 'Almacenamiento / Mapas',
      noSavedMaps: 'No hay ningún mapa guardado todavía',
      searchMaps: 'Buscar mapas guardados por título',
      noMatchingMaps: 'Ningún mapa guardado coincide con tu búsqueda',
      foursquareStorageMessage:
        'Solo se muestran aquí los mapas guardados con la opción Kepler.gl > Guardar > Almacenamiento de Foursquare'
    }
  },
  header: {
    visibleLayers: 'Capas visibles',
    layerLegend: 'Leyenda',
    annotations: 'Anotaciones',
    charts: 'Gráficos'
  },
  interactions: {
    tooltip: 'Descripción emergente',
    brush: 'Pincel',
    coordinate: 'Coordenadas',
    annotation: 'Anotaciones',
    addAnnotation: 'Añadir anotación',
    measureDistance: 'Medir distancia',
    showAnnotations: 'Mostrar anotaciones',
    hideAnnotations: 'Ocultar anotaciones',
    copyCoordinate: 'Copiar coordenadas',
    coordinateCopied: 'Copiado',
    locationInfo: 'Información de la ubicación',
    locationInfoLoading: 'Buscando la ubicación…',
    locationInfoEmpty: 'No se encontró ninguna ubicación',
    locationInfoError: 'La búsqueda falló. Inténtalo de nuevo',
    copyLocation: 'Copiar ubicación',
    geocoder: 'Geocodificador',
    mapInfo: 'Información del mapa',
    additionalAttributions: 'Atribución adicional',
    attributionLabel: 'Etiqueta del crédito',
    attributionDetails: 'URL o información adicional (opcional)',
    addAttribution: 'Añadir atribución',
    editAttribution: 'Editar {title}',
    removeAttribution: 'Eliminar {title}',
    mapInfoHint:
      'El nombre y la descripción se muestran en una tarjeta en el lado derecho del mapa.',
    mapInfoName: 'Nombre',
    mapInfoDescription: 'Descripción',
    mapInfoDescriptionHelp: 'Añade un enlace con [etiqueta](https://example.com).',
    legend: 'Leyenda',
    legendHint: 'Elige qué capas aparecen en la leyenda. Las capas siguen en el mapa.',
    legendEmpty: 'Añade una capa para elegir qué aparece en la leyenda.',
    legendHiddenByGroup: 'Oculta porque un grupo está excluido de la leyenda',
    legendHighlightRanges: 'Resaltar el rango seleccionado',
    legendFadeOtherLayers: 'Atenuar también las demás capas',
    legendHideInvisible: 'No mostrar capas ocultas en la leyenda',
    legendAllLayers: 'Todas las capas',
    fadeOnZoom: 'Atenuar con el zoom',
    fadeOnZoomHint: 'Define un rango de zoom para atenuar capas y anotaciones.',
    fadeOnZoomAdd: 'Añadir controlador',
    fadeOnZoomLayers: 'Capas y anotaciones',
    fadeOnZoomAppear: 'Aparición',
    fadeOnZoomFullStart: 'Inicio de opacidad total',
    fadeOnZoomFullEnd: 'Fin de opacidad total',
    fadeOnZoomDisappear: 'Desaparición',
    fadeOnZoomDelete: 'Eliminar controlador'
  },
  camera: {
    enableBookmarks: 'Activar marcadores',
    copyCoordinates: 'Copiar coordenadas',
    copiedCoordinates: 'Coordenadas copiadas',
    copyFailed: 'No se pudieron copiar las coordenadas',
    animation: 'Animación de cámara',
    animationAndBookmarks: 'Animación y marcadores',
    animationHint: 'Anima el mapa entre vistas guardadas.',
    enableAnimation: 'Activar animación de cámara',
    stop: 'Parada',
    stopName: 'Nombre de la parada',
    stopTrack: 'Paradas de la animación',
    holdSegment: 'Espera',
    travelSegment: 'Trayecto',
    pickCurrentLocation: 'Usar ubicación actual',
    currentView: 'Vista actual',
    addStop: 'Añadir parada',
    endOfTour: 'Fin del recorrido',
    hold: 'Espera (s)',
    travel: 'Trayecto a la siguiente (s)',
    travelToFirst: 'Trayecto a la primera (s)',
    loop: 'Volver a la primera parada en bucle',
    duplicate: 'Duplicar',
    goToStop: 'Ir a la parada',
    scrub: 'Tiempo del recorrido de cámara',
    elapsed: 'Tiempo transcurrido',
    duration: 'Duración del recorrido',
    pause: 'Pausar',
    play: 'Reproducir',
    restart: 'Reiniciar',
    bookmarks: 'Marcadores',
    bookmark: 'Marcador',
    bookmarkName: 'Nombre del marcador',
    reorderBookmark: 'Reordenar marcador',
    captureBookmark: 'Añadir marcador',
    bookmarksHint: 'Guarda vistas para volver a ellas más tarde.',
    singleMap: 'Usa un solo mapa 2D o 3D para editar las vistas de cámara.',
    goTo: 'Ir a',
    updateView: 'Actualizar vista',
    up: 'Subir',
    down: 'Bajar',
    delete: 'Borrar'
  },
  layerBlending: {
    title: 'Combinación de capas',
    additive: 'aditiva',
    normal: 'normal',
    subtractive: 'sustractiva'
  },
  overlayBlending: {
    title: 'Combinación de superposición del mapa',
    description: 'Combinar capas con el mapa base para que ambos sean visibles.',
    screen: 'mapa base oscuro',
    normal: 'normal',
    darken: 'mapa base claro'
  },
  columns: {
    title: 'Columnas',
    lat: 'lat',
    lng: 'lon',
    altitude: 'altitud',
    alt: 'altitud',
    id: 'id',
    timestamp: 'tiempo',
    icon: 'icono',
    angle: 'ángulo (grados)',
    geojson: 'geojson',
    geoarrow: 'geoarrow',
    geoarrow0: 'geoarrow origen',
    geoarrow1: 'geoarrow destino',
    token: 'token',
    sortBy: 'ordenar por',
    neighbors: 'vecinos',
    arc: {
      lat0: 'lat origen o id hex',
      lng0: 'lng origen o id hex',
      lat1: 'lat destino o id hex',
      lng1: 'lng destino o id hex'
    },
    line: {
      alt0: 'altitud origen',
      alt1: 'altitud destino'
    },
    grid: {
      worldUnitSize: 'Tamaño de la malla (km)'
    },
    hexagon: {
      worldUnitSize: 'Radio de hexágono (km)'
    },
    contour: {
      lat: 'Latitud',
      lng: 'Longitud',
      value: 'Valor',
      weight: 'Peso',
      density: 'Recuento de puntos'
    },
    hex_id: 'id hex',
    flowField: {
      u: 'U (hacia el este)',
      v: 'V (hacia el norte)',
      speed: 'Velocidad',
      direction: 'Dirección (de procedencia)'
    },
    flow: {
      source: {
        lat: 'lat origen',
        lng: 'lng origen',
        name: 'nombre origen',
        h3: 'H3 origen'
      },
      target: {
        lat: 'lat destino',
        lng: 'lng destino',
        name: 'nombre destino',
        h3: 'H3 destino'
      },
      count: 'cantidad'
    }
  },
  color: {
    customPalette: 'Paleta personalizada',
    hexColors: 'Colores hexadecimales',
    hexColorsInvalid:
      'Introduce colores hexadecimales de seis dígitos separados por comas o espacios.',
    hexColorsCount: 'Introduce entre 2 y {max} colores.',
    hexColorsMatch:
      'Introduce {count} colores para que coincidan con las bandas de color existentes.',
    hexColorsLabelConflict:
      'Conserva las bandas con etiquetas de leyenda personalizadas y usa colores distintos para ellas.',
    steps: 'pasos',
    type: 'tipo',
    colorBlindSafe: 'Seguro para daltónicos',
    reversed: 'invertida',
    disableStepReason:
      'No se puede cambiar el número de pasos con cortes de color personalizados, usa la paleta personalizada para editar los pasos',
    preset: 'Colores predefinidos',
    picker: 'Selector de color'
  },
  scale: {
    colorScale: 'Escala de color',
    sizeScale: 'Escala de tamaño',
    strokeScale: 'Escala de trazo',
    strokeColorScale: 'Escala de color de trazo',
    fillPatternScale: 'Escala de patrones',
    scale: 'Escala'
  },
  fileUploader: {
    message: 'Arrastra y suelta tus archivos aquí',
    chromeMessage:
      '*Los archivos se analizan en el navegador. Los archivos grandes pueden agotar la memoria; usa un conjunto de mosaicos para conjuntos de datos muy grandes.',
    disclaimer:
      '*kepler.gl es una aplicación del lado del cliente que no utiliza ningún servidor. Los datos solo existen en tu máquina/navegador. No se envían datos ni mapas a ningún servidor.',
    configUploadMessage:
      'Carga un archivo compatible o un mapa guardado en **Json**. Más información sobre [**formatos de archivo compatibles**]',
    replaceUploadMessage:
      'Carga un archivo compatible. Más información sobre [**formatos de archivo compatibles**]',
    browseFiles: 'explora tus archivos',
    uploading: 'Cargando',
    downloading: 'Descargando',
    fileNotSupported: 'El archivo {errorFiles} no es compatible.',
    or: 'o',
    dropMessage: 'Arrastra y suelta tus archivos aquí, {browse}, o',
    toAdd: 'Para añadir al mapa',
    includeDataset: 'Incluir {name}',
    largeDataset: 'Grande',
    largeDatasetWarning:
      'Este conjunto de datos es grande. Puede agotar la memoria, la creación de capas puede tardar mucho y la visualización puede ir lenta.',
    columnTypes: 'Tipos de columna',
    changeColumnTypes: 'Cambiar los tipos de columna de {name}',
    applyColumnTypes: 'Aplicar',
    unconvertedValues:
      '{count, plural, one {# valor no se ajusta al tipo de su columna y quedará vacío} other {# valores no se ajustan al tipo de su columna y quedarán vacíos}}',
    readyToAdd: '{size} - Archivo listo para añadir al mapa',
    readyToAddNoSize: 'Archivo listo para añadir al mapa',
    loadingProgress: 'Cargando ({loaded} / {total})',
    loading: 'Cargando...',
    unableToLoad: 'No se pudo cargar el archivo',
    unsupported: 'Tipo o formato de archivo no compatible',
    addImageSeparately: 'Suelta las imágenes de una en una para añadirlas como mapa de bits',
    addFilesBeforeImage: 'Añade primero los demás archivos y luego suelta esta imagen por separado',
    urlPlaceholder: 'Introduce la URL del conjunto de datos',
    fetch: 'Cargar',
    addUrl: 'Añadir',
    format: 'Formato',
    formatAuto: 'Automático',
    cors: 'La URL debe permitir [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS).'
  },
  tilesetSetup: {
    header: 'Configurar mosaicos vectoriales',
    rasterTileHeader: 'Configurar mosaicos ráster',
    addTilesetText: 'Añadir conjunto de mosaicos'
  },
  geocoder: {
    title: 'Introduce una dirección o coordenadas, ej. 37.79,-122.40',
    limitSearch: 'Limitar la búsqueda a la vista',
    showLocationInfo: 'Información de la ubicación en el menú del mapa',
    pinColor: 'Color del pin',
    focusMode: 'Enfoque del resultado',
    focusModes: {fitBounds: 'Ajustar al área del resultado', centerPin: 'Centrar en el pin'}
  },
  fieldSelector: {
    reorderField: 'Reordenar {field}',
    clearAll: 'Quitar todos',
    formatting: 'Formato'
  },
  compare: {
    modeLabel: 'Modo Comparación',
    typeLabel: 'Tipo de Comparación',
    types: {
      absolute: 'Absoluta',
      relative: 'Relativa'
    }
  },
  mapAttribution: {sourceCredits: 'Créditos de las fuentes'},
  mapPopover: {
    primary: 'Principal',
    editValues: 'Editar valores',
    invalidValue: 'Introduce un valor válido ({type})',
    bandValues: 'Valores de banda',
    rgbaChannels: 'Canales RGBA',
    reportedValues: 'Valores registrados',
    variableOverTime: '{variable} a lo largo del tiempo',
    loadingSeries: 'Cargando serie temporal…',
    partialSeries:
      'Mostrando {count, number} de {total, number} pasos de tiempo en torno al momento actual.',
    emptySeries: 'No hay datos en esta ubicación.',
    failedSeries: 'No se pudo cargar la serie temporal.',
    variableByDimension: '{variable} por {dimension}',
    partialProfile:
      'Mostrando {count, number} de {total, number} niveles en torno al nivel actual.',
    loadingProfile: 'Cargando perfil…',
    failedProfile: 'No se pudo cargar el perfil.'
  },
  density: 'densidad',
  'Bug Report': 'Informe de errores',
  'User Guide': 'Guía de usuario',
  Save: 'Guardar',
  Share: 'Compartir',
  flow: {
    tooltip: {
      location: {
        name: 'Nombre',
        incomingCount: 'Entrantes',
        outgoingCount: 'Salientes',
        internalCount: 'Internos'
      },
      flow: {
        sourceName: 'Origen',
        targetName: 'Destino',
        count: 'Cantidad'
      }
    }
  },
  jsonEditor: {
    apply: 'Aplicar',
    format: 'Dar formato',
    reset: 'Restablecer',
    configApplied: 'Configuración aplicada',
    applyFailed: 'No se pudo aplicar la configuración',
    textarea: 'Configuración JSON'
  },
  mapLegend: {
    min: 'Mín.',
    max: 'Máx.',
    layers: {
      contour: {levels: 'Niveles de isolíneas'},
      line: {
        singleColor: {
          sourceColor: 'Origen',
          targetColor: 'Destino'
        }
      },
      arc: {
        singleColor: {
          sourceColor: 'Origen',
          targetColor: 'Destino'
        }
      },
      default: {
        singleColor: {
          color: 'Color de relleno',
          strokeColor: 'Contorno'
        }
      }
    }
  }
};
