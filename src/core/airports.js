// 空港データ（airports.json）の検索
import { shortDistanceKm } from './geo.js';

const NEAREST_LIMIT_KM = 9;
const NEAREST_LATITUDE_RANGE = 0.2;

let airportsByCode = new Map();

/**
 * airports.json の行 [IATA, ICAO, タイムゾーン, 緯度, 経度, 滑走路[], 地名] を読み込む。
 * 滑走路 [名前, 緯度, 経度, 反対側の名前, 緯度, 経度] は、両端の組 [{ name, lat, lon }, ...] にする。
 */
export function setAirports(rows) {
  airportsByCode = new Map(
    rows.map(([iata, icao, timeZone, lat, lon, runways, name]) => [
      iata,
      { iata, icao, timeZone, lat, lon, runways: runways.map(toRunwayEnds), name: name || '' },
    ]),
  );
}

const toRunwayEnds = ([nameA, latA, lonA, nameB, latB, lonB]) => [
  { name: nameA, lat: latA, lon: lonA },
  { name: nameB, lat: latB, lon: lonB },
];

export const getAirport = (code) => airportsByCode.get(code);
export const listAirports = () => [...airportsByCode.values()];
export const timeZoneOf = (code) => getAirport(code)?.timeZone || 'UTC';

const normalizeName = (text) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** 空港の入力をIATAコードにする。ICAOコードと地名も、1つに決まれば受け付ける。決まらなければ空 */
export function findAirportCode(input) {
  const query = normalizeName(input || '');
  if (!query) return '';
  if (airportsByCode.has(query.toUpperCase())) return query.toUpperCase();

  const airports = listAirports();
  const onlyMatch = (predicate) => {
    const matches = airports.filter(predicate);
    return matches.length === 1 ? matches[0].iata : '';
  };
  const isNameOrItsPart = ({ name }) =>
    normalizeName(name) === query ||
    name.split(/[()]/).some((part) => normalizeName(part) === query);

  return (
    onlyMatch((a) => a.icao.toLowerCase() === query) ||
    onlyMatch(isNameOrItsPart) ||
    (query.length > 2 ? onlyMatch((a) => normalizeName(a.name).includes(query)) : '')
  );
}

/** 9 km以内で最も近い空港のコード。なければ null */
export function nearestAirportCode(point) {
  let nearest = null;
  let nearestKm = NEAREST_LIMIT_KM;
  for (const airport of airportsByCode.values()) {
    if (Math.abs(airport.lat - point.lat) > NEAREST_LATITUDE_RANGE) continue;
    const distance = shortDistanceKm(point, airport);
    if (distance < nearestKm) {
      nearestKm = distance;
      nearest = airport.iata;
    }
  }
  return nearest;
}
