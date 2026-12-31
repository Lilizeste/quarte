{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const app = $('#app');

/* ---------- Données : clé -> {v, t}. La valeur la plus récente gagne, ce qui permet de fusionner deux appareils. ---------- */
const KEY = 'guitalele-v1'; let S = {};
try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
let cloud = null, cloudReady = false, saveT, writing = false, dirty = false;
const get = (k, d) => S[k] && S[k].v !== null ? S[k].v : d;
const local = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
function put(k, v) { S[k] = { v, t: Date.now() }; local(); dirty = true; clearTimeout(saveT); saveT = setTimeout(push, 800); }
function merge(o) { let ch = false; for (const k in o) if (o[k] && typeof o[k].t === 'number' && (!S[k] || o[k].t > S[k].t)) { S[k] = o[k]; ch = true; } if (ch) local(); return ch; }
const prefix = p => Object.keys(S).filter(k => k.startsWith(p) && S[k].v !== null).sort().map(k => ({ k, ...S[k].v }));
async function push() {
  if (!cloudReady || writing || !dirty) return;
  writing = true; dirty = false;
  try { await cloud.set({ json: JSON.stringify(S) }); } catch { dirty = true; }
  writing = false; if (dirty) { clearTimeout(saveT); saveT = setTimeout(push, 8000); }
}
(async () => {
  try {
    if (!window.claude?.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    cloud = db.doc('data/users/' + id + '/suivi');
    let first = true;
    cloud.onSnapshot(sn => {
      if (first && sn.metadata?.fromCache) return; // on attend la vraie réponse avant d'écrire
      let ch = false; if (sn.exists) try { ch = merge(JSON.parse(sn.data().json)); } catch {}
      if (first) { first = false; cloudReady = true; dirty = Object.keys(S).length > 0; push(); }
      if (ch && !busy()) render();
    }, () => {});
  } catch {}
})();

/* ---------- Réglages et progression ---------- */
const step = () => Math.min(25, get('step', 0)), dur = () => get('dur', 15);
const shift = () => get('tuning', 'A') === 'A' ? 5 : 0;
const known = () => knownAt(step());
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sessions = w => prefix('sess:').filter(x => w === undefined || x.w === w);
const best = (a, b) => Math.max(0, ...prefix('chg:').filter(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)).map(x => x.n));
const songOf = id => SONGS.find(s => s.id === id) || prefix('song:').map(x => ({ ...x, id: x.k, own: 1 })).find(s => s.id === id);
const barsOf = s => s.own ? parseGrid(s.g, s.m, s.sh || 0).bars : songBars(s);
const ownSongs = () => prefix('song:').map(x => ({ ...x, id: x.k, own: 1 }));

/* ---------- Son : synthèse additive, juste au centième près ---------- */
let ac, master; const cache = {};
function audio() {
  if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createDynamicsCompressor(); master.connect(ac.destination); }
  if (ac.state !== 'running') ac.resume(); return ac;
}
function tone(m) {
  if (cache[m]) return cache[m];
  const sr = ac.sampleRate, L = Math.floor(sr * 2.4), b = ac.createBuffer(1, L, sr), d = b.getChannelData(0), f = 440 * 2 ** ((m - 69) / 12);
  for (let h = 1; h <= 8 && f * h < sr / 2.2; h++) {
    const w = 2 * Math.PI * f * h / sr, amp = Math.abs(Math.sin(h * 0.62)) / h ** 1.15, k = Math.exp(-(1.5 + h * 0.75) / sr);
    // oscillateur récursif amorti : bien plus rapide qu'un sinus par échantillon
    const c = 2 * k * Math.cos(w), k2 = k * k; let y0 = 0, y1 = amp * k * Math.sin(w); d[1] += y1;
    for (let i = 2; i < L; i++) { const y = c * y1 - k2 * y0; d[i] += y; y0 = y1; y1 = y; }
  }
  for (let i = 0; i < 60; i++) d[i] *= i / 60; for (let i = 0; i < 2000; i++) d[L - 1 - i] *= i / 2000;
  return cache[m] = b;
}
const warm = ns => ns.forEach(n => shapeMidi(shapeFor(n)).forEach(m => m !== null && tone(m + shift())));
let live = [];
function pluck(m, at, g = .3, len) {
  const s = ac.createBufferSource(), v = ac.createGain(); s.buffer = tone(m); v.gain.value = g; s.connect(v).connect(master);
  s.start(at);
  if (len) { v.gain.setValueAtTime(g, at + len); v.gain.linearRampToValueAtTime(0, at + len + .06); s.stop(at + len + .1); }
  live.push(s); s.onended = () => live = live.filter(x => x !== s);
}
function click(at, hi) { const o = ac.createOscillator(), v = ac.createGain(); o.frequency.value = hi ? 1600 : 1050; v.gain.setValueAtTime(.22, at); v.gain.exponentialRampToValueAtTime(.001, at + .05); o.connect(v).connect(master); o.start(at); o.stop(at + .06); live.push(o); }
const silence = () => { live.forEach(s => { try { s.stop(); } catch {} }); live = []; };
function hit(name, sym, at, len) {
  const mi = shapeMidi(shapeFor(name)).map((m, i) => m === null ? null : { m: m + shift(), i }), on = mi.filter(Boolean);
  if (sym === 'D') on.forEach((x, j) => pluck(x.m, at + j * .014, .2, len));
  else if (sym === 'U') on.slice(-3).reverse().forEach((x, j) => pluck(x.m, at + j * .012, .15, len));
  else if (sym === 'B') pluck(on[0].m, at, .32, len);
  else { const x = mi[6 - +sym]; if (x) pluck(x.m, at, .27, len); }
}
const strum = n => { audio(); silence(); hit(n, 'D', ac.currentTime + .03); };
const slow = n => { audio(); silence(); shapeMidi(shapeFor(n)).filter(m => m !== null).forEach((m, i) => pluck(m + shift(), ac.currentTime + .05 + i * .55, .32)); };

/* ---------- Dessins ---------- */
function neck(name) {
  const s = shapeFor(name), left = get('left', false), fs = s.f.filter(f => f > 0), base = Math.max(...fs) > 5 ? Math.min(...fs) : 1;
  const W = 200, x0 = 30, dx = 28, y0 = 40, dy = 46, rows = 5, xs = i => x0 + dx * (left ? 5 - i : i); let o = '';
  for (let r = 0; r <= rows; r++) o += `<path d="M22 ${y0 + r * dy}H178" stroke="#d9c7a5" stroke-width="${r || base > 1 ? 3 : 9}"/>`;
  if (base === 1) for (const r of [3, 5]) if (r <= rows) o += `<circle cx="100" cy="${y0 + (r - .5) * dy}" r="5" fill="#f3e6cf" opacity=".5"/>`;
  s.f.forEach((f, i) => {
    o += `<path d="M${xs(i)} ${y0 - 4}V${y0 + rows * dy + 6}" stroke="#fff3dd" stroke-width="${3.6 - i * .4}" opacity="${f === null ? .3 : 1}"/>`;
    if (f === null) o += `<path d="M${xs(i) - 6} 12l12 12m0-12l-12 12" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`;
    else if (f === 0) o += `<circle cx="${xs(i)}" cy="18" r="7" fill="none" stroke="currentColor" stroke-width="3"/>`;
    else o += `<circle cx="${xs(i)}" cy="${y0 + (f - base + .55) * dy}" r="13.5" fill="#f2b33d"/><text x="${xs(i)}" y="${y0 + (f - base + .55) * dy + 6}" text-anchor="middle" font-size="18" font-weight="700" fill="#26120f">${s.d[i]}</text>`;
  });
  if (base > 1) o += `<text x="2" y="${y0 + 30}" font-size="15" fill="currentColor">${base}</text>`;
  return `<svg viewBox="0 0 ${W} 280" role="img" aria-label="Doigté de ${chordFr(name)}"><rect x="22" y="${y0 - 4}" width="156" height="${rows * dy + 10}" rx="4" fill="var(--neck)"/>${o}</svg>`;
}
function piano(name) {
  const set = [...new Set(shapeMidi(shapeFor(name)).filter(m => m !== null).map(m => (m + shift()) % 12))], wh = [0, 2, 4, 5, 7, 9, 11]; let o = '';
  wh.forEach((p, i) => o += `<rect x="${i * 30 + 1}" y="1" width="28" height="88" rx="4" fill="${set.includes(p) ? '#f2b33d' : '#fff'}" stroke="#8a6f66"/>` + (set.includes(p) ? `<text x="${i * 30 + 15}" y="80" text-anchor="middle" font-size="12" font-weight="600" fill="#26120f">${midiFr(p)}</text>` : ''));
  [[1, 0], [3, 1], [6, 3], [8, 4], [10, 5]].forEach(([p, i]) => o += `<rect x="${i * 30 + 21}" y="1" width="18" height="54" rx="3" fill="${set.includes(p) ? '#c4153f' : '#26120f'}"/>`);
  return `<svg viewBox="0 0 211 90" style="max-width:260px;width:100%" role="img" aria-label="Notes entendues : ${set.map(midiFr).join(', ')}">${o}</svg>`;
}
const real = n => { const c = parseChord(n); return chordFr(transpose(c, shift()).name); };
const nm = n => `<div class="nm">${esc(n)}</div><small>${chordFr(n)}</small>`;

