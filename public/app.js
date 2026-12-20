// Huisvoorraad — gedeelde voorraad (koelkast, vriezer, overige), boodschappenlijst en barcodescanner.
// Opslag: Firebase (Firestore) met inloggen via Google. Alleen de adressen in firestore.rules mogen erbij.
const VERSION = '1.2.0';

const firebaseConfig = {
  apiKey: 'AIzaSyBEld6UBcZizwMMPQVC1Ivyw7wAxtuVqw0',
  // Inloggen via het eigen domein, zodat het ook werkt als de browser cookies van andere sites blokkeert.
  authDomain: location.hostname.endsWith('.web.app') || location.hostname.endsWith('.firebaseapp.com') ? location.hostname : 'koelkast-a378f.firebaseapp.com',
  projectId: 'koelkast-a378f',
  storageBucket: 'koelkast-a378f.firebasestorage.app',
  messagingSenderId: '79365928788',
  appId: '1:79365928788:web:3dcd739cc3c8a1e3463ac1'
};

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 864e5, PLACES = ['koelkast', 'vriezer', 'overig'];
const LABEL = { koelkast: 'Koelkast', vriezer: 'Vriezer', overig: 'Overige' };
// "in de koelkast", "in de vriezer", "bij overige"
const inPlace = p => p === 'overig' ? 'bij overige' : 'in de ' + p, toPlace = p => p === 'overig' ? 'naar overige' : 'naar de ' + p;
let db = null, F = null, auth = null, user = null;
let items = [], names = [], prods = {}, apiKeys = [], tab = 'koelkast', loaded = false, undoFn = null, tTimer = 0, unsubs = [];
let mode = 'item', editing = null, form = {};
$('ver').textContent = VERSION;

const day0 = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() };
const days = t => Math.round((day0(Date.now()) - day0(t)) / DAY);
const ymd = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
const fromYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime() };
const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'x';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const isProd = it => it.type === 'product';

/* ---------- opslag: Firestore, of een tijdelijke testopslag op localhost?mock ---------- */
function fsAdapter(fs) {
  return {
    doc: p => { const r = F.doc(fs, p); return { set: d => F.setDoc(r, d), update: d => F.updateDoc(r, d), delete: () => F.deleteDoc(r) } },
    collection: c => ({ onSnapshot: (cb, err) => F.onSnapshot(F.collection(fs, c), s => cb({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })) }), err) }),
    batch: async ops => { for (let i = 0; i < ops.length; i += 400) { const b = F.writeBatch(fs); for (const [p, d] of ops.slice(i, i + 400)) b.set(F.doc(fs, p), d); await b.commit() } }
  }
}
function mockAdapter() {
  const data = {}, subs = {};
  const emit = c => (subs[c] || []).forEach(cb => cb({ docs: Object.entries(data[c] || {}).map(([id, v]) => ({ id, data: () => structuredClone(v) })) }));
  const split = p => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)] };
  const later = f => new Promise((ok, no) => setTimeout(() => { try { f(); ok() } catch (e) { no(e) } }, 30));
  return {
    doc: p => { const [c, id] = split(p); return {
      set: d => later(() => { (data[c] ||= {})[id] = structuredClone(d); emit(c) }),
      update: d => later(() => { if (!data[c]?.[id]) throw new Error('not-found'); Object.assign(data[c][id], structuredClone(d)); emit(c) }),
      delete: () => later(() => { if (data[c]) delete data[c][id]; emit(c) }) } },
    collection: c => ({ onSnapshot: cb => { (subs[c] ||= []).push(cb); setTimeout(() => emit(c), 50); return () => {} } }),
    batch: async ops => { for (const [p, d] of ops) { const [c, id] = split(p); (data[c] ||= {})[id] = structuredClone(d) } Object.keys(data).forEach(emit) }
  }
}

/* ---------- voorraad-rekenwerk ---------- */
const stockOf = k => items.filter(i => slug(i.name) === k).reduce((a, i) => a + (i.n || 0), 0);
const needOf = p => { if (!(p.max > 0)) return 0; const s = stockOf(p.id); return s <= p.min ? Math.max(0, p.max - s) : 0 };
const tracked = () => Object.values(prods).filter(p => p.max > 0).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
// Alle producten: met min/max, of die nu ergens in huis liggen. Voor het tabblad Beheer.
function allProducts() {
  const o = {};
  for (const p of Object.values(prods)) o[p.id] = { ...p };
  for (const i of items) if (isProd(i)) { const k = slug(i.name); o[k] ||= { id: k, name: i.name, min: 0, max: 0, place: i.place, virtual: true } }
  return Object.values(o).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}
const toBuy = () => tracked().map(p => ({ p, s: stockOf(p.id), n: needOf(p) })).filter(x => x.n > 0);

function age(t) { const d = days(t); if (d <= 0) return 'sinds vandaag'; if (d == 1) return 'sinds gisteren'; if (d < 14) return d + ' dagen'; if (d < 60) return Math.round(d / 7) + ' weken'; return Math.round(d / 30.4) + ' maanden' }
function status(it) {
  if (isProd(it) || it.place === 'overig') return ['', ''];
  const d = days(it.at);
  if (it.place === 'koelkast') { if (d > 2) return ['bad', 'te lang, eerst checken']; if (d == 2) return ['warn', 'vandaag op']; if (d == 1) return ['', 'morgen op']; return ['', ''] }
  if (d > 90) return ['bad', 'langer dan 3 mnd']; if (d >= 70) return ['warn', 'binnenkort op']; return ['', '']
}

