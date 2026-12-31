// Données musicales et parcours. Les hauteurs sont notées comme sur une guitare ;
// un guitalele accordé La-Ré-Sol-Do-Mi-La sonne 5 demi-tons plus haut.
const OPEN_GUITAR = [40, 45, 50, 55, 59, 64]; // Mi La Ré Sol Si Mi, corde 6 à corde 1
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11, 'E#': 5, Fb: 4, 'B#': 0 };
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const FR = { C: 'Do', D: 'Ré', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
const noteFr = n => FR[n[0]] + (n[1] === '#' ? '♯' : n[1] === 'b' ? '♭' : '');
const midiFr = m => noteFr(NAMES[((m % 12) + 12) % 12]);

// frettes corde 6 -> corde 1 (null = corde non jouée) ; doigts : 1 index, 2 majeur, 3 annulaire, 4 auriculaire
const X = null;
const SHAPES = {
  Em: { f: [0, 2, 2, 0, 0, 0], d: [0, 2, 3, 0, 0, 0], tip: 'Majeur et annulaire côte à côte, case 2. Toutes les cordes sonnent : c’est l’accord le plus généreux.' },
  D: { f: [X, X, 0, 2, 3, 2], d: [0, 0, 0, 1, 3, 2], tip: 'Un petit triangle. Gratte à partir de la 4e corde seulement.' },
  A: { f: [X, 0, 2, 2, 2, 0], d: [0, 0, 1, 2, 3, 0], tip: 'Trois doigts serrés dans la même case. Sur un petit manche, décale-les légèrement en biais.' },
  G: { f: [3, 2, 0, 0, 0, 3], d: [2, 1, 0, 0, 0, 3], tip: 'Pose d’abord le majeur sur la grosse corde, puis l’index, puis l’annulaire tout en bas.' },
  C: { f: [X, 3, 2, 0, 1, 0], d: [0, 3, 2, 0, 1, 0], tip: 'Un escalier de trois marches. Garde l’index bien vertical pour laisser sonner la 1re corde.' },
  Am: { f: [X, 0, 2, 2, 1, 0], d: [0, 0, 2, 3, 1, 0], tip: 'Depuis Do, l’index et le majeur ne bougent pas : seul l’annulaire se déplace.' },
  E: { f: [0, 2, 2, 1, 0, 0], d: [0, 2, 3, 1, 0, 0], tip: 'La même main que La mineur, décalée d’une corde vers les graves.' },
  Dm: { f: [X, X, 0, 2, 3, 1], d: [0, 0, 0, 2, 3, 1], tip: 'Proche de Ré, mais l’index descend en case 1 sur la 1re corde.' },
  A7: { f: [X, 0, 2, 0, 2, 0], d: [0, 0, 2, 0, 3, 0], tip: 'La majeur, en laissant sonner la 3e corde à vide.' },
  E7: { f: [0, 2, 0, 1, 0, 0], d: [0, 2, 0, 1, 0, 0], tip: 'Mi majeur, en levant l’annulaire.' },
  D7: { f: [X, X, 0, 2, 1, 2], d: [0, 0, 0, 2, 1, 3], tip: 'Le triangle de Ré, retourné.' },
  Fmaj7: { f: [X, X, 3, 2, 1, 0], d: [0, 0, 3, 2, 1, 0], tip: 'Le tremplin vers Fa : un Do qui descend d’une corde. Remplace souvent Fa sans choquer.' },
  F: { f: [X, X, 3, 2, 1, 1], d: [0, 0, 3, 2, 1, 1], tip: 'L’index s’allonge sur deux cordes. Roule-le un peu sur le côté, près de la frette.' },
  G7: { f: [3, 2, 0, 0, 0, 1], d: [3, 2, 0, 0, 0, 1], tip: 'L’escalier de Do, élargi. Il appelle naturellement Do.' },
  B7: { f: [X, 2, 1, 2, 0, 2], d: [0, 2, 1, 3, 0, 4], tip: 'Premier accord avec l’auriculaire. Il appelle Mi ou Mi mineur.' },
  C7: { f: [X, 3, 2, 3, 1, 0], d: [0, 3, 2, 4, 1, 0], tip: 'Do, plus l’auriculaire sur la 3e corde.' },
  Bm: { f: [X, X, 4, 4, 3, 2], d: [0, 0, 3, 4, 2, 1], tip: 'Version à quatre cordes, sans barré. Largement suffisante pour accompagner.' },
};
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], dim: [0, 3, 6], maj7: [0, 4, 7, 11] };