/* ---------- Micro ---------- */
const NOMIC = 'Le micro n’est pas accessible ici. Dans l’appli Claude il est bloqué : ouvre le lien dans Chrome et autorise le micro.';
async function openMic(size) {
  audio();
  if (!navigator.mediaDevices?.getUserMedia) throw Error('micro');
  const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const an = ac.createAnalyser(); an.fftSize = size; ac.createMediaStreamSource(st).connect(an); const buf = new Float32Array(size);
  return { read() { an.getFloatTimeDomainData(buf); return buf; }, stop() { st.getTracks().forEach(t => t.stop()); } };
}
// Vérifie un accord corde par corde : la note attendue doit être tenue trois lectures de suite
let stopCheck = () => {};
async function check(name, el) {
  stopCheck(); stopTuner(); silence(); const want = shapeMidi(shapeFor(name)).map((m, i) => ({ m: m === null ? null : m + shift(), i })).filter(x => x.m !== null), res = []; let mic, iv, k = 0, ok = 0, bad = 0;
  const off = () => { clearInterval(iv); mic?.stop(); mic = null; }; let dead = false; stopCheck = () => { dead = true; off(); };
  el.innerHTML = '<p>Ouverture du micro…</p>';
  try { mic = await openMic(4096); } catch { el.innerHTML = `<p>${NOMIC}</p>`; return; }
  if (dead || !el.isConnected) return mic.stop();
  const end = () => { off(); const n = res.filter(Boolean).length; el.innerHTML = `<div class="note"><b>${n} corde${n > 1 ? 's' : ''} sur ${want.length} ${n > 1 ? 'sonnent' : 'sonne'} juste.</b><p>${n === want.length ? 'Accord propre. Lève la main, repose-la, et recommence une fois.' : 'À reprendre : corde ' + want.filter((_, j) => !res[j]).map(x => 6 - x.i).join(', ') + '. Rapproche le doigt de la frette et arrondis la phalange.'}</p></div>`; };
  const draw = t => { const x = want[k]; el.innerHTML = `<div class="note"><div class="strs">${want.map((y, j) => `<i class="${j < k ? res[j] ? 'ok' : 'ko' : j === k ? 'on' : ''}">${6 - y.i}</i>`).join('')}</div><b>Garde l’accord posé et joue seulement la corde ${6 - x.i}.</b><p class="ht" aria-live="polite">${t || 'J’écoute.'}</p><button class="sk">Elle ne sonne pas, passer</button></div>`; $('.sk', el).onclick = () => next(false); };
  const next = v => { res[k++] = v; ok = bad = 0; k >= want.length ? end() : draw(); };
  draw();
  iv = setInterval(() => {
    const p = yin(mic.read(), ac.sampleRate); if (!p) return; const m = 69 + 12 * Math.log2(p.f / 440), d = m - want[k].m;
    if (Math.abs(d) < .45) { bad = 0; if (++ok >= 3) next(true); } else { ok = 0; const prev = k && Math.abs(m - want[k - 1].m) < .45; if (!prev && ++bad === 6) $('.ht', el).textContent = `J’entends ${midiFr(Math.round(m))}, j’attends ${midiFr(want[k].m)}. Vérifie la corde et la case.`; }
  }, 80);
}

/* ---------- Accordeur ---------- */
let stopTuner = () => {};
function tuner(el) {
  const T = OPEN_GUITAR.map(m => m + shift()); let sel = null, stream, wait, raf, okc = 0, hist = [], done = new Set();
  el.innerHTML = `<div class="strings">${T.map((m, i) => `<button data-i="${i}" aria-label="Corde ${6 - i}, ${midiFr(m)}">${midiFr(m)}<small>corde ${6 - i}</small></button>`).join('')}</div>
  <div class="gauge" aria-hidden="true"><i></i></div><p class="msg" aria-live="polite">Touche une corde pour entendre sa note, puis accorde à l’oreille ou avec le micro.</p>
  <button class="mic wide">Écouter avec le micro</button>`;
  const msg = $('.msg', el), nd = $('.gauge i', el), mic = $('.mic', el), bs = $$('.strings button', el);
  const paint = () => bs.forEach((b, i) => { b.classList.toggle('on', i === sel); b.classList.toggle('ok', done.has(i) && i !== sel); });
  bs.forEach((b, i) => b.onclick = () => { sel = stream && sel === i ? null : i; paint(); okc = 0; hist = []; audio(); silence(); if (!stream) { for (let z = 0; z < 6; z++) pluck(T[i], ac.currentTime + .02 + z * 2.3, .5); msg.textContent = `${midiFr(T[i])}, corde ${6 - i}. Tourne la mécanique jusqu’à entendre exactement la même note.`; } else msg.textContent = sel === null ? 'Détection automatique : joue une corde à vide.' : `Joue la corde ${6 - i} à vide.`; });
  const stop = () => { cancelAnimationFrame(raf); stream?.stop(); stream = null; mic.textContent = 'Écouter avec le micro'; mic.classList.remove('on'); };
  mic.onclick = async () => {
    if (stream) { stop(); msg.textContent = 'Micro coupé.'; return; }
    if (wait) return; audio(); silence(); wait = true;
    try { stream = await openMic(4096); } catch { msg.textContent = NOMIC + ' Sinon, touche une corde ci-dessus et accorde à l’oreille.'; return; } finally { wait = false; }
    if (!el.isConnected) return stop();
    mic.textContent = 'Micro ouvert, toucher pour couper'; mic.classList.add('on'); msg.textContent = 'Joue une corde à vide, une seule à la fois.';
    let last = 0;
    const loop = t => {
      if (!stream) return; raf = requestAnimationFrame(loop); if (t - last < 70) return; last = t;
      const r = yin(stream.read(), ac.sampleRate); if (!r) return;
      hist.push(69 + 12 * Math.log2(r.f / 440)); if (hist.length > 5) hist.shift(); if (hist.length < 3) return;
      const m = [...hist].sort((a, b) => a - b)[hist.length >> 1];
      const i = sel ?? T.reduce((a, x, j) => Math.abs(x - m) < Math.abs(T[a] - m) ? j : a, 0), c = (m - T[i]) * 100;
      nd.style.left = 50 + Math.max(-48, Math.min(48, c)) + '%';
      bs.forEach((b, j) => b.classList.toggle('on', j === i));
      const who = `Corde ${6 - i}, ${midiFr(T[i])}. `;
      if (Math.abs(c) <= 5) { if (++okc > 5) { done.add(i); bs[i].classList.add('ok'); bs[i].classList.remove('on'); } msg.textContent = who + 'Juste.' + (done.size === 6 ? ' Tout est accordé.' : ''); }
      else { okc = 0; msg.textContent = who + (Math.abs(c) > 300 ? 'Très loin de la note : vérifie que c’est la bonne corde, et tourne doucement.' : c < 0 ? `Trop grave${c < -50 ? ' (loin)' : ''} : tends la corde.` : `Trop aigu${c > 50 ? ' (loin)' : ''} : détends la corde.`); }
    }; raf = requestAnimationFrame(loop);
  };
  stopTuner = stop;
}

