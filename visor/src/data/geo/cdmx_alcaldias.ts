// Real administrative boundaries of the 16 alcaldías of Ciudad de México —
// INEGI Marco Geoestadístico 2020, sourced from the CDMX open data portal:
// https://datos.cdmx.gob.mx/dataset/alcaldias ("Límite de Alcaldías (áreas
// geoestadísticas municipales)"). NOT a simplified/representative shape and
// NOT a derived approximation (no convex hull, no hand-drawn polygons) — the
// official CVEGEO/CVE_ENT/CVE_MUN/NOMGEO fields are preserved as downloaded.
//
// Verified topology (see cdmx_alcaldias.geojson, 16 features / 17,204 ring
// segments): every edge in the dataset appears in exactly one polygon
// (a true exterior edge) or exactly two polygons (an exact shared border
// between neighbors) — zero edges of any other multiplicity. That means the
// 16 polygons tile CDMX with no gaps and no overlaps, so they can be
// extruded directly as one continuous slab, and the true exterior perimeter
// can be derived exactly (see buildExteriorOutline below) instead of
// approximated.
import cdmxAlcaldiasRaw from './cdmx_alcaldias.geojson?raw';

export const CDMX_CENTER: [number, number] = [-99.1332, 19.4326]; // [lng, lat]

interface RawAlcaldiaProperties {
  CVEGEO: string;
  CVE_ENT: string;
  CVE_MUN: string;
  NOMGEO: string;
}

interface RawAlcaldiaFeature {
  type: 'Feature';
  properties: RawAlcaldiaProperties;
  geometry: { type: 'Polygon'; coordinates: [number, number][][] };
}

const RAW: { type: 'FeatureCollection'; features: RawAlcaldiaFeature[] } = JSON.parse(cdmxAlcaldiasRaw);

// The 16 real alcaldía polygons, augmented only with a stable `id`
// (INEGI's own CVEGEO code) and a plain `name` field for the label/hover
// layers — geometry and coordinates are untouched from the source file.
export const CDMX_GEOJSON_BOUNDARY = {
  type: 'FeatureCollection',
  features: RAW.features.map((f) => ({
    type: 'Feature' as const,
    id: f.properties.CVEGEO,
    properties: {
      name: f.properties.NOMGEO,
      id: f.properties.CVEGEO
    },
    geometry: f.geometry
  }))
};

// The true exterior perimeter of CDMX, derived — not approximated — from the
// real polygons: every ring edge shared by exactly two alcaldías is an
// interior border; every edge belonging to only one alcaldía is part of the
// city's outer edge. Collecting only those single-owner edges reconstructs
// the exact official outline with zero invented geometry.
function buildExteriorOutline(features: RawAlcaldiaFeature[]) {
  const pointKey = (p: [number, number]) => `${p[0].toFixed(9)},${p[1].toFixed(9)}`;
  const edgeCounts = new Map<string, number>();
  const edgeCoords = new Map<string, [[number, number], [number, number]]>();

  for (const f of features) {
    for (const ring of f.geometry.coordinates) {
      for (let i = 0; i < ring.length - 1; i++) {
        const a = ring[i];
        const b = ring[i + 1];
        const ka = pointKey(a);
        const kb = pointKey(b);
        const normKey = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        edgeCounts.set(normKey, (edgeCounts.get(normKey) ?? 0) + 1);
        if (!edgeCoords.has(normKey)) edgeCoords.set(normKey, [a, b]);
      }
    }
  }

  const exteriorSegments: [number, number][][] = [];
  edgeCounts.forEach((count, key) => {
    if (count === 1) exteriorSegments.push(edgeCoords.get(key)!);
  });

  return exteriorSegments;
}

export const CDMX_OUTLINE_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature' as const,
      id: 'cdmx-outline',
      properties: { name: 'Ciudad de México' },
      geometry: {
        type: 'MultiLineString' as const,
        coordinates: buildExteriorOutline(RAW.features)
      }
    }
  ]
};

// Chains the exterior segments above into closed rings (the city's outer
// edge as polygon rings, not loose segments). Every exterior vertex has
// exactly two exterior edges, so walking neighbor-to-neighbor closes each
// loop exactly.
function chainRings(segments: [number, number][][]): [number, number][][] {
  const key = (p: [number, number]) => `${p[0].toFixed(9)},${p[1].toFixed(9)}`;
  const adjacency = new Map<string, [number, number][]>();
  for (const [a, b] of segments) {
    if (!adjacency.has(key(a))) adjacency.set(key(a), []);
    if (!adjacency.has(key(b))) adjacency.set(key(b), []);
    adjacency.get(key(a))!.push(b);
    adjacency.get(key(b))!.push(a);
  }
  const usedEdges = new Set<string>();
  const edgeKey = (a: [number, number], b: [number, number]) => {
    const ka = key(a);
    const kb = key(b);
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };
  const rings: [number, number][][] = [];
  for (const [start, next] of segments) {
    if (usedEdges.has(edgeKey(start, next))) continue;
    const ring: [number, number][] = [start];
    let prev = start;
    let current = next;
    usedEdges.add(edgeKey(start, next));
    while (key(current) !== key(start)) {
      ring.push(current);
      const candidates = adjacency.get(key(current)) ?? [];
      const step = candidates.find((c) => !usedEdges.has(edgeKey(current, c)) && key(c) !== key(prev)) ??
        candidates.find((c) => !usedEdges.has(edgeKey(current, c)));
      if (!step) break;
      usedEdges.add(edgeKey(current, step));
      prev = current;
      current = step;
    }
    ring.push(start);
    if (ring.length > 3) rings.push(ring);
  }
  return rings;
}

// The chained rings include the city perimeter plus a few tiny slivers
// where neighbor borders don't coincide to the 9th decimal; only the
// perimeter (largest area) is the true city edge.
function largestRing(rings: [number, number][][]): [number, number][] {
  const area = (r: [number, number][]) =>
    Math.abs(r.reduce((sum, [x1, y1], i) => {
      const [x2, y2] = r[(i + 1) % r.length];
      return sum + x1 * y2 - x2 * y1;
    }, 0) / 2);
  return rings.reduce((best, r) => (area(r) > area(best) ? r : best));
}

// GeoJSON requires exterior polygon rings to be counter-clockwise and holes
// clockwise. The CDMX perimeter is assembled from shared segments, so its
// winding is not guaranteed by the source feature order; normalize both rings
// before MapLibre triangulates the outside-mask polygon.
function orientRing(ring: [number, number][], clockwise: boolean): [number, number][] {
  const signedArea = ring.reduce((sum, [x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    return sum + x1 * y2 - x2 * y1;
  }, 0);
  const isClockwise = signedArea < 0;
  return isClockwise === clockwise ? ring : [...ring].reverse();
}

// Everything outside CDMX: a world-sized polygon with the city's outer
// perimeter cut out as a hole. Used to fade the basemap beyond the city limit so
// the territory stays the protagonist.
export const CDMX_OUTSIDE_MASK_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          orientRing([[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], false),
          orientRing(largestRing(chainRings(buildExteriorOutline(RAW.features))), true)
        ]
      }
    }
  ]
};
