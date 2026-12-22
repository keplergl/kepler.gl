// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    weight: 'Peso',
    label: 'Rótulo',
    fillColor: 'Cor do preenchimento',
    color: 'Cor',
    strokeColor: 'Cor da borda',
    radius: 'Raio',
    outline: 'Contorno',
    stroke: 'Traçado',
    density: 'Densidade',
    height: 'Altura',
    elevationOffset: 'deslocamento de elevação',
    coverage: 'Cobertura',
    sum: 'Soma',
    pointCount: 'Contagem de Pontos'
  },
  placeholder: {
    search: 'Pesquisar',
    selectField: 'Selecione um campo',
    yAxis: 'Eixo Y',
    selectType: 'Selecione um Tipo',
    selectValue: 'Selecione um valor',
    enterValue: 'Insira um valor',
    empty: 'Vazio',
    selectLayer: 'Selecione uma camada',
    endTimeField: 'Selecione a hora de término'
  },
  misc: {
    by: '',
    valuesIn: 'Valores em',
    valueEquals: 'Valor igual a',
    dataSource: 'Origem dos dados',
    brushRadius: 'Raio do Traço (km)',
    empty: ' '
  },
  mapLayers: {
    title: 'Camadas do mapa',
    label: 'Rótulo',
    road: 'Estrada',
    border: 'Fronteira',
    building: 'Edifícios',
    water: 'Água',
    land: 'Terra',
    '3dBuilding': 'Edifícios em 3D',
    background: 'Fundo'
  },
  panel: {
    text: {
      label: 'Rótulos',
      labelWithId: 'Rótulo {labelId}',
      fontSize: 'Tamanho da fonte',
      fontWeight: 'Peso da fonte',
      fontColor: 'Cor da fonte',
      textAnchor: 'Âncora do texto',
      alignment: 'Alinhamento',
      position: {
        label: 'Posição',
        aboveLeft: 'Acima à esquerda',
        above: 'Acima',
        aboveRight: 'Acima à direita',
        left: 'À esquerda',
        center: 'Centro',
        right: 'À direita',
        belowLeft: 'Abaixo à esquerda',
        below: 'Abaixo',
        belowRight: 'Abaixo à direita'
      },
      addMoreLabel: 'Adicionar rótulo',
      showSettings: 'Mostrar configurações dos rótulos',
      hideSettings: 'Ocultar configurações dos rótulos',
      removeLabel: 'Remover o rótulo do campo {field}',
      changeField: 'Alterar o campo {field}',
      font: 'Fonte',
      backgroundColor: 'Cor de fundo',
      outlineWidth: 'Largura do contorno',
      outlineColor: 'Cor do contorno',
      collisionEnabled: 'Ocultar rótulos sobrepostos'
    }
  },
  sidebar: {
    panels: {
      layer: 'Camadas',
      filter: 'Filtros',
      interaction: 'Interações',
      basemap: 'Mapa base',
      annotation: 'Anotações'
    },
    panelViewToggle: {
      list: 'Ver Lista',
      byDataset: 'Ver por Conjunto de dados'
    }
  },
  layer: {
    required: 'Obrigatório*',
    columnModesSeparator: 'Ou',
    radius: 'Raio',
    color: 'Cor',
    fillColor: 'Cor de preenchimento',
    outline: 'Contorno',
    weight: 'Peso',
    propertyBasedOn: '{property} baseada em',
    coverage: 'Cobertura',
    stroke: 'Traço',
    strokeWidth: 'Largura do Traçado',
    hoverOutlineWidth: 'Largura do contorno ao passar o cursor',
    strokeColor: 'Cor do Traçado',
    basic: 'Básico',
    trailLength: 'Comprimento da trilha',
    trailLengthDescription: 'Número de segundos para um caminho completamente desaparecer',
    newLayer: 'nova camada',
    elevationByDescription: 'Quando desligado, a altura é baseada na contagem de pontos',
    colorByDescription: 'Quando desligado, a cor é baseada na contagem de pontos',
    aggregateBy: '{field} agregado por',
    '3DModel': 'Modelo 3D',
    '3DModelOptions': 'Opções do Modelo 3D',
    service: 'Serviço',
    layer: 'Camada',
    appearance: 'Aparência',
    uniqueIdField: 'Campo ID único',
    hideNulls: 'Ocultar valores nulos',
    hideNullsDescription:
      'Quando ativado, entidades sem valor de cor de preenchimento são ocultadas. Quando desativado, elas são exibidas em cinza.',
    type: {
      point: 'ponto',
      arc: 'arco',
      line: 'linha',
      grid: 'grade',
      hexbin: 'agrupamento hexagonal',
      polygon: 'polígono',
      geojson: 'geojson',
      cluster: 'grupo',
      icon: 'ícone',
      heatmap: 'mapa de calor',
      hexagon: 'hexágono',
      hexagonid: 'H3',
      trip: 'viagem',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'campo de fluxo',
      '3d': '3D',
      flow: 'fluxo',
      vectortile: 'mosaico vetorial',
      rastertile: 'mosaico raster',
      wms: 'WMS',
      tile3d: 'mosaico 3D'
    },
    wms: {
      hover: 'Valor:'
    },
    layerUpdateError:
      'Ocorreu um erro ao atualizar a camada: {errorMessage}. Certifique-se de que o formato dos dados de entrada seja válido.',
    interaction: 'Interação',
    heatmap: 'Mapa de calor',
    aggregation: 'Agregação'
  },
  layerVisConfigs: {
    angle: 'Ângulo',
    strokeWidth: 'Largura do Traço (pixels)',
    strokeWidthRange: 'Intervalo da Largura do Traço',
    radius: 'Raio',
    fixedRadius: 'Raio fixo em metros',
    fixedRadiusDescription:
      'Converte o raio em raio absoluto em metros, por exemplo, 5 para 5 metros',
    radiusRange: 'Intervalo do Raio',
    clusterRadius: 'Raio do Agrupamento em pixels',
    radiusRangePixels: 'Intervalo do Raio em pixels',
    minClusterSize: 'Mínimo de pontos por cluster',
    minClusterSizeDescription:
      'Oculta clusters com menos pontos do que este valor, por exemplo, 2 remove os de um só ponto',
    billboard: 'Modo billboard',
    billboardDescription: 'Oriente a geometria em direção à câmera',
    fadeTrail: 'Esmaecer trilha',
    opacity: 'Opacidade',
    pointSize: 'Tamanho do ponto',
    coverage: 'Cobertura',
    outline: 'Contorno',
    colorRange: 'Intervalo de Cores',
    stroke: 'Traçado',
    strokeColor: 'Cor do Traçado',
    strokeColorRange: 'Intervalo de Cores do Traçado',
    targetColor: 'Cor de destino',
    colorAggregation: 'Agregação da Cor',
    heightAggregation: 'Agregação da Altura',
    weightAggregation: 'Agregação do Peso',
    resolutionRange: 'Intervalo de Resolução',
    sizeScale: 'Escala de tamanho',
    worldUnitSize: 'Tamanho da unidade do mundo',
    elevationScale: 'Escala de Elevação',
    elevationOffset: 'Deslocamento de Elevação',
    elevationOffsetDescription: 'Eleva polígonos extrudidos do chão (mesmas unidades que a altura)',
    elevationOffsetRange: 'Intervalo de Deslocamento de Elevação',
    enableElevationZoomFactor: 'Use fator de zoom de elevação',
    enableElevationZoomFactorDescription:
      'Ajuste a altura / elevação com base no fator de zoom atual',
    enableHeightZoomFactor: 'Usar fator de zoom de altura',
    heightScale: 'Escala de Altura',
    coverageRange: 'Intervalo de cobertura',
    highPrecisionRendering: 'Renderização de Alta Precisão',
    highPrecisionRenderingDescription: 'Alta precisão resultará em desempenho mais lento',
    height: 'Altura',
    heightDescription:
      'Clique no botão no canto superior direito para trocar para a visualização 3d',
    fill: 'Preenchimento',
    enablePolygonHeight: 'Habilitar Altura de Polígono',
    showWireframe: 'Mostrar Wireframe',
    weightIntensity: 'Intensidade do peso',
    intensity: 'Intensidade',
    threshold: 'Limiar',
    zoomScale: 'Escala do Zoom',
    heightRange: 'Intervalo da Altura',
    heightMultiplier: 'Multiplicador de altura',
    fixedHeight: 'Altura fixa',
    fixedHeightDescription: 'Use a altura sem modificações',
    fixedElevation: 'Elevação fixa',
    fixedElevationDescription: 'Use o deslocamento de elevação sem modificações',
    allowHover: 'Mostrar dica de ferramenta',
    allowHoverDescription:
      'Mostrar ou ocultar dica de ferramenta ao passar o cursor sobre as entidades da camada',
    flow: {
      fade: 'Esmaecimento',
      fadeEnabled: 'Esmaecimento',
      fadeAmount: 'Quantidade de esmaecimento',
      display: 'Exibição',
      renderingMode: 'Estilo de linha',
      renderingModes: {
        straight: 'Reta',
        curved: 'Curva',
        'animated-straight': 'Animada'
      },
      adaptiveScalesEnabled: 'Escalas adaptativas',
      clusteringEnabled: 'Agrupamento',
      lineThicknessScale: 'Espessura da linha',
      lineCurviness: 'Curvatura',
      locationTotalsEnabled: 'Totais de localização',
      maxTopFlowsDisplayNum: 'Máx. fluxos principais'
    },
    showNeighborOnHover: 'Destacar vizinhos ao passar o cursor',
    showHighlightColor: 'Mostrar cor de destaque',
    darkModeEnabled: 'Mapa base escuro',
    transparentBackground: 'Fundo transparente'
  },
  layerManager: {
    addData: 'Adicionar Dados',
    addLayer: 'Adicionar Camada',
    layerBlending: 'Mistura de Camada',
    overlayBlending: 'Mistura de sobreposição'
  },
  mapManager: {
    mapStyle: 'Estilo do Mapa',
    addMapStyle: 'Adicionar Estilo de Mapa',
    '3dBuildingColor': 'Cor do Edifício 3D',
    backgroundColor: 'Cor de Fundo'
  },
  effectManager: {
    effects: 'Efeitos',
    addEffect: 'Adicionar efeito',
    pickDateTime: 'Selecionar data/hora',
    currentTime: 'Hora atual',
    pickCurrrentTime: 'Selecionar hora atual',
    date: 'Data',
    time: 'Hora',
    timezone: 'Fuso horário'
  },
  annotationManager: {
    title: 'Anotações',
    addAnnotation: 'Adicionar',
    type: 'Tipo',
    lineWidth: 'Largura da linha',
    color: 'Cor',
    textSide: 'Lado do texto',
    textPlacement: 'Posição'
  },
  effectDescription: {
    lightAndShadow:
      'Simula iluminação solar realista e projeção de sombras com base na hora do dia e localização geográfica. Intensidade de sombra, cores de luz solar e ambiente ajustáveis.',
    ink: 'Aplica um estilo artístico de tinta que escurece as bordas e cria uma aparência desenhada à mão. Ajuste a intensidade para controlar o efeito.',
    brightnessContrast:
      'Ajusta o brilho e o contraste gerais do mapa. Use valores positivos para aumentar o brilho ou contraste, valores negativos para escurecer ou achatar a imagem.',
    hueSaturation:
      'Altera o tom de cor e ajusta a saturação em todo o mapa. Útil para criar temas de cor ou dessaturar a vista.',
    vibrance:
      'Aumenta seletivamente a intensidade de cores suaves sem sobressaturar as já vivas. Produz um realce de cor mais natural que a saturação.',
    sepia:
      'Aplica um tom acastanhado quente que lembra fotografias envelhecidas. Controle a quantidade para misturar entre as cores originais e o aspecto sépia.',
    dotScreen:
      'Converte a imagem em um padrão de pontos monocromáticos, semelhante à impressão de meios-tons de jornal. Ajuste o ângulo, tamanho dos pontos e posição central.',
    colorHalftone:
      'Simula a impressão de meios-tons de cor CMYK com padrões de pontos separados para cada canal de cor. Controle o ângulo, tamanho dos pontos e posição central.',
    noise:
      'Adiciona ruído aleatório estilo grão de filme ao mapa. Útil para uma estética texturizada e analógica ou para reduzir banding de cor.',
    triangleBlur:
      'Aplica um desfoque suave do tipo gaussiano uniformemente no mapa. Controle o raio do desfoque para ajustar o nível de suavidade.',
    zoomBlur:
      'Cria um desfoque de movimento radial que emana de um ponto central, simulando um zoom de câmera. Ajuste a intensidade e a posição central.',
    tiltShift:
      'Simula um efeito de lente tilt-shift que desfoca áreas fora de uma faixa focal, criando uma aparência de maquete em miniatura. Defina a faixa focal com posições de início/fim.',
    edgeWork:
      'Destaca as bordas estruturais da imagem usando um estilo artístico de desenho a carvão. Ajuste o raio de detecção para controlar a espessura da linha.',
    vignette:
      'Escurece os cantos e bordas do mapa, direcionando o foco para o centro. Controle a quantidade de escurecimento e o raio da área clara.',
    magnify:
      'Cria uma sobreposição de lupa circular em uma posição configurável. Ajuste o tamanho, o nível de zoom e a largura da borda.',
    hexagonalPixelate:
      'Substitui a imagem por uma grade de mosaicos hexagonais, cada um preenchido com a cor média da área que cobre. Ajuste a escala do mosaico.',
    distanceFog:
      'Desvanece objetos distantes em uma cor de neblina com base na profundidade em relação à câmera, realçando a sensação de profundidade. Controle a densidade, distância inicial, alcance e cor da neblina.',
    surfaceFog:
      'Renderiza neblina ou água reflexiva em uma elevação definida. Ajuste a elevação, a espessura da transição, a densidade e a cor.'
  },
  layerConfiguration: {
    defaultDescription: 'Calcular {property} baseada no campo selecionado',
    howTo: 'Como fazer',
    showColorChart: 'Mostrar gráfico de cores',
    hideColorChart: 'Ocultar gráfico de cores'
  },
  filterManager: {
    addFilter: 'Adicionar Filtro',
    timeFilterSync: 'Conjuntos sincronizados',
    timeLayerSync: 'Vincular à linha do tempo da camada',
    timeLayerUnsync: 'Desvincular da linha do tempo da camada',
    column: 'Coluna',
    timeIntervalEndField: 'Hora de término',
    timeIntervalEndFieldHint:
      'Opcional. As entidades permanecem visíveis enquanto a janela de reprodução se sobrepõe a este intervalo.',
    timezone: 'Fuso horário',
    selectTimezone: 'Selecionar fuso horário de exibição'
  },
  datasetTitle: {
    showDataTable: 'Mostrar tabela de dados',
    removeDataset: 'Remover conjunto de dados',
    refreshDataset: 'Atualizar conjunto de dados',
    refreshFailed: 'Falha ao atualizar',
    refreshSettings: 'Configurações de atualização',
    refreshOff: 'Desligado',
    refresh10s: '10s',
    refresh15s: '15s',
    refresh1m: '1 min',
    refresh5m: '5 min',
    refresh15m: '15 min',
    refreshCustom: 'Personalizado'
  },
  datasetInfo: {
    rowCount: '{rowCount} linhas',
    vectorTile: 'Mosaico vetorial',
    rasterTile: 'Mosaico raster',
    wmsTile: 'Mosaico WMS',
    tile3d: 'Mosaico 3D',
    remoteFile: '{rowCount} linhas (remoto)',
    refreshInterval: 'Atualização',
    refreshCustomSeconds: 'Segundos',
    refreshing: 'Atualizando…',
    refreshingPercent: 'Atualizando {percent}%'
  },
  tooltip: {
    hideLayer: 'Ocultar camada',
    showLayer: 'mostrar camada',
    hideFeature: 'Ocultar entidade',
    showFeature: 'Mostrar entidade',
    hide: 'ocultar',
    show: 'mostrar',
    removeLayer: 'Remover Camada',
    duplicateLayer: 'Duplicar camada',
    zoomToLayer: 'Aplicar zoom à camada',
    resetAfterError: 'Tente habilitar a camada após um erro',
    layerSettings: 'Configurações de Camada',
    closePanel: 'Fechar painel atual',
    switchToDualView: 'Trocar para visualização dupla de mapa',
    selectSplitMode: 'Selecionar modo de visualização do mapa',
    singleView: 'Único',
    dualView: 'Duplo',
    swipeView: 'Comparar',
    showLegend: 'mostrar legenda',
    disable3DMap: 'Desabilitar Mapa 3D',
    DrawOnMap: 'Desenhar no mapa',
    copyAllSketches: 'Copiar todos os esboços para a área de transferência como GeoJSON',
    convertToLayer: 'Transformar os esboços em uma camada GeoJSON e limpar o desenho',
    selectLocale: 'Selecionar idioma',
    switchToLightTheme: 'Mudar para tema claro',
    switchToDarkTheme: 'Mudar para tema escuro',
    switchToSpaceTheme: 'Mudar para tema espacial',
    showAiAssistantPanel: 'Mostrar assistente de IA',
    hideAiAssistantPanel: 'Ocultar assistente de IA',
    hideLayerPanel: 'Ocultar painel de camadas',
    showLayerPanel: 'Mostrar painel de camadas',
    moveToTop: 'Mover para o topo das camadas',
    selectBaseMapStyle: 'Selecionar o Estilo do Mapa Base',
    removeBaseMapStyle: 'Remover estilo de mapa base',
    delete: 'Excluir',
    timePlayback: 'Reprodução temporal',
    timeFilterSync: 'Adicionar filtro sincronizado',
    cloudStorage: 'Armazenamento em nuvem',
    '3DMap': 'Mapa 3D',
    animationByWindow: 'Janela de tempo móvel',
    animationByIncremental: 'Janela de tempo incremental',
    animationByInterval: 'Passo por intervalo',
    previousInterval: 'Intervalo anterior',
    nextInterval: 'Próximo intervalo',
    speed: 'velocidade',
    play: 'reproduzir',
    pause: 'pausar',
    reset: 'redefinir',
    export: 'exportar',
    timeLayerSync: 'Vincular com a linha do tempo da camada',
    timeLayerUnsync: 'Desvincular da linha do tempo da camada',
    syncTimelineStart: 'Início do período de tempo do filtro atual',
    syncTimelineEnd: 'Fim do período de tempo do filtro atual',
    showEffectPanel: 'Mostrar painel de efeitos',
    hideEffectPanel: 'Ocultar painel de efeitos',
    showChartPanel: 'Mostrar gráficos',
    hideChartPanel: 'Ocultar gráficos',
    showAnnotationPanel: 'Mostrar anotações',
    hideAnnotationPanel: 'Ocultar anotações',
    removeAnnotation: 'Remover anotação',
    duplicateAnnotation: 'Duplicar anotação',
    hideAnnotation: 'Ocultar anotação',
    showAnnotation: 'Mostrar anotação',
    annotationSettings: 'Configurações da anotação',
    removeEffect: 'Remover efeito',
    disableEffect: 'Desativar efeito',
    effectSettings: 'Configurações de efeito',
    editLayerJson: 'Editar JSON da camada',
    editFilterJson: 'Editar JSON do filtro',
    editEffectJson: 'Editar JSON do efeito',
    editViewportJson: 'Editar JSON da viewport',
    editAnimationJson: 'Editar JSON da animação',
    editChartJson: 'Editar JSON do gráfico'
  },
  toolbar: {
    exportImage: 'Exportar Imagem',
    exportData: 'Exportar Dados',
    exportMap: 'Exportar Mapa',
    exportVideo: 'Exportar Vídeo',
    shareMapURL: 'Compartilhar URL do Mapa',
    saveMap: 'Salvar Mapa',
    select: 'selecionar',
    point: 'ponto',
    line: 'linha',
    polygon: 'polígono',
    rectangle: 'retângulo',
    circle: 'círculo',
    lasso: 'laço',
    copyAll: 'Copiar tudo',
    convertToLayer: 'Converter\nem camada',
    hide: 'ocultar',
    show: 'mostrar',
    ...LOCALES
  },
  editor: {
    filterLayer: 'Filtrar camadas',
    filterLayerDisabled: 'Geometrias não poligonais não podem ser usadas para filtragem',
    copyGeometry: 'Copiar geometria',
    extractData: 'Extrair dados',
    extractFromLayer: 'da camada {layerName}',
    editProperties: 'Editar propriedades',
    propertyName: 'Propriedade',
    propertyValue: 'Valor',
    removeProperty: 'Remover propriedade',
    polygonFilter: 'Filtro de polígono',
    noLayersToFilter: 'Sem camadas para filtrar',
    noLayersToExtract: 'Sem camadas para extrair'
  },
  exportVideoModal: {
    animation: 'Animação',
    settings: 'Configurações'
  },
  modal: {
    title: {
      deleteDataset: 'Excluir Conjunto de Dados',
      addDataToMap: 'Adicionar Dados ao Mapa',
      exportImage: 'Exportar Imagem',
      exportData: 'Exportar Dados',
      exportMap: 'Exportar Mapa',
      exportVideo: 'Exportar Vídeo',
      addCustomMapboxStyle: 'Adicionar estilo de mapa personalizado',
      saveMap: 'Salvar Mapa',
      shareURL: 'Compartilhar URL'
    },
    button: {
      delete: 'Excluir',
      download: 'Baixar',
      export: 'Exportar',
      addStyle: 'Adicionar Estilo',
      save: 'Salvar',
      defaultCancel: 'Cancelar',
      defaultConfirm: 'Confirmar'
    },
    exportImage: {
      ratioTitle: 'Proporção',
      ratioDescription: 'Escolha a proporção para vários usos.',
      ratioOriginalScreen: 'Tela Original',
      ratioCustom: 'Personalizado',
      ratio4_3: '4:3',
      ratio16_9: '16:9',
      resolutionTitle: 'Resolução',
      resolutionDescription: 'Alta resolução é melhor para impressões.',
      resolutionPlaceholder: 'Selecionar resolução...',
      mapLegendTitle: 'Legenda do Mapa',
      mapLegendAdd: 'Adicionar Legenda no mapa',
      chartsTitle: 'Gráficos',
      chartsAdd: 'Adicionar gráficos no mapa'
    },
    exportVideo: {
      animation: 'Animação',
      settings: 'Configurações'
    },
    exportData: {
      datasetTitle: 'Conjunto de dados',
      datasetSubtitle: 'Escolha os conjuntos de dados que você quer exportar',
      allDatasets: 'Todos',
      dataTypeTitle: 'Tipo de Dado',
      dataTypeSubtitle: 'Escolha o tipo de dados que você quer exportar',
      filterDataTitle: 'Filtrar Dados',
      filterDataSubtitle: 'Você pode escolher exportar os dados originais ou os dados filtrados',
      filteredData: 'Dados Filtrados',
      unfilteredData: 'Dados não filtrados',
      fileCount: '{fileCount} Arquivos',
      rowCount: '{rowCount} Linhas',
      tiledDatasetWarning:
        '* A exportação de dados para conjuntos de dados em mosaico não é suportada'
    },
    deleteData: {
      warning: 'você irá excluir este conjunto de dados. Isso afetará {length} camadas'
    },
    addStyle: {
      publishTitle:
        '2. Se você informou uma URL de estilo do Mapbox no passo 1, publique o seu estilo no Mapbox ou forneça a chave de acesso. (Opcional)',
      publishSubtitle1: 'Você pode criar o seu próprio estilo em',
      publishSubtitle2: 'e',
      publishSubtitle3: 'publicar',
      publishSubtitle4: 'o estilo.',
      publishSubtitle5: 'Para utilizar estilo privado, cole a sua',
      publishSubtitle6: 'chave de acesso',
      publishSubtitle7:
        'aqui. *kepler.gl é uma aplicação que roda no cliente, os dados permanecem no seu navegador.',
      exampleToken: 'e.g. pk.abcdefg.xxxxxx',
      pasteTitle: '1. Cole a URL do estilo',
      pasteSubtitle0: 'A URL do estilo pode ser uma',
      pasteSubtitle1: 'O que é uma',
      pasteSubtitle2: 'URL de estilo do Mapbox',
      pasteSubtitle3: 'ou um style.json que siga a',
      pasteSubtitle4: 'especificação Mapbox GL Style Spec',
      namingTitle: '3. Nomeie o seu estilo'
    },
    shareMap: {
      title: 'Compartilhar Mapa',
      shareUriTitle: 'Compartilhar a URL do Mapa',
      shareUriSubtitle: 'Gerar a url do mapa e compartilhar com outros',
      cloudTitle: 'Armazenamento em nuvem',
      cloudSubtitle:
        'Conecte-se e envie os dados do mapa para o seu armazenamento em nuvem pessoal',
      shareDisclaimer:
        'kepler.gl salvará os dados do seu mapa no seu armazenamento em nuvem pessoal. Apenas pessoas com a URL podem acessar o seu mapa e os dados. Você pode editar/excluir o arquivo de dados na sua conta na nuvem a qualquer momento.',
      gotoPage: 'Vá para a sua página Kepler.gl {currentProvider}'
    },
    statusPanel: {
      mapUploading: 'Enviando Mapa',
      error: 'Erro'
    },
    saveMap: {
      title: 'Armazenamento em nuvem',
      subtitle: 'Conecte-se para salvar o mapa no seu armazenamento em nuvem pessoal'
    },
    providerSelect: {
      disclaimer:
        'Entre com a sua própria conta. Os mapas são armazenados no seu armazenamento pessoal do provedor que você escolher, não no Kepler.gl.'
    },
    exportMap: {
      formatTitle: 'Formato do mapa',
      formatSubtitle: 'Escolher o formato de mapa para exportar',
      html: {
        selection: 'Exportar seu mapa em um arquivo html interativo.',
        tokenTitle: 'Chave de acesso do Mapbox',
        tokenSubtitle: 'Use a sua própria chave de acesso Mapbox em seu arquivo html (opcional)',
        tokenPlaceholder: 'Cole a sua chave de acesso Mapbox',
        tokenMisuseWarning:
          '* Se você não fornecer a sua própria chave de acesso, o mapa pode deixar de ser exibido a qualquer momento quando substituirmos a nossa para evitar mau uso. ',
        tokenSecurityWarning:
          '* Aviso: seu token Mapbox será incorporado no arquivo HTML exportado. Qualquer pessoa com acesso a este arquivo poderá ver e usar seu token. Use um token com restrições de URL quando possível. ',
        tokenDisclaimer:
          'Você pode trocar a sua chave de acesso Mapbox mais tarde utilizando as instruções seguintes: ',
        tokenUpdate: 'Saiba como atualizar a chave de acesso.',
        modeTitle: 'Modo do Mapa',
        modeSubtitle1: 'Escolha o que os visualizadores podem fazer.',
        modeSubtitle2: 'Saiba mais',
        modeDescription: 'Permitir que os usuários possam {mode} o mapa',
        read: 'Somente visualizar',
        edit: 'Visualizar e editar'
      },
      json: {
        configTitle: 'Configurações do Mapa',
        configDisclaimer:
          'A configuração do mapa será incluída no arquivo Json. Se você está utilizando kepler.gl no seu próprio aplicativo, pode copiar essa configuração e passá-la para ',
        selection:
          'Exportar os dados e as configurações atuais do mapa em um único arquivo Json. Mais tarde, você pode abrir o mesmo mapa enviando esse arquivo para o kepler.gl.',
        disclaimer:
          '* A configuração do mapa está acoplada aos conjuntos de dados carregados. ‘dataId’ é utilizado para vincular camadas, filtros e dicas de contexto a um conjunto de dados específico. Ao passar essa configuração para addDataToMap, certifique-se de que o id do conjunto de dados corresponda ao(s) dataId/s nessa configuração.'
      }
    },
    loadingDialog: {
      loading: 'Carregando...'
    },
    loadData: {
      upload: 'Carregar arquivos',
      tileset: 'Conjunto de mosaicos',
      storageShort: 'Do armazenamento',
      storage: 'Carregar do armazenamento'
    },
    tripInfo: {
      title: 'Criar viagens a partir de GeoJson',
      titleTable: 'Criar viagens a partir de uma lista de pontos',
      description1:
        'Para animar o caminho, os dados GeoJSON devem conter `LineString` na geometria da entidade, e as coordenadas na LineString devem ter 4 elementos no formato\n```json\n[longitude, latitude, altitude, timestamp]\n```\nO 4º elemento é um timestamp. Os formatos de timestamp válidos incluem unix em segundos, como `1564184363`, ou em milissegundos, como `1564184363000`.',
      descriptionTable1:
        'As viagens podem ser criadas unindo uma lista de pontos de latitude e longitude, ordenando por marcas de tempo e agrupando por identificadores únicos.',
      example: 'Exemplo de GeoJSON',
      exampleTable: 'Exemplo de CSV'
    },
    polygonInfo: {
      title: 'Criar camada de polígonos a partir de entidades GeoJSON',
      titleTable: 'Criar caminho a partir de pontos',
      descriptionTable: `Os caminhos podem ser criados unindo uma lista de pontos de latitude e longitude, ordenando por um campo de índice (ex. marca de tempo) e agrupando por identificadores únicos.

  ### Colunas da camada:
  - **id**: - *obrigatório*&nbsp;- Uma coluna \`id\` é usada para agrupar pontos. Pontos com o mesmo id serão unidos em um único caminho.
  - **lat**: - *obrigatório*&nbsp;- A latitude do ponto
  - **lon**: - *obrigatório*&nbsp;- A longitude do ponto
  - **alt**: - *opcional*&nbsp;- A altitude do ponto
  - **sort by**: - *opcional*&nbsp;- Uma coluna \`sort by\` é usada para ordenar os pontos; se não especificada, os pontos serão ordenados por índice de linha.
`,
      exampleTable: 'Exemplo de CSV'
    },
    iconInfo: {
      title: 'Como desenhar ícones',
      description1:
        'No seu csv, crie uma coluna, coloque o nome do ícone que você quer desenhar nele. Você pode deixar o campo vazio se você não desejar que o ícone apareça para alguns pontos. Quando a coluna tem nome',
      code: 'icon',
      description2: ' kepler.gl irá automaticamente criar uma camada de ícone para você.',
      example: 'Exemplo:',
      icons: 'Ícones'
    },
    storageMapViewer: {
      lastModified: 'Modificado há {lastUpdated}',
      back: 'Voltar'
    },
    overwriteMap: {
      title: 'Salvando mapa...',
      alreadyExists: 'já existe em {mapSaved}. Deseja sobrescrevê-lo?'
    },
    loadStorageMap: {
      back: 'Voltar',
      goToPage: 'Vá para a sua página {displayName} do Kepler.gl',
      storageMaps: 'Armazenamento / Mapas',
      noSavedMaps: 'Nenhum mapa salvo',
      foursquareStorageMessage:
        'Apenas mapas salvos com a opção Kepler.gl > Salvar > Armazenamento Foursquare são mostrados aqui'
    }
  },
  header: {
    visibleLayers: 'Camadas Visíveis',
    layerLegend: 'Legenda da Camada',
    annotations: 'Anotações',
    charts: 'Gráficos'
  },
  interactions: {
    tooltip: 'Dica de contexto',
    brush: 'Pincel',
    coordinate: 'Coordenadas',
    annotation: 'Anotações',
    addAnnotation: 'Adicionar anotação',
    measureDistance: 'Medir distância',
    showAnnotations: 'Mostrar anotações',
    hideAnnotations: 'Ocultar anotações',
    copyCoordinate: 'Copiar coordenadas',
    coordinateCopied: 'Copiado',
    geocoder: 'Geocodificador',
    legend: 'Legenda',
    legendHint: 'Escolha quais camadas aparecem na legenda. As camadas continuam no mapa.',
    legendEmpty: 'Adicione uma camada para escolher o que aparece na legenda.',
    legendHiddenByGroup: 'Oculta porque um grupo está excluído da legenda',
    legendHideInvisible: 'Não mostrar camadas ocultas na legenda',
    legendAllLayers: 'Todas as camadas'
  },
  layerBlending: {
    title: 'Mistura de Camadas',
    additive: 'aditiva',
    normal: 'normal',
    subtractive: 'subtrativa'
  },
  overlayBlending: {
    title: 'Mistura de sobreposição do mapa',
    description: 'Misturar camadas com o mapa base para que ambos sejam visíveis.',
    screen: 'mapa base escuro',
    normal: 'normal',
    darken: 'mapa base claro'
  },
  columns: {
    title: 'Colunas',
    lat: 'lat',
    lng: 'lon',
    altitude: 'altitude',
    alt: 'altitude',
    id: 'id',
    timestamp: 'tempo',
    icon: 'ícone',
    geojson: 'geojson',
    geoarrow: 'geoarrow',
    geoarrow0: 'geoarrow origem',
    geoarrow1: 'geoarrow destino',
    token: 'token',
    sortBy: 'ordenar por',
    neighbors: 'vizinhos',
    arc: {
      lat0: 'lat origem ou id hex',
      lng0: 'lng origem ou id hex',
      lat1: 'lat destino ou id hex',
      lng1: 'lng destino ou id hex'
    },
    line: {
      alt0: 'altitude origem',
      alt1: 'altitude destino'
    },
    grid: {
      worldUnitSize: 'Tamanho da Grade (km)'
    },
    hexagon: {
      worldUnitSize: 'Raio do Hexágono (km)'
    },
    flow: {
      source: {
        lat: 'origem lat',
        lng: 'origem lng',
        name: 'nome origem',
        h3: 'H3 origem'
      },
      target: {
        lat: 'destino lat',
        lng: 'destino lng',
        name: 'nome destino',
        h3: 'H3 destino'
      },
      count: 'contagem'
    },
    hex_id: 'hex id'
  },
  color: {
    customPalette: 'Paleta personalizada',
    steps: 'etapas',
    type: 'tipo',
    colorBlindSafe: 'Seguro para daltônicos',
    reversed: 'invertida',
    disableStepReason:
      'Não é possível alterar o número de etapas com quebras de cor personalizadas, use a paleta personalizada para editar as etapas',
    preset: 'Cores predefinidas',
    picker: 'Seletor de cor'
  },
  scale: {
    colorScale: 'Escala da Cor',
    sizeScale: 'Escala de Tamanho',
    strokeScale: 'Escala do Traço',
    strokeColorScale: 'Escala de cor do traço',
    scale: 'Escala'
  },
  fileUploader: {
    message: 'Arraste e solte seu(s) arquivo(s) aqui',
    chromeMessage:
      '*Os arquivos são processados no navegador. Arquivos grandes podem esgotar a memória; use um conjunto de mosaicos para conjuntos de dados muito grandes.',
    disclaimer:
      '*kepler.gl é uma aplicação que roda no cliente, sem servidor backend. Os dados ficam apenas na sua máquina/navegador. Nenhuma informação ou dado de mapa é enviado para qualquer servidor.',
    configUploadMessage:
      'Envie um arquivo suportado ou mapas salvos **Json**. Leia mais sobre [**tipos de arquivos suportados**]',
    browseFiles: 'procure seus arquivos',
    uploading: 'Enviando',
    downloading: 'Baixando',
    fileNotSupported: 'Arquivo {errorFiles} não é suportado.',
    or: 'ou',
    dropMessage: 'Arraste e solte seu(s) arquivo(s) aqui, {browse}, ou',
    urlPlaceholder: 'Insira a URL do conjunto de dados',
    fetch: 'Buscar',
    format: 'Formato',
    formatAuto: 'Automático',
    cors: 'A URL deve permitir [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS).'
  },
  tilesetSetup: {
    header: 'Configurar mosaicos vetoriais',
    rasterTileHeader: 'Configurar mosaicos raster',
    addTilesetText: 'Adicionar conjunto de mosaicos'
  },
  geocoder: {
    title: 'Insira um endereço ou coordenadas, ex 37.79,-122.40'
  },
  fieldSelector: {
    clearAll: 'Limpar tudo',
    formatting: 'Formatação'
  },
  compare: {
    modeLabel: 'Modo de comparação',
    typeLabel: 'Tipo de comparação',
    types: {
      absolute: 'Absoluto',
      relative: 'Relativo'
    }
  },
  mapPopover: {
    primary: 'Primário'
  },
  density: 'densidade',
  'Bug Report': 'Relatar erro',
  'User Guide': 'Guia do Usuário',
  Save: 'Salvar',
  Share: 'Compartilhar',
  flow: {
    tooltip: {
      location: {
        name: 'Nome',
        incomingCount: 'Entrada',
        outgoingCount: 'Saída',
        internalCount: 'Interno'
      },
      flow: {
        sourceName: 'Origem',
        targetName: 'Destino',
        count: 'Contagem'
      }
    }
  },
  mapLegend: {
    layers: {
      line: {
        singleColor: {
          sourceColor: 'Origem',
          targetColor: 'Destino'
        }
      },
      arc: {
        singleColor: {
          sourceColor: 'Origem',
          targetColor: 'Destino'
        }
      },
      default: {
        singleColor: {
          color: 'Cor do preenchimento',
          strokeColor: 'Contorno'
        }
      }
    }
  }
};
