// 出題の生成。各問題は表示用の色配列・選択肢・正解番号を持つ。
import * as C from './cube.js';
import { BlockSolver, trackedSolved, trackedApply, colorsOf } from './solver.js';
import { CMLL_ALGS, CMLL_SETS, OCLL_REF } from './cmll.js';

const AUFS = ['', 'U', 'U2', "U'"];
const FACE_MOVES = C.expandMoveSet(['U', 'D', 'R', 'L', 'F', 'B']);
const FB_MOVES = C.expandMoveSet(['U', 'D', 'R', 'L', 'F', 'B', 'M', 'r']);
const SB_MOVES = C.expandMoveSet(['U', 'R', 'r', 'M']);
const LSE_MOVES = C.expandMoveSet(['U', 'M']);

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const parse = (s) => (s ? C.parseAlg(s) : []);

// ---------- CMLL ----------
const UC = C.piecesStickers(C.U_CORNERS);
const CORNER_POS = C.U_CORNERS.map((n) => C.piecesStickers([n]));

function oriKey(state) {
  let best = null;
  for (const a of AUFS) {
    const s = C.applyAlg(state, parse(a));
    const k = CORNER_POS.map((st) => st.map((i) => (s[i] === 0 ? C.STICKERS[i].face : '')).join('')).join('-');
    if (best === null || k < best) best = k;
  }
  return best;
}

// 持ち替え 24 通り(手順に x / y / z が含まれる場合の補正用)
const ROTATIONS = (() => {
  const out = [];
  const seen = new Set();
  let frontier = [[]];
  while (frontier.length) {
    const next = [];
    for (const seq of frontier) {
      const k = C.applyAlg(C.solved(), seq).join('');
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(seq);
      for (const r of ['x', 'y', 'z']) next.push([...seq, r]);
    }
    frontier = next;
  }
  return out;
})();

// F2B が揃う向きへの持ち替え(なければ null)
function f2bRotation(state) {
  return ROTATIONS.find((q) => C.isSolvedAt(C.applyAlg(state, q), C.F2B_STICKERS)) || null;
}

// F2B が揃う向きに持ち替えた状態を返す(揃わなければ null)
function orientF2B(state) {
  const q = f2bRotation(state);
  return q ? C.applyAlg(state, q) : null;
}

// 手順の逆で作った盤面から CMLL ケースの識別子を求める(手順前後の AUF は同一視)
function caseKeyOfInverse(inv) {
  let best = null;
  for (const b of AUFS) {
    const s0 = orientF2B(C.applyAlg(C.applyAlg(C.solved(), parse(b)), inv));
    if (!s0) return null;
    for (const a of AUFS) {
      const s = C.applyAlg(s0, parse(a));
      const k = UC.map((i) => s[i]).join('');
      if (best === null || k < best) best = k;
    }
  }
  return best;
}

const SET_BY_ORI = {};
for (const [name, alg] of Object.entries(OCLL_REF)) {
  SET_BY_ORI[oriKey(C.applyAlg(C.solved(), C.invertAlg(parse(alg))))] = name;
}

export const CMLL_CASES = CMLL_ALGS.map((alg) => {
  const moves = C.parseAlg(alg);
  const inv = C.invertAlg(moves);
  const set = SET_BY_ORI[oriKey(C.applyAlg(C.solved(), inv))];
  return { alg, moves, inv, set, key: caseKeyOfInverse(inv) };
});
const CASE_BY_KEY = new Map(CMLL_CASES.map((c) => [c.key, c]));

// 貼り付けられた手順がどの CMLL ケースを解くか。読めない・F2B が崩れる・CMLL でない場合は理由を返す。
// 実際にその盤面(F2B は左右)に手順をかけて確かめる。最後の持ち替えと前後の AUF は許す。
const cornersUpToAuf = (s) => AUFS.some((a) => C.isSolvedAt(C.applyAlg(s, parse(a)), UC));
// CMLL まで終わったか(持ち替え・M 列のずれ・最後の AUF は問わない)
export const cmllDone = (state) => {
  const s = orientF2B(state);
  return !!s && cornersUpToAuf(s);
};

// CMLL をバーチャルキューブで揃える(パソコンのキーボード操作)。盤面は CMLL の出題と同じ
function genCmllSolve(opts) {
  const p = genCmll(opts);
  const random = opts.auf === 'random';
  const auf = random ? p.aufAnswers[0] : '';
  return {
    ...p,
    drill: random ? 'cmllSolveAuf' : 'cmllSolve',
    solveCube: true,
    aufAnswers: null,
    choices: null,
    answer: null,
    prompt: random ? 'キーボードでCMLLを揃えてください(手順の前のAUFも自分で)' : 'キーボードでCMLLを揃えてください',
    revealAlg: [...(auf ? [auf] : []), ...C.parseAlg(p.alg)].join(' '),
  };
}

export function solvesCase(c, moves) {
  const P = C.applyAlg(C.solved(), c.inv);
  return AUFS.some((a) => {
    const s = orientF2B(C.applyAlg(C.applyAlg(P, parse(a)), moves));
    return s && cornersUpToAuf(s);
  });
}

export function identifyCmll(text) {
  let moves;
  try { moves = C.parseAlg(text); } catch (e) { return { error: e.message }; }
  if (!moves.length) return { error: '手順が空です' };
  const c = CMLL_CASES.find((k) => solvesCase(k, moves));
  if (c) return { case: c, moves };
  if (!orientF2B(C.applyAlg(C.solved(), moves))) return { error: 'F2B(左右のブロック)が崩れる手順です' };
  return { error: 'どのCMLLケースも解けない手順です' };
}

const counters = {};
for (const c of CMLL_CASES) {
  counters[c.set] = (counters[c.set] || 0) + 1;
  c.name = `${c.set} ${counters[c.set]}`;
}

// ---------- ソルバー(遅延生成) ----------
let fbSolver = null, sbSolver = null;
const getFb = () => (fbSolver ||= new BlockSolver(C.FB_PIECES, FB_MOVES, [[0, 1, 2, 3], [0, 1, 2, 4]]));
const getSb = () => (sbSolver ||= new BlockSolver(C.SB_PIECES, SB_MOVES, [[0, 1, 2, 3], [0, 1, 2, 4]]));

// 正解の手順を 1 手だけ変えた、同じ手数の誤答を作る
function distractors(correct, moveSet, isSolved, count) {
  const out = [];
  const seen = new Set([correct.join(' ')]);
  for (let tries = 0; out.length < count && tries < 500; tries++) {
    const d = correct.slice();
    const k = Math.floor(Math.random() * d.length);
    const prev = d[k - 1], next = d[k + 1];
    const cand = moveSet.filter((m) => {
      const b = C.MOVES[m].base;
      return m !== d[k] && (!prev || C.MOVES[prev].base !== b) && (!next || C.MOVES[next].base !== b);
    });
    if (!cand.length) continue;
    d[k] = pick(cand);
    // 2 か所変える誤答も混ぜて、見た目が似すぎないようにする
    if (tries % 3 === 2 && d.length > 3) {
      const k2 = (k + 1 + Math.floor(Math.random() * (d.length - 1))) % d.length;
      const c2 = moveSet.filter((m) => m !== d[k2]
        && (!d[k2 - 1] || C.MOVES[d[k2 - 1]].base !== C.MOVES[m].base)
        && (!d[k2 + 1] || C.MOVES[d[k2 + 1]].base !== C.MOVES[m].base));
      if (c2.length) d[k2] = pick(c2);
    }
    const s = d.join(' ');
    if (seen.has(s) || isSolved(d)) continue;
    seen.add(s);
    out.push(d);
  }
  return out;
}

function buildChoices(correctLabel, wrongLabels, extra = {}) {
  const items = shuffle([{ label: correctLabel, ok: true, ...extra.correct }, ...wrongLabels.map((l) => ({ label: l, ok: false }))]);
  return { choices: items.map(({ label, sub }) => ({ label, sub })), answer: items.findIndex((i) => i.ok) };
}

