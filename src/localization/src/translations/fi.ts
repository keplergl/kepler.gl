// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    model: 'malli',
    intensity: 'voimakkuus',
    weight: 'painotus',
    label: 'nimiö',
    fillColor: 'täyttöväri',
    color: 'väri',
    strokeColor: 'viivan väri',
    radius: 'säde',
    outline: 'ääriviiva',
    stroke: 'viiva',
    density: 'tiheys',
    height: 'korkeus',
    coverage: 'kattavuus',
    elevationOffset: 'korkeuspoikkeama',
    fillPattern: 'kuvio',
    sum: 'summa',
    pointCount: 'pisteiden lukumäärä'
  },
  placeholder: {
    search: 'Etsi',
    selectField: 'Valitse kenttä',
    yAxis: 'Y-akseli',
    selectType: 'Valitse tyyppi',
    selectValue: 'Valitse arvo',
    enterValue: 'Anna arvo',
    empty: 'tyhjä',
    selectLayer: 'Valitse taso',
    endTimeField: 'Valitse päättymisaika'
  },
  misc: {
    by: '',
    valuesIn: 'Arvot joukossa:',
    valueEquals: 'Arvo on yhtäsuuri kuin',
    dataSource: 'Aineistolähde',
    brushRadius: 'Harjan säde (km)',
    showBrush: 'Näytä harja',
    brushArcLineEndpoints: 'Kaarien ja viivojen päätepisteet',
    brushEndpoints: {source_target: 'Molemmat', source: 'Alku', target: 'Loppu'},
    empty: ' '
  },
  mapLayers: {
    title: 'Kartan tasot',
    label: 'Nimiöt',
    road: 'Tiet',
    border: 'Rajat',
    building: 'Rakennukset',
    water: 'Vesi',
    land: 'Maa',
    '3dBuilding': '3D-rakennukset',
    background: 'Tausta',
    atmosphere: 'Ilmakehä',
    hugeHalo: 'Suuri hehkukehä',
    hugeHaloRadius: 'Hehkukehän säde',
    hugeHaloOpacity: 'Hehkukehän peittävyys',
    basemap: 'Taustakartta',
    adminBorders: 'Hallinnolliset rajat',
    terminator: 'Päivä/yö',
    sunAzimuth: 'Auringon atsimuutti',
    surface: 'Maapallon pinta',
    stars: 'Tähdet'
  },
  panel: {
    text: {
      label: 'Nimiöt',
      labelWithId: 'Nimiö {labelId}',
      fontSize: 'Fontin koko',
      angleField: 'Kiertokulman kenttä (astetta)',
      fontWeight: 'Fontin paino',
      fontColor: 'Fontin väri',
      backgroundColor: 'Taustaväri',
      textAnchor: 'Tekstin ankkuri',
      alignment: 'Sijoittelu',
      position: {
        label: 'Sijainti',
        aboveLeft: 'Ylävasemmalla',
        above: 'Yläpuolella',
        aboveRight: 'Yläoikealla',
        left: 'Vasemmalla',
        center: 'Keskellä',
        right: 'Oikealla',
        belowLeft: 'Alavasemmalla',
        below: 'Alapuolella',
        belowRight: 'Alaoikealla'
      },
      addMoreLabel: 'Lisää nimiö',
      showSettings: 'Näytä nimiöiden asetukset',
      hideSettings: 'Piilota nimiöiden asetukset',
      removeLabel: 'Poista kentän {field} nimiö',
      changeField: 'Vaihda kenttä {field}',
      font: 'Fontti',
      outlineWidth: 'Ääriviivan leveys',
      outlineColor: 'Ääriviivan väri',
      collisionEnabled: 'Piilota päällekkäiset nimiöt'
    }
  },
  sidebar: {
    togglePanel: 'Sivupaneeli',
    panels: {
      layer: 'Tasot',
      filter: 'Suodattimet',
      interaction: 'Interaktiot',
      basemap: 'Taustakartta',
      annotation: 'Merkinnät'
    },
    panelViewToggle: {
      list: 'Näytä lista',
      byDataset: 'Näytä aineistoittain'
    }
  },
  layer: {
    showTilesetBounds: 'Näytä tiilijoukon rajat',
    tilesetExtent: 'Tiilijoukon laajuus',
    debug: 'Virheenkorjaus',
    tilesetBoundsDescription:
      'Vain metatietojen mukainen laajuus. Tiilet voivat olla tyhjiä näiden rajojen sisällä tai joillakin zoomaustasoilla; suodattimet eivät muuta tätä ääriviivaa.',
    pmtilesBoundsDescription:
      'Harmaa: metatietojen rajat. Sininen: indeksoitujen tiilien kattavuus, joka häipyy lähennettäessä. Kattavuus voi olla puutteellinen; tiilien sisältöä ei tarkisteta.',
    tilesetZoomRange: 'Arkiston zoomaustasot: {min}–{max}',
    tilesetBoundsUnavailable: 'Rajoja ei ole saatavilla tämän tiilijoukon metatiedoissa.',
    required: 'Pakollinen*',
    columnModesSeparator: 'Tai',
    radius: 'Säde',
    weight: 'Painotus',
    propertyBasedOn: '{property} perustuen arvoon',
    color: 'Väri',
    fillColor: 'Täytön väri',
    outline: 'Ääriviiva',
    coverage: 'Kattavuus',
    stroke: 'Viiva',
    strokeWidth: 'Viivan paksuus',
    hoverOutlineWidth: 'Ääriviivan paksuus osoitettaessa',
    strokeColor: 'Viivan väri',
    polygonOutlineElevationOffsetHint:
      'Polygonien ääriviivat ovat piilossa, kun korkeuspoikkeama on asetettu.',
    polygonOutlineHeightHint:
      'Polygonien ääriviivat ovat piilossa, kun korkeus on käytössä. Piirrä pursotettujen polygonien ääriviivat valinnalla Näytä rautalankamalli.',
    basic: 'Perus',
    tooltipFields: 'Vihjeen kentät',
    customTooltipFields: 'Käytä tasokohtaisia kenttiä',
    trailLength: 'Jäljen pituus',
    trailLengthDescription: 'Jäljen kesto sekunteina, ennenkuin se himmenee näkyvistä',
    newLayer: 'uusi taso',
    elevationByDescription: 'Kun asetus on pois päältä, korkeus perustuu pisteiden määrään',
    colorByDescription: 'Kun asetus on pois päältä, väri perustuu pisteiden määrään',
    aggregateBy: 'Aggregoi kenttä {field}, menetelmä:',
    '3DModel': '3D-malli',
    '3DModelURL': 'Oman 3D-mallin URL',
    '3DModelURLDescription': '3D-mallin sisältävän .glb- tai .glTF-tiedoston URL.',
    '3DModelSourceModel': 'Malli',
    '3DModelSourceUrl': 'URL',
    '3DModelSourceFile': 'Paikallinen tiedosto',
    '3DModelFile': 'Valitse tiedosto',
    '3DModelOptions': '3D-mallin asetukset',
    '3DModelByValueDescription':
      'Kukin arvo käyttää nimeämäänsä mallia (gallerian malli tai http(s)-URL) tai alla määritettyä mallia. Muut arvot käyttävät yllä olevaa mallia.',
    '3DModelByValueLimit':
      'Kenttä pyytää {count} mallia. Näytetään {limit} käytetyintä; muut pisteet käyttävät yllä olevaa mallia.',
    '3DModelByValueAdd': 'Lisää malli',
    '3DModelByValueRemove': 'Poista malli',
    '3DModelByValueScale': 'Mallin koon kerroin',
    service: 'Palvelu',
    layer: 'Taso',
    appearance: 'Ulkoasu',
    apiKey: 'Käyttöoikeustunniste',
    apiKeyPlaceholder: 'Anna uusi käyttöoikeustunniste',
    apiKeyHint:
      'Nykyinen tunniste on piilotettu. Lataa taso uudelleen antamalla uusi tunniste ja painamalla Enter.',
    tile3dTokenError:
      '3D-tiilien lataus epäonnistui. Käyttöoikeustunniste voi puuttua, olla virheellinen tai vanhentunut. Päivitä se tason asetuksissa.',
    tile3dTokenErrorField:
      '3D-tiilien lataus epäonnistui. Käyttöoikeustunniste voi puuttua, olla virheellinen tai vanhentunut. Anna uusi käyttöoikeustunniste alle.',
    tile3dLoadError: '3D-tiilien lataus epäonnistui. Tarkista tiilijoukon URL ja yritä uudelleen.',
    bounds: 'Rajat',
    variable: 'Muuttuja',
    dimensions: 'Ulottuvuudet',
    imageSource: 'Kuvan lähde',
    alignment: 'Kohdistus',
    placement: 'Sijoittelu',
    uniqueIdField: 'Yksilöivä ID-kenttä',
    hideNulls: 'Piilota tyhjät arvot',
    hideNullsDescription:
      'Kun asetus on päällä, kohteet ilman täyttöväriarvoa piilotetaan. Kun se on pois päältä, ne näytetään harmaana.',
    type: {
      point: 'piste',
      arc: 'kaari',
      line: 'viiva',
      grid: 'ruudukko',
      hexbin: 'heksagoniruudukko',
      polygon: 'polygoni',
      geojson: 'geojson',
      cluster: 'klusteri',
      donut: 'rengaskaavio',
      icon: 'kuvake',
      heatmap: 'lämpökartta',
      contour: 'tasa-arvokäyrä',
      voronoi: 'Voronoi-mosaiikki',
      hexagon: 'kuusikulmio',
      hexagonid: 'H3',
      trip: 'matka',
      s2: 'S2',
      geohash: 'GeoHash',
      flowfield: 'virtauskenttä',
      emitter: 'hiukkaslähde',
      '3d': '3D',
      flow: 'virtaus',
      vectortile: 'vektoritiili',
      rastertile: 'rasteritiili',
      wms: 'WMS',
      arcgisimage: 'ArcGIS-kuva',
      tile3d: '3D-tiili',
      bitmap: 'bittikartta',
      zarr: 'Zarr'
    },
    wms: {
      hover: 'Arvo:'
    },
    layerUpdateError:
      'Tason päivityksen aikana tapahtui virhe: {errorMessage}. Varmista, että syötetietojen muoto on kelvollinen.',
    interaction: 'Vuorovaikutus',
    heatmap: 'Lämpökartta',
    aggregation: 'Aggregointi'
  },
  layerVisConfigs: {
    dashedLines: 'Katkoviivat',
    dashLength: 'Katkon pituus',
    dashLengthDescription:
      'Yksittäisen katkoviivan osan pituus viivan paksuuden puolikkaan kerrannaisena.',
    gapLength: 'Välin pituus',
    gapLengthDescription: 'Katkoviivan osien väli viivan paksuuden puolikkaan kerrannaisena.',
    fillPattern: 'Täyttökuvio',
    fillPatternSpacing: 'Kuvion väli',
    fillPatternSpacingDescription: 'Kuvion viivojen tai pisteiden väli pikseleinä.',
    fillPatternThickness: 'Kuvion paksuus',
    fillPatternThicknessDescription: 'Kuvion viivojen paksuus tai pisteiden halkaisija pikseleinä.',
    fillPatternAngle: 'Kuvion kierto',
    fillPatternBackground: 'Täyttö kuvion takana',
    fillPatternRange: 'Kuviot',
    modelRange: 'Mallit',
    fillPatternOtherValues: 'Muut arvot',
    fillPatternAdd: 'Lisää kuvio',
    fillPatternRemove: 'Poista kuvio',
    fillPatternTypes: {
      solid: 'Yhtenäinen',
      diagonal: 'Vinoviivat (/)',
      backDiagonal: 'Vinoviivat (\\)',
      crossHatch: 'Ristiviivoitus',
      horizontal: 'Vaakaviivat',
      vertical: 'Pystyviivat',
      grid: 'Ruudukko',
      dots: 'Pisteet'
    },
    donut: {
      composition: 'Koostumus',
      description:
        'Valitse 1–6 ei-negatiivista numeerista kenttää, jotka kuvaavat kokonaisuuden vertailukelpoisia osia. Yksi kenttä täyttää renkaan omalla värillään; useat kentät näyttävät osuutensa summasta. Puuttuvat arvot lasketaan nolliksi. Virheelliset arvot ohitetaan ja niiden määrä näytetään vihjeessä. Nollasummat piilotetaan.',
      addField: 'Lisää numeerinen kenttä',
      missingFields: 'Valittu kenttä puuttuu tai ei ole enää numeerinen. Valitse korvaava kenttä.',
      color: 'Kentän {field} väri',
      label: 'Kentän {field} nimiö',
      remove: 'Poista {field}',
      showTotal: 'Näytä summa keskellä',
      total: 'Valittujen kenttien summa',
      pointCount: 'Pisteet',
      cluster: 'Klusteri',
      aggregationDescription:
        'Yhdistä lähekkäiset pisteet loitonnettaessa. Valitut kentät summataan ennen osuuksien laskemista. Suodattimet vaikuttavat ennen ryhmittelyä. Puuttuvat arvot lasketaan nolliksi. Virheelliset arvot ohitetaan kentittäin ja niiden määrä näytetään vihjeessä. Ryhmät, joiden summa on nolla, piilotetaan.',
      empty: 'Summa on nolla; ei näytettävää koostumusta.',
      missing: 'Valittu kenttä ei ole käytettävissä; osuuksia ja summaa ei voi laskea.',
      ignoredValues:
        '{count, plural, one {# virheellinen arvo ohitettu.} other {# virheellistä arvoa ohitettu.}}',
      invalid: 'Arvot ylittävät tuetun lukualueen; osuudet ja summa eivät ole saatavilla.'
    },
    voronoi: {
      bounds: 'Solujen rajat',
      boundsPadding: 'Rajojen reunavara (%)',
      boundsPaddingDescription:
        'Laajenna aineiston rajoja joka suuntaan. Solut kuvaavat lähimpiä kohteita karttaprojektiossa, eivät matka-aikaan perustuvia vaikutusalueita.'
    },
    angle: 'Kulma',
    strokeWidth: 'Viivan paksuus (pikseleinä)',
    strokeWidthRange: 'Viivan paksuuden rajat',
    radius: 'Säde',
    enterCustomValue: 'Anna oma arvo',
    useSlider: 'Käytä liukusäädintä',
    sliderAction: '{action}: {setting}',
    fixedRadius: 'Vakiosäde metreinä',
    fixedRadiusDescription: 'Muunna säde absoluuttiseksi säteeksi metreinä, esim. 5 -> 5 metriä',
    radiusRange: 'Säteen rajat',
    clusterRadius: 'Klusterien säde pikseleinä',
    clusterRadiusInMeters: 'Käytä metrejä',
    clusterRadiusInMetersDescription:
      'Ryhmittele pisteet maastoetäisyyden mukaan zoomauksesta riippumatta. Säteen pikseli- ja metriarvot tallennetaan erikseen.',
    clusterRadiusMeters: 'Klusterien säde metreinä',
    radiusRangePixels: 'Säteen rajat pikseleinä',
    minClusterSize: 'Pisteiden vähimmäismäärä klusterissa',
    minClusterSizeDescription:
      'Piilota klusterit, joissa on tätä vähemmän pisteitä, esim. 2 poistaa yhden pisteen klusterit',
    billboard: 'Billboard-tila',
    billboardDescription: 'Suuntaa geometria kameraa kohti',
    fadeTrail: 'Häipyvä polku',
    useShortestPath: 'Käytä lyhintä reittiä',
    useShortestPathDescription:
      'Käytä lyhyempää pituusasteväliä matkan peräkkäisten pisteiden välillä.',
    opacity: 'Peittävyys',
    imageUrl: 'Kuvan URL',
    showBounds: 'Näytä rajat',
    editBounds: 'Siirrä kuvaa / muuta kokoa',
    alignMode: 'Kohdista karttaan',
    bitmapRotation: 'Kierto',
    editWarp: 'Muokkaa vääristysruudukkoa',
    bitmapWarpHelp:
      'Kohdista ruudukon piste maamerkkiin vetämällä. Kierrä kuvaa vetämällä ruudukon yläpuolella olevaa sinistä kahvaa.',
    refineBitmapGrid: 'Tihennä kokoon 5 × 5',
    resetBitmapGrid: 'Nollaa vääristys',
    bitmapEditMode: 'Muokkaa kartalla',
    bitmapEditOff: 'Pois',
    bitmapEditMove: 'Siirrä',
    bitmapEditAlign: 'Kohdista',
    bitmapEditWarp: 'Vääristä',
    bitmapMoveHelp:
      'Muuta kuvan kokoa vetämällä keltaista kulmaa tai siirrä kuvaa vetämällä keskikahvaa.',
    bitmapFitToView: 'Sovita näkymään',
    bitmapFitToHalfView: 'Sovita puoleen näkymästä',
    boundsWest: 'Länsi',
    boundsSouth: 'Etelä',
    boundsEast: 'Itä',
    boundsNorth: 'Pohjoinen',
    pointSize: 'Pisteen koko',
    point: {
      drawOrder: 'Piirtojärjestys',
      drawOrderField: 'Suuremmat arvot päällimmäisinä',
      visual: 'Visuaalisuus',
      glow: 'Hehku',
      glowExtent: 'Laajuus',
      glowExtentDescription: 'Hehkukehän säde pisteen säteen kerrannaisena.',
      glowStrength: 'Voimakkuus',
      pulseRipple: 'Syke / väreily',
      pulseMode: 'Efekti',
      pulse: 'Syke',
      ripple: 'Väreily',
      pulseSpeed: 'Nopeus (jaksoa/s)',
      pulseTrigger: 'Käynnistys',
      continuous: 'Jatkuva',
      event: 'Tapahtuman aikana',
      pulseTimeField: 'Tapahtuman aikaleima',
      fillOpacityField: 'Peittävyys perustuen arvoon',
      fillOpacityScale: 'Peittävyyden skaala',
      fillOpacityLinear: 'Lineaarinen',
      fillOpacityRaw: 'Käsittelemätön (0–1)',
      fillOpacityRange: 'Peittävyyden rajat (%)',
      pulseDuration: 'Kesto (aikajanan sekuntia)',
      pulseFilterMissing:
        'Toista tämä efekti lisäämällä samaan aikaleimasarakkeeseen käytössä oleva aikajanan animaatiosuodatin.',
      pulseExpansion: 'Laajeneminen',
      pulseExpansionDescription: 'Suurin säde pisteen säteen kerrannaisena.'
    },
    coverage: 'Kattavuus',
    outline: 'Ääriviiva',
    colorRange: 'Värien rajat',
    zarrRescale: 'Arvojen rajat',
    zarrVariable: 'Muuttuja',
    zarrAxis: 'Aikajanan akseli',
    zarrFrame: 'Aikajanan ruutu',
    zarrDimensionIndexes: 'Ulottuvuudet',
    stroke: 'Viiva',
    strokeColor: 'Viivan väri',
    strokeColorRange: 'Viivan värin rajat',
    targetColor: 'Kohteen väri',
    sourceOpacity: 'Lähteen peittävyys',
    targetOpacity: 'Kohteen peittävyys',
    targetArrow: 'Kohteen nuoli',
    targetArrowDescription: 'Piirrä nuolenkärki jokaisen kaaren tai viivan päähän',
    targetArrowShape: 'Nuolen muoto',
    targetArrowSize: 'Nuolen koko',
    colorAggregation: 'Värien aggregointi',
    heightAggregation: 'Korkeuden aggregointi',
    weightAggregation: 'Painotuksen aggregointi',
    heatmap: {
      surface: '3D-pinta',
      surfaceHeight: 'Enimmäiskorkeus (m)',
      surfaceHeightDescription:
        'Pinnan enimmäiskorkeus metreinä intensiteetistä riippumatta. Kallista karttaa nähdäksesi pinnan. Korkeus kuvaa tiheyttä, ei maaston korkeutta.',
      surfaceLighting: 'Pinnan varjostus',
      surfaceContours: 'Pinnan tasa-arvokäyrät',
      surfaceContourStep: 'Käyräväli',
      surfaceContourStepDescription:
        'Tasa-arvokäyrien välinen tiheysero. Pienemmät arvot näyttävät enemmän käyriä.'
    },
    resolutionRange: 'Resoluution rajat',
    sizeScale: 'Koon skaala',
    worldUnitSize: 'Maailmanyksikön koko',
    elevationScale: 'Korkeusaseman skaala',
    elevationOffset: 'Korkeuspoikkeama',
    elevationOffsetDescription:
      'Nosta pursotetut polygoni irti maasta (samat yksiköt kuin korkeus)',
    elevationOffsetRange: 'Korkeuspoikkeaman rajat',
    enableElevationZoomFactor: 'Käytä korkeusaseman zoomauskerrointa',
    enableElevationZoomFactorDescription:
      'Säädä korkeutta / korkeusasemaa nykyisen zoomauskertoimen perusteella',
    enableHeightZoomFactor: 'Käytä korkeuden zoomauskerrointa',
    heightScale: 'Korkeuden skaala',
    coverageRange: 'Kattavuuden rajat',
    highPrecisionRendering: 'Tarkka renderöinti',
    highPrecisionRenderingDescription: 'Tarkka renderöinti johtaa hitaampaan suorittamiseen',
    height: 'Korkeus',
    heightDescription: 'Klikkaa oikeasta ylänurkasta nappia vaihtaaksesi 3D-näkymään',
    fill: 'Täyttö',
    enablePolygonHeight: 'Ota polygonien korkeus käyttöön',
    showWireframe: 'Näytä rautalankamalli',
    weightIntensity: 'Painotuksen intensiteetti',
    intensity: 'Intensiteetti',
    threshold: 'Kynnysarvo',
    zoomScale: 'Zoomausskaala',
    heightRange: 'Korkeuden rajat',
    heightMultiplier: 'Korkeuskerroin',
    fixedHeight: 'Kiinteä korkeus',
    fixedHeightDescription: 'Käytä korkeutta ilman muutoksia',
    zeroCountHeight: 'Aloita lukumääräkorkeudet nollasta',
    zeroCountHeightDescription: 'Tee kuusikulmion korkeudesta suhteellinen pisteiden lukumäärään.',
    invertHeight: 'Käännä korkeus',
    invertHeightDescription: 'Näytä pienimmät arvot suurimpana korkeutena',
    fixedElevation: 'Kiinteä korkeuspoikkeama',
    fixedElevationDescription: 'Käytä korkeuspoikkeamaa ilman muutoksia',
    allowHover: 'Näytä työkaluvihje',
    allowHoverDescription: 'Näytä tai piilota työkaluvihje, kun osoitin on tason kohteiden päällä',
    flow: {
      fade: 'Häivytys',
      fadeEnabled: 'Häivytys',
      fadeAmount: 'Häivytyksen määrä',
      display: 'Näyttö',
      renderingMode: 'Viivatyyli',
      renderingModes: {
        straight: 'Suora',
        curved: 'Kaareva',
        'animated-straight': 'Animoitu'
      },
      adaptiveScalesEnabled: 'Mukautuvat skaalat',
      clusteringEnabled: 'Klusterointi',
      lineThicknessScale: 'Viivan paksuus',
      lineCurviness: 'Kaarevuus',
      locationTotalsEnabled: 'Sijaintien kokonaismäärät',
      maxTopFlowsDisplayNum: 'Suurin virtausten lukumäärä'
    },
    contour: {
      surface: 'Pinta',
      enable3d: '3D-pinta',
      enable3dDescription: 'Aseta tasa-arvokäyrien täytöt ja ääriviivat tasoitetun pinnan päälle.',
      elevationScale: 'Korkeuskerroin',
      elevationScaleDescription:
        'Kertoimella 1× tasoitetun pinnan korkeusero minimistä maksimiin on 10 % ruudukon pisimmästä sivusta. Raja-arvot pysyvät aineiston alkuperäisissä yksiköissä.',
      levelsGroup: 'Käyrien arvot',
      fillGroup: 'Täyttö',
      colorByLevel: 'Väritä käyrän arvon mukaan',
      customOutlineColor: 'Mukautettu ääriviivan väri',
      weightDescription:
        'Laske numeerisen sarakkeen keskiarvo kussakin solussa. Jätä tyhjäksi, jos haluat näyttää pistetiheyden (pisteiden lukumäärä solua kohti).',
      gridResolution: 'Ruudukon resoluutio',
      gridResolutionDescription:
        'Solujen enimmäismäärä pidemmällä maantieteellisellä akselilla. Solukoko mukautuu aineiston rajoihin; lyhyempi akseli skaalautuu samassa suhteessa.',
      smoothing: 'Tasoitus',
      smoothingDescription: 'Gaussin tasoitus ruudukon soluina. Tyhjien solujen arvo on nolla.',
      levels: 'Käyräarvojen määrä',
      below: 'Täytä käyräarvoa pienemmät alueet',
      customRange: 'Mukautetut käyräarvojen rajat',
      noValueRange:
        'Valitun painotuksen tai pistemäärien vaihteluvälin on oltava äärellinen ja nollasta poikkeava, jotta rajojen liukusäädintä voi käyttää.',
      minimum: 'Pienin käyräarvo',
      maximum: 'Suurin käyräarvo',
      fillOpacity: 'Peittävyys',
      thickness: 'Ääriviivan leveys'
    },
    emitter: {
      emission: 'Purkaus',
      wind: 'Tuuli',
      effect: 'Tehoste',
      effects: {
        volcano: 'Tulivuori',
        wildfire: 'Maastopalo',
        stack: 'Tehtaanpiippu',
        geyser: 'Geysir',
        fountain: 'Suihkulähde',
        waterfall: 'Vesiputous',
        rain: 'Sadepilvi',
        thunderstorm: 'Ukkonen',
        lightning: 'Salama',
        aurora: 'Revontulet',
        tornado: 'Tornado',
        dustStorm: 'Pölymyrsky'
      },
      ash: 'Tuhka',
      smoke: 'Savu',
      steam: 'Höyry',
      mist: 'Sumu',
      cloud: 'Pilvi',
      rain: 'Sade',
      lava: 'Laava',
      flames: 'Liekit',
      water: 'Vesi',
      lightning: 'Salama',
      lights: 'Valot',
      funnel: 'Suppilo',
      debris: 'Irtoaines',
      dust: 'Pöly',
      emissionHeight: 'Korkeus (m)',
      emissionHeightRange: 'Korkeusalue (m)',
      intensity: 'Voimakkuus',
      intensityRange: 'Voimakkuusalue',
      width: 'Leveys (m)',
      facing: 'Suunta',
      facingDescription: 'Mihin etupuoli on kääntynyt, asteina myötäpäivään pohjoisesta.',
      widthColumn: 'Leveyssarake (m)',
      diameter: 'Halkaisija (m)',
      diameterColumn: 'Halkaisijasarake (m)',
      facingColumn: 'Suuntasarake (astetta)',
      columnDescription:
        'Arvoja käytetään sellaisinaan. Rivit ilman arvoa käyttävät yllä olevaa asetusta.',
      windDirection: 'Suunta (mistä)',
      windDirectionDescription: 'Asteina myötäpäivään pohjoisesta. 270 on länsituuli.',
      windStrength: 'Voima',
      windStrengthDescription: 'Kuinka kauas pilvi ajautuu, korkeutensa kerrannaisena.',
      particlesPerEmitter: 'Hiukkasia lähdettä kohden'
    },
    flowField: {
      streamlines: 'Virtaviivat',
      showTrails: 'Näytä jäljet',
      animation: 'Animaatio',
      field: 'Virtauskenttä',
      colorGroupDescription:
        'Tason yksittäinen väri tai nopeuspaletti, kun Väritä nopeuden mukaan on päällä.',
      linesPerScreen: 'Viivoja näytöllä',
      linesPerScreenDescription:
        'Virtaviivojen tavoitemäärä nykyisessä näkymässä. Suurempi arvo on tiheämpi.',
      zoomResponse: 'Zoomausvaste',
      zoomResponseDescription:
        '0 pitää viivojen määrän näytöllä samana zoomattaessa. 1 säilyttää maantieteellisen välin (viivat harvenevat lähennettäessä). Väliarvot yhdistävät näitä kahta.',
      strokeWidth: 'Viivan paksuus',
      strokeWidthDescription: 'Kunkin virtaviivan paksuus pikseleinä.',
      colorBySpeed: 'Väritä nopeuden mukaan',
      colorBySpeedDescription:
        'Väritä virtaviivat paletilla nopeuden mukaan. Kun asetus on pois päältä, käytetään tason yksittäistä väriä.',
      opacityDescription: 'Virtaviivojen peittävyys.',
      trailLength: 'Jäljen pituus',
      trailLengthDescription: 'Jäljen näkyvä pituus prosentteina animaatiojaksosta.',
      cycle: 'Jakso',
      cycleDescription: 'Yhden täyden animaatiosilmukan pituus sekunteina.',
      lineLifetime: 'Viivan elinaika',
      lineLifetimeDescription:
        'Kuinka kauan kukin jälki pysyy näkyvissä jakson osuutena (1 = koko jakso).',
      seamlessLoop: 'Saumaton silmukka',
      seamlessLoopDescription: 'Toista jäljet niin, etteivät ne katoa äkillisesti jakson lopussa.',
      smoothing: 'Tasoitus',
      smoothingDescription:
        'Sumenna u/v-arvoja näin monen naapurisolun yli. 0 käyttää käsittelemättömiä näytteitä eikä täytä tyhjiä soluja.',
      gridResolution: 'Ruudukon resoluutio',
      gridResolutionDescription:
        'Solujen tavoitemäärä virtauskentän pidemmällä maantieteellisellä akselilla. Pienempi arvo on karkeampi ja nopeampi; suurempi säilyttää enemmän yksityiskohtia.',
      elevationMultiplier: 'Korkeuskerroin',
      elevationMultiplierDescription:
        'Skaalaa polun korkeutta korkeussarakkeen perusteella. 1 vastaa todellisia metrejä; suuremmat arvot liioittelevat korkeuseroja 3D-näkymässä.',
      customElevation: 'mukautettu korkeus',
      debugGrid: 'Virheenkorjausruudukko',
      debugGridDescription:
        'Piirrä virtausruudukko ja korosta solut, joissa on dataa. Hyödyllinen, kun virtaviivat näyttävät harvoilta tai puuttuvat.'
    },
    showNeighborOnHover: 'Korosta naapurit osoittaessa',
    showHighlightColor: 'Näytä korostusväri',
    darkModeEnabled: 'Tumma taustakartta',
    transparentBackground: 'Läpinäkyvä tausta',
    scenegraphColorEnabled: 'Käytä väriä',
    scenegraphUseTrailColor: 'Käytä jäljen väriä',
    adjustRoll: 'Säädä kallistusta',
    adjustPitch: 'Säädä nyökkäystä',
    adjustYaw: 'Säädä suuntakulmaa',
    adjustSize: 'Koon skaala',
    adjustSizeDescription:
      'Koko skaalataan kertoimella 2^x, jossa x on liukusäätimen arvo. Nolla tarkoittaa, ettei kokoa skaalata.',
    invertRoll: 'Käännä kallistus',
    invertPitch: 'Käännä nyökkäys',
    invertYaw: 'Käännä suuntakulma',
    fixedRoll: 'Kallistus perustuen arvoon',
    fixedPitch: 'Nyökkäys perustuen arvoon',
    fixedYaw: 'Suuntakulma perustuen arvoon',
    fixedRollDescription:
      'Valitse kallistuksen arvot sisältävä sarake. Nolla on vaakataso. Positiivinen arvo kallistaa oikealle.',
    fixedPitchDescription:
      'Valitse nyökkäyksen arvot sisältävä sarake. Nolla on vaakataso. Positiivinen arvo nostaa keulaa ylöspäin.',
    fixedYawDescription:
      'Valitse suuntakulman arvot sisältävä sarake. Nolla on pohjoinen. Positiivinen arvo on myötäpäivään pohjoisesta.'
  },
  layerManager: {
    addData: 'Lisää aineisto',
    addLayer: 'Lisää taso',
    layerBlending: 'Tasojen sekoittuvuus',
    overlayBlending: 'Päällekkäissekoitus',
    globeUnsupported: 'Tasotyyppiä {layerType} ei tueta maapallonäkymässä'
  },
  mapManager: {
    mapStyle: 'Kartan tyyli',
    addMapStyle: 'Lisää tyyli kartalle',
    '3dBuildingColor': '3D-rakennusten väri',
    backgroundColor: 'Taustaväri',
    globeLayers: 'Maapallon tasot'
  },
  effectManager: {
    effects: 'Efektit',
    addEffect: 'Lisää efekti',
    pickDateTime: 'Valitse päivämäärä/aika',
    currentTime: 'Nykyinen aika',
    pickCurrrentTime: 'Valitse nykyinen aika',
    date: 'Päivämäärä',
    time: 'Aika',
    timezone: 'Aikavyöhyke'
  },
  annotationManager: {
    title: 'Merkinnät',
    addAnnotation: 'Lisää',
    mapPane: 'Karttaruutu',
    pane: {both: 'Molemmat', left: 'Vasen', right: 'Oikea'},
    type: 'Tyyppi',
    lineWidth: 'Viivan leveys',
    color: 'Väri',
    textColor: 'Tekstin väri',
    customText: 'Mukautettu teksti',
    distance: 'Etäisyys',
    textSide: 'Tekstin puoli',
    textPlacement: 'Sijoittelu'
  },
  effectDescription: {
    lightAndShadow:
      'Simuloi realistista auringonvaloa ja varjojen heijastusta vuorokaudenajan ja maantieteellisen sijainnin perusteella. Säädettävä varjon voimakkuus, auringon- ja ympäristövalon värit.',
    ink: 'Käyttää mustepesumaista taiteellista tyyliä, joka tummentaa reunoja ja luo käsin piirretyn ulkoasun. Säädä voimakkuutta tehon hallitsemiseksi.',
    brightnessContrast:
      'Säätää kartan yleistä kirkkautta ja kontrastia. Käytä positiivisia arvoja kirkastaaksesi tai lisätäksesi kontrastia, negatiivisia arvoja tummentaaksesi tai tasoittaaksesi kuvaa.',
    hueSaturation:
      'Siirtää värisävyä ja säätää kylläisyyttä koko kartalla. Hyödyllinen väriteemojen luomiseen tai näkymän värikylläisyyden vähentämiseen.',
    vibrance:
      'Nostaa valikoivasti himeiden värien voimakkuutta ylikyllästämättä jo eläviä värejä. Tuottaa luonnollisemman näköisen värinparannuksen kuin kylläisyys.',
    sepia:
      'Käyttää lämmintä ruskeaa sävyä, joka muistuttaa vanhoja valokuvia. Hallitse määrää sekoittaaksesi alkuperäisten värien ja seepiamaisen ulkoasun välillä.',
    dotScreen:
      'Muuntaa kuvan mustavalkoisten pisteiden kuvioksi, joka muistuttaa sanomalehtien rasteripainatusta. Säädä kulmaa, pisteen kokoa ja keskikohtaa.',
    colorHalftone:
      'Simuloi CMYK-värirasteripinatusta erillisillä pistekuvioilla kullekin värikanavalle. Hallitse kulmaa, pisteen kokoa ja keskikohtaa.',
    noise:
      'Lisää satunnaista filmirakeista kohinaa kartalle. Hyödyllinen teksturoidun, analogisen estetiikan luomiseen tai väriporrastuksen vähentämiseen.',
    triangleBlur:
      'Käyttää tasaista gaussimaista sumennusta tasaisesti kartalla. Hallitse sumennuksen sädettä pehmeyden tason säätämiseksi.',
    zoomBlur:
      'Luo säteittäisen liikesumennuksen, joka lähtee keskipisteestä simuloiden kamerazoomia. Säädä voimakkuutta ja keskikohtaa.',
    tiltShift:
      'Simuloi tilt-shift-linssitehostetta, joka sumentaa tarkennuskaistan ulkopuoliset alueet luoden pienoismallimaisen ulkoasun. Aseta tarkennuskaista alku-/loppukohdilla.',
    edgeWork:
      'Korostaa kuvan rakenteellisia reunoja taiteellisella hiilipiirrostyylillä. Säädä tunnistussädettä viivan paksuuden hallitsemiseksi.',
    vignette:
      'Tummentaa kartan kulmat ja reunat ohjaten huomion keskelle. Hallitse tummentamisen määrää ja kirkkaan alueen sädettä.',
    magnify:
      'Luo pyöreän suurennuslasin peiton asetettavaan kohtaan. Säädä kokoa, zoomaustasoa ja reunuksen leveyttä.',
    hexagonalPixelate:
      'Korvaa kuvan heksagonaalisten laattojen ruudukolla, joista kukin on täytetty kattamansa alueen keskivärillä. Säädä laatan mittakaavaa.',
    distanceFog:
      'Häivyttää kaukaisia kohteita sumuväriksi niiden syvyyden perusteella kamerasta, tehostamalla syvyysvaikutelmaa. Hallitse tiheyttä, alkuetäisyyttä, aluetta ja sumun väriä.',
    surfaceFog:
      'Renderöi sumun tai heijastavan veden tietylle korkeudelle. Säädä korkeutta, siirtymän paksuutta, tiheyttä ja väriä.'
  },
  layerConfiguration: {
    defaultDescription: 'Laske suureen {property} arvo valitun kentän perusteella',
    howTo: 'Miten toimii',
    showColorChart: 'Näytä värikartta',
    hideColorChart: 'Piilota värikartta'
  },
  filterManager: {
    addFilter: 'Lisää suodatin',
    timeFilterSync: 'Synkronoidut aineistot',
    timeLayerSync: 'Linkitä tason aikajanaan',
    timeLayerUnsync: 'Poista linkitys tason aikajanasta',
    column: 'Sarake',
    timeIntervalEndField: 'Päättymisaika',
    timeIntervalEndFieldHint:
      'Valinnainen. Kohteet pysyvät näkyvissä, kun toistoikkuna osuu tälle aikavälille.',
    filterOut: 'Suodata pois',
    filterOutHelp: 'Suodata pois -toiminnon ohje',
    filterOutHint: 'Piilota tätä suodatinta vastaavat rivit ja säilytä muut.',
    timezone: 'Aikavyöhyke',
    selectTimezone: 'Valitse näyttöaikavyöhyke',
    timeFormat: 'Ajan muoto',
    groupBy: 'Ryhmittely',
    groupByField: 'Ryhmittele kentän mukaan',
    maxGroups: 'Ryhmien enimmäismäärä',
    groupOthers: 'Ryhmitä muut',
    seriesColors: 'Värit',
    allGroups: 'Kaikki'
  },
  datasetTitle: {
    showDataTable: 'Näytä attribuuttitaulu',
    moreSettings: 'Lisää asetuksia',
    removeDataset: 'Poista aineisto',
    rename: 'Nimeä uudelleen',
    renameDataset: 'Nimeä aineisto uudelleen',
    refreshDataset: 'Päivitä aineisto',
    refreshFailed: 'Päivitys epäonnistui',
    missingLocalPMTiles:
      'Paikallinen PMTiles-tiedosto puuttuu. Näytä tämä aineisto lataamalla alkuperäinen, samanniminen tiedosto kohdassa Lisää aineisto → Lataa tiedostot.',
    refreshSettings: 'Päivitysasetukset',
    refreshOff: 'Pois',
    refresh10s: '10 s',
    refresh15s: '15 s',
    refresh1m: '1 min',
    refresh5m: '5 min',
    refresh15m: '15 min',
    refreshCustom: 'Mukautettu'
  },
  datasetOps: {
    replace: 'Korvaa',
    groupBy: 'Ryhmittely',
    groupByHelp:
      'Luo ryhmiä ja yhdistä tiedot valitun kentän perusteella. Tulos lisätään uutena aineistona.',
    groupByField: 'Ryhmittele kentän mukaan',
    groupByFieldHelp: 'Valitse kenttä, jonka perusteella ryhmät luodaan.',
    aggregations: 'Aggregoinnit',
    aggregationRules: 'Aggregointisäännöt',
    aggregationRulesHelp: 'Määritä, miten kunkin sarakkeen tiedot yhdistetään.',
    join: 'Liitos',
    joinHelp:
      'Yhdistä kahden aineiston rivit yhteisen kentän perusteella. Tulos lisätään uutena aineistona.',
    spatialJoin: 'Spatiaalinen liitos',
    spatialJoinHelp:
      'Yhdistää aineiston sarakkeet toiseen aineistoon niiden spatiaalisen suhteen perusteella. Valitse molemmista aineistoista geometriasarakkeet ja suoritettavan spatiaalisen liitoksen tyyppi. Tuloksena on uusi liitetty aineisto.',
    columnsToInclude: 'Sisällytettävät sarakkeet',
    columnsToIncludeHelp:
      'Valitse liitettyyn aineistoon sisällytettävät sarakkeet ja muokkaa niitä.',
    selectAll: 'Valitse kaikki',
    unselectAll: 'Poista kaikki valinnat',
    resultName: 'Tuloksen nimi',
    back: 'Takaisin',
    run: 'Suorita',
    cancel: 'Peru',
    leftKey: 'Vasen avain',
    rightKey: 'Oikea avain',
    leftDataset: 'Vasen',
    leftDatasetHelp: 'Valitse vasemmanpuoleinen liitettävä aineisto',
    leftFieldHelp: 'Valitse vasemman aineiston yhteinen kenttä',
    rightDataset: 'Oikea',
    rightDatasetHelp: 'Valitse oikeanpuoleinen liitettävä aineisto',
    rightFieldHelp: 'Valitse oikean aineiston yhteinen kenttä',
    joinTypeLabel: 'Liitoksen tyyppi',
    targetDataset: 'Kohdeaineisto',
    targetDatasetHelp:
      'Valitse aineisto, josta säilyy yksi tulosrivi kohdetta kohti. Liitosaineiston vastaavat kohteet aggregoidaan tälle riville.',
    joinDataset: 'Liitosaineisto',
    joinDatasetHelp:
      'Valitse aineisto, joka yhdistetään kohdeaineistoon spatiaalisen suhteen perusteella.',
    joinOperation: 'Liitosoperaatio',
    joinOperationHelp:
      'Leikkaa: geometrioilla on yhteistä aluetta. Sisältyy: kohde on kokonaan liitosgeometrian sisällä. On sama: ne kattavat saman alueen. Risteää: niillä on yhteisiä sisäpisteitä, mutta eivät kaikki. Limittyy: niillä on yhteistä aluetta, eikä kumpikaan sisällä toista. Koskettaa: niillä on yhteinen reuna, mutta ei yhteistä sisäaluetta.',
    geometryColumn: 'Geometriasarake',
    leftGeometry: 'Vasen geometria',
    rightGeometry: 'Oikea geometria',
    predicate: 'Spatiaalinen ehto',
    predicateOption: {
      intersects: 'Leikkaa',
      equals: 'On sama',
      crosses: 'Risteää',
      overlaps: 'Limittyy',
      within: 'Sisältyy',
      touches: 'Koskettaa'
    },
    predicateHelp: {
      intersects: 'Tosi, kun geometrioilla on yhteistä sisäaluetta tai reunaa.',
      equals: 'Tosi, kun geometriat kattavat saman alueen.',
      crosses:
        'Tosi, kun geometrioilla on yhteistä sisäaluetta mutta kumpikaan ei sisällä toista; tyypillisesti viiva, joka ylittää polygonin tai toisen viivan.',
      overlaps:
        'Tosi, kun geometrioilla on yhteistä sisäaluetta ja sama ulottuvuus eikä kumpikaan sisällä toista.',
      within: 'Tosi, kun kohdegeometria on kokonaan liitosgeometrian sisällä.',
      touches: 'Tosi, kun geometrioilla on yhteinen reuna mutta ei yhteistä sisäaluetta.'
    },
    joinType: {
      left: 'Vasen',
      inner: 'Sisä',
      full: 'Täysi',
      leftHelp:
        'Vasen liitos: palauttaa kaikki vasemman aineiston rivit ja niitä vastaavat oikean aineiston rivit.',
      innerHelp: 'Sisäliitos: palauttaa rivit, joilla on vastaavat arvot molemmissa aineistoissa.',
      fullHelp:
        'Täysi liitos: palauttaa kaikki rivit, kun vastaavuus löytyy joko vasemmasta tai oikeasta aineistosta.'
    },
    aggregation: {
      count: 'Lukumäärä',
      sum: 'Summa',
      average: 'Keskiarvo',
      maximum: 'Maksimi',
      minimum: 'Minimi',
      median: 'Mediaani',
      countUnique: 'Yksilölliset',
      merge: 'Yhdistä'
    },
    centroids: 'Monikulmiot keskipisteiksi',
    centroidsHelp:
      'Luo jokaiselle riville pisteen sen geometrian painopisteeseen. Tulos lisätään uutena aineistona, jossa on leveys- ja pituusastesarakkeet.',
    centroidsGeometryHelp:
      'Sarake, jonka muodot muunnetaan. Monikulmioista käytetään pinta-alan painopistettä, joka voi jäädä koveran muodon ulkopuolelle. Rivit, joilla ei ole kelvollista geometriaa, säilyvät tyhjin koordinaatein.',
    suitability: 'Soveltuvuusanalyysi',
    suitabilityHelp:
      'Järjestä rivit numeeristen sarakkeiden painotetun yhdistelmän mukaan. Tulos lisätään uutena aineistona, jossa on pistemääräsarake. Uusi taso väritetään tämän sarakkeen mukaan, jos mahdollista.',
    suitabilityWeights: 'Kentät ja painotukset',
    suitabilityWeightsHelp:
      'Valitse pistemäärään vaikuttavat numeeriset sarakkeet ja kunkin painoarvo. Rivin pistemäärä jää tyhjäksi, jos jostakin valitusta sarakkeesta puuttuu arvo.',
    suitabilityStandardization: 'Pisteytysasetukset',
    suitabilityStandardizationHelp:
      'Vakiointi tekee eri asteikoilla mitatuista sarakkeista vertailukelpoisia ennen niiden yhdistämistä.',
    weightStandardization: 'Painotusten vakiointi',
    dataStandardization: 'Tietojen vakiointi',
    scoreColumn: 'Pistemääräsarake',
    weightStandardizationOption: {raw: 'Käsittelemätön', normalize: 'Normalisoi'},
    dataStandardizationOption: {raw: 'Käsittelemätön', range: 'Vaihteluväli', zScore: 'Z-arvo'}
  },
  datasetInfo: {
    rowCount: '{rowCount} riviä',
    vectorTile: 'Vektoritiili',
    rasterTile: 'Rasteritiili',
    wmsTile: 'WMS-tiili',
    arcgisImage: 'ArcGIS-kuva',
    tile3d: '3D-tiili',
    bitmap: 'Bittikarttakuva',
    zarr: 'Zarr',
    remoteFile: '{rowCount} riviä (etä)',
    refreshInterval: 'Päivitys',
    refreshCustomSeconds: 'Sekuntia',
    refreshing: 'Päivitetään…',
    refreshingPercent: 'Päivitetään {percent}%'
  },
  tooltip: {
    hideLayer: 'Piilota taso',
    showLayer: 'Näytä taso',
    layerHiddenByGroup: 'Näytä ensin tasoryhmä',
    hideFeature: 'Piilota kohde',
    showFeature: 'Näytä kohde',
    hide: 'piilota',
    show: 'näytä',
    removeLayer: 'Poista taso',
    duplicateLayer: 'Kopioi taso',
    zoomToLayer: 'Zoomaa tasoon',
    resetAfterError: 'Yritä ottaa taso käyttöön virheen jälkeen',
    layerSettings: 'Tason asetukset',
    moreOptions: 'Lisää vaihtoehtoja',
    createLayerGroup: 'Luo tasoryhmä',
    removeLayerGroup: 'Poista ryhmä',
    removeLayerGroupNamed: 'Poista ryhmä {name}',
    toggleLayerGroupVisibility: 'Näytä tai piilota ryhmä',
    showLayerGroupNamed: 'Näytä ryhmä {name}',
    toggleLayerGroupContent: 'Näytä tai piilota ryhmän sisältö',
    layerGroupContentNamed: 'Näytä ryhmän {name} tasot',
    interactionSettings: 'Interaktion asetukset',
    closePanel: 'Sulje paneeli',
    floatingFilter: 'Näytä tai piilota kelluva suodatin',
    switchToDualView: 'Vaihda kaksoiskarttanäkymään',
    selectSplitMode: 'Valitse karttanäkymätila',
    singleView: 'Yksi',
    dualView: 'Kaksois',
    swipeView: 'Vertaa',
    showLegend: 'Näytä selite',
    showMapInfo: 'Näytä kartan tiedot',
    hideMapInfo: 'Pienennä kartan tiedot',
    disable3DMap: 'Poistu 3D-näkymästä',
    globeMap: 'Maapallonäkymä',
    disableGlobeMap: 'Poistu maapallonäkymästä',
    viewMode: 'Näkymätila',
    top: 'Ylhäältä',
    DrawOnMap: 'Piirrä kartalle',
    copyAllSketches: 'Kopioi kaikki luonnokset leikepöydälle GeoJSON-muodossa',
    convertToLayer: 'Muunna luonnokset GeoJSON-tasoksi ja tyhjennä piirros',
    selectLocale: 'Valitse kieli',
    switchToLightTheme: 'Vaihda vaaleaan teemaan',
    switchToDarkTheme: 'Vaihda tummaan teemaan',
    switchToSpaceTheme: 'Vaihda Space-teemaan',
    enterFullscreen: 'Siirry koko näytön tilaan',
    exitFullscreen: 'Poistu koko näytön tilasta',
    showAiAssistantPanel: 'Näytä AI-apuohjelman paneeli',
    hideAiAssistantPanel: 'Piilota AI-apuohjelman paneeli',
    hideLayerPanel: 'Piilota tasopaneeli',
    showLayerPanel: 'Näytä tasopaneeli',
    moveToTop: 'Siirrä tasojen päällimmäiseksi',
    selectBaseMapStyle: 'Valitse taustakarttatyyli',
    removeBaseMapStyle: 'Poista taustakartan tyyli',
    delete: 'Poista',
    timePlayback: 'Ajan animointi',
    cloudStorage: 'Pilvitallennus',
    '3DMap': '3D-näkymä',
    animationByWindow: 'Liukuva aikaikkuna',
    animationByIncremental: 'Kasvava aikaikkuna',
    animationByInterval: 'Askel intervallin mukaan',
    movingWindow: 'Liukuva ikkuna',
    cumulativeWindow: 'Kasvava',
    singleInterval: 'Yksi intervalli',
    loopPlayback: 'Toista silmukkana',
    previousInterval: 'Edellinen intervalli',
    nextInterval: 'Seuraava intervalli',
    speed: 'nopeus',
    play: 'toista',
    pause: 'tauko',
    reset: 'nollaa',
    export: 'vie',
    videoExport: 'Videon vienti',
    settings: 'Asetukset',
    timeFilterSync: 'Lisää synkronoitu suodatin',
    syncTimelineStart: 'Nykyisen suodattimen aikajakson alku',
    syncTimelineEnd: 'Nykyisen suodattimen aikajakson loppu',
    showEffectPanel: 'Näytä efektipaneeli',
    hideEffectPanel: 'Piilota efektipaneeli',
    showChartPanel: 'Näytä kaaviot',
    hideChartPanel: 'Piilota kaaviot',
    showAnnotationPanel: 'Näytä merkinnät',
    hideAnnotationPanel: 'Piilota merkinnät',
    removeAnnotation: 'Poista merkintä',
    duplicateAnnotation: 'Kopioi merkintä',
    hideAnnotation: 'Piilota merkintä',
    showAnnotation: 'Näytä merkintä',
    annotationSettings: 'Merkinnän asetukset',
    removeEffect: 'Poista efekti',
    disableEffect: 'Poista efekti käytöstä',
    effectSettings: 'Efektiasetukset',
    chartSettings: 'Kaavion asetukset',
    removeChart: 'Poista kaavio',
    pinChart: 'Kiinnitä kaavio',
    unpinChart: 'Irrota kaavio',
    showChartCaption: 'Näytä kuvateksti',
    hideChartCaption: 'Piilota kuvateksti',
    editLayerJson: 'Muokkaa tason JSON-määritystä',
    editFilterJson: 'Muokkaa suodattimen JSON-määritystä',
    editEffectJson: 'Muokkaa efektin JSON-määritystä',
    editViewportJson: 'Muokkaa näkymän JSON-määritystä',
    editAnimationJson: 'Muokkaa animaation JSON-määritystä',
    editChartJson: 'Muokkaa kaavion JSON-määritystä',
    timeLayerSync: 'Linkitä tason aikajanaan',
    timeLayerUnsync: 'Poista linkitys tason aikajanasta'
  },
  toolbar: {
    exportImage: 'Vie kuva',
    exportData: 'Vie aineistot',
    exportMap: 'Vie kartta',
    exportVideo: 'Vie video',
    shareMapURL: 'Jaa kartan URL',
    saveMap: 'Tallenna kartta',
    select: 'valitse',
    point: 'piste',
    line: 'viiva',
    polygon: 'polygoni',
    rectangle: 'nelikulmio',
    circle: 'ympyrä',
    lasso: 'lasso',
    copyAll: 'Kopioi kaikki',
    convertToLayer: 'Muunna\ntasoksi',
    hide: 'piilota',
    show: 'näytä',
    ...LOCALES
  },
  editor: {
    filterLayer: 'Suodata tasoja',
    filterLayerDisabled: 'Ei-monikulmiogeometrioita ei voi käyttää suodatukseen',
    copyGeometry: 'Kopioi geometria',
    bandMeans: 'Kanavien keskiarvot',
    bandMeansOfLayer: 'Tason {layerName} kanavien keskiarvot',
    bandMeansCoverage:
      'Piirroksen sisällä olevien ladattujen pikselien ({count, number}) keskiarvo.',
    noBandMeans: 'Piirroksen sisällä ei ole ladattuja rasteripikseleitä.',
    extractData: 'Poimi tiedot',
    extractFromLayer: 'tasosta {layerName}',
    editProperties: 'Muokkaa ominaisuuksia',
    propertyName: 'Ominaisuus',
    propertyValue: 'Arvo',
    removeProperty: 'Poista ominaisuus',
    polygonFilter: 'Polygonisuodatin',
    noLayersToFilter: 'Ei tasoja suodatettavaksi',
    noLayersToExtract: 'Ei tasoja poimittavaksi'
  },
  chartPanel: {
    add: 'Lisää',
    addChart: 'Lisää kaavio',
    selectType: 'Valitse kaaviotyyppi',
    empty: 'Lisää kaavio, joka tiivistää kartan nykyiset tiedot.',
    dataset: 'Aineisto',
    layer: 'Taso',
    field: 'Kenttä',
    xAxis: 'X-akseli',
    yAxis: 'Y-akseli',
    value: 'Arvo',
    idField: 'Kohteen ID-kenttä',
    aggregation: 'Aggregointi',
    period: 'Ajanjakso',
    color: 'Väri',
    colorBy: 'Väritysperuste',
    colors: 'Värit',
    options: 'Asetukset',
    pinned: 'Kiinnitetty',
    formatTicks: 'Muotoile asteikkomerkit',
    applyFilters: 'Käytä kartan suodattimia',
    crossFilter: 'Suodata karttaa kaaviosta',
    configure: 'Määritä'
  },
  exportVideoModal: {
    animation: 'Animaatio',
    settings: 'Asetukset'
  },
  modal: {
    title: {
      deleteDataset: 'Poista aineisto',
      addDataToMap: 'Lisää aineistoja kartalle',
      replaceDataset: 'Korvaa aineisto',
      exportImage: 'Vie kuva',
      exportData: 'Vie aineistot',
      exportMap: 'Vie kartta',
      exportVideo: 'Vie video',
      addCustomMapboxStyle: 'Lisää oma karttatyyli',
      saveMap: 'Tallenna kartta',
      shareURL: 'Jaa URL'
    },
    button: {
      delete: 'Poista',
      download: 'Lataa',
      export: 'Vie',
      addStyle: 'Lisää tyyli',
      save: 'Tallenna',
      defaultCancel: 'Peru',
      defaultConfirm: 'Vahvista',
      replace: 'Korvaa'
    },
    exportFileName: {
      title: 'Tiedoston nimi',
      subtitle: 'Tiedostopääte lisätään automaattisesti.',
      placeholder: 'kepler.gl'
    },
    exportImage: {
      ratioTitle: 'Kuvasuhde',
      ratioDescription: 'Valitse sopiva kuvasuhde käyttötapaustasi varten.',
      ratioOriginalScreen: 'Alkuperäinen näyttö',
      ratioCustom: 'Kustomoitu',
      ratio4_3: '4:3',
      ratio16_9: '16:9',
      resolutionTitle: 'Resoluutio',
      resolutionDescription: 'Korkea resoluutio on parempi tulostamista varten.',
      resolutionPlaceholder: 'Valitse resoluutio...',
      customWidth: 'Leveys (px)',
      customHeight: 'Korkeus (px)',
      applyDimensions: 'Päivitä esikatselu',
      customResolutionLimits:
        'Anna kokonaisia pikseleitä: 1–{edge, number} sivua kohti ja yhteensä enintään {pixels, number}.',
      customDimensionMin: 'Anna vähintään 1 pikseli.',
      customDimensionMax: 'Anna enintään {edge, number} pikseliä.',
      customDimensionInteger: 'Anna pikselit kokonaislukuna.',
      customDimensionArea:
        'Pienennä leveyttä tai korkeutta niin, että pikseleitä on yhteensä enintään {pixels, number}.',
      optionsTitle: 'Asetukset',
      transparentBackground: 'Läpinäkyvä tausta',
      transparentBackgroundHelp: 'Piilota taustakartta',
      mapLegendTitle: 'Kartan selite',
      mapLegendAdd: 'Lisää selite karttaan',
      chartsTitle: 'Kaaviot',
      chartsAdd: 'Lisää kaaviot karttaan',
      preparingPreview:
        'Kuvan esikatselua valmistellaan. Lataus on käytettävissä, kun esikatselu on valmis.'
    },
    exportVideo: {
      animation: 'Animaatio',
      settings: 'Asetukset'
    },
    exportData: {
      datasetTitle: 'Aineisto',
      datasetSubtitle: 'Valitse aineistot, jotka haluat viedä',
      allDatasets: 'Kaikki',
      dataTypeTitle: 'Tietotyyppi',
      dataTypeSubtitle: 'Valitse vietävien tietojen tyyppi',
      filterDataTitle: 'Suodata aineistoja',
      filterDataSubtitle: 'Voit viedä joko alkuperäiset aineistot tai suodatetut aineistot',
      filteredData: 'Suodatetut aineistot',
      unfilteredData: 'Suodattamattomat aineistot',
      fileCount: '{fileCount} tiedostoa',
      rowCount: '{rowCount} riviä',
      tiledDatasetWarning: '* Tietojen vienti tiiliaineistoille ei ole tuettu'
    },
    dataTable: {
      addColumn: 'Lisää sarake',
      columnName: 'Sarakkeen nimi',
      sqlExpression: 'SQL-lauseke',
      sqlExpressionHelp:
        'Mikä tahansa DuckDB:n SQL-lauseke, joka palauttaa yhden arvon riviä kohden, esimerkiksi price / area',
      calculating: 'Lasketaan...',
      show: 'Näytä',
      allData: 'Kaikki tiedot',
      filteredData: 'Suodatetut tiedot',
      sortColumn: 'Lajittele {column}',
      formatColumn: 'Muotoile {column}',
      columnOptions: 'Sarakkeen {column} asetukset',
      sortedAscending: 'Lajiteltu nousevasti',
      sortedDescending: 'Lajiteltu laskevasti',
      rowCount: '{rowCount, plural, one {# rivi} other {# riviä}}'
    },
    deleteData: {
      warning: 'aiot poistaa tämän aineiston. Aineistoa käyttävien tasojen lukumäärä: {length}',
      syncedRangeReset:
        'Tämän aineiston poistaminen palauttaa synkronoidun numeerisen suodattimen jäljellä olevien arvojen koko vaihteluvälille.'
    },
    addStyle: {
      publishTitle:
        '2. Jos annoit vaiheessa 1 Mapbox-tyylin URL-osoitteen, julkaise tyylisi Mapboxissa tai anna käyttöoikeustunniste. (Valinnainen)',
      publishSubtitle1: 'Voit luoda oman karttatyylisi sivulla',
      publishSubtitle2: 'ja',
      publishSubtitle3: 'julkaista',
      publishSubtitle4: 'sen.',
      publishSubtitle5: 'Käyttääksesi yksityistä tyyliä, liitä',
      publishSubtitle6: 'tunnisteesi',
      publishSubtitle7:
        'tänne. *kepler.gl on selaimessa toimiva sovellus, ja tiedot pysyvät selaimessasi.',
      exampleToken: 'esim. pk.abcdefg.xxxxxx',
      pasteTitle: '1. Liitä tyyli-URL',
      pasteSubtitle0: 'Tyyli-URL voi olla Mapboxin',
      pasteSubtitle1: 'Mikä on',
      pasteSubtitle2: 'tyyli-URL',
      pasteSubtitle3: 'tai style.json, joka käyttää',
      pasteSubtitle4: 'Mapbox GL Style Spec -määritystä',
      namingTitle: '3. Nimeä tyylisi'
    },
    shareMap: {
      title: 'Jaa kartta',
      shareUriTitle: 'Jaa kartan URL',
      shareUriSubtitle: 'Luo kartalle URL, jonka voit jakaa muiden kanssa',
      cloudTitle: 'Pilvitallennus',
      cloudSubtitle:
        'Kirjaudu sisään ja lähetä kartan tiedot henkilökohtaiseen pilvitallennustilaasi',
      shareDisclaimer:
        'kepler.gl tallentaa kartan datan henkilökohtaiseen pilvitallennustilaasi, vain ihmiset, joilla on URL, voivat päästä käsiksi karttaan ja aineistoihin. ' +
        'Voit muokata tiedostoja tai poistaa ne pilvipalvelustasi milloin vain.',
      gotoPage: 'Mene Kepler.gl {currentProvider} sivullesi'
    },
    statusPanel: {
      mapUploading: 'Karttaa lähetetään',
      error: 'Virhe'
    },
    saveMap: {
      title: 'Pilvitallennus',
      subtitle: 'Kirjaudu sisään pilvipalveluusi tallentaaksesi kartan'
    },
    providerSelect: {
      disclaimer:
        'Kirjaudu omalla tililläsi. Kartat tallennetaan valitsemasi palvelun henkilökohtaiseen pilveen, ei Kepler.gl:ään.'
    },
    exportMap: {
      formatTitle: 'Kartan formaatti',
      formatSubtitle: 'Valitse formaatti, jossa viet kartan',
      formatHelpLabel: 'Tietoja HTML- ja JSON-formaateista',
      formatHtmlHelp: 'Itsenäinen interaktiivinen kartta, jonka voit avata selaimessa.',
      formatJsonHelp: 'Kartan tiedot ja asetukset, jotka voit avata uudelleen kepler.gl:ssä.',
      destinationTitle: 'Kohde',
      localPMTilesNotice:
        'Paikalliset PMTiles-tiedostot pysyvät laitteellasi. Kun olet avannut viedyn kartan, lisää tiedostot uudelleen alkuperäisillä nimillään kohdassa Lisää aineisto → Lataa tiedostot.',
      mapDetailsTitle: 'Kartan tiedot',
      nameTitle: 'Nimi',
      descriptionTitle: 'Kuvaus',
      appNameTitle: 'Sovelluksen nimi',
      appNameColorTitle: 'Sovelluksen nimen väri',
      appWebsiteTitle: 'Verkkosivusto',
      appIconTitle: 'Kuvakkeen URL',
      appIconHelpLabel: 'Kuvakkeen vaatimukset',
      appIconHelp:
        'Käytä suoraa, julkisesti saatavilla olevaa HTTP(S)-URL-osoitetta, joka osoittaa kuvaan, kuten SVG- tai PNG-tiedostoon. Kuvakkeet sovitetaan kokoon 22 × 15 px mittasuhteet säilyttäen. Läpinäkyvä tausta on suositeltava. Jätä tyhjäksi, jos haluat käyttää kepler.gl:n oletuskuvaketta.',
      brandingPreviewTitle: 'Esikatselu',
      includeApiKeysTitle: 'Tasojen API-avaimet',
      includeApiKeys: 'Sisällytä tasojen API-avaimet',
      includeApiKeysHelpLabel: 'Tietoja tasojen API-avaimista',
      includeApiKeysSubtitle:
        'Kun valinta ei ole käytössä, tasoihin tallennetut käyttöoikeustunnisteet poistetaan viedystä tiedostosta.',
      exposedKeys:
        'Nämä sisältävät käyttöavaimia, jotka kuka tahansa viedyn tiedoston haltija voi lukea: {names}.',
      html: {
        selection: 'Vie kartta interaktiivisena html-tiedostona',
        localPMTilesEditMode:
          'Valitse ”{mode}” ennen vientiä, jotta HTML-karttaan voi ladata tiedostoja.',
        tokenTitle: 'Mapbox-tunniste',
        tokenSubtitle: 'Käytä omaa Mapbox-tunnistettasi html-tiedostossa (valinnainen)',
        tokenPlaceholder: 'Liitä Mapbox-tunnisteesi',
        tokenMisuseWarning:
          '* Jos et käytä omaa tunnistettasi, kartta voi lakata toimimasta milloin vain kun vaihdamme omaa tunnistettamme väärinkäytön estämiseksi. ',
        tokenSecurityWarning:
          '* Varoitus: Mapbox-tunnisteesi upotetaan vietyyn HTML-tiedostoon. Kuka tahansa, jolla on pääsy tähän tiedostoon, voi nähdä ja käyttää tunnistettasi. Käytä mahdollisuuksien mukaan URL-rajoitettua tunnistetta. ',
        tokenSharedNotice:
          'Jos tämä kartta käyttää Mapboxia etkä anna omaa tunnistettasi, kartta voi lakata näkymästä, kun jaettu tunniste vaihtuu.',
        tokenEmbeddedNotice:
          'Mapbox-tunnisteesi näkyy kaikille, joilla on viety HTML-tiedosto. Käytä URL-rajoitettua tunnistetta, jonka käyttöoikeudet on rajattu.',
        tokenDisclaimer: 'Voit vaihtaa Mapbox-tunnisteesi näiden ohjeiden avulla: ',
        tokenUpdate: 'Lue, kuinka tunniste päivitetään.',
        modeTitle: 'Kartan tila',
        modeSubtitle1: 'Valitse, mitä katselijat voivat tehdä.',
        modeSubtitle2: 'Lisätietoja',
        modeHelpLabel: 'Tietoja kartan tiloista',
        modeReadHelp: 'Piilottaa muokkaustoiminnot; katselijat voivat silti tutkia karttaa.',
        modeEditHelp: 'Näyttää muokkaustoiminnot, joilla katselijat voivat muuttaa karttaa.',
        modeDescription: 'Anna käyttäjien {mode} karttaa',
        read: 'Vain katselu',
        edit: 'Katselu ja muokkaus'
      },
      publish: {
        title: 'Julkaise verkossa',
        subtitle: 'Luo julkinen sivu omalle tilillesi.',
        helpLabel: 'Tietoja julkaisemisesta',
        howTitle: 'Näin se toimii',
        howHelp:
          'Kirjaudu sisään julkaisupalveluun, kuten Hugging Faceen. Selaimesi lähettää sivun suoraan omalle tilillesi, jossa kuka tahansa voi avata sen; kepler.gl ei säilytä kopiota.',
        whatTitle: 'Mitä julkaistaan',
        whatHelp:
          'Sama vuorovaikutteinen sivu kuin HTML-viennissä: kaikki ladatut tiedot, myös suodattimien piilottamat rivit, sekä kartan tasot, asetukset, nimi ja kuvaus. Karttaan linkitetyt etätiedostot julkaistaan linkkeinä.',
        keysTitle: 'Käyttöavaimet',
        keysHelp:
          'Sivu sisältää myös oman Mapbox-tunnisteesi, jos annoit sen, mukautettujen karttatyylien tunnisteet sekä karttatiilien, tiedostojen ja karttatyylien osoitteissa olevat avaimet. ”Sisällytä tasojen API-avaimet” koskee vain 3D-tiilille erikseen annettuja tunnisteita.',
        afterTitle: 'Julkaisun jälkeen',
        afterHelp:
          'Löydät sivun myöhemmin julkaisupalvelun tililtäsi (Hugging Facessa Spaces-kohdasta). Karttaan tehdyt muutokset näkyvät sivulla vasta, kun julkaiset sen uudelleen. Korvatut versiot voivat jäädä sivun historiaan. Jos haluat poistaa tiedot kokonaan, poista sivu julkaisupalvelun tililtäsi.',
        warning:
          'Kuka tahansa voi avata julkaistun sivun ja lukea kaikki sen karttatiedot, mukaan lukien viennin mahdollisen Mapbox-tunnisteen ja tasojen API-avaimet.',
        tokenRequired:
          'Tämä kartta käyttää Mapbox-taustakarttaa. Julkaise se antamalla yllä oma Mapbox-tunnisteesi.',
        exposedKeys: 'Nämä sisältävät käyttöavaimia, joista tulee julkisia: {names}.',
        publish: 'Julkaise',
        conflict:
          'Sinulla on jo tämänniminen sivu. Korvaa se tai julkaise erillinen sivu vaihtamalla tiedostonimi.',
        replace: 'Korvaa sivu',
        published: 'Karttasi on julkaistu',
        manage: 'Hallinnoi sivua'
      },
      json: {
        configTitle: 'Kartan asetukset',
        configDisclaimer:
          'Kartan asetukset sisältyvät Json-tiedostoon. Jos käytät kirjastoa kepler.gl omassa sovelluksessasi. Voit kopioida asetukset ja antaa ne funktiolle: ',
        selection:
          'Vie kyseisen kartan aineistot ja asetukset yhdessä json-tiedostossa. Voit myöhemmin avata saman kartan lataamalla tiedoston kepler.gl:n',
        disclaimer:
          '* Kartan asetukset ovat sidoksissa ladattuihin aineistoihin. Arvoa ‘dataId’ käytetään tasojen, suodattimien ja vihjeiden liittämiseksi tiettyyn aineistoon. ' +
          'Varmista, että aineiston dataId:t vastaavat asetusten arvoja jos lataat asetukset käyttäen `addDataToMap`-funktiolle.'
      }
    },
    loadingDialog: {
      loading: 'Ladataan...'
    },
    replaceDataset: {
      removeOriginal: 'Poista {datasetName}',
      removeOriginalHint:
        'Tasot ja suodattimet siirretään uuteen aineistoon. Alkuperäinen aineisto poistetaan kartalta.'
    },
    loadData: {
      upload: 'Lataa tiedostot',
      tileset: 'Tiilijoukko',
      pasteData: 'Liitä',
      pasteLabel: 'Liitä tietoja',
      pasteHelp:
        'Tuetut muodot: <strong>GeoJSON</strong>, otsikkorivillinen <strong>CSV</strong> ja pilkuilla tai tyhjeillä erotetut <strong>H3-solutunnukset</strong>.',
      pasteHelpWithoutH3:
        'Tuetut muodot: <strong>GeoJSON</strong> ja otsikkorivillinen <strong>CSV</strong>.',
      pasteCsvLabel: 'Liitetty CSV',
      pasteGeojsonLabel: 'Liitetty GeoJSON',
      pasteInvalidCsv: 'Anna CSV, jossa on sarakeotsikot ja vähintään yksi tietorivi.',
      pasteInvalidGeojson: 'Anna kelvollinen GeoJSON, jossa on vähintään yksi geometria.',
      pasteH3Unavailable: 'H3-solutunnusten luettelot eivät ole käytössä tässä sovelluksessa.',
      h3Label: 'H3-solutunnukset',
      h3Invalid:
        '{count, plural, one {# virheellinen H3-solutunnus} other {# virheellistä H3-solutunnusta}}: {examples}',
      pasteTooLong: 'Liitä enintään {limit, number} merkkiä kerrallaan.',
      storageShort: 'Tallennustilasta',
      storage: 'Lataa tallennustilasta',
      autoCreateLayers: 'Luo tasot automaattisesti',
      autoCreateLayersInfo:
        'kepler.gl tunnistaa tasot automaattisesti, jos tiedoston sarakkeiden nimet noudattavat tiettyjä nimeämiskäytäntöjä.',
      processingLayers: 'Käsitellään tasojen tietoja',
      readyToAdd: 'Valmis lisättäväksi',
      copyError: 'Kopioi virhe',
      copied: 'Kopioitu'
    },
    tripInfo: {
      title: 'Luo matkoja GeoJsonista',
      titleTable: 'Luo matkoja pisteluettelosta',
      description1:
        'Reitin animoimiseksi GeoJSON-aineiston geometriatyypin täytyy olla `LineString`, ja LineString-koordinaateissa täytyy olla 4 elementtiä muodossa\n```json\n[longitude, latitude, altitude, timestamp]\n```\nNeljäs elementti on aikaleima. Kelvollisia aikaleimamuotoja ovat unix-aika sekunteina, kuten `1564184363`, tai millisekunteina, kuten `1564184363000`.',
      descriptionTable1:
        'Matkat voidaan luoda yhdistämällä luettelo pisteistä leveys- ja pituusasteista, lajittelemalla aikaleiman mukaan ja ryhmittelemällä yksilöivillä tunnuksilla.',
      example: 'Esimerkki GeoJSON',
      exampleTable: 'Esimerkki-CSV'
    },
    iconInfo: {
      title: 'Miten piirtää kuvakkeita',
      description1:
        'Luo csv-tiedostoosi sarake ja kirjoita siihen haluamasi kuvakkeen nimi. Voit jättää solun tyhjäksi, jos et halua näyttää kuvaketta joillakin pisteillä. Kun sarakkeen nimi on',
      code: 'icon',
      description2: ' kepler.gl luo automaattisesti kuvaketason sinua varten.',
      example: 'Esimerkki:',
      icons: 'Kuvakkeet'
    },
    polygonInfo: {
      title: 'Luo polygonitaso GeoJSON-kohteesta',
      titleTable: 'Luo polku pisteistä',
      description:
        'Polygonin voi luoda seuraavista:\n__1. GeoJSON Feature Collection__\n__2. CSV, jossa on geometriasarake__\n\n### 1. Luo polygoni GeoJSON-tiedostosta\n\nKun lataat GeoJSON-tiedoston, joka sisältää FeatureCollection-kokoelman, polygonitaso luodaan automaattisesti\n\nEsimerkki-GeoJSON\n```json\n{\n  "type": "FeatureCollection",\n  "features": [{\n      "type": "Feature",\n      "geometry": {\n          "type": "Point",\n          "coordinates": [102.0, 0.5]\n      },\n      "properties": {\n          "prop0": "value0"\n      }\n  }, {\n      "type": "Feature",\n      "geometry": {\n          "type": "LineString",\n          "coordinates": [\n              [102.0, 0.0],\n              [103.0, 1.0],\n              [104.0, 0.0],\n              [105.0, 1.0]\n          ]\n      },\n      "properties": {\n        "prop0": "value0"\n      }\n  }]\n}\n```\n\n### 2. Luo polygoni CSV-taulukon geometriasarakkeesta\nGeometriat (polygonit, pisteet, viivat jne.) voidaan upottaa CSV-tiedostoon `GeoJSON`- tai `WKT`-muotoisena merkkijonona.\n\n#### 2.1 `GeoJSON`-merkkijono\nEsimerkki: data.csv, jossa on `GeoJSON`-merkkijono\n```txt\nid,_geojson\n1,"{""type"":""Polygon"",""coordinates"":[[[-74.158491,40.835947],[-74.157914,40.83902]]]}"\n```\n\n#### 2.2 `WKT`-merkkijono\nEsimerkki: data.csv, jossa on `WKT`-merkkijono\n[Well-Known Text (WKT)](https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format) -esitysmuoto on suunniteltu geometriatietojen siirtämiseen ASCII-muodossa.\n\nEsimerkki: data.csv, jossa on WKT\n```txt\nid,_geojson\n1,"POLYGON((0 0,10 0,10 10,0 10,0 0),(5 5,7 5,7 7,5 7, 5 5))"\n```\n',
      descriptionTable: `Polut voidaan luoda yhdistämällä luettelo pisteistä leveys- ja pituusasteista, lajittelemalla indeksikentän (esim. aikaleima) mukaan ja ryhmittelemällä yksilöivillä tunnuksilla.

  ### Tason sarakkeet:
  - **id**: - *pakollinen*&nbsp;- \`id\`-saraketta käytetään pisteiden ryhmittelyyn. Pisteet, joilla on sama id, yhdistetään yhdeksi poluksi.
  - **lat**: - *pakollinen*&nbsp;- Pisteen leveysaste
  - **lon**: - *pakollinen*&nbsp;- Pisteen pituusaste
  - **alt**: - *valinnainen*&nbsp;- Pisteen korkeus
  - **sort by**: - *valinnainen*&nbsp;- \`sort by\`-saraketta käytetään pisteiden lajitteluun; jos ei ole määritetty, pisteet lajitellaan rivin indeksin mukaan.
`,
      exampleTable: 'Esimerkki-CSV'
    },
    storageMapViewer: {
      lastModified: 'Viimeksi muokattu {lastUpdated} sitten',
      back: 'Takaisin'
    },
    overwriteMap: {
      title: 'Tallennetaan karttaa...',
      alreadyExists: 'on jo {mapSaved}:ssa. Haluatko ylikirjoittaa sen?'
    },
    loadStorageMap: {
      back: 'Takaisin',
      goToPage: 'Mene Kepler.gl {displayName} sivullesi',
      storageMaps: 'Tallennus / Kartat',
      noSavedMaps: 'Ei tallennettuja karttoja vielä',
      searchMaps: 'Etsi tallennettuja karttoja nimellä',
      noMatchingMaps: 'Hakua vastaavia tallennettuja karttoja ei löytynyt',
      foursquareStorageMessage:
        'Tässä näytetään vain kartat, jotka on tallennettu Kepler.gl > Tallenna > Foursquare-tallennus -vaihtoehdon avulla'
    }
  },
  header: {
    visibleLayers: 'Näkyvissä olevat tasot',
    layerLegend: 'Tason selite',
    annotations: 'Merkinnät',
    charts: 'Kaaviot'
  },
  interactions: {
    tooltip: 'Vihje',
    brush: 'Harja',
    coordinate: 'Koordinaatit',
    annotation: 'Merkinnät',
    addAnnotation: 'Lisää merkintä',
    measureDistance: 'Mittaa etäisyys',
    showAnnotations: 'Näytä merkinnät',
    hideAnnotations: 'Piilota merkinnät',
    copyCoordinate: 'Kopioi koordinaatit',
    coordinateCopied: 'Kopioitu',
    locationInfo: 'Sijainnin tiedot',
    locationInfoLoading: 'Haetaan sijaintia…',
    locationInfoEmpty: 'Sijaintia ei löytynyt',
    locationInfoError: 'Haku epäonnistui. Yritä uudelleen',
    copyLocation: 'Kopioi sijainti',
    geocoder: 'Geokoodaus',
    mapInfo: 'Kartan tiedot',
    additionalAttributions: 'Muut lähdemaininnat',
    attributionLabel: 'Lähdemaininnan teksti',
    attributionDetails: 'URL tai lisätiedot (valinnainen)',
    addAttribution: 'Lisää lähdemaininta',
    editAttribution: 'Muokkaa: {title}',
    removeAttribution: 'Poista {title}',
    mapInfoHint: 'Nimi ja kuvaus näytetään kortissa kartan oikealla puolella.',
    mapInfoName: 'Nimi',
    mapInfoDescription: 'Kuvaus',
    mapInfoDescriptionHelp: 'Lisää linkki muodossa [teksti](https://example.com).',
    legend: 'Selite',
    legendHint: 'Valitse, mitkä tasot näkyvät selitteessä. Tasot pysyvät kartalla.',
    legendEmpty: 'Lisää taso valitaksesi, mitä selitteessä näkyy.',
    legendHiddenByGroup: 'Piilotettu, koska ryhmä on jätetty pois selitteestä',
    legendHighlightRanges: 'Korosta valittu väli',
    legendFadeOtherLayers: 'Himmennä myös muut tasot',
    legendHideInvisible: 'Jätä piilotetut tasot pois selitteestä',
    legendAllLayers: 'Kaikki tasot',
    fadeOnZoom: 'Häivytys zoomattaessa',
    fadeOnZoomHint: 'Aseta zoomausväli, jolla tasot ja merkinnät häivytetään.',
    fadeOnZoomAdd: 'Lisää ohjain',
    fadeOnZoomLayers: 'Tasot ja merkinnät',
    fadeOnZoomAppear: 'Ilmestyy',
    fadeOnZoomFullStart: 'Täysi näkyvyys alkaa',
    fadeOnZoomFullEnd: 'Täysi näkyvyys päättyy',
    fadeOnZoomDisappear: 'Katoaa',
    fadeOnZoomDelete: 'Poista ohjain'
  },
  camera: {
    enableBookmarks: 'Ota kirjanmerkit käyttöön',
    copyCoordinates: 'Kopioi koordinaatit',
    copiedCoordinates: 'Koordinaatit kopioitu',
    copyFailed: 'Koordinaatteja ei voitu kopioida',
    animation: 'Kamera-animaatio',
    animationAndBookmarks: 'Animaatio ja kirjanmerkit',
    animationHint: 'Animoi kartta tallennettujen näkymien välillä.',
    enableAnimation: 'Ota kamera-animaatio käyttöön',
    stop: 'Pysähdys',
    stopName: 'Pysähdyksen nimi',
    stopTrack: 'Animaation pysähdykset',
    holdSegment: 'Paikallaan',
    travelSegment: 'Siirtymä',
    pickCurrentLocation: 'Valitse nykyinen sijainti',
    currentView: 'Nykyinen näkymä',
    addStop: 'Lisää pysähdys',
    endOfTour: 'Kamera-ajon loppu',
    hold: 'Paikallaan (s)',
    travel: 'Siirtymä seuraavaan (s)',
    travelToFirst: 'Siirtymä ensimmäiseen (s)',
    loop: 'Palaa ensimmäiseen pysähdykseen',
    duplicate: 'Kopioi',
    goToStop: 'Siirry pysähdykseen',
    scrub: 'Kamera-ajon aika',
    elapsed: 'Kulunut aika',
    duration: 'Kamera-ajon kesto',
    pause: 'Tauko',
    play: 'Toista',
    restart: 'Aloita alusta',
    bookmarks: 'Kirjanmerkit',
    bookmark: 'Kirjanmerkki',
    bookmarkName: 'Kirjanmerkin nimi',
    reorderBookmark: 'Järjestä kirjanmerkki uudelleen',
    captureBookmark: 'Lisää kirjanmerkki',
    bookmarksHint: 'Tallenna näkymiä, joihin voit palata myöhemmin.',
    singleMap: 'Muokkaa kameranäkymiä käyttämällä yhtä 2D- tai 3D-karttaa.',
    goTo: 'Siirry',
    updateView: 'Päivitä näkymä',
    up: 'Ylös',
    down: 'Alas',
    delete: 'Poista'
  },
  layerBlending: {
    title: 'Tasojen sekoittuvuus',
    additive: 'lisäävä',
    normal: 'normaali',
    subtractive: 'vähentävä'
  },
  overlayBlending: {
    title: 'Kartan päällekkäissekoitus',
    description: 'Sekoita tasot taustakartan kanssa niin, että molemmat näkyvät.',
    screen: 'tumma taustakartta',
    normal: 'normaali',
    darken: 'vaalea taustakartta'
  },
  columns: {
    title: 'Sarakkeet',
    lat: 'lat',
    lng: 'lng',
    altitude: 'korkeus',
    alt: 'korkeus',
    id: 'id',
    timestamp: 'aika',
    icon: 'kuvake',
    angle: 'kulma (astetta)',
    geojson: 'geojson',
    geoarrow: 'geoarrow',
    geoarrow0: 'geoarrow lähde',
    geoarrow1: 'geoarrow kohde',
    token: 'token',
    sortBy: 'lajittele',
    neighbors: 'naapurit',
    arc: {
      lat0: 'lähteen lat tai hex id',
      lng0: 'lähteen lng tai hex id',
      lat1: 'kohteen lat tai hex id',
      lng1: 'kohteen lng tai hex id'
    },
    line: {
      alt0: 'lähteen korkeus',
      alt1: 'kohteen korkeus'
    },
    grid: {
      worldUnitSize: 'Ruutujen koko (km)'
    },
    hexagon: {
      worldUnitSize: 'Hexagonien säde (km)'
    },
    contour: {
      lat: 'Leveysaste',
      lng: 'Pituusaste',
      value: 'Arvo',
      weight: 'Painotus',
      density: 'Pisteiden lukumäärä'
    },
    flow: {
      source: {
        lat: 'lähteen lat',
        lng: 'lähteen lng',
        name: 'lähteen nimi',
        h3: 'lähteen H3'
      },
      target: {
        lat: 'kohteen lat',
        lng: 'kohteen lng',
        name: 'kohteen nimi',
        h3: 'kohteen H3'
      },
      count: 'lukumäärä'
    },
    hex_id: 'hex id',
    flowField: {u: 'U (itään)', v: 'V (pohjoiseen)', speed: 'Nopeus', direction: 'Suunta (mistä)'}
  },
  color: {
    customPalette: 'Mukautettu paletti',
    hexColors: 'Hex-värit',
    hexColorsInvalid: 'Anna kuusimerkkiset hex-värit pilkuilla tai välilyönneillä erotettuina.',
    hexColorsCount: 'Anna 2–{max} väriä.',
    hexColorsMatch: 'Anna {count} väriä nykyisten väriluokkien määrän mukaisesti.',
    hexColorsLabelConflict:
      'Säilytä luokat, joilla on mukautettu selitteen nimiö, ja käytä niille toisistaan erottuvia värejä.',
    steps: 'askeleet',
    type: 'tyyppi',
    colorBlindSafe: 'Värisokeusturvallinen',
    reversed: 'käänteinen',
    disableStepReason:
      'Askeleiden määrää ei voi muuttaa mukautetuilla värikatkaisuilla, käytä mukautettua palettia muokataksesi askeleita',
    preset: 'Esimääritetyt värit',
    picker: 'Värivalitsin'
  },
  scale: {
    colorScale: 'Värin skaala',
    sizeScale: 'Koon skaala',
    strokeScale: 'Viivan paksuuden skaala',
    strokeColorScale: 'Viivan värin skaala',
    fillPatternScale: 'Kuvion skaala',
    scale: 'Skaala'
  },
  fileUploader: {
    message: 'Raahaa ja pudota tiedostosi tänne',
    chromeMessage:
      '*Tiedostot käsitellään selaimessa. Suurten tiedostojen käsittelyssä muisti voi loppua; käytä tiilijoukkoa hyvin suurille aineistoille.',
    disclaimer:
      '*kepler.gl on selaimessa toimiva sovellus ilman taustapalvelinta. Tiedot ovat vain omalla koneellasi/selaimessasi. Tietoja tai karttadataa ei lähetetä millekään palvelimelle.',
    configUploadMessage:
      'Lisää tuettu tiedosto tai tallennettu kartta **Json**. Lue lisää [**tuetuista formaateista**]',
    replaceUploadMessage: 'Lisää tuettu tiedosto. Lue lisää [**tuetuista formaateista**]',
    browseFiles: 'selaa tiedostojasi',
    uploading: 'Lähetetään',
    downloading: 'Ladataan',
    fileNotSupported: 'Tiedosto {errorFiles} ei ole tuettu.',
    or: 'tai',
    dropMessage: 'Raahaa ja pudota tiedostosi tänne, {browse} tai',
    toAdd: 'Lisättävä karttaan',
    includeDataset: 'Sisällytä {name}',
    largeDataset: 'Suuri',
    largeDatasetWarning:
      'Tämä aineisto on suuri. Muisti voi loppua kesken, tasojen luonti voi kestää kauan ja renderöinti voi pätkiä.',
    columnTypes: 'Sarakkeiden tyypit',
    changeColumnTypes: 'Muuta tiedoston {name} sarakkeiden tyyppejä',
    applyColumnTypes: 'Käytä',
    unconvertedValues:
      '{count, plural, one {# arvo ei vastaa sarakkeensa tyyppiä ja jää tyhjäksi} other {# arvoa ei vastaa sarakkeensa tyyppiä ja jää tyhjäksi}}',
    readyToAdd: '{size} - Tiedosto valmis lisättäväksi karttaan',
    readyToAddNoSize: 'Tiedosto valmis lisättäväksi karttaan',
    loadingProgress: 'Ladataan ({loaded} / {total})',
    loading: 'Ladataan...',
    unableToLoad: 'Tiedostoa ei voitu ladata',
    unsupported: 'Tiedostotyyppiä tai -muotoa ei tueta',
    addImageSeparately: 'Lisää kuvat bittikarttoina pudottamalla ne yksi kerrallaan',
    addFilesBeforeImage: 'Lisää ensin muut tiedostot ja pudota tämä kuva sitten erikseen',
    urlPlaceholder: 'Syötä aineiston URL',
    fetch: 'Hae',
    addUrl: 'Lisää',
    format: 'Muoto',
    formatAuto: 'Automaattinen',
    cors: 'URL-osoitteen on sallittava [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS).'
  },
  density: 'tiheys',
  'Bug Report': 'Bugiraportointi',
  'User Guide': 'Opas',
  Save: 'Tallenna',
  Share: 'Jaa',
  flow: {
    tooltip: {
      location: {
        name: 'Nimi',
        incomingCount: 'Saapuvat',
        outgoingCount: 'Lähtevät',
        internalCount: 'Sisäiset'
      },
      flow: {
        sourceName: 'Lähtöpaikka',
        targetName: 'Määränpää',
        count: 'Lukumäärä'
      }
    }
  },
  jsonEditor: {
    apply: 'Käytä',
    format: 'Muotoile',
    reset: 'Nollaa',
    configApplied: 'Asetukset otettu käyttöön',
    applyFailed: 'Asetuksia ei voitu ottaa käyttöön',
    textarea: 'JSON-määritys'
  },
  tilesetSetup: {
    header: 'Vektoritiilien asetukset',
    rasterTileHeader: 'Rasteritiilien asetukset',
    addTilesetText: 'Lisää tiilijoukko'
  },
  geocoder: {
    title: 'Syötä osoite tai koordinaatit, esim. 37.79,-122.40',
    limitSearch: 'Rajaa haku näkymään',
    showLocationInfo: 'Sijainnin tiedot kartan valikossa',
    pinColor: 'Karttaneulan väri',
    focusMode: 'Tuloksen kohdistus',
    focusModes: {fitBounds: 'Sovita tulosalueeseen', centerPin: 'Keskitä karttaneulaan'}
  },
  fieldSelector: {
    reorderField: 'Järjestä {field} uudelleen',
    clearAll: 'Tyhjennä kaikki',
    formatting: 'Muotoilu'
  },
  compare: {
    modeLabel: 'Vertailutila',
    typeLabel: 'Vertailutyyppi',
    types: {
      absolute: 'Absoluuttinen',
      relative: 'Suhteellinen'
    }
  },
  mapAttribution: {sourceCredits: 'Lähdemaininnat'},
  mapPopover: {
    primary: 'Ensisijainen',
    editValues: 'Muokkaa arvoja',
    invalidValue: 'Anna kelvollinen arvo ({type})',
    bandValues: 'Kanavien arvot',
    rgbaChannels: 'RGBA-värikanavat',
    reportedValues: 'Ilmoitetut arvot',
    variableOverTime: '{variable} ajan funktiona',
    loadingSeries: 'Ladataan aikasarjaa…',
    partialSeries:
      'Näytetään {count, number}/{total, number} aika-askelta nykyisen ajan ympäriltä.',
    emptySeries: 'Tässä sijainnissa ei ole tietoja.',
    failedSeries: 'Aikasarjaa ei voitu ladata.',
    variableByDimension: '{variable} ulottuvuuden {dimension} mukaan',
    partialProfile:
      'Näytetään {count, number}/{total, number} profiilin tasoa nykyisen tason ympäriltä.',
    loadingProfile: 'Ladataan profiilia…',
    failedProfile: 'Profiilia ei voitu ladata.'
  },
  mapLegend: {
    min: 'Min',
    max: 'Maks',
    layers: {
      contour: {levels: 'Käyrien arvot'},
      line: {
        singleColor: {
          sourceColor: 'Lähde',
          targetColor: 'Kohde'
        }
      },
      arc: {
        singleColor: {
          sourceColor: 'Lähde',
          targetColor: 'Kohde'
        }
      },
      default: {
        singleColor: {
          color: 'Täyttöväri',
          strokeColor: 'Ääriviiva'
        }
      }
    }
  }
};