/* ---------- tekenen ---------- */
function card(it) {
  const [c, s] = status(it), id = esc(it.id), p = isProd(it) && prods[slug(it.name)];
  const lvl = p && p.max > 0 ? `<span>min ${p.min} · max ${p.max}</span>` : '';
  return `<div class="it ${c}"><button class="tx" data-e="${id}"><span class="nm">${esc(it.name)}</span><span class="mt">${isProd(it) ? lvl : `<span>${age(it.at)}</span>`}${it.who ? `<span>voor ${esc(it.who)}</span>` : ''}${s ? `<span class="st">${s}</span>` : ''}</span></button><div class="pt"><span class="cnt" title="aantal">${esc(it.n)}</span><button class="out" data-o="${id}" aria-label="Haal 1 ${esc(it.name)} eruit">−1</button></div></div>`
}
const EMPTY = p => p === 'overig' ? `<div class="empty"><svg viewBox="0 0 120 150" aria-hidden="true"><rect x="14" y="10" width="92" height="130" rx="8" fill="none" stroke="currentColor" stroke-width="4"/><path d="M14 56h92M14 100h92" stroke="currentColor" stroke-width="4"/><rect x="26" y="30" width="18" height="26" rx="3" fill="currentColor" opacity=".25"/><rect x="50" y="38" width="16" height="18" rx="3" fill="currentColor" opacity=".25"/><rect x="72" y="74" width="22" height="26" rx="3" fill="currentColor" opacity=".25"/></svg><div>Nog niks bij overige.<br>Denk aan de voorraadkast, schoonmaakspullen of drinken.<br>Tik hierboven op <b>+ Erbij</b>.</div></div>` : `<div class="empty"><svg viewBox="0 0 120 150" aria-hidden="true"><rect x="20" y="6" width="80" height="138" rx="12" fill="none" stroke="currentColor" stroke-width="4"/>${p === 'vriezer' ? '<path d="M60 40v50M38 52l44 26M82 52 38 78" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>' : '<path d="M20 52h80M32 24v14M32 66v20" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><rect x="38" y="96" width="44" height="20" rx="5" fill="currentColor" opacity=".25"/>'}</svg><div>Nog niks in de ${p}.<br>Tik hierboven op <b>+ Erin</b>.</div></div>`;

function show(view) { for (const v of ['vLogin', 'vStock', 'vShop', 'vVast']) $(v).hidden = v !== view; $('tabs').hidden = view === 'vLogin'; $('acctBtn').hidden = !user }
function render() {
  if (!user) return;
  for (const p of PLACES) $('n-' + p).textContent = items.filter(i => i.place === p).length;
  const buy = toBuy();
  $('n-halen').textContent = buy.length; $('n-halen').classList.toggle('hot', buy.length > 0);
  $('n-vast').textContent = allProducts().length;
  for (const p of [...PLACES, 'halen', 'vast']) $('t-' + p).setAttribute('aria-selected', String(p === tab));
  const due = items.filter(i => status(i)[0]).length;
  const parts = []; if (due) parts.push(`${due} ${due == 1 ? 'ding moet' : 'dingen moeten'} snel op`); if (buy.length) parts.push(`${buy.length} te halen`);
  $('sum').textContent = !loaded ? 'Even laden…' : parts.length ? parts.join(' · ') : items.length ? 'Alles is nog goed' : 'Nog leeg';
  show(tab === 'halen' ? 'vShop' : tab === 'vast' ? 'vVast' : 'vStock');
  if (tab === 'halen') return renderShop(buy);
  if (tab === 'vast') return renderVast();
  $('addBtn').textContent = tab === 'overig' ? '+ Erbij' : '+ Erin';
  $('tipCold').hidden = tab === 'overig'; $('tipOther').hidden = tab !== 'overig';
  let list = items.filter(i => i.place === tab);
  $('srch').hidden = list.length < 7 && !$('srch').value;
  const q = $('srch').value.trim().toLowerCase();
  if (q) list = list.filter(i => (i.name + ' ' + (i.who || '')).toLowerCase().includes(q));
  const old = (a, b) => a.at - b.at, abc = (a, b) => a.name.localeCompare(b.name, 'nl');
  let h = '';
  if (!loaded) h = '';
  else if (!list.length) h = q ? '<p class="empty">Niks gevonden.</p>' : EMPTY(tab);
  else {
    const own = list.filter(i => !isProd(i)).sort(old), pr = list.filter(isProd).sort(abc);
    if (own.length) h += `<h2>Zelfgemaakt, oudste eerst</h2>` + own.map(card).join('');
    if (pr.length) h += `<h2>Producten</h2>` + pr.map(card).join('');
  }
  $('list').innerHTML = h;
}
function renderShop(buy) {
  $('shop').innerHTML = !loaded ? '' : buy.length ? `<h2>Te halen</h2>` + buy.map(x => `<div class="it buy"><button class="tx" data-pe="${esc(x.p.id)}"><span class="nm">${esc(x.p.name)}</span><span class="mt"><span>nog ${x.s} in huis</span><span>min ${x.p.min} · max ${x.p.max}</span></span></button><div class="pt"><span class="cnt" aria-label="aantal te halen">${x.n}</span><button class="out" data-g="${esc(x.p.id)}">Gehaald</button></div></div>`).join('')
    : `<div class="empty"><svg viewBox="0 0 120 110" aria-hidden="true"><path d="M10 14h16l14 60h56l12-44H34" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="48" cy="92" r="7" fill="currentColor"/><circle cx="88" cy="92" r="7" fill="currentColor"/></svg><div>${tracked().length ? 'Niks te halen, alles is op voorraad.' : 'Nog niks met een minimum en maximum.<br>Stel dat in bij het tabblad <b>Beheer</b>.'}</div></div>`;
  $('shareBtn').hidden = !buy.length; if (!buy.length) $('copyBox').hidden = true;
  $('shareLbl').textContent = navigator.share ? 'Delen naar Keep' : 'Kopieer voor Keep';

}

