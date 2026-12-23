export interface LatLngPoint {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two coordinates.
 * Used ONLY for straight-line spatial checks (e.g. off-route deviation, distance-from-polyline),
 * NEVER as a substitute for actual road routing distance!
 */
export function haversineDistanceKm(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  return Math.round(haversineDistanceKm(a, b) * 1000);
}

/**
 * Computes minimum distance in meters from a point to a polyline segment,
 * returning both the closest vertex index and approximate distance.
 */
export function distanceToRoutePolylineMeters(
  point: LatLngPoint,
  path: LatLngPoint[]
): { distanceMeters: number; closestIndex: number } {
  if (path.length === 0) {
    return { distanceMeters: Number.POSITIVE_INFINITY, closestIndex: -1 };
  }
  if (path.length === 1) {
    return {
      distanceMeters: haversineDistanceMeters(point, path[0]),
      closestIndex: 0,
    };
  }

  let minMeters = Number.POSITIVE_INFINITY;
  let closestIdx = 0;

  // Approximate local equirectangular projection for fast segment distance
  const cosLat = Math.cos(toRadians(point.lat));
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.max(0.1, cosLat);

  const px = point.lng * metersPerDegLng;
  const py = point.lat * metersPerDegLat;

  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const ax = a.lng * metersPerDegLng;
    const ay = a.lat * metersPerDegLat;
    const bx = b.lng * metersPerDegLng;
    const by = b.lat * metersPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    }

    const projX = ax + t * dx;
    const projY = ay + t * dy;
    const dist = Math.hypot(px - projX, py - projY);

    if (dist < minMeters) {
      minMeters = dist;
      closestIdx = t > 0.5 ? i + 1 : i;
    }
  }

  return { distanceMeters: Math.round(minMeters), closestIndex: closestIdx };
}

/**
 * Estimates remaining road distance along a polyline starting at closestIdx.
 */
export function remainingPolylineKm(
  current: LatLngPoint,
  path: LatLngPoint[],
  closestIdx: number
): number {
  if (path.length < 2 || closestIdx < 0) return 0;
  let total = haversineDistanceKm(current, path[Math.min(closestIdx, path.length - 1)]);
  for (let i = Math.max(0, closestIdx); i < path.length - 1; i++) {
    total += haversineDistanceKm(path[i], path[i + 1]);
  }
  return Math.round(total * 10) / 10;
}

export function formatDurationMinutes(totalMinutes: number): string {
  const mins = Math.max(1, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function sampleRoutePoints(path: LatLngPoint[], maxPoints = 30): LatLngPoint[] {
  if (path.length <= maxPoints) return path;
  const sampled: LatLngPoint[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.min(path.length - 1, Math.round((i / (maxPoints - 1)) * (path.length - 1)));
    sampled.push(path[idx]);
  }
  return sampled;
}
