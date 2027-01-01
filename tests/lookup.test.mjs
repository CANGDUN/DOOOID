import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AIRCRAFT_TYPES, findAircraftType } from '../src/core/aircraft-types.js';
import { findAirportCode, getAirport, listAirports } from '../src/core/airports.js';
import { loadAirports, readJson } from './helpers.mjs';

loadAirports();

test('空港はコードでも名前でも指定でき、決まらないときは空にする', () => {
  const expected = {
    hnd: 'HND',
    RJTT: 'HND',
    Haneda: 'HND',
    'Tokyo(Haneda)': 'HND',
    'tokyo haneda': 'HND',
    ＮＲＴ: 'NRT',
    Taoyuan: 'TPE',
    '': '',
    Tokyo: '',
    zzzz: '',
  };
  for (const [input, code] of Object.entries(expected)) {
    assert.equal(findAirportCode(input), code, input);
  }
  assert.deepEqual(
    ['NRT', 'KIX', 'FUK', 'TPE'].map((code) => getAirport(code).name),
    ['Tokyo(Narita)', 'Osaka(Kansai)', 'Fukuoka', 'Taipei(Taiwan Taoyuan)'],
  );
  const unnamed = listAirports().filter(({ name }) => !name);
  assert.deepEqual(unnamed, [], '地名のない空港はない');
});

test('空港の個別の補正（tools/airport-overrides.json）が airports.json に反映されている', () => {
  const knownFields = ['tz', 'rw', 'city', 'note'];
  for (const [code, override] of Object.entries(readJson('tools/airport-overrides.json'))) {
    const unknownFields = Object.keys(override).filter((field) => !knownFields.includes(field));
    assert.deepEqual(unknownFields, [], `${code} に使えない項目がある`);
    const airport = getAirport(code);
    assert.ok(airport, `${code} が airports.json にない`);
    if (override.tz) assert.equal(airport.timeZone, override.tz, code);
    if (override.city) assert.ok(airport.name.startsWith(override.city), code);
    const runwayNames = airport.runways.flat().map(({ name }) => name);
    for (const [from, to] of Object.entries(override.rw || {})) {
      const isApplied = runwayNames.includes(to) && !runwayNames.includes(from);
      assert.ok(isApplied, `${code} の滑走路 ${from} → ${to}`);
    }
  }
});

test('機種は省略表記から正式な機種名に直し、分からないものは変えない', () => {
  const expected = {
    359: 'A350-900',
    763: 'B767-300ER',
    a35k: 'A350-1000',
    B738: 'B737-800',
    '７８９': 'B787-9',
    '7M8': 'B737-8',
    772: 'B777-200',
    A21N: 'A321neo',
    '777-300er': 'B777-300ER',
    'B737 800': 'B737-800',
    320: 'A320',
    Q400: 'DHC-8-Q400',
  };
  for (const [input, name] of Object.entries(expected)) {
    assert.equal(findAircraftType(input), name, input);
  }
  for (const input of ['', '737', 'B737', 'ATR', 'XYZ']) {
    assert.equal(findAircraftType(input), '', `${input}：1つに決まらない呼び方は直さない`);
  }
  for (const { name } of AIRCRAFT_TYPES) {
    assert.equal(findAircraftType(name), name, '正式な機種名はそのまま');
  }
});