function renderVast() {
  const all = allProducts();
  $('srchV').hidden = all.length < 7 && !$('srchV').value;
  const q = $('srchV').value.trim().toLowerCase();
  const list = q ? all.filter(p => p.name.toLowerCase().includes(q)) : all;
  // Per regel direct min en max aanpassen. Geen voorraad: die is niet nodig om in te stellen.
  const st = (p, f, v) => `<span class="ms"><small>${f}</small><span class="step"><button type="button" data-mm="${esc(p.id)}" data-f="${f}" data-d="-1" aria-label="${f} lager voor ${esc(p.name)}">−</button><output>${v}</output><button type="button" data-mm="${esc(p.id)}" data-f="${f}" data-d="1" aria-label="${f} hoger voor ${esc(p.name)}">+</button></span></span>`;
  const row = p => `<div class="pr pr2${p.max > 0 ? '' : ' off'}"><button class="tx" data-pe="${esc(p.id)}"><span class="nm">${esc(p.name)}</span><span class="mt"><span>na Gehaald ${inPlace(p.place || 'vriezer')}</span></span></button><div class="mmrow">${st(p, 'min', p.min)}${st(p, 'max', p.max > 0 ? p.max : 'uit')}</div></div>`;
  $('prods').innerHTML = !all.length ? `<p class="note">Nog geen producten. Zet iets als <b>product</b> in de koelkast, vriezer of overige, of tik hierboven op <b>+ Nieuw product</b>.</p>`
    : !list.length ? '<p class="empty">Niks gevonden.</p>' : list.map(row).join('');
}
// Zelfde regels als in het formulier: max minstens gelijk aan min (en minstens 1), max 0 = uit.
function stepMM(id, f, d) {
  const p = prods[id] || allProducts().find(x => x.id === id); if (!p || !db) return;
  let min = p.min || 0, max = p.max || 0;
  if (f === 'min') { min = Math.max(0, Math.min(99, min + d)); if (max > 0 && max < min) max = min }
  else if (d > 0) max = max > 0 ? Math.min(99, max + 1) : Math.max(min, 1);
  else max = max - 1 < Math.max(min, 1) ? 0 : max - 1;
  if (min === p.min && max === p.max) return;
  prods[id] = { ...p, min, max, virtual: undefined };
  saveProduct(p.name, { min, max, place: p.place || 'vriezer' }); render();
}

/* ---------- melding met ongedaan maken ---------- */
function toast(msg, undo) {
  $('tMsg').textContent = msg; undoFn = undo || null; $('tUndo').hidden = !undo; $('toast').classList.add('on');
  clearTimeout(tTimer); tTimer = setTimeout(() => { $('toast').classList.remove('on'); undoFn = null }, 5000)
}
$('tUndo').onclick = () => { const f = undoFn; undoFn = null; $('toast').classList.remove('on'); f && f() };
const fail = e => { console.log(e); toast(e?.code === 'permission-denied' ? 'Geen toegang met dit account.' : 'Opslaan lukte niet. Probeer het opnieuw.') };

/* ---------- schrijven ---------- */
function onListNote(k, delta) { const p = prods[k]; if (!p || !(p.max > 0)) return ''; const s = stockOf(k) + delta; return s <= p.min ? ' · staat op de lijst' : '' }
function takeOne(id) {
  const it = items.find(i => i.id === id); if (!it || !db) return;
  const prev = { ...it }, note = isProd(it) ? onListNote(slug(it.name), -1) : '';
  if (it.n <= 1) { db.doc('items/' + id).delete().catch(fail); toast(`${it.name} is op${note}`, () => db.doc('items/' + id).set(prev).catch(fail)) }
  else { db.doc('items/' + id).update({ n: it.n - 1 }).catch(fail); toast(`${it.name}: nog ${it.n - 1}${note}`, () => db.doc('items/' + id).update({ n: prev.n }).catch(fail)) }
}
// Product erbij: optellen bij een bestaande kaart op dezelfde plek, anders een nieuwe kaart. Geeft een ongedaan-functie terug.
function addProductStock(name, place, n, who) {
  const k = slug(name), ex = items.find(i => isProd(i) && i.place === place && slug(i.name) === k);
  if (ex) { db.doc('items/' + ex.id).update({ n: ex.n + n }).catch(fail); return () => db.doc('items/' + ex.id).update({ n: ex.n }).catch(fail) }
  const id = newId(); db.doc('items/' + id).set({ id, name, type: 'product', place, n, who: who || '', at: Date.now() }).catch(fail);
  return () => db.doc('items/' + id).delete().catch(fail)
}
function saveProduct(name, patch, oldKey) {
  const k = slug(name), base = prods[k] || (oldKey && prods[oldKey]) || {};
  const bc = new Set(base.barcodes || []); if (patch.barcode) bc.add(patch.barcode);
  const d = { name, min: base.min || 0, max: base.max || 0, place: base.place || 'vriezer', brand: base.brand || '', barcodes: [...bc].slice(-10), updated: Date.now() };
  for (const f of ['min', 'max', 'place', 'brand']) if (patch[f] !== undefined) d[f] = patch[f];
  db.doc('products/' + k).set(d).catch(fail);
  if (oldKey && oldKey !== k && prods[oldKey]) {
    db.doc('products/' + oldKey).delete().catch(() => {});
    for (const i of items) if (slug(i.name) === oldKey) db.doc('items/' + i.id).update({ name }).catch(fail);
  }
}

