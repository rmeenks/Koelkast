// API van Huisvoorraad voor Home Assistant en AI-assistenten.
// Eén functie `api`, bereikbaar via https://koelkast-a378f.web.app/api/... (doorverwezen in firebase.json).
// Inloggen met een API-sleutel per koppeling (aan te maken in de app onder Account). Zie docs/API.md.
'use strict';
const { onRequest } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const crypto = require('crypto');
const L = require('./logic');
const SPEC = require('./openapi.json');

initializeApp();
const db = getFirestore();
const VERSION = '1.0.0';

const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex').slice(0, 5);
const docs = snap => snap.docs.map(d => ({ ...d.data(), id: d.data().id || d.id }));
const prodDocs = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));

class Fout extends Error { constructor(status, zin, extra) { super(zin); this.status = status; this.extra = extra || {} } }

async function checkKey(req) {
  const h = req.get('authorization') || '';
  const key = (h.match(/^Bearer\s+(.+)$/i) || [])[1] || req.get('x-api-key') || '';
  if (key.length < 20) throw new Fout(401, 'Geen geldige API-sleutel meegestuurd.');
  const ref = db.collection('apiKeys').doc(sha256(key.trim()));
  const snap = await ref.get();
  if (!snap.exists || snap.data().actief === false) throw new Fout(401, 'Deze API-sleutel is onbekend of ingetrokken.');
  ref.update({ laatstGebruikt: Date.now() }).catch(() => {});
  return { id: snap.id, naam: snap.data().naam || 'koppeling' };
}

function parseBody(req) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const naam = String(b.naam ?? b.name ?? '').trim().slice(0, 60);
  const plek = b.plek ?? b.place;
  if (plek !== undefined && plek !== null && plek !== '' && !L.PLACES.includes(plek)) throw new Fout(400, `Onbekende plek "${plek}". Kies koelkast, vriezer of overig.`);
  const reqId = b.requestId ? String(b.requestId).replace(/[^\w-]/g, '').slice(0, 80) : '';
  return { naam, plek: plek || undefined, reqId, aantal: b.aantal ?? b.delta };
}

function needProduct(m, naam) {
  if (m.status === 'gevonden') return m.product;
  if (m.status === 'twijfel') throw new Fout(409, L.choiceSentence(m.kandidaten), { kandidaten: m.kandidaten.map(p => ({ id: p.id, naam: p.name })) });
  if (m.status === 'leeg') throw new Fout(400, 'Welk product bedoel je? Geef een naam mee.');
  throw new Fout(404, `Ik ken ${naam} niet.`);
}

// Voert een wijziging uit in één transactie, telt niet dubbel bij hetzelfde requestId en schrijft een logregel.
async function mutate(who, reqId, action, fn) {
  const reqRef = reqId ? db.collection('apiRequests').doc(sha256(who.id + ':' + reqId)) : null;
  return db.runTransaction(async tx => {
    if (reqRef) { const r = await tx.get(reqRef); if (r.exists) return { ...r.data().antwoord, herhaald: true } }
    const items = docs(await tx.get(db.collection('items')));
    const products = prodDocs(await tx.get(db.collection('products')));
    const { ops, antwoord, log } = fn(items, products);
    for (const o of ops) {
      const ref = db.collection('items').doc(o.id);
      if (o.op === 'delete') tx.delete(ref); else if (o.op === 'create') tx.set(ref, o.data); else tx.update(ref, o.data);
    }
    if (ops.length) tx.set(db.collection('log').doc(), { at: Date.now(), door: who.naam, sleutel: who.id.slice(0, 8), actie: action, ...log, wijzigingen: ops.map(o => ({ op: o.op, id: o.id, ...(o.data && o.data.n !== undefined ? { n: o.data.n } : {}) })) });
    if (reqRef) tx.set(reqRef, { at: Date.now(), antwoord });
    return antwoord;
  });
}

function applyOps(items, ops) {
  let out = items.map(i => ({ ...i }));
  for (const o of ops) {
    if (o.op === 'delete') out = out.filter(i => i.id !== o.id);
    else if (o.op === 'create') out.push({ ...o.data });
    else out = out.map(i => i.id === o.id ? { ...i, ...o.data } : i);
  }
  return out;
}
const row = (items, products, id) => L.overview(items, products).find(r => r.id === id);