// ---------- 各ドリル ----------
function genBlock(kind, opts) {
  const solver = kind === 'fb' ? getFb() : getSb();
  const moveSet = kind === 'fb' ? FB_MOVES : SB_MOVES;
  const goalStickers = kind === 'fb' ? C.FB_STICKERS : C.F2B_STICKERS;
  const [minLen, maxLen] = opts.range || [1, 20];
  for (let attempt = 0; attempt < 200; attempt++) {
    const scramble = kind === 'fb'
      ? C.randomMoves(FACE_MOVES, 25)
      : C.randomMoves(SB_MOVES, 30);
    const tracked = trackedApply(trackedSolved(), scramble);
    const sols = solver.solve(tracked, { maxSolutions: 6 });
    if (!sols.length) continue;
    const len = sols[0].length;
    if (len < minLen || len > maxLen) continue;
    const colors = colorsOf(tracked);
    const correct = sols[0];
    const isSolved = (m) => C.isSolvedAt(C.applyAlg(colors, m), goalStickers);
    const wrong = distractors(correct, moveSet, isSolved, 3);
    if (wrong.length < 3) continue;
    const { choices, answer } = buildChoices(correct.join(' '), wrong.map((w) => w.join(' ')));
    return {
      drill: kind,
      colors,
      scramble: scramble.join(' '),
      prompt: kind === 'fb' ? 'ファーストブロックを最短で揃える手順は?' : 'セカンドブロックを最短で揃える手順は?',
      choices,
      answer,
      caseKey: `len${len}`,
      explain: `最短 ${len} 手。` + (sols.length > 1 ? `別解: ${sols.slice(1, 3).map((s) => s.join(' ')).join(' / ')}` : ''),
    };
  }
  throw new Error('問題を生成できませんでした');
}

// 苦手優先: 正答率が低いケースや未出題のケースほど出やすくする
function pickWeighted(pool, stats) {
  const w = pool.map((c) => {
    const s = stats[c.name];
    if (!s || !s.n) return 2;
    return 0.5 + 4 * (1 - s.correct / s.n);
  });
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
  return pool[pool.length - 1];
}

function genCmll(opts) {
  const sets = opts.sets && opts.sets.length ? opts.sets : CMLL_SETS;
  const pool = CMLL_CASES.filter((c) => sets.includes(c.set) && (!opts.only || opts.only.includes(c.name)));
  let target;
  if (opts.forceCase) target = CMLL_CASES.find((c) => c.name === opts.forceCase);
  else if (opts.stats) target = pickWeighted(pool, opts.stats);
  else target = pick(pool);
  const algText = opts.algOf ? opts.algOf(target) : target.alg;
  const algMoves = C.parseAlg(algText);
  const lse = C.randomMoves(LSE_MOVES, 16);
  // LSE をかき混ぜた後、コーナーを揃った向きに戻しておく
  const align = AUFS.find((a) => C.isSolvedAt(C.applyAlg(C.solved(), [...lse, ...parse(a)]), UC));
  const setup = [...lse, ...parse(align)];
  // CMLL後のAUF: 手順を回した後のコーナーがずれた状態で終わるようにする
  if (opts.postAuf) setup.push(...parse(pick(AUFS)));
  if (opts.auf === 'random') {
    setup.push(...target.inv, ...parse(pick(AUFS)));
  } else {
    // AUF なし: 出題に使う手順をそのままかければ解ける向きで出す
    setup.push(...C.invertAlg(algMoves));
    setup.push(...f2bRotation(C.applyAlg(C.solved(), setup)));
  }
  // M 列を回してセンターを揃える(コーナーには影響しない)
  const fix = ['M', 'M2', "M'"].find((m) => C.applyAlg(C.solved(), [...setup, m])[4] === 0);
  if (C.applyAlg(C.solved(), setup)[4] !== 0) setup.push(fix);
  const colors = C.applyAlg(C.solved(), setup);
  // 手順の前に必要な AUF(対称なケースでは複数ありうる)
  const aufAnswers = AUFS.filter((a) => {
    const st = orientF2B(C.applyAlg(C.applyAlg(colors, parse(a)), algMoves));
    return st && cornersUpToAuf(st);
  });
  let others = pool.filter((c) => c !== target);
  // 同じセットの別ケースを優先して紛らわしくする
  const same = shuffle(others.filter((c) => c.set === target.set));
  const diff = shuffle(others.filter((c) => c.set !== target.set));
  if (pool.length < 4) {
    others = shuffle(CMLL_CASES.filter((c) => c !== target));
  } else {
    others = [...same, ...diff];
  }
  const wrong = others.slice(0, 3);
  const items = shuffle([target, ...wrong]);
  return {
    drill: opts.auf === 'random' ? 'cmllAuf' : 'cmll',
    colors,
    scramble: setup.join(' '),
    prompt: opts.auf === 'random' ? 'AUFと手順を選んでください' : 'このCMLLを解く手順は?',
    aufAnswers: opts.auf === 'random' ? aufAnswers : null,
    choices: items.map((c) => ({ label: opts.algOf ? opts.algOf(c) : c.alg, sub: c.set })),
    answer: items.indexOf(target),
    caseKey: target.name,
    alg: algText,
    explain: `${target.set}セット: ${opts.auf === 'random' ? `${aufAnswers.map((a) => a || 'AUFなし').join(' / ')} → ` : ''}${algText}`,
  };
}

// LSE の EO: 向きが揃っているか
const LSE_EDGES = ['UF', 'UB', 'UL', 'UR', 'DF', 'DB'].map((n) => C.piecesStickers([n]));
function eoDone(colors) {
  let s = colors;
  const uc = s[4];
  if (uc !== 0 && uc !== 3) s = C.applyAlg(s, ['M']);
  return LSE_EDGES.every((st) => st.every((i) => {
    const col = s[i];
    if (col !== 0 && col !== 3) return true;
    const f = C.STICKERS[i].face;
    return f === 0 || f === 3;
  }));
}

function solveEo(colors, maxDepth = 12) {
  const sols = [];
  const path = [];
  const rec = (s, d, prevBase) => {
    if (sols.length >= 4) return;
    if (d === 0) { if (eoDone(s)) sols.push(path.slice()); return; }
    for (const m of LSE_MOVES) {
      if (C.MOVES[m].base === prevBase) continue;
      path.push(m);
      rec(C.applyMove(s, m), d - 1, C.MOVES[m].base);
      path.pop();
    }
  };
  for (let d = 0; d <= maxDepth && !sols.length; d++) rec(colors, d, null);
  return sols;
}

function badCount(colors) {
  return LSE_EDGES.filter((st) => st.some((i) => {
    const col = colors[i];
    return (col === 0 || col === 3) && C.STICKERS[i].face !== 0 && C.STICKERS[i].face !== 3;
  })).length;
}

function genEo(opts) {
  const [minLen, maxLen] = opts.range || [1, 20];
  for (let attempt = 0; attempt < 200; attempt++) {
    const setup = C.randomMoves(LSE_MOVES, 18);
    const colors = C.applyAlg(C.solved(), setup);
    if (eoDone(colors)) continue;
    const sols = solveEo(colors);
    const len = sols[0].length;
    if (len < minLen || len > maxLen) continue;
    const wrong = distractors(sols[0], LSE_MOVES, (m) => eoDone(C.applyAlg(colors, m)), 3);
    if (wrong.length < 3) continue;
    const { choices, answer } = buildChoices(sols[0].join(' '), wrong.map((w) => w.join(' ')));
    return {
      drill: 'eo',
      colors,
      scramble: setup.join(' '),
      prompt: 'EO(エッジの向き)を最短で揃える手順は?',
      choices,
      answer,
      caseKey: `bad${badCount(colors)}-len${len}`,
      explain: `最短 ${len} 手。` + (sols.length > 1 ? `別解: ${sols.slice(1, 3).map((s) => s.join(' ')).join(' / ')}` : ''),
    };
  }
  throw new Error('問題を生成できませんでした');
}

// ---------- CMLL 後の EO ----------
export const LSE_POS = ['UB', 'UL', 'UR', 'UF', 'DF', 'DB'];
const M_SLICE = new Set(['UB', 'UF', 'DF', 'DB']);

// 向きが揃っていないエッジの位置。センターが M / M' ずれているときは、
// M 列のエッジは U/D 色が F/B 面を向いているものが「揃っている」(M を 1 回戻すと U/D に来る)
export function badEdges(colors) {
  const odd = colors[4] !== 0 && colors[4] !== 3;
  return LSE_POS.filter((pos) => {
    const st = C.piecesStickers([pos]).find((i) => colors[i] === 0 || colors[i] === 3);
    const face = C.FACES[C.STICKERS[st].face];
    const good = odd && M_SLICE.has(pos) ? face === 'F' || face === 'B' : face === 'U' || face === 'D';
    return !good;
  });
}