/* ---------- Lecteur : grille, rythme, mélodie ---------- */
let stopPlay = () => {}, playing = false;
const SYM = { D: '↓', U: '↑', B: 'P', 1: 'A', 2: 'M', 3: 'I', '.': '' };
const patHtml = p => `<div class="pat">${[...p.p].map((c, i) => `<span class="${i % 2 ? '' : 'q'}">${SYM[c]}</span>`).join('')}</div>`;
function player(el, { id, bars, m, bpm, pat, mel, rhythm }) {
  const key = 'bpm:' + id; let tempo = get(key, Math.round(bpm * get('tempo', 1))); tempo = Math.max(30, Math.min(160, tempo));
  const pats = Object.entries(PATTERNS).filter(([, p]) => p.m === m); let pk = pats.some(([k]) => k === pat) ? pat : m === 3 ? 'valse1' : m === 2 ? 'pas1' : 'noire';
  const hasMel = bars.some(b => b.mel.length), opt = { click: true, mel: hasMel, guit: !hasMel };
  const flat = bars.flatMap((b, bi) => { let t = 0; return b.cells.map(c => { const r = { bi, t, n: c.n, c: c.c }; t += c.n; return r; }); });
  const firstC = flat.find(x => x.c)?.c;
  el.innerHTML = `<div class="now"><div class="cur"></div><div class="nxt"></div></div><div class="pt">${patHtml(PATTERNS[pk])}</div>
  <button class="pri wide go">Jouer</button>
  <div class="bars${bars[0].ph ? ' c3' : ''}">${bars.map((b, i) => `<button class="bar" aria-label="Boucler la mesure ${i + 1}"><b>${b.cells.map(c => `<span>${esc(c.c || '…')}</span>`).join('')}</b>${b.ph ? `<span lang="ru">${esc(b.ly)}</span><i>${esc(b.ph)}</i>` : esc(b.ly)}</button>`).join('')}</div>
  <p class="s lp">Un passage résiste ? Touche sa mesure : elle tournera en boucle avec la suivante.</p>
  <label for="tp">Tempo : <span class="tv">${tempo}</span> temps par minute</label><input type="range" id="tp" min="30" max="160" value="${tempo}">
  ${rhythm ? '' : `<label for="rp">Rythme</label><select id="rp">${pats.map(([k, p]) => `<option value="${k}" ${k === pk ? 'selected' : ''}>${p.n}</option>`).join('')}</select>`}
  <div class="row" style="margin:8px 0"><label class="chk"><input type="checkbox" id="oc" checked>Métronome</label>${hasMel ? `<label class="chk"><input type="checkbox" id="om" checked>Mélodie</label>` : ''}<label class="chk"><input type="checkbox" id="og" ${opt.guit ? 'checked' : ''}>Guitare modèle</label><label class="chk"><input type="checkbox" id="oa">Accélérer à chaque tour</label></div>`;
  const cur = $('.cur', el), nxt = $('.nxt', el), go = $('.go', el), be = $$('.bar', el), box = $('.bars', el); let shown = [];
  const show = (a, b) => { if (shown[0] !== a) cur.innerHTML = `<small>Maintenant</small>${nm(a)}${neck(a)}`; if (shown[1] !== b) nxt.innerHTML = b ? `<small>Ensuite</small>${nm(b)}${neck(b)}` : ''; shown = [a, b]; };
  const nextOf = k => { for (let j = k + 1; j < k + flat.length + 1; j++) { const x = flat[j % flat.length]; if (x.c && x.c !== flat[k].c) return x.c; } return null; };
  show(firstC, nextOf(flat.findIndex(x => x.c)));
  let timer, raf, q = [], e8, at, wl, loop = null, acc = false; const E = 2 * m, span = () => loop === null ? [0, bars.length] : [loop, Math.min(bars.length, loop + 2)];
  const stop = () => { clearInterval(timer); cancelAnimationFrame(raf); if (playing) silence(); playing = false; go.textContent = 'Jouer'; be.forEach(b => b.classList.remove('cur')); $$('.hit', el).forEach(x => x.classList.remove('hit')); wl?.release?.().catch(() => {}); wl = null; };
  const start = () => {
    stopSay(); audio(); silence(); warm(barChords(bars)); playing = true; go.textContent = 'Arrêter'; e8 = -2 * m; at = ac.currentTime + .15; q = [];
    navigator.wakeLock?.request('screen').then(w => playing ? wl = w : w.release()).catch(() => {});
    el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    const [z0, z1] = span(), tot = (z1 - z0) * E;
    const sched = () => {
      while (at < ac.currentTime + .18) {
        const h = 30 / tempo;
        if (e8 < 0) { if (e8 % 2 === 0) { click(at, e8 === -2 * m); q.push({ at, count: m + e8 / 2 + 1 }); } }
        else {
          if (acc && e8 && e8 % tot === 0) { tempo = Math.min(160, tempo + 3); q.push({ at, tempo }); }
          const k = e8 % tot, bi = z0 + Math.floor(k / E), s = k % (2 * m), beat = s / 2, fi = flat.findIndex(x => x.bi === bi && beat >= x.t && beat < x.t + x.n), c = flat[fi], sym = PATTERNS[pk].p[s];
          if (opt.click && s % 2 === 0) click(at, s === 0);
          // au changement d'accord en cours de mesure, on frappe toujours
          if (opt.guit && c.c) { const ch = c.t === beat && s && sym === '.'; if (sym !== '.' || ch) { let z = s + 1; while (z < 2 * m && z / 2 < c.t + c.n && PATTERNS[pk].p[z] === '.') z++; hit(c.c, ch ? 'D' : sym, at, (/[DU.]/.test(sym) ? z - s : 2 * m - s) * h * .97); } }
          if (opt.mel) for (const n of bars[bi].mel) if (n.t >= beat && n.t < beat + .5) pluck(n.m + shift(), at + (n.t - beat) * 2 * h, .42, n.len * 2 * h * .92);
          q.push({ at, bi, s, fi });
        }
        e8++; at += h;
      }
    }; sched(); timer = setInterval(sched, 40);
    const draw = () => {
      raf = requestAnimationFrame(draw); let x; while (q.length && q[0].at <= ac.currentTime) { const y = q.shift(); if (y.tempo) { $('.tv', el).textContent = $('#tp', el).value = y.tempo; } else x = y; } if (!x) return;
      if (x.count) { go.textContent = `${x.count}… (toucher pour arrêter)`; return; } go.textContent = 'Arrêter';
      $$('.pat span', el).forEach((y, i) => y.classList.toggle('hit', i === x.s));
      be.forEach((b, i) => b.classList.toggle('cur', i === x.bi)); const b = be[x.bi]; if (x.s === 0) box.scrollTop = b.offsetTop - 70;
      const c = flat[x.fi].c; if (c) show(c, nextOf(x.fi));
    }; draw();
  };
  go.onclick = () => playing ? stop() : start();
  be.forEach((b, i) => b.onclick = () => { const was = playing; stop(); loop = loop === i ? null : i; const [a, z] = span(); be.forEach((y, j) => y.classList.toggle('lo', loop !== null && j >= a && j < z)); $('.lp', el).textContent = loop === null ? 'Tout le morceau.' : 'Boucle active. Touche la même mesure pour revenir au morceau entier.'; const x = flat.findIndex(y => y.bi >= a && y.c); if (x >= 0) show(flat[x].c, nextOf(x)); if (was) start(); });
  $('#oa', el).onchange = e => acc = e.target.checked;
  $('#tp', el).oninput = e => { tempo = +e.target.value; $('.tv', el).textContent = tempo; };
  $('#tp', el).onchange = () => put(key, tempo);
  if (!rhythm) $('#rp', el).onchange = e => { pk = e.target.value; $('.pt', el).innerHTML = patHtml(PATTERNS[pk]); };
  $('#oc', el).onchange = e => opt.click = e.target.checked; $('#og', el).onchange = e => opt.guit = e.target.checked; if (hasMel) $('#om', el).onchange = e => opt.mel = e.target.checked;
  stopPlay = stop;
}
const playSong = (el, s) => player(el, { id: s.id, bars: barsOf(s), m: s.m, bpm: s.bpm, pat: s.pat || WEEKS[step()].r });

/* ---------- Chant russe : trois étapes, paroles dites lentement ---------- */
const NOVOICE = 'Aucune voix russe trouvée ici. Sur Android, cherche « synthèse vocale » dans les réglages et installe le russe. Sinon, la mélodie et la prononciation écrite suffisent.';
let stopSay = () => {};
const synth = window.speechSynthesis;
try { synth?.getVoices(); } catch {} // certains téléphones ne chargent les voix qu'après ce premier appel
function say(text, msg) {
  stopPlay(); if (!synth) { msg.textContent = NOVOICE; return; }
  synth.cancel(); const vs = synth.getVoices(), v = vs.find(x => /^ru/i.test(x.lang));
  if (!v && vs.length) { msg.textContent = NOVOICE; return; }
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ru-RU'; if (v) u.voice = v; u.rate = .65; msg.textContent = '';
  u.onerror = e => { if (!/cancel|interrupt/.test(e.error)) msg.textContent = NOVOICE; };
  stopSay = () => synth.cancel(); synth.speak(u);
}
function russian(el, s) {
  const k = known(), steps = SONGS.filter(x => x.ru), names = ['1 accord', '2 accords', '3 accords'], bars = songBars(s);
  el.innerHTML = `<div class="row" role="group" aria-label="Étape" style="margin-top:12px">${steps.map((x, i) => `<button data-rs="${x.id}" aria-pressed="${x.id === s.id}" class="${x.id === s.id ? 'on' : ''}">${names[i]}</button>`).join('')}</div>
  ${barChords(bars).every(c => k.includes(c)) ? '' : `<p class="s">Cette étape demande des accords de la semaine ${unlockAt(s) + 1}. Tu peux déjà l’écouter.</p>`}
  <div class="rp"></div>
  <h2>Dire, puis chanter</h2><p>Parle une ligne lentement, puis en rythme, puis chante-la sur la mélodie. Ajoute la guitare en dernier. Les syllabes en capitales sont les plus fortes, et le r est roulé.</p>
  ${BEREZA.verses.map((v, i) => `<h3 style="margin:18px 0 4px">Couplet ${i + 1}</h3><ul class="steps ru">${v.map((l, j) => `<li><span><b lang="ru">${l[0]}</b>${j === 2 ? ' <small>(deux fois)</small>' : ''}<br>${l[1]}<br><small>${l[2]}</small></span><button data-say="${i},${j}" aria-label="Écouter la ligne ${j + 1} du couplet ${i + 1}">Écouter</button></li>`).join('')}</ul><p class="s sm" aria-live="polite"></p>`).join('')}
  <div class="note"><h3>D’où vient ce chant</h3><p>C’est une ronde traditionnelle, imprimée dès 1790 dans le recueil de Lvov et Pratch. Tchaïkovski la cite dans le final de sa 4e symphonie, d’abord en La mineur.${shift() ? ' Avec un ou deux accords, ton guitalele sonne justement en La mineur.' : ''}</p><p>« Люли-люли » est un refrain sans traduction. « Заломати » est une forme ancienne : ployer ou casser une branche.</p><p class="s">Sources : <a href="https://ru.wikipedia.org/wiki/Во_поле_берёза_стояла">histoire du chant</a>, <a href="https://en.wikipedia.org/wiki/Symphony_No._4_(Tchaikovsky)">4e symphonie</a>.</p></div>`;
  player($('.rp', el), { id: s.id, bars, m: s.m, bpm: s.bpm, pat: s.pat });
  $$('[data-rs]', el).forEach(b => b.onclick = () => { put('last', b.dataset.rs); render(); });
  $$('[data-say]', el).forEach(b => b.onclick = () => { const [i, j] = b.dataset.say.split(','); say(BEREZA.verses[i][j][0], $$('.sm', el)[i]); });
}

