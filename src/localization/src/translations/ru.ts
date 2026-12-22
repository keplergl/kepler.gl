// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    weight: 'вес',
    label: 'подпись',
    fillColor: 'цвет заливки',
    color: 'цвет',
    coverage: 'покрытие',
    strokeColor: 'цвет обводки',
    radius: 'радиус',
    outline: 'контур',
    stroke: 'обводка',
    density: 'плотность',
    height: 'высота',
    elevationOffset: 'смещение высоты',
    sum: 'сумма',
    pointCount: 'Количество точек'
  },
  placeholder: {
    search: 'Поиск',
    selectField: 'Выберите поле',
    yAxis: 'Ось Y',
    selectType: 'Выберите тип',
    selectValue: 'Выберите значение',
    enterValue: 'Введите значение',
    empty: 'пусто',
    selectLayer: 'Выберите слой',
    endTimeField: 'Выберите время окончания'
  },
  misc: {
    by: '',
    valuesIn: 'Значения в',
    valueEquals: 'Значение равно',
    dataSource: 'Источник данных',
    brushRadius: 'Радиус кисти (km)',
    empty: ' '
  },
  mapLayers: {
    title: 'Слои карты',
    label: 'Обозначения',
    road: 'Дороги',
    border: 'Границы',
    building: 'Здания',
    water: 'Вода',
    land: 'Земля',
    '3dBuilding': '3D-здания',
    background: 'Фон'
  },
  panel: {
    text: {
      label: 'Подписи',
      labelWithId: 'Подпись {labelId}',
      fontSize: 'Размер шрифта',
      fontWeight: 'Толщина шрифта',
      fontColor: 'Цвет шрифта',
      backgroundColor: 'Цвет фона',
      textAnchor: 'Привязка текста',
      alignment: 'Выравнивание',
      position: {
        label: 'Положение',
        aboveLeft: 'Сверху слева',
        above: 'Сверху',
        aboveRight: 'Сверху справа',
        left: 'Слева',
        center: 'По центру',
        right: 'Справа',
        belowLeft: 'Снизу слева',
        below: 'Снизу',
        belowRight: 'Снизу справа'
      },
      addMoreLabel: 'Добавить подпись',
      showSettings: 'Показать настройки подписей',
      hideSettings: 'Скрыть настройки подписей',
      removeLabel: 'Удалить подпись поля {field}',
      changeField: 'Изменить поле {field}',
      font: 'Шрифт',
      outlineWidth: 'Ширина контура',
      outlineColor: 'Цвет контура',
      collisionEnabled: 'Скрывать пересекающиеся подписи'
    }
  },
  sidebar: {
    panels: {
      layer: 'Слои',
      filter: 'Фильтры',
      interaction: 'Взаимодействия',
      basemap: 'Базовая карта',
      annotation: 'Аннотации'
    },
    panelViewToggle: {
      list: 'Просмотр списком',
      byDataset: 'Просмотр по набору данных'
    }
  },
  layer: {
    required: 'Обязательно*',
    columnModesSeparator: 'Или',
    radius: 'Радиус',
    color: 'Цвет',
    fillColor: 'Цвет заливки',
    outline: 'Контур',
    weight: 'Вес',
    propertyBasedOn: '{property} на основе',
    coverage: 'Покрытие',
    stroke: 'Обводка',
    strokeWidth: 'Ширина обводки',
    hoverOutlineWidth: 'Ширина контура при наведении',
    strokeColor: 'Цвет обводки',
    basic: 'Базовый',
    trailLength: 'Длина следа',
    trailLengthDescription: 'Количество секунд для полного затухания пути',
    newLayer: 'новый слой',
    elevationByDescription: 'При выключении высота основана на количестве точек',
    colorByDescription: 'При выключении цвет основан на количестве точек',
    aggregateBy: 'Агрегировать {field} по',
    '3DModel': '3D-модель',
    '3DModelOptions': 'Настройки 3D-модели',
    service: 'Сервис',
    layer: 'Слой',
    appearance: 'Внешний вид',
    uniqueIdField: 'Поле уникального ID',
    hideNulls: 'Скрывать пустые значения',
    hideNullsDescription:
      'Если включено, объекты без значения цвета заливки скрываются. Если выключено, они отображаются серым.',
    type: {
      point: 'точки',
      arc: 'дуги',
      line: 'линии',
      grid: 'сетка',
      hexbin: 'гексагональная сетка',
      polygon: 'многоугольники',
      geojson: 'geojson',
      cluster: 'кластеры',
      icon: 'значки',
      heatmap: 'тепловая карта',
      hexagon: 'шестиугольник',
      hexagonid: 'H3',
      trip: 'пути',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'поле потоков',
      '3d': '3D',
      flow: 'поток',
      vectortile: 'векторный тайл',
      rastertile: 'растровый тайл',
      wms: 'WMS',
      tile3d: '3D-тайл'
    },
    wms: {
      hover: 'Значение:'
    },
    layerUpdateError:
      'Произошла ошибка при обновлении слоя: {errorMessage}. Убедитесь, что формат входных данных корректен.',
    interaction: 'Взаимодействие',
    heatmap: 'Тепловая карта',
    aggregation: 'Агрегация'
  },
  layerVisConfigs: {
    angle: 'Угол',
    strokeWidth: 'Ширина обводки (в пикселях)',
    strokeWidthRange: 'Диапазон ширины обводки',
    radius: 'Радиус',
    fixedRadius: 'Фиксированный радиус в метрах',
    fixedRadiusDescription:
      'Преобразовать радиус в абсолютный радиус в метрах, например 5 — это 5 метров',
    radiusRange: 'Диапазон радиуса',
    clusterRadius: 'Радиус кластера в пикселях',
    radiusRangePixels: 'Диапазон радиуса в пикселях',
    minClusterSize: 'Мин. точек в кластере',
    minClusterSizeDescription:
      'Скрывать кластеры, в которых меньше точек, например 2 убирает кластеры из одной точки',
    billboard: 'Режим билборда',
    billboardDescription: 'Ориентировать геометрию на камеру',
    fadeTrail: 'Затухающий след',
    opacity: 'Непрозрачность',
    pointSize: 'Размер точки',
    coverage: 'Покрытие',
    outline: 'Контур',
    colorRange: 'Цветовой диапазон',
    stroke: 'Обводка',
    strokeColor: 'Цвет обводки',
    strokeColorRange: 'Цветовой диапазон обводки',
    targetColor: 'Цвет цели',
    colorAggregation: 'Агрегация цвета',
    heightAggregation: 'Агрегация высоты',
    weightAggregation: 'Агрегация веса',
    resolutionRange: 'Диапазон разрешения',
    sizeScale: 'Масштаб размера',
    worldUnitSize: 'Размер мировой единицы',
    elevationScale: 'Масштаб возвышения',
    elevationOffset: 'Смещение высоты',
    elevationOffsetDescription:
      'Поднимает экструдированные полигоны над землёй (те же единицы, что и высота)',
    elevationOffsetRange: 'Диапазон смещения высоты',
    enableElevationZoomFactor: 'Использовать коэффициент масштабирования возвышения',
    enableElevationZoomFactorDescription:
      'Корректировать высоту / возвышение на основе текущего коэффициента масштабирования',
    enableHeightZoomFactor: 'Использовать коэффициент масштабирования высоты',
    heightScale: 'Масштаб высоты',
    coverageRange: 'Диапазон покрытия',
    highPrecisionRendering: 'Высокоточный рендеринг',
    highPrecisionRenderingDescription: 'Высокая точность приведет к снижению производительности',
    height: 'Высота',
    heightDescription: 'Нажмите кнопку в правом верхнем углу карты, чтобы переключиться в 3D-вид',
    fill: 'Заливка',
    enablePolygonHeight: 'Включить высоту многоугольника',
    showWireframe: 'Показать каркас',
    weightIntensity: 'Интенсивность веса',
    intensity: 'Интенсивность',
    threshold: 'Порог',
    zoomScale: 'Масштаб зума',
    heightRange: 'Диапазон высоты',
    heightMultiplier: 'Множитель высоты',
    fixedHeight: 'Фиксированная высота',
    fixedHeightDescription: 'Использовать высоту без изменений',
    fixedElevation: 'Фиксированное возвышение',
    fixedElevationDescription: 'Использовать смещение высоты без изменений',
    allowHover: 'Показать подсказку',
    allowHoverDescription: 'Показать или скрыть подсказку при наведении на объекты слоя',
    flow: {
      fade: 'Затухание',
      fadeEnabled: 'Затухание',
      fadeAmount: 'Степень затухания',
      display: 'Отображение',
      renderingMode: 'Стиль линий',
      renderingModes: {
        straight: 'Прямые',
        curved: 'Изогнутые',
        'animated-straight': 'Анимированные'
      },
      adaptiveScalesEnabled: 'Адаптивные шкалы',
      clusteringEnabled: 'Кластеризация',
      lineThicknessScale: 'Толщина линий',
      lineCurviness: 'Кривизна',
      locationTotalsEnabled: 'Итоги по локациям',
      maxTopFlowsDisplayNum: 'Макс. число потоков'
    },
    showNeighborOnHover: 'Выделять соседей при наведении',
    showHighlightColor: 'Показать цвет выделения',
    darkModeEnabled: 'Темная базовая карта',
    transparentBackground: 'Прозрачный фон'
  },
  layerManager: {
    addData: 'Добавить данные',
    addLayer: 'Добавить слой',
    layerBlending: 'Смешивание слоев',
    overlayBlending: 'Смешивание наложения'
  },
  mapManager: {
    mapStyle: 'Стиль карты',
    addMapStyle: 'Добавить стиль карты',
    '3dBuildingColor': 'Цвет 3D-зданий',
    backgroundColor: 'Цвет фона'
  },
  effectManager: {
    effects: 'Эффекты',
    addEffect: 'Добавить эффект',
    pickDateTime: 'Выбрать дату/время',
    currentTime: 'Текущее время',
    pickCurrrentTime: 'Выбрать текущее время',
    date: 'Дата',
    time: 'Время',
    timezone: 'Часовой пояс'
  },
  annotationManager: {
    title: 'Аннотации',
    addAnnotation: 'Добавить',
    type: 'Тип',
    lineWidth: 'Толщина линии',
    color: 'Цвет',
    textSide: 'Сторона текста',
    textPlacement: 'Размещение'
  },
  effectDescription: {
    lightAndShadow:
      'Имитирует реалистичное солнечное освещение и отбрасывание теней на основе времени суток и географического положения. Регулируемая интенсивность теней, цвета солнечного и рассеянного света.',
    ink: 'Применяет художественный стиль размывки тушью, затемняющий края и создающий эффект рисунка от руки. Регулируйте силу для управления интенсивностью эффекта.',
    brightnessContrast:
      'Регулирует общую яркость и контрастность карты. Используйте положительные значения для увеличения яркости или контраста, отрицательные — для затемнения или выравнивания изображения.',
    hueSaturation:
      'Сдвигает цветовой тон и регулирует насыщенность по всей карте. Полезно для создания цветовых тем или обесцвечивания вида.',
    vibrance:
      'Избирательно усиливает интенсивность приглушённых цветов, не перенасыщая уже яркие. Создаёт более естественное улучшение цвета, чем насыщенность.',
    sepia:
      'Применяет тёплый коричневатый тон, напоминающий старые фотографии. Регулируйте степень смешивания между исходными цветами и эффектом сепии.',
    dotScreen:
      'Преобразует изображение в узор из монохромных точек, напоминающий газетную полутоновую печать. Регулируйте угол, размер точек и положение центра.',
    colorHalftone:
      'Имитирует цветную полутоновую печать CMYK с отдельными точечными узорами для каждого цветового канала. Управляйте углом, размером точек и положением центра.',
    noise:
      'Добавляет случайный шум в стиле плёночного зерна по всей карте. Полезно для текстурированной аналоговой эстетики или уменьшения цветовых полос.',
    triangleBlur:
      'Равномерно применяет плавное размытие по Гауссу по всей карте. Управляйте радиусом размытия для настройки уровня мягкости.',
    zoomBlur:
      'Создаёт радиальное размытие движения из центральной точки, имитируя зум камеры. Регулируйте силу и положение центра.',
    tiltShift:
      'Имитирует эффект объектива тилт-шифт, размывающий области за пределами фокусной полосы и создающий вид миниатюрной модели. Задайте фокусную полосу начальной и конечной позициями.',
    edgeWork:
      'Выделяет структурные края изображения в художественном стиле угольного эскиза. Регулируйте радиус обнаружения для управления толщиной линий.',
    vignette:
      'Затемняет углы и края карты, направляя внимание к центру. Управляйте степенью затемнения и радиусом чистой области.',
    magnify:
      'Создаёт круглое наложение увеличительного стекла в настраиваемом положении. Регулируйте размер, уровень масштабирования и ширину рамки.',
    hexagonalPixelate:
      'Заменяет изображение сеткой шестиугольных плиток, каждая из которых заполнена средним цветом покрываемой области. Регулируйте масштаб плиток.',
    distanceFog:
      'Затуманивает удалённые объекты на основе их глубины от камеры, усиливая ощущение глубины. Управляйте плотностью, начальным расстоянием, диапазоном и цветом тумана.',
    surfaceFog:
      'Отрисовывает туман или отражающую воду на заданной высоте. Настройте высоту, толщину перехода, плотность и цвет.'
  },
  layerConfiguration: {
    defaultDescription: 'Рассчитать {property} на основе выбранного поля',
    howTo: 'Как использовать',
    showColorChart: 'Показать цветовую диаграмму',
    hideColorChart: 'Скрыть цветовую диаграмму'
  },
  filterManager: {
    addFilter: 'Добавить фильтр',
    timeFilterSync: 'Синхронизированные наборы данных',
    timeLayerSync: 'Привязать к временной шкале слоя',
    timeLayerUnsync: 'Отвязать от временной шкалы слоя',
    column: 'Столбец',
    timeIntervalEndField: 'Время окончания',
    timeIntervalEndFieldHint:
      'Необязательно. Объекты остаются видимыми, пока окно воспроизведения пересекается с этим интервалом.',
    timezone: 'Часовой пояс',
    selectTimezone: 'Выберите часовой пояс отображения'
  },
  datasetTitle: {
    showDataTable: 'Показать таблицу данных',
    removeDataset: 'Удалить набор данных',
    refreshDataset: 'Обновить набор данных',
    refreshFailed: 'Не удалось обновить',
    refreshSettings: 'Настройки обновления',
    refreshOff: 'Выкл.',
    refresh10s: '10 с',
    refresh15s: '15 с',
    refresh1m: '1 мин',
    refresh5m: '5 мин',
    refresh15m: '15 мин',
    refreshCustom: 'Свой'
  },
  datasetInfo: {
    rowCount: 'Строк: {rowCount}',
    vectorTile: 'Векторный тайл',
    rasterTile: 'Растровый тайл',
    wmsTile: 'WMS тайл',
    tile3d: '3D-тайл',
    remoteFile: 'Строк: {rowCount} (удалённый)',
    refreshInterval: 'Обновление',
    refreshCustomSeconds: 'Секунды',
    refreshing: 'Обновление…',
    refreshingPercent: 'Обновление {percent}%'
  },
  tooltip: {
    hideLayer: 'скрыть слой',
    showLayer: 'показать слой',
    hideFeature: 'Скрыть объект',
    showFeature: 'Показать объект',
    hide: 'скрыть',
    show: 'показать',
    removeLayer: 'Удалить слой',
    duplicateLayer: 'Дублировать слой',
    layerSettings: 'Настройки слоя',
    closePanel: 'Закрыть текущую панель',
    switchToDualView: 'Перейти в режим двойной карты',
    selectSplitMode: 'Выбрать режим отображения карты',
    singleView: 'Одна',
    dualView: 'Двойная',
    swipeView: 'Сравнение',
    showLegend: 'Показать легенду',
    disable3DMap: 'Отключить 3D-карту',
    DrawOnMap: 'Рисовать на карте',
    copyAllSketches: 'Скопировать все наброски в буфер обмена как GeoJSON',
    convertToLayer: 'Преобразовать наброски в слой GeoJSON и очистить рисунок',
    selectLocale: 'Выберите язык',
    switchToLightTheme: 'Переключить на светлую тему',
    switchToDarkTheme: 'Переключить на тёмную тему',
    switchToSpaceTheme: 'Переключить на космическую тему',
    showAiAssistantPanel: 'Показать ИИ-ассистента',
    hideAiAssistantPanel: 'Скрыть ИИ-ассистента',
    hideLayerPanel: 'Скрыть панель слоев',
    showLayerPanel: 'Показать панель слоев',
    moveToTop: 'Переместить поверх слоев данных',
    selectBaseMapStyle: 'Выберите стиль базовой карты',
    delete: 'Удалить',
    timePlayback: 'Воспроизведение по времени',
    cloudStorage: 'Облачное хранилище',
    '3DMap': '3D-карта',
    animationByWindow: 'Скользящее временное окно',
    animationByIncremental: 'Нарастающее временное окно',
    animationByInterval: 'Шаг по интервалу',
    previousInterval: 'Предыдущий интервал',
    nextInterval: 'Следующий интервал',
    speed: 'скорость',
    play: 'воспроизвести',
    pause: 'пауза',
    reset: 'сбросить',
    export: 'экспорт',
    resetAfterError: 'Попытаться включить слой после ошибки',
    zoomToLayer: 'Приблизить к слою',
    removeBaseMapStyle: 'Удалить стиль базовой карты',
    timeFilterSync: 'Добавить синхронизированный фильтр',
    syncTimelineStart: 'Начало текущего периода фильтра',
    syncTimelineEnd: 'Конец текущего периода фильтра',
    showEffectPanel: 'Показать панель эффектов',
    hideEffectPanel: 'Скрыть панель эффектов',
    showChartPanel: 'Показать графики',
    hideChartPanel: 'Скрыть графики',
    showAnnotationPanel: 'Показать аннотации',
    hideAnnotationPanel: 'Скрыть аннотации',
    removeAnnotation: 'Удалить аннотацию',
    duplicateAnnotation: 'Дублировать аннотацию',
    hideAnnotation: 'Скрыть аннотацию',
    showAnnotation: 'Показать аннотацию',
    annotationSettings: 'Настройки аннотации',
    removeEffect: 'Удалить эффект',
    disableEffect: 'Отключить эффект',
    effectSettings: 'Настройки эффекта',
    editLayerJson: 'Редактировать JSON слоя',
    editFilterJson: 'Редактировать JSON фильтра',
    editEffectJson: 'Редактировать JSON эффекта',
    editViewportJson: 'Редактировать JSON вида',
    editAnimationJson: 'Редактировать JSON анимации',
    editChartJson: 'Редактировать JSON графика',
    timeLayerSync: 'Привязать к временной шкале слоя',
    timeLayerUnsync: 'Отвязать от временной шкалы слоя'
  },
  toolbar: {
    exportImage: 'Экспорт изображения',
    exportData: 'Экспорт данных',
    exportMap: 'Экспорт карты',
    shareMapURL: 'Поделиться URL карты',
    exportVideo: 'Экспорт видео',
    saveMap: 'Сохранить карту',
    select: 'Выбрать',
    point: 'Точка',
    line: 'Линия',
    polygon: 'Многоугольник',
    rectangle: 'Прямоугольник',
    circle: 'Круг',
    lasso: 'Лассо',
    copyAll: 'Копировать всё',
    convertToLayer: 'Преобразовать\nв слой',
    hide: 'Скрыть',
    show: 'Показать',
    ...LOCALES
  },
  editor: {
    filterLayer: 'Фильтровать слои',
    filterLayerDisabled: 'Неполигональные геометрии нельзя использовать для фильтрации',
    copyGeometry: 'Копировать геометрию',
    extractData: 'Извлечь данные',
    extractFromLayer: 'из слоя {layerName}',
    editProperties: 'Изменить свойства',
    propertyName: 'Свойство',
    propertyValue: 'Значение',
    removeProperty: 'Удалить свойство',
    polygonFilter: 'Полигональный фильтр',
    noLayersToFilter: 'Нет слоев для фильтрации',
    noLayersToExtract: 'Нет слоев для извлечения'
  },
  exportVideoModal: {
    animation: 'Анимация',
    settings: 'Настройки'
  },

  modal: {
    title: {
      deleteDataset: 'Удалить набор данных',
      addDataToMap: 'Добавить данные на карту',
      exportImage: 'Экспорт изображения',
      exportData: 'Экспорт данных',
      exportMap: 'Экспорт карты',
      exportVideo: 'Экспорт видео',
      addCustomMapboxStyle: 'Добавить собственный стиль карты',
      saveMap: 'Сохранить карту',
      shareURL: 'Поделиться URL'
    },
    button: {
      delete: 'Удалить',
      download: 'Скачать',
      export: 'Экспортировать',
      addStyle: 'Добавить стиль',
      save: 'Сохранить',
      defaultCancel: 'Отмена',
      defaultConfirm: 'Подтвердить'
    },
    exportImage: {
      ratioTitle: 'Соотношение сторон',
      ratioDescription: 'Выберите соотношение сторон для разных целей.',
      ratioOriginalScreen: 'Исходный экран',
      ratioCustom: 'Свое',
      ratio4_3: '4:3',
      ratio16_9: '16:9',
      resolutionTitle: 'Разрешение',
      resolutionDescription: 'Для печати лучше использовать высокое разрешение.',
      resolutionPlaceholder: 'Выберите разрешение...',
      mapLegendTitle: 'Легенда карты',
      mapLegendAdd: 'Добавить легенду на карту',
      chartsTitle: 'Графики',
      chartsAdd: 'Добавить графики на карту'
    },
    exportVideo: {
      animation: 'Анимация',
      settings: 'Настройки'
    },
    exportData: {
      datasetTitle: 'Набор данных',
      datasetSubtitle: 'Выберите наборы данных, которые хотите экспортировать',
      allDatasets: 'Все',
      dataTypeTitle: 'Тип данных',
      dataTypeSubtitle: 'Выберите тип данных, которые вы хотите экспортировать',
      filterDataTitle: 'Фильтрация данных',
      filterDataSubtitle: 'Вы можете экспортировать исходные или отфильтрованные данные',
      filteredData: 'Отфильтрованные данные',
      unfilteredData: 'Нефильтрованные данные',
      fileCount: 'Файлов: {fileCount}',
      rowCount: 'Строк: {rowCount}',
      tiledDatasetWarning: '* Экспорт данных для тайловых наборов данных не поддерживается'
    },
    deleteData: {
      warning: 'вы собираетесь удалить этот набор данных. Будет затронуто слоев: {length}'
    },
    addStyle: {
      publishTitle:
        '2. Если вы указали URL-адрес стиля Mapbox на шаге 1, опубликуйте свой стиль на Mapbox или предоставьте токен доступа. (Необязательно)',
      publishSubtitle1: 'Вы можете создать свой собственный стиль карты на',
      publishSubtitle2: 'и',
      publishSubtitle3: 'опубликовать',
      publishSubtitle4: 'его.',
      publishSubtitle5: 'Чтобы использовать частный стиль, вставьте свой',
      publishSubtitle6: 'токен доступа',
      publishSubtitle7:
        'сюда. *kepler.gl — это клиентское приложение, данные остаются в вашем браузере.',
      exampleToken: 'например pk.abcdefg.xxxxxx',
      pasteTitle: '1. Вставьте URL стиля',
      pasteSubtitle0: 'Можно указать',
      pasteSubtitle1: 'Что такое',
      pasteSubtitle2: 'URL стиля Mapbox',
      pasteSubtitle3: 'или файл style.json, соответствующий',
      pasteSubtitle4: 'спецификации стилей Mapbox GL',
      namingTitle: '3. Назовите свой стиль'
    },
    shareMap: {
      title: 'Поделиться картой',
      shareUriTitle: 'Поделиться URL карты',
      shareUriSubtitle: 'Создать URL карты, чтобы поделиться с другими',
      cloudTitle: 'Облачное хранилище',
      cloudSubtitle: 'Войдите и загрузите данные карты в свое личное облачное хранилище',
      shareDisclaimer:
        'kepler.gl сохранит данные вашей карты в вашем личном облачном хранилище, только люди с URL-адресом смогут получить доступ к вашей карте и данным. Вы можете изменить или удалить файл данных в своей облачной учетной записи в любое время.',
      gotoPage: 'Перейти на страницу Kepler.gl {currentProvider}'
    },
    statusPanel: {
      mapUploading: 'Загрузка карты',
      error: 'Ошибка'
    },
    saveMap: {
      title: 'Облачное хранилище',
      subtitle: 'Авторизуйтесь, чтобы сохранить карту в вашем личном облачном хранилище'
    },
    providerSelect: {
      disclaimer:
        'Войдите в свой аккаунт. Карты хранятся в вашем личном облаке у выбранного провайдера, а не на Kepler.gl.'
    },
    exportMap: {
      formatTitle: 'Формат карты',
      formatSubtitle: 'Выберите формат для экспорта карты',
      html: {
        selection: 'Экспорт карты в интерактивный файл HTML.',
        tokenTitle: 'Токен доступа к Mapbox',
        tokenSubtitle: 'Используйте свой токен доступа Mapbox в html (необязательно)',
        tokenPlaceholder: 'Вставьте токен доступа Mapbox',
        tokenMisuseWarning:
          '* Если вы не предоставите свой собственный токен, карта может перестать отображаться в любой момент, когда мы заменим наш токен во избежание неправильного использования. ',
        tokenSecurityWarning:
          '* Предупреждение: ваш токен Mapbox будет встроен в экспортированный HTML-файл. Любой, кто имеет доступ к этому файлу, сможет увидеть и использовать ваш токен. По возможности используйте токен с ограничением по URL. ',
        tokenDisclaimer: 'Вы можете изменить токен Mapbox позже, следуя этим инструкциям: ',
        tokenUpdate: 'Узнайте, как обновить токен.',
        modeTitle: 'Режим карты',
        modeSubtitle1: 'Выберите, что смогут делать зрители.',
        modeSubtitle2: 'Подробнее',
        modeDescription: 'Разрешить пользователям работу с картой: {mode}',
        read: 'Только просмотр',
        edit: 'Просмотр и редактирование'
      },
      json: {
        configTitle: 'Конфигурация карты',
        configDisclaimer:
          'Конфигурация карты будет включена в файл Json. Если вы используете kepler.gl в своем собственном приложении, вы можете скопировать эту конфигурацию и передать ее в ',
        selection:
          'Экспорт текущих данных карты и конфигурации в один файл Json. Позже вы сможете открыть ту же карту, загрузив этот файл на kepler.gl.',
        disclaimer:
          '* Конфигурация карты связана с загруженными наборами данных. ‘dataId’ используется для привязки слоев, фильтров и всплывающих подсказок к определенному набору данных. При передаче этой конфигурации в addDataToMap убедитесь, что идентификатор набора данных совпадает с dataId в этой конфигурации.'
      }
    },
    loadingDialog: {
      loading: 'Загрузка...'
    },
    loadData: {
      upload: 'Загрузить файлы',
      tileset: 'Набор тайлов',
      storageShort: 'Из хранилища',
      storage: 'Загрузить из хранилища'
    },
    tripInfo: {
      title: 'Создать поездки из GeoJson',
      titleTable: 'Создать поездки из списка точек',
      description1:
        'Чтобы анимировать путь, данные GeoJSON должны содержать `LineString` в геометрии объекта, а координаты в LineString должны иметь 4 элемента в формате\n```json\n[longitude, latitude, altitude, timestamp]\n```\n4-й элемент — это временная метка. Допустимые форматы временной метки: unix-время в секундах, например `1564184363`, или в миллисекундах, например `1564184363000`.',
      descriptionTable1:
        'Поездки можно создать, соединив список точек по широте и долготе, отсортировав по временным меткам и сгруппировав по уникальным идентификаторам.',
      example: 'Пример GeoJSON',
      exampleTable: 'Пример CSV'
    },
    polygonInfo: {
      title: 'Создать слой полигонов из объекта GeoJSON',
      titleTable: 'Создать путь из точек',
      descriptionTable: `Пути можно создать, соединив список точек по широте и долготе, отсортировав по индексному полю (например, временная метка) и сгруппировав по уникальным идентификаторам.

  ### Столбцы слоя:
  - **id**: - *обязательный*&nbsp;- Столбец \`id\` используется для группировки точек. Точки с одинаковым id будут объединены в один путь.
  - **lat**: - *обязательный*&nbsp;- Широта точки
  - **lon**: - *обязательный*&nbsp;- Долгота точки
  - **alt**: - *необязательный*&nbsp;- Высота точки
  - **sort by**: - *необязательный*&nbsp;- Столбец \`sort by\` используется для сортировки точек; если не указан, точки будут отсортированы по индексу строки.
`,
      exampleTable: 'Пример CSV'
    },
    iconInfo: {
      title: 'Как рисовать значки',
      description1:
        'В вашем csv создайте столбец и поместите в него имя значка, который вы хотите нарисовать. Вы можете оставить ячейку пустой, если не хотите, чтобы значок отображался для некоторых точек. Когда столбец называется',
      code: 'icon',
      description2: ' kepler.gl автоматически создаст для вас слой значков.',
      example: 'Пример:',
      icons: 'Значки'
    },
    storageMapViewer: {
      lastModified: 'Последнее изменение {lastUpdated} назад',
      back: 'Назад'
    },
    overwriteMap: {
      title: 'Сохранение карты...',
      alreadyExists: 'уже существует в вашем {mapSaved}. Хотите его перезаписать?'
    },
    loadStorageMap: {
      back: 'Назад',
      goToPage: 'Перейти на страницу Kepler.gl {displayName}',
      storageMaps: 'Хранилище / Карты',
      noSavedMaps: 'Нет сохраненных карт',
      foursquareStorageMessage:
        'Здесь отображаются только карты, сохраненные с помощью опции Kepler.gl > Сохранить > Хранилище Foursquare'
    }
  },
  header: {
    visibleLayers: 'Видимые слои',
    layerLegend: 'Легенда слоя',
    annotations: 'Аннотации',
    charts: 'Графики'
  },
  interactions: {
    tooltip: 'Подсказка',
    brush: 'Кисть',
    coordinate: 'Координаты',
    annotation: 'Аннотации',
    addAnnotation: 'Добавить аннотацию',
    measureDistance: 'Измерить расстояние',
    showAnnotations: 'Показать аннотации',
    hideAnnotations: 'Скрыть аннотации',
    copyCoordinate: 'Копировать координаты',
    coordinateCopied: 'Скопировано',
    geocoder: 'Геокодер',
    legend: 'Легенда',
    legendHint: 'Выберите, какие слои видны в легенде. На карте слои остаются.',
    legendEmpty: 'Добавьте слой, чтобы выбрать, что видно в легенде.',
    legendHiddenByGroup: 'Скрыто, потому что группа исключена из легенды',
    legendHideInvisible: 'Не показывать скрытые слои в легенде',
    legendAllLayers: 'Все слои'
  },
  layerBlending: {
    title: 'Смешивание слоев',
    additive: 'аддитивное',
    normal: 'обычное',
    subtractive: 'субтрактивное'
  },
  overlayBlending: {
    title: 'Смешивание наложения карты',
    description: 'Смешивать слои с базовой картой, чтобы было видно и то, и другое.',
    screen: 'темная базовая карта',
    normal: 'обычное',
    darken: 'светлая базовая карта'
  },
  columns: {
    title: 'Столбцы',
    lat: 'lat',
    lng: 'lon',
    altitude: 'высота',
    alt: 'высота',
    id: 'id',
    timestamp: 'время',
    icon: 'значок',
    geojson: 'geojson',
    geoarrow: 'geoarrow',
    geoarrow0: 'geoarrow источник',
    geoarrow1: 'geoarrow назначение',
    token: 'token',
    sortBy: 'сортировать по',
    neighbors: 'соседи',
    arc: {
      lat0: 'lat источника или hex id',
      lng0: 'lng источника или hex id',
      lat1: 'lat цели или hex id',
      lng1: 'lng цели или hex id'
    },
    line: {
      alt0: 'высота источника',
      alt1: 'высота цели'
    },
    grid: {
      worldUnitSize: 'Размер сетки (км)'
    },
    hexagon: {
      worldUnitSize: 'Радиус шестиугольника (км)'
    },
    hex_id: 'hex id',
    flow: {
      source: {
        lat: 'lat источника',
        lng: 'lng источника',
        name: 'имя источника',
        h3: 'H3 источника'
      },
      target: {
        lat: 'lat цели',
        lng: 'lng цели',
        name: 'имя цели',
        h3: 'H3 цели'
      },
      count: 'количество'
    }
  },
  color: {
    customPalette: 'Пользовательская палитра',
    steps: 'шаги',
    type: 'тип',
    colorBlindSafe: 'Для дальтоников',
    reversed: 'обратная',
    disableStepReason:
      'Невозможно изменить количество шагов при пользовательских границах цветов, используйте пользовательскую палитру для редактирования шагов',
    preset: 'Предустановленные цвета',
    picker: 'Выбор цвета'
  },
  scale: {
    colorScale: 'Цветовая шкала',
    sizeScale: 'Масштаб размера',
    strokeScale: 'Масштаб обводки',
    strokeColorScale: 'Шкала цвета обводки',
    scale: 'Масштаб'
  },
  fileUploader: {
    message: 'Перетащите сюда ваши файлы',
    chromeMessage:
      '*Файлы обрабатываются в браузере. Большие файлы могут исчерпать память; для очень больших наборов данных используйте тайлы (tileset).',
    disclaimer:
      '*kepler.gl - это клиентское приложение без серверной части. Данные живут только на вашем компьютере. ' +
      'Никакая информация или данные карты не отправляются ни на один сервер.',
    configUploadMessage:
      'Загрузите поддерживаемый файл или сохраненную карту **Json**. Подробнее о [**поддерживаемых форматах файлов**]',
    browseFiles: 'выберите файлы',
    uploading: 'Загрузка',
    downloading: 'Скачивание',
    fileNotSupported: 'Файл {errorFiles} не поддерживается.',
    or: 'или',
    dropMessage: 'Перетащите сюда ваши файлы, {browse} или',
    urlPlaceholder: 'Введите URL набора данных',
    fetch: 'Загрузить',
    format: 'Формат',
    formatAuto: 'Авто',
    cors: 'URL должен разрешать [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS).'
  },
  tilesetSetup: {
    header: 'Настройка векторных тайлов',
    rasterTileHeader: 'Настройка растровых тайлов',
    addTilesetText: 'Добавить набор тайлов'
  },
  geocoder: {
    title: 'Введите адрес или координаты, например 37.79, -122.40'
  },
  fieldSelector: {
    clearAll: 'Очистить все',
    formatting: 'Форматирование'
  },
  compare: {
    modeLabel: 'Режим сравнения',
    typeLabel: 'Тип сравнения',
    types: {
      absolute: 'Абсолютный',
      relative: 'Относительный'
    }
  },
  mapPopover: {
    primary: 'Основной'
  },
  density: 'плотность',
  'Bug Report': 'Сообщить об ошибке',
  'User Guide': 'Руководство пользователя',
  Save: 'Сохранить',
  Share: 'Поделиться',
  flow: {
    tooltip: {
      location: {
        name: 'Название',
        incomingCount: 'Входящие',
        outgoingCount: 'Исходящие',
        internalCount: 'Внутренние'
      },
      flow: {
        sourceName: 'Пункт отправления',
        targetName: 'Пункт назначения',
        count: 'Количество'
      }
    }
  },
  mapLegend: {
    layers: {
      line: {
        singleColor: {
          sourceColor: 'Источник',
          targetColor: 'Цель'
        }
      },
      arc: {
        singleColor: {
          sourceColor: 'Источник',
          targetColor: 'Цель'
        }
      },
      default: {
        singleColor: {
          color: 'Цвет заливки',
          strokeColor: 'Контур'
        }
      }
    }
  }
};
