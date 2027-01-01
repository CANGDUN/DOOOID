// 航跡がない便の地図に添える断り書き
import { getAirport } from '../../core/airports.js';
import { actualArrival } from '../../core/flight.js';
import { greatCircleKm } from '../../core/geo.js';

export function routeNote(flight) {
  const arrivalCode = actualArrival(flight);
  if (flight.dep === arrivalCode) {
    return '航跡がないため、入力した滑走路と空港の位置を示しています。';
  }
  const distance = greatCircleKm(getAirport(flight.dep), getAirport(arrivalCode));
  return `航跡がないため、入力した滑走路と空港の位置を、最短の大圏コース（約${Math.round(distance).toLocaleString()} km）の破線で結んでいます。実際の経路ではありません。`;
}
