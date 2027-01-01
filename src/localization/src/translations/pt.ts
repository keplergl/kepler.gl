// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    model: 'modelo',
    intensity: 'intensidade',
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
    fillPattern: 'Padrão de preenchimento',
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
    showBrush: 'Mostrar pincel',
    brushArcLineEndpoints: 'Extremidades de arcos e linhas',
    brushEndpoints: {source_target: 'Ambas', source: 'Início', target: 'Fim'},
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
    background: 'Fundo',
    atmosphere: 'Atmosfera',
    hugeHalo: 'Halo gigante',
    hugeHaloRadius: 'Raio do halo',
    hugeHaloOpacity: 'Opacidade do halo',
    basemap: 'Mapa base',
    adminBorders: 'Fronteiras administrativas',
    terminator: 'Dia/Noite',
    sunAzimuth: 'Azimute do sol',
    surface: 'Superfície do globo',
    stars: 'Estrelas'
  },
  panel: {
    text: {
      label: 'Rótulos',
      labelWithId: 'Rótulo {labelId}',
      fontSize: 'Tamanho da fonte',
      angleField: 'Campo de rotação (graus)',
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
    togglePanel: 'Painel lateral',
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
    showTilesetBounds: 'Mostrar limites do conjunto de mosaicos',
    tilesetExtent: 'Extensão do conjunto de mosaicos',
    debug: 'Depuração',
    tilesetBoundsDescription:
      'Apenas a extensão dos metadados. Os mosaicos podem estar vazios dentro desses limites ou em alguns níveis de zoom; os filtros não alteram este contorno.',
    pmtilesBoundsDescription:
      'Cinza: limites dos metadados. Azul: cobertura dos mosaicos indexados, que esmaece ao aproximar o zoom. A cobertura pode estar incompleta; o conteúdo dos mosaicos não é verificado.',
    tilesetZoomRange: 'Níveis de zoom do arquivo: {min}–{max}',
    tilesetBoundsUnavailable:
      'Os limites não estão disponíveis nos metadados deste conjunto de mosaicos.',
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
    polygonOutlineElevationOffsetHint:
      'Os contornos dos polígonos ficam ocultos enquanto o deslocamento de elevação está definido.',
    polygonOutlineHeightHint:
      'Os contornos dos polígonos ficam ocultos enquanto a altura está habilitada. Use Mostrar Wireframe para contornar polígonos extrudidos.',
    basic: 'Básico',
    tooltipFields: 'Campos da dica de contexto',
    customTooltipFields: 'Usar campos específicos da camada',
    trailLength: 'Comprimento da trilha',
    trailLengthDescription: 'Número de segundos para um caminho completamente desaparecer',
    newLayer: 'nova camada',
    elevationByDescription: 'Quando desligado, a altura é baseada na contagem de pontos',
    colorByDescription: 'Quando desligado, a cor é baseada na contagem de pontos',
    aggregateBy: '{field} agregado por',
    '3DModel': 'Modelo 3D',
    '3DModelURL': 'URL do modelo 3D personalizado',
    '3DModelURLDescription': 'URL de um arquivo .glb ou .glTF com o modelo 3D.',
    '3DModelSourceModel': 'Modelo',
    '3DModelSourceUrl': 'URL',
    '3DModelSourceFile': 'Arquivo local',
    '3DModelFile': 'Escolher arquivo',
    '3DModelOptions': 'Opções do Modelo 3D',
    '3DModelByValueDescription':
      'Cada valor usa o modelo que nomeia (um modelo da galeria ou uma URL http(s)) ou o atribuído abaixo. Os outros valores usam o modelo acima.',
    '3DModelByValueLimit':
      'O campo pede {count} modelos. Os {limit} mais usados são exibidos; os outros pontos usam o modelo acima.',
    '3DModelByValueAdd': 'Adicionar modelo',
    '3DModelByValueRemove': 'Remover modelo',
    '3DModelByValueScale': 'Multiplicador do tamanho do modelo',
    service: 'Serviço',
    layer: 'Camada',
    appearance: 'Aparência',
    apiKey: 'Chave de acesso',
    apiKeyPlaceholder: 'Insira uma nova chave de acesso',
    apiKeyHint:
      'A chave atual está oculta. Insira uma nova chave e pressione Enter para recarregar esta camada.',
    tile3dTokenError:
      'Falha ao carregar os mosaicos 3D. A chave de acesso pode estar ausente, inválida ou expirada. Atualize-a nas configurações da camada.',
    tile3dTokenErrorField:
      'Falha ao carregar os mosaicos 3D. A chave de acesso pode estar ausente, inválida ou expirada. Insira uma nova chave de acesso abaixo.',
    tile3dLoadError:
      'Falha ao carregar os mosaicos 3D. Verifique a URL do conjunto de mosaicos e tente novamente.',
    bounds: 'Limites',
    variable: 'Variável',
    dimensions: 'Dimensões',
    imageSource: 'Origem da imagem',
    alignment: 'Alinhamento',
    placement: 'Posição',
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
      donut: 'Rosca',
      icon: 'ícone',
      heatmap: 'mapa de calor',
      contour: 'isolinhas',
      voronoi: 'Mosaico de Voronoi',
      hexagon: 'hexágono',
      hexagonid: 'H3',
      trip: 'viagem',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'campo de fluxo',
      emitter: 'emissor de partículas',
      '3d': '3D',
      flow: 'fluxo',
      vectortile: 'mosaico vetorial',
      rastertile: 'mosaico raster',
      wms: 'WMS',
      arcgisimage: 'Imagem ArcGIS',
      tile3d: 'mosaico 3D',
      bitmap: 'bitmap',
      zarr: 'Zarr'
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
    dashedLines: 'Traço tracejado',
    dashLength: 'Comprimento do segmento',
    dashLengthDescription:
      'Comprimento de cada segmento do tracejado, como múltiplo da metade da largura do traço.',
    gapLength: 'Comprimento do espaço',
    gapLengthDescription:
      'Espaço entre os segmentos do tracejado, como múltiplo da metade da largura do traço.',
    fillPattern: 'Padrão de preenchimento',
    fillPatternSpacing: 'Espaçamento do padrão',
    fillPatternSpacingDescription: 'Espaço entre as linhas ou os pontos do padrão, em pixels.',
    fillPatternThickness: 'Espessura do padrão',
    fillPatternThicknessDescription:
      'Largura das linhas ou diâmetro dos pontos do padrão, em pixels.',
    fillPatternAngle: 'Rotação do padrão',
    fillPatternBackground: 'Preencher atrás do padrão',
    fillPatternRange: 'Padrões',
    modelRange: 'Modelos',
    fillPatternOtherValues: 'Outros valores',
    fillPatternAdd: 'Adicionar padrão',
    fillPatternRemove: 'Remover padrão',
    fillPatternTypes: {
      solid: 'Sólido',
      diagonal: 'Linhas diagonais (/)',
      backDiagonal: 'Linhas diagonais (\\)',
      crossHatch: 'Hachura cruzada',
      horizontal: 'Linhas horizontais',
      vertical: 'Linhas verticais',
      grid: 'Grade',
      dots: 'Pontos'
    },
    donut: {
      composition: 'Composição',
      description:
        'Escolha de 1 a 6 campos numéricos não negativos que representem partes comparáveis de um todo. Um único campo preenche o anel com sua cor; vários campos mostram proporções do total. Valores ausentes contam como zero. Valores inválidos são ignorados e contabilizados na dica de contexto. Totais iguais a zero ficam ocultos.',
      addField: 'Adicionar campo numérico',
      missingFields:
        'Um campo selecionado está ausente ou não é mais numérico. Escolha um campo substituto.',
      color: 'Cor de {field}',
      label: 'Rótulo de {field}',
      remove: 'Remover {field}',
      showTotal: 'Mostrar total no centro',
      total: 'Total dos campos selecionados',
      pointCount: 'Pontos',
      cluster: 'Agrupamento',
      aggregationDescription:
        'Combina pontos próximos ao afastar o zoom. Os campos selecionados são somados antes do cálculo das proporções. Os filtros são aplicados antes do agrupamento. Valores ausentes contam como zero. Valores inválidos são ignorados por campo e contabilizados na dica de contexto. Grupos com total igual a zero ficam ocultos.',
      empty: 'O total é zero; não há composição para exibir.',
      missing:
        'Um campo selecionado não está disponível; não é possível calcular as proporções e o total.',
      ignoredValues:
        '{count, plural, one {# valor inválido ignorado.} other {# valores inválidos ignorados.}}',
      invalid:
        'Os valores excedem o intervalo numérico suportado; as proporções e o total não estão disponíveis.'
    },
    voronoi: {
      bounds: 'Limites das células',
      boundsPadding: 'Margem dos limites (%)',
      boundsPaddingDescription:
        'Estende os limites do conjunto de dados em cada lado. As células representam os locais mais próximos na projeção do mapa, não áreas de influência por tempo de viagem.'
    },
    angle: 'Ângulo',
    strokeWidth: 'Largura do Traço (pixels)',
    strokeWidthRange: 'Intervalo da Largura do Traço',
    radius: 'Raio',
    enterCustomValue: 'Inserir valor personalizado',
    useSlider: 'Usar controle deslizante',
    sliderAction: '{action} para {setting}',
    fixedRadius: 'Raio fixo em metros',
    fixedRadiusDescription:
      'Converte o raio em raio absoluto em metros, por exemplo, 5 para 5 metros',
    radiusRange: 'Intervalo do Raio',
    clusterRadius: 'Raio do Agrupamento em pixels',
    clusterRadiusInMeters: 'Usar metros',
    clusterRadiusInMetersDescription:
      'Agrupa pontos pela distância no solo, independentemente do zoom. Os valores do raio em pixels e em metros são salvos separadamente.',
    clusterRadiusMeters: 'Raio do agrupamento em metros',
    radiusRangePixels: 'Intervalo do Raio em pixels',
    minClusterSize: 'Mínimo de pontos por cluster',
    minClusterSizeDescription:
      'Oculta clusters com menos pontos do que este valor, por exemplo, 2 remove os de um só ponto',
    billboard: 'Modo billboard',
    billboardDescription: 'Oriente a geometria em direção à câmera',
    fadeTrail: 'Esmaecer trilha',
    useShortestPath: 'Usar caminho mais curto',
    useShortestPathDescription:
      'Usa o menor intervalo de longitude entre pontos consecutivos da viagem.',
    opacity: 'Opacidade',
    imageUrl: 'URL da imagem',
    showBounds: 'Mostrar limites',
    editBounds: 'Mover / redimensionar imagem',
    alignMode: 'Alinhar ao mapa',
    bitmapRotation: 'Rotação',
    editWarp: 'Editar grade de deformação',
    bitmapWarpHelp:
      'Arraste um ponto da grade até um ponto de referência correspondente. Arraste a alça azul acima da grade para girar a imagem.',
    refineBitmapGrid: 'Refinar para 5 × 5',
    resetBitmapGrid: 'Redefinir deformação',
    bitmapEditMode: 'Editar no mapa',
    bitmapEditOff: 'Desativado',
    bitmapEditMove: 'Mover',
    bitmapEditAlign: 'Alinhar',
    bitmapEditWarp: 'Deformar',
    bitmapMoveHelp:
      'Arraste um canto amarelo para redimensionar a imagem ou a alça central para movê-la.',
    bitmapFitToView: 'Ajustar à visualização',
    bitmapFitToHalfView: 'Ajustar à metade da visualização',
    boundsWest: 'Oeste',
    boundsSouth: 'Sul',
    boundsEast: 'Leste',
    boundsNorth: 'Norte',
    pointSize: 'Tamanho do ponto',
    point: {
      drawOrder: 'Ordem de desenho',
      drawOrderField: 'Valores maiores no topo',
      visual: 'Visual',
      glow: 'Brilho',
      glowExtent: 'Extensão',
      glowExtentDescription: 'Raio do halo como múltiplo do raio do ponto.',
      glowStrength: 'Intensidade',
      pulseRipple: 'Pulso / Ondulação',
      pulseMode: 'Efeito',
      pulse: 'Pulso',
      ripple: 'Ondulação',
      pulseSpeed: 'Velocidade (ciclos/s)',
      pulseTrigger: 'Gatilho',
      continuous: 'Contínuo',
      event: 'No momento do evento',
      pulseTimeField: 'Marca de tempo do evento',
      fillOpacityField: 'Opacidade baseada em',
      fillOpacityScale: 'Escala de opacidade',
      fillOpacityLinear: 'Linear',
      fillOpacityRaw: 'Bruto (0–1)',
      fillOpacityRange: 'Intervalo de opacidade (%)',
      pulseDuration: 'Duração (segundos da linha do tempo)',
      pulseFilterMissing:
        'Adicione um filtro de animação da linha do tempo, habilitado e na mesma coluna de marca de tempo, para reproduzir este efeito.',
      pulseExpansion: 'Expansão',
      pulseExpansionDescription: 'Raio máximo como múltiplo do raio do ponto.'
    },
    coverage: 'Cobertura',
    outline: 'Contorno',
    colorRange: 'Intervalo de Cores',
    zarrRescale: 'Intervalo de valores',
    zarrVariable: 'Variável',
    zarrAxis: 'Eixo da linha do tempo',
    zarrFrame: 'Quadro da linha do tempo',
    zarrDimensionIndexes: 'Dimensões',
    stroke: 'Traçado',
    strokeColor: 'Cor do Traçado',
    strokeColorRange: 'Intervalo de Cores do Traçado',
    targetColor: 'Cor de destino',
    sourceOpacity: 'Opacidade da origem',
    targetOpacity: 'Opacidade do destino',
    targetArrow: 'Seta de destino',
    targetArrowDescription: 'Desenha uma ponta de seta no final de cada arco ou linha',
    targetArrowShape: 'Forma da seta',
    targetArrowSize: 'Tamanho da seta',
    colorAggregation: 'Agregação da Cor',
    heightAggregation: 'Agregação da Altura',
    weightAggregation: 'Agregação do Peso',
    heatmap: {
      surface: 'Superfície 3D',
      surfaceHeight: 'Altura máxima (m)',
      surfaceHeightDescription:
        'Altura máxima da superfície em metros, independente da intensidade. Incline o mapa para ver a superfície. A altura representa densidade, não a elevação do terreno.',
      surfaceLighting: 'Sombreamento da superfície',
      surfaceContours: 'Isolinhas da superfície',
      surfaceContourStep: 'Passo das isolinhas',
      surfaceContourStepDescription:
        'Intervalo de densidade entre as isolinhas. Valores menores mostram mais linhas.'
    },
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
    zeroCountHeight: 'Iniciar alturas por contagem em zero',
    zeroCountHeightDescription: 'Torna a altura do hexágono proporcional à contagem de pontos.',
    invertHeight: 'Inverter altura',
    invertHeightDescription: 'Associa os valores mais baixos à maior altura',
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
    contour: {
      surface: 'Superfície',
      enable3d: 'Superfície 3D',
      enable3dDescription:
        'Projeta os preenchimentos e contornos das isolinhas existentes sobre a superfície suavizada.',
      elevationScale: 'Multiplicador de elevação',
      elevationScaleDescription:
        'Em 1×, o relevo suavizado do mínimo ao máximo equivale a 10% da maior dimensão da grade. Os limiares permanecem nas unidades originais dos dados.',
      levelsGroup: 'Níveis das isolinhas',
      fillGroup: 'Preenchimento',
      colorByLevel: 'Colorir por nível',
      customOutlineColor: 'Cor do contorno personalizada',
      weightDescription:
        'Calcula a média de uma coluna numérica em cada célula. Deixe vazio para mostrar a densidade de pontos (contagem de pontos por célula).',
      gridResolution: 'Resolução da grade',
      gridResolutionDescription:
        'Número máximo de células ao longo do eixo geográfico mais longo. O tamanho das células se adapta aos limites dos dados; o eixo mais curto é dimensionado proporcionalmente.',
      smoothing: 'Suavização',
      smoothingDescription:
        'Suavização gaussiana em células da grade. Células vazias contribuem com zero.',
      levels: 'Número de níveis',
      below: 'Preencher abaixo de cada nível',
      customRange: 'Intervalo de níveis personalizado',
      noValueRange:
        'O peso selecionado ou as contagens de pontos devem ter um intervalo finito e diferente de zero para usar o controle deslizante de intervalo.',
      minimum: 'Nível mínimo',
      maximum: 'Nível máximo',
      fillOpacity: 'Opacidade',
      thickness: 'Largura do contorno'
    },
    emitter: {
      emission: 'Emissão',
      wind: 'Vento',
      effect: 'Efeito',
      effects: {
        volcano: 'Vulcão',
        wildfire: 'Incêndio florestal',
        stack: 'Chaminé industrial',
        geyser: 'Gêiser',
        fountain: 'Fonte',
        waterfall: 'Cachoeira',
        rain: 'Nuvem de chuva',
        thunderstorm: 'Tempestade elétrica',
        lightning: 'Raio',
        aurora: 'Aurora polar',
        tornado: 'Tornado',
        dustStorm: 'Tempestade de poeira'
      },
      ash: 'Cinza',
      smoke: 'Fumaça',
      steam: 'Vapor',
      mist: 'Névoa',
      cloud: 'Nuvem',
      rain: 'Chuva',
      lava: 'Lava',
      flames: 'Chamas',
      water: 'Água',
      lightning: 'Raio',
      lights: 'Luzes',
      funnel: 'Funil',
      debris: 'Detritos',
      dust: 'Poeira',
      emissionHeight: 'Altura (m)',
      emissionHeightRange: 'Intervalo de altura (m)',
      intensity: 'Intensidade',
      intensityRange: 'Intervalo de intensidade',
      width: 'Largura (m)',
      facing: 'Orientação',
      facingDescription:
        'Para onde a frente está voltada, em graus no sentido horário a partir do norte.',
      widthColumn: 'Coluna de largura (m)',
      diameter: 'Diâmetro (m)',
      diameterColumn: 'Coluna de diâmetro (m)',
      facingColumn: 'Coluna de orientação (graus)',
      columnDescription:
        'Os valores são usados como estão. Linhas sem valor usam a configuração acima.',
      windDirection: 'Direção (de)',
      windDirectionDescription: 'Graus no sentido horário a partir do norte. 270 é vento de oeste.',
      windStrength: 'Força',
      windStrengthDescription: 'Quanto a pluma se desloca, como múltiplo da sua altura.',
      particlesPerEmitter: 'Partículas por foco'
    },
    flowField: {
      streamlines: 'Linhas de fluxo',
      showTrails: 'Mostrar trilhas',
      animation: 'Animação',
      field: 'Campo',
      colorGroupDescription:
        'Cor única da camada ou uma paleta de velocidade quando Colorir por velocidade está ativado.',
      linesPerScreen: 'Linhas por tela',
      linesPerScreenDescription:
        'Número desejado de linhas de fluxo na visualização atual. Quanto maior, mais denso.',
      zoomResponse: 'Resposta ao zoom',
      zoomResponseDescription:
        '0 mantém o mesmo número de linhas na tela ao alterar o zoom. 1 mantém o espaçamento geográfico (as linhas ficam mais esparsas ao aproximar). Valores intermediários combinam os dois.',
      strokeWidth: 'Largura do traço',
      strokeWidthDescription: 'Largura de cada linha de fluxo, em pixels.',
      colorBySpeed: 'Colorir por velocidade',
      colorBySpeedDescription:
        'Colore as linhas de fluxo por velocidade usando a paleta. Quando desativado, usa uma única cor da camada.',
      opacityDescription: 'Transparência das linhas de fluxo.',
      trailLength: 'Comprimento da trilha',
      trailLengthDescription:
        'Comprimento visível da trilha como porcentagem do ciclo da animação.',
      cycle: 'Ciclo',
      cycleDescription: 'Duração de um ciclo completo da animação, em segundos.',
      lineLifetime: 'Tempo de vida da linha',
      lineLifetimeDescription:
        'Por quanto tempo cada trilha permanece visível, como fração do ciclo (1 = o ciclo inteiro).',
      seamlessLoop: 'Loop contínuo',
      seamlessLoopDescription:
        'Repete as trilhas para que não desapareçam de repente no fim do ciclo.',
      smoothing: 'Suavização',
      smoothingDescription:
        'Desfoca u/v sobre este número de células vizinhas. 0 usa as amostras brutas e não preenche células vazias.',
      gridResolution: 'Resolução da grade',
      gridResolutionDescription:
        'Número desejado de células ao longo do eixo geográfico mais longo do campo. Valores menores são mais grosseiros e rápidos; valores maiores preservam mais detalhes.',
      elevationMultiplier: 'Multiplicador de elevação',
      elevationMultiplierDescription:
        'Dimensiona a altura do caminho a partir da coluna de altitude/elevação. 1 corresponde a metros reais; valores maiores exageram o relevo em 3D.',
      customElevation: 'elevação personalizada',
      debugGrid: 'Grade de depuração',
      debugGridDescription:
        'Desenha a grade de fluxo e destaca as células que têm dados. Útil quando as linhas de fluxo parecem esparsas ou vazias.'
    },
    showNeighborOnHover: 'Destacar vizinhos ao passar o cursor',
    showHighlightColor: 'Mostrar cor de destaque',
    darkModeEnabled: 'Mapa base escuro',
    transparentBackground: 'Fundo transparente',
    scenegraphColorEnabled: 'Aplicar cor',
    scenegraphUseTrailColor: 'Usar cor da trilha',
    adjustRoll: 'Ajustar rolagem',
    adjustPitch: 'Ajustar arfagem',
    adjustYaw: 'Ajustar guinada',
    adjustSize: 'Escala de tamanho',
    adjustSizeDescription:
      'O tamanho é multiplicado por um fator de 2^x, em que x é o valor do controle deslizante. Zero significa sem alteração de escala.',
    invertRoll: 'Inverter rolagem',
    invertPitch: 'Inverter arfagem',
    invertYaw: 'Inverter guinada',
    fixedRoll: 'Rolagem baseada em',
    fixedPitch: 'Arfagem baseada em',
    fixedYaw: 'Guinada baseada em',
    fixedRollDescription:
      'Selecione uma coluna com os valores de rolagem. Zero é nivelado. Positivo é inclinado para a direita.',
    fixedPitchDescription:
      'Selecione uma coluna com os valores de arfagem. Zero é nivelado. Positivo é inclinado para cima.',
    fixedYawDescription:
      'Selecione uma coluna com os valores de guinada. Zero é o norte. Positivo é no sentido horário a partir do norte.'
  },
  layerManager: {
    addData: 'Adicionar Dados',
    addLayer: 'Adicionar Camada',
    layerBlending: 'Mistura de Camada',
    overlayBlending: 'Mistura de sobreposição',
    globeUnsupported: 'A camada {layerType} não é suportada no modo Globo'
  },
  mapManager: {
    mapStyle: 'Estilo do Mapa',
    addMapStyle: 'Adicionar Estilo de Mapa',
    '3dBuildingColor': 'Cor do Edifício 3D',
    backgroundColor: 'Cor de Fundo',
    globeLayers: 'Camadas do globo'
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
    mapPane: 'Painel do mapa',
    pane: {both: 'Ambos', left: 'Esquerdo', right: 'Direito'},
    type: 'Tipo',
    lineWidth: 'Largura da linha',
    color: 'Cor',
    textColor: 'Cor do texto',
    customText: 'Texto personalizado',
    distance: 'Distância',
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
    filterOut: 'Ocultar correspondências',
    filterOutHelp: 'Ajuda sobre ocultar correspondências',
    filterOutHint: 'Oculta as linhas que correspondem a este filtro e mantém as demais.',
    timezone: 'Fuso horário',
    selectTimezone: 'Selecionar fuso horário de exibição',
    timeFormat: 'Formato de hora',
    groupBy: 'Agrupar por',
    groupByField: 'Agrupar por campo',
    maxGroups: 'Número máximo de grupos',
    groupOthers: 'Agrupar outros',
    seriesColors: 'Cores',
    allGroups: 'Todos'
  },
  datasetTitle: {
    showDataTable: 'Mostrar tabela de dados',
    moreSettings: 'Mais configurações',
    removeDataset: 'Remover conjunto de dados',
    rename: 'Renomear',
    renameDataset: 'Renomear conjunto de dados',
    refreshDataset: 'Atualizar conjunto de dados',
    refreshFailed: 'Falha ao atualizar',
    missingLocalPMTiles:
      'O arquivo PMTiles local está ausente. Envie o arquivo original com o mesmo nome em Adicionar Dados → Carregar arquivos para mostrar este conjunto de dados.',
    refreshSettings: 'Configurações de atualização',
    refreshOff: 'Desligado',
    refresh10s: '10s',
    refresh15s: '15s',
    refresh1m: '1 min',
    refresh5m: '5 min',
    refresh15m: '15 min',
    refreshCustom: 'Personalizado'
  },
  datasetOps: {
    replace: 'Substituir',
    groupBy: 'Agrupar por',
    groupByHelp:
      'Crie grupos para combinar dados com base em um campo selecionado. O resultado será adicionado como um novo conjunto de dados.',
    groupByField: 'Agrupar por campo',
    groupByFieldHelp: 'Selecione o campo usado para criar os grupos.',
    aggregations: 'Agregações',
    aggregationRules: 'Regras de agregação',
    aggregationRulesHelp: 'Descreva as regras de agregação para combinar os dados de cada coluna.',
    join: 'Junção',
    joinHelp:
      'Combine linhas de dois conjuntos de dados com base em um campo em comum. O resultado será adicionado como um novo conjunto de dados.',
    spatialJoin: 'Junção espacial',
    spatialJoinHelp:
      'Combina colunas de um conjunto de dados com outro com base em sua relação espacial. Para realizar a junção espacial, selecione as colunas geográficas nos dois conjuntos de dados e o tipo de operação de junção espacial a executar. O resultado será um novo conjunto de dados combinado.',
    columnsToInclude: 'Colunas a incluir',
    columnsToIncludeHelp:
      'Selecione e modifique as colunas a incluir no conjunto de dados combinado.',
    selectAll: 'Selecionar tudo',
    unselectAll: 'Desmarcar tudo',
    resultName: 'Nome do resultado',
    back: 'Voltar',
    run: 'Executar',
    cancel: 'Cancelar',
    leftKey: 'Chave esquerda',
    rightKey: 'Chave direita',
    leftDataset: 'Esquerdo',
    leftDatasetHelp: 'Selecione o conjunto de dados à esquerda da junção',
    leftFieldHelp: 'Selecione o campo em comum do conjunto de dados esquerdo',
    rightDataset: 'Direito',
    rightDatasetHelp: 'Selecione o conjunto de dados à direita da junção',
    rightFieldHelp: 'Selecione o campo em comum do conjunto de dados direito',
    joinTypeLabel: 'Tipo de junção',
    targetDataset: 'Conjunto de dados de destino',
    targetDatasetHelp:
      'Selecione o conjunto de dados que manterá uma linha de saída por entidade. As entidades correspondentes do conjunto de dados de junção são agregadas nessa linha.',
    joinDataset: 'Conjunto de dados de junção',
    joinDatasetHelp:
      'Selecione o conjunto de dados que será combinado ao conjunto de dados de destino com base na relação espacial.',
    joinOperation: 'Operação de junção',
    joinOperationHelp:
      'Intersecta: compartilham algum espaço. Dentro de: o destino está completamente dentro da junção. Igual a: ocupam o mesmo espaço. Cruza: compartilham alguns pontos interiores, mas não todos. Sobrepõe: compartilham espaço e nenhum contém o outro. Toca: compartilham uma fronteira, mas não os interiores.',
    geometryColumn: 'Coluna de geometria',
    leftGeometry: 'Geometria esquerda',
    rightGeometry: 'Geometria direita',
    predicate: 'Predicado',
    predicateOption: {
      intersects: 'Intersecta',
      equals: 'Igual a',
      crosses: 'Cruza',
      overlaps: 'Sobrepõe',
      within: 'Dentro de',
      touches: 'Toca'
    },
    predicateHelp: {
      intersects: 'Verdadeiro quando as geometrias compartilham algum interior ou fronteira.',
      equals: 'Verdadeiro quando as geometrias ocupam o mesmo espaço.',
      crosses:
        'Verdadeiro quando as geometrias compartilham espaço interior, mas nenhuma contém a outra; normalmente, uma linha que cruza um polígono ou outra linha.',
      overlaps:
        'Verdadeiro quando as geometrias compartilham espaço interior, têm a mesma dimensão e nenhuma contém a outra.',
      within:
        'Verdadeiro quando a geometria de destino está completamente dentro da geometria de junção.',
      touches:
        'Verdadeiro quando as geometrias compartilham uma fronteira, mas não seus interiores.'
    },
    joinType: {
      left: 'Esquerda',
      inner: 'Interna',
      full: 'Completa',
      leftHelp:
        'Junção esquerda: retorna todas as linhas da esquerda e as linhas correspondentes da direita.',
      innerHelp: 'Junção interna: retorna as linhas que têm valores correspondentes em ambos.',
      fullHelp:
        'Junção completa: retorna todas as linhas quando há correspondência na esquerda ou na direita.'
    },
    aggregation: {
      count: 'Contagem',
      sum: 'Soma',
      average: 'Média',
      maximum: 'Máx.',
      minimum: 'Mín.',
      median: 'Mediana',
      countUnique: 'Únicos',
      merge: 'Mesclar'
    },
    centroids: 'Polígonos para centroides',
    centroidsHelp:
      'Cria um ponto por linha no centroide de sua geometria. O resultado é adicionado como um novo conjunto de dados com colunas de latitude e longitude.',
    centroidsGeometryHelp:
      'Coluna com as formas a converter. Os polígonos usam o centro de área, que pode ficar fora de uma forma côncava. Linhas sem geometria válida mantêm coordenadas vazias.',
    suitability: 'Análise de adequação',
    suitabilityHelp:
      'Classifique as linhas por uma combinação ponderada de colunas numéricas. O resultado é adicionado como um novo conjunto de dados com uma coluna de pontuação. Quando possível, a nova camada é colorida por essa coluna.',
    suitabilityWeights: 'Campos e pesos',
    suitabilityWeightsHelp:
      'Escolha as colunas numéricas que contribuem para a pontuação e a importância de cada uma. A pontuação de uma linha fica em branco quando falta um valor em qualquer coluna selecionada.',
    suitabilityStandardization: 'Opções de pontuação',
    suitabilityStandardizationHelp:
      'A padronização torna comparáveis as colunas medidas em escalas diferentes antes de combiná-las.',
    weightStandardization: 'Padronização dos pesos',
    dataStandardization: 'Padronização dos dados',
    scoreColumn: 'Coluna de pontuação',
    weightStandardizationOption: {raw: 'Bruto', normalize: 'Normalizar'},
    dataStandardizationOption: {raw: 'Bruto', range: 'Intervalo', zScore: 'Escore Z'}
  },
  datasetInfo: {
    rowCount: '{rowCount} linhas',
    vectorTile: 'Mosaico vetorial',
    rasterTile: 'Mosaico raster',
    wmsTile: 'Mosaico WMS',
    arcgisImage: 'Imagem ArcGIS',
    tile3d: 'Mosaico 3D',
    bitmap: 'Imagem bitmap',
    zarr: 'Zarr',
    remoteFile: '{rowCount} linhas (remoto)',
    refreshInterval: 'Atualização',
    refreshCustomSeconds: 'Segundos',
    refreshing: 'Atualizando…',
    refreshingPercent: 'Atualizando {percent}%'
  },
  tooltip: {
    hideLayer: 'Ocultar camada',
    showLayer: 'mostrar camada',
    layerHiddenByGroup: 'Mostre primeiro o grupo de camadas',
    hideFeature: 'Ocultar entidade',
    showFeature: 'Mostrar entidade',
    hide: 'ocultar',
    show: 'mostrar',
    removeLayer: 'Remover Camada',
    duplicateLayer: 'Duplicar camada',
    zoomToLayer: 'Aplicar zoom à camada',
    resetAfterError: 'Tente habilitar a camada após um erro',
    layerSettings: 'Configurações de Camada',
    moreOptions: 'Mais opções',
    createLayerGroup: 'Criar grupo de camadas',
    removeLayerGroup: 'Remover grupo',
    removeLayerGroupNamed: 'Remover grupo {name}',
    toggleLayerGroupVisibility: 'Alternar visibilidade do grupo',
    showLayerGroupNamed: 'Mostrar grupo {name}',
    toggleLayerGroupContent: 'Alternar conteúdo do grupo',
    layerGroupContentNamed: 'Mostrar camadas do grupo {name}',
    interactionSettings: 'Configurações de interação',
    closePanel: 'Fechar painel atual',
    floatingFilter: 'Alternar filtro flutuante',
    switchToDualView: 'Trocar para visualização dupla de mapa',
    selectSplitMode: 'Selecionar modo de visualização do mapa',
    singleView: 'Único',
    dualView: 'Duplo',
    swipeView: 'Comparar',
    showLegend: 'mostrar legenda',
    showMapInfo: 'Mostrar informações do mapa',
    hideMapInfo: 'Minimizar informações do mapa',
    disable3DMap: 'Desabilitar Mapa 3D',
    globeMap: 'Mapa em globo',
    disableGlobeMap: 'Desabilitar mapa em globo',
    viewMode: 'Modo de visualização',
    top: 'Superior',
    DrawOnMap: 'Desenhar no mapa',
    copyAllSketches: 'Copiar todos os esboços para a área de transferência como GeoJSON',
    convertToLayer: 'Transformar os esboços em uma camada GeoJSON e limpar o desenho',
    selectLocale: 'Selecionar idioma',
    switchToLightTheme: 'Mudar para tema claro',
    switchToDarkTheme: 'Mudar para tema escuro',
    switchToSpaceTheme: 'Mudar para tema espacial',
    enterFullscreen: 'Entrar em tela cheia',
    exitFullscreen: 'Sair da tela cheia',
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
    movingWindow: 'Janela móvel',
    cumulativeWindow: 'Cumulativa',
    singleInterval: 'Intervalo único',
    loopPlayback: 'Reprodução em loop',
    previousInterval: 'Intervalo anterior',
    nextInterval: 'Próximo intervalo',
    speed: 'velocidade',
    play: 'reproduzir',
    pause: 'pausar',
    reset: 'redefinir',
    export: 'exportar',
    videoExport: 'Exportação de vídeo',
    settings: 'Configurações',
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
    chartSettings: 'Configurações do gráfico',
    removeChart: 'Remover gráfico',
    pinChart: 'Fixar gráfico',
    unpinChart: 'Desafixar gráfico',
    showChartCaption: 'Mostrar descrição',
    hideChartCaption: 'Ocultar descrição',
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
    bandMeans: 'Médias das bandas',
    bandMeansOfLayer: 'Médias das bandas de {layerName}',
    bandMeansCoverage: 'Média de {count, number} pixels carregados dentro do desenho.',
    noBandMeans: 'Nenhum pixel raster carregado dentro do desenho.',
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
  chartPanel: {
    add: 'Adicionar',
    addChart: 'Adicionar gráfico',
    selectType: 'Selecionar tipo de gráfico',
    empty: 'Adicione um gráfico para resumir os dados atuais do mapa.',
    dataset: 'Conjunto de dados',
    layer: 'Camada',
    field: 'Campo',
    xAxis: 'Eixo X',
    yAxis: 'Eixo Y',
    value: 'Valor',
    idField: 'Campo de ID da entidade',
    aggregation: 'Agregação',
    period: 'Período',
    color: 'Cor',
    colorBy: 'Colorir por',
    colors: 'Cores',
    options: 'Opções',
    pinned: 'Fixado',
    formatTicks: 'Formatar marcas do eixo',
    applyFilters: 'Aplicar filtros do mapa',
    crossFilter: 'Filtro cruzado no mapa',
    configure: 'Configurar'
  },
  exportVideoModal: {
    animation: 'Animação',
    settings: 'Configurações'
  },
  modal: {
    title: {
      deleteDataset: 'Excluir Conjunto de Dados',
      addDataToMap: 'Adicionar Dados ao Mapa',
      replaceDataset: 'Substituir Conjunto de Dados',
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
      defaultConfirm: 'Confirmar',
      replace: 'Substituir'
    },
    exportFileName: {
      title: 'Nome do arquivo',
      subtitle: 'O tipo de arquivo é adicionado automaticamente.',
      placeholder: 'kepler.gl'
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
      customWidth: 'Largura (px)',
      customHeight: 'Altura (px)',
      applyDimensions: 'Atualizar prévia',
      customResolutionLimits:
        'Insira pixels inteiros, de 1 a {edge, number} por lado e até {pixels, number} no total.',
      customDimensionMin: 'Insira pelo menos 1 pixel.',
      customDimensionMax: 'Insira no máximo {edge, number} pixels.',
      customDimensionInteger: 'Insira um número inteiro de pixels.',
      customDimensionArea:
        'Reduza a largura ou a altura para não exceder o total de {pixels, number} pixels.',
      optionsTitle: 'Opções',
      transparentBackground: 'Fundo transparente',
      transparentBackgroundHelp: 'Ocultar mapa base',
      mapLegendTitle: 'Legenda do Mapa',
      mapLegendAdd: 'Adicionar Legenda no mapa',
      chartsTitle: 'Gráficos',
      chartsAdd: 'Adicionar gráficos no mapa',
      preparingPreview:
        'Preparando a prévia da imagem. O download só estará disponível quando ela estiver pronta.'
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
    dataTable: {
      addColumn: 'Adicionar coluna',
      columnName: 'Nome da coluna',
      sqlExpression: 'Expressão SQL',
      sqlExpressionHelp:
        'Qualquer expressão SQL do DuckDB que retorne um valor por linha, por exemplo price / area',
      calculating: 'Calculando...',
      show: 'Mostrar',
      allData: 'Todos os dados',
      filteredData: 'Dados filtrados',
      sortColumn: 'Ordenar {column}',
      formatColumn: 'Formatar {column}',
      columnOptions: 'Opções de {column}',
      sortedAscending: 'Em ordem crescente',
      sortedDescending: 'Em ordem decrescente',
      rowCount: '{rowCount, plural, one {# linha} other {# linhas}}'
    },
    deleteData: {
      warning: 'você irá excluir este conjunto de dados. Isso afetará {length} camadas',
      syncedRangeReset:
        'Excluir este conjunto de dados redefinirá um filtro numérico sincronizado para todo o intervalo restante.'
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
      formatHelpLabel: 'Sobre os formatos HTML e JSON',
      formatHtmlHelp: 'Um mapa interativo independente que você pode abrir em um navegador.',
      formatJsonHelp: 'Dados e configuração do mapa que você pode reabrir no kepler.gl.',
      destinationTitle: 'Destino',
      localPMTilesNotice:
        'Os arquivos PMTiles locais permanecem no seu dispositivo. Após abrir o mapa exportado, use Adicionar Dados → Carregar arquivos para adicionar novamente os arquivos com seus nomes originais.',
      mapDetailsTitle: 'Detalhes do mapa',
      nameTitle: 'Nome',
      descriptionTitle: 'Descrição',
      appNameTitle: 'Nome do aplicativo',
      appNameColorTitle: 'Cor do nome do aplicativo',
      appWebsiteTitle: 'Site',
      appIconTitle: 'URL do ícone',
      appIconHelpLabel: 'Requisitos do ícone',
      appIconHelp:
        'Use uma URL HTTP(S) direta e acessível publicamente para uma imagem, como SVG ou PNG. Os ícones são ajustados a 22 × 15 px e mantêm suas proporções. Recomenda-se fundo transparente. Deixe em branco para usar o ícone padrão do kepler.gl.',
      brandingPreviewTitle: 'Prévia',
      includeApiKeysTitle: 'Chaves de API das camadas',
      includeApiKeys: 'Incluir chaves de API das camadas',
      includeApiKeysHelpLabel: 'Sobre as chaves de API das camadas',
      includeApiKeysSubtitle:
        'Quando desmarcado, as chaves de acesso armazenadas nas camadas são removidas do arquivo exportado.',
      exposedKeys:
        'Estes itens contêm chaves de acesso que qualquer pessoa com o arquivo exportado pode ler: {names}.',
      html: {
        selection: 'Exportar seu mapa em um arquivo html interativo.',
        localPMTilesEditMode:
          'Escolha “{mode}” antes de exportar para habilitar o envio de arquivos no mapa HTML.',
        tokenTitle: 'Chave de acesso do Mapbox',
        tokenSubtitle: 'Use a sua própria chave de acesso Mapbox em seu arquivo html (opcional)',
        tokenPlaceholder: 'Cole a sua chave de acesso Mapbox',
        tokenMisuseWarning:
          '* Se você não fornecer a sua própria chave de acesso, o mapa pode deixar de ser exibido a qualquer momento quando substituirmos a nossa para evitar mau uso. ',
        tokenSecurityWarning:
          '* Aviso: seu token Mapbox será incorporado no arquivo HTML exportado. Qualquer pessoa com acesso a este arquivo poderá ver e usar seu token. Use um token com restrições de URL quando possível. ',
        tokenSharedNotice:
          'Se este mapa usar o Mapbox e você não fornecer sua própria chave de acesso, ele poderá deixar de ser exibido quando a chave compartilhada mudar.',
        tokenEmbeddedNotice:
          'Sua chave de acesso do Mapbox ficará visível para qualquer pessoa com o HTML exportado. Use uma chave de escopo limitado com restrições de URL.',
        tokenDisclaimer:
          'Você pode trocar a sua chave de acesso Mapbox mais tarde utilizando as instruções seguintes: ',
        tokenUpdate: 'Saiba como atualizar a chave de acesso.',
        modeTitle: 'Modo do Mapa',
        modeSubtitle1: 'Escolha o que os visualizadores podem fazer.',
        modeSubtitle2: 'Saiba mais',
        modeHelpLabel: 'Sobre os modos do mapa',
        modeReadHelp:
          'Oculta os controles de edição; os visualizadores ainda podem explorar o mapa.',
        modeEditHelp:
          'Mostra os controles de edição para que os visualizadores possam alterar o mapa.',
        modeDescription: 'Permitir que os usuários possam {mode} o mapa',
        read: 'Somente visualizar',
        edit: 'Visualizar e editar'
      },
      publish: {
        title: 'Publicar na web',
        subtitle: 'Crie uma página pública na sua própria conta.',
        helpLabel: 'Sobre a publicação',
        howTitle: 'Como funciona',
        howHelp:
          'Entre em um serviço de hospedagem, como o Hugging Face. Seu navegador envia a página diretamente para a sua conta, onde qualquer pessoa pode abri-la; o kepler.gl não guarda nenhuma cópia.',
        whatTitle: 'O que é publicado',
        whatHelp:
          'A mesma página interativa da exportação em HTML: todos os dados carregados, incluindo as linhas ocultadas por filtros, com as camadas, as configurações, o nome e a descrição do mapa. Os arquivos remotos vinculados ao mapa são publicados como links.',
        keysTitle: 'Chaves de acesso',
        keysHelp:
          'A página também contém a sua chave de acesso do Mapbox, se informada, as chaves dos estilos de mapa personalizados e quaisquer chaves presentes nos endereços de tiles, arquivos ou estilos de mapa. “Incluir chaves de API das camadas” controla apenas as chaves informadas separadamente para tiles 3D.',
        afterTitle: 'Depois de publicar',
        afterHelp:
          'Você pode encontrar a página depois na sua conta do serviço de hospedagem (no Hugging Face, nos seus Spaces). As alterações no mapa só aparecem na página quando você publicar novamente. As versões substituídas podem permanecer no histórico da página. Para remover os dados por completo, exclua a página na sua conta do serviço de hospedagem.',
        warning:
          'Qualquer pessoa pode abrir a página publicada e ler todos os dados do mapa, incluindo a chave de acesso do Mapbox ou as chaves de API das camadas presentes na exportação.',
        tokenRequired:
          'Este mapa usa um mapa base do Mapbox. Informe acima a sua própria chave de acesso do Mapbox para publicá-lo.',
        exposedKeys: 'Estes itens contêm chaves de acesso que ficarão públicas: {names}.',
        publish: 'Publicar',
        conflict:
          'Você já tem uma página com este nome. Substitua-a ou altere o nome do arquivo para publicar uma página separada.',
        replace: 'Substituir página',
        published: 'Seu mapa foi publicado',
        manage: 'Gerenciar página'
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
    replaceDataset: {
      removeOriginal: 'Remover {datasetName}',
      removeOriginalHint:
        'As camadas e os filtros passam para o novo conjunto de dados. O conjunto de dados original é removido do mapa.'
    },
    loadData: {
      upload: 'Carregar arquivos',
      tileset: 'Conjunto de mosaicos',
      pasteData: 'Colar',
      pasteLabel: 'Colar dados',
      pasteHelp:
        'Formatos suportados: <strong>GeoJSON</strong>, <strong>CSV</strong> com cabeçalhos e <strong>IDs de células H3</strong> separados por vírgulas ou espaços em branco.',
      pasteHelpWithoutH3:
        'Formatos suportados: <strong>GeoJSON</strong> e <strong>CSV</strong> com cabeçalhos.',
      pasteCsvLabel: 'CSV colado',
      pasteGeojsonLabel: 'GeoJSON colado',
      pasteInvalidCsv: 'Insira um CSV com cabeçalhos de coluna e pelo menos uma linha de dados.',
      pasteInvalidGeojson: 'Insira um GeoJSON válido com pelo menos uma geometria.',
      pasteH3Unavailable: 'As listas de IDs de células H3 não estão habilitadas neste aplicativo.',
      h3Label: 'IDs de células H3',
      h3Invalid:
        '{count, plural, one {# ID de célula H3 inválido} other {# IDs de células H3 inválidos}}: {examples}',
      pasteTooLong: 'Cole no máximo {limit, number} caracteres por vez.',
      storageShort: 'Do armazenamento',
      storage: 'Carregar do armazenamento',
      autoCreateLayers: 'Criar camadas automaticamente',
      autoCreateLayersInfo:
        'O kepler.gl detectará camadas automaticamente se os nomes das colunas do seu arquivo seguirem certas convenções de nomenclatura.',
      processingLayers: 'Processando dados para as camadas',
      readyToAdd: 'Pronto para adicionar',
      copyError: 'Copiar erro',
      copied: 'Copiado'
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
      description:
        'Polígonos podem ser criados a partir de\n__1. Uma Feature Collection GeoJSON__\n__2. Um CSV que contém uma coluna de geometria__\n\n### 1. Criar polígono a partir de um arquivo GeoJSON\n\nAo enviar um arquivo GeoJSON que contém uma FeatureCollection, uma camada de polígonos será criada automaticamente\n\nExemplo de GeoJSON\n```json\n{\n  "type": "FeatureCollection",\n  "features": [{\n      "type": "Feature",\n      "geometry": {\n          "type": "Point",\n          "coordinates": [102.0, 0.5]\n      },\n      "properties": {\n          "prop0": "value0"\n      }\n  }, {\n      "type": "Feature",\n      "geometry": {\n          "type": "LineString",\n          "coordinates": [\n              [102.0, 0.0],\n              [103.0, 1.0],\n              [104.0, 0.0],\n              [105.0, 1.0]\n          ]\n      },\n      "properties": {\n        "prop0": "value0"\n      }\n  }]\n}\n```\n\n### 2. Criar polígono a partir de uma coluna de geometria em uma tabela CSV\nGeometrias (Polygons, Points, LineStrings etc.) podem ser incorporadas ao CSV como uma string no formato `GeoJSON` ou `WKT`.\n\n#### 2.1 String `GeoJSON`\nExemplo de data.csv com string `GeoJSON`\n```txt\nid,_geojson\n1,"{""type"":""Polygon"",""coordinates"":[[[-74.158491,40.835947],[-74.157914,40.83902]]]}"\n```\n\n#### 2.2 String `WKT`\nExemplo de data.csv com string `WKT`\n[Well-Known Text (WKT)](https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format) é uma representação de valores de geometria projetada para a troca de dados geométricos em formato ASCII.\n\nExemplo de data.csv com WKT\n```txt\nid,_geojson\n1,"POLYGON((0 0,10 0,10 10,0 10,0 0),(5 5,7 5,7 7,5 7, 5 5))"\n```\n',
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
      searchMaps: 'Pesquisar mapas salvos por título',
      noMatchingMaps: 'Nenhum mapa salvo corresponde à sua pesquisa',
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
    locationInfo: 'Informações do local',
    locationInfoLoading: 'Buscando o local…',
    locationInfoEmpty: 'Nenhum local encontrado',
    locationInfoError: 'A busca falhou. Tente novamente',
    copyLocation: 'Copiar local',
    geocoder: 'Geocodificador',
    mapInfo: 'Informações do mapa',
    additionalAttributions: 'Atribuição adicional',
    attributionLabel: 'Rótulo do crédito',
    attributionDetails: 'URL ou informações extras (opcional)',
    addAttribution: 'Adicionar atribuição',
    editAttribution: 'Editar {title}',
    removeAttribution: 'Remover {title}',
    mapInfoHint: 'O nome e a descrição são mostrados em um cartão no lado direito do mapa.',
    mapInfoName: 'Nome',
    mapInfoDescription: 'Descrição',
    mapInfoDescriptionHelp: 'Adicione um link com [rótulo](https://example.com).',
    legend: 'Legenda',
    legendHint: 'Escolha quais camadas aparecem na legenda. As camadas continuam no mapa.',
    legendEmpty: 'Adicione uma camada para escolher o que aparece na legenda.',
    legendHiddenByGroup: 'Oculta porque um grupo está excluído da legenda',
    legendHighlightRanges: 'Destacar intervalo selecionado',
    legendFadeOtherLayers: 'Também esmaecer outras camadas',
    legendHideInvisible: 'Não mostrar camadas ocultas na legenda',
    legendAllLayers: 'Todas as camadas',
    fadeOnZoom: 'Esmaecer com o zoom',
    fadeOnZoomHint: 'Defina um intervalo de zoom para esmaecer camadas e anotações.',
    fadeOnZoomAdd: 'Adicionar controlador',
    fadeOnZoomLayers: 'Camadas e anotações',
    fadeOnZoomAppear: 'Aparecer',
    fadeOnZoomFullStart: 'Início da opacidade total',
    fadeOnZoomFullEnd: 'Fim da opacidade total',
    fadeOnZoomDisappear: 'Desaparecer',
    fadeOnZoomDelete: 'Remover controlador'
  },
  camera: {
    enableBookmarks: 'Habilitar favoritos',
    copyCoordinates: 'Copiar coordenadas',
    copiedCoordinates: 'Coordenadas copiadas',
    copyFailed: 'Não foi possível copiar as coordenadas',
    animation: 'Animação da câmera',
    animationAndBookmarks: 'Animação e favoritos',
    animationHint: 'Anime o mapa entre visualizações salvas.',
    enableAnimation: 'Habilitar animação da câmera',
    stop: 'Parada',
    stopName: 'Nome da parada',
    stopTrack: 'Paradas da animação',
    holdSegment: 'Permanência',
    travelSegment: 'Deslocamento',
    pickCurrentLocation: 'Selecionar localização atual',
    currentView: 'Visualização atual',
    addStop: 'Adicionar parada',
    endOfTour: 'Fim do tour',
    hold: 'Permanência (s)',
    travel: 'Deslocamento até a próxima (s)',
    travelToFirst: 'Deslocamento até a primeira (s)',
    loop: 'Voltar à primeira parada em loop',
    duplicate: 'Duplicar',
    goToStop: 'Ir para a parada',
    scrub: 'Tempo do tour da câmera',
    elapsed: 'Tempo decorrido',
    duration: 'Duração do tour',
    pause: 'Pausar',
    play: 'Reproduzir',
    restart: 'Reiniciar',
    bookmarks: 'Favoritos',
    bookmark: 'Favorito',
    bookmarkName: 'Nome do favorito',
    reorderBookmark: 'Reordenar favorito',
    captureBookmark: 'Adicionar favorito',
    bookmarksHint: 'Salve visualizações para revisitar depois.',
    singleMap: 'Use um único mapa 2D ou 3D para editar as visualizações da câmera.',
    goTo: 'Ir para',
    updateView: 'Atualizar visualização',
    up: 'Para cima',
    down: 'Para baixo',
    delete: 'Excluir'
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
    angle: 'ângulo (graus)',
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
    contour: {
      lat: 'Latitude',
      lng: 'Longitude',
      value: 'Valor',
      weight: 'Peso',
      density: 'Contagem de pontos'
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
    hex_id: 'hex id',
    flowField: {
      u: 'U (para leste)',
      v: 'V (para norte)',
      speed: 'Velocidade',
      direction: 'Direção (de origem)'
    }
  },
  color: {
    customPalette: 'Paleta personalizada',
    hexColors: 'Cores hexadecimais',
    hexColorsInvalid:
      'Insira cores hexadecimais de seis dígitos separadas por vírgulas ou espaços.',
    hexColorsCount: 'Insira entre 2 e {max} cores.',
    hexColorsMatch: 'Insira {count} cores para corresponder às faixas de cor existentes.',
    hexColorsLabelConflict:
      'Mantenha as faixas com rótulos de legenda personalizados e use cores distintas para elas.',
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
    fillPatternScale: 'Escala do padrão',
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
    replaceUploadMessage:
      'Envie um arquivo suportado. Leia mais sobre [**tipos de arquivos suportados**]',
    browseFiles: 'procure seus arquivos',
    uploading: 'Enviando',
    downloading: 'Baixando',
    fileNotSupported: 'Arquivo {errorFiles} não é suportado.',
    or: 'ou',
    dropMessage: 'Arraste e solte seu(s) arquivo(s) aqui, {browse}, ou',
    toAdd: 'Para adicionar ao mapa',
    includeDataset: 'Incluir {name}',
    largeDataset: 'Grande',
    largeDatasetWarning:
      'Este conjunto de dados é grande. Ele pode esgotar a memória, a criação de camadas pode demorar muito e a renderização pode ficar lenta.',
    columnTypes: 'Tipos de coluna',
    changeColumnTypes: 'Alterar os tipos de coluna de {name}',
    applyColumnTypes: 'Aplicar',
    unconvertedValues:
      '{count, plural, one {# valor não corresponde ao tipo da coluna e ficará vazio} other {# valores não correspondem ao tipo da coluna e ficarão vazios}}',
    readyToAdd: '{size} - Arquivo pronto para adicionar ao mapa',
    readyToAddNoSize: 'Arquivo pronto para adicionar ao mapa',
    loadingProgress: 'Carregando ({loaded} / {total})',
    loading: 'Carregando...',
    unableToLoad: 'Não foi possível carregar o arquivo',
    unsupported: 'Tipo ou formato de arquivo não suportado',
    addImageSeparately: 'Solte as imagens uma de cada vez para adicioná-las como bitmap',
    addFilesBeforeImage: 'Adicione primeiro os outros arquivos e depois solte esta imagem sozinha',
    urlPlaceholder: 'Insira a URL do conjunto de dados',
    fetch: 'Buscar',
    addUrl: 'Adicionar',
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
    title: 'Insira um endereço ou coordenadas, ex 37.79,-122.40',
    limitSearch: 'Limitar pesquisa à área visível',
    showLocationInfo: 'Informações do local no menu do mapa',
    pinColor: 'Cor do marcador',
    focusMode: 'Foco do resultado',
    focusModes: {fitBounds: 'Ajustar à área do resultado', centerPin: 'Centralizar no marcador'}
  },
  fieldSelector: {
    reorderField: 'Reordenar {field}',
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
  mapAttribution: {sourceCredits: 'Créditos das fontes'},
  mapPopover: {
    primary: 'Primário',
    editValues: 'Editar valores',
    invalidValue: 'Insira um valor válido ({type})',
    bandValues: 'Valores das bandas',
    rgbaChannels: 'Canais RGBA',
    reportedValues: 'Valores informados',
    variableOverTime: '{variable} ao longo do tempo',
    loadingSeries: 'Carregando série temporal…',
    partialSeries:
      'Mostrando {count, number} de {total, number} passos de tempo em torno do momento atual.',
    emptySeries: 'Não há dados neste local.',
    failedSeries: 'Não foi possível carregar a série temporal.',
    variableByDimension: '{variable} por {dimension}',
    partialProfile: 'Mostrando {count, number} de {total, number} níveis em torno do nível atual.',
    loadingProfile: 'Carregando perfil…',
    failedProfile: 'Não foi possível carregar o perfil.'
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
  jsonEditor: {
    apply: 'Aplicar',
    format: 'Formatar',
    reset: 'Redefinir',
    configApplied: 'Configuração aplicada',
    applyFailed: 'Não foi possível aplicar a configuração',
    textarea: 'Configuração JSON'
  },
  mapLegend: {
    min: 'Mín.',
    max: 'Máx.',
    layers: {
      contour: {levels: 'Níveis das isolinhas'},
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
