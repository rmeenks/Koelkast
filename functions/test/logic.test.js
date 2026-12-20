'use strict';
const test = require('node:test'), assert = require('node:assert');
const L = require('../logic');
const items = [
  { id: 'a', name: 'Halfvolle melk', type: 'product', place: 'koelkast', n: 1, at: 1 },
  { id: 'b', name: 'Halfvolle melk', type: 'product', place: 'overig', n: 3, at: 2 },
  { id: 'c', name: 'Doperwten', type: 'product', place: 'vriezer', n: 2, at: 3 },
  { id: 'd', name: 'Lasagne', type: 'maaltijd', place: 'vriezer', n: 2, at: 4 },
  { id: 'e', name: 'Volle yoghurt', type: 'product', place: 'koelkast', n: 1, at: 5 },
  { id: 'f', name: 'Magere yoghurt', type: 'product', place: 'koelkast', n: 1, at: 6 },
];
const products = [
  { id: 'halfvolle-melk', name: 'Halfvolle melk', min: 5, max: 6, place: 'overig', aliases: ['melkpak'] },
  { id: 'pindakaas', name: 'Pindakaas', min: 1, max: 2, place: 'overig' },
];
const id = r => r.product && r.product.id;

test('slug is gelijk aan de app', () => { assert.equal(L.slug('Crème fraîche!'), 'creme-fraiche'); assert.equal(L.slug(''), 'x') });
test('voorraad telt over alle plekken', () => assert.deepEqual(L.stockOf(items, 'halfvolle-melk'), { totaal: 4, perPlek: { koelkast: 1, vriezer: 0, overig: 3 } }));
test('lijst: voorraad <= min -> aanvullen tot max', () => assert.deepEqual(L.shoppingList(items, products).map(x => [x.naam, x.aantal]), [['Halfvolle melk', 2], ['Pindakaas', 2]]));
test('lijst: min = max werkt', () => assert.equal(L.shoppingList(items, [{ id: 'doperwten', name: 'Doperwten', min: 2, max: 2, place: 'vriezer' }]).length, 0));
test('zin voor de lijst', () => assert.equal(L.listSentence([{ naam: 'Melk', aantal: 2 }, { naam: 'Kaas', aantal: 1 }, { naam: 'Ei', aantal: 6 }]), 'Op de boodschappenlijst: 2 melk, 1 kaas en 6 ei.'));
test('herkennen: exact, alias, deel, tikfout', () => {
  assert.equal(id(L.match('halfvolle melk', items, products)), 'halfvolle-melk');
  assert.equal(id(L.match('Melkpak', items, products)), 'halfvolle-melk');
  assert.equal(id(L.match('melk', items, products)), 'halfvolle-melk');
  assert.equal(id(L.match('doperwt', items, products)), 'doperwten');
  assert.equal(id(L.match('pindakas', items, products)), 'pindakaas');
  assert.equal(id(L.match('lasagne', items, products)), undefined, 'zelfgemaakt is geen product');
});
test('herkennen: twijfel geeft kandidaten, onbekend niets', () => {
  const m = L.match('yoghurt', items, products);
  assert.equal(m.status, 'twijfel'); assert.deepEqual(m.kandidaten.map(p => p.id).sort(), ['magere-yoghurt', 'volle-yoghurt']);
  assert.equal(L.choiceSentence(m.kandidaten), 'Bedoel je Volle yoghurt of Magere yoghurt?'.replace(/Volle yoghurt of Magere yoghurt/, m.kandidaten.map(p => p.name).join(' of ')));
  assert.equal(L.match('kaviaar', items, products).status, 'onbekend');
  assert.equal(L.match('  ', items, products).status, 'leeg');
});
const melk = L.catalog(items, products).find(p => p.id === 'halfvolle-melk');
test('-1 haalt eerst uit de koelkast en verwijdert lege kaart', () => assert.deepEqual(L.planAdjust(melk, -1, items).ops, [{ op: 'delete', id: 'a' }]));
test('-2 gaat door naar overige', () => assert.deepEqual(L.planAdjust(melk, -2, items).ops, [{ op: 'delete', id: 'a' }, { op: 'update', id: 'b', data: { n: 2 } }]));
test('nooit onder 0', () => { const r = L.planAdjust(melk, -10, items); assert.equal(r.gelukt, 4); assert.equal(r.ops.length, 2) });
test('-1 met plek pakt alleen die plek', () => { assert.deepEqual(L.planAdjust(melk, -1, items, { place: 'overig' }).ops, [{ op: 'update', id: 'b', data: { n: 2 } }]); assert.equal(L.planAdjust(melk, -1, items, { place: 'vriezer' }).gelukt, 0) });
test('+2 telt op bij bestaande kaart op standaardplek', () => assert.deepEqual(L.planAdjust(melk, 2, items).ops, [{ op: 'update', id: 'b', data: { n: 5 } }]));
test('+1 op nieuwe plek maakt kaart', () => { const r = L.planAdjust(melk, 1, items, { place: 'vriezer', newId: 'z', now: 9 }); assert.deepEqual(r.ops[0], { op: 'create', id: 'z', data: { id: 'z', name: 'Halfvolle melk', type: 'product', place: 'vriezer', n: 1, who: '', at: 9 } }) });
test('zinnen', () => { assert.equal(L.sentence(melk, 3, 3), 'Halfvolle melk: nog 3 in huis, 3 op de boodschappenlijst.'); assert.equal(L.sentence(melk, 0, 0), 'Halfvolle melk is op.') });