/* ---------- formulier ---------- */
function seg(el, v) { for (const b of $(el).children) b.setAttribute('aria-pressed', String(b.dataset.v === v)) }
function paint() {
  seg('fType', form.type); seg('fPlace', form.place); $('fPor').textContent = form.n;
  $('fMin').textContent = form.min; $('fMax').textContent = form.max > 0 ? form.max : 'uit';
  $('mmHelp').textContent = form.max > 0 ? `${form.min > 0 ? `Bij ${form.min} of minder in huis` : 'Is het op, dan'} komt het op de lijst, aangevuld tot ${form.max}.` : 'Uit: dit product komt nooit vanzelf op de lijst.';
  const pm = mode === 'prod';
  $('typeBox').hidden = pm; $('placeLbl').textContent = pm ? 'Waar komt het te liggen na Gehaald' : 'Waar'; $('porBox').hidden = pm; $('more').hidden = pm;
  // Min/max alleen bij Vaste producten (tabblad Te halen), niet bij elke keer iets erin zetten.
  $('mmBox').hidden = !pm;
  $('editRow').hidden = !(editing && !pm); $('prodRow').hidden = !(editing && pm && prods[editing]?.max > 0);
  const cur = (editing && items.find(i => i.id === editing)?.place) || form.place;
  $('fMoves').innerHTML = PLACES.filter(p => p !== cur).map(p => `<button type="button" class="sec" data-m="${p}">Naar ${LABEL[p].toLowerCase()}</button>`).join('');
}
function sugg() {
  const q = $('fName').value.trim().toLowerCase();
  const pool = [...names]; for (const p of Object.values(prods)) if (!pool.some(n => slug(n.name) === p.id)) pool.push({ name: p.name, type: 'product', last: p.updated || 0 });
  const s = pool.filter(n => n.name && (!q || n.name.toLowerCase().includes(q)) && n.name.toLowerCase() !== q && (mode !== 'prod' || n.type === 'product')).sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, 8);
  $('sugg').innerHTML = editing ? '' : s.map(n => `<button type="button" class="chip" data-s="${esc(n.name)}" data-t="${esc(n.type)}">${esc(n.name)}</button>`).join('')
}
function loadMM() { const p = prods[slug($('fName').value.trim())]; if (p) { form.min = p.min || 0; form.max = p.max || 0; if (mode === 'prod') form.place = p.place || form.place } else if (!form.mmTouched && mode !== 'prod') { form.min = 0; form.max = 0 } }
function scanReset() { $('scanMsg').hidden = true; $('scanMsg').textContent = ''; form.barcode = ''; form.brand = '' }
function openSheet(it, m) {
  mode = m || 'item'; editing = it ? it.id : null; $('toast').classList.remove('on'); scanReset();
  if (mode === 'prod') {
    const p = it, fresh = !p || !(p.max > 0); form = { type: 'product', place: p ? p.place || 'vriezer' : 'vriezer', n: 1, min: fresh ? 1 : p.min, max: fresh ? 2 : p.max, mmTouched: fresh };
    $('fName').value = p ? p.name : ''; $('fTitle').textContent = 'Min/max'; $('fSave').textContent = 'Opslaan';
  } else if (it) {
    form = { type: isProd(it) ? 'product' : 'maaltijd', place: it.place, n: it.n, min: 0, max: 0 };
    $('fName').value = it.name; $('fWho').value = it.who || ''; $('fDate').value = ymd(it.at); loadMM();
    $('fTitle').textContent = 'Aanpassen'; $('fSave').textContent = 'Opslaan';
  } else {
    form = { type: tab === 'koelkast' ? 'maaltijd' : 'product', place: PLACES.includes(tab) ? tab : 'vriezer', n: tab === 'koelkast' ? 2 : 1, min: 0, max: 0 };
    $('fName').value = ''; $('fWho').value = ''; $('fDate').value = ymd(Date.now());
    $('fTitle').textContent = tab === 'overig' ? 'Erbij' : 'Erin'; $('fSave').textContent = tab === 'overig' ? 'Zet erbij' : 'Zet erin';
  }
  $('more').open = !!(it && mode === 'item' && it.who);
  paint(); sugg(); $('ov').classList.add('on');
}
const close = () => { $('ov').classList.remove('on'); editing = null };
$('addBtn').onclick = () => openSheet(null);
$('addProd').onclick = () => openSheet(null, 'prod');
$('fCancel').onclick = close;
$('ov').addEventListener('click', e => { if (e.target === $('ov')) close() });
$('fType').onclick = e => { const v = e.target.dataset?.v; if (v) { form.type = v; if (v === 'product') loadMM(); paint() } };
$('fPlace').onclick = e => { const v = e.target.dataset?.v; if (v) { form.place = v; paint() } };
$('pm').onclick = () => { form.n = Math.max(1, form.n - 1); paint() };
$('pp').onclick = () => { form.n = Math.min(99, form.n + 1); paint() };
// min/max: max is minstens gelijk aan min (en minstens 1), max 0 = uit
$('minM').onclick = () => { form.mmTouched = 1; form.min = Math.max(0, form.min - 1); paint() };
$('minP').onclick = () => { form.mmTouched = 1; form.min = Math.min(99, form.min + 1); if (form.max > 0 && form.max < form.min) form.max = form.min; paint() };
$('maxM').onclick = () => { form.mmTouched = 1; form.max = form.max - 1 < Math.max(form.min, 1) ? 0 : form.max - 1; paint() };
$('maxP').onclick = () => { form.mmTouched = 1; form.max = form.max > 0 ? Math.min(99, form.max + 1) : Math.max(form.min, 1); paint() };
$('fName').addEventListener('input', sugg);
$('fName').addEventListener('change', () => { if (form.type === 'product' && !form.mmTouched) { loadMM(); paint() } });
$('sugg').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; $('fName').value = b.dataset.s; form.type = b.dataset.t === 'product' ? 'product' : form.type === 'product' && mode === 'item' ? 'maaltijd' : form.type; if (mode === 'prod') form.type = 'product'; if (form.type === 'product') { form.mmTouched = 0; loadMM() } paint(); sugg() };

