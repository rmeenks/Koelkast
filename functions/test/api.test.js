'use strict';
// Draait met de Firebase-emulator: npm run test:emulator (in functions/).
const test = require('node:test'), assert = require('node:assert'), crypto = require('crypto');
const P = process.env.GCLOUD_PROJECT || 'demo-huisvoorraad';
const FS = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${P}/databases/(default)/documents`;
const API = `http://127.0.0.1:5001/${P}/europe-west4/api`;
const KEY = 'test-sleutel-' + 'x'.repeat(30);
const val = v => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : { stringValue: String(v) };
const put = (path, obj) => fetch(`${FS}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, val(v)])) }) }).then(r => { if (!r.ok) throw new Error('put ' + r.status) });
const list = async c => ((await (await fetch(`${FS}/${c}`, { headers: { Authorization: 'Bearer owner' } })).json()).documents || []);
const call = async (method, path, body, key = KEY) => { const r = await fetch(API + path, { method, headers: { ...(key ? { Authorization: 'Bearer ' + key } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() } };

test.before(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });
  await put('apiKeys/' + crypto.createHash('sha256').update(KEY).digest('hex'), { naam: 'Home Assistant', actief: true });
  await put('apiKeys/' + crypto.createHash('sha256').update(KEY + 'oud').digest('hex'), { naam: 'Oud', actief: false });
  await put('items/a', { id: 'a', name: 'Halfvolle melk', type: 'product', place: 'koelkast', n: 1, who: '', at: 1 });
  await put('items/b', { id: 'b', name: 'Halfvolle melk', type: 'product', place: 'overig', n: 3, who: '', at: 2 });
  await put('items/c', { id: 'c', name: 'Volle yoghurt', type: 'product', place: 'koelkast', n: 1, who: '', at: 3 });
  await put('items/d', { id: 'd', name: 'Magere yoghurt', type: 'product', place: 'koelkast', n: 1, who: '', at: 4 });
  await put('products/halfvolle-melk', { name: 'Halfvolle melk', min: 3, max: 6, place: 'overig', brand: '', aliases: ['melkpak'] });
});

test('zonder of met verkeerde sleutel: 401', async () => {
  assert.equal((await call('GET', '/lijst', null, '')).status, 401);
  assert.equal((await call('GET', '/lijst', null, 'nep-sleutel-die-lang-genoeg-is-123')).status, 401);
  assert.equal((await call('GET', '/lijst', null, KEY + 'oud')).status, 401, 'ingetrokken sleutel');
});
test('openapi en info zonder sleutel', async () => {
  assert.equal((await call('GET', '/openapi.json', null, '')).body.info.title, 'Huisvoorraad API');
  assert.equal((await call('GET', '/', null, '')).body.naam, 'Huisvoorraad API');
});
test('voorraad van één product', async () => {
  const r = await call('GET', '/voorraad?naam=melkpak');
  assert.equal(r.status, 200); assert.equal(r.body.product.totaal, 4); assert.equal(r.body.zin, 'Halfvolle melk: nog 4 in huis.');
});
test('twijfel geeft 409 met kandidaten', async () => {
  const r = await call('POST', '/aanpassen', { naam: 'yoghurt', aantal: -1 });
  assert.equal(r.status, 409); assert.equal(r.body.kandidaten.length, 2); assert.match(r.body.zin, /^Bedoel je/);
});
test('melkpak leeg: -1 uit de koelkast, op de lijst, met logregel', async () => {
  const r = await call('POST', '/aanpassen', { naam: 'melkpak', aantal: -1, requestId: 'r1' });
  assert.equal(r.status, 200); assert.equal(r.body.zin, 'Halfvolle melk: nog 3 in huis, 3 op de boodschappenlijst.');
  const items = await list('items'); assert.ok(!items.some(d => d.name.endsWith('/a')), 'kaart in koelkast weg');
  assert.equal((await list('log')).length, 1);
});
test('zelfde requestId telt niet dubbel', async () => {
  const r = await call('POST', '/aanpassen', { naam: 'melkpak', aantal: -1, requestId: 'r1' });
  assert.equal(r.body.herhaald, true); assert.equal((await call('GET', '/voorraad?naam=melk')).body.product.totaal, 3);
});
test('lijst', async () => {
  const r = await call('GET', '/lijst');
  assert.deepEqual(r.body.lijst.map(x => [x.naam, x.aantal]), [['Halfvolle melk', 3]]); assert.equal(r.body.zin, 'Op de boodschappenlijst: 3 halfvolle melk.');
});
test('gehaald vult aan op de plek na Gehaald', async () => {
  const r = await call('POST', '/gehaald', { naam: 'halfvolle melk' });
  assert.equal(r.body.zin, '3 halfvolle melk erbij bij overige. Nu 6 in huis.');
  assert.equal((await call('GET', '/lijst')).body.lijst.length, 0);
});
test('nieuw product met positief aantal wordt aangemaakt', async () => {
  const r = await call('POST', '/aanpassen', { naam: 'pindakaas', aantal: 2, plek: 'overig' });
  assert.equal(r.status, 200); assert.equal(r.body.product.totaal, 2); assert.match(r.body.zin, /Pindakaas: nog 2 in huis, 2 erbij bij overige/);
});
test('onbekend met negatief aantal: 404; foute invoer: 400', async () => {
  assert.equal((await call('POST', '/aanpassen', { naam: 'kaviaar', aantal: -1 })).status, 404);
  assert.equal((await call('POST', '/aanpassen', { naam: 'melk', aantal: 0 })).status, 400);
  assert.equal((await call('POST', '/aanpassen', { naam: 'melk', aantal: 1, plek: 'zolder' })).status, 400);
  assert.equal((await call('GET', '/bestaatniet')).status, 404);
});
test('nooit onder 0', async () => {
  const r = await call('POST', '/aanpassen', { naam: 'volle yoghurt', aantal: -5 });
  assert.equal(r.body.gewijzigd, -1); assert.match(r.body.zin, /Volle yoghurt is op \(er waren er maar 1\)/);
});