function parseChord(s) {
  let t = s.trim().replace(/♯/g, '#').replace(/♭/g, 'b');
  const fr = t.match(/^(do|r[ée]|mi|fa|sol|la|si)/i);
  if (fr && (fr[0].length > 1)) {
    const map = { do: 'C', re: 'D', ré: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
    t = map[fr[0].toLowerCase()] + t.slice(fr[0].length).replace(/^\s*dièse/i, '#').replace(/^\s*bémol/i, 'b').replace(/\s*min(eur)?/i, 'm').replace(/\s*maj(eur)?$/i, '');
  }
  const m = t.match(/^([A-G])([#b]?)([^/]*)(?:\/[A-G][#b]?)?$/);
  if (!m) return null;
  const root = m[1] + m[2]; let r = m[3], q, exact = !t.includes('/');
  if (!/^(m|min|-|M|maj|Maj|dim|°|o|ø|aug|\+|sus|add|\(|\d|6|7|9|$)[\w#b+()°ø-]*$/.test(r)) return null;
  if (r === '' || r === 'M' || r === 'maj') q = '';
  else if (/^(m|min|-)$/.test(r)) q = 'm';
  else if (r === '7') q = '7';
  else if (/^(m7|min7|-7)$/.test(r)) q = 'm7';
  else if (/^(dim|°|o)$/.test(r)) q = 'dim';
  else if (/^(maj7|M7|Maj7)$/.test(r)) q = 'maj7';
  else { // approximation assumée : on garde la couleur principale
    exact = false;
    if (/^(dim|°|o|ø|m7b5)/.test(r)) q = 'dim';
    else if (/^(maj|Maj|M)/.test(r)) q = '';
    else if (/^(m|min|-)/.test(r)) q = 'm';
    else if (/^(7|9|11|13)/.test(r)) q = '7';
    else q = '';
  }
  return { root, pc: PC[root], q, exact, name: NAMES[PC[root]] + q, src: s.trim() };
}
const transpose = (c, n) => { const pc = (((c.pc + n) % 12) + 12) % 12; return { ...c, pc, root: NAMES[pc], name: NAMES[pc] + c.q }; };

// Forme à jouer pour un accord : position ouverte si elle existe, sinon barré déplaçable
function shapeFor(name) {
  if (SHAPES[name]) return { name, ...SHAPES[name], open: true };
  const c = parseChord(name); if (!c) return null;
  const { pc, q } = c;
  if (q === 'maj7' || q === 'm7') { const b = pc + 'x'; const base = NAMES[pc] + (q === 'm7' ? 'm' : ''); if (SHAPES[base] && b) return { ...shapeFor(base), name, approx: base }; }
  const e = (pc - 4 + 12) % 12 || 12, a = (pc - 9 + 12) % 12 || 12, k = q === 'maj7' ? '' : q;
  const mk = (f, d) => ({ name, f, d, barre: true, tip: 'Accord barré ou déplaçable : hors parcours de base. Cherche d’abord une autre tonalité.', approx: q === 'maj7' ? NAMES[pc] : undefined });
  if (k === 'dim') return { ...mk([X, a, a + 1, a + 2, a + 1, X], [0, 1, 2, 4, 3, 0]) };
  const Ef = { '': [[e, e + 2, e + 2, e + 1, e, e], [1, 3, 4, 2, 1, 1]], m: [[e, e + 2, e + 2, e, e, e], [1, 3, 4, 1, 1, 1]], 7: [[e, e + 2, e, e + 1, e, e], [1, 3, 1, 2, 1, 1]], m7: [[e, e + 2, e, e, e, e], [1, 3, 1, 1, 1, 1]] };
  const Af = { '': [[X, a, a + 2, a + 2, a + 2, a], [0, 1, 2, 3, 4, 1]], m: [[X, a, a + 2, a + 2, a + 1, a], [0, 1, 3, 4, 2, 1]], 7: [[X, a, a + 2, a, a + 2, a], [0, 1, 3, 1, 4, 1]], m7: [[X, a, a + 2, a, a + 1, a], [0, 1, 3, 1, 2, 1]] };
  const [f, d] = e <= a ? Ef[k] : Af[k];
  return mk(f, d);
}
const shapeMidi = s => s.f.map((x, i) => x === null ? null : OPEN_GUITAR[i] + x);
const chordFr = n => { const c = parseChord(n); if (!c) return n; return noteFr(c.root) + ({ '': '', m: ' mineur', 7: ' 7', m7: ' mineur 7', dim: ' diminué', maj7: ' majeur 7' }[c.q]); };

// Rythmes : une lettre par croche. D bas, U haut, B basse, 1-3 cordes, . rien
const PATTERNS = {
  pas1: { m: 2, p: 'D...', n: 'Un coup par mesure' },
  pas2: { m: 2, p: 'D.D.', n: 'Un coup vers le bas par temps' },
  pas3: { m: 2, p: 'D.DU', n: 'Bas, bas-haut' },
  ronde: { m: 4, p: 'D.......', n: 'Un coup par mesure' },
  blanche: { m: 4, p: 'D...D...', n: 'Un coup tous les deux temps' },
  noire: { m: 4, p: 'D.D.D.D.', n: 'Un coup vers le bas par temps' },
  appel: { m: 4, p: 'D.D.D.DU', n: 'Quatre temps, avec une remontée à la fin' },
  croche: { m: 4, p: 'DUDUDUDU', n: 'Aller-retour continu' },
  feu: { m: 4, p: 'D.DUD.DU', n: 'Bas, bas-haut, bas, bas-haut' },
  folk: { m: 4, p: 'D.DU.UDU', n: 'Bas, bas-haut, (silence) haut-bas-haut' },
  arp4: { m: 4, p: 'B321B321', n: 'Arpège : pouce, index, majeur, annulaire' },
  valse1: { m: 3, p: 'D.D.D.', n: 'Trois coups vers le bas' },
  valse: { m: 3, p: 'B.D.D.', n: 'Basse, coup, coup' },
  valse2: { m: 3, p: 'D.DUDU', n: 'Valse avec remontées' },
  arp3: { m: 3, p: 'B32123', n: 'Arpège : pouce, index, majeur, annulaire, majeur, index' },
};

// Morceaux. Mesure : [accords, paroles, mélodie]. "D:2 A:1" = 2 temps de Ré puis 1 de La.
const saints = [
  ['-', 'Oh when the', 'r1 D4 F#4 G4'], ['D', 'saints', 'A4:4'], ['D', 'go marching', 'r1 D4 F#4 G4'], ['D', 'in,', 'A4:4'],
  ['D', 'oh when the', 'r1 D4 F#4 G4'], ['D', 'saints go', 'A4:2 F#4:2'], ['D', 'marching', 'D4:2 F#4:2'], ['A', 'in,', 'E4:4'],
  ['A', 'oh Lord I', 'r1 F#4 F#4 E4'], ['D', 'want to', 'D4:3 D4'], ['D', 'be in that', 'F#4:2 A4 A4'], ['G', 'number,', 'A4 G4:3'],
  ['G', 'when the', 'r2 F#4 G4'], ['D', 'saints go', 'A4:2 F#4:2'], ['D:2 A:2', 'marching', 'D4:2 E4:2'], ['D', 'in.', 'D4:4'], ['D', '', 'r4']];
const stille = [
  ['G', 'Stille', 'D4:1.5 E4:.5 D4'], ['G', 'Nacht,', 'B3:3'], ['G', 'heilige', 'D4:1.5 E4:.5 D4'], ['G', 'Nacht,', 'B3:3'],
  ['D', 'alles', 'A4:2 A4'], ['D', 'schläft,', 'F#4:3'], ['G', 'einsam', 'G4:2 G4'], ['G', 'wacht', 'D4:3'],
  ['C', 'nur das', 'E4:2 E4'], ['C', 'traute, hoch-', 'G4:1.5 F#4:.5 E4'], ['G', 'heilige', 'D4:1.5 E4:.5 D4'], ['G', 'Paar.', 'B3:3'],
  ['C', 'Holder', 'E4:2 E4'], ['C', 'Knabe im', 'G4:1.5 F#4:.5 E4'], ['G', 'lockigen', 'D4:1.5 E4:.5 D4'], ['G', 'Haar,', 'B3:3'],
  ['D', 'schlaf in', 'A4:2 A4'], ['D', 'himmlischer', 'C5:1.5 A4:.5 F#4'], ['G', 'Ruh,', 'G4:3'], ['G', '', 'B4:3'],
  ['G', 'schlaf in', 'G4 D4 B3'], ['D', 'himmlischer', 'D4:1.5 C4:.5 A3'], ['G', 'Ruh.', 'G3:3'], ['G', '', 'r3']];
// « Во поле берёза стояла », ronde traditionnelle : quatre phrases de trois mesures à deux temps par couplet.
// Le même cycle de trois mesures d'accords accompagne chaque phrase.
const BEREZA = {
  verses: [
    [['Во поле берёза стояла,', 'VO pa-lié bi-RIO-za sta-YA-la', 'Dans la plaine se dressait un bouleau,'],
      ['во поле кудрявая стояла,', 'VO pa-lié kou-DRIA-va-ya sta-YA-la', 'dans la plaine il se dressait, tout frisé,'],
      ['люли-люли, стояла.', 'LIOU-li LIOU-li sta-YA-la', 'liouli-liouli, il se dressait.']],
    [['Некому берёзу заломати,', 'NIÉ-ka-mou bi-RIO-zou za-la-MA-ti', 'Personne pour ployer le bouleau,'],
      ['некому кудряву заломати,', 'NIÉ-ka-mou kou-DRIA-vou za-la-MA-ti', 'personne pour ployer le frisé,'],
      ['люли-люли, заломати.', 'LIOU-li LIOU-li za-la-MA-ti', 'liouli-liouli, pour le ployer.']]],
  ly: ['Во поле бе-', 'рёза сто-', 'яла,', 'во поле ку-', 'дрявая сто-', 'яла,', 'люли-', 'люли, сто-', 'яла,', 'люли-', 'люли, сто-', 'яла.',
    'Некому бе-', 'рёзу зало-', 'мати,', 'некому ку-', 'дряву зало-', 'мати,', 'люли-', 'люли, зало-', 'мати,', 'люли-', 'люли, зало-', 'мати.'],
  ph: ['VO pa-lié bi-', 'RIO-za sta-', 'YA-la', 'VO pa-lié kou-', 'DRIA-va-ya sta-', 'YA-la', 'LIOU-li', 'LIOU-li sta-', 'YA-la', 'LIOU-li', 'LIOU-li sta-', 'YA-la',
    'NIÉ-ka-mou bi-', 'RIO-zou za-la-', 'MA-ti', 'NIÉ-ka-mou kou-', 'DRIA-vou za-la-', 'MA-ti', 'LIOU-li', 'LIOU-li za-la-', 'MA-ti', 'LIOU-li', 'LIOU-li za-la-', 'MA-ti'],
  mel: (() => {
    const a = 'B3:.5 B3:.5 B3:.5 B3:.5', b = 'B3:.5 B3:.5 D4:.5 B3:.5', long3 = 'A3 G3:.5 G3:.5', long4 = 'A3:.5 A3:.5 G3:.5 G3:.5', fin = 'F#3 E3', li = 'F#3 G3';
    return [a, long3, fin, b, long4, fin, li, long3, fin, li, long3, fin, a, long4, fin, b, long4, fin, li, long4, fin, li, long4, fin];
  })(),
};
const bereza = cycle => BEREZA.mel.map((m, i) => [cycle[i % 3], BEREZA.ly[i], m, BEREZA.ph[i]]);
const SONGS = [
  { id: 'frere-min', t: 'Frère Jacques, en mineur', by: 'Traditionnel. Mahler s’en sert ainsi dans sa 1re symphonie.', m: 4, bpm: 60, b: [
    ['Em', 'Frère Jacques,', 'E4 F#4 G4 E4'], ['Em', 'Frère Jacques,', 'E4 F#4 G4 E4'], ['Em', 'dormez-vous ?', 'G4 A4 B4:2'], ['Em', 'dormez-vous ?', 'G4 A4 B4:2'],
    ['Em', 'Sonnez les matines,', 'B4:.5 C5:.5 B4:.5 A4:.5 G4 E4'], ['Em', 'sonnez les matines,', 'B4:.5 C5:.5 B4:.5 A4:.5 G4 E4'], ['Em', 'ding, dang, dong,', 'E4 B3 E4:2'], ['Em', 'ding, dang, dong.', 'E4 B3 E4:2']] },
  { id: 'frere-maj', t: 'Frère Jacques', by: 'Traditionnel', m: 4, bpm: 66, b: [
    ['D', 'Frère Jacques,', 'D4 E4 F#4 D4'], ['D', 'Frère Jacques,', 'D4 E4 F#4 D4'], ['D', 'dormez-vous ?', 'F#4 G4 A4:2'], ['D', 'dormez-vous ?', 'F#4 G4 A4:2'],
    ['D', 'Sonnez les matines,', 'A4:.5 B4:.5 A4:.5 G4:.5 F#4 D4'], ['D', 'sonnez les matines,', 'A4:.5 B4:.5 A4:.5 G4:.5 F#4 D4'], ['D', 'ding, dang, dong,', 'D4 A3 D4:2'], ['D', 'ding, dang, dong.', 'D4 A3 D4:2']] },
  { id: 'joie', t: 'Ode à la joie', by: 'Beethoven, 9e symphonie (thème)', m: 4, bpm: 60, b: [
    ['D', '', 'F#4 F#4 G4 A4'], ['A', '', 'A4 G4 F#4 E4'], ['D', '', 'D4 D4 E4 F#4'], ['D:2 A:2', '', 'F#4:1.5 E4:.5 E4:2'],
    ['D', '', 'F#4 F#4 G4 A4'], ['A', '', 'A4 G4 F#4 E4'], ['D', '', 'D4 D4 E4 F#4'], ['A:2 D:2', '', 'E4:1.5 D4:.5 D4:2']] },
  { id: 'sailor', t: 'Drunken Sailor', by: 'Chant de marins traditionnel', m: 4, bpm: 66, b: [
    ['Em', 'What shall we do with the drunken sailor,', 'B4:.5 B4:.25 B4:.25 B4:.5 B4:.25 B4:.25 B4:.5 E4:.5 G4:.5 B4:.5'],
    ['D', 'what shall we do with the drunken sailor,', 'A4:.5 A4:.25 A4:.25 A4:.5 A4:.25 A4:.25 A4:.5 D4:.5 F#4:.5 A4:.5'],
    ['Em', 'what shall we do with the drunken sailor', 'B4:.5 B4:.25 B4:.25 B4:.5 B4:.25 B4:.25 B4:.5 C#5:.5 D5:.5 E5:.5'],
    ['D:2 Em:2', 'early in the morning?', 'D5:.5 B4:.5 A4:.5 F#4:.5 E4 E4'],
    ['Em', 'Hooray and up she rises,', 'B4 B4:.75 B4:.25 B4:.5 E4:.5 G4:.5 B4:.5'],
    ['D', 'hooray and up she rises,', 'A4 A4:.75 A4:.25 A4:.5 D4:.5 F#4:.5 A4:.5'],
    ['Em', 'hooray and up she rises', 'B4 B4:.75 B4:.25 B4:.5 C#5:.5 D5:.5 E5:.5'],
    ['D:2 Em:2', 'early in the morning.', 'D5:.5 B4:.5 A4:.5 F#4:.5 E4 E4']] },
  { id: 'anniv', t: 'Joyeux anniversaire', by: 'Mildred et Patty Hill (mélodie)', m: 3, bpm: 76, b: [
    ['-', 'Joyeux', 'r2 A3:.75 A3:.25'], ['D', 'anniver-', 'B3 A3 D4'], ['A', 'saire, joyeux', 'C#4:2 A3:.75 A3:.25'], ['A', 'anniver-', 'B3 A3 E4'], ['D', 'saire, joyeux', 'D4:2 A3:.75 A3:.25'],
    ['D', 'anniver-', 'A4 F#4 D4'], ['G', 'saire (prénom), joyeux', 'C#4 B3 G4:.75 G4:.25'], ['D:2 A:1', 'anniver-', 'F#4 D4 E4'], ['D', 'saire !', 'D4:3']] },
  { id: 'saints', t: 'When the Saints', by: 'Gospel traditionnel', m: 4, bpm: 84, b: saints },
  { id: 'lune', t: 'Au clair de la lune', by: 'Traditionnel', m: 4, bpm: 66, b: [
    ['G', 'Au clair de la', 'G4 G4 G4 A4'], ['G:2 D:2', 'lune, mon', 'B4:2 A4:2'], ['G:2 D:2', 'ami Pier-', 'G4 B4 A4 A4'], ['G', 'rot,', 'G4:4'],
    ['G', 'prête-moi ta', 'G4 G4 G4 A4'], ['G:2 D:2', 'plume pour', 'B4:2 A4:2'], ['G:2 D:2', 'écrire un', 'G4 B4 A4 A4'], ['G', 'mot.', 'G4:4'],
    ['D', 'Ma chandelle est', 'A4 A4 A4 A4'], ['A', 'morte, je', 'E4:2 E4:2'], ['A', 'n’ai plus de', 'A4 G4 F#4 E4'], ['D', 'feu.', 'D4:4'],
    ['G', 'Ouvre-moi ta', 'G4 G4 G4 A4'], ['G:2 D:2', 'porte, pour', 'B4:2 A4:2'], ['G:2 D:2', 'l’amour de', 'G4 B4 A4 A4'], ['G', 'Dieu.', 'G4:4']] },
  { id: 'grace', t: 'Amazing Grace', by: 'Paroles de John Newton, air traditionnel', m: 3, bpm: 76, b: [
    ['-', 'A-', 'r2 D4'], ['G', 'mazing', 'G4:2 B4:.5 G4:.5'], ['G', 'grace, how', 'B4:2 A4'], ['C', 'sweet the', 'G4:2 E4'], ['G', 'sound that', 'D4:2 D4'],
    ['G', 'saved a', 'G4:2 B4:.5 G4:.5'], ['G', 'wretch like', 'B4:2 A4'], ['D', 'me!', 'D5:3'], ['D', 'I', 'r2 B4'],
    ['G', 'once was', 'D5:2 B4'], ['G', 'lost, but', 'G4:2 D4'], ['C', 'now am', 'E4:2 G4:.5 E4:.5'], ['G', 'found, was', 'D4:2 D4'],
    ['G', 'blind, but', 'G4:2 B4:.5 G4:.5'], ['D', 'now I', 'B4:2 A4'], ['G', 'see.', 'G4:3'], ['G', '', 'r3']] },
  { id: 'green', t: 'Greensleeves', by: 'Air anglais du XVIe siècle', m: 3, bpm: 90, b: [
    ['-', 'A-', 'r2 A4'], ['Am', 'las, my', 'C5:2 D5'], ['Am', 'love, you', 'E5:1.5 F#5:.5 E5'], ['G', 'do me', 'D5:2 B4'], ['G', 'wrong to', 'G4:1.5 A4:.5 B4'],
    ['Am', 'cast me', 'C5:2 A4'], ['Am', 'off dis-', 'A4:1.5 G#4:.5 A4'], ['E', 'courteous-', 'B4:2 G#4'], ['E', 'ly, for', 'E4:2 A4'],
    ['Am', 'I have', 'C5:2 D5'], ['Am', 'loved you', 'E5:1.5 F#5:.5 E5'], ['G', 'well and', 'D5:2 B4'], ['G', 'long, de-', 'G4:1.5 A4:.5 B4'],
    ['Am', 'lighting', 'C5:1.5 B4:.5 A4'], ['E', 'in your', 'G#4:1.5 F#4:.5 G#4'], ['Am', 'company.', 'A4:3'], ['Am', '', 'A4:3'],
    ['C', 'Green-', 'G5:3'], ['C', 'sleeves was', 'G5:1.5 F#5:.5 E5'], ['G', 'all my', 'D5:2 B4'], ['G', 'joy,', 'G4:1.5 A4:.5 B4'],
    ['Am', 'Greensleeves', 'C5:2 A4'], ['Am', 'was my de-', 'A4:1.5 G#4:.5 A4'], ['E', 'light,', 'B4:2 G#4'], ['E', '', 'E4:3'],
    ['C', 'Green-', 'G5:3'], ['C', 'sleeves was my', 'G5:1.5 F#5:.5 E5'], ['G', 'heart of', 'D5:2 B4'], ['G', 'gold, and', 'G4:1.5 A4:.5 B4'],
    ['Am', 'who but my', 'C5:1.5 B4:.5 A4'], ['E', 'lady', 'G#4:1.5 F#4:.5 G#4'], ['Am', 'Greensleeves.', 'A4:3'], ['Am', '', 'r3']] },
  { id: 'stille-sol', t: 'Douce nuit, en Sol', by: 'Franz Gruber et Joseph Mohr (texte original allemand)', m: 3, bpm: 72, b: stille },
  { id: 'stille-do', t: 'Douce nuit, en Do', by: 'Le même air, transposé : il demande Fa', m: 3, bpm: 72, tr: ['stille-sol', 5] },
  { id: 'saints-do', t: 'When the Saints, en Do', by: 'Le même air, un ton plus bas : Do, Fa, Sol', m: 4, bpm: 84, tr: ['saints', -2] },
  // Le même chant russe en trois étapes ; up : demi-tons ajoutés à la mélodie seule
  { id: 'bereza-1', t: 'Le bouleau, un accord', by: '« Во поле берёза стояла », ronde russe traditionnelle', ru: 1, m: 2, bpm: 60, pat: 'pas1', b: bereza(['Em', 'Em', 'Em']) },
  { id: 'bereza-2', t: 'Le bouleau, deux accords', by: '« Во поле берёза стояла », avec Ré au milieu de chaque phrase', ru: 1, m: 2, bpm: 50, pat: 'pas1', b: bereza(['Em', 'D', 'Em']) },
  { id: 'bereza-3', t: 'Le bouleau, trois accords', by: '« Во поле берёза стояла », une quarte plus haut', ru: 1, m: 2, bpm: 46, pat: 'pas1', up: 5, b: bereza(['Am', 'Dm', 'E:1 Am:1']) },
  // Pop : suite d'accords principale, simplifiée et transposée si besoin, sans paroles ni mélodie
  { id: 'p-loved', t: 'Someone You Loved', by: 'Lewis Capaldi. Sans le pont.', pop: 1, m: 4, bpm: 66, x: '[Couplet]\nG D Em C G D Em C\n[Refrain]\nG D Em C G D Em C' },
  { id: 'p-yours', t: 'I’m Yours', by: 'Jason Mraz. Suite principale.', pop: 1, m: 4, bpm: 66, x: 'G D Em C G D Em C' },
  { id: 'p-perfect', t: 'Perfect', by: 'Ed Sheeran. Chaque temps se balance en trois ; ici, un coup par temps suffit.', pop: 1, m: 4, bpm: 60, x: '[Couplet]\nG Em C D G Em C D\n[Refrain]\nG Em C D G Em C D\n[Pont]\n| Em C | G D | Em C | G D | Em C | G D | G D Em D | C D |' },
  { id: 'p-riptide', t: 'Riptide', by: 'Vance Joy. Couplet et refrain, sans le pont.', pop: 1, m: 4, bpm: 69, x: '[Couplet]\nAm G C C Am G C C\n[Refrain]\nAm G C C Am G C C' },
  { id: 'p-shallow', t: 'Shallow', by: 'Lady Gaga et Bradley Cooper. Sans le pont, basses simplifiées.', pop: 1, m: 4, bpm: 66, x: '[Couplet]\n| Em | D G | C | G D | Em | D G | C | G D |\n[Refrain]\n| Am | D | G D | Em | Am | D | G D | Em |' },
  { id: 'p-balance', t: 'Balance ton quoi', by: 'Angèle. Couplet et refrain, sans le pont.', pop: 1, m: 4, bpm: 69, x: '[Couplet]\nDm G C Am Dm G C Am\n[Refrain]\nDm G C Am Dm G C Am' },
  { id: 'p-flowers', t: 'Flowers', by: 'Miley Cyrus. Suite principale simplifiée.', pop: 1, m: 4, bpm: 69, x: 'Am Dm G C Am Dm G C' },
  { id: 'p-danse', t: 'Dernière danse', by: 'Indila. Même suite du début à la fin, transposée pour éviter les barrés.', pop: 1, m: 4, bpm: 69, x: '[Couplet]\nAm Dm C E Am Dm C E\n[Refrain]\nAm Dm C E Am Dm C E' },
  { id: 'p-lethergo', t: 'Let Her Go', by: 'Passenger. Refrain puis couplet.', pop: 1, m: 4, bpm: 66, x: '[Refrain]\nF C G Am F C G G\n[Couplet]\nAm F G Em Am F G G' },
  // grilles d'étude : enchaînements courants, sans mélodie
  { id: 'g-4', t: 'Les quatre accords', by: 'Suite très répandue dans la pop', grid: 1, m: 4, bpm: 66, g: 'G D Em C G D Em C' },
  { id: 'g-doo', t: 'Ballade années 50', by: 'Suite très répandue', grid: 1, m: 4, bpm: 66, g: 'C Am Dm G C Am Dm G' },
  { id: 'g-min', t: 'Mineur classique', by: 'Suite très répandue', grid: 1, m: 4, bpm: 60, g: 'Am Dm E Am Am Dm E Am' },
  { id: 'g-blues', t: 'Blues en La, 12 mesures', by: 'Structure traditionnelle', grid: 1, m: 4, bpm: 72, g: 'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7' },
  { id: 'g-pop', t: 'Mineur moderne', by: 'Suite très répandue', grid: 1, m: 4, bpm: 69, g: 'Am F C G Am F C G' },
  { id: 'g-rising', t: 'House of the Rising Sun', by: 'Traditionnel américain, grille seule, à jouer en arpège', grid: 1, m: 3, bpm: 96, g: 'Am C D F Am C E E Am C D F Am E Am E' },
  { id: 'g-anda', t: 'Descente andalouse', by: 'Enchaînement traditionnel', grid: 1, m: 4, bpm: 72, g: 'Am G F E Am G F E' },
  { id: 'g-sept', t: 'Chaîne de septièmes', by: 'Enchaînement d’étude', grid: 1, m: 4, bpm: 66, g: 'C C7 F G7 C C7 F G7' },
  { id: 'g-si7', t: 'Si 7 vers Mi mineur', by: 'Enchaînement d’étude', grid: 1, m: 4, bpm: 66, g: 'Em B7 Em Am Em B7 Em Em' },
  { id: 'g-bm', t: 'Pop en Ré', by: 'Suite très répandue', grid: 1, m: 4, bpm: 69, g: 'D A Bm G D A Bm G' },
];
const NOTE = s => { const m = s.match(/^([A-G][#b]?)(\d)$/); return PC[m[1]] + 12 * (+m[2] + 1); };
function parseCells(str, beats) { // -> [{c, n}] accords et nombre de temps
  if (str === '-') return [{ c: null, n: beats }];
  const p = str.trim().split(/\s+/);
  if (p[0].includes(':')) return p.map(x => { const [c, n] = x.split(':'); return { c, n: +n }; });
  if (p.length > beats) return null;
  const base = Math.floor(beats / p.length); let extra = beats - base * p.length;
  return p.map(c => ({ c, n: base + (extra-- > 0 ? 1 : 0) }));
}
function parseMel(str) {
  if (!str) return [];
  let t = 0; const out = [];
  for (const x of str.split(' ')) {
    if (x[0] === 'r') { t += +x.slice(1); continue; }
    const [n, d] = x.split(':'); const len = d ? +d : 1; out.push({ t, len, m: NOTE(n) }); t += len;
  }
  out.total = t; return out;
}
function songBars(s) {
  if (s.tr) {
    const [id, n] = s.tr;
    return songBars(SONGS.find(x => x.id === id)).map(b => ({ ...b, cells: b.cells.map(c => ({ ...c, c: c.c && transpose(parseChord(c.c), n).name })), mel: b.mel.map(x => ({ ...x, m: x.m + n })) }));
  }
  if (s.x) return parseGrid(s.x, s.m, 0).bars;
  if (s.g) return s.g.split(' ').map(c => ({ cells: [{ c, n: s.m }], ly: '', mel: [] }));
  return s.b.map(([c, ly, mel, ph]) => ({ cells: parseCells(c, s.m), ly, ph, mel: parseMel(mel).map(n => ({ ...n, m: n.m + (s.up || 0) })) }));
}
const barChords = bars => [...new Set(bars.flatMap(b => b.cells.map(c => c.c)).filter(Boolean))];

// Grille libre saisie par la personne : barres | ou retours à la ligne ; % répète la mesure
function parseGrid(txt, beats, shift) {
  const bars = [], bad = [];
  let section = '';
  for (const line of txt.split(/\n/)) {
    const h = line.match(/^\s*\[(.+)\]\s*$/); if (h) { section = h[1]; continue; }
    const parts = line.includes('|') ? line.split('|') : line.trim().split(/\s+(?=\S)/);
    for (const raw of parts) {
      const p = raw.trim(); if (!p) continue;
      if (p === '%' && bars.length) { bars.push({ ...bars[bars.length - 1], ly: '' }); continue; }
      const toks = p.split(/[\s]+/), cs = [];
      for (const k of toks) { const c = parseChord(k); if (c) cs.push(transpose(c, shift).name); else bad.push(k); }
      if (!cs.length) continue;
      const cells = parseCells(cs.join(' '), beats);
      if (!cells) { bad.push(p); continue; }
      bars.push({ cells, ly: section, mel: [] }); section = '';
    }
  }
  return { bars, bad };
}

// Parcours : 26 étapes. n nouveaux accords, p paire à travailler, k changements visés en une minute
const PHASES = [['Faire sonner', 0, 3], ['Accompagner', 4, 11], ['Trouver le groove', 12, 19], ['Voler de ses ailes', 20, 25]];
const WEEKS = [
  { t: 'Un premier accord qui sonne', n: ['Em'], p: ['Em', 'Em'], k: 15, r: 'ronde', s: 'frere-min', g: 'Tenir l’instrument, l’accorder, faire sonner Mi mineur corde par corde.', w: 'Lève puis repose toute la main : c’est le geste de base de tous les changements.' },
  { t: 'Le deuxième accord', n: ['D'], p: ['Em', 'D'], k: 15, r: 'blanche', s: 'frere-maj', g: 'Poser Ré et passer de Mi mineur à Ré.', w: 'Écoute la différence entre mineur et majeur sur le même air : ton oreille de pianiste la connaît déjà.' },
  { t: 'Changer sans s’arrêter', n: ['A'], p: ['D', 'A'], k: 20, r: 'noire', s: 'joie', g: 'Garder la pulsation, même si l’accord n’est pas parfait.', w: 'Règle d’or de l’accompagnement : la main droite ne s’arrête jamais. Un accord raté se pardonne, un trou s’entend.' },
  { t: 'Ta première vraie chanson', n: [], p: ['Em', 'D'], k: 25, r: 'noire', s: 'sailor', g: 'Consolider trois accords et jouer un chant de marins en entier.', w: 'Semaine sans nouveauté : c’est là que les gestes se stabilisent.' },
  { t: 'Sol, et tout s’ouvre', n: ['G'], p: ['G', 'D'], k: 20, r: 'noire', s: 'saints', g: 'Avec Sol, Ré et La, tu tiens déjà une tonalité complète.', w: 'Ré, Sol, La : I, IV, V en Ré majeur. La même logique qu’au piano.', s2: 'anniv' },
  { t: 'Do', n: ['C'], p: ['G', 'C'], k: 20, r: 'noire', s: 'grace', s2: 'p-yours', g: 'Le grand écart de Do, et une mesure à trois temps.', w: 'Regarde quel doigt arrive en dernier : c’est lui qu’il faut poser en premier pendant quelques jours.' },
  { t: 'La mineur, presque gratuit', n: ['Am'], p: ['C', 'Am'], k: 30, r: 'appel', s: 'p-riptide', g: 'Changer en gardant deux doigts en place.', w: 'Doigts pivots : avant chaque changement, demande-toi ce qui peut rester posé.', s2: 'p-shallow' },
  { t: 'Quatre accords, des centaines de chansons', n: [], p: ['Em', 'C'], k: 25, r: 'appel', s: 'p-loved', s2: 'p-perfect', g: 'Enchaîner Sol, Ré, Mi mineur, Do sans s’arrêter.', w: 'Première lecture de grilles inconnues : c’est exactement ton objectif final, en version lente.', read: 1 },
  { t: 'Mi majeur', n: ['E'], p: ['Am', 'E'], k: 30, r: 'valse1', s: 'green', g: 'Une même main, décalée d’une corde.', w: 'Sol dièse dans Mi majeur : la sensible qui ramène vers La mineur.' },
  { t: 'Ré mineur', n: ['Dm'], p: ['Dm', 'Am'], k: 25, r: 'noire', s: 'g-min', g: 'Compléter la famille mineure : La mineur, Ré mineur, Mi.', w: 'Tu connais maintenant huit accords. Aucun autre n’est nécessaire pour accompagner beaucoup de chansons.', s2: 'p-balance' },
  { t: 'La main qui remonte', n: [], p: ['G', 'D'], k: 30, r: 'croche', s: 'lune', s2: 'p-perfect', g: 'Gratter vers le haut, en touchant seulement les cordes aiguës.', w: 'Le poignet balance comme un pendule, y compris quand il ne touche rien.' },
  { t: 'Bilan du premier trimestre', n: [], p: ['G', 'C'], k: 35, r: 'feu', s: 'p-danse', s2: 'p-loved', g: 'Rejouer, choisir, s’enregistrer.', w: 'Enregistre-toi une minute avec ton téléphone. Tu la réécouteras en semaine 26.', read: 1 },
  { t: 'Le blues et ses septièmes', n: ['A7', 'E7', 'D7'], p: ['A7', 'D7'], k: 25, r: 'appel', s: 'g-blues', g: 'Trois accords faciles, une forme de douze mesures.', w: 'La septième crée une tension. Dans une grille, tu peux souvent remplacer La 7 par La si tu es en retard.' },
  { t: 'Le rythme passe-partout', n: [], p: ['C', 'G'], k: 35, r: 'folk', s: 'p-flowers', s2: 'p-riptide', g: 'Bas, bas-haut, (silence) haut-bas-haut.', w: 'Dis-le à voix haute avant de le jouer. Le silence du 3e temps se joue : la main descend sans toucher.' },
  { t: 'La valse', n: [], p: ['G', 'C'], k: 40, r: 'valse', s: 'stille-sol', g: 'Séparer la basse et l’accord, comme une main gauche de piano.', w: 'Vise la note la plus grave de l’accord, puis deux coups légers sur les aigus.' },
  { t: 'Les arpèges', n: [], p: ['Am', 'E'], k: 40, r: 'arp3', s: 'green', g: 'Un doigt par corde : pouce, index, majeur, annulaire.', w: 'Tes doigts de pianiste sont déjà indépendants. Laisse-les au repos sur les cordes avant de jouer.' },
  { t: 'Fa, sans se faire mal', n: ['Fmaj7', 'F'], p: ['C', 'Fmaj7'], k: 25, r: 'noire', s: 'saints-do', g: 'Fa majeur 7 d’abord, puis le petit Fa à quatre cordes.', w: 'Fa décourage beaucoup de débutants. Fa majeur 7 suffit presque toujours : avance avec lui.', s2: 'p-lethergo' },
  { t: 'Fa en situation', n: [], p: ['Am', 'F'], k: 25, r: 'arp3', s: 'g-rising', g: 'Un grand classique en arpège.', w: 'Deux semaines sur Fa, c’est voulu. Il lui faut du temps, pas de la force.', s2: 'g-pop' },
  { t: 'Les accords qui appellent', n: ['G7', 'B7', 'C7'], p: ['G7', 'C'], k: 30, r: 'feu', s: 'g-sept', s2: 'g-anda', g: 'Sol 7 vers Do, Si 7 vers Mi, Do 7 vers Fa.', w: 'Dominante vers tonique : tu l’as entendue mille fois au piano.', read: 1 },
  { t: 'Si mineur et deuxième bilan', n: ['Bm'], p: ['Bm', 'G'], k: 25, r: 'folk', s: 'g-bm', g: 'La version à quatre cordes, sans barré.', w: 'Avec Si mineur et Fa simplifiés, tu couvres l’essentiel des tonalités de Do, Sol et Ré.', read: 1 },
  { t: 'Une chanson à toi', n: [], p: ['C', 'F'], k: 30, r: 'folk', s: 'mine', g: 'Ajouter la grille d’une chanson que tu aimes et la monter lentement.', w: 'Choisis quatre accords connus ou moins. Commence par les refrains.' },
  { t: 'Jouer avec un disque', n: [], p: ['D', 'Bm'], k: 30, r: 'folk', s: 'mine', g: 'Convertir les accords pour être juste avec un enregistrement.', w: 'Ton guitalele sonne une quarte plus haut qu’une guitare. L’appli convertit la grille quand tu choisis « avec un disque ».' },
  { t: 'Chanter et jouer', n: [], p: ['G', 'Em'], k: 40, r: 'blanche', s: 'p-loved', s2: 'grace', g: 'Parler les paroles en rythme, puis les chanter.', w: 'Reviens à un seul coup par accord quand tu ajoutes la voix. Tu remettras le rythme ensuite.' },
  { t: 'Les accords inconnus', n: [], p: ['B7', 'Em'], k: 25, r: 'feu', s: 'g-si7', s2: 'g-anda', g: 'Simplifier : garder la note principale et la couleur majeure ou mineure.', w: 'Do majeur 9, Do sus 2, Do sur Mi : joue Do. Personne ne t’arrêtera.', read: 1 },
  { t: 'Une grille, tout de suite', n: [], p: ['F', 'G'], k: 30, r: 'folk', s: 'mine', g: 'Lire une grille jamais vue, une minute de préparation, puis jouer.', w: 'Repère d’abord les accords, puis le changement le plus difficile. Travaille-le seul avant de tout jouer.', read: 1 },
  { t: 'Le mini-concert', n: [], p: ['G', 'C'], k: 45, r: 'folk', s: 'mine', g: 'Trois chansons d’affilée devant quelqu’un, ou devant ton téléphone.', w: 'Réécoute l’enregistrement de la semaine 12. Puis choisis la suite.', read: 1 },
];
const knownAt = w => WEEKS.slice(0, w + 1).flatMap(x => x.n);

// Détection de hauteur (algorithme YIN, de Cheveigné et Kawahara, 2002)
function yin(buf, sr, fmin = 70, fmax = 700) {
  const W = Math.floor(buf.length / 2), tMax = Math.min(W - 2, Math.floor(sr / fmin)), tMin = Math.floor(sr / fmax);
  let e = 0; for (let i = 0; i < buf.length; i++) e += buf[i] * buf[i];
  const rms = Math.sqrt(e / buf.length); if (rms < 0.004) return null;
  const d = new Float32Array(tMax + 2); let run = 0; d[0] = 1;
  for (let t = 1; t <= tMax + 1; t++) {
    let s = 0; for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + t]; s += x * x; }
    run += s; d[t] = run ? s * t / run : 1;
  }
  for (let t = tMin; t <= tMax; t++) if (d[t] < 0.15) {
    while (t + 1 <= tMax && d[t + 1] < d[t]) t++;
    const a = d[t - 1], b = d[t], c = d[t + 1], den = a + c - 2 * b;
    return { f: sr / (t + (den ? (a - c) / (2 * den) : 0)), clarity: 1 - b, rms };
  }
  return null;
}
// Première semaine où tous les accords d'un morceau sont connus
const unlockAt = s => { const cs = barChords(songBars(s)); return WEEKS.findIndex((_, w) => cs.every(c => knownAt(w).includes(c))); };
if (typeof module !== 'undefined') module.exports = { BEREZA, unlockAt, OPEN_GUITAR, SHAPES, QUAL, PC, NAMES, parseChord, transpose, shapeFor, shapeMidi, PATTERNS, SONGS, songBars, barChords, parseGrid, WEEKS, PHASES, knownAt, yin, NOTE, chordFr, parseCells };