$('form').addEventListener('submit', e => {
  e.preventDefault(); if (!db) return;
  const name = $('fName').value.trim(); if (!name) return;
  const k = slug(name);
  if (mode === 'prod') {
    saveProduct(name, { min: form.min, max: form.max, place: form.place, barcode: form.barcode, brand: form.brand || undefined }, editing);
    toast(form.max > 0 ? `${name}: min ${form.min}, max ${form.max}` : `${name} opgeslagen`); close(); render(); return;
  }
  const ds = $('fDate').value;
  if (editing) {
    const id = editing, orig = items.find(i => i.id === id);
    const at = orig && ds === ymd(orig.at) ? orig.at : ds ? fromYmd(ds) : Date.now();
    db.doc('items/' + id).update({ name, type: form.type, place: form.place, n: form.n, who: $('fWho').value.trim(), at }).catch(fail); toast('Opgeslagen');
  } else if (form.type === 'product') {
    const undo = addProductStock(name, form.place, form.n, $('fWho').value.trim());
    tab = form.place; toast(`${name} staat ${inPlace(form.place)}`, undo);
  } else {
    const id = newId(), at = !ds || ds === ymd(Date.now()) ? Date.now() : fromYmd(ds);
    db.doc('items/' + id).set({ id, name, type: form.type, place: form.place, n: form.n, who: $('fWho').value.trim(), at }).catch(fail);
    tab = form.place; toast(`${name} staat ${inPlace(form.place)}`, () => db.doc('items/' + id).delete().catch(fail));
  }
  if (form.type === 'product' && (form.mmTouched || form.barcode || !prods[k]))
    saveProduct(name, { ...(form.mmTouched ? { min: form.min, max: form.max } : {}), barcode: form.barcode, brand: form.brand || undefined, ...(prods[k] ? {} : { place: form.place }) });
  const old = names.find(n => slug(n.name) === k);
  db.doc('names/' + k).set({ name, type: form.type, uses: (old?.uses || 0) + 1, last: Date.now() }).catch(() => {});
  close(); render()
});
$('fMoves').onclick = e => {
  const b = e.target.closest('[data-m]'), it = items.find(i => i.id === editing); if (!b || !it || !db) return;
  const to = b.dataset.m, prev = { place: it.place, at: it.at };
  const upd = { place: to }; if (!isProd(it)) upd.at = Date.now();
  db.doc('items/' + it.id).update(upd).catch(fail); close();
  toast(`${it.name} ${toPlace(to)}${!isProd(it) ? ', teller op vandaag' : ''}`, () => db.doc('items/' + it.id).update(prev).catch(fail))
};
$('fDel').onclick = () => {
  const it = items.find(i => i.id === editing); if (!it || !db) return; const prev = { ...it };
  db.doc('items/' + it.id).delete().catch(fail); close();
  toast(`${it.name} weggehaald`, () => db.doc('items/' + prev.id).set(prev).catch(fail))
};
$('pDel').onclick = () => {
  const p = prods[editing]; if (!p || !db) return; const prev = { ...p };
  db.doc('products/' + p.id).update({ min: 0, max: 0 }).catch(fail); close();
  toast(`${p.name} niet meer op de lijst`, () => db.doc('products/' + p.id).update({ min: prev.min, max: prev.max }).catch(fail))
};