// CMLL 手順が LSE エッジの向きに与える作用。src[k] = 回した後に LSE_POS[k] にあるエッジの元の位置(LSE_POS の番号)、
// flip[k] = そのエッジの「揃っている/いない」が反転するか(回した後の判定は badEdges と同じ、M 列ずれのルール込み)。
// 回した後の向き bad'[k] = bad[src[k]] xor flip[k]。最後の持ち替えは F2B が元の場所に来るように戻す
const LSE_REF = LSE_POS.map((p) => C.stickerAt(p));
const LSE_OTHER = LSE_POS.map((p) => C.piecesStickers([p]).find((i) => i !== C.stickerAt(p)));
export function eoAction(alg) {
  const moves = typeof alg === 'string' ? parse(alg) : alg;
  let ids = C.applyAlg([...Array(54).keys()], moves);
  const q = f2bRotation(ids.map((i) => C.STICKERS[i].face));
  if (!q) return null;
  if (q.length) ids = C.applyAlg(ids, q);
  const odd = ids[4] !== 4 && ids[4] !== 31;
  const src = [], flip = [];
  for (let k = 0; k < LSE_POS.length; k++) {
    const st = ids[LSE_REF[k]];
    let j = LSE_REF.indexOf(st), f = 0;
    if (j < 0) { j = LSE_OTHER.indexOf(st); f = 1; }
    if (j < 0) return null;
    if (odd && M_SLICE.has(LSE_POS[k])) f ^= 1;
    src.push(j); flip.push(f);
  }
  return { src, flip, odd };
}
// 作用を入力の向き(LSE_POS 順の 0/1 配列)にかける
export const eoApply = (a, bad) => a.src.map((j, k) => bad[j] ^ a.flip[k]);
export const eoActionKey = (a) => `${a.src.join('')}/${a.flip.join('')}`;

// AUF 固定: 手順をそのまま回す。AUF ランダム: 正解の AUF(対称なケースでは複数)ごとに回した後の EO を求める
function genCmllEo(opts) {
  const p = genCmll(opts);
  const alg = p.choices[p.answer].label;
  const aufs = opts.auf === 'random' ? p.aufAnswers : [''];
  const eoAnswers = aufs.map((a) => {
    const after = C.applyAlg(C.applyAlg(p.colors, parse(a)), alg);
    return { auf: a, bad: badEdges(after), after: after.join('') };
  });
  const fmt = (bad) => (bad.length ? bad.join(' ') : 'なし(全部揃う)');
  const detail = opts.auf === 'random'
    ? eoAnswers.map((e) => `${e.auf || 'AUFなし'}: ${fmt(e.bad)}`).join(' / ')
    : fmt(eoAnswers[0].bad);
  return {
    ...p,
    drill: opts.auf === 'random' ? 'cmllEoAuf' : 'cmllEo',
    prompt: opts.auf === 'random'
      ? 'AUFと、CMLL後に向きが揃わないエッジを選択'
      : 'CMLL後に向きが揃わないエッジをすべて選択',
    alg,
    eoAnswers,
    explain: `${p.explain} → 揃っていないエッジ: ${detail}`,
  };
}

// CMLL後のAUF: 手順を回した後、指定した面(F / R / B / L、既定は FB の L 面)のセンターと同じ色の
// U 面コーナーのステッカーが F / R / B / L のどの面にあるか
// AUF 固定: 手順をそのまま回す。AUF ランダム: 正解の AUF(対称なケースでは複数)ごとに答えの面を求める
export const AFTER_TARGETS = ['L', 'F', 'R', 'B'];
const RING = ['F', 'L', 'B', 'R']; // U で F→L→B→R→F と動く
export const centerOf = (f) => C.FACES.indexOf(f) * 9 + 4;
// 色 col のステッカーがある面(U 面以外)
export function faceOfColorU(colors, col) {
  const st = UC.find((i) => colors[i] === col && C.STICKERS[i].face !== 0);
  return st == null ? null : C.FACES[C.STICKERS[st].face];
}
// 面 face にあるステッカーを面 target に持っていく AUF
export const aufToward = (face, target) => AUFS[(RING.indexOf(target) - RING.indexOf(face) + 4) % 4];
// opts.preAufs: AUF ランダムのとき、出題する手順の前の AUF を絞る(正解の AUF のどれかが含まれるまで作り直す)
// opts.pairs: 学習の「このケースを練習」用。[[ケース名, 最後のAUF], ...] からランダムに 1 つ選び、そのケース・最後の AUF になる問題だけ出す
function genCmllAfterAuf(opts) {
  const allow = opts.auf === 'random' && Array.isArray(opts.preAufs) && opts.preAufs.length ? opts.preAufs.filter((a) => AUFS.includes(a)) : null;
  const pair = Array.isArray(opts.pairs) && opts.pairs.length ? pick(opts.pairs) : null;
  if (pair) opts = { ...opts, forceCase: pair[0] };
  const fits = (p) => (!allow || !allow.length || p.aufAnswers.some((a) => allow.includes(a)))
    && (!pair || p.eoAnswers.some((e) => aufToward(e.face, p.target) === pair[1]));
  let p = genCmllAfterAuf1(opts);
  for (let i = 0; i < 200 && !fits(p); i++) p = genCmllAfterAuf1(opts);
  // 解答では AUF を選ばない(ユーザー指定)。手順の前の AUF は自分で判断し、面だけ答える
  return { ...p, preAnswers: p.aufAnswers, aufAnswers: null };
}
function genCmllAfterAuf1(opts) {
  // target は面 1 つか、面の配列(配列ならその中からランダム)
  const cand = (Array.isArray(opts.target) ? opts.target : [opts.target]).filter((f) => AFTER_TARGETS.includes(f));
  const target = cand.length ? pick(cand) : 'L';
  const p = genCmll({ ...opts, postAuf: true });
  const alg = p.choices[p.answer].label;
  const col = p.colors[centerOf(target)];
  const aufs = opts.auf === 'random' ? p.aufAnswers : [''];
  const eoAnswers = aufs.map((a) => {
    let after = C.applyAlg(C.applyAlg(p.colors, parse(a)), alg);
    const q = f2bRotation(after);
    if (q && q.length) after = C.applyAlg(after, q);
    return { auf: a, face: faceOfColorU(after, col), after: after.join('') };
  });
  const fmt = (f) => `${f}面(最後のAUF ${aufToward(f, target) || 'なし'})`;
  const detail = opts.auf === 'random'
    ? eoAnswers.map((e) => `${e.auf || 'AUFなし'}: ${fmt(e.face)}`).join(' / ')
    : fmt(eoAnswers[0].face);
  const name = `${target}面色`;
  return {
    ...p,
    drill: opts.auf === 'random' ? 'cmllAfterAuf' : 'cmllAfter',
    prompt: opts.auf === 'random'
      ? `手順の前のAUFも含めてCMLLを回した後、${name}のU面コーナーステッカーはどの面?`
      : `CMLL後、${name}のU面コーナーステッカーはどの面?`,
    alg,
    eoAnswers,
    faceAns: true,
    target,
    finalAuf: aufToward(eoAnswers[0].face, target),
    lColor: col,
    explain: `${p.explain} → ${name}のステッカー: ${detail}`,
  };
}

// 学習「CMLL後のAUF」: ケース(CMLL ケース × 最後の AUF)の回す前・回した後の盤面
// alg = 手順表の手順。finalAuf = 手順を回した後に必要な AUF(どの答える色でも同じ)。preAuf = 手順の前に回す AUF
// 回す前の盤面は preAuf を戻した向きで出す(preAuf を回してから手順を回すと、回した後の盤面になる)
export function cmllAfterCase(alg, finalAuf, preAuf = '') {
  const algMoves = C.parseAlg(alg);
  for (const k of AUFS) {
    let st = C.applyAlg(C.solved(), [...parse(k), ...C.invertAlg(algMoves)]);
    const rot = f2bRotation(st);
    if (rot && rot.length) st = C.applyAlg(st, rot);
    const fix = ['M', 'M2', "M'"].find((m) => C.applyAlg(st, [m])[4] === 0);
    if (st[4] !== 0 && fix) st = C.applyAlg(st, [fix]);
    let after = C.applyAlg(st, algMoves);
    const q = f2bRotation(after);
    if (q && q.length) after = C.applyAlg(after, q);
    const face = faceOfColorU(after, st[centerOf('L')]);
    if (aufToward(face, 'L') !== finalAuf) continue;
    const before = preAuf ? C.applyAlg(st, C.invertAlg(parse(preAuf))) : st;
    // 答える色 t のステッカーが回した後にある面
    const faceOf = (t) => faceOfColorU(after, st[centerOf(t)]);
    return { before, after, faceOf, finalAuf };
  }
  return null;
}

