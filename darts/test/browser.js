// Klikt de app door op telefoonformaat. Draaien: node test/browser.js [map voor schermafdrukken]  (Playwright nodig)
'use strict';
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '../public'), out = process.argv[2], T = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', png: 'image/png', woff2: 'font/woff2' };
const HEAD = Object.fromEntries(require('../firebase.json').hosting.headers[0].headers.map(h => [h.key, h.value])); // zelfde regels als de echte server
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : path.basename(q.url)); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { ...HEAD, 'Content-Type': T[f.split('.').pop()] || 'text/plain' }); r.end(b) }) }).listen(0);
  const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 786 }, deviceScaleFactor: 1, hasTouch: true }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(4000);
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const shotOn = async (p, n) => { if (out) await p.screenshot({ path: path.join(out, n + '.png') }) };
  const shot = n => shotOn(p, n);
  const fitsOn = async (p, n) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && (!document.body.classList.contains('playing') || (document.querySelector('.ctl').getBoundingClientRect().bottom <= innerHeight && document.querySelector('.strip').getBoundingClientRect().top >= document.querySelector('.top').getBoundingClientRect().bottom))), 'past niet: ' + n); const fits = n => fitsOn(p, n);
  const btn = t => p.getByRole('button', { name: t, exact: true }).click();
  const thr = async s => { const m = /^[DT]\d/.test(s) ? s[0] : ''; if (m) await btn(m === 'D' ? 'Dubbel' : 'Triple'); await btn(m ? s.slice(1) : s) };
  const text = s => p.locator(s).innerText();
  await p.goto(url); await p.waitForTimeout(300); await shot('1-start'); await fits('start');
  await p.locator('.main501').click(); await p.fill('#newname', '<b>Robin</b>'); await btn('Toevoegen'); await shot('2-instellen'); await fits('instellen');
  await p.locator('[data-a=pick]').nth(2).click(); await btn('Start');
  for (const s of ['T20', 'T20', 'T20']) await thr(s);
  assert.equal(await p.locator('.sc').first().innerText(), '321'); assert.match(await text('.strip'), /180!/);
  await thr('20'); await thr('5'); await shot('3-501'); await fits('501');
  await p.click('[data-a=undo]'); await p.click('[data-a=undo]'); await p.click('[data-a=undo]'); assert.equal(await p.locator('.sc').first().innerText(), '381');
  await thr('T20');
  await btn('Totaal per beurt'); await btn('45');
  for (const c of '179') await btn(c); await btn('Invoeren'); assert.match(await text('.entry'), /kan niet/);
  for (const c of '180') await btn(c); await shot('4-totaal'); await fits('totaal'); await btn('Invoeren'); await btn('45');
  await p.reload(); assert.equal(await p.locator('.sc').first().innerText(), '141'); assert.match(await text('.strip'), /T20 T19 D12/);
  for (const c of '141') await p.keyboard.press(c); await p.keyboard.press('Enter'); await btn('3'); await p.waitForSelector('.won'); await shot('5-uitslag'); await fits('uitslag');
  assert.match(await text('.won'), /Speler 1 wint/);
  await btn('Laatste invoer ongedaan maken'); assert.equal(await p.evaluate(() => JSON.parse(localStorage['darts-v1']).history.length), 0);
  await btn('Per dart'); for (const s of ['T20', 'T19', 'D12']) await thr(s); await p.waitForSelector('.won');
  // Alle andere spellen uitspelen met willekeurige knoppen, ook op een klein scherm en met 6 spelers
  for (const n of ['Anna', 'Bram', 'Cas']) { await p.goto(url + '#spelers'); await p.fill('#newname', n); await btn('Toevoegen') }
  await shot('6-spelers');
  const state = await ctx.storageState();
  await Promise.all([[1, 393, 786], [2, 360, 600], [6, 360, 640], [2, 800, 380]].map(async ([np, w, h]) => {
    // Elk formaat in een eigen venster, tegelijk; het eerste gaat verder op de echte gegevens.
    const c = np === 1 ? ctx : await b.newContext({ viewport: { width: w, height: h }, storageState: state }), p = await c.newPage(); p.setDefaultTimeout(4000); p.on('pageerror', e => errs.push(e.message));
    let seed = 7 + w; const rnd = n => (seed = seed * 16807 % 2147483647) % n, fits = n => fitsOn(p, n), shot = n => shotOn(p, n);
    for (const g of ['x01', 'cricket', 'klok', 'shanghai', 'halveren', 'bobs', 'uitgooi', 'hoog']) {
      await p.goto(url + '#start-' + g); await p.locator('[data-a=start]').waitFor();
      while (await p.locator('[data-a=pick][aria-pressed=true]').count() > 0) await p.locator('[data-a=pick][aria-pressed=true]').first().click();
      for (let i = 0; i < np; i++) await p.locator('[data-a=pick]').nth(i).click();
      await p.locator('[data-a=start]').click(); await p.locator('.pad').waitFor();
      for (let i = 0; i < 14 && !await p.locator('.won').count(); i++) { const all = p.locator('.pad button:enabled'); await all.nth(rnd(await all.count())).click() }
      await fits(`${g} ${np} ${w}x${h}`); await shot(`spel-${g}-${np}-${w}`);
// Willekeurig doorgooien, maar zodra de app een uitgooiroute toont die volgen: dan moet het spel ook echt uit zijn.
      await p.evaluate(() => {
        const q = x => document.querySelector(x);
        for (let i = 0; i < 3000 && !q('.won'); i++) {
          const r = (q('.strip').innerText.match(/Uitgooien met\n(\S+)/) || [])[1];
          if (r && q('[data-a=thr]')) {
            const n = r === 'Bull' ? 25 : +r.replace(/\D/g, ''), m = r === 'Bull' || r[0] === 'D' ? 2 : r[0] === 'T' ? 3 : 1;
            if (m > 1 && n < 25 && q(`[data-a=mult][data-v="${m}"]`).ariaPressed !== 'true') q(`[data-a=mult][data-v="${m}"]`).click();
            if (m === 1 && q('[data-a=mult][aria-pressed=true]')) q('[data-a=mult][aria-pressed=true]').click();
            q(`[data-a=thr][data-n="${n}"][data-m="${m}"]`).click(); continue;
          }
          const a = [...document.querySelectorAll('.pad button:not(:disabled):not([data-a=noask])')]; a[Math.floor(Math.random() * a.length)].click();
        }
      });
      assert.equal(await p.locator('.won').count(), 1, 'niet uitgespeeld: ' + g); await fits('uitslag ' + g); if (np === 6) await shot('uitslag-' + g);
    }
    await p.close();
  }));
  await p.reload();
  await p.setViewportSize({ width: 393, height: 786 }); await p.goto(url + '#cijfers'); await shot('7-cijfers'); await fits('cijfers');
  // Kopie bewaren en terugzetten
  await p.goto(url + '#spelers'); const [dl] = await Promise.all([p.waitForEvent('download'), btn('Kopie bewaren')]); const file = await dl.path(), before = await p.evaluate(() => JSON.parse(localStorage['darts-v1']).history.length);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.setInputFiles('#file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') }); await p.getByText('geen kopie').waitFor();
  await p.setInputFiles('#file', file); await p.getByText('teruggezet').waitFor(); assert.equal(await p.evaluate(() => JSON.parse(localStorage['darts-v1']).history.length), before); assert.equal(before, 9);
  // Echt offline: server uit, app opnieuw openen
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(300); srv.closeAllConnections(); srv.close(); await p.goto('about:blank'); await p.goto(url); await p.waitForSelector('.main501'); await p.locator('.main501').click(); await btn('Start'); await p.waitForSelector('.pad');
  assert.ok(await p.evaluate(() => document.fonts.check('600 20px "Barlow Condensed"')));
  assert.deepEqual(errs, []); await b.close(); console.log('Alles goed');
})().catch(e => { console.error(e); process.exit(1) });