/* ---------- scanner: live camera -> barcode -> eigen lijst of Open Food Facts ---------- */
const smsg = h => { $('scanMsg').hidden = false; $('scanMsg').innerHTML = h };
let stream = null, scanTimer = 0, zreader = null, zxing = null, scanning = false;
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];
function loadZXing() { return zxing || (zxing = new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/zxing.min.js'; s.onload = () => window.ZXing ? ok(window.ZXing) : no(new Error('zxing')); s.onerror = no; document.head.appendChild(s) })) }
async function zHints(Z) { const h = new Map(); h.set(Z.DecodeHintType.TRY_HARDER, true); return h }
function stopScan() {
  scanning = false; clearInterval(scanTimer); scanTimer = 0;
  try { zreader?.reset() } catch (_) {} zreader = null;
  stream?.getTracks().forEach(t => t.stop()); stream = null; $('vid').srcObject = null;
  $('scanOv').hidden = true;
}
async function startScan() {
  $('scanOv').hidden = false; $('photoLbl').hidden = true; $('torchBtn').hidden = true;
  $('scanHint').textContent = 'Camera starten…';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    console.log(e);
    $('scanHint').textContent = e?.name === 'NotAllowedError' ? 'Geen toegang tot de camera. Sta de camera toe bij de site-instellingen, of kies een foto.' : 'De camera kon niet starten. Kies een foto van de barcode.';
    $('photoLbl').hidden = false; return;
  }
  const v = $('vid'); v.srcObject = stream; await v.play().catch(() => {});
  scanning = true; $('scanHint').textContent = 'Richt de camera op de barcode';
  const track = stream.getVideoTracks()[0];
  try { if (track.getCapabilities?.().torch) $('torchBtn').hidden = false } catch (_) {}
  if ('BarcodeDetector' in window) {
    let bd; try { const ok = await BarcodeDetector.getSupportedFormats(); bd = new BarcodeDetector({ formats: FORMATS.filter(f => ok.includes(f)) }) } catch (_) { bd = null }
    if (bd) { let busy = false; scanTimer = setInterval(async () => { if (busy || !scanning || v.readyState < 2) return; busy = true; try { const r = await bd.detect(v); if (r[0]?.rawValue) found(r[0].rawValue) } catch (_) {} busy = false }, 180); return }
  }
  try {
    // Zelf beelden uit de video pakken en die laten lezen (werkt ook als de video al speelt).
    const Z = await loadZXing(), mf = new Z.MultiFormatReader(); mf.setHints(await zHints(Z));
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    let busy = false;
    scanTimer = setInterval(() => {
      if (busy || !scanning || v.readyState < 2 || !v.videoWidth) return; busy = true;
      try {
        const s = Math.min(1, 1000 / v.videoWidth); cv.width = Math.round(v.videoWidth * s); cv.height = Math.round(v.videoHeight * s);
        cx.drawImage(v, 0, 0, cv.width, cv.height);
        const r = mf.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cv))));
        if (r) found(r.getText());
      } catch (_) {}
      busy = false;
    }, 250);
  } catch (e) { console.log(e); $('scanHint').textContent = 'Barcodes lezen werkt niet in deze browser. Kies een foto of typ de naam.'; $('photoLbl').hidden = false }
}
function found(code) { if (!scanning) return; scanning = false; try { navigator.vibrate?.(60) } catch (_) {} stopScan(); lookup(code) }
$('scanBtn').onclick = () => startScan();
$('scanClose').onclick = () => stopScan();
$('torchBtn').onclick = async () => { const t = stream?.getVideoTracks()[0]; if (!t) return; const on = $('torchBtn').dataset.on !== '1'; try { await t.applyConstraints({ advanced: [{ torch: on }] }); $('torchBtn').dataset.on = on ? '1' : ''; $('torchBtn').textContent = on ? 'Lamp uit' : 'Lamp aan' } catch (_) {} };
async function readBarcodeFile(file) {
  try { if ('BarcodeDetector' in window) { const r = await new BarcodeDetector({ formats: FORMATS }).detect(await createImageBitmap(file)); if (r[0]) return r[0].rawValue } } catch (_) {}
  try { const Z = await loadZXing(), url = URL.createObjectURL(file); const r = await new Z.BrowserMultiFormatReader(await zHints(Z)).decodeFromImageUrl(url); URL.revokeObjectURL(url); return r.getText() } catch (_) {}
  return '';
}
$('fFile').addEventListener('change', async () => {
  const f = $('fFile').files[0]; $('fFile').value = ''; if (!f) return; stopScan();
  smsg('Barcode lezen…'); const code = await readBarcodeFile(f);
  if (code) lookup(code); else smsg('Geen barcode gevonden op de foto. Probeer het dichterbij en scherp, of typ de naam.');
});
function applyFound(name, brand, code, place) {
  if (name) $('fName').value = name; form.type = 'product'; form.barcode = code || ''; form.brand = brand || '';
  if (place && PLACES.includes(place) && !editing) form.place = place;
  form.mmTouched = 0; loadMM(); paint(); sugg();
}
// Korte naam voor op de lijst: zonder merk en zonder gewicht.
function shortName(n, brand) {
  let s = String(n || '').replace(/\s+/g, ' ').trim();
  if (brand) for (const b of String(brand).split(',')) { const t = b.trim(); if (t) s = s.replace(new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[-:]?\\s*', 'i'), '') }
  s = s.replace(/\s*\d+([.,]\d+)?\s*(g|gr|gram|kg|ml|cl|l|liter|stuks?)\b.*$/i, '').trim();
  return s ? s[0].toUpperCase() + s.slice(1, 60) : '';
}
async function lookup(code) {
  const known = Object.values(prods).find(p => (p.barcodes || []).includes(code));
  if (known) { applyFound(known.name, known.brand, code); smsg(`Herkend: <b>${esc(known.name)}</b>`); return }
  applyFound('', '', code); smsg(`Barcode ${esc(code)} gelezen. Opzoeken…`);
  try {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 8000);
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name_nl,product_name,generic_name_nl,brands,quantity&lc=nl`, { signal: ac.signal }).finally(() => clearTimeout(tm));
    const j = r.ok ? await r.json() : null, p = j?.status === 1 ? j.product : null;
    const raw = p && (p.product_name_nl || p.generic_name_nl || p.product_name);
    if (!raw) throw new Error('onbekend');
    const brand = String(p.brands || '').split(',')[0].trim().slice(0, 40), nm = shortName(raw, brand) || String(raw).slice(0, 60);
    applyFound(nm, brand, code);
    smsg(`Gevonden: <b>${esc(nm)}</b>${brand ? ' (' + esc(brand) + ')' : ''}${p.quantity ? ', ' + esc(String(p.quantity).slice(0, 20)) : ''}. Klopt de naam niet? Pas hem gewoon aan.`);
  } catch (e) {
    console.log(e);
    smsg(`Barcode ${esc(code)} staat niet in de productdatabase${e?.name === 'AbortError' || e instanceof TypeError ? ' of er is geen internet' : ''}. Typ de naam; de volgende keer herkent de app hem meteen.`);
    $('fName').focus();
  }
}

/* ---------- boodschappen ---------- */
$('shop').onclick = e => {
  const g = e.target.closest('[data-g]');
  if (g) { const p = prods[g.dataset.g], n = p && needOf(p); if (!p || !n || !db) return; const undo = addProductStock(p.name, p.place || 'vriezer', n); toast(`${p.name}: ${n} erbij ${inPlace(p.place || 'vriezer')}`, undo); return }
  const t = e.target.closest('[data-pe]'); if (t && prods[t.dataset.pe]) openSheet(prods[t.dataset.pe], 'prod');
};
$('prods').onclick = e => { const m = e.target.closest('[data-mm]'); if (m) return stepMM(m.dataset.mm, m.dataset.f, Number(m.dataset.d)); const t = e.target.closest('[data-pe]'); if (!t) return; const p = prods[t.dataset.pe] || allProducts().find(x => x.id === t.dataset.pe); if (p) openSheet(p, 'prod') };
$('srchV').addEventListener('input', render);
$('shareBtn').onclick = async () => {
  const txt = toBuy().map(x => `${x.p.name} (${x.n})`).join('\n');
  if (navigator.share) { try { await navigator.share({ title: 'Boodschappen', text: txt }); return } catch (e) { if (e?.name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(txt); $('copyBox').hidden = true; toast('Gekopieerd. Plak het in je Keep-lijst.') }
  catch (_) { $('copyBox').value = txt; $('copyBox').hidden = false; $('copyBox').focus(); $('copyBox').select(); toast('Houd de tekst vast en kies Kopiëren.') }
};

/* ---------- lijst + tabs ---------- */
$('list').onclick = e => { const o = e.target.closest('[data-o]'); if (o) return takeOne(o.dataset.o); const t = e.target.closest('[data-e]'); if (t) { const it = items.find(i => i.id === t.dataset.e); it && openSheet(it) } };
$('tabs').onclick = e => { const b = e.target.closest('[data-p]'); if (b) { tab = b.dataset.p; $('srch').value = ''; render() } };
$('srch').addEventListener('input', render);
setInterval(render, 36e5);
addEventListener('popstate', () => { if (!$('scanOv').hidden) stopScan(); else if ($('ov').classList.contains('on')) close() });
document.addEventListener('visibilitychange', () => { if (document.hidden && !$('scanOv').hidden) stopScan() });

/* ---------- account, importeren ---------- */
$('acctBtn').onclick = () => { $('setEmail').textContent = user?.email || ''; $('impMsg').hidden = true; $('keyNew').hidden = true; $('keyBox').value = ''; renderKeys(); $('setOv').classList.add('on') };
$('setClose').onclick = () => $('setOv').classList.remove('on');
$('setOv').addEventListener('click', e => { if (e.target === $('setOv')) $('setOv').classList.remove('on') });
$('logoutBtn').onclick = async () => { $('setOv').classList.remove('on'); if (auth) await F.signOut(auth).catch(() => {}); else signedOut() };
$('impBtn').onclick = async () => {
  const m = t => { $('impMsg').hidden = false; $('impMsg').textContent = t };
  let d; try { d = JSON.parse($('impBox').value) } catch (_) { return m('Dit is geen geldige tekst om te importeren. Kopieer het hele blok opnieuw.') }
  const ops = [], clean = o => JSON.parse(JSON.stringify(o));
  for (const i of d.items || []) if (i && i.name) { const id = String(i.id || newId()).replace(/[^\w-]/g, '').slice(0, 60) || newId(); ops.push(['items/' + id, clean({ id, name: String(i.name).slice(0, 60), type: i.type === 'product' ? 'product' : 'maaltijd', place: PLACES.includes(i.place) ? i.place : 'koelkast', n: Math.max(1, Math.min(99, Number(i.n) || 1)), who: String(i.who || '').slice(0, 40), at: Number(i.at) || Date.now() })]) }
  for (const p of d.products || []) if (p && p.name) ops.push(['products/' + slug(p.name), clean({ name: String(p.name).slice(0, 60), min: Number(p.min) || 0, max: Number(p.max) || 0, place: PLACES.includes(p.place) ? p.place : 'vriezer', brand: String(p.brand || '').slice(0, 40), barcodes: (p.barcodes || []).map(String).slice(-10), updated: Number(p.updated) || Date.now() })]);
  for (const n of d.names || []) if (n && n.name) ops.push(['names/' + slug(n.name), clean({ name: String(n.name).slice(0, 60), type: n.type === 'product' ? 'product' : 'maaltijd', uses: Number(n.uses) || 1, last: Number(n.last) || Date.now() })]);
  if (!ops.length) return m('Er stond niets in om te importeren.');
  m('Bezig met importeren…');
  try { await db.batch(ops); m(`Klaar: ${ops.length} dingen overgenomen.`); $('impBox').value = '' } catch (e) { console.log(e); m(e?.code === 'permission-denied' ? 'Geen toegang met dit account.' : 'Importeren lukte niet. Probeer het opnieuw.') }
};

/* ---------- API-sleutels voor Home Assistant en AI ---------- */
// De sleutel zelf wordt nergens bewaard, alleen een vingerafdruk (SHA-256). Die controleert de API.
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const b64url = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const shortDate = t => t ? new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }) : '';
function renderKeys() {
  $('keys').innerHTML = apiKeys.length ? apiKeys.sort((a, b) => (a.aangemaakt || 0) - (b.aangemaakt || 0)).map(k => `<div class="key"><span style="flex:1"><b>${esc(k.naam || 'Koppeling')}</b><span class="small"> · gemaakt ${shortDate(k.aangemaakt)}${k.laatstGebruikt ? ' · laatst gebruikt ' + shortDate(k.laatstGebruikt) : ' · nog niet gebruikt'}</span></span><button type="button" class="sec dang" data-kdel="${esc(k.id)}">Intrekken</button></div>`).join('') : '<p class="small">Nog geen sleutels.</p>';
}
$('keyAdd').onclick = async () => {
  const naam = $('keyName').value.trim() || 'Koppeling'; if (!db) return;
  const key = 'hv_' + b64url(crypto.getRandomValues(new Uint8Array(32)));
  const id = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  try { await db.doc('apiKeys/' + id).set({ naam, actief: true, aangemaakt: Date.now(), door: user?.email || '' }) } catch (e) { return fail(e) }
  $('keyName').value = ''; $('keyBox').value = key; $('keyNew').hidden = false; $('keyBox').select();
};
$('keyCopy').onclick = async () => { try { await navigator.clipboard.writeText($('keyBox').value); toast('Sleutel gekopieerd') } catch (_) { $('keyBox').select(); toast('Houd de tekst vast en kies Kopiëren.') } };
$('keys').onclick = e => {
  const b = e.target.closest('[data-kdel]'); if (!b || !db) return; const prev = apiKeys.find(k => k.id === b.dataset.kdel); if (!prev) return;
  const { id, ...data } = prev; db.doc('apiKeys/' + id).delete().catch(fail);
  toast(`Sleutel ${prev.naam} ingetrokken`, () => db.doc('apiKeys/' + id).set(data).catch(fail));
};

/* ---------- inloggen en gegevens laden ---------- */
function signedOut() {
  unsubs.forEach(u => { try { u() } catch (_) {} }); unsubs = []; user = null; db = null; items = []; names = []; prods = {}; apiKeys = []; loaded = false;
  $('sum').textContent = 'Inloggen om verder te gaan'; $('msg').textContent = ''; show('vLogin');
}
function denied() {
  $('msg').innerHTML = `<p class="note">Het account <b>${esc(user?.email || '')}</b> heeft geen toegang tot deze voorraad. Log uit en log in met een ander Google-account.</p>`;
  $('sum').textContent = 'Geen toegang';
}
function signedIn(u, adapter) {
  user = u; db = adapter; loaded = false; $('acctIni').textContent = (u.displayName || u.email || '?').trim()[0].toUpperCase();
  render(); $('msg').textContent = '';
  const t = setTimeout(() => { if (!loaded) $('msg').innerHTML = '<p class="note">Het laden duurt lang. Zonder internet zie je de laatst bekende voorraad zodra die er is.</p>' }, 10000);
  const onErr = e => { clearTimeout(t); console.log(e); if (e?.code === 'permission-denied') denied(); else $('msg').innerHTML = '<p class="note">Kon de voorraad niet laden. Probeer het later opnieuw.</p>' };
  unsubs.push(db.collection('items').onSnapshot(s => { clearTimeout(t); loaded = true; $('msg').textContent = ''; items = s.docs.map(d => { const x = d.data(); return { ...x, id: x.id || d.id, n: Number(x.n) || 1, at: Number(x.at) || Date.now() } }); render() }, onErr));
  unsubs.push(db.collection('names').onSnapshot(s => { names = s.docs.map(d => d.data()); if ($('ov').classList.contains('on')) sugg() }, () => {}));
  unsubs.push(db.collection('apiKeys').onSnapshot(s => { apiKeys = s.docs.map(d => ({ ...d.data(), id: d.id })); if ($('setOv').classList.contains('on')) renderKeys() }, () => {}));
  unsubs.push(db.collection('products').onSnapshot(s => { const o = {}; for (const d of s.docs) { const x = d.data(); o[d.id] = { ...x, id: d.id, min: Number(x.min) || 0, max: Number(x.max) || 0 } } prods = o; render() }, () => {}));
}
$('loginBtn').onclick = async () => {
  $('loginErr').hidden = true;
  if (!auth) { signedIn({ email: 'test@voorbeeld.nl', displayName: 'Test' }, mockAdapter()); return }
  const prov = new F.GoogleAuthProvider(); prov.setCustomParameters({ prompt: 'select_account' });
  try { await F.signInWithPopup(auth, prov) }
  catch (e) {
    console.log(e);
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e?.code)) { try { await F.signInWithRedirect(auth, prov) } catch (e2) { console.log(e2) } return }
    if (e?.code === 'auth/popup-closed-by-user') return;
    $('loginErr').hidden = false; $('loginErr').textContent = 'Inloggen lukte niet' + (e?.code ? ` (${e.code})` : '') + '. Probeer het opnieuw.';
  }
};

(async () => {
  const mock = (location.hostname === 'localhost' || location.hostname === '127.0.0.1') && new URLSearchParams(location.search).has('mock');
  if (mock) { show('vLogin'); $('sum').textContent = 'Testversie'; return }
  try {
    F = await import('/vendor/firebase.js');
    const app = F.initializeApp(firebaseConfig);
    auth = F.getAuth(app); auth.languageCode = 'nl';
    const fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    F.getRedirectResult(auth).catch(e => { console.log(e); $('loginErr').hidden = false; $('loginErr').textContent = 'Inloggen lukte niet. Probeer het opnieuw.' });
    F.onAuthStateChanged(auth, u => { if (u) { if (user?.uid !== u.uid) { signedOut(); signedIn(u, fsAdapter(fs)) } } else signedOut() });
  } catch (e) {
    console.log(e); $('msg').innerHTML = '<p class="note">De app kon niet starten. Controleer je internet en open hem opnieuw.</p>';
  }
})();

/* ---------- offline gebruik en installeren ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(e => console.log(e));