// CMLL後の UL / UR: 手順を回した後、UL エッジ(U 色+L 面色)と UR エッジ(U 色+R 面色)が LSE のどの位置にあるか
// AUF 固定: 手順をそのまま回す。AUF ランダム: 解答では AUF を選ばず、正解の AUF のどれかで回した結果と一致すれば正解
const EDGE_COLORS = { UL: [0, 4], UR: [0, 1] };
// 色 cols の組を持つエッジがある LSE の位置
export function edgePosOf(colors, cols) {
  return LSE_POS.find((pos) => {
    const st = C.piecesStickers([pos]).map((i) => colors[i]).sort().join();
    return st === [...cols].sort().join();
  }) || null;
}
// 盤面で UL / UR エッジのステッカー番号(強調表示用)
export function ulurStickers(colors) {
  const out = [];
  for (const cols of Object.values(EDGE_COLORS)) {
    const pos = edgePosOf(colors, cols);
    if (pos) out.push(...C.piecesStickers([pos]));
  }
  return out;
}
// UL エッジのステッカーに L、UR エッジに R の文字(番号→文字)
export function ulurLabels(colors) {
  const m = new Map();
  for (const [name, cols] of Object.entries(EDGE_COLORS)) {
    const pos = edgePosOf(colors, cols);
    if (pos) for (const i of C.piecesStickers([pos])) m.set(i, name[1]);
  }
  return m;
}
function genCmllEdge(opts) {
  // 手順の前の AUF の絞り込み(CMLL後のAUF と同じ)
  const allow = opts.auf === 'random' && Array.isArray(opts.preAufs) && opts.preAufs.length ? opts.preAufs.filter((a) => AUFS.includes(a)) : null;
  let p = genCmll(opts);
  for (let i = 0; i < 80 && allow && allow.length && !p.aufAnswers.some((a) => allow.includes(a)); i++) p = genCmll(opts);
  const alg = p.choices[p.answer].label;
  const aufs = opts.auf === 'random' ? p.aufAnswers : [''];
  const eoAnswers = aufs.map((a) => {
    let after = C.applyAlg(C.applyAlg(p.colors, parse(a)), alg);
    const q = f2bRotation(after);
    if (q && q.length) after = C.applyAlg(after, q);
    return { auf: a, ul: edgePosOf(after, EDGE_COLORS.UL), ur: edgePosOf(after, EDGE_COLORS.UR), after: after.join('') };
  });
  const fmt = (e) => `ULエッジ→${e.ul}・URエッジ→${e.ur}`;
  const detail = opts.auf === 'random'
    ? eoAnswers.map((e) => `${e.auf || 'AUFなし'}: ${fmt(e)}`).join(' / ')
    : fmt(eoAnswers[0]);
  return {
    ...p,
    drill: opts.auf === 'random' ? 'cmllEdgeAuf' : 'cmllEdge',
    prompt: opts.auf === 'random'
      ? `手順の前のAUFも含めてCMLLを回した後、ULエッジとURエッジ${opts.distinct === false ? 'の2つ' : ''}はどこ?`
      : `CMLLを回した後、ULエッジとURエッジ${opts.distinct === false ? 'の2つ' : ''}はどこ?`,
    alg,
    eoAnswers,
    edgeAns: true,
    // distinct=false: UL と UR を区別せず、2 つの位置だけ答える
    distinct: opts.distinct !== false,
    preAnswers: p.aufAnswers,
    aufAnswers: null,
    explain: `${p.explain} → ${detail}`,
  };
}

// ---------- SB の square ----------
// square = DR エッジ + コーナー 1 個 + エッジ 1 個(2×2×1)。front / back の 2 通り
export const SQUARES = {
  front: { name: 'Front square', pieces: ['DR', 'DRF', 'FR'] },
  back: { name: 'Back square', pieces: ['DR', 'DRB', 'BR'] },
};
const SB_PIECE_STICKERS = new Set(C.piecesStickers(C.SB_PIECES));
const SQ_STICKERS = {};
for (const [k, v] of Object.entries(SQUARES)) SQ_STICKERS[k] = C.piecesStickers(v.pieces);
const sqSolvers = {};
// ピース 3 個の表を丸ごと作るので、表の値がそのまま最短手数になる
const getSq = (k) => (sqSolvers[k] ||= new BlockSolver(SQUARES[k].pieces, SB_MOVES, [[0, 1, 2]]));

// R r M が続く部分を、R 層と M 層の回転量にまとめる。もっと少ない手数で書ける並びは無駄なので除く
const X_TURNS = { R: [1, 0], r: [1, 3], M: [0, 1] };
// QTM の手数(180° は 2 手)
export const qtmLen = (moves) => moves.reduce((a, m) => a + (m.endsWith('2') ? 2 : 1), 0);
const blockQtm = qtmLen;
// R 層と M 層の回転量 (a, b) を R / r / M の 2 手以内で作るときの QTM の最小手数
const X_QTM_MIN = (() => {
  const t = [0, 1, 2, 1];
  const out = [...Array(4)].map(() => Array(4).fill(Infinity));
  const bases = ['R', 'r', 'M'];
  for (const b1 of bases) for (const b2 of bases) for (let n1 = 0; n1 < 4; n1++) for (let n2 = 0; n2 < 4; n2++) {
    const a = (X_TURNS[b1][0] * n1 + X_TURNS[b2][0] * n2) % 4;
    const b = (X_TURNS[b1][1] * n1 + X_TURNS[b2][1] * n2) % 4;
    out[a][b] = Math.min(out[a][b], t[n1] + t[n2]);
  }
  return out;
})();
function tightXBlocks(moves, qtm = false) {
  for (let i = 0; i < moves.length;) {
    let j = i, a = 0, b = 0;
    while (j < moves.length && X_TURNS[C.MOVES[moves[j]].base]) {
      const [ra, mb] = X_TURNS[C.MOVES[moves[j]].base];
      const n = moves[j].endsWith('2') ? 2 : moves[j].endsWith("'") ? 3 : 1;
      a = (a + ra * n) % 4; b = (b + mb * n) % 4;
      j++;
    }
    if (qtm ? blockQtm(moves.slice(i, j)) > X_QTM_MIN[a][b] : j - i > (!a && !b ? 0 : !a || !b || (a + b) % 4 === 0 ? 1 : 2)) return false;
    i = Math.max(j, i + 1);
  }
  return true;
}
// U と R/r/M の切り替わり位置(各まとまりの終わり)
function blocksOf(moves) {
  const out = [];
  for (let i = 1; i <= moves.length; i++) if (i === moves.length || C.MOVES[moves[i]].axis !== C.MOVES[moves[i - 1]].axis) out.push(i);
  return out;
}

// opts.minLen / opts.maxLen: 出題する最短手数(front と back の短い方)の範囲
// FB だけ揃った盤面(M 列でセンターを揃える。SB のピースには影響しない)
function sbScramble() {
  const scramble = C.randomMoves(SB_MOVES, 30);
  const fix = ['', 'M', 'M2', "M'"].find((m) => C.applyAlg(C.solved(), [...scramble, ...parse(m)])[4] === 0);
  scramble.push(...parse(fix));
  return { scramble, tracked: trackedApply(trackedSolved(), scramble) };
}

const sqDist = (tracked, k) => getSq(k).h(getSq(k).locsFromState(tracked));

