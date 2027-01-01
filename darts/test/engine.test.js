'use strict';
const test = require('node:test'), assert = require('node:assert');
const D = require('../public/engine.js');
const d = s => s === '-' ? { n: 0, m: 1 } : s === 'B' ? { n: 25, m: 2 } : s === '25' ? { n: 25, m: 1 } : /^[DT]/.test(s) ? { n: +s.slice(1), m: s[0] === 'D' ? 2 : 3 } : { n: +s, m: 1 };
const run = (game, opts, np, darts) => D.replay({ game, ...opts, players: Array.from({ length: np }, (_, i) => ({ id: i, name: 'S' + (i + 1) })) }, darts.map(x => typeof x === 'string' ? d(x) : x));
const w = (s, ...x) => s.split(' ').concat(...x);
const X = { start: 501, out: 'D', legs: 1 };

test('uitgooien: bekende routes', () => {
  const r = (n, k) => (D.checkout(n, k) || []).map(D.label).join(' ');
  assert.equal(r(170), 'T20 T20 Bull'); assert.equal(r(167), 'T20 T19 Bull'); assert.equal(r(40), 'D20'); assert.equal(r(32), 'D16');
  assert.equal(r(100), 'T20 D20'); assert.equal(r(60), '20 D20'); assert.equal(r(50, 1), 'Bull'); assert.equal(r(6), 'D3'); assert.equal(r(2), 'D1');
});
test('uitgooien: elke route klopt en eindigt op dubbel; precies de bekende getallen kunnen niet', () => {
  const no = [];
  for (let n = 2; n <= 180; n++) { const c = D.checkout(n); if (!c) { no.push(n); continue } assert.equal(D.sum(c.map(D.pts)), n); assert.equal(c.at(-1).m, 2); assert.ok(c.length <= 3) }
  assert.deepEqual(no, [159, 162, 163, 165, 166, 168, 169, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180]);
});
test('onmogelijke beurttotalen worden geweigerd', () => {
  const ok = new Set(), seg = [0, 25, 50]; for (let n = 1; n <= 20; n++) seg.push(n, 2 * n, 3 * n);
  for (const a of seg) for (const b of seg) for (const c of seg) ok.add(a + b + c);
  for (let v = 0; v <= 181; v++) assert.equal(D.validTotal(v), ok.has(v), String(v));
});
test('501: negendarter', () => {
  const s = run('x01', X, 1, w('T20 T20 T20 T20 T20 T20 T20 T19 D12'));
  assert.ok(s.over); assert.deepEqual(s.winners, [0]); assert.equal(D.avg(s.p[0]), 167); assert.equal(s.p[0].c180, 2); assert.equal(s.p[0].hiOut, 141); assert.equal(s.p[0].best, 9);
});
test('501: dood door te veel, 1 over of geen dubbel; beurt gaat naar de ander', () => {
  const o = { ...X, start: 301 }, base = [{ v: 180, d: 3 }, { v: 0, d: 3 }, { v: 81, d: 3 }, { v: 0, d: 3 }]; // speler 1 op 40
  for (const t of ['T20', 'T13', '20 20', '- 20 19']) { const s = run('x01', o, 2, [...base, ...w(t)]); assert.equal(s.p[0].rest, 40, t); assert.equal(s.cur, 1, t); assert.ok(s.last.bust, t) }
  const s = run('x01', o, 2, [...base, ...w('20 - D10')]); assert.ok(s.over); assert.deepEqual(s.winners, [0]);
});
test('501: zonder dubbel mag op 1 blijven en enkel uit', () => {
  const s = run('x01', { start: 301, out: 'S', legs: 1 }, 1, [{ v: 180, d: 3 }, { v: 120, d: 3 }]); assert.equal(s.p[0].rest, 1);
  assert.ok(D.step(s, d('1')).over);
});
test('501: legs, om en om beginnen', () => {
  const leg = [{ v: 180, d: 3 }, { v: 0, d: 3 }, { v: 121, d: 3 }];
  let s = run('x01', { start: 301, out: 'D', legs: 2 }, 2, leg);
  assert.equal(s.p[0].legs, 1); assert.equal(s.cur, 1); assert.equal(s.p[1].rest, 301); assert.ok(!s.over);
  s = run('x01', { start: 301, out: 'D', legs: 2 }, 2, [...leg, { v: 0, d: 3 }, ...leg]); assert.ok(s.over); assert.equal(s.p[0].legs, 2);
});
test('cricket: dicht, punten en winnen', () => {
  let s = run('cricket', { pts: 'J' }, 2, w('T20 T20 5')); assert.equal(s.p[0].score, 60); assert.equal(s.p[0].hit[20], 3); assert.equal(s.p[0].marks, 6);
  s = run('cricket', { pts: 'J' }, 2, w('T20 - - T20 - - T20')); assert.equal(s.p[0].score, 0, 'dicht bij iedereen geeft niets');
  const shut = w('T19 T18 T17 - - - T16 T15 B - - - 25');
  assert.ok(run('cricket', { pts: 'J' }, 2, [...w('T20 - - - - -'), ...shut]).over);
  assert.ok(!run('cricket', { pts: 'J' }, 2, [...w('- - - T20 T20 -'), ...w('T20 T19 T18 - - - T17 T16 T15 - - - B 25')]).over, 'achter in punten wint niet');
  assert.ok(run('cricket', { pts: 'J' }, 1, w('T20 T19 T18 T17 T16 T15 B 25')).over, 'alleen spelen');
});
test('rondje klok', () => {
  const s = run('klok', { seg: 'A' }, 1, ['-', ...Array(21).fill('1')]); assert.ok(s.over); assert.equal(D.G.klok.value(s.p[0]), 22);
});
test('shanghai: punten en directe winst', () => {
  const s = run('shanghai', { rounds: 7 }, 2, w('1 - - 1 D1 T1')); assert.ok(s.over); assert.deepEqual(s.winners, [1]);
  const t = run('shanghai', { rounds: 7 }, 1, [1, 2, 3, 4, 5, 6, 7].flatMap(n => [String(n), '-', '-'])); assert.ok(t.over); assert.equal(t.p[0].score, 28);
});
test('halveren', () => {
  let s = run('halveren', {}, 1, w('- - -')); assert.equal(s.p[0].score, 20); s = run('halveren', {}, 1, w('15 D15 - - - -')); assert.equal(s.p[0].score, 43);
  assert.deepEqual(D.G.halveren.target(run('halveren', {}, 1, w('- - - - - -'))), { any: 2 });
  s = run('halveren', {}, 2, Array(54).fill('-')); assert.ok(s.over); assert.deepEqual(s.winners, [0, 1], 'gelijkspel');
});
test("Bob's 27", () => {
  let s = run('bobs', {}, 1, w('D1 - -')); assert.equal(s.p[0].score, 29);
  s = run('bobs', {}, 1, Array(15).fill('-')); assert.ok(s.over); assert.equal(s.p[0].out, 5);
  s = run('bobs', {}, 2, [...Array(5)].flatMap((_, i) => ['-', '-', '-', 'D' + (i + 1), '-', '-'])); assert.ok(!s.over); assert.equal(s.cur, 1); assert.equal(s.round, 6);
  s = run('bobs', {}, 1, Array(63).fill('D1')); assert.ok(s.over); assert.equal(s.p[0].score, 1437, 'bekende maximumscore');
});
test('uitgooitraining: 9 darts, omhoog en omlaag, dood kost de rest van de drie', () => {
  let s = run('uitgooi', { rounds: 5 }, 1, w('20 D20')); assert.equal(s.p[0].level, 70); assert.equal(s.p[0].ok, 1); assert.equal(s.visit.length, 0);
  s = run('uitgooi', { rounds: 5 }, 1, Array(9).fill('-')); assert.equal(s.p[0].level, 55); assert.equal(s.round, 2);
  s = run('uitgooi', { rounds: 5 }, 1, w('T20 - - -')); assert.equal(s.p[0].rest, 60); assert.equal(s.p[0].used, 6);
  assert.ok(run('uitgooi', { rounds: 5 }, 1, Array(45).fill('-')).over);
});
test('hoogste score', () => {
  const s = run('hoog', { rounds: 5 }, 2, Array.from({ length: 10 }, (_, i) => ({ v: i % 2 ? 60 : 45, d: 3 }))); assert.ok(s.over); assert.deepEqual(s.winners, [1]); assert.equal(s.p[1].score, 300);
});