/* ---------- Grilles inconnues, pour s'entraîner à lire ---------- */
const PROG = [['C', 'Am', 'F', 'G'], ['C', 'G', 'Am', 'F'], ['G', 'Em', 'C', 'D'], ['G', 'C', 'G', 'D'], ['G', 'D', 'C', 'G'], ['D', 'G', 'A', 'D'], ['D', 'A', 'G', 'A'], ['Em', 'C', 'G', 'D'], ['Em', 'D', 'C', 'D'], ['Am', 'G', 'C', 'Em'], ['Am', 'Dm', 'E', 'Am'], ['Am', 'C', 'G', 'D'], ['A', 'D', 'A', 'E'], ['C', 'Dm', 'G', 'C'], ['Em', 'Am', 'D', 'G'], ['D', 'Bm', 'G', 'A'], ['A7', 'D7', 'E7', 'A7'], ['Em', 'B7', 'Em', 'B7'], ['D', 'C', 'G', 'D'], ['Am', 'Em', 'Am', 'Em']];
function randomGrid() {
  const k = known(), ok = PROG.filter(p => p.every(c => k.includes(c))), pick = () => ok[Math.floor(Math.random() * ok.length)];
  const a = pick(), b = pick(); return [...a, ...a, ...b, ...a].map(c => ({ cells: [{ c, n: 4 }], ly: '', mel: [] }));
}
function reading(el) {
  const mk = () => { stopPlay(); el.innerHTML = '<div></div><button class="wide" style="margin-top:12px">Tirer une autre grille</button>'; player(el.firstChild, { id: 'lecture', bars: randomGrid(), m: 4, bpm: 60, pat: step() > 10 ? 'noire' : 'blanche' }); el.lastChild.onclick = mk; }; mk();
}

/* ---------- Exercice : changements en une minute ---------- */
let stopChg = () => {};
function changes(el, [a, b], target, cb) {
  const same = a === b; let iv, mic, auto = 0;
  el.innerHTML = `<p>${same ? 'Pose l’accord, gratte une fois, lève complètement la main, recommence.' : 'Passe d’un accord à l’autre, un coup à chaque fois.'} Compte chaque pose. La propreté passe avant la vitesse.</p>
  <div class="${same ? '' : 'two'}" style="text-align:center"><div>${nm(a)}${neck(a)}</div>${same ? '' : `<div>${nm(b)}${neck(b)}</div>`}</div>
  <div class="clock">60</div><button class="pri wide go">Lancer la minute</button><label class="chk"><input type="checkbox" class="am" ${get('automic', false) ? 'checked' : ''}>Compter à ma place avec le micro</label><p class="s mm" aria-live="polite"></p><div class="res" hidden><label for="cn">Combien de poses ? Corrige si besoin.</label><div class="row"><button data-d="-1" aria-label="Moins un">−</button><input id="cn" type="number" inputmode="numeric" min="0" max="150" value="${best(a, b) || 15}" style="width:90px;text-align:center"><button data-d="1" aria-label="Plus un">+</button><button class="pri sv">Enregistrer</button></div></div>
  <p class="s">Repère de cette étape : ${target}. ${best(a, b) ? `Ton record : ${best(a, b)}.` : 'Première mesure : elle sert de point de départ.'}</p>`;
  const go = $('.go', el), ck = $('.clock', el), res = $('.res', el);
  const off = () => { clearInterval(iv); mic?.stop(); mic = null; }; let gone = false; stopChg = () => { gone = true; off(); };
  $('.am', el).onchange = e => put('automic', e.target.checked);
  go.onclick = async () => {
    audio(); off(); auto = 0; $('.mm', el).textContent = ''; const useMic = $('.am', el).checked;
    if (useMic) { go.disabled = true; try { mic = await openMic(1024); $('.mm', el).textContent = 'Micro ouvert. Un coup franc par accord.'; } catch { $('.mm', el).textContent = NOMIC + ' Compte dans ta tête cette fois.'; } go.disabled = false; if (gone) return off(); }
    let avg = 0, lastHit = 0; res.hidden = true; const t0 = ac.currentTime + 3; let lastS = 99;[0, 1, 2].forEach(i => click(ac.currentTime + i + .05)); click(t0 + .05, 1); go.textContent = 'Recommencer';
    iv = setInterval(() => {
      if (mic) { // une attaque : le volume double d'un coup, au moins 0,3 s après la précédente
        let e = 0; for (const v of mic.read()) e += v * v; const rms = Math.sqrt(e / 1024), t = ac.currentTime;
        if (t > t0 + .15 && t < t0 + 60 && rms > .012 && rms > avg * 1.8 && t - lastHit > .3) { auto++; lastHit = t; $('.mm', el).textContent = `${auto} compté${auto > 1 ? 's' : ''}`; }
        avg = avg * .8 + rms * .2;
      }
      const r = Math.ceil(60 - (ac.currentTime - t0)); if (r === lastS) return; lastS = r; ck.textContent = r > 60 ? 'Prêt' : Math.max(0, r); if (r <= 0) { const had = mic; off(); if (had) $('#cn', el).value = auto; click(ac.currentTime, 1); click(ac.currentTime + .15, 1); res.hidden = false; res.scrollIntoView({ block: 'center' }); } }, 20);
  };
  $$('[data-d]', el).forEach(x => x.onclick = () => { const i = $('#cn', el); i.value = Math.max(0, (+i.value || 0) + +x.dataset.d); });
  $('.sv', el).onclick = () => { const n = Math.max(0, Math.min(200, Math.round(+$('#cn', el).value || 0))); put('chg:' + new Date().toISOString(), { a, b, n, w: step() }); res.innerHTML = `<p><b>${n} poses.</b> ${n >= target ? 'Repère atteint.' : 'C’est noté. Ralentis sur le doigt qui arrive en dernier.'}</p>`; cb?.(n); };
}

/* ---------- Rappel de mémoire, espacé ---------- */
const DAYS = [0, 1, 3, 7, 14, 30];
function dueCards(n) { const w = step(), k = w ? knownAt(w - 1).concat(sessions(w).length ? WEEKS[w].n : []) : sessions(0).length ? ['Em'] : []; return [...new Set(k)].map(c => ({ c, ...get('card:' + c, { box: 0, due: 0 }) })).sort((a, b) => a.due - b.due || Math.random() - .5).slice(0, n); }
function recall(el, cards) {
  let i = 0; const show = () => {
    if (i >= cards.length) { el.innerHTML = '<p><b>Rappel terminé.</b> Les accords hésitants reviendront plus vite que les autres.</p>'; return; }
    const { c, box } = cards[i]; el.innerHTML = `<p>Accord ${i + 1} sur ${cards.length}. Pose-le de mémoire, gratte, puis vérifie.</p><div style="text-align:center">${nm(c)}<div class="rv" hidden>${neck(c).replace('<svg', '<svg style="max-height:270px"')}</div></div><button class="pri wide vf">Vérifier</button><div class="row rt" hidden><button data-r="0">Oublié</button><button data-r="1">Hésitant</button><button data-r="2">Su</button></div>`;
    $('.vf', el).onclick = e => { e.target.hidden = true; $('.rv', el).hidden = false; $('.rt', el).hidden = false; strum(c); };
    $$('[data-r]', el).forEach(b => b.onclick = () => { const r = +b.dataset.r, nb = r === 2 ? Math.min(5, box + 1) : r ? Math.max(1, box) : 0; put('card:' + c, { box: nb, due: Date.now() + DAYS[nb] * 864e5 }); i++; show(); });
  }; show();
}

