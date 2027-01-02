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
 * js/app/main.js calls MunchiesMap3D.init(bridge) once the Leaflet map is set up, and
 * MunchiesMap3D.openFromUrl() once it has applied the start view (a shared link with 3d=1).
 * Desktop browsers only (mouse/trackpad + WebGL); the button stays hidden on phones/tablets.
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
  // Upper bound for DOM markers at once; clustering normally keeps it far below this.
  var MAX_HTML_MARKERS = 600;

  var bridge = null;
  var map3d = null;
  var loadPromise = null;
  var active = false;
  var pitch = DEFAULT_PITCH;
  var bearing = 0;
  var currentPoints = [];
  var routeSignature = '';
  var ignoreNextLeafletMove = false;
  // Box zoom (Shift+drag) moves the camera without an originalEvent; the move after 'boxzoomend' is the user's.
  var boxZoomPending = false;
  // A shared link with 3d=1: opened by openFromUrl() once the app has applied the link's view.
  var openFromUrlPending = false;
  var refreshTimer = null;
  var popup = null;
  var maplibre = null;
  // 'cluster' | 'plain' | 'hidden', decided by the same settings as the 2D map.
  var displayMode = 'cluster';
  var dataSignature = '';
  var markerKey = '';
  // HTML markers currently on the map, keyed by 'p<idx>' (POI) or 'c<cluster_id>:<count>' (cluster).
  var markers = new Map();
  var markerUpdateQueued = false;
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

  // Desktop browsers only: a fine pointer that can hover (mouse/trackpad). Phones and tablets
  // are left out on purpose (performance, and touch gestures already pan/zoom the 2D map).
  function isDesktopBrowser() {
    try {
      return !!(root.matchMedia && root.matchMedia('(hover: hover) and (pointer: fine)').matches);
    } catch (_) {
      return false;
    }
  }

  function isSupported() {
    return isDesktopBrowser() && hasWebGl();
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
        properties: { idx: i }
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

  function pointsSignature(points) {
    var ids = new Array(points.length);
    for (var i = 0; i < points.length; i++) ids[i] = points[i] && points[i].id;
    return points.length + ':' + ids.join('|');
  }

  function applyDisplayMode() {
    // Only the source of the active mode is rendered (and therefore loaded/clustered).
    map3d.setLayoutProperty('poi-cluster-anchor', 'visibility', displayMode === 'cluster' ? 'visible' : 'none');
    map3d.setLayoutProperty('poi-plain-anchor', 'visibility', displayMode === 'plain' ? 'visible' : 'none');
  }

  function refreshData() {
    if (!map3d || !layersReady) return;
    currentPoints = bridge.getPoints() || [];
    var signature = pointsSignature(currentPoints);
    if (signature !== dataSignature) {
      dataSignature = signature;
      var data = poisToGeoJson(currentPoints);
      map3d.getSource('pois-cluster').setData(data);
      map3d.getSource('pois-plain').setData(data);
    }
    var nextMode = bridge.getPoiDisplayMode();
    // Icons depend on settings (badges, hidden, favourites): rebuild markers only when the data,
    // the mode or those settings changed, so plain camera moves do not make markers flicker.
    var nextMarkerKey = signature + '#' + nextMode + '#' + bridge.getMarkerStateKey();
    if (nextMarkerKey !== markerKey) {
      markerKey = nextMarkerKey;
      displayMode = nextMode;
      applyDisplayMode();
      clearMarkers();
    }
    queueMarkerUpdate();

    var routeSource = map3d.getSource('route');
    if (routeSource) {
      var latLngs = bridge.getRouteLatLngs() || [];
      var first = latLngs[0];
      var last = latLngs[latLngs.length - 1];
      var routeSig = latLngs.length + ':' + (first ? first.lat + ',' + first.lng : '') + ':' + (last ? last.lat + ',' + last.lng : '');
      if (routeSig !== routeSignature) {
        routeSignature = routeSig;
        routeSource.setData(routeToGeoJson(latLngs));
      }
    }
  }

  function clearMarkers() {
    markers.forEach(function (marker) { marker.remove(); });
    markers.clear();
  }

  function buildElement(spec) {
    var el = document.createElement('div');
    el.className = spec.className + ' map3d-marker';
    el.style.width = spec.size + 'px';
    el.style.height = spec.size + 'px';
    el.innerHTML = spec.html;
    return el;
  }

  function createPoiMarker(idx, coords) {
    var pt = currentPoints[idx];
    if (!pt) return null;
    var el = buildElement(bridge.getMarkerSpec(pt));
    el.addEventListener('click', function (event) {
      event.stopPropagation();
      if (popup) popup.remove();
      var opened = new maplibre.Popup({ maxWidth: '320px', className: 'map3d-popup', offset: 16 })
        .setLngLat([pt.lng, pt.lat])
        .setHTML(bridge.popupHtml(pt))
        .addTo(map3d);
      popup = opened;
      // The app wires the popup's buttons (favorite, Hide) as for the 2D popups.
      if (bridge.onPopupOpen) bridge.onPopupOpen(opened.getElement(), { close: function () { opened.remove(); } });
    });
    return new maplibre.Marker({ element: el, anchor: 'center' }).setLngLat(coords);
  }

  function createClusterMarker(clusterId, count, coords) {
    var el = buildElement(bridge.getClusterSpec(count));
    el.addEventListener('click', function (event) {
      event.stopPropagation();
      var source = map3d.getSource('pois-cluster');
      Promise.resolve(source.getClusterExpansionZoom(clusterId)).then(function (zoom) {
        map3d.easeTo({ center: coords, zoom: zoom }, { originalEvent: event });
      }).catch(function () {});
    });
    return new maplibre.Marker({ element: el, anchor: 'center' }).setLngLat(coords);
  }

  // Classic MapLibre "HTML clusters" pattern: the GeoJSON source does the clustering, we place
  // DOM markers (the very same markup as the 2D Leaflet markers) for what it currently returns.
  function updateMarkers() {
    markerUpdateQueued = false;
    if (!map3d || !layersReady || !active) return;
    if (displayMode === 'hidden') {
      clearMarkers();
      return;
    }
    var sourceId = displayMode === 'cluster' ? 'pois-cluster' : 'pois-plain';
    if (!map3d.getSource(sourceId) || !map3d.isSourceLoaded(sourceId)) return;
    var features = map3d.querySourceFeatures(sourceId);
    var bounds = map3d.getBounds();
    var next = new Map();
    for (var i = 0; i < features.length && next.size < MAX_HTML_MARKERS; i++) {
      var f = features[i];
      var props = f.properties || {};
      var coords = f.geometry.coordinates;
      if (!bounds.contains(coords)) continue;
      var key = props.cluster ? 'c' + props.cluster_id + ':' + props.point_count : 'p' + props.idx;
      if (next.has(key)) continue; // features repeat across tile borders
      var marker = markers.get(key);
      if (!marker) {
        marker = props.cluster
          ? createClusterMarker(props.cluster_id, props.point_count, coords)
          : createPoiMarker(props.idx, coords);
        if (!marker) continue;
        marker.addTo(map3d);
      }
      next.set(key, marker);
    }
    markers.forEach(function (marker, key) { if (!next.has(key)) marker.remove(); });
    markers = next;
  }

  function queueMarkerUpdate() {
    if (markerUpdateQueued) return;
    markerUpdateQueued = true;
    requestAnimationFrame(updateMarkers);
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

    // Two sources over the same data: MapLibre clustering is a per-source setting, and the 2D
    // map switches between clustered and plain markers depending on the user's threshold.
    // Leaflet stops clustering at zoom 18, i.e. MapLibre zoom 17 (see ZOOM_OFFSET).
    map3d.addSource('pois-cluster', {
      type: 'geojson',
      data: poisToGeoJson([]),
      cluster: true,
      clusterMaxZoom: 16,
      clusterRadius: 60
    });
    map3d.addSource('pois-plain', { type: 'geojson', data: poisToGeoJson([]) });
    // Invisible layers: they only make MapLibre load the sources so querySourceFeatures() works.
    // The visible markers are DOM elements (see updateMarkers).
    ['cluster', 'plain'].forEach(function (kind) {
      map3d.addLayer({
        id: 'poi-' + kind + '-anchor',
        type: 'circle',
        source: 'pois-' + kind,
        paint: { 'circle-radius': 1, 'circle-opacity': 0, 'circle-stroke-opacity': 0 }
      });
    });
  }

  function wireInteractions() {
    map3d.on('moveend', queueMarkerUpdate);
    map3d.on('sourcedata', function (e) {
      if ((e.sourceId === 'pois-cluster' || e.sourceId === 'pois-plain') && e.isSourceLoaded) queueMarkerUpdate();
    });
  }

  function createMap(maplibregl) {
    maplibre = maplibregl;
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
    map3d.on('boxzoomend', function () { boxZoomPending = true; });
    // 3D -> 2D: move the Leaflet map so region loading, filters and the URL follow the 3D camera.
    map3d.on('moveend', function (e) {
      if (!active) return;
      pitch = Math.round(map3d.getPitch());
      bearing = Math.round(map3d.getBearing());
      // A move that mirrors the Leaflet map must not be written back (rounding could drift).
      if (e && e.fromLeaflet) return;
      // Only camera moves of the user (mouse, keyboard, controls, cluster click) carry an
      // originalEvent, plus the box zoom flagged above. Anything else (resize, a re-open) must not
      // overwrite the Leaflet view, which stays the source of truth.
      var byUser = Boolean((e && e.originalEvent) || boxZoomPending);
      boxZoomPending = false;
      if (!byUser) {
        bridge.updateUrl();
        return;
      }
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
      wireInteractions();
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
    if (isLoading) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
    btn.classList.toggle('is-active', isOn);
    // Also while loading (a shared 3D link waits for the start view): rain mode would remember the
    // view of that moment and restore it when the 3D view switches it off.
    var rainBtn = $('rainRadarBtn');
    if (rainBtn) rainBtn.disabled = isOn || Boolean(isLoading);
  }

  function open() {
    if (active) return Promise.resolve();
    if (!isSupported()) {
      bridge.toast('3D view is only available in desktop browsers.');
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
    clearMarkers();
    markerKey = '';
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
    // The button starts hidden in the HTML so it never flashes up on phones and tablets.
    // Shared links with 3d=1 then simply open in 2D there.
    if (!isSupported()) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    btn.addEventListener('click', function () {
      // A shared 3D link is still loading (the button shows the loading state): it opens by itself.
      if (openFromUrlPending) return;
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
      map3d.jumpTo({ center: view.center, zoom: view.zoom }, { fromLeaflet: true });
    });

    new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    // Not opened here: until the app has applied the link's view (after loading the manifest), the
    // Leaflet map shows the fallback view, and opening would write that into the URL and the camera.
    if (!readUrlState()) return;
    if (navigator.onLine === false) {
      open(); // only shows the "needs an internet connection" notice
      return;
    }
    openFromUrlPending = true;
    // Start the download right away, as before; open() shows the 3D view or the error.
    setButtonState(false, true);
    loadMapLibre().catch(function () {});
  }

  // Called by main.js once the start view (shared view, location or fallback) is set.
  function openFromUrl() {
    if (!openFromUrlPending) return Promise.resolve();
    openFromUrlPending = false;
    return open();
  }

  root.MunchiesMap3D = {
    // For tests and debugging: number of POIs currently shown in 3D (null until layers are ready).
    getPoiCount: function () { return layersReady ? currentPoints.length : null; },
    getDisplayMode: function () { return displayMode; },
    getMarkerCounts: function () {
      var counts = { poi: 0, cluster: 0 };
      markers.forEach(function (_, key) { counts[key.charAt(0) === 'c' ? 'cluster' : 'poi'] += 1; });
      return counts;
    },
    init: init,
    openFromUrl: openFromUrl,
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
