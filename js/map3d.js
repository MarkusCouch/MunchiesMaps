/*
 * Optional 3D view (MVP).
 *
 * The 2D Leaflet map stays the source of truth: filters, region loading, GPX import, locate,
 * share links all keep working there. The 3D view is a MapLibre GL map laid over it that
 *   - is loaded only when the user opens it (vendor/maplibre-gl, ~1.4 MB),
 *   - drapes the same OSM / CARTO raster tiles over AWS Terrain Tiles (Terrarium DEM),
 *   - mirrors the currently loaded POIs (clustered) and the GPX route,
 *   - keeps its position in sync with the Leaflet map in both directions.
 *
 * index.html calls MunchiesMap3D.init(bridge) once the Leaflet map is set up.
 * Removing this file, its <script> tag and the #map3dBtn button switches the feature off.
 */
(function (root) {
  'use strict';

  var MAPLIBRE_JS = './vendor/maplibre-gl/maplibre-gl-csp.js';
  var MAPLIBRE_WORKER = './vendor/maplibre-gl/maplibre-gl-csp-worker.js';
  var MAPLIBRE_CSS = './vendor/maplibre-gl/maplibre-gl.css';
  var DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  var DEFAULT_PITCH = 60;
  var TERRAIN_EXAGGERATION = 1.4;
  // Leaflet uses 256 px tiles, MapLibre zoom levels are based on 512 px: same scale = zoom - 1.
  var ZOOM_OFFSET = 1;

  var bridge = null;
  var map3d = null;
  var loadPromise = null;
  var active = false;
  var pitch = DEFAULT_PITCH;
  var bearing = 0;
  var currentPoints = [];
  var routeSignature = '';
  var ignoreNextLeafletMove = false;
  var refreshTimer = null;
  var popup = null;
  // isStyleLoaded() stays false while tiles are loading, so track our own layers separately.
  var layersReady = false;

  function $(id) { return document.getElementById(id); }

  function hasWebGl() {
    try {
      var canvas = document.createElement('canvas');
      return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
    } catch (_) {
      return false;
    }
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = function () { reject(new Error('Could not load ' + src)); };
      document.head.appendChild(el);
    });
  }

  function loadMapLibre() {
    if (root.maplibregl) return Promise.resolve(root.maplibregl);
    if (loadPromise) return loadPromise;
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = MAPLIBRE_CSS;
    document.head.appendChild(css);
    loadPromise = loadScript(MAPLIBRE_JS).then(function () {
      root.maplibregl.setWorkerUrl(MAPLIBRE_WORKER);
      return root.maplibregl;
    }).catch(function (err) {
      loadPromise = null;
      throw err;
    });
    return loadPromise;
  }

  function readUrlState() {
    var params = new URLSearchParams(root.location.search);
    var p = Number(params.get('p'));
    var r = Number(params.get('r'));
    if (Number.isFinite(p) && params.has('p')) pitch = Math.max(0, Math.min(85, p));
    if (Number.isFinite(r) && params.has('r')) bearing = ((r % 360) + 360) % 360;
    return params.get('3d') === '1';
  }

  function buildStyle(isDark) {
    return {
      version: 8,
      sources: {
        osm: {
          type: 'raster',
          tiles: ['a', 'b', 'c'].map(function (s) { return 'https://' + s + '.tile.openstreetmap.org/{z}/{x}/{y}.png'; }),
          tileSize: 256,
          maxzoom: 19,
          attribution: '&copy; OpenStreetMap contributors'
        },
        carto: {
          type: 'raster',
          tiles: ['a', 'b', 'c', 'd'].map(function (s) { return 'https://' + s + '.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'; }),
          tileSize: 256,
          maxzoom: 19,
          attribution: '&copy; OpenStreetMap contributors, &copy; <a href="https://carto.com/attributions">CARTO</a>'
        },
        dem: {
          type: 'raster-dem',
          tiles: [DEM_TILES],
          tileSize: 256,
          maxzoom: 15,
          encoding: 'terrarium',
          attribution: 'Terrain: <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> (Mapzen)'
        },
        // Separate source for hillshading (MapLibre renders better than sharing it with terrain).
        demShade: { type: 'raster-dem', tiles: [DEM_TILES], tileSize: 256, maxzoom: 15, encoding: 'terrarium' }
      },
      layers: [
        { id: 'base-light', type: 'raster', source: 'osm', layout: { visibility: isDark ? 'none' : 'visible' } },
        { id: 'base-dark', type: 'raster', source: 'carto', layout: { visibility: isDark ? 'visible' : 'none' } },
        {
          id: 'hillshade',
          type: 'hillshade',
          source: 'demShade',
          paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#1f2937' }
        }
      ],
      terrain: { source: 'dem', exaggeration: TERRAIN_EXAGGERATION },
      sky: {
        'sky-color': isDark ? '#0b1220' : '#9cc9f5',
        'horizon-color': isDark ? '#1e293b' : '#e0eefc',
        'sky-horizon-blend': 0.6,
        'atmosphere-blend': 0.6
      }
    };
  }

  function leafletView() {
    var lmap = bridge.getMap();
    var c = lmap.getCenter();
    return { center: [c.lng, c.lat], zoom: Math.max(0, lmap.getZoom() - ZOOM_OFFSET) };
  }

  function poisToGeoJson(points) {
    var features = [];
    for (var i = 0; i < points.length; i++) {
      var pt = points[i];
      if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [pt.lng, pt.lat] },
        properties: { idx: i, color: bridge.getCategoryColor(pt.categoryId, pt.propsRef) }
      });
    }
    return { type: 'FeatureCollection', features: features };
  }

  function routeToGeoJson(latLngs) {
    var coords = [];
    for (var i = 0; i < latLngs.length; i++) {
      var p = latLngs[i];
      if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) coords.push([p.lng, p.lat]);
    }
    return {
      type: 'FeatureCollection',
      features: coords.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} }] : []
    };
  }

  function refreshData() {
    if (!map3d || !layersReady) return;
    var poiSource = map3d.getSource('pois');
    if (poiSource) {
      currentPoints = bridge.getPoints() || [];
      poiSource.setData(poisToGeoJson(currentPoints));
    }
    var routeSource = map3d.getSource('route');
    if (routeSource) {
      var latLngs = bridge.getRouteLatLngs() || [];
      var first = latLngs[0];
      var last = latLngs[latLngs.length - 1];
      var signature = latLngs.length + ':' + (first ? first.lat + ',' + first.lng : '') + ':' + (last ? last.lat + ',' + last.lng : '');
      if (signature !== routeSignature) {
        routeSignature = signature;
        routeSource.setData(routeToGeoJson(latLngs));
      }
    }
  }

  function scheduleRefresh() {
    if (!active) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshData, 150);
  }

  function applyTheme() {
    if (!map3d || !layersReady) return;
    var isDark = bridge.isDark();
    map3d.setLayoutProperty('base-light', 'visibility', isDark ? 'none' : 'visible');
    map3d.setLayoutProperty('base-dark', 'visibility', isDark ? 'visible' : 'none');
    map3d.setSky(buildStyle(isDark).sky);
  }

  function addDataLayers() {
    map3d.addSource('route', { type: 'geojson', data: routeToGeoJson([]) });
    map3d.addLayer({
      id: 'route-casing',
      type: 'line',
      source: 'route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.85 }
    });
    map3d.addLayer({
      id: 'route-line',
      type: 'line',
      source: 'route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ff0000', 'line-width': 4 }
    });

    map3d.addSource('pois', {
      type: 'geojson',
      data: poisToGeoJson([]),
      cluster: true,
      clusterMaxZoom: 15,
      clusterRadius: 50
    });
    map3d.addLayer({
      id: 'poi-clusters',
      type: 'circle',
      source: 'pois',
      filter: ['has', 'point_count'],
      paint: {
        // No glyph server is configured, so clusters show their size by radius and colour only.
        'circle-color': ['step', ['get', 'point_count'], '#4b5563', 25, '#1f2937', 100, '#111827'],
        'circle-opacity': 0.85,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
        'circle-pitch-scale': 'viewport',
        'circle-radius': ['step', ['get', 'point_count'], 14, 25, 18, 100, 24]
      }
    });
    map3d.addLayer({
      id: 'poi-points',
      type: 'circle',
      source: 'pois',
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 16, 9],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
        // Keep markers readable towards the horizon instead of shrinking them with perspective.
        'circle-pitch-scale': 'viewport',
        'circle-pitch-alignment': 'viewport'
      }
    });
  }

  function wireInteractions(maplibregl) {
    map3d.on('click', 'poi-points', function (e) {
      var feature = e.features && e.features[0];
      if (!feature) return;
      var pt = currentPoints[feature.properties.idx];
      if (!pt) return;
      if (popup) popup.remove();
      popup = new maplibregl.Popup({ maxWidth: '320px', className: 'map3d-popup' })
        .setLngLat([pt.lng, pt.lat])
        .setHTML(bridge.popupHtml(pt))
        .addTo(map3d);
    });
    map3d.on('click', 'poi-clusters', function (e) {
      var feature = e.features && e.features[0];
      if (!feature) return;
      var source = map3d.getSource('pois');
      Promise.resolve(source.getClusterExpansionZoom(feature.properties.cluster_id)).then(function (zoom) {
        map3d.easeTo({ center: feature.geometry.coordinates, zoom: zoom });
      }).catch(function () {});
    });
    ['poi-points', 'poi-clusters'].forEach(function (layerId) {
      map3d.on('mouseenter', layerId, function () { map3d.getCanvas().style.cursor = 'pointer'; });
      map3d.on('mouseleave', layerId, function () { map3d.getCanvas().style.cursor = ''; });
    });
  }

  function createMap(maplibregl) {
    var container = $('map3d');
    var view = leafletView();
    map3d = new maplibregl.Map({
      container: container,
      style: buildStyle(bridge.isDark()),
      center: view.center,
      zoom: view.zoom,
      pitch: pitch,
      bearing: bearing,
      maxPitch: 85,
      attributionControl: { compact: true }
    });
    map3d.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-left');
    map3d.addControl(new maplibregl.TerrainControl({ source: 'dem', exaggeration: TERRAIN_EXAGGERATION }), 'top-left');
    // 3D -> 2D: move the Leaflet map so region loading, filters and the URL follow the 3D camera.
    map3d.on('moveend', function () {
      if (!active) return;
      pitch = Math.round(map3d.getPitch());
      bearing = Math.round(map3d.getBearing());
      var c = map3d.getCenter();
      var lmap = bridge.getMap();
      var targetZoom = Math.round(map3d.getZoom() + ZOOM_OFFSET);
      var lc = lmap.getCenter();
      if (Math.abs(lc.lat - c.lat) > 1e-6 || Math.abs(lc.lng - c.lng) > 1e-6 || lmap.getZoom() !== targetZoom) {
        ignoreNextLeafletMove = true;
        lmap.setView([c.lat, c.lng], targetZoom, { animate: false });
      }
      bridge.updateUrl();
    });
    // 'style.load' rather than 'load': 'load' waits for tiles and never fires when terrain or
    // base tiles fail (offline, blocked), which would leave the 3D view without POIs.
    map3d.once('style.load', function () {
      addDataLayers();
      wireInteractions(maplibregl);
      layersReady = true;
      applyTheme();
      refreshData();
    });
    map3d.on('error', function (e) {
      // Missing tiles (offline, rate limits) should not break the view; just log them.
      console.warn('[3d] map error', e && e.error ? e.error.message || e.error : e);
    });
  }

  function setButtonState(isOn, isLoading) {
    var btn = $('map3dBtn');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(isOn));
    btn.setAttribute('aria-label', isOn ? 'Switch to 2D map' : 'Switch to 3D map');
    btn.title = isOn ? '2D map' : '3D map';
    btn.textContent = isLoading ? '…' : (isOn ? '2D' : '3D');
    btn.classList.toggle('is-active', isOn);
    var rainBtn = $('rainRadarBtn');
    if (rainBtn) rainBtn.disabled = isOn;
  }

  function open() {
    if (active) return Promise.resolve();
    if (!hasWebGl()) {
      bridge.toast('3D view is not supported on this device.');
      return Promise.resolve();
    }
    if (navigator.onLine === false) {
      bridge.toast('3D view needs an internet connection.');
      return Promise.resolve();
    }
    if (bridge.disableRainRadar) bridge.disableRainRadar();
    setButtonState(false, true);
    return loadMapLibre().then(function (maplibregl) {
      active = true;
      $('map3d').hidden = false;
      document.documentElement.classList.add('map3d-active');
      if (!map3d) {
        createMap(maplibregl);
      } else {
        map3d.resize();
        map3d.jumpTo(Object.assign(leafletView(), { pitch: pitch, bearing: bearing }));
        refreshData();
      }
      setButtonState(true, false);
      bridge.updateUrl();
    }).catch(function (err) {
      console.error('[3d]', err);
      setButtonState(false, false);
      bridge.toast('3D view could not be loaded.');
    });
  }

  function close() {
    if (!active) return;
    active = false;
    if (popup) popup.remove();
    $('map3d').hidden = true;
    document.documentElement.classList.remove('map3d-active');
    setButtonState(false, false);
    var lmap = bridge.getMap();
    lmap.invalidateSize();
    bridge.updateUrl();
  }

  function init(nextBridge) {
    bridge = nextBridge;
    var btn = $('map3dBtn');
    if (!btn || !$('map3d')) return;
    if (!hasWebGl()) {
      btn.hidden = true;
      return;
    }
    btn.addEventListener('click', function () {
      if (active) close(); else open();
    });

    // 2D -> 3D: locate, GPX fitBounds, share links etc. move the Leaflet map; follow them.
    bridge.getMap().on('moveend', function () {
      if (ignoreNextLeafletMove) {
        ignoreNextLeafletMove = false;
        return;
      }
      if (!active || !map3d) return;
      var view = leafletView();
      map3d.jumpTo({ center: view.center, zoom: view.zoom });
    });

    new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    if (readUrlState()) open();
  }

  root.MunchiesMap3D = {
    // For tests and debugging: number of POIs currently shown in 3D (null until layers are ready).
    getPoiCount: function () { return layersReady ? currentPoints.length : null; },
    init: init,
    open: open,
    close: close,
    isActive: function () { return active; },
    // Called by index.html whenever the set of visible POIs or the route may have changed.
    notifyDataChanged: scheduleRefresh,
    // Extra share-link params, written by buildShareUrl in index.html.
    getShareParams: function () {
      if (!active) return null;
      var params = { '3d': '1' };
      if (pitch !== DEFAULT_PITCH) params.p = String(pitch);
      if (bearing) params.r = String(bearing);
      return params;
    }
  };
}(typeof window !== 'undefined' ? window : this));