/* ---------- Séance guidée ---------- */
let sess = null; const SK = 'guitalele-seance';
const keep = () => { try { sess ? localStorage.setItem(SK, JSON.stringify({ ...sess, d: today() })) : localStorage.removeItem(SK); } catch {} };
try { const x = JSON.parse(localStorage.getItem(SK)); if (x?.d === today() && x.b?.[x.i]) sess = { ...x, t0: Date.now() }; } catch {}
// paliers : des acquis réels, jamais perdus
const PAL = () => { const n = sessions().length, c = Math.max(0, ...prefix('chg:').map(x => x.n)), k = n ? known().length : 0, w = held(); return [
  ['Première séance', n >= 1], ['10 séances', n >= 10], ['30 séances', n >= 30], ['60 séances', n >= 60], ['100 séances', n >= 100],
  ['20 changements en une minute', c >= 20], ['30 changements', c >= 30], ['45 changements', c >= 45], ['60 changements', c >= 60],
  ['4 accords', k >= 4], ['8 accords', k >= 8], ['Fa apprivoisé', k >= 13], ['Tous les accords', k >= 17],
  ['4 semaines tenues', w >= 4], ['12 semaines tenues', w >= 12], ['Ta propre chanson', ownSongs().length > 0]]; };
const monday = d => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return today(x); };
const held = () => { const m = {}; for (const x of sessions()) { const k = monday(x.d); (m[k] ||= new Set()).add(x.k); } return Object.values(m).filter(z => z.size >= 3).length; };
const nextPop = () => SONGS.filter(s => s.pop).map(s => ({ s, w: unlockAt(s) })).filter(x => x.w > step()).sort((a, b) => a.w - b.w)[0];
const weekSong = () => { const w = WEEKS[step()], n = sessions(step()).length; if (w.s === 'mine') { const o = ownSongs(); if (o.length) return o[o.length - 1 - n % o.length]; const p = SONGS.filter(s => s.pop); return { ...p[n % p.length], idea: 1 }; } return songOf(w.s2 && n % 2 ? w.s2 : w.s); };
function plan(short) {
  const w = WEEKS[step()], n = sessions(step()).length, b = [['tune', 'Accorder', 2]], d = dur();
  if (short) return [['chg', w.p[0] === w.p[1] ? 'Poser et lever' : `Changer ${chordFr(w.p[0])} / ${chordFr(w.p[1])}`, 2], ['song', 'Jouer', 2], ['end', 'Bilan', 1]];
  if (dueCards(1).length) b.push(['recall', 'Rappel de mémoire', 2]);
  if (w.n.length) b.push(['learn', n ? 'Revoir ' + w.n.map(chordFr).join(', ') : 'Découvrir ' + w.n.map(chordFr).join(', '), n ? 1 : 3]);
  b.push(['chg', w.p[0] === w.p[1] ? 'Poser et lever' : `Changer ${chordFr(w.p[0])} / ${chordFr(w.p[1])}`, 2]);
  if (d > 10) b.push(['rhy', 'Le rythme', 3]);
  b.push(['song', 'Jouer', d > 10 ? 5 : 3]);
  if (w.read && (d > 10 || n % 2)) b.push(['read', 'Lire une grille inconnue', 2]);
  if (d > 15) b.push(['chg2', 'Un ancien changement', 2], ['free', 'Jouer pour le plaisir', 4]);
  b.push(['end', 'Bilan', 1]); return b;
}
function oldPair() { const w = step(); const p = WEEKS.slice(0, w).map(x => x.p).filter(x => x[0] !== x[1]); return p.sort((a, b) => best(...a) - best(...b))[0] || WEEKS[w].p; }
function vSeance() {
  if (!sess || sess.w !== step()) sess = { i: 0, w: step(), t0: Date.now(), act: 0, pal: PAL().filter(x => x[1]).map(x => x[0]), b: plan() };
  keep();
  const [k, title, min] = sess.b[sess.i], w = WEEKS[step()], last = sess.i === sess.b.length - 1;
  app.innerHTML = `<div class="row sp" style="padding:16px 0 8px"><small>${sess.i + 1} sur ${sess.b.length}, environ ${min} min</small><a href="#auj" class="b">Quitter</a></div><div class="bar0"><i style="width:${(sess.i + 1) / sess.b.length * 100}%"></i></div><h1 style="margin:18px 0 8px;font-size:32px">${esc(title)}</h1><div id="bk"></div>
  <div class="foot">${sess.i ? '<button id="bp">Précédent</button>' : '<span></span>'}${last ? '' : `<button class="pri" id="bn">Suivant : ${esc(sess.b[sess.i + 1][1].split(' ')[0])}</button>`}</div>`;
  const el = $('#bk'), tick = () => { sess.act += Math.min(Date.now() - sess.t0, min * 18e4); sess.t0 = Date.now(); }, mv = d => { tick(); sess.i += d; render(); scrollTo(0, 0); };
  if ($('#bp')) $('#bp').onclick = () => mv(-1); if ($('#bn')) $('#bn').onclick = () => mv(1);
  if (k === 'tune') { el.innerHTML = '<p>Les cordes en nylon bougent, surtout neuves : on accorde à chaque séance, de la corde 6 (la plus grosse, vers ton visage) à la corde 1.</p><div></div>'; tuner(el.lastChild); if (!sessions().length) el.insertAdjacentHTML('beforeend', posture); }
  if (k === 'recall') recall(el, dueCards(3));
  if (k === 'learn') { el.innerHTML = w.n.map(c => chordBlock(c)).join('') + howTo; }
  if (k === 'chg') changes(el, w.p, w.k);
  if (k === 'chg2') changes(el, oldPair(), 30);
  if (k === 'rhy') { const p = PATTERNS[w.r], [a, b] = w.p, cs = [a, a, b, b]; el.innerHTML = `<p><b>${p.n}.</b> ${/^[B]/.test(p.p) ? 'P pouce, I index, M majeur, A annulaire.' : 'Flèche vers le bas : des graves aux aigus. Vers le haut : l’inverse.'} Écoute le modèle une fois, puis coupe-le et joue seul.</p><div></div>`; player(el.lastChild, { id: 'rythme-' + w.r, bars: cs.map(c => ({ cells: [{ c, n: p.m }], ly: '', mel: [] })), m: p.m, bpm: 60, pat: w.r, rhythm: 1 }); }
  if (k === 'song') { const s = weekSong(); el.innerHTML = `<h3>${esc(s.t)}</h3><p>${s.idea ? 'Cette semaine est faite pour ta propre chanson. <a href="#ajouter">Ajoute-la ici</a>, ou joue celle-ci.' : 'Ne t’arrête pas si un accord rate : reprends au suivant.'}</p><div></div>`; playSong(el.lastChild, s); }
  if (k === 'read') { el.innerHTML = '<p>Regarde la grille trente secondes, repère le changement le plus dur, puis lance.</p><div></div>'; reading(el.lastChild); }
  if (k === 'free') el.innerHTML = '<p>Quatre minutes sans consigne. Rejoue ce que tu préfères, cherche des sons, trompe-toi.</p>';
  if (k === 'end') {
    el.innerHTML = `<p>Comment était cette séance ?</p><div class="row"><button data-f="1">Trop facile</button><button data-f="0">Juste bien</button><button data-f="-1">Trop dur</button></div><p class="s">Ta réponse règle le tempo proposé la prochaine fois.</p><div class="note"><h3>Et tes mains ?</h3><p>Le bout des doigts qui chauffe est normal au début. Une douleur dans le poignet, un fourmillement ou un engourdissement ne le sont pas : arrête, repose-toi, et consulte si cela dure.</p></div>`;
    $$('[data-f]', el).forEach(b => b.onclick = () => { const f = +b.dataset.f; tick(); put('tempo', Math.max(.6, Math.min(1.3, get('tempo', 1) + (f > 0 ? .07 : f < 0 ? -.1 : .01)))); put('sess:' + new Date().toISOString(), { w: step(), f, d: today(), min: Math.max(1, Math.round(sess.act / 6e4)) }); done(el, f); });
  }
}
function done(el, f) {
  const mins = Math.max(1, Math.round(sess.act / 6e4)), nw = PAL().filter(x => x[1] && !sess.pal.includes(x[0])).map(x => x[0]), p = WEEKS[sess.w].p, h = prefix('chg:').filter(x => x.a === p[0] && x.b === p[1]).map(x => x.n), l = h[h.length - 1], b0 = h.length > 1 ? Math.max(...h.slice(0, -1)) : null, n = sessions(sess.w).length, np = nextPop();
  sess = null; keep(); $('.foot').remove(); $('h1', app).textContent = 'Séance faite';
  el.innerHTML = `<p>${mins} minute${mins > 1 ? 's' : ''} de guitalele. ${n >= 5 ? 'Ta semaine est complète.' : `Séance ${n} sur 5 pour cette étape.`}</p>
  ${nw.length ? `<div class="win"><small>Palier atteint</small><div class="nm">${nw.join('<br>')}</div></div>` : ''}
  ${l !== undefined ? `<div class="note"><h3>${p[0] === p[1] ? chordFr(p[0]) : p.map(chordFr).join(' / ')} : ${l} en une minute</h3><p>${b0 === null ? 'C’est ton point de départ.' : l > b0 ? `Record battu, ${l - b0} de plus qu’avant.` : `Ton record reste à ${b0}. Une séance plus lente mais plus propre fait aussi progresser.`}</p></div>` : ''}
  ${np ? `<p>Prochaine chanson pop : <b>${esc(np.s.t)}</b>, en semaine ${np.w + 1}.</p>` : ''}<p class="s">${f < 0 ? 'Le tempo proposé baissera un peu.' : f > 0 ? 'Le tempo proposé montera un peu.' : 'On garde ce rythme.'} Le sommeil fait partie de l’entraînement : tu peux t’arrêter là.</p>
  <div class="row"><a class="b pri" href="#auj">Terminer</a><a class="b" href="#morceaux">Jouer encore une chanson</a></div>`; scrollTo(0, 0);
}
const posture = `<div class="note"><h3>Bien s’installer</h3><p>Assis au bord d’une chaise, dos droit, épaules basses. La caisse repose sur la cuisse, l’avant-bras la tient sans serrer. Pouce derrière le manche, poignet le plus droit possible. L’instrument est petit : une sangle ou un petit coussin aide beaucoup.</p></div>`;
const howTo = `<div class="note"><h3>Si une corde frise ou s’étouffe</h3><p>Dans l’ordre : rapproche le doigt de la frette sans monter dessus, appuie avec le bout du doigt, arrondis la phalange, puis seulement appuie un peu plus. Ongles courts à la main gauche.</p></div>`;
const chordBlock = c => { const s = shapeFor(c); return `<section style="margin-bottom:24px"><div class="two"><div>${neck(c)}</div><div>${nm(c)}<p>${s.tip}</p><div class="row"><button data-st="${c}">Accord</button><button data-sl="${c}">Corde par corde</button><button data-ck="${c}">Vérifier au micro</button></div></div></div>${shift() ? `<p class="s">Sur ton guitalele, cette forme fait entendre ${real(c)} :</p>` : '<p class="s">Notes entendues :</p>'}${piano(c)}<div class="ck"></div></section>`; };