// square k の解答例を短い順に 3 つ。無駄な手を含む解(途中で揃う・1 手抜いても揃う)と、
// square のピースの動きが同じ解(r と R の違いだけなど)は 1 つにまとめる
function filterSols(tracked, k, list, qtm = false) {
  const done = (moves) => C.isSolvedAt(colorsOf(trackedApply(tracked, moves)), SQ_STICKERS[k]);
  const seen = new Set();
  return list.filter((x) => {
    if (!tightXBlocks(x, qtm)) return false;
    const key = blocksOf(x).map((b) => { const t = trackedApply(tracked, x.slice(0, b)); return SQ_STICKERS[k].map((i) => t.indexOf(i)).join(','); }).join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    for (let i = 1; i < x.length; i++) if (done(x.slice(0, i))) return false;
    for (let i = 0; i < x.length; i++) if (done([...x.slice(0, i), ...x.slice(i + 1)])) return false;
    return true;
  });
}

function sqSolutions(tracked, k) {
  const sols = filterSols(tracked, k, getSq(k).solve(tracked, { maxSolutions: 400, extra: 3 }))
    .sort((p, q) => p.length - q.length).slice(0, 3);
  return { k, len: sols[0].length, sols };
}

// pieces: 色を付けるピースのステッカー(省略時は SB の 5 ピース)
// QTM の最短手順。表は 90° の手だけで作るので値がそのまま QTM の距離になる。
// 探索は 180° の手も 1 つの手(コスト 2)として使い、R2 のように表記する
const QTM_MOVES = SB_MOVES.filter((m) => !m.endsWith('2'));
const qtmSolvers = {};
const getQtm = (k) => (qtmSolvers[k] ||= new BlockSolver(SQUARES[k].pieces, QTM_MOVES, [[0, 1, 2]]));
function qtmSearch(tracked, k, { extra = 3, max = 400 } = {}) {
  const full = getSq(k), q = getQtm(k);
  const cost = full.moves.map((m) => (m.endsWith('2') ? 2 : 1));
  const start = full.locsFromState(tracked);
  const sols = [], path = [];
  const dfs = (locs, budget, prev) => {
    if (sols.length >= max) return;
    const h = q.h(locs);
    if (h > budget) return;
    if (budget === 0) { if (h === 0) sols.push(path.map((mi) => full.moves[mi])); return; }
    for (let mi = 0; mi < full.moves.length; mi++) {
      if (cost[mi] > budget) continue;
      if (prev >= 0 && full.axis[mi] === full.axis[prev] && full.baseRank[mi] <= full.baseRank[prev]) continue;
      path.push(mi);
      dfs(full.step(locs, mi), budget - cost[mi], mi);
      path.pop();
    }
  };
  const d = q.h(start);
  for (let b = d; b <= d + extra && sols.length < max; b++) dfs(start, b, -1);
  return sols;
}

// QTM で短い順に 3 つ。無駄を除く条件は HTM と同じ
function sqSolutionsQtm(tracked, k) {
  // 同じ QTM 手数なら手の数が少ない表記(R r より R2)を残す
  const byLen = (p, q) => qtmLen(p) - qtmLen(q) || p.length - q.length;
  return filterSols(tracked, k, qtmSearch(tracked, k).sort(byLen), true).slice(0, 3);
}

// R面センター(13)は常に色付き
const R_CENTER = 1 * 9 + 4;
const sbHighlight = (tracked, pieces = SB_PIECE_STICKERS) => tracked.map((orig) => (pieces.has(orig) || orig === R_CENTER ? 1 : 0)).join('');

// 入力した手順で square k が揃うか
export function solvesSquare(colors, k, moves) {
  // k === 'both': front と back のどちらかが揃えばよい
  if (k === 'both') return Object.keys(SQUARES).some((x) => solvesSquare(colors, x, moves));
  return C.isSolvedAt(C.applyAlg(colors, moves), SQ_STICKERS[k]);
}

// 続けて押した手をまとめる。手数はまとめた後で数える
// ・同じ層: R R → R2、R R' → なし
// ・M' と R (順不同) → r、M と R' (順不同) → r'
const TO_M = { "M' R": 'r', "R M'": 'r', "M R'": "r'", "R' M": "r'" };
export function mergeMoves(moves) {
  const out = [];
  const n = (x) => (x.endsWith('2') ? 2 : x.endsWith("'") ? 3 : 1);
  const push = (m) => {
    const last = out[out.length - 1];
    if (last && TO_M[`${last} ${m}`]) { out.pop(); push(TO_M[`${last} ${m}`]); return; }
    if (last && C.MOVES[last].base === C.MOVES[m].base) {
      out.pop();
      const t = (n(last) + n(m)) % 4;
      const b = C.MOVES[m].base;
      if (t) push(t === 1 ? b : t === 2 ? `${b}2` : `${b}'`);
      return;
    }
    out.push(m);
  };
  moves.forEach(push);
  return out;
}

// 解答例は最後の R 系を r 系で書く(square のピースは R 層だけなので揃い方は同じ)。
// 最後の x 軸の手は最短解なら 1 手だけなので、直前と重なることはない
const wideLast = (sols) => [...new Set(sols.map((x) => {
  const m = x[x.length - 1];
  return (m && m[0] === 'R' ? [...x.slice(0, -1), 'r' + m.slice(1)] : x).join(' ');
}))];

// opts.metric === 'qstm' なら手数を QSTM(90° ごとに 1 手)で数える
const sqQDist = (tracked, k) => getQtm(k).h(getQtm(k).locsFromState(tracked));
function genSbSquare(opts = {}) {
  const qstm = opts.metric === 'qstm';
  const dist = qstm ? sqQDist : sqDist;
  const minLen = Math.max(2, opts.minLen || 2), maxLen = Math.max(minLen, opts.maxLen || 99);
  for (let attempt = 0; attempt < (opts.exactQ ? 200000 : 40000); attempt++) {
    const { scramble, tracked } = sbScramble();
    // 表の値がそのまま最短手数なので、範囲外の盤面は解を探す前に捨てる
    const lens = Object.fromEntries(Object.keys(SQUARES).map((k) => [k, dist(tracked, k)]));
    const best = Math.min(...Object.values(lens));
    if (best < minLen || best > maxLen || best < 2) continue;
    // レート戦: 短い方の QSTM がちょうど exactQ 手の盤面だけ
    const qBest = qstm ? best : Math.min(...Object.keys(SQUARES).map((k) => sqQDist(tracked, k)));
    if (opts.exactQ && qBest !== opts.exactQ) continue;
    const res = Object.keys(SQUARES).map((k) => ({ ...sqSolutions(tracked, k), qlen: sqQDist(tracked, k) }));
    const squares = Object.keys(SQUARES).filter((k) => lens[k] === best);
    // 選択肢: 正解の前後の手数から 4 つ(小さい順)
    // 選択肢の 4 つも出題範囲(下限〜上限)に収める
    const hiCap = Math.max(minLen, (opts.maxLen || best + 3) - 3);
    const lo = Math.min(Math.max(minLen, best - Math.floor(Math.random() * 4)), hiCap, best);
    const nums = [lo, lo + 1, lo + 2, lo + 3];
    const choices = nums.map((n) => ({ label: `${n}手` }));
    const qsols = Object.fromEntries(res.map((r) => [r.k, wideLast(sqSolutionsQtm(tracked, r.k))]));
    const fmt = (r) => (qstm ? `${SQUARES[r.k].name} ${r.qlen}手 (${qsols[r.k][0]})` : `${SQUARES[r.k].name} ${r.len}手 (${r.sols[0].join(' ')})`);
    return {
      drill: 'sbSq',
      colors: colorsOf(tracked),
      highlight: sbHighlight(tracked),
      sbSols: Object.fromEntries(res.map((r) => [r.k, wideLast(r.sols)])),
      qtmSols: qsols,
      scramble: scramble.join(' '),
      prompt: `squareを作る最短手数${qstm ? '(QSTM)' : ''}は? Front / Back はどっち?`,
      choices,
      answer: nums.indexOf(best),
      rowOpts: Object.entries(SQUARES).map(([k, v]) => [k, v.name]),
      rowName: 'square',
      aufAnswers: squares,
      caseKey: qstm ? `QSTM${best}手` : `${best}手`,
      qOptLen: qBest,
      metric: qstm ? 'qstm' : 'stm',
      explain: `最短 ${qstm ? 'QSTM ' : ''}${best}手(${squares.map((k) => SQUARES[k].name).join(' / ')})。${res.map(fmt).join('、')}`,
    };
  }
  throw new Error('問題を生成できませんでした');
}

