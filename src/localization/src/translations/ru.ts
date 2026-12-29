// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    model: 'модель',
    intensity: 'интенсивность',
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
    fillPattern: 'узор',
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
    showBrush: 'Показать кисть',
    brushArcLineEndpoints: 'Концы дуг и линий',
    brushEndpoints: {source_target: 'Оба', source: 'Начало', target: 'Конец'},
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
    background: 'Фон',
    atmosphere: 'Атмосфера',
    hugeHalo: 'Большое свечение',
    hugeHaloRadius: 'Радиус свечения',
    hugeHaloOpacity: 'Непрозрачность свечения',
    basemap: 'Базовая карта',
    adminBorders: 'Административные границы',
    terminator: 'День/ночь',
    sunAzimuth: 'Азимут солнца',
    surface: 'Поверхность глобуса',
    stars: 'Звёзды'
  },
  panel: {
    text: {
      label: 'Подписи',
      labelWithId: 'Подпись {labelId}',
      fontSize: 'Размер шрифта',
      angleField: 'Поле поворота (градусы)',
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
    showTilesetBounds: 'Показать границы набора тайлов',
    tilesetExtent: 'Охват набора тайлов',
    debug: 'Отладка',
    tilesetBoundsDescription:
      'Только охват из метаданных. Внутри этих границ или на некоторых уровнях масштаба тайлы могут быть пустыми; фильтры не меняют этот контур.',
    pmtilesBoundsDescription:
      'Серый: границы из метаданных. Синий: покрытие проиндексированных тайлов, которое бледнеет при приближении. Покрытие может быть неполным; содержимое тайлов не проверяется.',
    tilesetZoomRange: 'Уровни масштаба в архиве: {min}–{max}',
    tilesetBoundsUnavailable: 'В метаданных этого набора тайлов нет границ.',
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
    polygonOutlineElevationOffsetHint:
      'Контуры многоугольников скрыты, пока задано смещение высоты.',
    polygonOutlineHeightHint:
      'Контуры многоугольников скрыты, пока включена высота. Чтобы обвести выдавленные многоугольники, используйте «Показать каркас».',
    basic: 'Базовый',
    tooltipFields: 'Поля подсказки',
    customTooltipFields: 'Использовать отдельные поля для слоя',
    trailLength: 'Длина следа',
    trailLengthDescription: 'Количество секунд для полного затухания пути',
    newLayer: 'новый слой',
    elevationByDescription: 'При выключении высота основана на количестве точек',
    colorByDescription: 'При выключении цвет основан на количестве точек',
    aggregateBy: 'Агрегировать {field} по',
    '3DModel': '3D-модель',
    '3DModelURL': 'URL своей 3D-модели',
    '3DModelURLDescription': 'URL файла .glb или .glTF с 3D-моделью.',
    '3DModelSourceModel': 'Модель',
    '3DModelSourceUrl': 'URL',
    '3DModelSourceFile': 'Локальный файл',
    '3DModelFile': 'Выбрать файл',
    '3DModelOptions': 'Настройки 3D-модели',
    '3DModelByValueDescription':
      'Каждое значение использует модель, которую оно называет (модель из галереи или URL http(s)), или назначенную ниже. Остальные значения используют модель выше.',
    '3DModelByValueLimit':
      'Поле запрашивает моделей: {count}. Показаны самые частые ({limit}); остальные точки используют модель выше.',
    '3DModelByValueAdd': 'Добавить модель',
    '3DModelByValueRemove': 'Удалить модель',
    '3DModelByValueScale': 'Множитель размера модели',
    service: 'Сервис',
    layer: 'Слой',
    appearance: 'Внешний вид',
    apiKey: 'Токен доступа',
    apiKeyPlaceholder: 'Введите новый токен доступа',
    apiKeyHint:
      'Текущий токен скрыт. Введите новый токен и нажмите Enter, чтобы перезагрузить слой.',
    tile3dTokenError:
      'Не удалось загрузить 3D-тайлы. Возможно, токен доступа отсутствует, недействителен или истёк. Обновите его в настройках слоя.',
    tile3dTokenErrorField:
      'Не удалось загрузить 3D-тайлы. Возможно, токен доступа отсутствует, недействителен или истёк. Введите новый токен доступа ниже.',
    tile3dLoadError:
      'Не удалось загрузить 3D-тайлы. Проверьте URL набора тайлов и повторите попытку.',
    bounds: 'Границы',
    variable: 'Переменная',
    dimensions: 'Измерения',
    imageSource: 'Источник изображения',
    alignment: 'Выравнивание',
    placement: 'Размещение',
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
      donut: 'Кольцевая диаграмма',
      icon: 'значки',
      heatmap: 'тепловая карта',
      contour: 'изолинии',
      voronoi: 'Мозаика Вороного',
      hexagon: 'шестиугольник',
      hexagonid: 'H3',
      trip: 'пути',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'поле потоков',
      emitter: 'источник частиц',
      '3d': '3D',
      flow: 'поток',
      vectortile: 'векторный тайл',
      rastertile: 'растровый тайл',
      wms: 'WMS',
      arcgisimage: 'Изображение ArcGIS',
      tile3d: '3D-тайл',
      bitmap: 'растровое изображение',
      zarr: 'Zarr'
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
    dashedLines: 'Пунктирная обводка',
    dashLength: 'Длина штрихов пунктира',
    dashLengthDescription: 'Длина каждого штриха пунктира относительно половины ширины обводки.',
    gapLength: 'Длина промежутков',
    gapLengthDescription:
      'Расстояние между штрихами пунктира относительно половины ширины обводки.',
    fillPattern: 'Узор заливки',
    fillPatternSpacing: 'Шаг узора',
    fillPatternSpacingDescription: 'Расстояние между линиями или точками узора в пикселях.',
    fillPatternThickness: 'Толщина узора',
    fillPatternThicknessDescription: 'Ширина линий или диаметр точек узора в пикселях.',
    fillPatternAngle: 'Поворот узора',
    fillPatternBackground: 'Заливка под узором',
    fillPatternRange: 'Узоры',
    modelRange: 'Модели',
    fillPatternOtherValues: 'Другие значения',
    fillPatternAdd: 'Добавить узор',
    fillPatternRemove: 'Удалить узор',
    fillPatternTypes: {
      solid: 'Сплошная',
      diagonal: 'Диагональные линии (/)',
      backDiagonal: 'Диагональные линии (\\)',
      crossHatch: 'Перекрёстная штриховка',
      horizontal: 'Горизонтальные линии',
      vertical: 'Вертикальные линии',
      grid: 'Сетка',
      dots: 'Точки'
    },
    donut: {
      composition: 'Состав',
      description:
        'Выберите от 1 до 6 неотрицательных числовых полей, представляющих сопоставимые части целого. Одно поле заполняет кольцо своим цветом; несколько полей показывают доли от их суммы. Пропущенные значения считаются нулём. Недопустимые значения игнорируются, а их количество указывается в подсказке. Диаграммы с нулевой суммой скрываются.',
      addField: 'Добавить числовое поле',
      missingFields:
        'Выбранное поле отсутствует или больше не является числовым. Выберите другое поле.',
      color: 'Цвет для {field}',
      label: 'Подпись для {field}',
      remove: 'Удалить {field}',
      showTotal: 'Показать сумму в центре',
      total: 'Сумма выбранных полей',
      pointCount: 'Точки',
      cluster: 'Кластер',
      aggregationDescription:
        'Объединять близкие точки при отдалении. Выбранные поля суммируются до расчёта долей. Фильтры применяются до группировки. Пропущенные значения считаются нулём. Недопустимые значения игнорируются в каждом поле, а их количество указывается в подсказке. Группы с нулевой суммой скрываются.',
      empty: 'Сумма равна нулю; состав показать нельзя.',
      missing: 'Выбранное поле недоступно; доли и сумму рассчитать нельзя.',
      ignoredValues:
        '{count, plural, one {Проигнорировано # недопустимое значение.} few {Проигнорировано # недопустимых значения.} many {Проигнорировано # недопустимых значений.} other {Проигнорировано # недопустимого значения.}}',
      invalid:
        'Значения выходят за пределы поддерживаемого числового диапазона; доли и сумма недоступны.'
    },
    voronoi: {
      bounds: 'Границы ячеек',
      boundsPadding: 'Отступ границ (%)',
      boundsPaddingDescription:
        'Расширяет границы набора данных с каждой стороны. Ячейки показывают ближайшие точки в проекции карты, а не зоны доступности по времени в пути.'
    },
    angle: 'Угол',
    strokeWidth: 'Ширина обводки (в пикселях)',
    strokeWidthRange: 'Диапазон ширины обводки',
    radius: 'Радиус',
    enterCustomValue: 'Ввести своё значение',
    useSlider: 'Использовать ползунок',
    sliderAction: '{action}: {setting}',
    fixedRadius: 'Фиксированный радиус в метрах',
    fixedRadiusDescription:
      'Преобразовать радиус в абсолютный радиус в метрах, например 5 — это 5 метров',
    radiusRange: 'Диапазон радиуса',
    clusterRadius: 'Радиус кластера в пикселях',
    clusterRadiusInMeters: 'Использовать метры',
    clusterRadiusInMetersDescription:
      'Группировать точки по расстоянию на местности независимо от масштаба. Значения радиуса в пикселях и метрах сохраняются отдельно.',
    clusterRadiusMeters: 'Радиус кластера в метрах',
    radiusRangePixels: 'Диапазон радиуса в пикселях',
    minClusterSize: 'Мин. точек в кластере',
    minClusterSizeDescription:
      'Скрывать кластеры, в которых меньше точек, например 2 убирает кластеры из одной точки',
    billboard: 'Режим билборда',
    billboardDescription: 'Ориентировать геометрию на камеру',
    fadeTrail: 'Затухающий след',
    useShortestPath: 'Использовать кратчайший путь',
    useShortestPathDescription:
      'Использовать меньшую разницу долгот между соседними точками поездки.',
    opacity: 'Непрозрачность',
    imageUrl: 'URL изображения',
    showBounds: 'Показать границы',
    editBounds: 'Переместить / изменить размер изображения',
    alignMode: 'Выровнять по карте',
    bitmapRotation: 'Поворот',
    editWarp: 'Изменить сетку деформации',
    bitmapWarpHelp:
      'Перетащите точку сетки, чтобы совместить её с ориентиром. Перетащите синий маркер над сеткой, чтобы повернуть изображение.',
    refineBitmapGrid: 'Уточнить до 5 × 5',
    resetBitmapGrid: 'Сбросить деформацию',
    bitmapEditMode: 'Редактировать на карте',
    bitmapEditOff: 'Выкл.',
    bitmapEditMove: 'Переместить',
    bitmapEditAlign: 'Выровнять',
    bitmapEditWarp: 'Деформировать',
    bitmapMoveHelp:
      'Перетащите жёлтый угол, чтобы изменить размер изображения, или центральный маркер, чтобы переместить его.',
    bitmapFitToView: 'Вписать в вид',
    bitmapFitToHalfView: 'Вписать в половину вида',
    boundsWest: 'Запад',
    boundsSouth: 'Юг',
    boundsEast: 'Восток',
    boundsNorth: 'Север',
    pointSize: 'Размер точки',
    point: {
      drawOrder: 'Порядок отрисовки',
      drawOrderField: 'Большие значения сверху',
      visual: 'Вид',
      glow: 'Свечение',
      glowExtent: 'Размер',
      glowExtentDescription: 'Радиус свечения относительно радиуса точки.',
      glowStrength: 'Сила',
      pulseRipple: 'Пульсация / волны',
      pulseMode: 'Эффект',
      pulse: 'Пульсация',
      ripple: 'Волны',
      pulseSpeed: 'Скорость (циклов/с)',
      pulseTrigger: 'Запуск',
      continuous: 'Непрерывно',
      event: 'В момент события',
      pulseTimeField: 'Время события',
      fillOpacityField: 'Непрозрачность на основе',
      fillOpacityScale: 'Шкала непрозрачности',
      fillOpacityLinear: 'Линейная',
      fillOpacityRaw: 'Исходные значения (0–1)',
      fillOpacityRange: 'Диапазон непрозрачности (%)',
      pulseDuration: 'Длительность (секунды временной шкалы)',
      pulseFilterMissing:
        'Чтобы воспроизвести этот эффект, добавьте включённый фильтр с анимацией временной шкалы по тому же столбцу времени.',
      pulseExpansion: 'Расширение',
      pulseExpansionDescription: 'Максимальный радиус относительно радиуса точки.'
    },
    coverage: 'Покрытие',
    outline: 'Контур',
    colorRange: 'Цветовой диапазон',
    zarrRescale: 'Диапазон значений',
    zarrVariable: 'Переменная',
    zarrAxis: 'Ось временной шкалы',
    zarrFrame: 'Кадр временной шкалы',
    zarrDimensionIndexes: 'Измерения',
    stroke: 'Обводка',
    strokeColor: 'Цвет обводки',
    strokeColorRange: 'Цветовой диапазон обводки',
    targetColor: 'Цвет цели',
    sourceOpacity: 'Непрозрачность источника',
    targetOpacity: 'Непрозрачность цели',
    targetArrow: 'Стрелка у цели',
    targetArrowDescription: 'Рисовать стрелку на конце каждой дуги или линии',
    targetArrowShape: 'Форма стрелки',
    targetArrowSize: 'Размер стрелки',
    colorAggregation: 'Агрегация цвета',
    heightAggregation: 'Агрегация высоты',
    weightAggregation: 'Агрегация веса',
    heatmap: {
      surface: '3D-поверхность',
      surfaceHeight: 'Максимальная высота (м)',
      surfaceHeightDescription:
        'Максимальная высота поверхности в метрах, не зависит от интенсивности. Наклоните карту, чтобы увидеть поверхность. Высота показывает плотность, а не рельеф местности.',
      surfaceLighting: 'Затенение поверхности',
      surfaceContours: 'Изолинии поверхности',
      surfaceContourStep: 'Шаг изолиний',
      surfaceContourStepDescription:
        'Интервал плотности между изолиниями. Чем меньше значение, тем больше линий.'
    },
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
    zeroCountHeight: 'Отсчитывать высоту по количеству от нуля',
    zeroCountHeightDescription: 'Сделать высоту шестиугольников пропорциональной количеству точек.',
    invertHeight: 'Инвертировать высоту',
    invertHeightDescription: 'Сопоставить наименьшим значениям наибольшую высоту',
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
    contour: {
      surface: 'Поверхность',
      enable3d: '3D-поверхность',
      enable3dDescription:
        'Наложить имеющиеся заливки и контуры изолиний на сглаженную поверхность.',
      elevationScale: 'Множитель возвышения',
      elevationScaleDescription:
        'При 1× перепад сглаженного рельефа от минимума до максимума составляет 10% от наибольшего размера сетки. Пороги остаются в исходных единицах данных.',
      levelsGroup: 'Уровни изолиний',
      fillGroup: 'Заливка',
      colorByLevel: 'Цвет по уровню',
      customOutlineColor: 'Свой цвет контура',
      weightDescription:
        'Усреднять числовой столбец в каждой ячейке. Оставьте пустым, чтобы показать плотность точек (количество точек в ячейке).',
      gridResolution: 'Разрешение сетки',
      gridResolutionDescription:
        'Максимальное число ячеек вдоль более длинной географической оси. Размер ячеек подстраивается под границы данных; короткая ось масштабируется пропорционально.',
      smoothing: 'Сглаживание',
      smoothingDescription: 'Сглаживание по Гауссу в ячейках сетки. Пустые ячейки считаются нулём.',
      levels: 'Количество уровней',
      below: 'Заливка ниже каждого уровня',
      customRange: 'Свой диапазон уровней',
      noValueRange:
        'Чтобы использовать ползунок диапазона, выбранный вес или количество точек должны иметь ненулевой конечный диапазон.',
      minimum: 'Минимальный уровень',
      maximum: 'Максимальный уровень',
      fillOpacity: 'Непрозрачность',
      thickness: 'Ширина контура'
    },
    emitter: {
      emission: 'Выброс',
      wind: 'Ветер',
      effect: 'Эффект',
      effects: {
        volcano: 'Вулкан',
        wildfire: 'Лесной пожар',
        stack: 'Заводская труба',
        geyser: 'Гейзер',
        fountain: 'Фонтан',
        waterfall: 'Водопад',
        rain: 'Дождевое облако',
        thunderstorm: 'Гроза',
        lightning: 'Молния',
        aurora: 'Полярное сияние',
        tornado: 'Торнадо',
        dustStorm: 'Пыльная буря'
      },
      ash: 'Пепел',
      smoke: 'Дым',
      steam: 'Пар',
      mist: 'Водяная пыль',
      cloud: 'Облако',
      rain: 'Дождь',
      lava: 'Лава',
      flames: 'Пламя',
      water: 'Вода',
      lightning: 'Молния',
      lights: 'Сияние',
      funnel: 'Воронка',
      debris: 'Обломки',
      dust: 'Пыль',
      emissionHeight: 'Высота (м)',
      emissionHeightRange: 'Диапазон высоты (м)',
      intensity: 'Интенсивность',
      intensityRange: 'Диапазон интенсивности',
      width: 'Ширина (м)',
      facing: 'Ориентация',
      facingDescription: 'Куда обращена передняя сторона, в градусах по часовой стрелке от севера.',
      widthColumn: 'Столбец ширины (м)',
      diameter: 'Диаметр (м)',
      diameterColumn: 'Столбец диаметра (м)',
      facingColumn: 'Столбец ориентации (градусы)',
      columnDescription:
        'Значения используются без изменений. Для строк без значения берётся настройка выше.',
      windDirection: 'Направление (откуда)',
      windDirectionDescription: 'Градусы по часовой стрелке от севера. 270 — западный ветер.',
      windStrength: 'Сила',
      windStrengthDescription: 'Насколько сносит шлейф, в долях его высоты.',
      particlesPerEmitter: 'Частиц на источник'
    },
    flowField: {
      streamlines: 'Линии тока',
      showTrails: 'Показать следы',
      animation: 'Анимация',
      field: 'Поле',
      colorGroupDescription:
        'Единый цвет слоя или палитра скоростей, если включён параметр «Цвет по скорости».',
      linesPerScreen: 'Линий на экран',
      linesPerScreenDescription:
        'Целевое число линий тока в текущем виде. Чем больше, тем плотнее.',
      zoomResponse: 'Реакция на масштаб',
      zoomResponseDescription:
        '0 — число линий на экране не меняется при масштабировании. 1 — сохраняется географическое расстояние (при приближении линии редеют). Промежуточные значения сочетают оба варианта.',
      strokeWidth: 'Ширина обводки',
      strokeWidthDescription: 'Ширина каждой линии тока в пикселях.',
      colorBySpeed: 'Цвет по скорости',
      colorBySpeedDescription:
        'Окрашивать линии тока по скорости с помощью палитры. Если выключено, используется единый цвет слоя.',
      opacityDescription: 'Прозрачность линий тока.',
      trailLength: 'Длина следа',
      trailLengthDescription: 'Видимая длина следа в процентах от цикла анимации.',
      cycle: 'Цикл',
      cycleDescription: 'Длительность одного полного цикла анимации в секундах.',
      lineLifetime: 'Время жизни линии',
      lineLifetimeDescription: 'Как долго виден каждый след, в долях цикла (1 = весь цикл).',
      seamlessLoop: 'Бесшовный цикл',
      seamlessLoopDescription: 'Повторять следы, чтобы они не исчезали резко в конце цикла.',
      smoothing: 'Сглаживание',
      smoothingDescription:
        'Размывать u/v по этому числу соседних ячеек. 0 — используются исходные значения, пустые ячейки не заполняются.',
      gridResolution: 'Разрешение сетки',
      gridResolutionDescription:
        'Целевое число ячеек вдоль более длинной географической оси поля. Меньше — грубее и быстрее; больше — подробнее.',
      elevationMultiplier: 'Множитель возвышения',
      elevationMultiplierDescription:
        'Масштабировать высоту пути из столбца высоты/возвышения. 1 — реальные метры; большие значения усиливают рельеф в 3D.',
      customElevation: 'своё возвышение',
      debugGrid: 'Отладочная сетка',
      debugGridDescription:
        'Рисовать сетку потока и выделять ячейки с данными. Полезно, если линии тока редкие или отсутствуют.'
    },
    showNeighborOnHover: 'Выделять соседей при наведении',
    showHighlightColor: 'Показать цвет выделения',
    darkModeEnabled: 'Темная базовая карта',
    transparentBackground: 'Прозрачный фон',
    scenegraphColorEnabled: 'Применить цвет',
    scenegraphUseTrailColor: 'Использовать цвет следа',
    adjustRoll: 'Настроить крен',
    adjustPitch: 'Настроить тангаж',
    adjustYaw: 'Настроить рыскание',
    adjustSize: 'Шкала размеров',
    adjustSizeDescription:
      'Размер умножается на 2^x, где x — значение ползунка. Ноль означает отсутствие масштабирования.',
    invertRoll: 'Инвертировать крен',
    invertPitch: 'Инвертировать тангаж',
    invertYaw: 'Инвертировать рыскание',
    fixedRoll: 'Крен на основе',
    fixedPitch: 'Тангаж на основе',
    fixedYaw: 'Рыскание на основе',
    fixedRollDescription:
      'Выберите столбец со значениями крена. Ноль — горизонтальное положение. Положительные значения — крен вправо.',
    fixedPitchDescription:
      'Выберите столбец со значениями тангажа. Ноль — горизонтальное положение. Положительные значения — нос вверх.',
    fixedYawDescription:
      'Выберите столбец со значениями рыскания. Ноль — север. Положительные значения — по часовой стрелке от севера.'
  },
  layerManager: {
    addData: 'Добавить данные',
    addLayer: 'Добавить слой',
    layerBlending: 'Смешивание слоев',
    overlayBlending: 'Смешивание наложения',
    globeUnsupported: 'Слой «{layerType}» не поддерживается в режиме глобуса'
  },
  mapManager: {
    mapStyle: 'Стиль карты',
    addMapStyle: 'Добавить стиль карты',
    '3dBuildingColor': 'Цвет 3D-зданий',
    backgroundColor: 'Цвет фона',
    globeLayers: 'Слои глобуса'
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
    mapPane: 'Панель карты',
    pane: {both: 'Обе', left: 'Левая', right: 'Правая'},
    type: 'Тип',
    lineWidth: 'Толщина линии',
    color: 'Цвет',
    textColor: 'Цвет текста',
    customText: 'Свой текст',
    distance: 'Расстояние',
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
    filterOut: 'Исключить',
    filterOutHelp: 'Справка об исключении',
    filterOutHint: 'Скрыть строки, соответствующие этому фильтру, и оставить остальные.',
    timezone: 'Часовой пояс',
    selectTimezone: 'Выберите часовой пояс отображения',
    timeFormat: 'Формат времени',
    groupBy: 'Группировать по',
    groupByField: 'Группировать по полю',
    maxGroups: 'Макс. количество групп',
    groupOthers: 'Объединить остальные',
    seriesColors: 'Цвета',
    allGroups: 'Все'
  },
  datasetTitle: {
    showDataTable: 'Показать таблицу данных',
    moreSettings: 'Другие настройки',
    removeDataset: 'Удалить набор данных',
    rename: 'Переименовать',
    renameDataset: 'Переименовать набор данных',
    refreshDataset: 'Обновить набор данных',
    refreshFailed: 'Не удалось обновить',
    missingLocalPMTiles:
      'Локальный файл PMTiles отсутствует. Чтобы показать этот набор данных, загрузите исходный файл с тем же именем через «Добавить данные → Загрузить файлы».',
    refreshSettings: 'Настройки обновления',
    refreshOff: 'Выкл.',
    refresh10s: '10 с',
    refresh15s: '15 с',
    refresh1m: '1 мин',
    refresh5m: '5 мин',
    refresh15m: '15 мин',
    refreshCustom: 'Свой'
  },
  datasetOps: {
    replace: 'Заменить',
    groupBy: 'Группировать по',
    groupByHelp:
      'Создайте группы, чтобы объединить данные по выбранному полю. Результат будет добавлен как новый набор данных.',
    groupByField: 'Группировать по полю',
    groupByFieldHelp: 'Выберите поле для создания групп.',
    aggregations: 'Агрегации',
    aggregationRules: 'Правила агрегации',
    aggregationRulesHelp: 'Задайте правила агрегации для объединения данных в каждом столбце.',
    join: 'Соединение',
    joinHelp:
      'Объедините строки двух наборов данных по общему полю. Результат будет добавлен как новый набор данных.',
    spatialJoin: 'Пространственное соединение',
    spatialJoinHelp:
      'Добавляет столбцы одного набора данных к другому на основе их пространственного отношения. Чтобы выполнить пространственное соединение, выберите геостолбцы в обоих наборах данных и тип операции. Результатом будет новый объединённый набор данных.',
    columnsToInclude: 'Включаемые столбцы',
    columnsToIncludeHelp:
      'Выберите и измените столбцы, которые войдут в объединённый набор данных.',
    selectAll: 'Выбрать все',
    unselectAll: 'Снять выбор',
    resultName: 'Название результата',
    back: 'Назад',
    run: 'Выполнить',
    cancel: 'Отменить',
    leftKey: 'Левый ключ',
    rightKey: 'Правый ключ',
    leftDataset: 'Левый',
    leftDatasetHelp: 'Выберите левый набор данных для соединения',
    leftFieldHelp: 'Выберите общее поле левого набора данных',
    rightDataset: 'Правый',
    rightDatasetHelp: 'Выберите правый набор данных для соединения',
    rightFieldHelp: 'Выберите общее поле правого набора данных',
    joinTypeLabel: 'Тип соединения',
    targetDataset: 'Целевой набор данных',
    targetDatasetHelp:
      'Выберите набор данных, в котором останется по одной итоговой строке на объект. Подходящие объекты присоединяемого набора данных агрегируются в эту строку.',
    joinDataset: 'Присоединяемый набор данных',
    joinDatasetHelp:
      'Выберите набор данных, который будет присоединён к целевому на основе пространственного отношения.',
    joinOperation: 'Операция соединения',
    joinOperationHelp:
      'Пересекает: есть любое общее пространство. Внутри: целевой объект полностью внутри присоединяемого. Совпадает: объекты занимают одно и то же пространство. Проходит через: часть внутренних точек общая, но не все. Перекрывает: есть общее пространство, но ни один объект не содержит другой. Касается: общая граница, но не внутренние области.',
    geometryColumn: 'Столбец геометрии',
    leftGeometry: 'Левая геометрия',
    rightGeometry: 'Правая геометрия',
    predicate: 'Пространственное отношение',
    predicateOption: {
      intersects: 'Пересекает',
      equals: 'Совпадает',
      crosses: 'Проходит через',
      overlaps: 'Перекрывает',
      within: 'Внутри',
      touches: 'Касается'
    },
    predicateHelp: {
      intersects: 'Верно, если у геометрий есть общая внутренняя область или граница.',
      equals: 'Верно, если геометрии занимают одно и то же пространство.',
      crosses:
        'Верно, если у геометрий есть общая внутренняя область, но ни одна не содержит другую; обычно это линия, пересекающая многоугольник или другую линию.',
      overlaps:
        'Верно, если у геометрий есть общая внутренняя область и одинаковая размерность и ни одна не содержит другую.',
      within: 'Верно, если целевая геометрия полностью находится внутри присоединяемой.',
      touches: 'Верно, если у геометрий общая граница, но нет общих внутренних областей.'
    },
    joinType: {
      left: 'Левое',
      inner: 'Внутреннее',
      full: 'Полное',
      leftHelp: 'Левое соединение: возвращает все строки левого набора и совпавшие строки правого.',
      innerHelp:
        'Внутреннее соединение: возвращает строки, значения которых совпадают в обоих наборах.',
      fullHelp:
        'Полное соединение: возвращает все строки, если есть совпадение в левом или правом наборе.'
    },
    aggregation: {
      count: 'Количество',
      sum: 'Сумма',
      average: 'Среднее',
      maximum: 'Макс.',
      minimum: 'Мин.',
      median: 'Медиана',
      countUnique: 'Уникальные',
      merge: 'Объединение'
    },
    suitability: 'Анализ пригодности',
    suitabilityHelp:
      'Ранжируйте строки по взвешенной комбинации числовых столбцов. Результат добавляется как новый набор данных со столбцом оценки. Новый слой по возможности окрашивается по этому столбцу.',
    suitabilityWeights: 'Поля и веса',
    suitabilityWeightsHelp:
      'Выберите числовые столбцы, влияющие на оценку, и значимость каждого из них. Если в любом выбранном столбце нет значения, оценка строки остаётся пустой.',
    suitabilityStandardization: 'Параметры оценки',
    suitabilityStandardizationHelp:
      'Стандартизация приводит столбцы с разными шкалами к сопоставимому виду перед их объединением.',
    weightStandardization: 'Стандартизация весов',
    dataStandardization: 'Стандартизация данных',
    scoreColumn: 'Столбец оценки',
    weightStandardizationOption: {raw: 'Исходные значения', normalize: 'Нормализация'},
    dataStandardizationOption: {raw: 'Исходные значения', range: 'Диапазон', zScore: 'Z-оценка'}
  },
  datasetInfo: {
    rowCount: 'Строк: {rowCount}',
    vectorTile: 'Векторный тайл',
    rasterTile: 'Растровый тайл',
    wmsTile: 'WMS тайл',
    arcgisImage: 'Изображение ArcGIS',
    tile3d: '3D-тайл',
    bitmap: 'Растровое изображение',
    zarr: 'Zarr',
    remoteFile: 'Строк: {rowCount} (удалённый)',
    refreshInterval: 'Обновление',
    refreshCustomSeconds: 'Секунды',
    refreshing: 'Обновление…',
    refreshingPercent: 'Обновление {percent}%'
  },
  tooltip: {
    hideLayer: 'скрыть слой',
    showLayer: 'показать слой',
    layerHiddenByGroup: 'Сначала покажите группу слоев',
    hideFeature: 'Скрыть объект',
    showFeature: 'Показать объект',
    hide: 'скрыть',
    show: 'показать',
    removeLayer: 'Удалить слой',
    duplicateLayer: 'Дублировать слой',
    layerSettings: 'Настройки слоя',
    moreOptions: 'Другие параметры',
    createLayerGroup: 'Создать группу слоев',
    removeLayerGroup: 'Удалить группу',
    removeLayerGroupNamed: 'Удалить группу {name}',
    toggleLayerGroupVisibility: 'Показать или скрыть группу',
    showLayerGroupNamed: 'Показать группу {name}',
    toggleLayerGroupContent: 'Развернуть или свернуть группу',
    layerGroupContentNamed: 'Показать слои в группе {name}',
    interactionSettings: 'Настройки взаимодействия',
    closePanel: 'Закрыть текущую панель',
    floatingFilter: 'Показать или скрыть плавающий фильтр',
    switchToDualView: 'Перейти в режим двойной карты',
    selectSplitMode: 'Выбрать режим отображения карты',
    singleView: 'Одна',
    dualView: 'Двойная',
    swipeView: 'Сравнение',
    showLegend: 'Показать легенду',
    showMapInfo: 'Показать сведения о карте',
    hideMapInfo: 'Свернуть сведения о карте',
    disable3DMap: 'Отключить 3D-карту',
    globeMap: 'Карта-глобус',
    disableGlobeMap: 'Отключить карту-глобус',
    viewMode: 'Режим просмотра',
    top: 'Вид сверху',
    DrawOnMap: 'Рисовать на карте',
    copyAllSketches: 'Скопировать все наброски в буфер обмена как GeoJSON',
    convertToLayer: 'Преобразовать наброски в слой GeoJSON и очистить рисунок',
    selectLocale: 'Выберите язык',
    switchToLightTheme: 'Переключить на светлую тему',
    switchToDarkTheme: 'Переключить на тёмную тему',
    switchToSpaceTheme: 'Переключить на космическую тему',
    enterFullscreen: 'Во весь экран',
    exitFullscreen: 'Выйти из полноэкранного режима',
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
    movingWindow: 'Скользящее окно',
    cumulativeWindow: 'Накопительное',
    singleInterval: 'Один интервал',
    loopPlayback: 'Зациклить воспроизведение',
    previousInterval: 'Предыдущий интервал',
    nextInterval: 'Следующий интервал',
    speed: 'скорость',
    play: 'воспроизвести',
    pause: 'пауза',
    reset: 'сбросить',
    export: 'экспорт',
    videoExport: 'Экспорт видео',
    settings: 'Настройки',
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
    chartSettings: 'Настройки графика',
    removeChart: 'Удалить график',
    pinChart: 'Закрепить график',
    unpinChart: 'Открепить график',
    showChartCaption: 'Показать подпись',
    hideChartCaption: 'Скрыть подпись',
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
    bandMeans: 'Средние по каналам',
    bandMeansOfLayer: 'Средние по каналам: {layerName}',
    bandMeansCoverage:
      'Среднее по загруженным пикселям внутри рисунка (пикселей: {count, number}).',
    noBandMeans: 'Внутри рисунка нет загруженных пикселей растра.',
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
  chartPanel: {
    add: 'Добавить',
    addChart: 'Добавить график',
    selectType: 'Выберите тип графика',
    empty: 'Добавьте график, чтобы обобщить текущие данные карты.',
    dataset: 'Набор данных',
    layer: 'Слой',
    field: 'Поле',
    xAxis: 'Ось X',
    yAxis: 'Ось Y',
    value: 'Значение',
    idField: 'Поле ID объекта',
    aggregation: 'Агрегация',
    period: 'Период',
    color: 'Цвет',
    colorBy: 'Цвет по',
    colors: 'Цвета',
    options: 'Параметры',
    pinned: 'Закреплён',
    formatTicks: 'Формат делений',
    applyFilters: 'Применять фильтры карты',
    crossFilter: 'Фильтровать карту по графику',
    configure: 'Настроить'
  },
  exportVideoModal: {
    animation: 'Анимация',
    settings: 'Настройки'
  },

  modal: {
    title: {
      deleteDataset: 'Удалить набор данных',
      addDataToMap: 'Добавить данные на карту',
      replaceDataset: 'Заменить набор данных',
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
      defaultConfirm: 'Подтвердить',
      replace: 'Заменить'
    },
    exportFileName: {
      title: 'Имя файла',
      subtitle: 'Тип файла добавляется автоматически.',
      placeholder: 'kepler.gl'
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
      customWidth: 'Ширина (пикс.)',
      customHeight: 'Высота (пикс.)',
      applyDimensions: 'Обновить предпросмотр',
      customResolutionLimits:
        'Введите целое число пикселей: от 1 до {edge, number} по каждой стороне и не более {pixels, number} всего.',
      customDimensionMin: 'Введите не менее 1 пикселя.',
      customDimensionMax: 'Введите не более {edge, number} пикс.',
      customDimensionInteger: 'Введите целое число пикселей.',
      customDimensionArea:
        'Уменьшите ширину или высоту, чтобы общее число пикселей не превышало {pixels, number}.',
      optionsTitle: 'Параметры',
      transparentBackground: 'Прозрачный фон',
      transparentBackgroundHelp: 'Скрыть базовую карту',
      mapLegendTitle: 'Легенда карты',
      mapLegendAdd: 'Добавить легенду на карту',
      chartsTitle: 'Графики',
      chartsAdd: 'Добавить графики на карту',
      preparingPreview:
        'Подготовка предпросмотра изображения. Скачать его можно будет, когда он будет готов.'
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
    dataTable: {
      show: 'Показать',
      allData: 'Все данные',
      filteredData: 'Отфильтрованные данные',
      sortColumn: 'Сортировать {column}',
      formatColumn: 'Форматировать {column}',
      columnOptions: 'Параметры для {column}',
      sortedAscending: 'Отсортировано по возрастанию',
      sortedDescending: 'Отсортировано по убыванию',
      rowCount: '{rowCount, plural, one {# строка} few {# строки} many {# строк} other {# строки}}'
    },
    deleteData: {
      warning: 'вы собираетесь удалить этот набор данных. Будет затронуто слоев: {length}',
      syncedRangeReset:
        'При удалении этого набора данных синхронизированный числовой фильтр будет сброшен до полного оставшегося диапазона.'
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
      formatHelpLabel: 'О форматах HTML и JSON',
      formatHtmlHelp: 'Автономная интерактивная карта, которую можно открыть в браузере.',
      formatJsonHelp: 'Данные и конфигурация карты, которые можно снова открыть в kepler.gl.',
      destinationTitle: 'Назначение',
      localPMTilesNotice:
        'Локальные файлы PMTiles остаются на вашем устройстве. Открыв экспортированную карту, снова добавьте файлы с исходными именами через «Добавить данные → Загрузить файлы».',
      mapDetailsTitle: 'Сведения о карте',
      nameTitle: 'Название',
      descriptionTitle: 'Описание',
      appNameTitle: 'Название приложения',
      appNameColorTitle: 'Цвет названия приложения',
      appWebsiteTitle: 'Веб-сайт',
      appIconTitle: 'URL значка',
      appIconHelpLabel: 'Требования к значку',
      appIconHelp:
        'Используйте прямой общедоступный HTTP(S) URL изображения, например SVG или PNG. Значки вписываются в 22 × 15 пикс. с сохранением пропорций. Рекомендуется прозрачный фон. Оставьте пустым, чтобы использовать стандартный значок kepler.gl.',
      brandingPreviewTitle: 'Предпросмотр',
      includeApiKeysTitle: 'API-ключи слоев',
      includeApiKeys: 'Включить API-ключи слоев',
      includeApiKeysHelpLabel: 'Об API-ключах слоев',
      includeApiKeysSubtitle:
        'Если флажок снят, токены доступа, сохранённые в слоях, удаляются из экспортируемого файла.',
      html: {
        selection: 'Экспорт карты в интерактивный файл HTML.',
        localPMTilesEditMode:
          'Чтобы разрешить загрузку файлов в HTML-карте, перед экспортом выберите «{mode}».',
        tokenTitle: 'Токен доступа к Mapbox',
        tokenSubtitle: 'Используйте свой токен доступа Mapbox в html (необязательно)',
        tokenPlaceholder: 'Вставьте токен доступа Mapbox',
        tokenMisuseWarning:
          '* Если вы не предоставите свой собственный токен, карта может перестать отображаться в любой момент, когда мы заменим наш токен во избежание неправильного использования. ',
        tokenSecurityWarning:
          '* Предупреждение: ваш токен Mapbox будет встроен в экспортированный HTML-файл. Любой, кто имеет доступ к этому файлу, сможет увидеть и использовать ваш токен. По возможности используйте токен с ограничением по URL. ',
        tokenSharedNotice:
          'Если карта использует Mapbox и вы не укажете свой токен, она может перестать отображаться при смене общего токена.',
        tokenEmbeddedNotice:
          'Ваш токен Mapbox будет виден всем, у кого есть экспортированный HTML. Используйте токен с ограниченными правами и ограничением по URL.',
        tokenDisclaimer: 'Вы можете изменить токен Mapbox позже, следуя этим инструкциям: ',
        tokenUpdate: 'Узнайте, как обновить токен.',
        modeTitle: 'Режим карты',
        modeSubtitle1: 'Выберите, что смогут делать зрители.',
        modeSubtitle2: 'Подробнее',
        modeHelpLabel: 'О режимах карты',
        modeReadHelp: 'Скрывает элементы редактирования; зрители по-прежнему могут изучать карту.',
        modeEditHelp: 'Показывает элементы редактирования, чтобы зрители могли изменять карту.',
        modeDescription: 'Разрешить пользователям работу с картой: {mode}',
        read: 'Только просмотр',
        edit: 'Просмотр и редактирование'
      },
      publish: {
        title: 'Публикация в интернете',
        subtitle: 'Создайте общедоступную страницу в своей учётной записи.',
        helpLabel: 'О публикации',
        howTitle: 'Как это работает',
        howHelp:
          'Войдите в сервис размещения, например Hugging Face. Браузер отправит страницу напрямую в вашу учётную запись, где её сможет открыть любой; kepler.gl не хранит копию.',
        whatTitle: 'Что публикуется',
        whatHelp:
          'Та же интерактивная страница, что и при экспорте в HTML: все загруженные данные, включая строки, скрытые фильтрами, а также слои, настройки, название и описание карты. Удалённые файлы, связанные с картой, публикуются как ссылки.',
        keysTitle: 'Ключи доступа',
        keysHelp:
          'Страница также содержит ваш токен Mapbox, если вы его ввели, токены пользовательских стилей карты и любые ключи в адресах наборов тайлов, файлов или стилей. Параметр «Включить API-ключи слоев» управляет только токенами, введёнными отдельно для 3D-тайлов.',
        afterTitle: 'После публикации',
        afterHelp:
          'Позже страницу можно найти в своей учётной записи на сервисе (на Hugging Face — в разделе Spaces). Изменения карты появятся на странице только после повторной публикации. Заменённые версии могут остаться в истории страницы. Чтобы полностью удалить данные, удалите страницу в своей учётной записи на сервисе.',
        warning:
          'Любой может открыть опубликованную страницу и прочитать все данные карты, включая токен Mapbox или API-ключи слоев, если они есть в экспорте.',
        tokenRequired:
          'Эта карта использует подложку Mapbox. Чтобы опубликовать её, введите выше свой токен доступа Mapbox.',
        exposedKeys: 'Здесь есть ключи доступа, которые станут общедоступными: {names}.',
        publish: 'Опубликовать',
        conflict:
          'У вас уже есть страница с таким именем. Замените её или измените имя файла, чтобы опубликовать отдельную страницу.',
        replace: 'Заменить страницу',
        published: 'Ваша карта опубликована',
        manage: 'Управление страницей'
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
    replaceDataset: {
      removeOriginal: 'Удалить {datasetName}',
      removeOriginalHint:
        'Слои и фильтры переносятся в новый набор данных. Исходный набор данных удаляется с карты.'
    },
    loadData: {
      upload: 'Загрузить файлы',
      tileset: 'Набор тайлов',
      pasteData: 'Вставить',
      pasteLabel: 'Вставить данные',
      pasteHelp:
        'Поддерживаемые форматы: <strong>GeoJSON</strong>, <strong>CSV</strong> с заголовками и <strong>ID ячеек H3</strong>, разделённые запятыми или пробелами.',
      pasteHelpWithoutH3:
        'Поддерживаемые форматы: <strong>GeoJSON</strong> и <strong>CSV</strong> с заголовками.',
      pasteCsvLabel: 'Вставленный CSV',
      pasteGeojsonLabel: 'Вставленный GeoJSON',
      pasteInvalidCsv: 'Введите CSV с заголовками столбцов и хотя бы одной строкой данных.',
      pasteInvalidGeojson: 'Введите корректный GeoJSON хотя бы с одной геометрией.',
      pasteH3Unavailable: 'Списки ID ячеек H3 не включены в этом приложении.',
      h3Label: 'ID ячеек H3',
      h3Invalid:
        '{count, plural, one {# недопустимый ID ячейки H3} few {# недопустимых ID ячеек H3} many {# недопустимых ID ячеек H3} other {# недопустимого ID ячейки H3}}: {examples}',
      pasteTooLong: 'Максимальное число символов за одну вставку: {limit, number}.',
      storageShort: 'Из хранилища',
      storage: 'Загрузить из хранилища',
      autoCreateLayers: 'Автоматически создавать слои',
      autoCreateLayersInfo:
        'kepler.gl автоматически определит слои, если названия столбцов в файле соответствуют определённым соглашениям об именовании.',
      processingLayers: 'Обработка данных для слоев',
      readyToAdd: 'Готово к добавлению',
      copyError: 'Копировать ошибку',
      copied: 'Скопировано'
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
      description:
        'Многоугольники можно создать из\n__1. GeoJSON Feature Collection__\n__2. CSV со столбцом геометрии__\n\n### 1. Создание многоугольников из файла GeoJSON\n\nПри загрузке файла GeoJSON, содержащего FeatureCollection, слой многоугольников создаётся автоматически\n\nПример GeoJSON\n```json\n{\n  "type": "FeatureCollection",\n  "features": [{\n      "type": "Feature",\n      "geometry": {\n          "type": "Point",\n          "coordinates": [102.0, 0.5]\n      },\n      "properties": {\n          "prop0": "value0"\n      }\n  }, {\n      "type": "Feature",\n      "geometry": {\n          "type": "LineString",\n          "coordinates": [\n              [102.0, 0.0],\n              [103.0, 1.0],\n              [104.0, 0.0],\n              [105.0, 1.0]\n          ]\n      },\n      "properties": {\n        "prop0": "value0"\n      }\n  }]\n}\n```\n\n### 2. Создание многоугольников из столбца геометрии в таблице CSV\nГеометрии (Polygon, Point, LineString и т. д.) можно встроить в CSV в виде строки в формате `GeoJSON` или `WKT`.\n\n#### 2.1 Строка `GeoJSON`\nПример data.csv со строкой `GeoJSON`\n```txt\nid,_geojson\n1,"{""type"":""Polygon"",""coordinates"":[[[-74.158491,40.835947],[-74.157914,40.83902]]]}"\n```\n\n#### 2.2 Строка `WKT`\nПример data.csv со строкой `WKT`\n[Well-Known Text (WKT)](https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format) — представление значений геометрии, предназначенное для обмена геометрическими данными в виде ASCII.\n\nПример data.csv с WKT\n```txt\nid,_geojson\n1,"POLYGON((0 0,10 0,10 10,0 10,0 0),(5 5,7 5,7 7,5 7, 5 5))"\n```\n',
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
      searchMaps: 'Поиск сохранённых карт по названию',
      noMatchingMaps: 'Нет сохранённых карт, соответствующих запросу',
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
    locationInfo: 'Информация о месте',
    locationInfoLoading: 'Поиск места…',
    locationInfoEmpty: 'Место не найдено',
    locationInfoError: 'Не удалось выполнить поиск. Повторите попытку',
    copyLocation: 'Копировать место',
    geocoder: 'Геокодер',
    mapInfo: 'Сведения о карте',
    additionalAttributions: 'Дополнительные источники',
    attributionLabel: 'Название источника',
    attributionDetails: 'URL или доп. сведения (необязательно)',
    addAttribution: 'Добавить источник',
    editAttribution: 'Изменить {title}',
    removeAttribution: 'Удалить {title}',
    mapInfoHint: 'Название и описание отображаются в карточке в правой части карты.',
    mapInfoName: 'Название',
    mapInfoDescription: 'Описание',
    mapInfoDescriptionHelp: 'Добавьте ссылку в формате [текст](https://example.com).',
    legend: 'Легенда',
    legendHint: 'Выберите, какие слои видны в легенде. На карте слои остаются.',
    legendEmpty: 'Добавьте слой, чтобы выбрать, что видно в легенде.',
    legendHiddenByGroup: 'Скрыто, потому что группа исключена из легенды',
    legendHighlightRanges: 'Выделять выбранный диапазон',
    legendFadeOtherLayers: 'Также приглушать другие слои',
    legendHideInvisible: 'Не показывать скрытые слои в легенде',
    legendAllLayers: 'Все слои',
    fadeOnZoom: 'Затухание при масштабировании',
    fadeOnZoomHint: 'Задайте диапазон масштаба для затухания слоев и аннотаций.',
    fadeOnZoomAdd: 'Добавить контроллер',
    fadeOnZoomLayers: 'Слои и аннотации',
    fadeOnZoomAppear: 'Появление',
    fadeOnZoomFullStart: 'Полностью с',
    fadeOnZoomFullEnd: 'Полностью до',
    fadeOnZoomDisappear: 'Исчезновение',
    fadeOnZoomDelete: 'Удалить контроллер'
  },
  camera: {
    enableBookmarks: 'Включить закладки',
    copyCoordinates: 'Копировать координаты',
    copiedCoordinates: 'Координаты скопированы',
    copyFailed: 'Не удалось скопировать координаты',
    animation: 'Анимация камеры',
    animationAndBookmarks: 'Анимация и закладки',
    animationHint: 'Анимируйте переходы карты между сохранёнными видами.',
    enableAnimation: 'Включить анимацию камеры',
    stop: 'Остановка',
    stopName: 'Название остановки',
    stopTrack: 'Остановки анимации',
    holdSegment: 'Удержание',
    travelSegment: 'Перемещение',
    pickCurrentLocation: 'Выбрать текущее местоположение',
    currentView: 'Текущий вид',
    addStop: 'Добавить остановку',
    endOfTour: 'Конец тура',
    hold: 'Удержание (с)',
    travel: 'Перемещение к следующей (с)',
    travelToFirst: 'Перемещение к первой (с)',
    loop: 'Возвращаться к первой остановке',
    duplicate: 'Дублировать',
    goToStop: 'Перейти к остановке',
    scrub: 'Время тура камеры',
    elapsed: 'Прошедшее время',
    duration: 'Длительность тура',
    pause: 'Пауза',
    play: 'Воспроизвести',
    restart: 'Начать заново',
    bookmarks: 'Закладки',
    bookmark: 'Закладка',
    bookmarkName: 'Название закладки',
    reorderBookmark: 'Изменить порядок закладки',
    captureBookmark: 'Добавить закладку',
    bookmarksHint: 'Сохраняйте виды, чтобы вернуться к ним позже.',
    singleMap: 'Чтобы редактировать виды камеры, используйте одну 2D- или 3D-карту.',
    goTo: 'Перейти',
    updateView: 'Обновить вид',
    up: 'Вверх',
    down: 'Вниз',
    delete: 'Удалить'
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
    angle: 'угол (градусы)',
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
    contour: {
      lat: 'Широта',
      lng: 'Долгота',
      value: 'Значение',
      weight: 'Вес',
      density: 'Количество точек'
    },
    hex_id: 'hex id',
    flowField: {
      u: 'U (на восток)',
      v: 'V (на север)',
      speed: 'Скорость',
      direction: 'Направление (откуда)'
    },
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
    hexColors: 'HEX-цвета',
    hexColorsInvalid: 'Введите шестизначные HEX-цвета через запятую или пробел.',
    hexColorsCount: 'Введите от 2 до {max} цветов.',
    hexColorsMatch:
      'Число цветов должно совпадать с числом имеющихся цветовых интервалов: {count}.',
    hexColorsLabelConflict:
      'Сохраните интервалы с пользовательскими подписями легенды и задайте им разные цвета.',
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
    fillPatternScale: 'Шкала узоров',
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
    replaceUploadMessage:
      'Загрузите поддерживаемый файл. Подробнее: [**поддерживаемые форматы файлов**]',
    browseFiles: 'выберите файлы',
    uploading: 'Загрузка',
    downloading: 'Скачивание',
    fileNotSupported: 'Файл {errorFiles} не поддерживается.',
    or: 'или',
    dropMessage: 'Перетащите сюда ваши файлы, {browse} или',
    toAdd: 'Для добавления на карту',
    includeDataset: 'Включить {name}',
    largeDataset: 'Большой',
    largeDatasetWarning:
      'Это большой набор данных. Может не хватить памяти, создание слоев может занять много времени, а отрисовка — тормозить.',
    readyToAdd: '{size} - Файл готов к добавлению на карту',
    readyToAddNoSize: 'Файл готов к добавлению на карту',
    loadingProgress: 'Загрузка ({loaded} / {total})',
    loading: 'Загрузка...',
    unableToLoad: 'Не удалось загрузить файл',
    unsupported: 'Неподдерживаемый тип или формат файла',
    addImageSeparately: 'Перетаскивайте изображения по одному, чтобы добавить их как растровые',
    addFilesBeforeImage:
      'Сначала добавьте остальные файлы, а затем перетащите это изображение отдельно',
    urlPlaceholder: 'Введите URL набора данных',
    fetch: 'Загрузить',
    addUrl: 'Добавить',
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
    title: 'Введите адрес или координаты, например 37.79, -122.40',
    limitSearch: 'Искать только в видимой области',
    showLocationInfo: 'Информация о месте в меню карты',
    pinColor: 'Цвет метки',
    focusMode: 'Фокус на результате',
    focusModes: {fitBounds: 'Вписать область результата', centerPin: 'Центрировать на метке'}
  },
  fieldSelector: {
    reorderField: 'Изменить порядок поля {field}',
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
  mapAttribution: {sourceCredits: 'Источники данных'},
  mapPopover: {
    primary: 'Основной',
    bandValues: 'Значения каналов',
    rgbaChannels: 'Каналы RGBA',
    reportedValues: 'Полученные значения',
    variableOverTime: '{variable} по времени',
    loadingSeries: 'Загрузка временного ряда…',
    partialSeries:
      'Показано временных шагов вокруг текущего времени: {count, number} из {total, number}.',
    emptySeries: 'В этом месте нет данных.',
    failedSeries: 'Не удалось загрузить временной ряд.',
    variableByDimension: '{variable} по {dimension}',
    partialProfile: 'Показано уровней вокруг текущего: {count, number} из {total, number}.',
    loadingProfile: 'Загрузка профиля…',
    failedProfile: 'Не удалось загрузить профиль.'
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
  jsonEditor: {
    apply: 'Применить',
    format: 'Форматировать',
    reset: 'Сбросить',
    configApplied: 'Конфигурация применена',
    applyFailed: 'Не удалось применить конфигурацию',
    textarea: 'Конфигурация JSON'
  },
  mapLegend: {
    min: 'Мин.',
    max: 'Макс.',
    layers: {
      contour: {levels: 'Уровни изолиний'},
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
