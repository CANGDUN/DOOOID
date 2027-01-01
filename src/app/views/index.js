// 画面の一覧。キーは state.view の値。スナップショットにも残るので、名前は変えない
import { airportView } from './airport.js';
import { editView } from './edit.js';
import { flightView } from './flight.js';
import { listView } from './list.js';
import { mapView } from './map.js';
import { pasteView } from './paste.js';
import { reviewView } from './review.js';
import { routeView } from './route.js';

/** 本文のHTMLを返し、見出しは setHeader で書き換える */
export const VIEWS = {
  list: listView,
  show: flightView,
  edit: editView,
  route: routeView,
  map: mapView,
  apt: airportView,
  paste: pasteView,
  review: reviewView,
};