/* ---------- Écrans ---------- */
function vAuj() {
  const i = step(), w = WEEKS[i], n = sessions(i).length, b = best(...w.p), ready = n >= 3 && b >= w.k, c = w.n[0] || w.p[1], did = sessions().some(x => x.d === today()), np = nextPop(), hw = held();
  app.innerHTML = `<div class="field"><div class="hero"><div><small>Semaine ${i + 1} sur 26</small><h1>${w.t}</h1><p>${w.g}</p><div class="dots" role="img" aria-label="${n} séances faites sur 5">${[0, 1, 2, 3, 4].map(x => `<i class="${x < n ? 'f' : ''}"></i>`).join('')}</div><small>${n ? `${n} séance${n > 1 ? 's' : ''} sur 5 cette semaine` : 'Cinq séances courtes, quand tu veux'}${hw ? `<br>${hw} semaine${hw > 1 ? 's' : ''} tenue${hw > 1 ? 's' : ''} depuis le début` : ''}</small></div><button data-st="${c}" aria-label="Écouter ${chordFr(c)}" style="background:none;color:inherit;display:block;padding:0">${neck(c)}${nm(c)}</button></div>
  <a class="b pri wide" style="margin-top:20px" href="#seance">${sess && sess.w === i && sess.i ? 'Reprendre la séance' : did ? 'Refaire une séance' : 'Commencer la séance'}</a>${sess && sess.w === i && sess.i ? '' : '<button class="wide" id="q3" style="margin-top:8px">Je n’ai que cinq minutes</button>'}</div>
  ${np ? `<div class="note"><h3>Prochaine chanson pop : ${esc(np.s.t)}</h3><p>Semaine ${np.w + 1}. Il te manque ${barChords(songBars(np.s)).filter(c => !known().includes(c)).map(chordFr).join(', ')}.</p><div class="bar0"><i style="width:${Math.round((i * 5 + Math.min(n, 5)) / (np.w * 5) * 100)}%"></i></div></div>` : ''}
  ${ready ? `<div class="note"><h3>Tu es prête pour la suite</h3><p>Trois séances et ${b} changements en une minute : le repère de ${w.k} est atteint.</p>${i < 25 ? '<button class="pri" id="nx">Passer à la semaine suivante</button>' : '<p>Le parcours est terminé. Bravo.</p>'}</div>` : n >= 5 ? `<div class="note"><p>Cinq séances faites. Le repère de ${w.k} changements n’est pas encore là (record : ${b}). Tu peux rester une semaine de plus, ou avancer : les anciens accords reviendront dans les rappels.</p>${i < 25 ? '<button id="nx">Avancer quand même</button>' : ''}</div>` : ''}
  <h2>Au programme, environ ${dur()} minutes</h2><ul class="steps">${plan().map(([, t, m]) => `<li><span>${esc(t)}</span><small>${m} min</small></li>`).join('')}</ul>
  <div class="note"><h3>Le conseil de la semaine</h3><p>${w.w}</p></div>`;
  if ($('#q3')) $('#q3').onclick = () => { sess = { i: 0, w: i, t0: Date.now(), act: 0, pal: PAL().filter(x => x[1]).map(x => x[0]), b: plan(1) }; location.hash = 'seance'; };
  if ($('#nx')) $('#nx').onclick = () => { put('step', i + 1); sess = null; keep(); render(); scrollTo(0, 0); };
}
function vAccorder() {
  app.innerHTML = `<div class="field"><h1>Accorder</h1><p>Corde 6 : la plus grosse, vers ton visage. Corde 1 : la plus fine, vers le sol.</p><div id="tn"></div></div>
  <h2>Bon à savoir</h2><p>${shift() ? 'Un guitalele s’accorde La, Ré, Sol, Do, Mi, La : une guitare, une quarte plus haut. Les doigtés de guitare restent donc valables, mais chaque accord sonne une quarte au-dessus de son nom.' : 'Tu as choisi l’accordage de guitare : Mi, La, Ré, Sol, Si, Mi. Il demande des cordes prévues pour cela sur un petit instrument.'}</p><p>Tourne la mécanique par petits gestes et arrive toujours par le grave, en tendant. Des cordes neuves se détendent pendant plusieurs jours : c’est normal.</p>${posture}`; tuner($('#tn'));
}
function vAccords() {
  const k = known(), all = Object.keys(SHAPES);
  app.innerHTML = `<div class="field"><h1>Accords</h1><p>${k.length} sur ${all.length} appris. Touche un accord pour l’écouter et voir ses notes.</p></div><div id="det"></div><h2>À ton répertoire</h2><div class="grid">${k.map(card).join('')}</div>${k.length < all.length ? `<h2>Plus tard</h2><div class="grid">${all.filter(c => !k.includes(c)).map(card).join('')}</div>` : ''}
  <h2>Chercher un accord</h2><label for="fc">Nom lu sur une grille, par exemple Cadd9, F#m ou Sib</label><input id="fc" autocomplete="off" autocapitalize="off"><div id="fr"></div>
  ${k.length > 1 ? `<h2>Tester un changement</h2><div class="row"><select id="pa" aria-label="Premier accord" style="width:auto">${k.map(c => `<option>${c}</option>`).join('')}</select><select id="pb" aria-label="Second accord" style="width:auto">${k.map((c, i) => `<option ${i === 1 ? 'selected' : ''}>${c}</option>`).join('')}</select><button id="pt">Préparer la minute</button></div><div id="pz"></div>` : ''}`;
  function card(c) { return `<button class="ch" data-dt="${c}">${neck(c)}${nm(c)}</button>`; }
  $$('[data-dt]').forEach(b => b.onclick = () => { strum(b.dataset.dt); $('#det').innerHTML = '<div style="padding-top:20px">' + chordBlock(b.dataset.dt) + '</div>'; $('#det').scrollIntoView({ behavior: 'smooth' }); });
  $('#fc').oninput = e => { const c = parseChord(e.target.value), o = $('#fr'); if (!e.target.value.trim()) return o.innerHTML = ''; if (!c) return o.innerHTML = '<p>Je ne reconnais pas ce nom d’accord.</p>'; const s = shapeFor(c.name); o.innerHTML = (!c.exact || s.approx ? `<p class="note">Version simplifiée : joue ${chordFr(s.approx || c.name)}. Ce n’est pas l’accord exact, mais il accompagne.</p>` : '') + chordBlock(s.approx || c.name); };
  if ($('#pt')) $('#pt').onclick = () => { stopChg(); changes($('#pz'), [$('#pa').value, $('#pb').value], 30); };
}
function vMorceaux() {
  const k = known(), li = s => { const cs = barChords(barsOf(s)), ok = cs.every(c => k.includes(c)); return `<a class="b" style="justify-content:space-between;text-align:start;margin-bottom:8px;width:100%" data-sg="${esc(s.id)}" href="#jouer"><span>${esc(s.t)}<br><small>${esc(cs.join(' '))}${ok ? '' : s.own ? ' (accords à venir)' : `, semaine ${unlockAt(s) + 1}`}</small></span><small>${s.m} temps</small></a>`; };
  const own = ownSongs(), all = s => barChords(barsOf(s)).every(c => k.includes(c)), pop = SONGS.filter(s => s.pop), rus = SONGS.filter(s => s.ru), std = SONGS.filter(s => !s.grid && !s.pop && !s.ru), gr = SONGS.filter(s => s.grid && !s.pop);
  app.innerHTML = `<div class="field"><h1>Morceaux</h1><p>Ajoute les chansons que tu aimes : colle leurs accords, l’appli te montre quoi jouer et quand.</p><a class="b pri" href="#ajouter">Ajouter une chanson</a></div>
  ${own.length ? `<h2>Mes chansons</h2>${own.map(li).join('')}` : ''}<h2>Chanter en russe</h2><p>Un seul chant, trois étapes. La première se joue avec ton tout premier accord.</p>${rus.map(li).join('')}<h2>Pop d’aujourd’hui</h2>${[...pop].sort((a, b) => unlockAt(a) - unlockAt(b)).map(li).join('')}<p class="s">Suites d’accords simplifiées, à jouer en chantant. Pour jouer avec le disque, ajoute la chanson toi-même et choisis « avec un disque ».</p><h2>Lire une grille inconnue</h2>${WEEKS.slice(0, step() + 1).some(w => w.read) ? '<p>Des accords que tu connais, dans un ordre que tu ne connais pas.</p><a class="b" href="#lecture">Tirer une grille</a>' : '<p>S’ouvre en semaine 8, avec six accords connus.</p>'}
  <h2>Prêts à jouer</h2>${std.filter(all).map(li).join('') + gr.filter(all).map(li).join('') || '<p>Apprends un premier accord pour en ouvrir.</p>'}
  <h2>Plus tard</h2>${std.concat(gr).filter(s => !all(s)).map(li).join('') || '<p>Tout est ouvert.</p>'}<p class="s">Les airs avec mélodie sont du domaine public. Leurs accords ont été choisis pour cette application ; d’autres harmonisations existent.</p>`;
  $$('[data-sg]').forEach(a => a.onclick = () => put('last', a.dataset.sg));
}
function vJouer() {
  const s = songOf(get('last')) || SONGS[0], bars = barsOf(s);
  app.innerHTML = `<div class="row sp" style="padding-top:16px"><a href="#morceaux" class="b">Retour</a>${s.own ? '<span class="row"><a class="b" href="#ajouter" id="ed">Modifier</a><button id="rm">Supprimer</button></span>' : ''}</div><h1 style="margin-top:14px;font-size:32px">${esc(s.t)}</h1><small>${esc(s.by || (s.sh ? 'Grille convertie pour toi' : 'Ma chanson'))}</small><div id="pl"></div>`;
  if (s.ru) russian($('#pl'), s); else if (bars.length) playSong($('#pl'), s); else $('#pl').innerHTML = '<p>Cette grille est vide. Modifie-la pour ajouter des accords.</p>';
  if (s.own) { $('#ed').onclick = () => form = { ...s }; const rm = $('#rm'); rm.onclick = () => { if (rm.dataset.ok) { put(s.id, null); location.hash = 'morceaux'; } else { rm.dataset.ok = 1; rm.textContent = 'Confirmer'; } }; }
}
let form = null;
function vAjouter() {
  form ||= { t: '', g: '', m: 4, bpm: 70, mode: 'seul', capo: 0, tr: 0 }; const f = form;
  app.innerHTML = `<div class="row" style="padding-top:16px"><a href="#morceaux" class="b" id="cn0">Annuler</a></div><h1 style="margin-top:14px;font-size:32px">${f.id ? 'Modifier' : 'Ajouter'} une chanson</h1>
  <label for="ft">Titre</label><input id="ft" value="${esc(f.t)}" maxlength="80">
  <label for="fg">Accords</label><textarea id="fg" spellcheck="false" autocapitalize="off" placeholder="[Couplet]&#10;| G | D | Em | C |&#10;| G | D/F# | Cadd9 | % |">${esc(f.g)}</textarea><p class="s">Une mesure entre deux barres verticales. Sans barres : un accord par mesure. Do, Ré, Mi ou C, D, E, les deux marchent. Le signe % répète la mesure. Mets seulement les accords, pas les paroles.</p>
  <div class="two"><div><label for="fm">Temps par mesure</label><select id="fm"><option value="4">4</option><option value="3" ${f.m === 3 ? 'selected' : ''}>3 (valse, 6/8)</option></select></div><div><label for="fb">Tempo</label><input id="fb" type="number" inputmode="numeric" min="30" max="160" value="${f.bpm}"></div></div>
  <label for="fo">Tu vas jouer</label><select id="fo"><option value="seul">seul, ou en chantant</option><option value="disque" ${f.mode === 'disque' ? 'selected' : ''}>avec un disque ou d’autres musiciens</option></select>
  <div id="fk"><label for="fp">Capo indiqué sur la grille (0 si rien)</label><input id="fp" type="number" inputmode="numeric" min="0" max="11" value="${f.capo}"></div>
  <div id="fs"><label>Transposer</label><div class="row"><button data-t="-1" aria-label="Un demi-ton plus bas">−</button><b id="fv"></b><button data-t="1" aria-label="Un demi-ton plus haut">+</button><button id="fe">Trouver une tonalité facile</button></div></div>
  <div class="note" id="fx" aria-live="polite"></div><button class="pri wide" id="fz">Enregistrer</button>`;
  const sh = () => f.mode === 'disque' ? f.capo - shift() : f.tr;
  const cost = n => { const k = known(); return barChords(parseGrid(f.g, f.m, n).bars).reduce((a, c) => a + (shapeFor(c).barre ? 5 : k.includes(c) ? 0 : 1), 0); };
  const up = () => {
    f.t = $('#ft').value; f.g = $('#fg').value; f.m = +$('#fm').value; f.bpm = Math.max(30, Math.min(160, +$('#fb').value || 70)); f.mode = $('#fo').value; f.capo = Math.max(0, Math.min(11, Math.round(+$('#fp').value || 0)));
    $('#fk').hidden = f.mode !== 'disque'; $('#fs').hidden = f.mode === 'disque'; $('#fv').textContent = f.tr > 0 ? '+' + f.tr : f.tr;
    const { bars, bad } = parseGrid(f.g, f.m, sh()), cs = barChords(bars), k = known(), un = cs.filter(c => !k.includes(c) && !shapeFor(c).barre), ba = cs.filter(c => shapeFor(c).barre);
    $('#fx').innerHTML = !cs.length ? 'Tes accords à jouer s’afficheront ici.' : `<b>Tu joueras : ${esc(cs.join(', '))}</b><br>${bars.length} mesures.${un.length ? ` À apprendre : ${un.join(', ')}.` : ''}${ba.length ? ` Difficiles (barrés) : ${ba.join(', ')}.` : ''}${f.mode === 'disque' && shift() ? ' Accords convertis pour que ton guitalele sonne comme l’enregistrement.' : ''}${bad.length ? `<br>Non reconnu, ignoré : ${esc(bad.slice(0, 8).join(' '))}.` : ''}`;
    return cs.length;
  };
  $$('input,textarea,select', app).forEach(x => x.oninput = up);
  $$('[data-t]').forEach(b => b.onclick = () => { f.tr = Math.max(-11, Math.min(11, f.tr + +b.dataset.t)); up(); });
  $('#fe').onclick = () => { let bst = 0; for (const n of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6]) if (cost(n) < cost(bst)) bst = n; f.tr = bst; up(); };
  $('#cn0').onclick = () => form = null;
  $('#fz').onclick = () => { if (!up()) { $('#fg').focus(); $('#fx').textContent = 'Il manque au moins un accord reconnu, par exemple G ou Am.'; return; } const id = f.id || 'song:' + new Date().toISOString(); put(id, { t: f.t.trim() || 'Sans titre', g: f.g, m: f.m, bpm: f.bpm, mode: f.mode, capo: f.capo, tr: f.tr, sh: sh() }); put('last', id); if (S['bpm:' + id]) put('bpm:' + id, null); form = null; location.hash = 'jouer'; };
  up();
}
function vLecture() { app.innerHTML = '<div class="row" style="padding-top:16px"><a href="#morceaux" class="b">Retour</a></div><h1 style="margin-top:14px;font-size:32px">Lire une grille inconnue</h1><p>Trente secondes pour regarder, puis on joue sans s’arrêter.</p><div id="lc"></div>'; reading($('#lc')); }
function vParcours() {
  const cur = step(), h = prefix('chg:').slice(-12), all = sessions(), mins = all.reduce((a, x) => a + x.min, 0), mx = Math.max(30, ...h.map(x => x.n));
  app.innerHTML = `<div class="field"><h1>Le parcours</h1><p>26 semaines, pour jouer une chanson quand on te donne ses accords. Le rythme est le tien : rien ne se perd si tu sautes un jour.</p><div class="bar0"><i style="width:${(cur + 1) / 26 * 100}%"></i></div><p class="s">${all.length} séance${all.length > 1 ? 's' : ''}, ${mins < 60 ? mins + ' min' : Math.floor(mins / 60) + ' h ' + mins % 60} de pratique guidée</p></div>
  ${h.length ? `<h2>Tes changements en une minute</h2><div class="hist">${h.map(x => `<div style="height:${x.n / mx * 100}%" title="${x.a} / ${x.b}">${x.n}</div>`).join('')}</div><small>Les ${h.length} dernières mesures, toutes paires confondues.</small>` : ''}
  ${PHASES.map(([t, a, b]) => `<h2>${t}</h2><ul class="weeks">${WEEKS.slice(a, b + 1).map((w, j) => { const i = a + j; return `<li><details class="${i < cur ? 'done' : i === cur ? 'cur' : ''}"><summary><span class="n">${i + 1}</span><span>${w.t}${w.n.length ? `<br><small>Nouveau : ${w.n.map(chordFr).join(', ')}</small>` : ''}</span></summary><div><p>${w.g}</p><p class="s">Rythme : ${PATTERNS[w.r].n.toLowerCase()}. Morceau : ${w.s === 'mine' ? 'le tien' : songOf(w.s).t}. Repère : ${w.k} poses par minute, ${w.p[0] === w.p[1] ? w.p[0] : w.p.join(' / ')}.</p>${i === cur ? '<b>Tu es ici.</b>' : `<button data-wk="${i}">Travailler cette semaine</button>`}</div></details></li>`; }).join('')}</ul>`).join('')}
  <h2>Paliers</h2><ul class="steps">${PAL().map(([t, ok]) => `<li><span>${t}</span><small>${ok ? 'Atteint' : 'À venir'}</small></li>`).join('')}</ul>
  <h2>Réglages</h2><label for="sd">Durée d’une séance</label><select id="sd">${[10, 15, 20].map(d => `<option value="${d}" ${d === dur() ? 'selected' : ''}>Environ ${d} minutes</option>`).join('')}</select>
  <label for="su">Accordage</label><select id="su"><option value="A">Guitalele : La Ré Sol Do Mi La</option><option value="E" ${shift() ? '' : 'selected'}>Guitare : Mi La Ré Sol Si Mi</option></select>
  <label class="chk" style="margin-top:14px"><input type="checkbox" id="sl" ${get('left', false) ? 'checked' : ''}>Je suis gauchère (dessins en miroir)</label>
  <h2>Sauvegarder ou transférer</h2><p>Copie ta progression pour la garder, ou pour la coller dans l’appli sur un autre appareil.</p><button id="bc">Copier ma progression</button><label for="bi">Coller une progression copiée</label><textarea id="bi" style="min-height:70px" autocapitalize="off" spellcheck="false"></textarea><button id="bo" style="margin-top:8px">Récupérer</button><p id="bm" class="s" aria-live="polite"></p>
  <h2>D’où vient la méthode</h2><p>Les repères chiffrés du parcours sont des choix pédagogiques, pas des normes scientifiques. Voici ce sur quoi ils s’appuient.</p><ul>${SRC.map(([t, u, n]) => `<li style="margin-bottom:10px">${t} <a href="${u}" target="_blank" rel="noopener">${n}</a></li>`).join('')}</ul>`;
  const bm = t => $('#bm').textContent = t;
  $('#bc').onclick = async () => { const j = JSON.stringify({ guitalele: 1, d: S }); try { await navigator.clipboard.writeText(j); bm('Copié. Colle-le dans une note ou dans l’autre appli.'); } catch { $('#bi').value = j; $('#bi').select(); bm('Copie automatique refusée : sélectionne le texte ci-dessus et copie-le.'); } };
  $('#bo').onclick = () => {
    let o; try { o = JSON.parse($('#bi').value.trim()); } catch {}
    const okKey = /^(step|dur|tuning|left|tempo|last|automic|(sess|chg|card|song|bpm):[^<>"]{1,60})$/;
    if (o?.guitalele !== 1 || !o.d || typeof o.d !== 'object') return bm('Ce texte n’est pas une progression copiée depuis cette appli.');
    const d = Object.fromEntries(Object.entries(o.d).filter(([k, v]) => okKey.test(k) && v && typeof v.t === 'number'));
    merge(d); dirty = true; push(); sess = null; keep(); render(); $('#bm').textContent = 'Progression récupérée et fusionnée avec celle de cet appareil.'; $('#bm').scrollIntoView({ block: 'center' });
  };
  $$('[data-wk]').forEach(b => b.onclick = () => { put('step', +b.dataset.wk); sess = null; keep(); location.hash = 'auj'; });
  $('#sd').onchange = e => { put('dur', +e.target.value); sess = null; keep(); }; $('#su').onchange = e => put('tuning', e.target.value); $('#sl').onchange = e => put('left', e.target.checked);
}
const SRC = [
  ['Accordage La Ré Sol Do Mi La, une quarte au-dessus de la guitare :', 'https://shop.usa.yamaha.com/en/p/instruments/guitars-basses-amps/guitar-type/travel-guitars/gl1-guitar-ukulele', 'Yamaha GL1'],
  ['Se tester de mémoire et répartir le travail aident à retenir, surtout pour des connaissances :', 'https://www.frontiersin.org/journals/education/articles/10.3389/feduc.2021.581216/full', 'Donoghue et Hattie, 2021'],
  ['Jouer juste compte plus que jouer longtemps (17 pianistes, étude corrélationnelle) :', 'https://www.structural-learning.com/research-briefings/practise-the-hard-bit', 'résumé de Duke, Simmons et Cash, 2009'],
  ['Alterner les exercices : indices modestes (10 clarinettistes) :', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4989027', 'Carter et Grahn, 2016'],
  ['Compter ses changements en une minute, avec 30 comme premier palier :', 'https://justinguitar.com/guitar-lessons/one-minute-changes-exercise-b1-110', 'JustinGuitar'],
  ['Une habitude s’installe souvent en deux mois ou plus, avec de grands écarts :', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11641623/', 'revue systématique, 2024'],
  ['Objectifs, paliers et retours aident un peu l’apprentissage et la motivation :', 'https://link.springer.com/article/10.1007/s10648-019-09498-w', 'Sailer et Homner, 2020'],
  ['Boutons d’au moins 48 pixels :', 'https://support.google.com/accessibility/android/answer/7101858?hl=en', 'Google, accessibilité Android'],
];

/* ---------- Navigation ---------- */
const V = { auj: vAuj, accorder: vAccorder, accords: vAccords, morceaux: vMorceaux, parcours: vParcours, seance: vSeance, jouer: vJouer, ajouter: vAjouter, lecture: vLecture }, TAB = { seance: 'auj', jouer: 'morceaux', ajouter: 'morceaux', lecture: 'morceaux' };
const route = () => V[location.hash.slice(1)] ? location.hash.slice(1) : 'auj';
const busy = () => ['seance', 'jouer', 'ajouter', 'lecture', 'accorder'].includes(route());
let shownRoute;
function render() {
  stopPlay(); stopTuner(); stopChg(); stopCheck(); stopSay(); stopPlay = stopTuner = stopChg = stopCheck = stopSay = () => {}; silence(); const r = route(); V[r]();
  $$('#nav a').forEach(a => { const on = a.hash.slice(1) === (TAB[r] || r); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  // espaces insécables avant la ponctuation double
  const tw = document.createTreeWalker(app, NodeFilter.SHOW_TEXT); while (tw.nextNode()) { const x = tw.currentNode; if (/ [:;?!]/.test(x.data)) x.data = x.data.replace(/ ([:;?!])/g, '\u00a0$1'); }
  if (shownRoute !== r) scrollTo(0, 0); shownRoute = r; document.body.classList.toggle('foc', r === 'seance');
}
app.addEventListener('click', e => { const a = e.target.closest('[data-st]'), b = e.target.closest('[data-sl]'); if (a) strum(a.dataset.st); if (b) slow(b.dataset.sl); const c = e.target.closest('[data-ck]'); if (c) check(c.dataset.ck, $('.ck', c.closest('section'))); });
addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopPlay(); stopTuner(); stopChg(); stopCheck(); stopSay(); silence(); } });
window.claude?.hot?.snapshot?.(() => ({ sess, form }));
const boot = d => { sess = d?.sess || sess; form = d?.form || null; render(); };
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
}