// 指定した square を指定した手数で作る問題。手順をボタンで入力して答える
// DR エッジが今いる場所(UF, DB など)。向きは問わない
export const DR_POSITIONS = ['UF', 'UB', 'UL', 'UR', 'DF', 'DB', 'FR', 'BR', 'DR'];
// square のコーナー(DRF/DRB)が行ける位置。FB を崩さない U R r M では左側のコーナー位置には行かない
export const CORNER_POSITIONS = ['UFR', 'UFL', 'UBR', 'UBL', 'DFR', 'DBR'];
const POS_OF_STICKER = new Map([...DR_POSITIONS, ...CORNER_POSITIONS].flatMap((n) => C.piecesStickers([n]).map((i) => [i, n])));
// DR エッジの EO(F/B 軸の向き)。D 色のステッカーが U/D 面にあれば合っている。
// U/D 面に接していない FR・BR では、D 色が F/B 面にあれば合っている。FR・BR エッジは F・B 色で同じように判定する
export const DR_ORIS = { good: 'EOが合っている', bad: 'EOが合っていない' };
// コーナーの向き: D 色が U/D 面にあれば合っている。そうでなければ、外から見て U/D 面の隣(時計回り側か反時計回り側)
export const CO_ORIS = { good: '向きが合っている', cw: '時計回りにねじれ', ccw: '反時計回りにねじれ' };

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// ピースの基準ステッカー(エッジは DR の D・FR の F・BR の B、コーナーは D)が位置 at にあるときの、場所と向き
function pieceInfo(at) {
  const st = C.STICKERS[at];
  const face = C.FACES[st.face];
  const pos = POS_OF_STICKER.get(at);
  if (pos.length === 2) {
    const eSlice = st.pos[1] === 0;
    return { pos, ori: (eSlice ? face === 'F' || face === 'B' : face === 'U' || face === 'D') ? 'good' : 'bad' };
  }
  if (face === 'U' || face === 'D') return { pos, ori: 'good' };
  // 同じコーナーの U/D 面のステッカーから見て、外側から時計回りの隣にあれば cw
  const ud = st.pos[1] > 0 ? [0, 1, 0] : [0, -1, 0];
  return { pos, ori: dot(cross(ud, st.normal), st.pos) < 0 ? 'cw' : 'ccw' };
}
const SQ_EDGE2 = { front: 'FR', back: 'BR' };
const SQ_CORNER = { front: 'DRF', back: 'DRB' };
const infoOf = (tracked, piece) => pieceInfo(tracked.indexOf(C.stickerAt(piece)));

// 位置と向きの条件: { drPos, drOri, e2Pos, e2Ori, coPos, coOri }。位置は配列(空・未指定なら問わない)、向きは 'any' なら問わない
function matchPieces(info, opts) {
  const ok = (i, pos, ori) => (!pos || !pos.length || pos.includes(i.pos)) && (!ori || ori === 'any' || ori === i.ori);
  return ok(info.dr, opts.drPos, opts.drOri) && ok(info.e2, opts.e2Pos, opts.e2Ori) && ok(info.co, opts.coPos, opts.coOri);
}

// 条件に合う盤面(square の 3 ピースの置き方)が何通りあるか。最短 2 手以上だけを数える
const EDGE_STK = [], CORNER_STK = [];
C.STICKERS.forEach((st, i) => { const nz = st.pos.filter((v) => v !== 0).length; if (nz === 2) EDGE_STK.push(i); if (nz === 3) CORNER_STK.push(i); });
export function sbPieceCount(opts) {
  const k = SQUARES[opts.side] ? opts.side : 'front';
  const { dist } = getSq(k).tables[0];
  let n = 0;
  for (let e = 0; e < dist.length; e++) {
    if (dist[e] === 255 || dist[e] < 2) continue;
    // ピース順は DR, コーナー, もう一つのエッジ
    const info = { dr: pieceInfo(EDGE_STK[Math.floor(e / 576)]), co: pieceInfo(CORNER_STK[Math.floor(e / 24) % 24]), e2: pieceInfo(EDGE_STK[e % 24]) };
    if (matchPieces(info, opts)) n++;
  }
  return n;
}

// ---- SB 学習モード: 条件に合うケース(square の 3 ピースの置き方)の一覧 ----
// id は 3 ピースの位置を並べた番号(DR・コーナー・もう一つのエッジ)。条件は genSbSolve と同じ形
export function sbCatalog(opts = {}) {
  const k = SQUARES[opts.side] ? opts.side : 'front';
  const stm = getSq(k).tables[0].dist, q = getQtm(k).tables[0].dist;
  const list = [];
  for (let e = 0; e < stm.length; e++) {
    if (stm[e] === 255 || stm[e] < 2) continue;
    const info = { dr: pieceInfo(EDGE_STK[Math.floor(e / 576)]), co: pieceInfo(CORNER_STK[Math.floor(e / 24) % 24]), e2: pieceInfo(EDGE_STK[e % 24]) };
    if (opts.len) {
      const v = opts.metric === 'qstm' ? q[e] : stm[e];
      if (v < opts.len || v > (opts.lenMax ?? opts.len)) continue;
    } else if (!matchPieces(info, opts)) continue;
    list.push({ id: e, side: k, stm: stm[e], qstm: q[e], ...info });
  }
  // 短い順。同じ手数なら DR・もう一つのエッジ・コーナーの位置と向きの順
  const ord = (pos, ori) => [...DR_POSITIONS, ...CORNER_POSITIONS].indexOf(pos) * 4 + ['good', 'bad', 'cw', 'ccw'].indexOf(ori);
  const main = opts.metric === 'qstm' ? 'qstm' : 'stm', sub = main === 'qstm' ? 'stm' : 'qstm';
  return list.sort((a, b) => a[main] - b[main] || a[sub] - b[sub]
    || ord(a.dr.pos, a.dr.ori) - ord(b.dr.pos, b.dr.ori) || ord(a.e2.pos, a.e2.ori) - ord(b.e2.pos, b.e2.ori) || ord(a.co.pos, a.co.ori) - ord(b.co.pos, b.co.ori));
}

// ケース id の盤面を作る。最短手順の逆を揃った状態から回し、センターが揃うよう先に M を回しておく
// (square の 3 ピースは R 層にあるので、揃った状態での M は影響しない)
const caseCache = new Map();
const caseNoOf = (tracked, k) => getSq(k).locsFromState(tracked).reduce((a, v) => a * 24 + v, 0);
export function sbCaseProblem(side, id) {
  const k = SQUARES[side] ? side : 'front';
  const key = `${k}:${id}`;
  if (caseCache.has(key)) return caseCache.get(key);
  const locs = [Math.floor(id / 576), Math.floor(id / 24) % 24, id % 24];
  const sol = getSq(k).solveLocs(locs)[0];
  const inv = C.invertAlg(sol);
  const fix = ['', 'M', 'M2', "M'"].find((m) => colorsOf(trackedApply(trackedSolved(), [...parse(m), ...inv]))[4] === 0);
  const scramble = [...parse(fix), ...inv];
  const tracked = trackedApply(trackedSolved(), scramble);
  const r = sqSolutions(tracked, k);
  const qSols = sqSolutionsQtm(tracked, k);
  const info = { dr: infoOf(tracked, 'DR'), e2: infoOf(tracked, SQ_EDGE2[k]), co: infoOf(tracked, SQ_CORNER[k]) };
  const p = {
    drill: 'sbSolve',
    caseNo: id,
    colors: colorsOf(tracked),
    highlight: sbHighlight(tracked, new Set(SQ_STICKERS[k])),
    sbSols: { [k]: wideLast(r.sols) },
    qtmSols: { [k]: wideLast(qSols) },
    qOptLen: qtmLen(qSols[0]),
    square: k,
    optLen: r.len,
    inputPad: true,
    scramble: scramble.join(' '),
    prompt: `${SQUARES[k].name}を最短で作る手順を入力(QSTM ${qtmLen(qSols[0])}手 / STM ${r.len}手)`,
    drPos: info.dr.pos, drOri: info.dr.ori, e2Pos: info.e2.pos, e2Ori: info.e2.ori, coPos: info.co.pos, coOri: info.co.ori,
    caseKey: `${k} #${id}`,
    explain: `${SQUARES[k].name} ケース#${id}`,
  };
  caseCache.set(key, p);
  return p;
}