async function adjust(who, body) {
  const n = Number(body.aantal);
  if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 99) throw new Fout(400, 'Geef een heel aantal mee, bijvoorbeeld -1 of 2.');
  return mutate(who, body.reqId, 'aanpassen', (items, products) => {
    let p; const m = L.match(body.naam, items, products);
    if (m.status === 'onbekend' && n > 0) p = { id: L.slug(body.naam), name: body.naam[0].toUpperCase() + body.naam.slice(1), min: 0, max: 0, place: body.plek || 'koelkast', aliases: [] };
    else p = needProduct(m, body.naam);
    const plan = L.planAdjust(p, n, items, { place: body.plek, newId: newId(), now: Date.now() });
    const after = applyOps(items, plan.ops), r = row(after, products, p.id) || { totaal: 0, halen: 0 };
    let extra = '';
    if (n < 0 && plan.gelukt === 0) extra = body.plek ? ` (er lag niets ${L.inPlace(body.plek)})` : ' (er was niets meer)';
    else if (n < 0 && plan.gelukt < -n) extra = ` (er waren er maar ${plan.gelukt})`;
    else if (n > 0) extra = `, ${n} erbij ${L.inPlace(body.plek || p.place)}`;
    return { ops: plan.ops, log: { naam: p.name, delta: n, gelukt: plan.gelukt * Math.sign(n), plek: body.plek || null },
      antwoord: { ok: true, zin: L.sentence(p, r.totaal, r.halen, extra), product: r.id ? r : { id: p.id, naam: p.name, totaal: 0 }, gewijzigd: plan.gelukt * Math.sign(n) } };
  });
}

async function bought(who, body) {
  return mutate(who, body.reqId, 'gehaald', (items, products) => {
    const p = needProduct(L.match(body.naam, items, products), body.naam);
    const before = row(items, products, p.id), need = before ? before.halen : 0;
    const n = body.aantal !== undefined ? Number(body.aantal) : need;
    if (!Number.isInteger(n) || n < 0 || n > 99) throw new Fout(400, 'Geef een heel aantal mee.');
    if (n === 0) return { ops: [], log: {}, antwoord: { ok: true, zin: `${p.name} stond niet op de boodschappenlijst.`, product: before, gewijzigd: 0 } };
    const plan = L.planAdjust(p, n, items, { place: body.plek || p.place, newId: newId(), now: Date.now() });
    const r = row(applyOps(items, plan.ops), products, p.id);
    return { ops: plan.ops, log: { naam: p.name, delta: n, plek: body.plek || p.place },
      antwoord: { ok: true, zin: `${n} ${p.name.toLowerCase()} erbij ${L.inPlace(body.plek || p.place)}. Nu ${r.totaal} in huis.`, product: r, gewijzigd: n } };
  });
}

async function readAll() {
  const [i, p] = await Promise.all([db.collection('items').get(), db.collection('products').get()]);
  return { items: docs(i), products: prodDocs(p) };
}

async function route(req) {
  const path = req.path.replace(/^\/api(?=\/|$)/, '').replace(/\/+$/, '') || '/';
  if (req.method === 'GET' && path === '/') return { ok: true, naam: 'Huisvoorraad API', versie: VERSION, uitleg: 'Zie /api/openapi.json' };
  if (req.method === 'GET' && path === '/openapi.json') return SPEC;
  const who = await checkKey(req);
  if (req.method === 'GET' && path === '/voorraad') {
    const { items, products } = await readAll(), q = String(req.query.naam || '').trim();
    if (!q) return { ok: true, producten: L.overview(items, products) };
    const p = needProduct(L.match(q, items, products), q), r = row(items, products, p.id) || { totaal: 0, halen: 0 };
    return { ok: true, zin: L.sentence(p, r.totaal, r.halen), product: r };
  }
  if (req.method === 'GET' && path === '/lijst') {
    const { items, products } = await readAll(), list = L.shoppingList(items, products);
    return { ok: true, zin: L.listSentence(list), lijst: list };
  }
  if (req.method === 'POST' && path === '/aanpassen') return adjust(who, parseBody(req));
  if (req.method === 'POST' && path === '/gehaald') return bought(who, parseBody(req));
  throw new Fout(404, 'Dit adres bestaat niet. Zie /api/openapi.json.');
}

exports.api = onRequest({ region: 'europe-west4', maxInstances: 2, memory: '256MiB', timeoutSeconds: 20, concurrency: 20 }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await route(req)) }
  catch (e) {
    if (e instanceof Fout) return res.status(e.status).json({ ok: false, zin: e.message, ...e.extra });
    console.error(e); res.status(500).json({ ok: false, zin: 'Er ging iets mis. Probeer het zo nog eens.' });
  }
});
