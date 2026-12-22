// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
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
    background: 'Fondo'
  },
  panel: {
    text: {
      label: 'Etiquetas',
      labelWithId: 'Etiqueta {labelId}',
      fontSize: 'Tamaño de fuente',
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
    basic: 'Básico',
    trailLength: 'Longitud de la estela',
    trailLengthDescription: 'Número de segundos hasta que el recorrido desaparezca por completo',
    newLayer: 'nueva capa',
    elevationByDescription: 'Si está desactivado, la altura se basa en el recuento de puntos',
    colorByDescription: 'Si está desactivado, el color se basa en el recuento de puntos',
    aggregateBy: '{field} agregado por',
    '3DModel': 'Modelo 3D',
    '3DModelOptions': 'Opciones del modelo 3D',
    service: 'Servicio',
    layer: 'Capa',
    appearance: 'Apariencia',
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
      icon: 'icono',
      heatmap: 'mapa de calor',
      hexagon: 'hexágono',
      hexagonid: 'H3',
      trip: 'viaje',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'campo de flujo',
      '3d': '3D',
      flow: 'flujo',
      vectortile: 'mosaico vectorial',
      rastertile: 'mosaico ráster',
      wms: 'WMS',
      tile3d: 'mosaico 3D'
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
    angle: 'Ángulo',
    strokeWidth: 'Ancho del trazo (píxeles)',
    strokeWidthRange: 'Rango del ancho del trazo',
    radius: 'Radio',
    fixedRadius: 'Radio fijo en metros',
    fixedRadiusDescription: 'Convertir el radio en radio absoluto en metros, p. ej. 5 a 5 metros',
    radiusRange: 'Rango de radio',
    clusterRadius: 'Radio del clúster en píxeles',
    radiusRangePixels: 'Rango del radio en píxeles',
    minClusterSize: 'Mínimo de puntos por clúster',
    minClusterSizeDescription:
      'Oculta los clústeres con menos puntos que este valor, p. ej. 2 elimina los de un solo punto',
    billboard: 'Modo cartel',
    billboardDescription: 'Oriente la geometría hacia la cámara',
    fadeTrail: 'Desvanecer estela',
    opacity: 'Opacidad',
    pointSize: 'Tamaño del punto',
    coverage: 'Cobertura',
    outline: 'Contorno',
    colorRange: 'Rango de color',
    stroke: 'Trazo',
    strokeColor: 'Color de trazo',
    strokeColorRange: 'Rango de color de trazo',
    targetColor: 'Color destino',
    colorAggregation: 'Agregación de color',
    heightAggregation: 'Agregación de la altura',
    weightAggregation: 'Agregación del peso',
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
    showNeighborOnHover: 'Resaltar vecinos al pasar el cursor',
    showHighlightColor: 'Mostrar color de resaltado',
    darkModeEnabled: 'Mapa base oscuro',
    transparentBackground: 'Fondo transparente'
  },
  layerManager: {
    addData: 'Añadir datos',
    addLayer: 'Añadir capa',
    layerBlending: 'Combinación de capas',
    overlayBlending: 'Combinación de superposición'
  },
  mapManager: {
    mapStyle: 'Estilo de mapa',
    addMapStyle: 'Añadir estilo de mapa',
    '3dBuildingColor': 'Color de los edificios 3D',
    backgroundColor: 'Color de fondo'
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
    type: 'Tipo',
    lineWidth: 'Ancho de línea',
    color: 'Color',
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
    timezone: 'Zona horaria',
    selectTimezone: 'Seleccionar zona horaria de visualización'
  },
  datasetTitle: {
    showDataTable: 'Mostrar la tabla de datos',
    removeDataset: 'Eliminar conjunto de datos',
    refreshDataset: 'Actualizar conjunto de datos',
    refreshFailed: 'Error al actualizar',
    refreshSettings: 'Ajustes de actualización',
    refreshOff: 'Desactivado',
    refresh10s: '10s',
    refresh15s: '15s',
    refresh1m: '1 min',
    refresh5m: '5 min',
    refresh15m: '15 min',
    refreshCustom: 'Personalizado'
  },
  datasetInfo: {
    rowCount: '{rowCount} filas',
    vectorTile: 'Mosaico vectorial',
    rasterTile: 'Mosaico ráster',
    wmsTile: 'Mosaico WMS',
    tile3d: 'Mosaico 3D',
    remoteFile: '{rowCount} filas (remoto)',
    refreshInterval: 'Actualización',
    refreshCustomSeconds: 'Segundos',
    refreshing: 'Actualizando…',
    refreshingPercent: 'Actualizando {percent}%'
  },
  tooltip: {
    hideLayer: 'Ocultar la capa',
    showLayer: 'Mostrar la capa',
    hideFeature: 'Ocultar la entidad',
    showFeature: 'Mostrar la entidad',
    hide: 'Ocultar',
    show: 'Mostrar',
    removeLayer: 'Eliminar capa',
    duplicateLayer: 'Duplicar capa',
    zoomToLayer: 'Acercar a la capa',
    resetAfterError: 'Intenta activar la capa después de un error',
    layerSettings: 'Configuración de capa',
    closePanel: 'Cerrar el panel actual',
    switchToDualView: 'Cambiar a la vista de mapa dual',
    selectSplitMode: 'Seleccionar modo de vista del mapa',
    singleView: 'Único',
    dualView: 'Doble',
    swipeView: 'Comparar',
    showLegend: 'Mostrar leyenda',
    disable3DMap: 'Desactivar mapa 3D',
    DrawOnMap: 'Dibujar en el mapa',
    copyAllSketches: 'Copiar todos los bocetos al portapapeles como GeoJSON',
    convertToLayer: 'Convertir los bocetos en una capa GeoJSON y borrar el dibujo',
    selectLocale: 'Seleccionar idioma',
    switchToLightTheme: 'Cambiar a tema claro',
    switchToDarkTheme: 'Cambiar a tema oscuro',
    switchToSpaceTheme: 'Cambiar a tema espacial',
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
    previousInterval: 'Intervalo anterior',
    nextInterval: 'Intervalo siguiente',
    speed: 'velocidad',
    play: 'reproducir',
    pause: 'pausar',
    reset: 'restablecer',
    export: 'exportar',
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
  exportVideoModal: {
    animation: 'Animación',
    settings: 'Configuración'
  },
  modal: {
    title: {
      deleteDataset: 'Borrar conjunto de datos',
      addDataToMap: 'Añadir datos al mapa',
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
      defaultConfirm: 'Confirmar'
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
      mapLegendTitle: 'Leyenda del mapa',
      mapLegendAdd: 'Añadir leyenda al mapa',
      chartsTitle: 'Gráficos',
      chartsAdd: 'Añadir gráficos al mapa'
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
    deleteData: {
      warning: 'estás a punto de borrar este conjunto de datos. Afectará a {length} capas'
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
      html: {
        selection: 'Exportar tu mapa como un archivo HTML interactivo.',
        tokenTitle: 'Token de acceso de Mapbox',
        tokenSubtitle: 'Utiliza tu propio token de acceso de Mapbox en el archivo HTML (opcional)',
        tokenPlaceholder: 'Pega tu token de acceso de Mapbox',
        tokenMisuseWarning:
          '* Si no proporcionas tu propio token, el mapa podría fallar en cualquier momento cuando reemplacemos nuestro token para evitar abusos. ',
        tokenSecurityWarning:
          '* Advertencia: tu token de Mapbox se incrustará en el archivo HTML exportado. Cualquier persona con acceso a este archivo podrá ver y usar tu token. Utiliza un token de alcance limitado con restricciones de URL cuando sea posible. ',
        tokenDisclaimer:
          'Puedes cambiar el token de Mapbox posteriormente utilizando estas instrucciones: ',
        tokenUpdate: 'Descubre cómo actualizar el token.',
        modeTitle: 'Modo del mapa',
        modeSubtitle1: 'Elige qué pueden hacer los espectadores.',
        modeSubtitle2: 'Más información',
        modeDescription: 'Permitir a los usuarios {mode} el mapa',
        read: 'Solo ver',
        edit: 'Ver y editar'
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
    loadData: {
      upload: 'Cargar archivos',
      tileset: 'Conjunto de mosaicos',
      storageShort: 'Desde almacenamiento',
      storage: 'Cargar desde almacenamiento'
    },
    tripInfo: {
      title: 'Crear viajes a partir de GeoJson',
      titleTable: 'Crear viajes a partir de una lista de puntos',
      description1:
        'Para animar la ruta, los datos GeoJSON deben contener `LineString` en la geometría de la entidad, y las coordenadas de LineString deben tener 4 elementos con el formato\n```json\n[longitude, latitude, altitude, timestamp]\n```\nEl 4.º elemento es una marca de tiempo. Los formatos de marca de tiempo válidos incluyen unix en segundos, como `1564184363`, o en milisegundos, como `1564184363000`.',
      descriptionTable1:
        'Los viajes se pueden crear uniendo una lista de puntos de latitud y longitud, ordenando por marcas de tiempo y agrupando por identificadores únicos.',
      example: 'Ejemplo de GeoJSON'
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
    geocoder: 'Geocodificador',
    legend: 'Leyenda',
    legendHint: 'Elige qué capas aparecen en la leyenda. Las capas siguen en el mapa.',
    legendEmpty: 'Añade una capa para elegir qué aparece en la leyenda.',
    legendHiddenByGroup: 'Oculta porque un grupo está excluido de la leyenda',
    legendHideInvisible: 'No mostrar capas ocultas en la leyenda',
    legendAllLayers: 'Todas las capas'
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
    hex_id: 'id hex',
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
    browseFiles: 'explora tus archivos',
    uploading: 'Cargando',
    downloading: 'Descargando',
    fileNotSupported: 'El archivo {errorFiles} no es compatible.',
    or: 'o',
    dropMessage: 'Arrastra y suelta tus archivos aquí, {browse}, o',
    urlPlaceholder: 'Introduce la URL del conjunto de datos',
    fetch: 'Cargar',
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
    title: 'Introduce una dirección o coordenadas, ej. 37.79,-122.40'
  },
  fieldSelector: {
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
  mapPopover: {
    primary: 'Principal'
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
  mapLegend: {
    layers: {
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