// ---- SB 検索: square の 3 ピースそれぞれの R 面ステッカーの位置から、ケースを特定する ----
// ピースごとに「R 面ステッカーの位置 → そのピースの各ステッカーの位置」を U R r M で行ける範囲だけ作る
export const SEARCH_PIECES = { front: { dr: 'DR', e2: 'FR', co: 'DRF' }, back: { dr: 'DR', e2: 'BR', co: 'DRB' } };
const placeMaps = {};
function placeMap(piece) {
  if (placeMaps[piece]) return placeMaps[piece];
  const homes = C.piecesStickers([piece]);
  const rHome = homes.find((i) => C.FACES[C.STICKERS[i].face] === 'R');
  const map = new Map();
  let frontier = [new Map(homes.map((h) => [h, h]))]; // 元のステッカー → 今の位置
  while (frontier.length) {
    const next = [];
    for (const at of frontier) {
      const r = at.get(rHome);
      if (map.has(r)) continue;
      map.set(r, at);
      for (const m of SB_MOVES) next.push(new Map([...at].map(([h, i]) => [h, C.MOVES[m].perm[i]])));
    }
    frontier = next;
  }
  return (placeMaps[piece] = map);
}
// そのピースの R 面ステッカーを置ける位置(ステッカー番号)
export const sbPlaceSpots = (piece) => [...placeMap(piece).keys()];
// ステッカー番号 → ピースの場所の名前(UF, DFR など)
export const slotOf = (i) => POS_OF_STICKER.get(i) || null;

// place: { dr, e2, co } それぞれ R 面ステッカーの位置(未指定は null)。
// 表示用の色と強調、指定したピースの位置と向き、3 つとも指定していればケース番号と最短手数を返す
export function sbSearch(side, place) {
  const k = SQUARES[side] ? side : 'front';
  const names = SEARCH_PIECES[k];
  const colors = C.solved();
  const hl = Array(54).fill('0');
  hl[R_CENTER] = '1';
  const info = {}, homeAt = {};
  for (const key of ['dr', 'e2', 'co']) {
    const at = place[key] != null ? placeMap(names[key]).get(place[key]) : null;
    if (!at) continue;
    for (const [h, i] of at) { colors[i] = C.STICKERS[h].face; hl[i] = '1'; }
    homeAt[key] = at.get(C.stickerAt(names[key]));
    info[key] = pieceInfo(homeAt[key]);
  }
  const res = { side: k, colors, highlight: hl.join(''), info };
  if (homeAt.dr == null || homeAt.e2 == null || homeAt.co == null) return res;
  const slots = new Set([homeAt.dr, homeAt.e2, homeAt.co].map((i) => C.STICKERS[i].pos.join(',')));
  if (slots.size < 3) return res;
  const id = EDGE_STK.indexOf(homeAt.dr) * 576 + CORNER_STK.indexOf(homeAt.co) * 24 + EDGE_STK.indexOf(homeAt.e2);
  return { ...res, id, stm: getSq(k).tables[0].dist[id], qstm: getQtm(k).tables[0].dist[id] };
}

// opts.len: 最短手数を指定 / opts.drPos: DR エッジの位置(複数可)を指定。手数は 2 手以上でランダム
// SB の 5 ピース(DR FR BR DRF DRB)の置き方で、実際に作れるものを全部調べる(幅優先探索。初回だけ)
let sbReachable = null;
function sbReach() {
  if (sbReachable) return sbReachable;
  const sb = getSb();
  const N = 24 ** 5;
  const seen = new Uint8Array(N);
  const start = sb.goal.reduce((a, v) => a * 24 + v, 0);
  seen[start] = 1;
  let frontier = [start];
  const cls = sb.isCorner.map((c) => (c ? 1 : 0));
  while (frontier.length) {
    const next = [];
    for (const x of frontier) {
      const l = [Math.floor(x / 331776), Math.floor(x / 13824) % 24, Math.floor(x / 576) % 24, Math.floor(x / 24) % 24, x % 24];
      for (let mi = 0; mi < sb.moves.length; mi++) {
        const t = sb.trans[mi];
        let y = 0;
        for (let k = 0; k < 5; k++) y = y * 24 + t[cls[k]][l[k]];
        if (!seen[y]) { seen[y] = 1; next.push(y); }
      }
    }
    frontier = next;
  }
  sbReachable = seen;
  return seen;
}
// front と back の両方の最短手数が lo〜hi(両端を含む)に入る置き方の一覧
const bothCache = new Map();
function bothCandidates(metric, lo, hi) {
  const key = `${metric}:${lo}:${hi}`;
  if (bothCache.has(key)) return bothCache.get(key);
  const seen = sbReach();
  const f = (metric === 'qstm' ? getQtm('front') : getSq('front')).tables[0].dist;
  const b = (metric === 'qstm' ? getQtm('back') : getSq('back')).tables[0].dist;
  const out = [];
  for (let x = 0; x < seen.length; x++) {
    if (!seen[x]) continue;
    // 並び: DR FR BR DRF DRB。front は [DR DRF FR]、back は [DR DRB BR]
    const dr = Math.floor(x / 331776), fr = Math.floor(x / 13824) % 24, br = Math.floor(x / 576) % 24, drf = Math.floor(x / 24) % 24, drb = x % 24;
    const df = f[dr * 576 + drf * 24 + fr], db = b[dr * 576 + drb * 24 + br];
    if (df >= lo && df <= hi && db >= lo && db <= hi) out.push(x);
  }
  bothCache.set(key, out);
  return out;
}

// front と back の短い方を作る問題(opts.side === 'both')。front と back の両方の最短手数が指定範囲に入る局面を出す
function genSbSolveBoth(opts) {
  const qtm = opts.metric === 'qstm';
  const ks = Object.keys(SQUARES);
  const lo = opts.len || 5, hi = opts.lenMax ?? lo;
  const list = bothCandidates(qtm ? 'qstm' : 'stm', lo, hi);
  if (!list.length) throw new Error('この手数の範囲に合う問題がありません');
  const x = list[Math.floor(Math.random() * list.length)];
  const locs = [Math.floor(x / 331776), Math.floor(x / 13824) % 24, Math.floor(x / 576) % 24, Math.floor(x / 24) % 24, x % 24];
  const inv = C.invertAlg(getSb().solveLocs(locs)[0]);
  const fix = ['', 'M', 'M2', "M'"].find((m) => colorsOf(trackedApply(trackedSolved(), [...parse(m), ...inv]))[4] === 0);
  const scramble = [...parse(fix), ...inv];
  const tracked = trackedApply(trackedSolved(), scramble);
  {
    const r = Object.fromEntries(ks.map((k) => [k, sqSolutions(tracked, k)]));
    const q = Object.fromEntries(ks.map((k) => [k, sqSolutionsQtm(tracked, k)]));
    const len = Math.min(...ks.map((k) => r[k].len));
    const qLen = Math.min(...ks.map((k) => qtmLen(q[k][0])));
    return {
      drill: 'sbSolve',
      colors: colorsOf(tracked),
      highlight: sbHighlight(tracked),
      sbSols: Object.fromEntries(ks.map((k) => [k, wideLast(r[k].sols)])),
      qtmSols: Object.fromEntries(ks.map((k) => [k, wideLast(q[k])])),
      qOptLen: qLen,
      square: 'both',
      optLen: len,
      inputPad: true,
      scramble: scramble.join(' '),
      prompt: `Front / Back の短い方を最短で作る手順を入力(QSTM ${qLen}手 / STM ${len}手)`,
      caseNo: null,
      caseKey: qtm ? `both QSTM${qLen}手` : `both ${len}手`,
      explain: `${ks.map((k) => `${SQUARES[k].name} ${r[k].len}手 (${r[k].sols[0].join(' ')})`).join('、')}`,
    };
  }
}

