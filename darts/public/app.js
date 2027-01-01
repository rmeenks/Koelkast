// Scherm van de dartsapp. Alles blijft op dit toestel (localStorage); er gaat niets het internet op.
(() => {
  const D = Darts, G = D.G, $ = s => document.querySelector(s), app = $('#app');
  const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const KEY = 'darts-v1', MAX = 6;
  const INFO = {
    x01: ['', 'Gooi je score terug naar precies 0. Je eindigt op een dubbel (tenzij je dat uitzet). Kom je onder 0, op 1, of eindig je niet op een dubbel, dan ben je dood en telt de beurt niet.'],
    cricket: ['Sluit 15 t/m 20 en de bull', 'Raak 15 t/m 20 en de bull elk drie keer om ze te sluiten (dubbel telt als 2, triple als 3). Gooi je door op een nummer dat de ander nog open heeft, dan krijg je punten. Wie alles dicht heeft en minstens evenveel punten, wint.'],
    klok: ['Van 1 naar 20 en dan de bull', 'Raak 1 t/m 20 op volgorde en als laatste de bull. Elke dart telt: na een treffer ga je meteen door naar het volgende nummer. Te zwaar of te makkelijk? Kies hieronder het vak dat telt. Bij dubbels eindig je op de rode bull.'],
    shanghai: ['Elke beurt een nieuw nummer', 'In ronde 1 gooi je op de 1, in ronde 2 op de 2, enzovoort. Alleen dat nummer telt. Gooi je enkel, dubbel én triple in één beurt, dan heb je Shanghai en win je direct.'],
    halveren: ['Mis je drie keer, dan halveert je score', 'Je begint met 40 punten. De doelen zijn 15, 16, een dubbel, 17, 18, een triple, 19, 20 en de bull. Alles wat je raakt telt erbij. Raak je met drie darts niets, dan halveert je score.'],
    bobs: ['Dubbels oefenen, streng maar eerlijk', 'Je begint met 27 punten en gooit drie darts op D1, dan op D2, tot en met D20 en de bull. Elke treffer telt de waarde van de dubbel erbij. Raak je niets, dan gaat die waarde er één keer af. Op 0 of lager lig je eruit.'],
    uitgooi: ['Leer je finishes', 'Je begint op 60 en hebt negen darts om uit te gooien op een dubbel. Lukt het, dan ga je 10 omhoog. Lukt het niet, dan ga je 5 omlaag. Hoe hoog sta je aan het eind?'],
    hoog: ['Zo veel mogelijk punten', 'Gewoon scoren: elke beurt drie darts, alles telt. Goed om je triple 20 te oefenen.'],
  };
  const OPT = {
    start: ['Beginnen op', x => x], out: ['Uitgooien', x => ({ D: 'Op een dubbel', S: 'Mag op alles' }[x])], legs: ['Wie wint?', x => x === 1 ? 'Eén leg' : 'Eerste met ' + x + ' legs'],
    pts: ['Punten', x => ({ J: 'Met punten', N: 'Alleen sluiten' }[x])], seg: ['Wat telt?', x => ({ A: 'Hele vak', D: 'Alleen dubbels', T: 'Alleen triples' }[x])], rounds: ['Hoe lang?', x => x + ' rondes'],
  };
  const IC = { back: '<path d="M15 5l-7 7 7 7"/>', undo: '<path d="M8 5L3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 010 11h-3"/>' };
  const icon = (k, a, l, dis) => `<button class="icon" data-a="${a}" aria-label="${l}" title="${l}" ${dis ? 'disabled' : ''}><svg viewBox="0 0 24 24">${IC[k]}</svg></button>`;

  // ---------- Opslag ----------
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const fresh = () => ({ players: [{ id: uid(), name: 'Speler 1' }, { id: uid(), name: 'Speler 2' }], history: [], current: null, sel: null, opts: {}, mode: 'darts', speak: false });
  const sound = x => x && Array.isArray(x.players) && Array.isArray(x.history) && x.players.every(p => p && typeof p.id === 'string' && typeof p.name === 'string')
    && x.history.every(h => h && typeof h.id === 'string' && typeof h.title === 'string' && G[h.game] && Array.isArray(h.players) && Array.isArray(h.winners) && h.players.every(p => p && typeof p.name === 'string' && Number.isFinite(p.darts)));
  let db = fresh(), broken = false;
  try { const x = JSON.parse(localStorage.getItem(KEY)); if (sound(x)) db = { ...db, ...x } } catch { /* leeg of geen opslag */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); broken = false } catch { broken = true } };
  let S = null;
  try { if (db.current) S = D.replay(db.current.cfg, db.current.events) } catch { db.current = null }
  if (!db.sel) db.sel = db.players.slice(0, 2).map(p => p.id);

  let mult = 1, entry = '', err = '', ask = null, setup = null, statP = null, statMsg = '', del = null;
  const view = () => location.hash.slice(1) || 'spelen';
  const go = h => { if (view() === h) render(); else location.hash = h };
  const nameOf = p => (db.players.find(x => x.id === p.id) || p).name;
  const inFrame = (() => { try { return self !== top } catch { return true } })();

  // ---------- Dartbord (plaatje) ----------
  function boardSvg() {
    const N = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5], P = (r, a) => [r * Math.sin(a), -r * Math.cos(a)].map(x => x.toFixed(1)).join(' ');
    const seg = (i, a, b) => { const s = (i - .5) * Math.PI / 10, e = (i + .5) * Math.PI / 10; return `M${P(a, s)}L${P(b, s)}A${b} ${b} 0 0 1 ${P(b, e)}L${P(a, e)}A${a} ${a} 0 0 0 ${P(a, s)}Z` };
    let o = '<circle r="225" fill="#1b2723"/>';
    N.forEach((n, i) => {
      const k = i % 2 ? ['#ecd9ae', '#16804f'] : ['#0a0f0d', '#d42f3a'];
      o += `<path fill="${k[0]}" d="${seg(i, 16, 170)}"/><path fill="${k[1]}" d="${seg(i, 99, 107)}${seg(i, 162, 170)}"/><text x="${(196 * Math.sin(i * Math.PI / 10)).toFixed(1)}" y="${(-196 * Math.cos(i * Math.PI / 10) + 10).toFixed(1)}">${n}</text>`;
    });
    o += '<circle r="16" fill="#16804f"/><circle r="6.5" fill="#d42f3a"/>';
    const dart = (x, y, c) => `<g transform="translate(${x} ${y}) rotate(-38)"><path d="M3 5l22 130" stroke="#000" stroke-opacity=".35" stroke-width="9"/><path d="M0 0v34" stroke="#cfd4d2" stroke-width="2.5"/><path d="M0 34v40" stroke="#a5adaa" stroke-width="8" stroke-linecap="round"/><path d="M-2 36v36" stroke="#eef1f0" stroke-width="2"/><path d="M0 76v30" stroke="#22302a" stroke-width="4"/><path d="M0 98l13 12v24l-13-9-13 9v-24z" fill="${c}"/><path d="M0 98v27l-13 9v-24z" fill="#000" fill-opacity=".25"/></g>`;
    return `<svg viewBox="-228 -228 456 456" aria-hidden="true"><g font-family="Barlow Condensed,Arial Narrow,sans-serif" font-weight="600" font-size="29" fill="#f6ecd6" text-anchor="middle" stroke="none">${o}</g><g fill="none">${dart(9, -103, '#f6ecd6')}${dart(-3, -101, '#f6ecd6')}${dart(-13, -104, '#f6ecd6')}</g></svg>`;
  }

  // ---------- Schermen ----------
  const nav = v => `<nav>${[['spelen', 'Spelen'], ['cijfers', 'Statistiek'], ['spelers', 'Spelers']].map(([k, l]) => `<button data-a="go" data-v="${k}" ${v === k ? 'aria-current="page"' : ''}>${l}</button>`).join('')}</nav>`;
  const warn = () => broken ? '<p class="warn">Opslaan lukt niet in deze browser. Je kunt spelen, maar de uitslagen worden niet bewaard.</p>' : '';
  const active = () => S && !S.over;

  function home() {
    return `<div class="hero">${boardSvg()}<h1>Darts</h1></div>${warn()}
      ${active() ? `<button class="go sisal" data-a="go" data-v="spel"><span><b>Verder met ${esc(G[S.cfg.game].title(S.cfg))}</b>${S.cfg.players.map(p => esc(nameOf(p))).join(' – ')}</span><b>Verder</b></button>` : ''}
      <button class="main501" data-a="setup" data-v="x01"><b>501</b><span>Ook 301 en 701, met uitgooi-advies en legs</span></button>
      <h2>Andere spellen en training</h2>
      <div class="games">${Object.keys(G).filter(k => k !== 'x01').map(k => `<button data-a="setup" data-v="${k}"><h3>${esc(G[k].name)}</h3><span>${INFO[k][0]}</span></button>`).join('')}</div>${nav('spelen')}`;
  }

  function setupView(k) {
    const g = G[k], o = setup;
    return `<div class="narrow"><div class="top">${icon('back', 'home', 'Terug')}<h1>${k === 'x01' ? '501, 301 of 701' : esc(g.name)}</h1></div>
      <p class="soft">${INFO[k][1]}</p>
      <fieldset><legend>Wie gooit er? Tik op volgorde</legend><div class="chips">${db.players.map(p => { const i = db.sel.indexOf(p.id); return `<button data-a="pick" data-v="${esc(p.id)}" aria-pressed="${i >= 0}" ${i < 0 && db.sel.length >= MAX ? 'disabled' : ''}>${i >= 0 ? `<i>${i + 1}</i>` : ''}${esc(p.name)}</button>` }).join('')}</div>
      <form class="row" data-f="add" style="margin-top:10px"><input class="grow" type="text" id="newname" maxlength="18" placeholder="Nieuwe speler" aria-label="Naam nieuwe speler" autocomplete="off"><button>Toevoegen</button></form>
      ${db.sel.length > 1 ? '<button class="link" data-a="shuffle">Loot wie begint</button>' : ''}</fieldset>
      ${Object.entries(g.opts).map(([n, [, vals]]) => `<fieldset><legend>${OPT[n][0]}</legend><div class="chips">${vals.map(v => `<button data-a="opt" data-k="${n}" data-v="${v}" aria-pressed="${o[n] === v}">${OPT[n][1](v)}</button>`).join('')}</div></fieldset>`).join('')}
      ${active() ? `<p class="warn">Je bent nog bezig met ${esc(G[S.cfg.game].title(S.cfg))}. Als je nu start, stopt dat spel zonder uitslag.</p>` : ''}
      <button class="big" data-a="start" ${db.sel.length ? '' : 'disabled'}>${db.sel.length ? 'Start' : 'Kies minstens één speler'}</button></div>`;
  }

  function sub(p, i) {
    const k = S.cfg.game, L = S.last && S.last.p === i ? S.last : null;
    if (k === 'x01') return `Gem. ${D.f1(D.avg(p))}${L ? ' · laatste ' + (L.bust ? 'dood' : L.total) : ''}`;
    if (k === 'klok') return `${p.at} van 21 · ${p.darts} darts`;
    if (k === 'uitgooi') return `Niveau ${p.level} · ${p.ok} van ${p.tries} gelukt`;
    if (k === 'hoog') return `Gem. ${D.f1(D.avg(p))} · beste ${p.high}`;
    if (k === 'bobs') return p.out ? 'Ligt eruit' : `${p.hits} dubbels raak`;
    return L ? 'Laatste beurt ' + L.total : '&nbsp;';
  }
  const mainScore = p => ({ x01: p.rest, klok: p.at > 19 ? 'Bull' : p.at + 1, uitgooi: p.rest }[S.cfg.game] ?? p.score);
  const mark = n => `<svg viewBox="0 0 24 24" role="img" aria-label="${n} van 3">${n > 0 ? '<path d="M5 19L19 5"/>' : ''}${n > 1 ? '<path d="M5 5l14 14"/>' : ''}${n > 2 ? '<circle cx="12" cy="12" r="10"/>' : ''}</svg>`;

  function board() {
    if (S.cfg.game === 'cricket') {
      // Met twee spelers staan de nummers in het midden, zoals op een krijtbord.
      const cols = S.np === 2 ? [0, -1, 1] : [-1, ...S.p.keys()], on = i => i === S.cur ? 'class="on"' : '';
      return `<div class="cr"><table><thead><tr>${cols.map(i => i < 0 ? '<td></td>' : `<th ${on(i)}>${esc(nameOf(S.cfg.players[i]))}${S.cfg.pts === 'J' ? `<b>${S.p[i].score}</b>` : ''}</th>`).join('')}</tr></thead><tbody>${D.CRICKET.map(n => `<tr>${cols.map(i => i < 0 ? `<th class="${S.p.every(p => p.hit[n] === 3) ? 'shut' : ''}">${n === 25 ? 'Bull' : n}</th>` : `<td ${on(i)}>${mark(S.p[i].hit[n])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    return `<div class="board ${S.np === 2 ? 'n2' : S.np > 2 ? 'many' : ''}">${S.p.map((p, i) => `<div class="pl ${i === S.cur ? 'on' : ''} ${p.out ? 'out' : ''}" ${i === S.cur ? 'aria-current="true"' : ''}><div class="nm">${esc(nameOf(S.cfg.players[i]))}${p.legs ? `<span class="dots" role="img" aria-label="${p.legs} legs">${'<i></i>'.repeat(p.legs)}</span>` : ''}</div><div class="sc">${mainScore(p)}</div><div class="sb">${sub(p, i)}</div></div>`).join('')}</div>`;
  }

  function strip() {
    const now = S.visit.length > 0, g = G[S.cfg.game], p = S.p[S.cur], ds = now ? S.visit : S.last ? S.last.darts : [];
    let r = '';
    if (S.msg) r = `<span class="${/^Dood|niet|Gehal|eruit/.test(S.msg) ? 'alert' : 'yes'}">${esc(S.msg)}</span>`;
    else if (g.target) {
      const t = g.target(S), lab = t.any === 2 ? 'een dubbel' : t.any === 3 ? 'een triple' : t.n === 25 && t.m === 1 ? 'de bull' : D.label(t);
      r = `<small>Gooi op</small>${lab}`;
    } else if (S.cfg.game === 'x01' || S.cfg.game === 'uitgooi') {
      const c = D.checkout(p.rest, 3 - S.visit.length, S.cfg.out !== 'S');
      r = c ? `<small>Uitgooien met</small>${c.map(D.label).join(' ')}` : now ? `<small>Deze beurt</small>${D.sum(S.visit.map(D.pts))}` : '';
      if (S.cfg.game === 'uitgooi') r += `<small>Nog ${9 - p.used} ${p.used === 8 ? 'dart' : 'darts'}</small>`;
    } else if (now && S.cfg.game !== 'cricket') r = `<small>Deze beurt</small>${D.sum(S.visit.map(D.pts))}`;
    if (!r && S.last) r = `<small>Vorige beurt</small>${S.last.total} ${S.last.word || ''}`;
    if (!r) r = `<small>Aan de beurt</small>${esc(nameOf(S.cfg.players[S.cur]))}`;
    return `<div class="strip">${[0, 1, 2].map(i => `<span class="${now ? '' : 'old'}">${ds[i] ? D.label(ds[i]) : ''}</span>`).join('')}<div>${r}</div></div>`;
  }

  const thr = (n, m, l, c = '', dis) => `<button class="${c}" data-a="thr" data-n="${n}" data-m="${m}" ${dis ? 'disabled' : ''}>${l}</button>`;
  const totals = () => G[S.cfg.game].totals && db.mode === 'total' && !S.visit.length;
  function pad() {
    const g = G[S.cfg.game], t = g.target && g.target(S), kind = g.pad ? g.pad(S) : S.cfg.game === 'cricket' ? 'cricket' : 'full';
    if (ask) return `<div class="pad"><div class="entry" style="font-size:26px">Uit! Met hoeveel darts?</div>${[1, 2, 3].map(d => `<button class="w10 tall d" data-a="used" data-v="${d}" ${d < ask.min ? 'disabled' : ''}>${d}</button>`).join('')}<button class="w30 m" data-a="noask">Toch niet</button></div>`;
    if (totals()) return `<div class="pad"><div class="entry" aria-live="polite">${err ? `<small>${esc(err)}</small>` : entry || '<span class="soft" style="font-size:22px">Totaal van 3 darts</span>'}</div>
      ${[26, 45, 60, 85, 100, 140].map(v => `<button class="w5" style="height:44px;font-size:21px" data-a="quick" data-v="${v}">${v}</button>`).join('')}
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(v => `<button class="w10" data-a="dig" data-v="${v}">${v}</button>`).join('')}<button class="w10 m" data-a="bksp">Wis</button><button class="w10" data-a="dig" data-v="0">0</button><button class="w10 d" data-a="enter">${entry ? 'Invoeren' : 'Geen score'}</button></div>`;
    const word = { 1: '', 2: 'Dubbel', 3: 'Triple' };
    if (kind === 'hit') return `<div class="pad">${thr(0, 1, 'Mis', 'w15 tall m')}${thr(t.n, t.m, `Raak<small>${t.n === 25 && t.m === 1 ? 'Bull' : D.label(t)}</small>`, 'w15 tall d')}</div>`;
    if (kind === 'sdt') return `<div class="pad">${thr(t.n, 1, `${t.n}<small>Enkel</small>`, 'w10 tall')}${thr(t.n, 2, `D${t.n}<small>Dubbel</small>`, 'w10 tall d')}${thr(t.n, 3, `T${t.n}<small>Triple</small>`, 'w10 tall t')}${thr(0, 1, 'Mis', 'w30 m')}</div>`;
    if (kind === 'bull') return `<div class="pad">${thr(0, 1, 'Mis', 'w10 tall m')}${thr(25, 1, '25<small>Groen</small>', 'w10 tall d')}${thr(25, 2, 'Bull<small>Rood, 50</small>', 'w10 tall t')}</div>`;
    const lock = t && t.any, m = lock || mult;
    const nums = kind === 'cricket' ? [20, 19, 18, 17, 16, 15] : Array.from({ length: 20 }, (_, i) => i + 1);
    return `<div class="pad ${m === 2 ? 'md' : m === 3 ? 'mt' : ''}">
      ${[2, 3].map(x => `<button class="${x === 2 ? 'd' : 't'}" data-a="mult" data-v="${x}" aria-pressed="${m === x}" ${lock ? 'disabled' : ''}>${word[x]}</button>`).join('')}
      ${thr(25, 1, '25', '', m > 1)}${thr(25, 2, 'Bull', '', m === 3)}${thr(0, 1, 'Mis', 'm')}
      ${nums.map(n => thr(n, m, n, 'num' + (kind === 'cricket' ? ' w5' : ''))).join('')}</div>`;
  }

  function playView() {
    const g = G[S.cfg.game], R = g.rounds && g.rounds(S.cfg);
    const info = R ? `Ronde ${S.round} van ${R}` : S.cfg.game === 'x01' ? (S.cfg.legs > 1 ? `Leg ${S.leg}, eerste met ${S.cfg.legs} legs` : S.cfg.out === 'D' ? 'Uitgooien op een dubbel' : 'Uitgooien mag op alles') : 'Ronde ' + S.round;
    return `<div class="top">${icon('back', 'home', 'Terug naar het menu')}<h1>${esc(g.title(S.cfg))}<small>${info}</small></h1>${icon('undo', 'undo', 'Laatste invoer ongedaan maken', !db.current.events.length)}</div>
      ${warn()}<div class="field">${board()}<div class="ctl">${strip()}${pad()}
      ${g.totals && !ask ? `<div class="mode" role="group" aria-label="Manier van invoeren"><button data-a="mode" data-v="darts" aria-pressed="${!totals()}">Per dart</button><button data-a="mode" data-v="total" aria-pressed="${totals()}" ${S.visit.length ? 'disabled' : ''}>Totaal per beurt</button></div>` : ''}</div></div>`;
  }

  const table = (cols, rows) => `<div class="scroll"><table class="st"><thead><tr><th></th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><th scope="row">${esc(r[0])}</th>${r.slice(1).map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  function resultView() {
    const g = G[S.cfg.game], w = S.winners.map(i => nameOf(S.cfg.players[i])), st = S.p.map(p => g.stats(p, S.cfg));
    const head = S.np === 1 ? (S.p[0].out ? 'Helaas, je ligt eruit' : 'Klaar!') : w.length > 1 ? 'Gelijkspel' : w[0] + ' wint!';
    return `<div class="won"><h1>${esc(head)}</h1><p>${esc(g.title(S.cfg))}${w.length > 1 ? ': ' + esc(w.join(' en ')) : ''}</p></div>${warn()}
      <div class="narrow" style="margin-top:12px">${table(S.cfg.players.map(nameOf), st[0].map(([l], r) => [l, ...st.map(x => x[r][1])]))}
      <div class="acts"><button class="big" data-a="again">${S.np > 1 ? 'Nog een keer, volgende begint' : 'Nog een keer'}</button><button data-a="home">Ander spel</button><button class="link" data-a="undo">Laatste invoer ongedaan maken</button></div></div>`;
  }

  // ---------- Statistiek ----------
  const mean = a => a.length ? D.sum(a) / a.length : null;
  const when = at => new Date(at).toLocaleString('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function logItem(h) {
    const vs = h.players.length > 1, tie = h.winners.length > 1, w = h.winners.map(i => nameOf(h.players[i] || {name: '?'}));
    return `<li>${vs ? (tie ? 'Gelijkspel' : esc(w[0]) + ' wint') + ': ' : ''}${h.players.map(q => `${esc(nameOf(q))} ${esc(q.show)}`).join(', ')}<small>${esc(h.title)} (${G[h.game].unit}), ${when(h.at)}</small></li>`;
  }
  function numbers() {
    const p = db.players.find(x => x.id === statP) || db.players.find(x => db.history.some(h => h.players.some(q => q.id === x.id))) || db.players[0];
    let body = '';
    if (p) {
      const groups = {};
      for (const h of db.history) { const i = h.players.findIndex(q => q.id === p.id); if (i >= 0) (groups[h.title] ||= []).push({ h, i, q: h.players[i] }) }
      body = Object.entries(groups).map(([title, a]) => {
        const g = G[a[0].h.game], v = a.map(x => x.q.value).filter(x => typeof x === 'number');
        const f = x => x === null ? '–' : a[0].h.game === 'cricket' ? D.f2(x) : a[0].h.game === 'x01' ? D.f1(x) : D.f1(x).replace(',0', '');
        const vs = a.filter(x => x.h.players.length > 1), won = vs.filter(x => x.h.winners.includes(x.i)).length;
        return `<div class="card"><h3>${esc(title)}</h3><div class="nums"><div><b>${a.length}</b><span>keer gespeeld</span></div><div><b>${vs.length ? won + '/' + vs.length : '–'}</b><span>gewonnen van anderen</span></div><div><b>${v.length ? f(g.low ? Math.min(...v) : Math.max(...v)) : '–'}</b><span>beste ${g.unit}</span></div><div><b>${f(mean(v.slice(0, 10)))}</b><span>${v.length > 10 ? 'laatste 10, daarvoor ' + f(mean(v.slice(10))) : 'gemiddeld over alles'}</span></div></div></div>`;
      }).join('') || `<p class="soft">Nog geen gespeelde spellen voor ${esc(p.name)}. Zodra je een spel afmaakt, staan de cijfers hier.</p>`;
    }
    return `<div class="narrow"><div class="top"><h1 style="font-size:40px">Statistiek</h1></div>
      <div class="chips" style="margin-bottom:16px">${db.players.map(x => `<button data-a="statp" data-v="${esc(x.id)}" aria-pressed="${p && x.id === p.id}">${esc(x.name)}</button>`).join('')}</div>${body}
      ${db.history.length ? `<h2>Laatste uitslagen</h2><ul class="log">${db.history.slice(0, 20).map(logItem).join('')}</ul>` : ''}</div>${nav('cijfers')}`;
  }

  function people() {
    return `<div class="narrow"><div class="top"><h1 style="font-size:40px">Spelers</h1></div>
      ${db.players.map(p => `<form class="row" data-f="rename" data-id="${esc(p.id)}" style="margin-bottom:10px"><input class="grow" type="text" id="n-${esc(p.id)}" maxlength="18" value="${esc(p.name)}" aria-label="Naam van ${esc(p.name)}" autocomplete="off"><button type="button" data-a="del" data-v="${esc(p.id)}">${del === p.id ? 'Zeker weten?' : 'Verwijder'}</button></form>`).join('')}
      <form class="row" data-f="add"><input class="grow" type="text" id="newname" maxlength="18" placeholder="Nieuwe speler" aria-label="Naam nieuwe speler" autocomplete="off"><button class="sisal">Toevoegen</button></form>
      <h2>Instellingen</h2>
      <label class="toggle"><span>Scores hardop voorlezen</span><input type="checkbox" id="speak" ${db.speak ? 'checked' : ''}></label>
      ${inFrame ? '' : `<h2>Reservekopie</h2><p class="soft">Alles staat alleen op dit toestel. Bewaar af en toe een kopie, bijvoorbeeld voor een nieuwe telefoon. Terugzetten vervangt wat er nu in de app staat.</p>
      <div class="row"><button data-a="export">Kopie bewaren</button><button data-a="import">Kopie terugzetten</button><input type="file" id="file" accept=".json,application/json" hidden></div>`}
      ${statMsg ? `<p class="warn">${esc(statMsg)}</p>` : ''}</div>${nav('spelers')}`;
  }

  // ---------- Tekenen ----------
  let prev = '';
  function render() {
    let v = view(), html, playing = false;
    const f = document.activeElement, fk = f && app.contains(f) && f.dataset.a ? `[data-a="${f.dataset.a}"]` + ['v', 'n', 'm', 'k'].map(k => f.dataset[k] !== undefined ? `[data-${k}="${CSS.escape(f.dataset[k])}"]` : '').join('') : '';
    if (v === 'spel' && !S) v = 'spelen';
    if (v === 'spel') { playing = !S.over; html = playing ? playView() : resultView() }
    else if (v.startsWith('start-') && G[v.slice(6)]) { const k = v.slice(6); if (!setup || setup.game !== k) setup = { game: k, ...Object.fromEntries(Object.entries(G[k].opts).map(([n, [d, vals]]) => [n, vals.includes(db.opts[k]?.[n]) ? db.opts[k][n] : d])) }; html = setupView(k) }
    else html = v === 'cijfers' ? numbers() : v === 'spelers' ? people() : home();
    document.body.classList.toggle('playing', playing);
    app.innerHTML = html;
    if (fk) app.querySelector(fk)?.focus({ preventScroll: true });
    if (v + playing !== prev) { scrollTo(0, 0); prev = v + playing }
    if (playing) app.querySelector('.many .on')?.scrollIntoView({ block: 'nearest' });
    awake(playing);
  }

  // Scherm aan houden tijdens het spel
  let lock = null, wanted = false;
  async function awake(on) {
    wanted = on;
    try {
      if (on && !lock && navigator.wakeLock && document.visibilityState === 'visible') { lock = 'bezig'; const l = await navigator.wakeLock.request('screen'); lock = l; l.addEventListener('release', () => { if (lock === l) lock = null }); if (!wanted) l.release() }
      else if (!on && lock && lock.release) { lock.release(); lock = null }
    } catch { lock = null }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') awake(wanted) });

  function speak(t) { if (!db.speak || !self.speechSynthesis) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'nl-NL'; speechSynthesis.speak(u) }

  // ---------- Spelen ----------
  function begin(cfg) { db.current = { cfg, events: [], id: uid() }; S = D.create(cfg); mult = 1; entry = err = ''; ask = null; save(); go('spel') }
  function throwIt(e) {
    db.current.events.push(e); D.step(S, e); mult = 1; entry = err = ''; ask = null;
    if (navigator.vibrate) navigator.vibrate(S.ended ? 30 : 10);
    if (S.over) {
      const g = G[S.cfg.game];
      db.history.unshift({ id: db.current.id, at: Date.now(), game: S.cfg.game, title: g.title(S.cfg), winners: S.winners, players: S.p.map((p, i) => ({ ...S.cfg.players[i], value: g.value(p), show: g.show(p), darts: p.darts })) });
      if (db.history.length > 1000) db.history.length = 1000;
    }
    save();
    if (S.ended) {
      const t = S.over ? (S.np > 1 && S.winners.length === 1 ? nameOf(S.cfg.players[S.winners[0]]) + ' wint' : 'Klaar') : S.msg || (S.cfg.game === 'klok' || S.cfg.game === 'cricket' ? S.last.total + ' ' + S.last.word : String(S.last.total));
      speak(t); $('#live').textContent = t;
    }
    render();
  }
  function undo() {
    if (!db.current || !db.current.events.length) return;
    if (ask) { ask = null; return render() }
    if (S.over) db.history = db.history.filter(h => h.id !== db.current.id);
    db.current.events.pop(); S = D.replay(db.current.cfg, db.current.events); mult = 1; entry = err = ''; save(); render();
  }
  function enterTotal(v) {
    entry = '';
    const no = t => { err = t; render() };
    if (!D.validTotal(v)) return no(v + ' kan niet met 3 darts');
    if (S.cfg.game === 'x01' && v === S.p[S.cur].rest) {
      const min = D.minDarts(v, S.cfg.out === 'D');
      if (!min) return no(v + ' kun je niet uitgooien');
      ask = { v, min }; return render();
    }
    throwIt({ v, d: 3 });
  }
  const addPlayer = name => { const p = { id: uid(), name }; db.players.push(p); if (db.sel.length < MAX) db.sel.push(p.id); save() };

  const acts = {
    go: d => go(d.v), home: () => go('spelen'), undo,
    setup: d => { setup = null; go('start-' + d.v) },
    pick: d => { db.sel = db.sel.includes(d.v) ? db.sel.filter(x => x !== d.v) : [...db.sel, d.v]; save(); render() },
    shuffle: () => { for (let i = db.sel.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [db.sel[i], db.sel[j]] = [db.sel[j], db.sel[i]] } save(); render() },
    opt: d => { setup[d.k] = G[setup.game].opts[d.k][1].find(x => String(x) === d.v); render() },
    start: () => { const { game, ...o } = setup; db.opts[game] = o; begin({ game, ...o, players: db.sel.map(id => db.players.find(p => p.id === id)).filter(Boolean).map(p => ({ ...p })) }) },
    again: () => begin({ ...S.cfg, players: [...S.cfg.players.slice(1), S.cfg.players[0]] }),
    thr: d => throwIt({ n: +d.n, m: +d.m }), mult: d => { mult = mult === +d.v ? 1 : +d.v; render() },
    mode: d => { db.mode = d.v; entry = err = ''; save(); render() },
    dig: d => { err = ''; entry = String(+(entry + d.v)).slice(0, 3); render() }, bksp: () => { err = ''; entry = entry.slice(0, -1); render() },
    enter: () => enterTotal(+entry || 0), quick: d => enterTotal(+d.v), used: d => throwIt({ v: ask.v, d: +d.v }), noask: () => { ask = null; render() },
    statp: d => { statP = d.v; render() },
    del: d => { if (del !== d.v) { del = d.v; return render() } del = null; db.players = db.players.filter(p => p.id !== d.v); db.sel = db.sel.filter(x => x !== d.v); save(); render() },
    export: () => { const a = document.createElement('a'), n = new Date(), z = x => String(x).padStart(2, '0'); a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' })); a.download = `darts-${n.getFullYear()}-${z(n.getMonth() + 1)}-${z(n.getDate())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) },
    import: () => $('#file').click(),
  };
  app.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { if (b.dataset.a !== 'del') del = null; acts[b.dataset.a](b.dataset) } });
  app.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target, n = f.querySelector('input').value.trim();
    if (f.dataset.f === 'add' && n) { addPlayer(n); render() } else if (f.dataset.f === 'rename') f.querySelector('input').blur();
  });
  app.addEventListener('change', async e => {
    const t = e.target, f = t.closest('[data-f=rename]');
    if (f) { const p = db.players.find(x => x.id === f.dataset.id), n = t.value.trim(); if (p && n) p.name = n; else if (p) t.value = p.name; save() }
    if (t.id === 'speak') { db.speak = t.checked; save(); speak('Honderdtachtig') }
    if (t.id === 'file' && t.files[0]) {
      try {
        const x = JSON.parse(await t.files[0].text()); if (!sound(x)) throw 0;
        const s = x.current ? D.replay(x.current.cfg, x.current.events) : null;
        db = { ...fresh(), ...x }; if (!Array.isArray(db.sel)) db.sel = []; S = s; setup = null; save(); statMsg = 'De kopie is teruggezet.';
      } catch { statMsg = 'Dit bestand is geen kopie van deze app. Er is niets veranderd.' }
      render(); statMsg = '';
    }
  });
  document.addEventListener('keydown', e => {
    if (view() !== 'spel' || !S || S.over || ask || e.ctrlKey || e.metaKey || e.altKey || !totals()) return;
    if (/^\d$/.test(e.key)) acts.dig({ v: e.key }); else if (e.key === 'Backspace') acts.bksp(); else if (e.key === 'Enter' && entry) { e.preventDefault(); acts.enter() }
  });
  addEventListener('hashchange', () => { del = null; ask = null; render() });

  render();
  if (!inFrame) {
    navigator.storage?.persist?.().catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.log(e));
  }
})();
