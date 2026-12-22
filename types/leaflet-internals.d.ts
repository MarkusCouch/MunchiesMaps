// Leaflet and markercluster members that the app uses but @types/leaflet does not describe:
// internals patched by the markercluster guards (js/app/poi-layer.js) and the POI data on markers.
import 'leaflet';
import 'leaflet.markercluster';

declare module 'leaflet' {
  interface MarkerOptions {
    /** Popup and route data of the POI (js/app/poi-layer.js). */
    poiData?: Record<string, any>;
  }
  interface MarkerClusterGroup {
    _addLayer(...args: any[]): any;
  }
  interface MarkerCluster {
    __mmGuarded?: boolean;
    _recursivelyAddChildrenToMap(...args: any[]): any;
    /** The cluster group; `_map` is set while the group is on a map. */
    _group?: { _map?: Map | null };
  }
}
