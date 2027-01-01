// Spelregels, zonder scherm. Een spel = instellingen + lijst van worpen; de stand wordt daaruit nagespeeld.
// Ongedaan maken is dus: laatste worp weg en opnieuw afspelen.
// Worp: { n: 0-20 of 25, m: 1|2|3 } (n 0 = mis, 25x2 = bull). Hele beurt ineens: { v: totaal, d: aantal darts }.
const Darts = (() => {
  const pts = d => d.n * d.m;
  const label = d => !d.n ? 'Mis' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : ['', '', 'D', 'T'][d.m] + d.n;
  const sum = a => a.reduce((t, x) => t + x, 0);

  // ---------- Uitgooien ----------
  // Elke dart krijgt "kosten": zo komt de gangbare route boven (T20 en D20/D16 zijn favoriet).
  const DOUBLE = { 20: 0, 16: .1, 18: .3, 12: .4, 8: .4, 10: .5, 14: .6, 4: .6, 6: .7, 2: .8, 25: 3 };
  const all = [];
  for (let n = 1; n <= 20; n++) all.push({ n, m: 1, c: 1.2 + (20 - n) / 200 }, { n, m: 2, c: 2.6 }, { n, m: 3, c: 1.3 + (20 - n) * .12 });
  all.push({ n: 25, m: 1, c: 1.9 }, { n: 25, m: 2, c: 3 });
  const last = all.filter(d => d.m === 2).map(d => ({ n: d.n, m: 2, c: DOUBLE[d.n] ?? .95 }));
  const memo = {};
  function route(r, k, dbl) {
    if (r < 1 || k < 1 || r > 60 * k) return null;
    const key = r + '/' + k + '/' + dbl;
    if (key in memo) return memo[key];
    let best = null;
    for (const d of dbl ? last : all) if (pts(d) === r && (!best || d.c < best.c)) best = { c: d.c, darts: [d] };
    if (k > 1) for (const d of all) {
      const rest = route(r - pts(d), k - 1, dbl);
      const c = rest && d.c * (1 + k / 100) + rest.c; // eerste dart telt iets zwaarder: favoriet vak eerst
      if (rest && (!best || c < best.c - 1e-9)) best = { c, darts: [d, ...rest.darts] };
    }
    return memo[key] = best;
  }
  const checkout = (r, k = 3, dbl = true) => { const x = route(r, k, dbl); return x && x.darts.map(({ n, m }) => ({ n, m })) };
  const minDarts = (r, dbl = true) => [1, 2, 3].find(k => route(r, k, dbl)) || 0;
  const IMPOSSIBLE = [163, 166, 169, 172, 173, 175, 176, 178, 179];
  const validTotal = v => Number.isInteger(v) && v >= 0 && v <= 180 && !IMPOSSIBLE.includes(v);

  // ---------- Gedeeld ----------
  function closeVisit(s, total, extra) { s.last = { p: s.cur, darts: s.visit, total, ...extra }; s.visit = []; s.ended = true }
  function pass(s) {
    for (let i = 0; i < s.np; i++) {
      s.cur = (s.cur + 1) % s.np;
      if (s.cur === s.starter) s.round++;
      if (!s.p[s.cur].out) return;
    }
  }
  function finish(s, winners) { s.over = true; s.winners = winners }
  function finishHigh(s, key) { const k = s.p.map(key), m = Math.max(...k); finish(s, k.flatMap((x, i) => x === m ? [i] : [])) }

  const CRICKET = [20, 19, 18, 17, 16, 15, 25];
  const HALVE = [15, 16, 'D', 17, 18, 'T', 19, 20, 25];
  const f1 = x => x.toFixed(1).replace('.', ',');
  const f2 = x => x.toFixed(2).replace('.', ',');
  const avg = p => p.darts ? p.points / p.darts * 3 : 0;
  const mpr = p => p.darts ? p.marks / p.darts * 3 : 0;

  const G = {
    x01: {
      name: '501', totals: true,
      opts: { start: [501, [301, 501, 701]], out: ['D', ['D', 'S']], legs: [1, [1, 2, 3, 5, 7]] },
      title: c => String(c.start) + (c.out === 'S' ? ' zonder dubbel' : ''),
      player: c => ({ rest: c.start, legs: 0, points: 0, darts: 0, high: 0, c100: 0, c140: 0, c180: 0, n9p: 0, n9d: 0, v: 0, hiOut: 0, dTry: 0, dHit: 0, best: 0, legDarts: 0 }),
      play(s, e) {
        const p = s.p[s.cur], dbl = s.cfg.out === 'D', turn = 'v' in e;
        if (!s.visit.length) s.from = p.rest;
        if (!turn) {
          const r = p.rest;
          if (dbl && ((r <= 40 && r % 2 === 0) || (r === 50 && (s.visit.length === 2 || pts(e) === 50)))) { p.dTry++; if (e.m === 2 && pts(e) === r) p.dHit++ }
          s.visit.push(e);
        }
        const rest = p.rest - (turn ? e.v : pts(e)), used = turn ? e.d : s.visit.length;
        const won = rest === 0 && (!dbl || turn || e.m === 2), bust = !won && (rest < 0 || rest === 0 || (dbl && rest === 1));
        p.rest = bust ? s.from : rest;
        if (!(won || bust || turn || used === 3)) return;
        const got = bust ? 0 : s.from - p.rest;
        p.points += got; p.darts += used; p.legDarts += used; p.high = Math.max(p.high, got);
        if (got === 180) p.c180++; else if (got >= 140) p.c140++; else if (got >= 100) p.c100++;
        if (p.v++ < 3) { p.n9p += got; p.n9d += used }
        closeVisit(s, got, { bust });
        if (bust) s.msg = 'Dood! Terug naar ' + s.from;
        else if (got === 180) s.msg = '180!';
        if (!won) return pass(s);
        p.legs++; p.hiOut = Math.max(p.hiOut, got); if (!p.best || p.legDarts < p.best) p.best = p.legDarts;
        if (p.legs === s.cfg.legs) return finish(s, [s.cur]);
        s.msg = 'Leg voor ' + s.cfg.players[s.cur].name;
        for (const q of s.p) { q.rest = s.cfg.start; q.v = 0; q.legDarts = 0 }
        s.leg++; s.round = 1; s.starter = s.cur = (s.starter + 1) % s.np;
      },
      value: avg, show: p => f1(avg(p)), unit: 'gemiddelde',
      stats: (p, c) => [['Legs', p.legs], ['Gemiddelde per 3 darts', f1(avg(p))], ['Eerste 9 darts', f1(p.n9d ? p.n9p / p.n9d * 3 : 0)], ['Hoogste beurt', p.high], ['180 / 140+ / 100+', `${p.c180} / ${p.c140} / ${p.c100}`], ['Hoogste uitgooi', p.hiOut || '–'], ['Snelste leg', p.best ? p.best + ' darts' : '–'], ...(c.out === 'D' ? [['Dubbels raak', p.dTry ? `${p.dHit} van ${p.dTry}` : '–']] : [])],
    },

    cricket: {
      name: 'Cricket', opts: { pts: ['J', ['J', 'N']] }, title: c => 'Cricket' + (c.pts === 'N' ? ' zonder punten' : ''),
      player: () => ({ score: 0, hit: Object.fromEntries(CRICKET.map(n => [n, 0])), marks: 0, darts: 0 }),
      play(s, e) {
        const p = s.p[s.cur], others = s.p.filter(q => q !== p);
        s.visit.push(e); p.darts++; s.vm = (s.visit.length === 1 ? 0 : s.vm);
        if (e.n in p.hit) for (let i = 0; i < e.m; i++) {
          if (p.hit[e.n] < 3) p.hit[e.n]++;
          else if (s.cfg.pts === 'J' && others.some(q => q.hit[e.n] < 3)) p.score += e.n;
          else continue;
          p.marks++; s.vm++;
        }
        const done = CRICKET.every(n => p.hit[n] === 3) && others.every(q => p.score >= q.score);
        if (done || s.visit.length === 3) closeVisit(s, s.vm, { word: 'treffers' });
        if (done) finish(s, [s.cur]); else if (s.ended) pass(s);
      },
      value: mpr, show: p => f2(mpr(p)), unit: 'treffers per beurt',
      stats: (p, c) => [...(c.pts === 'J' ? [['Punten', p.score]] : []), ['Treffers per beurt', f2(mpr(p))], ['Nummers dicht', CRICKET.filter(n => p.hit[n] === 3).length + ' van 7'], ['Darts', p.darts]],
    },

    klok: {
      name: 'Rondje rond de klok', opts: { seg: ['A', ['A', 'D', 'T']] }, title: c => 'Rondje klok' + { A: '', D: ' dubbels', T: ' triples' }[c.seg],
      player: () => ({ at: 0, darts: 0 }),
      target: s => { const i = s.p[s.cur].at, seg = s.cfg.seg; return i >= 20 ? { n: 25, m: seg === 'D' ? 2 : 1 } : { n: i + 1, m: { A: 1, D: 2, T: 3 }[seg] } },
      pad: () => 'hit',
      play(s, e) {
        const p = s.p[s.cur]; s.visit.push(e); p.darts++; if (e.n) p.at++;
        if (p.at === 21) { closeVisit(s, s.visit.filter(d => d.n).length, { word: 'raak' }); return finish(s, [s.cur]) }
        if (s.visit.length === 3) { closeVisit(s, s.visit.filter(d => d.n).length, { word: 'raak' }); pass(s) }
      },
      value: p => p.at === 21 ? p.darts : null, low: true, show: p => String(p.darts), unit: 'darts',
      stats: p => [['Nummers gehaald', p.at + ' van 21'], ['Darts', p.darts], ['Trefkans', Math.round(p.darts ? p.at / p.darts * 100 : 0) + '%']],
    },

    shanghai: {
      name: 'Shanghai', opts: { rounds: [7, [7, 20]] }, title: c => 'Shanghai 1 t/m ' + c.rounds,
      player: () => ({ score: 0, hits: 0, darts: 0, high: 0 }),
      target: s => ({ n: s.round, m: 1 }), pad: () => 'sdt', rounds: c => c.rounds,
      play(s, e) {
        const p = s.p[s.cur]; s.visit.push(e); p.darts++; p.score += pts(e); if (e.n) p.hits++;
        if (s.visit.length < 3) return;
        const t = sum(s.visit.map(pts)), sh = [1, 2, 3].every(m => s.visit.some(d => d.n && d.m === m));
        p.high = Math.max(p.high, t); closeVisit(s, t);
        if (sh) { p.shanghai = true; return finish(s, [s.cur]) }
        pass(s); if (s.round > s.cfg.rounds) finishHigh(s, q => q.score);
      },
      value: p => p.score, show: p => String(p.score), unit: 'punten',
      stats: p => [['Punten', p.score], ['Beste beurt', p.high], ['Darts raak', `${p.hits} van ${p.darts}`], ['Shanghai', p.shanghai ? 'Ja!' : 'Nee']],
    },

    halveren: {
      name: 'Halveren', opts: {}, title: () => 'Halveren',
      player: () => ({ score: 40, halved: 0, hits: 0, darts: 0 }),
      target: s => { const t = HALVE[s.round - 1]; return t === 'D' ? { any: 2 } : t === 'T' ? { any: 3 } : { n: t, m: 1 } },
      pad: s => { const t = HALVE[s.round - 1]; return t === 'D' || t === 'T' ? 'full' : t === 25 ? 'bull' : 'sdt' }, rounds: () => HALVE.length,
      play(s, e) {
        const p = s.p[s.cur]; s.visit.push(e); p.darts++; if (e.n) p.hits++;
        if (s.visit.length < 3) return;
        const t = sum(s.visit.map(pts));
        if (t) p.score += t; else { p.score = Math.ceil(p.score / 2); p.halved++; s.msg = 'Gehalveerd naar ' + p.score }
        closeVisit(s, t); pass(s); if (s.round > HALVE.length) finishHigh(s, q => q.score);
      },
      value: p => p.score, show: p => String(p.score), unit: 'punten',
      stats: p => [['Punten', p.score], ['Keer gehalveerd', p.halved], ['Darts raak', `${p.hits} van ${p.darts}`]],
    },

    bobs: {
      name: "Bob's 27", opts: {}, title: () => "Bob's 27",
      player: () => ({ score: 27, hits: 0, darts: 0, out: 0 }),
      target: s => ({ n: s.round > 20 ? 25 : s.round, m: 2 }), pad: () => 'hit', rounds: () => 21,
      play(s, e) {
        const p = s.p[s.cur], v = (s.round > 20 ? 25 : s.round) * 2;
        s.visit.push(e); p.darts++; if (e.n) { p.hits++; p.score += v }
        if (s.visit.length < 3) return;
        const h = s.visit.filter(d => d.n).length;
        if (!h) p.score -= v;
        closeVisit(s, h ? h * v : -v);
        if (p.score <= 0) { p.out = s.round; s.msg = s.cfg.players[s.cur].name + ' ligt eruit' }
        const end = () => finishHigh(s, q => q.out ? q.out - 1000 : q.score);
        if (s.p.every(q => q.out)) return end();
        pass(s); if (s.round > 21) end();
      },
      value: p => p.out ? 0 : p.score, show: p => p.out ? 'Uit' : String(p.score), unit: 'punten',
      stats: p => [['Punten', p.score], ['Gekomen tot', p.out ? (p.out > 20 ? 'Bull' : 'D' + p.out) : 'het einde'], ['Dubbels raak', `${p.hits} van ${p.darts}`]],
    },

    uitgooi: {
      name: 'Uitgooitraining', opts: { rounds: [10, [5, 10, 20]] }, title: c => 'Uitgooitraining ' + c.rounds + 'x',
      player: () => ({ level: 60, rest: 60, used: 0, ok: 0, tries: 0, hiOut: 0, darts: 0 }), rounds: c => c.rounds,
      play(s, e) {
        const p = s.p[s.cur];
        if (!s.visit.length) s.from = p.rest;
        s.visit.push(e); p.used++; p.darts++;
        const rest = p.rest - pts(e), won = rest === 0 && e.m === 2, bust = !won && rest < 2;
        p.rest = bust ? s.from : rest;
        if (bust) { p.used = Math.ceil(p.used / 3) * 3; s.msg = 'Dood! Terug naar ' + s.from }
        if (won || bust || s.visit.length === 3) closeVisit(s, bust ? 0 : s.from - p.rest, { bust });
        if (!won && p.used < 9) return;
        p.tries++;
        if (won) { p.ok++; p.hiOut = Math.max(p.hiOut, p.level); s.msg = p.level + ' uitgegooid!'; p.level = Math.min(170, p.level + 10) }
        else { s.msg = p.level + ' niet gehaald'; p.level = Math.max(2, p.level - 5) }
        p.rest = p.level; p.used = 0;
        pass(s); if (s.round > s.cfg.rounds) finishHigh(s, q => q.level);
      },
      value: p => p.level, show: p => String(p.level), unit: 'eindniveau',
      stats: p => [['Eindniveau', p.level], ['Uitgegooid', `${p.ok} van ${p.tries}`], ['Hoogste uitgooi', p.hiOut || '–'], ['Darts', p.darts]],
    },

    hoog: {
      name: 'Hoogste score', totals: true, opts: { rounds: [10, [5, 10, 20]] }, title: c => 'Hoogste score ' + c.rounds + ' beurten',
      player: () => ({ score: 0, high: 0, darts: 0, points: 0, c100: 0 }), rounds: c => c.rounds,
      play(s, e) {
        const p = s.p[s.cur], turn = 'v' in e;
        if (!turn) s.visit.push(e);
        const v = turn ? e.v : pts(e); p.score += v; p.points += v; p.darts += turn ? 3 : 1;
        if (!turn && s.visit.length < 3) return;
        const t = turn ? v : sum(s.visit.map(pts));
        p.high = Math.max(p.high, t); if (t >= 100) p.c100++; if (t === 180) s.msg = '180!';
        closeVisit(s, t); pass(s); if (s.round > s.cfg.rounds) finishHigh(s, q => q.score);
      },
      value: p => p.score, show: p => String(p.score), unit: 'punten',
      stats: p => [['Punten', p.score], ['Gemiddelde per 3 darts', f1(avg(p))], ['Hoogste beurt', p.high], ['Beurten van 100+', p.c100]],
    },
  };

  function create(cfg) {
    const np = cfg.players.length;
    return { cfg, np, cur: 0, starter: 0, round: 1, leg: 1, visit: [], last: null, msg: '', over: false, winners: [], p: cfg.players.map(() => G[cfg.game].player(cfg)) };
  }
  function step(s, e) { if (s.over) return s; s.msg = ''; s.ended = false; G[s.cfg.game].play(s, e); return s }
  const replay = (cfg, events) => events.reduce(step, create(cfg));

  return { G, CRICKET, HALVE, create, step, replay, checkout, minDarts, validTotal, pts, label, avg, mpr, f1, f2, sum };
})();
if (typeof module !== 'undefined') module.exports = Darts;
