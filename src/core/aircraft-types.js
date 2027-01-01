// 機種の候補と、省略表記からの変換

/**
 * 機種名と、その省略表記（IATA・ICAOの機種コード）。
 * 同じコードの機種が複数あるときは、先に書いたほうに直す。
 */
export const AIRCRAFT_TYPES = [
  { name: 'A220-100', codes: ['221', 'BCS1'] },
  { name: 'A220-300', codes: ['223', 'BCS3'] },
  { name: 'A319', codes: ['319', '32D'] },
  { name: 'A320', codes: ['320', '32A'] },
  { name: 'A320neo', codes: ['32N', 'A20N'] },
  { name: 'A321', codes: ['321', '32B'] },
  { name: 'A321neo', codes: ['32Q', 'A21N'] },
  { name: 'A321XLR', codes: ['32Q', 'A21N'] },
  { name: 'A330-200', codes: ['332', 'A332'] },
  { name: 'A330-300', codes: ['333', 'A333'] },
  { name: 'A330-900', codes: ['339', 'A339'] },
  { name: 'A350-900', codes: ['359', 'A359'] },
  { name: 'A350-1000', codes: ['351', 'A35K', '35K'] },
  { name: 'A380-800', codes: ['388', 'A388'] },
  { name: 'B737-700', codes: ['73G', '73W'] },
  { name: 'B737-800', codes: ['738', '73H', 'B738'] },
  { name: 'B737-900ER', codes: ['739', '73J', 'B739'] },
  { name: 'B737-8', codes: ['7M8', 'B38M'] },
  { name: 'B737-9', codes: ['7M9', 'B39M'] },
  { name: 'B747-8', codes: ['74H', '748', 'B748'] },
  { name: 'B757-200', codes: ['752', '75W', 'B752'] },
  { name: 'B767-300ER', codes: ['763', '76W', 'B763'] },
  { name: 'B777-200', codes: ['772', 'B772'] },
  { name: 'B777-200ER', codes: ['772', 'B772'] },
  { name: 'B777-300', codes: ['773', 'B773'] },
  { name: 'B777-300ER', codes: ['77W', 'B77W'] },
  { name: 'B787-8', codes: ['788', 'B788'] },
  { name: 'B787-9', codes: ['789', 'B789'] },
  { name: 'B787-10', codes: ['781', '78X', 'B78X'] },
  { name: 'E170', codes: ['E70'] },
  { name: 'E175', codes: ['E75', 'E7W', 'E75L', 'E75S'] },
  { name: 'E190', codes: ['E90'] },
  { name: 'E190-E2', codes: ['290', 'E290'] },
  { name: 'E195-E2', codes: ['295', 'E295'] },
  { name: 'CRJ700', codes: ['CR7', 'CRJ7'] },
  { name: 'CRJ900', codes: ['CR9', 'CRJ9'] },
  { name: 'DHC-8-Q400', codes: ['DH4', 'DH8D', 'Q400'] },
  { name: 'ATR42-600', codes: ['AT46'] },
  { name: 'ATR72-600', codes: ['AT76'] },
  { name: 'C909', codes: ['C27', 'AJ27', 'ARJ21'] },
  { name: 'C919', codes: ['919'] },
];

const normalize = (text) => text.normalize('NFKC').toUpperCase().replace(/[\s-]/g, '');

/** 省略表記か、区切りやA・Bを省いた機種名を、正式な機種名にする。分からないものは空 */
export function findAircraftType(input) {
  const query = normalize(input || '');
  if (!query) return '';
  const match =
    AIRCRAFT_TYPES.find(({ name }) => normalize(name) === query) ||
    AIRCRAFT_TYPES.find(({ codes }) => codes.includes(query)) ||
    AIRCRAFT_TYPES.find(({ name }) => /^[AB]\d/.test(name) && normalize(name).slice(1) === query);
  return match?.name ?? '';
}
