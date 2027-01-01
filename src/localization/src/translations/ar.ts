// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    model: 'النموذج',
    intensity: 'الشدة',
    weight: 'الوزن',
    label: 'التسمية',
    fillColor: 'لون التعبئة',
    color: 'اللون',
    coverage: 'التغطية',
    strokeColor: 'لون الحد',
    radius: 'نصف القطر',
    outline: 'الحد الخارجي',
    stroke: 'الحد',
    density: 'الكثافة',
    height: 'الارتفاع',
    elevationOffset: 'الإزاحة الرأسية',
    fillPattern: 'النقش',
    sum: 'المجموع',
    pointCount: 'عدد النقاط'
  },
  placeholder: {
    search: 'بحث',
    selectField: 'اختر حقلًا',
    yAxis: 'المحور Y',
    selectType: 'اختر نوعًا',
    selectValue: 'اختر قيمة',
    enterValue: 'أدخل قيمة',
    empty: 'فارغ',
    selectLayer: 'اختر طبقة',
    endTimeField: 'اختر وقت الانتهاء'
  },
  misc: {
    by: '',
    valuesIn: 'القيم في',
    valueEquals: 'القيمة تساوي',
    dataSource: 'مصدر البيانات',
    brushRadius: 'نصف قطر الفرشاة (كم)',
    showBrush: 'إظهار الفرشاة',
    brushArcLineEndpoints: 'نقاط نهاية الأقواس والخطوط',
    brushEndpoints: {
      source_target: 'كلتاهما',
      source: 'البداية',
      target: 'النهاية'
    },
    empty: ' '
  },
  mapLayers: {
    title: 'طبقات الخريطة',
    label: 'التسميات',
    road: 'الطرق',
    border: 'الحدود',
    building: 'المباني',
    water: 'المياه',
    land: 'اليابسة',
    '3dBuilding': 'المباني ثلاثية الأبعاد',
    background: 'الخلفية',
    atmosphere: 'الغلاف الجوي',
    hugeHalo: 'الهالة الضخمة',
    hugeHaloRadius: 'نصف قطر الهالة',
    hugeHaloOpacity: 'عتامة الهالة',
    basemap: 'الخريطة الأساسية',
    adminBorders: 'الحدود الإدارية',
    terminator: 'النهار والليل',
    sunAzimuth: 'سمت الشمس',
    surface: 'سطح الكرة الأرضية',
    stars: 'النجوم'
  },
  panel: {
    text: {
      label: 'التسميات',
      labelWithId: 'التسمية {labelId}',
      fontSize: 'حجم الخط',
      angleField: 'حقل الدوران (بالدرجات)',
      fontWeight: 'السماكة',
      fontColor: 'اللون',
      backgroundColor: 'لون الخلفية',
      textAnchor: 'نقطة تثبيت النص',
      alignment: 'المحاذاة',
      position: {
        label: 'الموضع',
        aboveLeft: 'أعلى اليسار',
        above: 'أعلى',
        aboveRight: 'أعلى اليمين',
        left: 'اليسار',
        center: 'الوسط',
        right: 'اليمين',
        belowLeft: 'أسفل اليسار',
        below: 'أسفل',
        belowRight: 'أسفل اليمين'
      },
      addMoreLabel: 'إضافة تسمية',
      showSettings: 'إظهار إعدادات التسميات',
      hideSettings: 'إخفاء إعدادات التسميات',
      removeLabel: 'إزالة تسمية الحقل {field}',
      changeField: 'تغيير الحقل {field}',
      font: 'الخط',
      outlineWidth: 'عرض الحد الخارجي',
      outlineColor: 'لون الحد الخارجي',
      collisionEnabled: 'إخفاء التسميات المتداخلة'
    }
  },
  sidebar: {
    togglePanel: 'اللوحة الجانبية',
    panels: {
      layer: 'الطبقات',
      filter: 'المرشّحات',
      interaction: 'التفاعلات',
      basemap: 'الخريطة الأساسية',
      annotation: 'التعليقات التوضيحية'
    },
    panelViewToggle: {
      list: 'عرض القائمة',
      byDataset: 'عرض حسب مجموعة البيانات'
    }
  },
  layer: {
    showTilesetBounds: 'إظهار حدود مجموعة البلاطات',
    tilesetExtent: 'نطاق مجموعة البلاطات',
    debug: 'تصحيح الأخطاء',
    tilesetBoundsDescription:
      'نطاق البيانات الوصفية فقط. قد تكون البلاطات فارغة داخل هذه الحدود أو عند بعض مستويات التكبير، ولا تغيّر المرشّحات هذا الحد الخارجي.',
    pmtilesBoundsDescription:
      'الرمادي: حدود البيانات الوصفية. الأزرق: تغطية البلاطات المفهرسة، وتتلاشى كلما كبّرت الخريطة. قد تكون التغطية غير مكتملة، ولا يتم فحص محتوى البلاطات.',
    tilesetZoomRange: 'مستويات التكبير في الأرشيف: {min}–{max}',
    tilesetBoundsUnavailable: 'الحدود غير متاحة في البيانات الوصفية لمجموعة البلاطات هذه.',
    required: 'مطلوب*',
    columnModesSeparator: 'أو',
    radius: 'نصف القطر',
    color: 'اللون',
    fillColor: 'لون التعبئة',
    outline: 'الحد الخارجي',
    weight: 'الوزن',
    propertyBasedOn: '{property} بناءً على',
    coverage: 'التغطية',
    stroke: 'الحد',
    strokeWidth: 'عرض الحد',
    hoverOutlineWidth: 'عرض الحد عند التمرير',
    strokeColor: 'لون الحد',
    polygonOutlineElevationOffsetHint:
      'تُخفى الحدود الخارجية للمضلعات ما دامت الإزاحة الرأسية معيّنة.',
    polygonOutlineHeightHint:
      'تُخفى الحدود الخارجية للمضلعات ما دام الارتفاع مفعّلًا. استخدم «إظهار الإطار السلكي» لإبراز حواف المضلعات المسحوبة رأسيًا.',
    basic: 'أساسي',
    tooltipFields: 'حقول التلميح',
    customTooltipFields: 'استخدام حقول خاصة بالطبقة',
    trailLength: 'طول المسار',
    trailLengthDescription: 'عدد الثواني اللازمة لتلاشي المسار بالكامل',
    newLayer: 'طبقة جديدة',
    elevationByDescription: 'عند الإيقاف، يعتمد الارتفاع على عدد النقاط',
    colorByDescription: 'عند الإيقاف، يعتمد اللون على عدد النقاط',
    aggregateBy: 'تجميع {field} حسب',
    '3DModel': 'نموذج ثلاثي الأبعاد',
    '3DModelURL': 'رابط نموذج ثلاثي الأبعاد مخصص',
    '3DModelURLDescription': 'رابط ملف .glb أو .glTF الذي يحتوي على النموذج ثلاثي الأبعاد.',
    '3DModelSourceModel': 'النموذج',
    '3DModelSourceUrl': 'الرابط',
    '3DModelSourceFile': 'ملف محلي',
    '3DModelFile': 'اختيار ملف',
    '3DModelOptions': 'خيارات النموذج ثلاثي الأبعاد',
    '3DModelByValueDescription':
      'تستخدم كل قيمة النموذج الذي تسميه (نموذج من المعرض أو رابط http(s)) أو النموذج المعيّن أدناه. تستخدم القيم الأخرى النموذج أعلاه.',
    '3DModelByValueLimit':
      'يطلب الحقل {count} من النماذج. تُعرض أكثر {limit} استخدامًا، وتستخدم النقاط الأخرى النموذج أعلاه.',
    '3DModelByValueAdd': 'إضافة نموذج',
    '3DModelByValueRemove': 'إزالة النموذج',
    '3DModelByValueScale': 'مضاعف حجم النموذج',
    service: 'الخدمة',
    layer: 'الطبقة',
    appearance: 'المظهر',
    apiKey: 'رمز الوصول',
    apiKeyPlaceholder: 'أدخل رمز وصول جديدًا',
    apiKeyHint: 'رمز الوصول الحالي مخفي. أدخل رمزًا جديدًا واضغط Enter لإعادة تحميل هذه الطبقة.',
    tile3dTokenError:
      'تعذّر تحميل البلاطات ثلاثية الأبعاد. قد يكون رمز الوصول مفقودًا أو غير صالح أو منتهي الصلاحية. حدّثه في إعدادات الطبقة.',
    tile3dTokenErrorField:
      'تعذّر تحميل البلاطات ثلاثية الأبعاد. قد يكون رمز الوصول مفقودًا أو غير صالح أو منتهي الصلاحية. أدخل رمز وصول جديدًا أدناه.',
    tile3dLoadError:
      'تعذّر تحميل البلاطات ثلاثية الأبعاد. تحقق من رابط مجموعة البلاطات ثم حاول مرة أخرى.',
    bounds: 'الحدود',
    variable: 'المتغير',
    dimensions: 'الأبعاد',
    imageSource: 'مصدر الصورة',
    alignment: 'المحاذاة',
    placement: 'الموضع',
    uniqueIdField: 'حقل المعرّف الفريد',
    hideNulls: 'إخفاء القيم الفارغة',
    hideNullsDescription:
      'عند التشغيل، تُخفى العناصر التي ليست لها قيمة للون التعبئة. وعند الإيقاف، تظهر باللون الرمادي.',
    type: {
      point: 'نقطة',
      arc: 'قوس',
      line: 'خط',
      grid: 'شبكة',
      hexbin: 'سداسي مجمّع',
      polygon: 'مضلع',
      geojson: 'geojson',
      cluster: 'عنقود',
      donut: 'دونات',
      icon: 'أيقونة',
      heatmap: 'خريطة حرارية',
      contour: 'كنتور',
      voronoi: 'فسيفساء فورونوي',
      hexagon: 'سداسي',
      hexagonid: 'H3',
      trip: 'رحلة',
      s2: 'S2',
      geohash: 'GeoHash',
      '3d': '3D',
      flow: 'تدفق',
      flowfield: 'حقل التدفق',
      emitter: 'باعث الجسيمات',
      vectortile: 'بلاطات متجهة',
      rastertile: 'بلاطات نقطية',
      wms: 'WMS',
      arcgisimage: 'صورة ArcGIS',
      tile3d: 'بلاطات ثلاثية الأبعاد',
      bitmap: 'صورة نقطية',
      zarr: 'Zarr'
    },
    wms: {
      hover: 'القيمة:'
    },
    layerUpdateError:
      'حدث خطأ أثناء تحديث الطبقة: {errorMessage}. تأكد من صحة تنسيق بيانات الإدخال.',
    interaction: 'التفاعل',
    heatmap: 'الخريطة الحرارية',
    aggregation: 'التجميع'
  },
  layerVisConfigs: {
    dashedLines: 'حدود متقطعة',
    dashLength: 'طول الشرطة',
    dashLengthDescription: 'طول كل شرطة، كمضاعف لنصف عرض الحد.',
    gapLength: 'طول الفراغ',
    gapLengthDescription: 'المسافة بين الشرطات، كمضاعف لنصف عرض الحد.',
    fillPattern: 'نقش التعبئة',
    fillPatternSpacing: 'تباعد النقش',
    fillPatternSpacingDescription: 'المسافة بين خطوط النقش أو نقاطه بالبكسل.',
    fillPatternThickness: 'سماكة النقش',
    fillPatternThicknessDescription: 'عرض خطوط النقش أو قطر نقاطه بالبكسل.',
    fillPatternAngle: 'دوران النقش',
    fillPatternBackground: 'التعبئة خلف النقش',
    fillPatternRange: 'النقوش',
    modelRange: 'النماذج',
    fillPatternOtherValues: 'القيم الأخرى',
    fillPatternAdd: 'إضافة نقش',
    fillPatternRemove: 'إزالة النقش',
    fillPatternTypes: {
      solid: 'مصمت',
      diagonal: 'خطوط مائلة (/)',
      backDiagonal: 'خطوط مائلة عكسية (\\)',
      crossHatch: 'خطوط مائلة متقاطعة',
      horizontal: 'خطوط أفقية',
      vertical: 'خطوط رأسية',
      grid: 'شبكة',
      dots: 'نقاط'
    },
    donut: {
      composition: 'التركيب',
      description:
        'اختر من 1 إلى 6 حقول رقمية غير سالبة تمثّل أجزاءً قابلة للمقارنة من كلٍّ واحد. يملأ الحقل الواحد الحلقة بلونه، وتعرض الحقول المتعددة حصصها من إجماليها. تُحتسب القيم المفقودة صفرًا. تُتجاهل القيم غير الصالحة وتُحصى في التلميح. تُخفى الإجماليات الصفرية.',
      addField: 'إضافة حقل رقمي',
      missingFields: 'حقل محدد مفقود أو لم يعد رقميًا. اختر حقلًا بديلًا.',
      color: 'لون {field}',
      label: 'تسمية {field}',
      remove: 'إزالة {field}',
      showTotal: 'إظهار الإجمالي في المنتصف',
      total: 'إجمالي الحقول المحددة',
      pointCount: 'النقاط',
      cluster: 'العنقود',
      aggregationDescription:
        'تُدمج النقاط المتقاربة عند تصغير الخريطة. تُجمع الحقول المحددة قبل حساب الحصص. تُطبَّق المرشّحات قبل التجميع. تُحتسب القيم المفقودة صفرًا. تُتجاهل القيم غير الصالحة لكل حقل على حدة وتُحصى في التلميح. تُخفى المجموعات ذات الإجمالي الصفري.',
      empty: 'الإجمالي صفر، ولا يوجد تركيب لعرضه.',
      missing: 'أحد الحقول المحددة غير متاح، ولا يمكن حساب الحصص والإجمالي.',
      ignoredValues:
        '{count, plural, zero {لا توجد قيم غير صالحة متجاهَلة.} one {تم تجاهل قيمة واحدة غير صالحة.} two {تم تجاهل قيمتين غير صالحتين.} few {تم تجاهل # قيم غير صالحة.} many {تم تجاهل # قيمةً غير صالحة.} other {تم تجاهل # قيمة غير صالحة.}}',
      invalid: 'القيم تتجاوز النطاق الرقمي المدعوم، والحصص والإجمالي غير متاحين.'
    },
    voronoi: {
      bounds: 'حدود الخلايا',
      boundsPadding: 'هامش الحدود (%)',
      boundsPaddingDescription:
        'توسيع حدود مجموعة البيانات من كل جانب. تمثّل الخلايا أقرب المواقع في إسقاط الخريطة، وليست مناطق تغطية بحسب زمن التنقل.'
    },
    angle: 'الزاوية',
    strokeWidth: 'عرض الحد (بكسل)',
    strokeWidthRange: 'نطاق عرض الحد',
    radius: 'نصف القطر',
    enterCustomValue: 'أدخل قيمة مخصصة',
    useSlider: 'استخدام شريط التمرير',
    sliderAction: '{action} لـ {setting}',
    fixedRadius: 'نصف قطر ثابت بالمتر',
    fixedRadiusDescription: 'ربط نصف القطر بنصف قطر مطلق بالأمتار، مثلًا 5 تعني 5 أمتار',
    radiusRange: 'نطاق نصف القطر',
    clusterRadius: 'نصف قطر العنقود بالبكسل',
    clusterRadiusInMeters: 'استخدام الأمتار',
    clusterRadiusInMetersDescription:
      'تجميع النقاط حسب المسافة على الأرض بغض النظر عن مستوى التكبير. تُحفظ قيم نصف القطر بالبكسل وبالمتر بشكل منفصل.',
    clusterRadiusMeters: 'نصف قطر العنقود بالأمتار',
    radiusRangePixels: 'نطاق نصف القطر بالبكسل',
    minClusterSize: 'الحد الأدنى للنقاط في العنقود',
    minClusterSizeDescription:
      'إخفاء العناقيد التي تحتوي على نقاط أقل من هذا العدد، مثلًا 2 تزيل العناقيد ذات النقطة الواحدة',
    billboard: 'لافتة موجّهة',
    billboardDescription: 'توجيه الشكل الهندسي نحو الكاميرا',
    fadeTrail: 'تلاشي المسار',
    useShortestPath: 'استخدام أقصر مسار',
    useShortestPathDescription:
      'استخدام المدى الأقصر لخطوط الطول بين كل نقطتين متتاليتين في الرحلة.',
    opacity: 'العتامة',
    imageUrl: 'رابط الصورة',
    showBounds: 'إظهار الحدود',
    editBounds: 'نقل الصورة / تغيير حجمها',
    alignMode: 'المحاذاة مع الخريطة',
    bitmapRotation: 'الدوران',
    editWarp: 'تعديل شبكة الالتواء',
    bitmapWarpHelp:
      'اسحب نقطة من الشبكة لمطابقتها مع معلم على الخريطة. اسحب المقبض الأزرق فوق الشبكة لتدوير الصورة.',
    refineBitmapGrid: 'تقسيم إلى 5 × 5',
    resetBitmapGrid: 'إعادة تعيين الالتواء',
    bitmapEditMode: 'التعديل على الخريطة',
    bitmapEditOff: 'إيقاف',
    bitmapEditMove: 'نقل',
    bitmapEditAlign: 'محاذاة',
    bitmapEditWarp: 'التواء',
    bitmapMoveHelp: 'اسحب زاوية صفراء لتغيير حجم الصورة، أو المقبض الأوسط لنقلها.',
    bitmapFitToView: 'ملاءمة للعرض',
    bitmapFitToHalfView: 'ملاءمة لنصف العرض',
    boundsWest: 'الغرب',
    boundsSouth: 'الجنوب',
    boundsEast: 'الشرق',
    boundsNorth: 'الشمال',
    pointSize: 'حجم النقطة',
    point: {
      drawOrder: 'ترتيب الرسم',
      drawOrderField: 'القيم الأعلى في المقدمة',
      visual: 'المظهر المرئي',
      glow: 'التوهج',
      glowExtent: 'المدى',
      glowExtentDescription: 'نصف قطر الهالة كمضاعف لنصف قطر النقطة.',
      glowStrength: 'الشدة',
      pulseRipple: 'النبض / التموّج',
      pulseMode: 'التأثير',
      pulse: 'نبض',
      ripple: 'تموّج',
      pulseSpeed: 'السرعة (دورة/ثانية)',
      pulseTrigger: 'المشغّل',
      continuous: 'مستمر',
      event: 'عند وقت الحدث',
      pulseTimeField: 'الطابع الزمني للحدث',
      fillOpacityField: 'العتامة بناءً على',
      fillOpacityScale: 'مقياس العتامة',
      fillOpacityLinear: 'خطي',
      fillOpacityRaw: 'خام (0–1)',
      fillOpacityRange: 'نطاق العتامة (%)',
      pulseDuration: 'المدة (ثواني الخط الزمني)',
      pulseFilterMissing:
        'أضف مرشّح حركة مفعّلًا للخط الزمني على عمود الطابع الزمني نفسه لتشغيل هذا التأثير.',
      pulseExpansion: 'التمدد',
      pulseExpansionDescription: 'أقصى نصف قطر كمضاعف لنصف قطر النقطة.'
    },
    coverage: 'التغطية',
    outline: 'الحد الخارجي',
    colorRange: 'نطاق الألوان',
    zarrRescale: 'نطاق القيم',
    zarrVariable: 'المتغير',
    zarrAxis: 'محور الخط الزمني',
    zarrFrame: 'إطار الخط الزمني',
    zarrDimensionIndexes: 'الأبعاد',
    stroke: 'الحد',
    strokeColor: 'لون الحد',
    strokeColorRange: 'نطاق لون الحد',
    targetColor: 'لون الهدف',
    sourceOpacity: 'عتامة المصدر',
    targetOpacity: 'عتامة الهدف',
    targetArrow: 'سهم الهدف',
    targetArrowDescription: 'رسم رأس سهم في نهاية كل قوس أو خط',
    targetArrowShape: 'شكل السهم',
    targetArrowSize: 'حجم السهم',
    colorAggregation: 'تجميع اللون',
    heightAggregation: 'تجميع الارتفاع',
    weightAggregation: 'تجميع الوزن',
    heatmap: {
      surface: 'سطح ثلاثي الأبعاد',
      surfaceHeight: 'أقصى ارتفاع (م)',
      surfaceHeightDescription:
        'أقصى ارتفاع للسطح بالأمتار بغض النظر عن الشدة. أمِل الخريطة لرؤية السطح. يمثّل الارتفاع الكثافة وليس ارتفاع التضاريس.',
      surfaceLighting: 'تظليل السطح',
      surfaceContours: 'كنتورات السطح',
      surfaceContourStep: 'خطوة الكنتور',
      surfaceContourStepDescription:
        'فاصل الكثافة بين خطوط الكنتور. تُظهر القيم الأصغر خطوطًا أكثر.'
    },
    resolutionRange: 'نطاق الدقة',
    sizeScale: 'مقياس الحجم',
    worldUnitSize: 'حجم وحدة العالم',
    elevationScale: 'مقياس الارتفاع عن الأرض',
    elevationOffset: 'الإزاحة الرأسية',
    elevationOffsetDescription: 'رفع المضلعات المسحوبة رأسيًا عن الأرض (بنفس وحدات الارتفاع)',
    elevationOffsetRange: 'نطاق الإزاحة الرأسية',
    enableElevationZoomFactor: 'استخدام معامل تكبير الارتفاع عن الأرض',
    enableElevationZoomFactorDescription: 'ضبط الارتفاع بناءً على معامل التكبير الحالي',
    enableHeightZoomFactor: 'استخدام معامل تكبير الارتفاع',
    heightScale: 'مقياس الارتفاع',
    coverageRange: 'نطاق التغطية',
    highPrecisionRendering: 'عرض عالي الدقة',
    highPrecisionRenderingDescription: 'ستؤدي الدقة العالية إلى بطء الأداء',
    height: 'الارتفاع',
    heightDescription: 'اضغط على الزر في أعلى يمين الخريطة للتبديل إلى العرض ثلاثي الأبعاد',
    fill: 'التعبئة',
    enablePolygonHeight: 'تفعيل ارتفاع المضلع',
    showWireframe: 'إظهار الإطار السلكي',
    weightIntensity: 'شدة الوزن',
    intensity: 'الشدة',
    threshold: 'العتبة',
    zoomScale: 'مقياس التكبير',
    heightRange: 'نطاق الارتفاع',
    heightMultiplier: 'مضاعف الارتفاع',
    fixedHeight: 'ارتفاع ثابت',
    fixedHeightDescription: 'استخدام الارتفاع دون تعديل',
    zeroCountHeight: 'بدء ارتفاع الأعمدة من الصفر',
    zeroCountHeightDescription: 'جعل ارتفاع السداسي متناسبًا مع عدد النقاط.',
    invertHeight: 'عكس الارتفاع',
    invertHeightDescription: 'ربط أدنى القيم بأعلى ارتفاع',
    fixedElevation: 'إزاحة رأسية ثابتة',
    fixedElevationDescription: 'استخدام الإزاحة الرأسية دون تعديل',
    allowHover: 'السماح بتحريك المؤشر فوق العناصر',
    allowHoverDescription: 'إظهار التلميح أو إخفاؤه عند تحريك المؤشر فوق عناصر الطبقة',
    showNeighborOnHover: 'إبراز العناصر المجاورة عند تحريك المؤشر',
    showHighlightColor: 'إظهار لون الإبراز',
    darkModeEnabled: 'خريطة أساسية داكنة',
    transparentBackground: 'خلفية شفافة',
    scenegraphColorEnabled: 'تطبيق اللون',
    scenegraphUseTrailColor: 'استخدام لون المسار',
    adjustRoll: 'ضبط الميلان الجانبي',
    adjustPitch: 'ضبط الميلان الأمامي',
    adjustYaw: 'ضبط الانعراج',
    adjustSize: 'مقياس الحجم',
    adjustSizeDescription:
      'يُضرب الحجم في العامل 2^x حيث x هي قيمة شريط التمرير. الصفر يعني عدم التحجيم.',
    invertRoll: 'عكس الميلان الجانبي',
    invertPitch: 'عكس الميلان الأمامي',
    invertYaw: 'عكس الانعراج',
    fixedRoll: 'الميلان الجانبي بناءً على',
    fixedPitch: 'الميلان الأمامي بناءً على',
    fixedYaw: 'الانعراج بناءً على',
    fixedRollDescription:
      'اختر عمودًا يحتوي على قيم الميلان الجانبي. الصفر يعني الوضع المستوي. القيمة الموجبة تعني الميلان نحو اليمين.',
    fixedPitchDescription:
      'اختر عمودًا يحتوي على قيم الميلان الأمامي. الصفر يعني الوضع المستوي. القيمة الموجبة تعني الميلان لأعلى.',
    fixedYawDescription:
      'اختر عمودًا يحتوي على قيم الانعراج. الصفر يعني الشمال. القيمة الموجبة تعني الدوران مع عقارب الساعة بدءًا من الشمال.',
    flow: {
      fade: 'التلاشي',
      fadeEnabled: 'التلاشي',
      fadeAmount: 'مقدار التلاشي',
      display: 'العرض',
      renderingMode: 'نمط الخط',
      renderingModes: {
        straight: 'مستقيم',
        curved: 'منحنٍ',
        'animated-straight': 'متحرك'
      },
      adaptiveScalesEnabled: 'مقاييس تكيفية',
      clusteringEnabled: 'التجميع العنقودي',
      lineThicknessScale: 'سماكة الخط',
      lineCurviness: 'الانحناء',
      locationTotalsEnabled: 'إجماليات المواقع',
      maxTopFlowsDisplayNum: 'أقصى عدد للتدفقات العليا'
    },
    contour: {
      surface: 'السطح',
      enable3d: 'سطح ثلاثي الأبعاد',
      enable3dDescription: 'إسقاط تعبئات الكنتور ومحيطاته الحالية فوق السطح المنعّم.',
      elevationScale: 'مضاعف الارتفاع عن الأرض',
      elevationScaleDescription:
        'عند 1×، تكون التضاريس المنعّمة بين الحد الأدنى والأقصى 10% من أطول أبعاد الشبكة. تبقى العتبات بوحدات البيانات الأصلية.',
      levelsGroup: 'مستويات الكنتور',
      fillGroup: 'التعبئة',
      colorByLevel: 'التلوين حسب المستوى',
      customOutlineColor: 'لون محيط مخصص',
      weightDescription:
        'حساب متوسط عمود رقمي داخل كل خلية. اتركه فارغًا لإظهار كثافة النقاط (عدد النقاط في كل خلية).',
      gridResolution: 'دقة الشبكة',
      gridResolutionDescription:
        'أقصى عدد من الخلايا على المحور الجغرافي الأطول. يتكيف حجم الخلية مع حدود البيانات، ويتغير المحور الأقصر بالتناسب.',
      smoothing: 'التنعيم',
      smoothingDescription: 'تنعيم غاوسي بوحدات خلايا الشبكة. تساهم الخلايا الفارغة بقيمة صفر.',
      levels: 'عدد المستويات',
      below: 'تعبئة ما دون كل مستوى',
      customRange: 'نطاق مستويات مخصص',
      noValueRange:
        'يجب أن يكون للوزن المحدد أو لأعداد النقاط نطاق محدود غير صفري لاستخدام شريط النطاق.',
      minimum: 'أدنى مستوى',
      maximum: 'أعلى مستوى',
      fillOpacity: 'العتامة',
      thickness: 'عرض الحد الخارجي'
    },
    emitter: {
      emission: 'الانبعاث',
      wind: 'الرياح',
      effect: 'التأثير',
      effects: {
        volcano: 'بركان',
        wildfire: 'حريق غابات',
        stack: 'مدخنة مصنع',
        geyser: 'نبع حار فوار',
        fountain: 'نافورة',
        waterfall: 'شلال',
        rain: 'سحابة ممطرة',
        thunderstorm: 'عاصفة رعدية',
        lightning: 'برق',
        aurora: 'الشفق القطبي',
        tornado: 'إعصار قمعي',
        dustStorm: 'عاصفة ترابية'
      },
      ash: 'الرماد',
      smoke: 'الدخان',
      steam: 'البخار',
      mist: 'الرذاذ',
      cloud: 'السحابة',
      rain: 'المطر',
      lava: 'الحمم',
      flames: 'اللهب',
      water: 'الماء',
      lightning: 'البرق',
      lights: 'الأضواء',
      funnel: 'القمع',
      debris: 'الحطام',
      dust: 'الغبار',
      emissionHeight: 'الارتفاع (م)',
      emissionHeightRange: 'نطاق الارتفاع (م)',
      intensity: 'الشدة',
      intensityRange: 'نطاق الشدة',
      width: 'العرض (م)',
      facing: 'الاتجاه',
      facingDescription: 'الجهة التي تواجهها الواجهة، بالدرجات باتجاه عقارب الساعة من الشمال.',
      widthColumn: 'عمود العرض (م)',
      diameter: 'القطر (م)',
      diameterColumn: 'عمود القطر (م)',
      facingColumn: 'عمود الاتجاه (درجات)',
      columnDescription: 'تُستخدم القيم كما هي. تستخدم الصفوف التي بلا قيمة الإعداد أعلاه.',
      windDirection: 'الاتجاه (من)',
      windDirectionDescription: 'درجات باتجاه عقارب الساعة من الشمال. 270 تعني رياحًا غربية.',
      windStrength: 'القوة',
      windStrengthDescription: 'مدى انجراف السحابة كمضاعف لارتفاعها.',
      particlesPerEmitter: 'الجسيمات لكل فوهة'
    },
    flowField: {
      streamlines: 'خطوط الانسياب',
      showTrails: 'إظهار المسارات',
      animation: 'الحركة',
      field: 'الحقل',
      colorGroupDescription: 'لون واحد للطبقة، أو لوحة ألوان للسرعة عند تفعيل التلوين حسب السرعة.',
      linesPerScreen: 'عدد الخطوط في الشاشة',
      linesPerScreenDescription:
        'العدد المستهدف لخطوط الانسياب في العرض الحالي. كلما زاد زادت الكثافة.',
      zoomResponse: 'استجابة التكبير',
      zoomResponseDescription:
        'القيمة 0 تُبقي عدد الخطوط على الشاشة ثابتًا عند التكبير. والقيمة 1 تحافظ على التباعد الجغرافي (تقل كثافة الخطوط عند التكبير). القيم بينهما تمزج بين الحالتين.',
      strokeWidth: 'عرض الحد',
      strokeWidthDescription: 'عرض كل خط انسياب بالبكسل.',
      colorBySpeed: 'التلوين حسب السرعة',
      colorBySpeedDescription:
        'تلوين خطوط الانسياب حسب السرعة باستخدام لوحة الألوان. عند الإيقاف يُستخدم لون واحد للطبقة.',
      opacityDescription: 'عتامة خطوط الانسياب.',
      trailLength: 'طول المسار',
      trailLengthDescription: 'طول المسار المرئي كنسبة مئوية من دورة الحركة.',
      cycle: 'الدورة',
      cycleDescription: 'مدة حلقة حركة كاملة واحدة بالثواني.',
      lineLifetime: 'عمر الخط',
      lineLifetimeDescription:
        'المدة التي يبقى فيها كل مسار مرئيًا، كجزء من الدورة (1 = الدورة كاملة).',
      seamlessLoop: 'حلقة سلسة',
      seamlessLoopDescription: 'تكرار المسارات حتى لا تختفي فجأة في نهاية الدورة.',
      smoothing: 'التنعيم',
      smoothingDescription:
        'تمويه u/v على هذا العدد من الخلايا المجاورة. القيمة 0 تستخدم العينات الخام ولا تملأ الخلايا الفارغة.',
      gridResolution: 'دقة الشبكة',
      gridResolutionDescription:
        'العدد المستهدف من الخلايا على المحور الجغرافي الأطول للحقل. القيم الأقل أخشن وأسرع، والقيم الأعلى تحتفظ بتفاصيل أكثر.',
      elevationMultiplier: 'مضاعف الارتفاع عن الأرض',
      elevationMultiplierDescription:
        'تحجيم ارتفاع المسار من عمود الارتفاع أو المنسوب. القيمة 1 تعني الأمتار الفعلية، والقيم الأعلى تبالغ في إبراز التضاريس ثلاثية الأبعاد.',
      customElevation: 'ارتفاع مخصص',
      debugGrid: 'شبكة التصحيح',
      debugGridDescription:
        'رسم شبكة الانسياب وإبراز الخلايا التي تحتوي على بيانات. مفيد عندما تبدو خطوط الانسياب متفرقة أو فارغة.'
    }
  },
  layerManager: {
    addData: 'إضافة بيانات',
    addLayer: 'إضافة طبقة',
    layerBlending: 'مزج الطبقات',
    overlayBlending: 'مزج التراكب',
    globeUnsupported: 'الطبقة من نوع {layerType} غير مدعومة في وضع الكرة الأرضية'
  },
  mapManager: {
    mapStyle: 'نمط الخريطة',
    addMapStyle: 'إضافة نمط خريطة',
    '3dBuildingColor': 'لون المباني ثلاثية الأبعاد',
    backgroundColor: 'لون الخلفية',
    globeLayers: 'طبقات الكرة الأرضية'
  },
  effectManager: {
    effects: 'التأثيرات',
    addEffect: 'إضافة',
    pickDateTime: 'اختيار التاريخ والوقت',
    currentTime: 'الوقت الحالي',
    pickCurrrentTime: 'اختيار الوقت الحالي',
    date: 'التاريخ',
    time: 'الوقت',
    timezone: 'المنطقة الزمنية'
  },
  annotationManager: {
    title: 'التعليقات التوضيحية',
    addAnnotation: 'إضافة',
    mapPane: 'جزء الخريطة',
    pane: {
      both: 'كلاهما',
      left: 'اليسار',
      right: 'اليمين'
    },
    type: 'النوع',
    lineWidth: 'عرض الخط',
    color: 'اللون',
    textColor: 'لون النص',
    customText: 'نص مخصص',
    distance: 'المسافة',
    textSide: 'جانب النص',
    textPlacement: 'الموضع'
  },
  effectDescription: {
    lightAndShadow:
      'محاكاة واقعية لإضاءة الشمس وإلقاء الظلال بحسب وقت اليوم والموقع الجغرافي. يمكن ضبط شدة الظلال وألوان الشمس والإضاءة المحيطة.',
    ink: 'تطبيق أسلوب فني يشبه رسم الحبر يُغمّق الحواف ويعطي مظهرًا مرسومًا باليد. اضبط القوة للتحكم في شدة التأثير.',
    brightnessContrast:
      'ضبط السطوع والتباين العام للخريطة. استخدم القيم الموجبة لزيادة السطوع أو التباين، والسالبة لتغميق الصورة أو تسطيحها.',
    hueSaturation:
      'تغيير درجة اللون وضبط التشبع في الخريطة كلها. مفيد لإنشاء سمات لونية أو لتقليل تشبع العرض.',
    vibrance:
      'تعزيز شدة الألوان الباهتة بشكل انتقائي دون الإفراط في تشبع الألوان الزاهية أصلًا. يعطي تحسينًا للألوان أكثر طبيعية من التشبع.',
    sepia:
      'تطبيق درجة بنية دافئة تذكّر بالصور القديمة. تحكم في المقدار للمزج بين الألوان الأصلية ومظهر السيبيا.',
    dotScreen:
      'تحويل الصورة إلى نمط من النقاط أحادية اللون يشبه طباعة الألوان النصفية في الصحف. اضبط الزاوية وحجم النقطة وموضع المركز.',
    colorHalftone:
      'محاكاة طباعة الألوان النصفية CMYK بأنماط نقاط منفصلة لكل قناة لونية. تحكم في الزاوية وحجم النقطة وموضع المركز.',
    noise:
      'إضافة ضوضاء عشوائية بنمط حبيبات الفيلم على الخريطة. مفيد للحصول على مظهر تماثلي ذي ملمس أو لتقليل تدرجات الألوان الحادة.',
    triangleBlur:
      'تطبيق تمويه ناعم يشبه التمويه الغاوسي بالتساوي على الخريطة. تحكم في نصف قطر التمويه لضبط درجة النعومة.',
    zoomBlur:
      'إنشاء تمويه حركي شعاعي ينطلق من نقطة مركزية ويحاكي تكبير الكاميرا. اضبط القوة وموضع المركز.',
    tiltShift:
      'محاكاة عدسة إمالة وإزاحة تُموّه المناطق خارج نطاق بؤري فتعطي مظهر نموذج مصغّر. حدّد النطاق البؤري بمواضع البداية والنهاية.',
    edgeWork:
      'إبراز الحواف البنيوية في الصورة بأسلوب رسم الفحم الفني. اضبط نصف قطر الكشف للتحكم في سماكة الخطوط.',
    vignette:
      'تغميق زوايا الخريطة وحوافها لتركيز النظر نحو المنتصف. تحكم في مقدار التغميق ونصف قطر المنطقة الواضحة.',
    magnify:
      'إنشاء عدسة مكبّرة دائرية متراكبة في موضع قابل للضبط. اضبط الحجم ومستوى التكبير وعرض الحد.',
    hexagonalPixelate:
      'استبدال الصورة بشبكة من البلاطات السداسية، تُملأ كل منها بمتوسط لون المنطقة التي تغطيها. اضبط مقياس البلاطة.',
    distanceFog:
      'إخفاء الأجسام البعيدة تدريجيًا في لون الضباب بحسب عمقها عن الكاميرا، مما يعزز الإحساس بالعمق. تحكم في الكثافة ومسافة البداية والمدى ولون الضباب.',
    surfaceFog:
      'عرض ضباب أو ماء عاكس عند ارتفاع محدد. اضبط الارتفاع وسماكة الانتقال والكثافة واللون.'
  },
  layerConfiguration: {
    defaultDescription: 'حساب {property} بناءً على الحقل المحدد',
    howTo: 'الطريقة',
    showColorChart: 'إظهار مخطط الألوان',
    hideColorChart: 'إخفاء مخطط الألوان'
  },
  filterManager: {
    addFilter: 'إضافة مرشّح',
    timeFilterSync: 'مجموعات البيانات المتزامنة',
    timeLayerSync: 'ربط بالخط الزمني للطبقة',
    timeLayerUnsync: 'إلغاء الربط بالخط الزمني للطبقة',
    column: 'العمود',
    timeIntervalEndField: 'وقت الانتهاء',
    timeIntervalEndFieldHint:
      'اختياري. تبقى العناصر مرئية ما دامت نافذة التشغيل تتقاطع مع هذه الفترة الزمنية.',
    filterOut: 'استبعاد',
    filterOutHelp: 'مساعدة الاستبعاد',
    filterOutHint: 'إخفاء الصفوف المطابقة لهذا المرشّح وإبقاء الباقي.',
    timezone: 'المنطقة الزمنية',
    selectTimezone: 'اختر المنطقة الزمنية للعرض',
    timeFormat: 'تنسيق الوقت',
    groupBy: 'التجميع حسب',
    groupByField: 'التجميع حسب الحقل',
    maxGroups: 'أقصى عدد للمجموعات',
    groupOthers: 'تجميع الباقي',
    seriesColors: 'الألوان',
    allGroups: 'الكل'
  },
  datasetTitle: {
    showDataTable: 'إظهار جدول البيانات',
    moreSettings: 'مزيد من الإعدادات',
    removeDataset: 'إزالة مجموعة البيانات',
    rename: 'إعادة تسمية',
    renameDataset: 'إعادة تسمية مجموعة البيانات',
    refreshDataset: 'تحديث مجموعة البيانات',
    refreshFailed: 'تعذّر التحديث',
    missingLocalPMTiles:
      'ملف PMTiles المحلي مفقود. ارفع الملف الأصلي بالاسم نفسه من «إضافة بيانات ← تحميل الملفات» لإظهار مجموعة البيانات هذه.',
    refreshSettings: 'إعدادات التحديث',
    refreshOff: 'إيقاف',
    refresh10s: '10 ث',
    refresh15s: '15 ث',
    refresh1m: 'دقيقة واحدة',
    refresh5m: '5 دقائق',
    refresh15m: '15 دقيقة',
    refreshCustom: 'مخصص'
  },
  datasetOps: {
    replace: 'استبدال',
    groupBy: 'التجميع حسب',
    groupByHelp:
      'أنشئ مجموعات لدمج البيانات بناءً على حقل محدد. ستُضاف النتيجة كمجموعة بيانات جديدة.',
    groupByField: 'التجميع حسب الحقل',
    groupByFieldHelp: 'اختر الحقل المستخدم لإنشاء المجموعات.',
    aggregations: 'التجميعات',
    aggregationRules: 'قواعد التجميع',
    aggregationRulesHelp: 'صف قواعد التجميع لدمج البيانات في كل عمود.',
    join: 'الربط',
    joinHelp:
      'دمج صفوف من مجموعتي بيانات بناءً على حقل مشترك. ستُضاف النتيجة كمجموعة بيانات جديدة.',
    spatialJoin: 'الربط المكاني',
    spatialJoinHelp:
      'دمج أعمدة من مجموعة بيانات إلى أخرى بناءً على علاقتهما المكانية. لإجراء الربط المكاني، اختر الأعمدة الجغرافية في المجموعتين ثم اختر نوع عملية الربط المكاني. ستكون النتيجة مجموعة بيانات مرتبطة جديدة.',
    columnsToInclude: 'الأعمدة المراد تضمينها',
    columnsToIncludeHelp: 'حدد الأعمدة التي ستُضمَّن في مجموعة البيانات المرتبطة وعدّلها.',
    selectAll: 'تحديد الكل',
    unselectAll: 'إلغاء تحديد الكل',
    resultName: 'اسم النتيجة',
    back: 'رجوع',
    run: 'تشغيل',
    cancel: 'إلغاء',
    leftKey: 'المفتاح الأيسر',
    rightKey: 'المفتاح الأيمن',
    leftDataset: 'اليسار',
    leftDatasetHelp: 'اختر مجموعة البيانات المراد ربطها على اليسار',
    leftFieldHelp: 'اختر الحقل المشترك من مجموعة البيانات اليسرى',
    rightDataset: 'اليمين',
    rightDatasetHelp: 'اختر مجموعة البيانات المراد ربطها على اليمين',
    rightFieldHelp: 'اختر الحقل المشترك من مجموعة البيانات اليمنى',
    joinTypeLabel: 'نوع الربط',
    targetDataset: 'مجموعة البيانات الهدف',
    targetDatasetHelp:
      'اختر مجموعة البيانات التي ستحتفظ بصف ناتج واحد لكل عنصر. تُجمَّع العناصر المطابقة من مجموعة بيانات الربط على ذلك الصف.',
    joinDataset: 'مجموعة بيانات الربط',
    joinDatasetHelp:
      'اختر مجموعة البيانات التي ستُدمج في مجموعة البيانات الهدف بناءً على العلاقة المكانية.',
    joinOperation: 'عملية الربط',
    joinOperationHelp:
      'تتقاطع: تشتركان في أي حيز. داخل: الهدف داخل مجموعة الربط بالكامل. تتساوى: تشغلان الحيز نفسه. تعبر: تشتركان في بعض النقاط الداخلية وليس كلها. تتداخل: تشتركان في حيز ولا تحتوي إحداهما الأخرى. تلامس: تشتركان في حد دون الاشتراك في الداخل.',
    geometryColumn: 'عمود الشكل الهندسي',
    leftGeometry: 'الشكل الهندسي الأيسر',
    rightGeometry: 'الشكل الهندسي الأيمن',
    predicate: 'الشرط',
    predicateOption: {
      intersects: 'تتقاطع',
      equals: 'تتساوى',
      crosses: 'تعبر',
      overlaps: 'تتداخل',
      within: 'داخل',
      touches: 'تلامس'
    },
    predicateHelp: {
      intersects: 'صحيح عندما تشترك الأشكال الهندسية في أي جزء من الداخل أو الحد.',
      equals: 'صحيح عندما تشغل الأشكال الهندسية الحيز نفسه.',
      crosses:
        'صحيح عندما تشترك الأشكال الهندسية في حيز داخلي ولا يحتوي أيٌّ منها الآخر، وغالبًا يكون ذلك خطًا يعبر مضلعًا أو خطًا آخر.',
      overlaps:
        'صحيح عندما تشترك الأشكال الهندسية في حيز داخلي، ولها البُعد نفسه، ولا يحتوي أيٌّ منها الآخر.',
      within: 'صحيح عندما يكون الشكل الهندسي الهدف داخل شكل الربط بالكامل.',
      touches: 'صحيح عندما تشترك الأشكال الهندسية في حد دون الاشتراك في داخلها.'
    },
    joinType: {
      left: 'يسار',
      inner: 'داخلي',
      full: 'كامل',
      leftHelp: 'الربط الأيسر: يعيد جميع الصفوف من اليسار، والصفوف المطابقة من اليمين.',
      innerHelp: 'الربط الداخلي: يعيد الصفوف التي لها قيم متطابقة في الجانبين.',
      fullHelp: 'الربط الكامل: يعيد جميع الصفوف عند وجود تطابق في اليسار أو اليمين.'
    },
    aggregation: {
      count: 'العدد',
      sum: 'المجموع',
      average: 'المتوسط',
      maximum: 'الأقصى',
      minimum: 'الأدنى',
      median: 'الوسيط',
      countUnique: 'القيم الفريدة',
      merge: 'الدمج'
    },
    centroids: 'تحويل المضلعات إلى نقاط مركزية',
    centroidsHelp:
      'إنشاء نقطة لكل صف عند النقطة المركزية لشكله الهندسي. تُضاف النتيجة كمجموعة بيانات جديدة تحتوي على عمودي خط العرض وخط الطول.',
    centroidsGeometryHelp:
      'العمود الذي يحتوي على الأشكال المراد تحويلها. تستخدم المضلعات مركز المساحة، وقد يقع خارج الشكل المقعر. تبقى الصفوف التي لا تحتوي على شكل هندسي صالح بإحداثيات فارغة.',
    suitability: 'تحليل الملاءمة',
    suitabilityHelp:
      'ترتيب الصفوف حسب مجموع موزون لأعمدة رقمية. تُضاف النتيجة كمجموعة بيانات جديدة تحتوي على عمود للنتيجة. تُلوَّن الطبقة الجديدة بحسب هذا العمود عند الإمكان.',
    suitabilityWeights: 'الحقول والأوزان',
    suitabilityWeightsHelp:
      'اختر الأعمدة الرقمية التي تساهم في النتيجة ومدى أهمية كل منها. تكون نتيجة الصف فارغة عند فقدان قيمة في أي عمود محدد.',
    suitabilityStandardization: 'خيارات التقييم',
    suitabilityStandardizationHelp:
      'توحيد المقاييس يضع الأعمدة المقيسة بمقاييس مختلفة على أساس قابل للمقارنة قبل دمجها.',
    weightStandardization: 'توحيد مقياس الأوزان',
    dataStandardization: 'توحيد مقياس البيانات',
    scoreColumn: 'عمود النتيجة',
    weightStandardizationOption: {
      raw: 'خام',
      normalize: 'تطبيع'
    },
    dataStandardizationOption: {
      raw: 'خام',
      range: 'نطاق',
      zScore: 'الدرجة المعيارية Z'
    }
  },
  datasetInfo: {
    rowCount: 'عدد الصفوف: {rowCount}',
    vectorTile: 'بلاطات متجهة',
    rasterTile: 'بلاطات نقطية',
    wmsTile: 'بلاطات WMS',
    arcgisImage: 'صورة ArcGIS',
    tile3d: 'بلاطات ثلاثية الأبعاد',
    bitmap: 'صورة نقطية',
    zarr: 'Zarr',
    remoteFile: 'عدد الصفوف: {rowCount} (عن بُعد)',
    refreshInterval: 'التحديث',
    refreshCustomSeconds: 'ثوانٍ',
    refreshing: 'جارٍ التحديث…',
    refreshingPercent: 'جارٍ التحديث {percent}%'
  },
  tooltip: {
    hideLayer: 'إخفاء الطبقة',
    showLayer: 'إظهار الطبقة',
    layerHiddenByGroup: 'أظهر مجموعة الطبقات أولًا',
    hideFeature: 'إخفاء العنصر',
    showFeature: 'إظهار العنصر',
    hide: 'إخفاء',
    show: 'إظهار',
    removeLayer: 'إزالة الطبقة',
    duplicateLayer: 'تكرار الطبقة',
    zoomToLayer: 'التكبير إلى الطبقة',
    resetAfterError: 'محاولة تفعيل الطبقة بعد حدوث خطأ',
    layerSettings: 'إعدادات الطبقة',
    moreOptions: 'مزيد من الخيارات',
    createLayerGroup: 'إنشاء مجموعة طبقات',
    removeLayerGroup: 'إزالة المجموعة',
    removeLayerGroupNamed: 'إزالة المجموعة {name}',
    toggleLayerGroupVisibility: 'إظهار المجموعة أو إخفاؤها',
    showLayerGroupNamed: 'إظهار المجموعة {name}',
    toggleLayerGroupContent: 'إظهار محتوى المجموعة أو إخفاؤه',
    layerGroupContentNamed: 'إظهار الطبقات في المجموعة {name}',
    interactionSettings: 'إعدادات التفاعل',
    closePanel: 'إغلاق اللوحة الحالية',
    floatingFilter: 'إظهار المرشّح العائم أو إخفاؤه',
    switchToDualView: 'التبديل إلى عرض الخريطة المزدوج',
    selectSplitMode: 'اختيار وضع عرض الخريطة',
    singleView: 'مفرد',
    dualView: 'مزدوج',
    swipeView: 'سحب',
    showLegend: 'إظهار مفتاح الخريطة',
    showMapInfo: 'إظهار معلومات الخريطة',
    hideMapInfo: 'تصغير معلومات الخريطة',
    disable3DMap: 'تعطيل الخريطة ثلاثية الأبعاد',
    globeMap: 'خريطة الكرة الأرضية',
    disableGlobeMap: 'تعطيل خريطة الكرة الأرضية',
    viewMode: 'وضع العرض',
    top: 'من الأعلى',
    DrawOnMap: 'الرسم على الخريطة',
    copyAllSketches: 'نسخ كل الرسومات إلى الحافظة بتنسيق GeoJSON',
    convertToLayer: 'تحويل الرسومات إلى طبقة GeoJSON جديدة ومسح الرسم',
    selectLocale: 'اختيار اللغة',
    switchToLightTheme: 'التبديل إلى السمة الفاتحة',
    switchToDarkTheme: 'التبديل إلى السمة الداكنة',
    switchToSpaceTheme: 'التبديل إلى سمة الفضاء',
    enterFullscreen: 'دخول وضع ملء الشاشة',
    exitFullscreen: 'الخروج من وضع ملء الشاشة',
    showAiAssistantPanel: 'إظهار المساعد الذكي',
    hideAiAssistantPanel: 'إخفاء المساعد الذكي',
    hideLayerPanel: 'إخفاء لوحة الطبقات',
    showLayerPanel: 'إظهار لوحة الطبقات',
    moveToTop: 'النقل إلى أعلى طبقات البيانات',
    selectBaseMapStyle: 'اختيار نمط الخريطة الأساسية',
    removeBaseMapStyle: 'إزالة نمط الخريطة الأساسية',
    delete: 'حذف',
    timePlayback: 'تشغيل الخط الزمني',
    timeFilterSync: 'إضافة مرشّح متزامن',
    cloudStorage: 'التخزين السحابي',
    '3DMap': 'خريطة ثلاثية الأبعاد',
    animationByWindow: 'نافذة زمنية متحركة',
    animationByIncremental: 'نافذة زمنية تراكمية تدريجية',
    animationByInterval: 'خطوة حسب الفاصل الزمني',
    movingWindow: 'نافذة متحركة',
    cumulativeWindow: 'تراكمي',
    singleInterval: 'فاصل زمني واحد',
    loopPlayback: 'تكرار التشغيل',
    previousInterval: 'الفاصل الزمني السابق',
    nextInterval: 'الفاصل الزمني التالي',
    speed: 'السرعة',
    play: 'تشغيل',
    pause: 'إيقاف مؤقت',
    reset: 'إعادة التعيين',
    export: 'تصدير',
    videoExport: 'تصدير الفيديو',
    settings: 'الإعدادات',
    timeLayerSync: 'ربط بالخط الزمني للطبقة',
    timeLayerUnsync: 'إلغاء الربط بالخط الزمني للطبقة',
    syncTimelineStart: 'بداية الإطار الزمني للمرشّح الحالي',
    syncTimelineEnd: 'نهاية الإطار الزمني للمرشّح الحالي',
    showEffectPanel: 'إظهار لوحة التأثيرات',
    hideEffectPanel: 'إخفاء لوحة التأثيرات',
    showChartPanel: 'إظهار المخططات',
    hideChartPanel: 'إخفاء المخططات',
    showAnnotationPanel: 'إظهار التعليقات التوضيحية',
    hideAnnotationPanel: 'إخفاء التعليقات التوضيحية',
    removeAnnotation: 'إزالة التعليق التوضيحي',
    duplicateAnnotation: 'تكرار التعليق التوضيحي',
    hideAnnotation: 'إخفاء التعليق التوضيحي',
    showAnnotation: 'إظهار التعليق التوضيحي',
    annotationSettings: 'إعدادات التعليق التوضيحي',
    removeEffect: 'إزالة التأثير',
    disableEffect: 'تعطيل التأثير',
    effectSettings: 'إعدادات التأثير',
    chartSettings: 'إعدادات المخطط',
    removeChart: 'إزالة المخطط',
    pinChart: 'تثبيت المخطط',
    unpinChart: 'إلغاء تثبيت المخطط',
    showChartCaption: 'إظهار التسمية التوضيحية',
    hideChartCaption: 'إخفاء التسمية التوضيحية',
    editLayerJson: 'تعديل JSON الطبقة',
    editFilterJson: 'تعديل JSON المرشّح',
    editEffectJson: 'تعديل JSON التأثير',
    editViewportJson: 'تعديل JSON منفذ العرض',
    editAnimationJson: 'تعديل JSON الحركة',
    editChartJson: 'تعديل JSON المخطط'
  },
  toolbar: {
    exportImage: 'تصدير الصورة',
    exportData: 'تصدير البيانات',
    exportMap: 'تصدير الخريطة',
    exportVideo: 'تصدير الفيديو',
    shareMapURL: 'مشاركة رابط الخريطة',
    saveMap: 'حفظ الخريطة',
    select: 'تحديد',
    point: 'نقطة',
    line: 'خط',
    polygon: 'مضلع',
    rectangle: 'مستطيل',
    circle: 'دائرة',
    lasso: 'لاسو',
    copyAll: 'نسخ الكل',
    convertToLayer: 'تحويل إلى\nطبقة',
    hide: 'إخفاء',
    show: 'إظهار',
    ...LOCALES
  },
  editor: {
    filterLayer: 'تصفية الطبقات',
    filterLayerDisabled: 'لا يمكن استخدام الأشكال الهندسية غير المضلعة في التصفية',
    copyGeometry: 'نسخ الشكل الهندسي',
    bandMeans: 'متوسطات الحزم',
    bandMeansOfLayer: 'متوسطات حزم الطبقة {layerName}',
    bandMeansCoverage: 'متوسط {count, number} من البكسلات المحمّلة داخل الرسم.',
    noBandMeans: 'لا توجد بكسلات محمّلة من الطبقة النقطية داخل الرسم.',
    extractData: 'استخراج البيانات',
    extractFromLayer: 'من الطبقة {layerName}',
    editProperties: 'تعديل الخصائص',
    propertyName: 'الخاصية',
    propertyValue: 'القيمة',
    removeProperty: 'إزالة الخاصية',
    polygonFilter: 'مرشّح المضلع',
    noLayersToFilter: 'لا توجد طبقات للتصفية',
    noLayersToExtract: 'لا توجد طبقات للاستخراج'
  },
  chartPanel: {
    add: 'إضافة',
    addChart: 'إضافة مخطط',
    selectType: 'اختر نوع المخطط',
    empty: 'أضف مخططًا لتلخيص بيانات الخريطة الحالية.',
    dataset: 'مجموعة البيانات',
    layer: 'الطبقة',
    field: 'الحقل',
    xAxis: 'المحور X',
    yAxis: 'المحور Y',
    value: 'القيمة',
    idField: 'حقل معرّف العنصر',
    aggregation: 'التجميع',
    period: 'الفترة',
    color: 'اللون',
    colorBy: 'التلوين حسب',
    colors: 'الألوان',
    options: 'الخيارات',
    pinned: 'مثبّت',
    formatTicks: 'تنسيق العلامات',
    applyFilters: 'تطبيق مرشّحات الخريطة',
    crossFilter: 'التصفية المتقاطعة للخريطة',
    configure: 'تهيئة'
  },
  exportVideoModal: {
    animation: 'الحركة',
    settings: 'الإعدادات'
  },
  modal: {
    title: {
      deleteDataset: 'حذف مجموعة البيانات',
      addDataToMap: 'إضافة بيانات إلى الخريطة',
      replaceDataset: 'استبدال مجموعة البيانات',
      exportImage: 'تصدير الصورة',
      exportData: 'تصدير البيانات',
      exportMap: 'تصدير الخريطة',
      exportVideo: 'تصدير الفيديو',
      addCustomMapboxStyle: 'إضافة نمط خريطة مخصص',
      saveMap: 'حفظ الخريطة',
      shareURL: 'مشاركة الرابط'
    },
    button: {
      delete: 'حذف',
      download: 'تنزيل',
      export: 'تصدير',
      addStyle: 'إضافة النمط',
      save: 'حفظ',
      defaultCancel: 'إلغاء',
      defaultConfirm: 'تأكيد',
      replace: 'استبدال'
    },
    exportFileName: {
      title: 'اسم الملف',
      subtitle: 'تتم إضافة نوع الملف تلقائيًا.',
      placeholder: 'kepler.gl'
    },
    exportImage: {
      ratioTitle: 'النسبة',
      ratioDescription: 'اختر النسبة المناسبة لمختلف الاستخدامات.',
      ratioOriginalScreen: 'الشاشة الأصلية',
      ratioCustom: 'مخصصة',
      ratio4_3: '4:3',
      ratio16_9: '16:9',
      resolutionTitle: 'الدقة',
      resolutionDescription: 'الدقة العالية أفضل للطباعة.',
      resolutionPlaceholder: 'اختر الدقة...',
      customWidth: 'العرض (بكسل)',
      customHeight: 'الارتفاع (بكسل)',
      applyDimensions: 'تحديث المعاينة',
      customResolutionLimits:
        'أدخل عددًا صحيحًا من البكسلات، من 1 إلى {edge, number} لكل جانب وبحد أقصى {pixels, number} إجمالًا.',
      customDimensionMin: 'أدخل بكسلًا واحدًا على الأقل.',
      customDimensionMax: 'أدخل {edge, number} بكسلًا على الأكثر.',
      customDimensionInteger: 'أدخل عددًا صحيحًا من البكسلات.',
      customDimensionArea: 'قلّل العرض أو الارتفاع للبقاء ضمن {pixels, number} بكسل إجمالًا.',
      optionsTitle: 'الخيارات',
      transparentBackground: 'خلفية شفافة',
      transparentBackgroundHelp: 'إخفاء الخريطة الأساسية',
      mapLegendTitle: 'مفتاح الخريطة',
      mapLegendAdd: 'إضافة مفتاح الخريطة إلى الصورة',
      chartsTitle: 'المخططات',
      chartsAdd: 'إضافة المخططات على الخريطة',
      preparingPreview: 'جارٍ تجهيز معاينة الصورة. التنزيل غير متاح حتى تصبح جاهزة.'
    },
    exportVideo: {
      animation: 'الحركة',
      settings: 'الإعدادات'
    },
    exportData: {
      datasetTitle: 'مجموعة البيانات',
      datasetSubtitle: 'اختر مجموعات البيانات التي تريد تصديرها',
      allDatasets: 'الكل',
      dataTypeTitle: 'نوع البيانات',
      dataTypeSubtitle: 'اختر نوع البيانات التي تريد تصديرها',
      filterDataTitle: 'تصفية البيانات',
      filterDataSubtitle: 'يمكنك تصدير البيانات الأصلية أو البيانات المصفّاة',
      filteredData: 'البيانات المصفّاة',
      unfilteredData: 'البيانات غير المصفّاة',
      fileCount:
        '{fileCount, plural, zero {لا توجد ملفات} one {ملف واحد} two {ملفان} few {# ملفات} many {# ملفًا} other {# ملف}}',
      rowCount: 'عدد الصفوف: {rowCount}',
      tiledDatasetWarning: '* تصدير البيانات غير مدعوم لمجموعات البيانات المقسّمة إلى بلاطات'
    },
    dataTable: {
      addColumn: 'إضافة عمود',
      columnName: 'اسم العمود',
      sqlExpression: 'تعبير SQL',
      sqlExpressionHelp: 'أي تعبير SQL في DuckDB يُرجع قيمة واحدة لكل صف، مثل price / area',
      calculating: 'جارٍ الحساب...',
      show: 'إظهار',
      allData: 'كل البيانات',
      filteredData: 'البيانات المصفّاة',
      sortColumn: 'فرز {column}',
      formatColumn: 'تنسيق {column}',
      columnOptions: 'خيارات {column}',
      sortedAscending: 'مرتّب تصاعديًا',
      sortedDescending: 'مرتّب تنازليًا',
      rowCount:
        '{rowCount, plural, zero {لا توجد صفوف} one {صف واحد} two {صفان} few {# صفوف} many {# صفًا} other {# صف}}'
    },
    deleteData: {
      warning: 'ستحذف مجموعة البيانات هذه، وسيؤثر ذلك في الطبقات (العدد: {length})',
      syncedRangeReset:
        'سيؤدي حذف مجموعة البيانات هذه إلى إعادة تعيين المرشّح الرقمي المتزامن إلى النطاق المتبقي بالكامل.'
    },
    addStyle: {
      publishTitle:
        '2. إذا أدخلت رابط نمط Mapbox في الخطوة 1، فانشر نمطك على mapbox أو قدّم رمز وصول. (اختياري)',
      publishSubtitle1: 'يمكنك إنشاء نمط خريطة خاص بك في',
      publishSubtitle2: 'ثم',
      publishSubtitle3: 'نشره',
      publishSubtitle4: 'للاستخدام.',
      publishSubtitle5: 'لاستخدام نمط خاص، الصق',
      publishSubtitle6: 'رمز الوصول',
      publishSubtitle7: 'هنا. *kepler.gl تطبيق يعمل من جهة العميل، وتبقى البيانات في متصفحك.',
      exampleToken: 'مثال: pk.abcdefg.xxxxxx',
      pasteTitle: '1. الصق رابط النمط',
      pasteSubtitle0: 'يمكن أن يكون الرابط',
      pasteSubtitle1: 'ما هو',
      pasteSubtitle2: 'رابط نمط Mapbox',
      pasteSubtitle3: 'أو ملف style.json وفق',
      pasteSubtitle4: 'مواصفات Mapbox GL Style',
      namingTitle: '3. سمِّ نمطك'
    },
    shareMap: {
      title: 'مشاركة الخريطة',
      shareUriTitle: 'رابط مشاركة الخريطة',
      shareUriSubtitle: 'إنشاء رابط للخريطة لمشاركته مع الآخرين',
      cloudTitle: 'التخزين السحابي',
      cloudSubtitle: 'سجّل الدخول وارفع بيانات الخريطة إلى مساحة التخزين السحابي الشخصية الخاصة بك',
      shareDisclaimer:
        'سيحفظ kepler.gl بيانات خريطتك في مساحة التخزين السحابي الشخصية الخاصة بك، ولا يمكن الوصول إلى خريطتك وبياناتك إلا لمن لديهم الرابط. يمكنك تعديل ملف البيانات أو حذفه في حسابك السحابي في أي وقت.',
      gotoPage: 'الانتقال إلى صفحة Kepler.gl الخاصة بك على {currentProvider}'
    },
    statusPanel: {
      mapUploading: 'جارٍ رفع الخريطة',
      error: 'خطأ'
    },
    saveMap: {
      title: 'التخزين السحابي',
      subtitle: 'سجّل الدخول لحفظ الخريطة في مساحة التخزين السحابي الشخصية الخاصة بك'
    },
    providerSelect: {
      disclaimer:
        'تسجّل الدخول بحسابك الخاص. تُخزَّن الخرائط في مساحة التخزين السحابي الشخصية لدى المزوّد الذي تختاره، وليس على Kepler.gl.'
    },
    exportMap: {
      formatTitle: 'تنسيق الخريطة',
      formatSubtitle: 'اختر تنسيق التصدير',
      formatHelpLabel: 'حول تنسيقي HTML و JSON',
      formatHtmlHelp: 'خريطة تفاعلية مستقلة يمكنك فتحها في المتصفح.',
      formatJsonHelp: 'بيانات الخريطة وتهيئتها التي يمكنك إعادة فتحها في kepler.gl.',
      destinationTitle: 'الوجهة',
      localPMTilesNotice:
        'تبقى ملفات PMTiles المحلية على جهازك. بعد فتح الخريطة المصدَّرة، استخدم «إضافة بيانات ← تحميل الملفات» لإعادة إضافة الملفات بأسمائها الأصلية.',
      mapDetailsTitle: 'تفاصيل الخريطة',
      nameTitle: 'الاسم',
      descriptionTitle: 'الوصف',
      appNameTitle: 'اسم التطبيق',
      appNameColorTitle: 'لون اسم التطبيق',
      appWebsiteTitle: 'الموقع الإلكتروني',
      appIconTitle: 'رابط الأيقونة',
      appIconHelpLabel: 'متطلبات الأيقونة',
      appIconHelp:
        'استخدم رابط HTTP(S) مباشرًا ومتاحًا للعامة يشير إلى صورة مثل SVG أو PNG. تتسع الأيقونات ضمن 22 × 15 بكسل وتحافظ على نسبها. يُفضّل استخدام خلفية شفافة. اتركه فارغًا لاستخدام أيقونة kepler.gl الافتراضية.',
      brandingPreviewTitle: 'المعاينة',
      includeApiKeysTitle: 'مفاتيح API للطبقات',
      includeApiKeys: 'تضمين مفاتيح API للطبقات',
      includeApiKeysHelpLabel: 'حول مفاتيح API للطبقات',
      includeApiKeysSubtitle:
        'عند إلغاء التحديد، تُزال رموز الوصول المخزنة في الطبقات من الملف المصدَّر.',
      exposedKeys:
        'تحتوي هذه العناصر على مفاتيح وصول يمكن لأي شخص لديه الملف المصدَّر قراءتها: {names}.',
      html: {
        selection: 'تصدير خريطتك إلى ملف html تفاعلي.',
        localPMTilesEditMode: 'اختر «{mode}» قبل التصدير لتفعيل الرفع في خريطة HTML.',
        tokenTitle: 'رمز وصول Mapbox',
        tokenSubtitle: 'استخدم رمز وصول Mapbox الخاص بك في ملف html (اختياري)',
        tokenPlaceholder: 'الصق رمز وصول Mapbox الخاص بك',
        tokenMisuseWarning:
          '* إذا لم تقدّم رمزك الخاص، فقد يتعذّر عرض الخريطة في أي وقت عندما نستبدل رمزنا لتفادي إساءة الاستخدام.',
        tokenSecurityWarning:
          '* تحذير: سيُضمَّن رمز Mapbox الخاص بك في ملف HTML المصدَّر. يمكن لأي شخص يملك هذا الملف رؤية رمزك واستخدامه. استخدم رمزًا محدود النطاق مع قيود على عناوين URL إن أمكن.',
        tokenSharedNotice:
          'إذا كانت هذه الخريطة تستخدم Mapbox ولم تقدّم رمزك الخاص، فقد تتوقف عن العرض عند تغيير الرمز المشترك.',
        tokenEmbeddedNotice:
          'سيكون رمز Mapbox الخاص بك مرئيًا لأي شخص يملك ملف HTML المصدَّر. استخدم رمزًا محدود النطاق مع قيود على عناوين URL.',
        tokenDisclaimer: 'يمكنك تغيير رمز Mapbox لاحقًا باتباع التعليمات التالية: ',
        tokenUpdate: 'تعرّف على كيفية تحديث الرمز.',
        modeTitle: 'وضع الخريطة',
        modeSubtitle1: 'اختر ما يمكن للمشاهدين فعله.',
        modeSubtitle2: 'معرفة المزيد',
        modeHelpLabel: 'حول أوضاع الخريطة',
        modeReadHelp: 'يخفي عناصر التحرير، ولا يزال بإمكان المشاهدين استكشاف الخريطة.',
        modeEditHelp: 'يُظهر عناصر التحرير ليتمكن المشاهدون من تغيير الخريطة.',
        modeDescription: 'السماح للمستخدمين بالتحكم في الخريطة: {mode}',
        read: 'عرض فقط',
        edit: 'عرض وتحرير'
      },
      publish: {
        title: 'النشر على الويب',
        subtitle: 'أنشئ صفحة عامة في حسابك الخاص.',
        helpLabel: 'حول النشر',
        howTitle: 'كيف يعمل',
        howHelp:
          'سجّل الدخول إلى خدمة استضافة، مثل Hugging Face. يرسل متصفحك الصفحة مباشرةً إلى حسابك هناك، حيث يمكن لأي شخص فتحها، ولا يحتفظ kepler.gl بأي نسخة.',
        whatTitle: 'ما الذي يُنشر',
        whatHelp:
          'الصفحة التفاعلية نفسها الناتجة عن تصدير HTML: جميع البيانات المحمّلة، بما فيها الصفوف التي تخفيها عوامل التصفية، مع الطبقات وإعدادات الخريطة واسمها ووصفها. أما الملفات البعيدة المرتبطة بالخريطة فتُنشر كروابط.',
        keysTitle: 'مفاتيح الوصول',
        keysHelp:
          'تتضمن الصفحة أيضًا رمز Mapbox الخاص بك إذا أدخلته، ورموز أنماط الخريطة المخصصة وأي مفاتيح موجودة في عناوين مجموعات المربعات أو الملفات أو أنماط الخريطة. لا يتحكم خيار «تضمين مفاتيح API للطبقات» إلا في الرموز المُدخلة بشكل منفصل للمربعات ثلاثية الأبعاد.',
        afterTitle: 'بعد النشر',
        afterHelp:
          'يمكنك العثور على الصفحة لاحقًا في حسابك في خدمة الاستضافة (في Hugging Face ضمن Spaces). لا تظهر التغييرات على الخريطة في الصفحة حتى تنشرها مرة أخرى. قد تبقى الإصدارات المستبدلة في سجل الصفحة. لإزالة البيانات نهائيًا، احذف الصفحة من حسابك في خدمة الاستضافة.',
        warning:
          'يمكن لأي شخص فتح الصفحة المنشورة وقراءة جميع بيانات الخريطة، بما في ذلك رمز Mapbox أو مفاتيح API للطبقات إن وُجدت في التصدير.',
        tokenRequired:
          'تستخدم هذه الخريطة خريطة أساس من Mapbox. أدخل رمز وصول Mapbox الخاص بك أعلاه لنشرها.',
        exposedKeys: 'تحتوي هذه العناصر على مفاتيح وصول ستصبح عامة: {names}.',
        publish: 'نشر',
        conflict: 'لديك صفحة بهذا الاسم بالفعل. استبدلها، أو غيّر اسم الملف لنشر صفحة منفصلة.',
        replace: 'استبدال الصفحة',
        published: 'نُشرت خريطتك',
        manage: 'إدارة الصفحة'
      },
      json: {
        configTitle: 'تهيئة الخريطة',
        configDisclaimer:
          'ستُضمَّن تهيئة الخريطة في ملف Json. إذا كنت تستخدم kepler.gl في تطبيقك الخاص، فيمكنك نسخ هذه التهيئة وتمريرها إلى ',
        selection:
          'تصدير بيانات الخريطة الحالية وتهيئتها في ملف Json واحد. يمكنك لاحقًا فتح الخريطة نفسها برفع هذا الملف إلى kepler.gl.',
        disclaimer:
          '* ترتبط تهيئة الخريطة بمجموعات البيانات المحمّلة. يُستخدم ‘dataId’ لربط الطبقات والمرشّحات والتلميحات بمجموعة بيانات محددة. عند تمرير هذه التهيئة إلى addDataToMap، تأكد من تطابق معرّف مجموعة البيانات مع قيم dataId في هذه التهيئة.'
      }
    },
    loadingDialog: {
      loading: 'جارٍ التحميل...'
    },
    replaceDataset: {
      removeOriginal: 'إزالة {datasetName}',
      removeOriginalHint:
        'تنتقل الطبقات والمرشّحات إلى مجموعة البيانات الجديدة. تُزال مجموعة البيانات الأصلية من الخريطة.'
    },
    loadData: {
      upload: 'تحميل الملفات',
      tileset: 'مجموعة البلاطات',
      pasteData: 'لصق',
      pasteLabel: 'لصق البيانات',
      pasteHelp:
        'التنسيقات المدعومة: <strong>GeoJSON</strong>، و <strong>CSV</strong> مع رؤوس الأعمدة، و<strong>معرّفات خلايا H3</strong> مفصولة بفواصل أو مسافات.',
      pasteHelpWithoutH3:
        'التنسيقات المدعومة: <strong>GeoJSON</strong> و <strong>CSV</strong> مع رؤوس الأعمدة.',
      pasteCsvLabel: 'CSV الملصوق',
      pasteGeojsonLabel: 'GeoJSON الملصوق',
      pasteInvalidCsv: 'أدخل CSV يحتوي على رؤوس الأعمدة وصف بيانات واحد على الأقل.',
      pasteInvalidGeojson: 'أدخل GeoJSON صالحًا يحتوي على شكل هندسي واحد على الأقل.',
      pasteH3Unavailable: 'قوائم معرّفات خلايا H3 غير مفعّلة في هذا التطبيق.',
      h3Label: 'معرّفات خلايا H3',
      h3Invalid:
        '{count, plural, zero {لا توجد معرّفات خلايا H3 غير صالحة} one {معرّف خلية H3 واحد غير صالح} two {معرّفا خلية H3 غير صالحين} few {# معرّفات خلايا H3 غير صالحة} many {# معرّفًا لخلايا H3 غير صالحة} other {# معرّف لخلايا H3 غير صالحة}}: {examples}',
      pasteTooLong: 'الصق {limit, number} حرف على الأكثر في كل مرة.',
      storageShort: 'من التخزين',
      storage: 'تحميل من التخزين',
      autoCreateLayers: 'إنشاء الطبقات تلقائيًا',
      autoCreateLayersInfo:
        'سيكتشف kepler.gl الطبقات تلقائيًا إذا كانت أسماء الأعمدة في ملفك تتبع أعراف تسمية معينة.',
      processingLayers: 'جارٍ معالجة البيانات للطبقات',
      readyToAdd: 'جاهز للإضافة',
      copyError: 'نسخ الخطأ',
      copied: 'تم النسخ'
    },
    tripInfo: {
      title: 'إنشاء رحلات من GeoJson',
      titleTable: 'إنشاء رحلات من قائمة نقاط',
      description1:
        'لتحريك المسار، يجب أن تحتوي بيانات GeoJSON على `LineString` في الشكل الهندسي للعنصر، ويجب أن تحتوي إحداثيات LineString على 4 عناصر بالصيغة التالية\n```json\n[longitude, latitude, altitude, timestamp]\n```\nالعنصر الرابع هو طابع زمني. تشمل صيغ الطابع الزمني الصالحة توقيت يونكس بالثواني مثل `1564184363` أو بالملّي ثانية مثل `1564184363000`.',
      descriptionTable1:
        'يمكن إنشاء الرحلات بدمج قائمة نقاط من خطوط العرض والطول، وفرزها حسب الطوابع الزمنية، وتجميعها حسب المعرّفات الفريدة.',
      example: 'مثال GeoJSON',
      exampleTable: 'مثال CSV'
    },
    polygonInfo: {
      title: 'إنشاء طبقة مضلعات من عنصر GeoJSON',
      titleTable: 'إنشاء مسار من نقاط',
      description:
        'يمكن إنشاء مضلع من\n__1. مجموعة عناصر GeoJSON (Feature Collection)__\n__2. ملف CSV يحتوي على عمود شكل هندسي__\n\n### 1. إنشاء مضلع من ملف GeoJSON\n\nعند رفع ملف GeoJSON يحتوي على FeatureCollection، تُنشأ طبقة مضلعات تلقائيًا\n\nمثال GeoJSON\n```json\n{\n  "type": "FeatureCollection",\n  "features": [{\n      "type": "Feature",\n      "geometry": {\n          "type": "Point",\n          "coordinates": [102.0, 0.5]\n      },\n      "properties": {\n          "prop0": "value0"\n      }\n  }, {\n      "type": "Feature",\n      "geometry": {\n          "type": "LineString",\n          "coordinates": [\n              [102.0, 0.0],\n              [103.0, 1.0],\n              [104.0, 0.0],\n              [105.0, 1.0]\n          ]\n      },\n      "properties": {\n        "prop0": "value0"\n      }\n  }]\n}\n```\n\n### 2. إنشاء مضلع من عمود شكل هندسي في جدول CSV\nيمكن تضمين الأشكال الهندسية (المضلعات والنقاط والخطوط وغيرها) في CSV كنص بتنسيق `GeoJSON` أو `WKT`.\n\n#### 2.1 نص `GeoJSON`\nمثال data.csv مع نص `GeoJSON`\n```txt\nid,_geojson\n1,"{""type"":""Polygon"",""coordinates"":[[[-74.158491,40.835947],[-74.157914,40.83902]]]}"\n```\n\n#### 2.2 نص `WKT`\nمثال data.csv مع نص `WKT`\nصُمّم تمثيل [النص المعروف (WKT)](https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format) لقيم الأشكال الهندسية لتبادل البيانات الهندسية بصيغة ASCII.\n\nمثال data.csv مع WKT\n```txt\nid,_geojson\n1,"POLYGON((0 0,10 0,10 10,0 10,0 0),(5 5,7 5,7 7,5 7, 5 5))"\n```\n',
      descriptionTable:
        'يمكن إنشاء المسارات بدمج قائمة نقاط من خطوط العرض والطول، وفرزها حسب حقل ترتيب (مثل الطابع الزمني)، وتجميعها حسب المعرّفات الفريدة.\n\n  ### أعمدة الطبقة:\n  - **id**: - *مطلوب*&nbsp;- يُستخدم عمود `id` لتجميع النقاط. تُدمج النقاط ذات المعرّف نفسه في مسار واحد.\n  - **lat**: - *مطلوب*&nbsp;- خط عرض النقطة\n  - **lon**: - *مطلوب*&nbsp;- خط طول النقطة\n  - **alt**: - *اختياري*&nbsp;- ارتفاع النقطة\n  - **sort by**: - *اختياري*&nbsp;- يُستخدم عمود `sort by` لفرز النقاط، وإذا لم يُحدَّد فتُفرز النقاط حسب ترتيب الصفوف.\n',
      exampleTable: 'مثال CSV'
    },
    iconInfo: {
      title: 'كيفية رسم الأيقونات',
      description1:
        'في ملف CSV الخاص بك، أنشئ عمودًا واكتب فيه اسم الأيقونة التي تريد رسمها. يمكنك ترك الخلية فارغة إذا كنت لا تريد ظهور الأيقونة لبعض النقاط. عندما يكون اسم العمود',
      code: 'icon',
      description2: '، سينشئ kepler.gl طبقة أيقونات لك تلقائيًا.',
      example: 'مثال:',
      icons: 'الأيقونات'
    },
    storageMapViewer: {
      lastModified: 'آخر تعديل منذ {lastUpdated}',
      back: 'رجوع'
    },
    overwriteMap: {
      title: 'جارٍ حفظ الخريطة...',
      alreadyExists: 'موجودة بالفعل في {mapSaved}. هل تريد استبدالها؟'
    },
    loadStorageMap: {
      back: 'رجوع',
      goToPage: 'الانتقال إلى صفحة Kepler.gl الخاصة بك على {displayName}',
      storageMaps: 'التخزين / الخرائط',
      noSavedMaps: 'لا توجد خرائط محفوظة بعد',
      searchMaps: 'ابحث في الخرائط المحفوظة بالعنوان',
      noMatchingMaps: 'لا توجد خرائط محفوظة تطابق بحثك',
      foursquareStorageMessage:
        'تظهر هنا فقط الخرائط المحفوظة عبر Kepler.gl > حفظ > خيار تخزين Foursquare'
    }
  },
  header: {
    visibleLayers: 'الطبقات المرئية',
    layerLegend: 'مفتاح الخريطة',
    annotations: 'التعليقات التوضيحية',
    charts: 'المخططات'
  },
  interactions: {
    tooltip: 'التلميح',
    brush: 'الفرشاة',
    coordinate: 'الإحداثيات',
    annotation: 'التعليقات التوضيحية',
    addAnnotation: 'إضافة تعليق توضيحي',
    measureDistance: 'قياس المسافة',
    showAnnotations: 'إظهار التعليقات التوضيحية',
    hideAnnotations: 'إخفاء التعليقات التوضيحية',
    copyCoordinate: 'نسخ الإحداثيات',
    coordinateCopied: 'تم النسخ',
    locationInfo: 'معلومات الموقع',
    locationInfoLoading: 'جارٍ البحث عن الموقع…',
    locationInfoEmpty: 'لم يتم العثور على موقع',
    locationInfoError: 'فشل البحث. حاول مرة أخرى',
    copyLocation: 'نسخ الموقع',
    geocoder: 'الترميز الجغرافي',
    mapInfo: 'معلومات الخريطة',
    additionalAttributions: 'الإسناد الإضافي',
    attributionLabel: 'تسمية الإسناد',
    attributionDetails: 'رابط أو معلومات إضافية (اختياري)',
    addAttribution: 'إضافة إسناد',
    editAttribution: 'تعديل {title}',
    removeAttribution: 'إزالة {title}',
    mapInfoHint: 'يظهر الاسم والوصف في بطاقة على الجانب الأيمن من الخريطة.',
    mapInfoName: 'الاسم',
    mapInfoDescription: 'الوصف',
    mapInfoDescriptionHelp: 'أضف رابطًا باستخدام [التسمية](https://example.com).',
    legend: 'مفتاح الخريطة',
    legendHint: 'اختر الطبقات التي تظهر في مفتاح الخريطة. تبقى الطبقات على الخريطة.',
    legendEmpty: 'أضف طبقة لاختيار ما يظهر في مفتاح الخريطة.',
    legendHiddenByGroup: 'مخفية لأن المجموعة مستبعدة من مفتاح الخريطة',
    legendHighlightRanges: 'إبراز النطاق المحدد',
    legendFadeOtherLayers: 'تلاشي الطبقات الأخرى أيضًا',
    legendHideInvisible: 'إخفاء الطبقات المخفية في مفتاح الخريطة',
    legendAllLayers: 'كل الطبقات',
    fadeOnZoom: 'التلاشي عند التكبير',
    fadeOnZoomHint: 'حدّد نطاق تكبير لتلاشي الطبقات والتعليقات التوضيحية.',
    fadeOnZoomAdd: 'إضافة عنصر تحكم',
    fadeOnZoomLayers: 'الطبقات والتعليقات التوضيحية',
    fadeOnZoomAppear: 'الظهور',
    fadeOnZoomFullStart: 'بداية الظهور الكامل',
    fadeOnZoomFullEnd: 'نهاية الظهور الكامل',
    fadeOnZoomDisappear: 'الاختفاء',
    fadeOnZoomDelete: 'إزالة عنصر التحكم'
  },
  camera: {
    enableBookmarks: 'تفعيل الإشارات المرجعية',
    copyCoordinates: 'نسخ الإحداثيات',
    copiedCoordinates: 'تم نسخ الإحداثيات',
    copyFailed: 'تعذّر نسخ الإحداثيات',
    animation: 'حركة الكاميرا',
    animationAndBookmarks: 'الحركة والإشارات المرجعية',
    animationHint: 'تحريك الخريطة بين العروض المحفوظة.',
    enableAnimation: 'تفعيل حركة الكاميرا',
    stop: 'نقطة توقف',
    stopName: 'اسم نقطة التوقف',
    stopTrack: 'نقاط توقف الحركة',
    holdSegment: 'توقف',
    travelSegment: 'انتقال',
    pickCurrentLocation: 'اختيار الموقع الحالي',
    currentView: 'العرض الحالي',
    addStop: 'إضافة نقطة توقف',
    endOfTour: 'نهاية الجولة',
    hold: 'مدة التوقف (ث)',
    travel: 'مدة الانتقال إلى التالية (ث)',
    travelToFirst: 'مدة الانتقال إلى الأولى (ث)',
    loop: 'العودة إلى نقطة التوقف الأولى',
    duplicate: 'تكرار',
    goToStop: 'الانتقال إلى نقطة التوقف',
    scrub: 'وقت جولة الكاميرا',
    elapsed: 'الوقت المنقضي',
    duration: 'مدة الجولة',
    pause: 'إيقاف مؤقت',
    play: 'تشغيل',
    restart: 'إعادة التشغيل',
    bookmarks: 'الإشارات المرجعية',
    bookmark: 'إشارة مرجعية',
    bookmarkName: 'اسم الإشارة المرجعية',
    reorderBookmark: 'إعادة ترتيب الإشارة المرجعية',
    captureBookmark: 'إضافة إشارة مرجعية',
    bookmarksHint: 'احفظ العروض للعودة إليها لاحقًا.',
    singleMap: 'استخدم خريطة واحدة ثنائية أو ثلاثية الأبعاد لتعديل عروض الكاميرا.',
    goTo: 'الانتقال إلى',
    updateView: 'تحديث العرض',
    up: 'لأعلى',
    down: 'لأسفل',
    delete: 'حذف'
  },
  layerBlending: {
    title: 'مزج الطبقات',
    additive: 'إضافي',
    normal: 'عادي',
    subtractive: 'طرحي'
  },
  overlayBlending: {
    title: 'مزج تراكب الخريطة',
    description: 'مزج الطبقات مع الخريطة الأساسية ليظهر كلاهما.',
    screen: 'خريطة أساسية داكنة',
    normal: 'عادي',
    darken: 'خريطة أساسية فاتحة'
  },
  columns: {
    title: 'الأعمدة',
    lat: 'خط العرض',
    lng: 'خط الطول',
    altitude: 'الارتفاع',
    alt: 'الارتفاع',
    id: 'المعرّف',
    timestamp: 'الوقت',
    icon: 'الأيقونة',
    angle: 'الزاوية (بالدرجات)',
    geojson: 'geojson',
    geoarrow: 'geoarrow',
    geoarrow0: 'مصدر geoarrow',
    geoarrow1: 'هدف geoarrow',
    token: 'رمز الخلية',
    sortBy: 'الفرز حسب',
    neighbors: 'الجيران',
    arc: {
      lat0: 'خط عرض المصدر أو معرّف السداسي',
      lng0: 'خط طول المصدر أو معرّف السداسي',
      lat1: 'خط عرض الهدف أو معرّف السداسي',
      lng1: 'خط طول الهدف أو معرّف السداسي'
    },
    line: {
      alt0: 'ارتفاع المصدر',
      alt1: 'ارتفاع الهدف'
    },
    grid: {
      worldUnitSize: 'حجم الشبكة (كم)'
    },
    hexagon: {
      worldUnitSize: 'نصف قطر السداسي (كم)'
    },
    contour: {
      lat: 'خط العرض',
      lng: 'خط الطول',
      value: 'القيمة',
      weight: 'الوزن',
      density: 'عدد النقاط'
    },
    hex_id: 'معرّف السداسي',
    flowField: {
      u: 'U (باتجاه الشرق)',
      v: 'V (باتجاه الشمال)',
      speed: 'السرعة',
      direction: 'الاتجاه (من)'
    },
    flow: {
      source: {
        lat: 'خط عرض المصدر',
        lng: 'خط طول المصدر',
        name: 'اسم المصدر',
        h3: 'H3 المصدر'
      },
      target: {
        lat: 'خط عرض الهدف',
        lng: 'خط طول الهدف',
        name: 'اسم الهدف',
        h3: 'H3 الهدف'
      },
      count: 'العدد'
    }
  },
  color: {
    customPalette: 'لوحة ألوان مخصصة',
    hexColors: 'ألوان سداسية عشرية (Hex)',
    hexColorsInvalid: 'أدخل ألوانًا سداسية عشرية من ست خانات، مفصولة بفواصل أو مسافات.',
    hexColorsCount: 'أدخل من 2 إلى {max} من الألوان.',
    hexColorsMatch: 'عدد الألوان المطلوب ليطابق الشرائح اللونية الحالية: {count}',
    hexColorsLabelConflict:
      'أبقِ الشرائح التي لها تسميات مخصصة في مفتاح الخريطة، واستخدم لها ألوانًا مختلفة.',
    steps: 'الخطوات',
    type: 'النوع',
    colorBlindSafe: 'آمنة لعمى الألوان',
    reversed: 'معكوسة',
    disableStepReason:
      'لا يمكن تغيير عدد الخطوات مع فواصل الألوان المخصصة، استخدم لوحة ألوان مخصصة لتعديل الخطوات',
    preset: 'ألوان جاهزة',
    picker: 'منتقي الألوان'
  },
  scale: {
    colorScale: 'مقياس اللون',
    sizeScale: 'مقياس الحجم',
    strokeScale: 'مقياس الحد',
    strokeColorScale: 'مقياس لون الحد',
    fillPatternScale: 'مقياس النقش',
    scale: 'المقياس'
  },
  fileUploader: {
    message: 'اسحب ملفاتك وأفلتها هنا',
    chromeMessage:
      '*تُحلَّل الملفات في متصفحك. قد تستنفد الملفات الكبيرة الذاكرة، فاستخدم مجموعة بلاطات لمجموعات البيانات الكبيرة جدًا.',
    disclaimer:
      '*kepler.gl تطبيق يعمل من جهة العميل دون خادم خلفي. تبقى البيانات على جهازك أو متصفحك فقط. لا تُرسل أي معلومات أو بيانات خرائط إلى أي خادم.',
    configUploadMessage:
      'ارفع ملفًا مدعومًا أو ملف **Json** لخريطة محفوظة. اقرأ المزيد عن [**تنسيقات الملفات المدعومة**]',
    replaceUploadMessage: 'ارفع ملفًا مدعومًا. اقرأ المزيد عن [**تنسيقات الملفات المدعومة**]',
    browseFiles: 'استعرض ملفاتك',
    uploading: 'جارٍ الرفع',
    downloading: 'جارٍ التنزيل',
    fileNotSupported: 'الملف {errorFiles} غير مدعوم.',
    or: 'أو',
    dropMessage: 'اسحب ملفاتك وأفلتها هنا، أو {browse}، أو',
    toAdd: 'للإضافة إلى الخريطة',
    includeDataset: 'تضمين {name}',
    largeDataset: 'كبير',
    largeDatasetWarning:
      'مجموعة البيانات هذه كبيرة. قد تستنفد الذاكرة، وقد يستغرق إنشاء الطبقات وقتًا طويلًا، وقد يكون العرض بطيئًا.',
    columnTypes: 'أنواع الأعمدة',
    changeColumnTypes: 'تغيير أنواع أعمدة {name}',
    applyColumnTypes: 'تطبيق',
    unconvertedValues:
      '{count, plural, zero {لا توجد قيم غير مطابقة لنوع العمود} one {قيمة واحدة لا تطابق نوع عمودها وستُترك فارغة} two {قيمتان لا تطابقان نوع عمودهما وستُتركان فارغتين} few {# قيم لا تطابق نوع عمودها وستُترك فارغة} many {# قيمةً لا تطابق نوع عمودها وستُترك فارغة} other {# قيمة لا تطابق نوع عمودها وستُترك فارغة}}',
    readyToAdd: '{size} - الملف جاهز للإضافة إلى الخريطة',
    readyToAddNoSize: 'الملف جاهز للإضافة إلى الخريطة',
    loadingProgress: 'جارٍ التحميل ({loaded} / {total})',
    loading: 'جارٍ التحميل...',
    unableToLoad: 'تعذّر تحميل الملف',
    unsupported: 'نوع الملف أو تنسيقه غير مدعوم',
    addImageSeparately: 'أفلت الصور واحدة تلو الأخرى لإضافة كل منها صورةً نقطية',
    addFilesBeforeImage: 'أضف الملفات الأخرى أولًا، ثم أفلت هذه الصورة بمفردها',
    urlPlaceholder: 'أدخل رابط مجموعة البيانات',
    fetch: 'جلب',
    addUrl: 'إضافة',
    format: 'التنسيق',
    formatAuto: 'تلقائي',
    cors: 'يجب أن يسمح الرابط بـ [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS).'
  },
  tilesetSetup: {
    header: 'إعداد البلاطات المتجهة',
    rasterTileHeader: 'إعداد البلاطات النقطية',
    addTilesetText: 'إضافة مجموعة بلاطات'
  },
  geocoder: {
    title: 'أدخل عنوانًا أو إحداثيات، مثال 37.79,-122.40',
    limitSearch: 'حصر البحث في منفذ العرض',
    showLocationInfo: 'معلومات الموقع في قائمة الخريطة',
    pinColor: 'لون الدبوس',
    focusMode: 'تركيز النتيجة',
    focusModes: {
      fitBounds: 'احتواء منطقة النتيجة',
      centerPin: 'التمركز على الدبوس'
    }
  },
  fieldSelector: {
    reorderField: 'إعادة ترتيب {field}',
    clearAll: 'مسح الكل',
    formatting: 'التنسيق'
  },
  compare: {
    modeLabel: 'وضع المقارنة',
    typeLabel: 'نوع المقارنة',
    types: {
      absolute: 'مطلقة',
      relative: 'نسبية'
    }
  },
  mapAttribution: {
    sourceCredits: 'إسناد المصادر'
  },
  mapPopover: {
    primary: 'الأساسي',
    editValues: 'تعديل القيم',
    invalidValue: 'أدخل قيمة صالحة ({type})',
    bandValues: 'قيم الحزم',
    rgbaChannels: 'قنوات RGBA',
    reportedValues: 'القيم الواردة',
    variableOverTime: '{variable} عبر الزمن',
    loadingSeries: 'جارٍ تحميل السلسلة الزمنية…',
    partialSeries: 'الخطوات الزمنية المعروضة حول الوقت الحالي: {count, number} من {total, number}',
    emptySeries: 'لا توجد بيانات في هذا الموقع.',
    failedSeries: 'تعذّر تحميل السلسلة الزمنية.',
    variableByDimension: '{variable} حسب {dimension}',
    partialProfile: 'المستويات المعروضة حول المستوى الحالي: {count, number} من {total, number}',
    loadingProfile: 'جارٍ تحميل المقطع…',
    failedProfile: 'تعذّر تحميل المقطع.'
  },
  density: 'الكثافة',
  'Bug Report': 'الإبلاغ عن خطأ',
  'User Guide': 'دليل المستخدم',
  Save: 'حفظ',
  Share: 'مشاركة',
  mapLegend: {
    min: 'الأدنى',
    max: 'الأقصى',
    layers: {
      contour: {
        levels: 'مستويات الكنتور'
      },
      line: {
        singleColor: {
          sourceColor: 'المصدر',
          targetColor: 'الهدف'
        }
      },
      arc: {
        singleColor: {
          sourceColor: 'المصدر',
          targetColor: 'الهدف'
        }
      },
      default: {
        singleColor: {
          color: 'لون التعبئة',
          strokeColor: 'الحد الخارجي'
        }
      }
    }
  },
  flow: {
    tooltip: {
      location: {
        name: 'الاسم',
        incomingCount: 'الوارد',
        outgoingCount: 'الصادر',
        internalCount: 'الداخلي'
      },
      flow: {
        sourceName: 'المنشأ',
        targetName: 'الوجهة',
        count: 'العدد'
      }
    }
  },
  jsonEditor: {
    apply: 'تطبيق',
    format: 'تنسيق',
    reset: 'إعادة التعيين',
    configApplied: 'تم تطبيق التهيئة',
    applyFailed: 'تعذّر تطبيق التهيئة',
    textarea: 'تهيئة JSON'
  }
};
