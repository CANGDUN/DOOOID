// 地球上の距離と方位。点は { lat, lon }（度）で表す

export const RADIANS = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;

/** 近い2点の距離（km）。平面とみなして速く求める */
export function shortDistanceKm(a, b) {
  const x = (b.lon - a.lon) * RADIANS * Math.cos(((a.lat + b.lat) / 2) * RADIANS);
  const y = (b.lat - a.lat) * RADIANS;
  return EARTH_RADIUS_KM * Math.hypot(x, y);
}

/** 大圏距離（km） */
export function greatCircleKm(a, b) {
  const h =
    Math.sin(((b.lat - a.lat) * RADIANS) / 2) ** 2 +
    Math.cos(a.lat * RADIANS) *
      Math.cos(b.lat * RADIANS) *
      Math.sin(((b.lon - a.lon) * RADIANS) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** from から to への方位（0〜360度） */
export function bearing(from, to) {
  const x = (to.lon - from.lon) * Math.cos(from.lat * RADIANS);
  return (Math.atan2(x, to.lat - from.lat) / RADIANS + 360) % 360;
}

/** 2つの方位の差（0〜180度） */
export const angleDifference = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/** 経度を360度単位でずらし、reference に最も近くする（日付変更線をまたぐ線をつなぐため） */
export const nearLongitude = (lon, reference) => lon + 360 * Math.round((reference - lon) / 360);
