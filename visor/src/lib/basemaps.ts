// Raster basemaps for MapEngine. Esri's public tile services need no API
// key; attribution is mandatory and is rendered by MapEngine's footer.

export type BasemapKind = 'calles' | 'satelite' | 'ninguno';

export const BASEMAP_OPTIONS: { id: BasemapKind; label: string }[] = [
  { id: 'calles', label: 'Calles' },
  { id: 'satelite', label: 'Satélite' },
  { id: 'ninguno', label: 'Sin base' }
];

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export const BASEMAP_SOURCES = {
  'basemap-calles': {
    type: 'raster' as const,
    tiles: [`${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`],
    tileSize: 256,
    maxzoom: 16
  },
  'basemap-calles-labels': {
    type: 'raster' as const,
    tiles: [`${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`],
    tileSize: 256,
    maxzoom: 16
  },
  'basemap-satelite': {
    type: 'raster' as const,
    tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`],
    tileSize: 256,
    maxzoom: 19
  }
};

export const BASEMAP_ATTRIBUTION: Record<Exclude<BasemapKind, 'ninguno'>, string> = {
  calles: 'Mapa base: Esri, HERE, Garmin, © OpenStreetMap',
  satelite: 'Imagen: Esri, Maxar, Earthstar Geographics'
};