function genSbSolve(opts = {}) {
  if (opts.side === 'both') return genSbSolveBoth(opts);
  const k = SQUARES[opts.side] ? opts.side : 'front';
  // 学習モードの「このケースを練習」: 決まったケースを出す
  if (opts.caseNo != null) return { ...sbCaseProblem(k, opts.caseNo) };
  const byDr = Array.isArray(opts.drPos) && opts.drPos.length;
  // 条件が狭いと当たりにくいので、ピース指定のときは多めに試す(5184 通りに 1 通りでも十分見つかる回数)
  for (let attempt = 0; attempt < (byDr ? 300000 : 40000); attempt++) {
    const { scramble, tracked } = sbScramble();
    const len = sqDist(tracked, k);
    const info = { dr: infoOf(tracked, 'DR'), e2: infoOf(tracked, SQ_EDGE2[k]), co: infoOf(tracked, SQ_CORNER[k]) };
    const pos = info.dr.pos;
    const ori = info.dr.ori;
    const oriOk = matchPieces(info, opts);
    // 手数の指定は STM か QSTM(opts.metric)で数える
    const qtm = opts.metric === 'qstm';
    const want = qtm ? getQtm(k).h(getQtm(k).locsFromState(tracked)) : len;
    const lo = opts.len || 5, hi = opts.lenMax ?? lo;
    if (byDr ? !oriOk || len < 2 : want < lo || want > hi) continue;
    const r = sqSolutions(tracked, k);
    const qSols = sqSolutionsQtm(tracked, k);
    const qLen = qtmLen(qSols[0]);
    return {
      drill: 'sbSolve',
      colors: colorsOf(tracked),
      highlight: sbHighlight(tracked, new Set(SQ_STICKERS[k])),
      sbSols: { [k]: wideLast(r.sols) },
      qtmSols: { [k]: wideLast(qSols) },
      qOptLen: qLen,
      square: k,
      optLen: len,
      inputPad: true,
      scramble: scramble.join(' '),
      prompt: `${SQUARES[k].name}を最短で作る手順を入力(QSTM ${qLen}手 / STM ${len}手)`,
      drPos: pos,
      drOri: ori,
      e2Pos: info.e2.pos,
      e2Ori: info.e2.ori,
      coPos: info.co.pos,
      coOri: info.co.ori,
      caseNo: caseNoOf(tracked, k),
      caseKey: byDr ? `${k} DR@${pos}${ori === 'good' ? '' : '*'}` : qtm ? `${k} QSTM${qLen}手` : `${k} ${len}手`,
      explain: `${SQUARES[k].name} ${len}手 DRエッジ:${pos}(${DR_ORIS[ori]}) (${r.sols[0].join(' ')})`,
    };
  }
  throw new Error('問題を生成できませんでした');
}

// SB 手順入力のヒント: QSTM の最短手順の最初の 1 手を回した盤面の問題を作る。
// 元の問題(p.hintOf)は残し、手数・解答例・盤面はヒント後の盤面で作り直す。
// 最短が STM 1 手のとき(次の 1 手で揃う)はヒントを出さない(null)
export function sbHintNext(p) {
  if (!p || !p.sbSols || p.optLen <= 1) return null;
  const orig = p.hintOf || p;
  const ks = p.square === 'both' ? Object.keys(SQUARES) : [p.square];
  // QSTM で一番短い square の最短手順の最初の手
  const k = ks.reduce((a, b) => (qtmLen(parse(p.qtmSols[b][0])) < qtmLen(parse(p.qtmSols[a][0])) ? b : a));
  const mv = parse(p.qtmSols[k][0])[0];
  const hints = [...(p.hints || []), mv];
  const tracked = trackedApply(trackedSolved(), [...parse(orig.scramble), ...hints]);
  const r = Object.fromEntries(ks.map((x) => [x, sqSolutions(tracked, x)]));
  const q = Object.fromEntries(ks.map((x) => [x, sqSolutionsQtm(tracked, x)]));
  const len = Math.min(...ks.map((x) => r[x].len));
  const qLen = Math.min(...ks.map((x) => qtmLen(q[x][0])));
  const name = p.square === 'both' ? 'Front / Back の短い方' : SQUARES[p.square].name;
  return {
    ...orig,
    hintOf: orig,
    hints,
    colors: colorsOf(tracked),
    highlight: p.square === 'both' ? sbHighlight(tracked) : sbHighlight(tracked, new Set(SQ_STICKERS[p.square])),
    sbSols: Object.fromEntries(ks.map((x) => [x, wideLast(r[x].sols)])),
    qtmSols: Object.fromEntries(ks.map((x) => [x, wideLast(q[x])])),
    optLen: len,
    qOptLen: qLen,
    scramble: [...parse(orig.scramble), ...hints].join(' '),
    prompt: `${name}を最短で作る手順を入力(QSTM ${qLen}手 / STM ${len}手)・ヒント${hints.length}回`,
  };
}

export const ENABLED_DRILLS = ['cmll'];

import { genLseEo } from './lse.js';
import { genEolr } from './eolr.js';
import { genEolrb } from './eolrb.js';

export const DRILLS = {
  fb: { name: 'FB', full: 'ファーストブロック', gen: (o) => genBlock('fb', o), view: [-28, 38], ranges: [[1, 5], [6, 6], [7, 7], [8, 20]] },
  sb: { name: 'SB', full: 'セカンドブロック', gen: (o) => genBlock('sb', o), view: [-28, -35], ranges: [[1, 8], [9, 10], [11, 20]] },
  cmll: { name: 'CMLL', full: 'CMLL(AUFなし)', gen: genCmll, view: [-35, -30] },
  cmllEo: { name: 'CMLL→EO', full: 'CMLL後のEO', gen: (o) => genCmllEo({ ...o, auf: 'none' }), view: [-35, -30] },
  cmllEoAuf: { name: 'CMLL→EO+AUF', full: 'CMLL後のEO(AUFランダム)', gen: (o) => genCmllEo({ ...o, auf: 'random' }), view: [-35, -30] },
  cmllAuf: { name: 'CMLL+AUF', full: 'CMLL(AUFランダム)', gen: (o) => genCmll({ ...o, auf: 'random' }), view: [-35, -30] },
  cmllAfter: { name: 'CMLL後のAUF', full: 'CMLL後のAUF', gen: (o) => genCmllAfterAuf({ ...o, auf: 'none' }), view: [-35, -30] },
  cmllAfterAuf: { name: 'CMLL後のAUF(前AUFあり)', full: 'CMLL後のAUF(AUFランダム)', gen: (o) => genCmllAfterAuf({ ...o, auf: 'random' }), view: [-35, -30] },
  cmllEdge: { name: 'CMLL後のUL/UR', full: 'CMLL後のUL・URエッジの位置', gen: (o) => genCmllEdge({ ...o, auf: 'none' }), view: [-35, -30] },
  cmllEdgeAuf: { name: 'CMLL後のUL/UR(前AUFあり)', full: 'CMLL後のUL・URエッジの位置(AUFランダム)', gen: (o) => genCmllEdge({ ...o, auf: 'random' }), view: [-35, -30] },
  cmllSolve: { name: 'CMLL揃え', full: 'CMLLをキューブで揃える', gen: (o) => genCmllSolve({ ...o, auf: 'none' }), view: [-35, -30] },
  cmllSolveAuf: { name: 'CMLL揃え+AUF', full: 'CMLLをキューブで揃える(AUFランダム)', gen: (o) => genCmllSolve({ ...o, auf: 'random' }), view: [-35, -30] },
  sbSolve: { name: 'SB手順入力', full: 'SBのsquareを手順で', gen: genSbSolve, view: [-28, -35], noSlot: true },
  sbSq: { name: 'SB square', full: 'SBのsquare', gen: genSbSquare, view: [-28, -35], noSlot: true },
  lseEo: { name: 'LSE EO', full: 'LSEのEOを手順で', gen: genLseEo, view: [-35, -30], noSlot: true },
  eolr: { name: 'EOLR', full: 'EOLRを手順で', gen: genEolr, view: [-35, -30], noSlot: true },
  eolrb: { name: 'EOLRb', full: 'EOLRbを手順で', gen: genEolrb, view: [-35, -30], noSlot: true },
  eo: { name: 'EO', full: 'LSE EO', gen: genEo, view: [-40, -20], ranges: [[1, 4], [5, 6], [7, 20]] },
};

export function generate(drill, opts = {}) {
  return DRILLS[drill].gen(opts);
}

export const _internal = { eoDone, solveEo, getFb, getSb, getQtm };
