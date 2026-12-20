// Rekenregels van Huisvoorraad, los van Firebase zodat ze zonder database te testen zijn.
// Dezelfde regels als in public/app.js: voorraad = som over alle plekken, lijst = (max - voorraad) bij voorraad <= min.
'use strict';

const PLACES = ['koelkast', 'vriezer', 'overig'];
const LABEL = { koelkast: 'koelkast', vriezer: 'vriezer', overig: 'overige' };
// Volgorde om iets uit te halen als er geen plek is genoemd: eerst wat open staat (koelkast), dan de kast, dan de vriezer.
const TAKE_ORDER = ['koelkast', 'overig', 'vriezer'];

const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'x';
const inPlace = p => p === 'overig' ? 'bij overige' : 'in de ' + p;

// Afstand tussen twee woorden (aantal letters verschil), voor tikfouten en verkeerd verstane woorden.
function distance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// Alle producten die we kennen: uit `products` en uit wat er als product in huis ligt.
function catalog(items, products) {
  const o = {};
  for (const p of products) o[p.id] = { id: p.id, name: p.name || p.id, min: Number(p.min) || 0, max: Number(p.max) || 0, place: PLACES.includes(p.place) ? p.place : 'vriezer', aliases: Array.isArray(p.aliases) ? p.aliases.map(String) : [] };
  for (const i of items) if (i.type === 'product') { const k = slug(i.name); o[k] ||= { id: k, name: i.name, min: 0, max: 0, place: PLACES.includes(i.place) ? i.place : 'vriezer', aliases: [] } }
  return Object.values(o);
}

function stockOf(items, id) {
  const per = { koelkast: 0, vriezer: 0, overig: 0 };
  for (const i of items) if (slug(i.name) === id && per[i.place] !== undefined) per[i.place] += Number(i.n) || 0;
  return { totaal: per.koelkast + per.vriezer + per.overig, perPlek: per };
}
const needOf = (p, total) => p.max > 0 && total <= p.min ? Math.max(0, p.max - total) : 0;

function overview(items, products) {
  return catalog(items, products).sort((a, b) => a.name.localeCompare(b.name, 'nl')).map(p => {
    const s = stockOf(items, p.id), halen = needOf(p, s.totaal);
    return { id: p.id, naam: p.name, totaal: s.totaal, perPlek: s.perPlek, min: p.min, max: p.max, plekNaGehaald: p.place, aliassen: p.aliases, halen };
  });
}
const shoppingList = (items, products) => overview(items, products).filter(p => p.halen > 0).map(p => ({ id: p.id, naam: p.naam, aantal: p.halen, inHuis: p.totaal }));

// Vrije naam ("melkpak", "halfvolle melk", "mlk") -> product. Bij twijfel kandidaten in plaats van gokken.
function match(name, items, products) {
  const q = slug(name), all = catalog(items, products);
  if (!String(name || '').trim()) return { status: 'leeg', kandidaten: [] };
  const keys = p => [p.id, ...p.aliases.map(slug)];
  const exact = all.filter(p => keys(p).includes(q));
  if (exact.length === 1) return { status: 'gevonden', product: exact[0] };
  if (exact.length > 1) return { status: 'twijfel', kandidaten: exact };
  // Woord-voor-woord: "melk" past bij "halfvolle-melk", "halfvolle melk pak" bij "halfvolle-melk".
  const words = q.split('-').filter(w => w.length > 2);
  const part = all.filter(p => keys(p).some(k => k.includes(q) || q.includes(k) || words.some(w => k.split('-').includes(w))));
  if (part.length === 1) return { status: 'gevonden', product: part[0] };
  if (part.length > 1) return { status: 'twijfel', kandidaten: part };
  // Tikfout of verkeerd verstaan: hooguit 1 letter verschil per 4 letters, maximaal 2.
  const scored = all.map(p => ({ p, d: Math.min(...keys(p).map(k => distance(k, q))) })).filter(x => x.d <= Math.min(2, Math.floor(q.length / 4))).sort((a, b) => a.d - b.d);
  if (scored.length === 1 || (scored.length > 1 && scored[0].d < scored[1].d)) return { status: 'gevonden', product: scored[0].p };
  if (scored.length > 1) return { status: 'twijfel', kandidaten: scored.map(x => x.p) };
  return { status: 'onbekend', kandidaten: [] };
}

// Wat moet er in de database veranderen om `delta` (positief of negatief) toe te passen?
// Geeft een lijst bewerkingen terug: { op: 'update'|'delete'|'create', id, data }.
function planAdjust(product, delta, items, opts = {}) {
  const mine = items.filter(i => slug(i.name) === product.id);
  const ops = [];
  if (delta > 0) {
    const place = opts.place || product.place;
    const ex = mine.find(i => i.type === 'product' && i.place === place);
    if (ex) ops.push({ op: 'update', id: ex.id, data: { n: (Number(ex.n) || 0) + delta } });
    else ops.push({ op: 'create', id: opts.newId, data: { id: opts.newId, name: product.name, type: 'product', place, n: delta, who: '', at: opts.now } });
    return { ops, gelukt: delta };
  }
  let left = -delta;
  const order = opts.place ? [opts.place] : TAKE_ORDER;
  const pool = mine.filter(i => order.includes(i.place)).sort((a, b) => order.indexOf(a.place) - order.indexOf(b.place) || (Number(a.at) || 0) - (Number(b.at) || 0));
  for (const i of pool) {
    if (!left) break;
    const n = Number(i.n) || 0, take = Math.min(n, left);
    left -= take;
    ops.push(n - take > 0 ? { op: 'update', id: i.id, data: { n: n - take } } : { op: 'delete', id: i.id });
  }
  return { ops, gelukt: -delta - left };
}

// Korte zin die Home Assistant kan uitspreken.
function sentence(p, total, need, extra = '') {
  const base = total === 0 ? `${p.name} is op` : `${p.name}: nog ${total} in huis`;
  return base + (need > 0 ? `, ${need} op de boodschappenlijst` : '') + extra + '.';
}
function listSentence(list) {
  if (!list.length) return 'De boodschappenlijst is leeg.';
  const parts = list.map(x => `${x.aantal} ${x.naam.toLowerCase()}`);
  return 'Op de boodschappenlijst: ' + (parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' en ' + parts.at(-1)) + '.';
}
const choiceSentence = c => 'Bedoel je ' + (c.length === 2 ? `${c[0].name} of ${c[1].name}` : c.slice(0, 3).map(x => x.name).join(', ').replace(/, ([^,]*)$/, ' of $1')) + '?';

module.exports = { PLACES, LABEL, slug, inPlace, distance, catalog, stockOf, needOf, overview, shoppingList, match, planAdjust, sentence, listSentence, choiceSentence };
