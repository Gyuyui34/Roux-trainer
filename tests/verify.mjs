// node tests/verify.mjs : 手順表と出題生成の検証
import * as C from '../js/cube.js';
import { CMLL_CASES, cmllDone, generate, _internal, badEdges, SQUARES, solvesSquare, mergeMoves, DR_POSITIONS, qtmLen, CORNER_POSITIONS, CO_ORIS, sbPieceCount, sbCatalog, sbCaseProblem, sbHintNext, sbSearch, sbPlaceSpots, SEARCH_PIECES, eoAction, eoApply, LSE_POS } from '../js/drills.js';

let fail = 0;
const check = (cond, msg) => { if (!cond) { fail++; console.log('NG:', msg); } };

// CMLL: F2B を崩さない / 42 ケースが重複しない / セットごとの数
for (const c of CMLL_CASES) {
  check(C.isSolvedAt(C.applyAlg(C.solved(), c.moves), C.F2B_STICKERS), `F2B broken: ${c.alg}`);
  check(c.set, `unknown set: ${c.alg}`);
}
const keys = new Set(CMLL_CASES.map((c) => c.key));
check(keys.size === 42, `distinct cases ${keys.size}`);
const counts = {};
CMLL_CASES.forEach((c) => (counts[c.set] = (counts[c.set] || 0) + 1));
check(JSON.stringify(counts) === JSON.stringify({ O: 2, H: 4, Pi: 6, U: 6, T: 6, S: 6, AS: 6, L: 6 }), `set counts ${JSON.stringify(counts)}`);

const UC = C.piecesStickers(C.U_CORNERS);
const cornersSolvedUpToAuf = (s) => ['', 'U', 'U2', "U'"].some((a) => C.isSolvedAt(C.applyAlg(s, a ? [a] : []), UC));

for (const drill of ['fb', 'sb', 'cmll', 'eo']) {
  const t0 = Date.now();
  for (let i = 0; i < 40; i++) {
    const p = generate(drill, {});
    check(p.choices.length === 4, `${drill} choices`);
    p.choices.forEach((ch, idx) => {
      const after = C.applyAlg(p.colors, ch.label);
      let ok;
      // CMLL は手順前の AUF を許す
      const anyAuf = (f) => ['', 'U', 'U2', "U'"].some((a) => f(C.applyAlg(C.applyAlg(p.colors, a ? [a] : []), ch.label)));
      if (drill === 'fb') ok = C.isSolvedAt(after, C.FB_STICKERS);
      if (drill === 'sb') ok = C.isSolvedAt(after, C.F2B_STICKERS);
      if (drill === 'cmll') ok = anyAuf((s) => C.isSolvedAt(s, C.F2B_STICKERS) && cornersSolvedUpToAuf(s));
      if (drill === 'eo') ok = _internal.eoDone(after);
      check(ok === (idx === p.answer), `${drill} choice ${idx} ok=${ok} answer=${p.answer} ${ch.label}`);
    });
    if (drill === 'cmll') check(p.colors[4] === 0 && p.colors[22] === 2, 'cmll centers aligned');
    if (drill !== 'fb') check(C.isSolvedAt(p.colors, drill === 'sb' ? C.FB_STICKERS : C.F2B_STICKERS), `${drill} precondition`);
  }
  console.log(drill, 'ok', `${((Date.now() - t0) / 40).toFixed(1)}ms/問`);
}
// AUF モード: なし=手順をそのままかければ解ける / ランダム=正解 AUF の後に手順で解ける
const solvedCmll = (s) => ['', 'y', 'y2', "y'", 'x', 'x2', "x'", 'z', "z'", 'z2'].some((q) => {
  const t = C.applyAlg(s, q ? [q] : []);
  return C.isSolvedAt(t, C.F2B_STICKERS) && cornersSolvedUpToAuf(t);
});
for (let i = 0; i < 60; i++) {
  const p = generate('cmll', {});
  check(p.aufAnswers === null && solvedCmll(C.applyAlg(p.colors, p.choices[p.answer].label)), 'cmll no-auf direct');
  check(p.colors[4] === 0, 'cmll no-auf centers');
  const r = generate('cmllAuf', {});
  check(r.drill === 'cmllAuf' && r.aufAnswers.length >= 1, 'cmllAuf answers');
  for (const a of ['', 'U', 'U2', "U'"]) {
    const ok = solvedCmll(C.applyAlg(C.applyAlg(r.colors, a ? [a] : []), r.choices[r.answer].label));
    check(ok === r.aufAnswers.includes(a), `cmllAuf auf ${a} ok=${ok} answers=${r.aufAnswers}`);
  }
}
console.log('auf modes checked');

// CMLL後のAUF: 答えの面の AUF をかけると U 面コーナーが揃う。最後の AUF は 4 通りとも出る
{
  const faces = {};
  const T = ['L', 'F', 'R', 'B'];
  const CEN = { R: 13, F: 22, L: 40, B: 49 };
  const FN = ['U', 'R', 'F', 'D', 'L', 'B'];
  for (let i = 0; i < 800; i++) {
    const target = T[i % 4];
    const p = generate(i % 2 ? 'cmllAfterAuf' : 'cmllAfter', { target });
    check(p.target === target && p.lColor === p.colors[CEN[target]], 'after target');
    check(p.faceAns && p.eoAnswers.length >= 1 && !p.aufAnswers && (i % 2 ? p.preAnswers.length === p.eoAnswers.length : p.eoAnswers[0].auf === ''), 'after answers shape');
    for (const e of p.eoAnswers) {
      const after = e.after.split('').map(Number);
      check(C.isSolvedAt(after, C.F2B_STICKERS), 'after f2b');
      // 答えの面の、その色のステッカーを持つ U 面コーナーは確かにその面にある
      const onFace = UC.filter((i) => after[i] === p.lColor && FN[C.STICKERS[i].face] === e.face);
      check(onFace.length === 2, `after face ${target} ${e.face}`);
      // 指定した面に持っていく AUF をかけると U 面コーナーが揃う
      const k = (['F', 'L', 'B', 'R'].indexOf(target) - ['F', 'L', 'B', 'R'].indexOf(e.face) + 4) % 4;
      const fin = C.applyAlg(after, k ? [['', 'U', 'U2', "U'"][k]] : []);
      check(C.isSolvedAt(fin, UC), `after auf ${target} ${e.face}`);
      faces[e.face] = (faces[e.face] || 0) + 1;
    }
  }
  // 手順の前の AUF を絞ると、正解の AUF にその AUF が含まれる
  for (let i = 0; i < 80; i++) {
    const p = generate('cmllAfterAuf', { target: ['L', 'F', 'R', 'B'][i % 4], preAufs: ["U'"] });
    check(p.preAnswers.includes("U'"), `after preAufs ${p.preAnswers}`);
  }
  // 複数の色を渡すとその中から選ばれる
  const got = new Set(Array.from({ length: 60 }, () => generate('cmllAfter', { target: ['F', 'B'] }).target));
  check(got.size === 2 && got.has('F') && got.has('B'), `after multi targets ${[...got]}`);
  check(['F', 'R', 'B', 'L'].every((f) => faces[f] > 60), `after faces ${JSON.stringify(faces)}`);
  console.log('cmll after-auf checked', faces);
}

// CMLL後の UL/UR: 回した後の盤面で、答えの位置に UL(U色+L色)・UR(U色+R色)のエッジがある
for (let i = 0; i < 300; i++) {
  const p = generate(i % 2 ? 'cmllEdgeAuf' : 'cmllEdge', {});
  check(p.edgeAns && !p.aufAnswers && p.eoAnswers.length >= 1, 'edge shape');
  for (const e of p.eoAnswers) {
    const after = e.after.split('').map(Number);
    check(C.isSolvedAt(after, C.F2B_STICKERS) && cornersSolvedUpToAuf(after), 'edge after solved');
    const has = (pos, cols) => C.piecesStickers([pos]).map((k) => after[k]).sort().join() === cols.sort().join();
    check(has(e.ul, [0, 4]) && has(e.ur, [0, 1]) && e.ul !== e.ur, `edge pos ${e.ul} ${e.ur}`);
  }
}
for (let i = 0; i < 60; i++) {
  const p = generate('cmllEdgeAuf', { preAufs: ['U2'], distinct: false });
  check(p.preAnswers.includes('U2') && p.distinct === false, 'edge preAufs/distinct');
}
console.log('cmll edge checked');

// CMLL→EO: 揃っていないエッジの数は偶数。判定は eoDone と一致(0 個 ⇔ EO 完成)
const dist = {};
for (let i = 0; i < 300; i++) {
  const p = generate(i % 2 ? 'cmllEoAuf' : 'cmllEo', {});
  check(p.eoAnswers.length >= 1 && (i % 2 ? p.aufAnswers.length === p.eoAnswers.length : p.eoAnswers[0].auf === ''), 'eo answers shape');
  for (const e of p.eoAnswers) {
    const after = e.after.split('').map(Number);
    // 記録された「回した後」は実際に AUF → 手順をかけた状態と一致し、CMLL が解けている
    check(after.join('') === C.applyAlg(C.applyAlg(p.colors, e.auf ? [e.auf] : []), p.alg).join(''), 'eo after matches');
    check(C.isSolvedAt(after, C.F2B_STICKERS) && cornersSolvedUpToAuf(after), 'cmllEo after solved');
    check(e.bad.length % 2 === 0, `eo bad count odd ${e.bad}`);
    check((e.bad.length === 0) === _internal.eoDone(after), `eo consistency ${e.bad}`);
    dist[e.bad.length] = (dist[e.bad.length] || 0) + 1;
  }
}
// M を 1 回かけても判定が変わらない(揃っている/いないは M 列の向きの基準で不変)
for (let i = 0; i < 100; i++) {
  const s = C.applyAlg(C.solved(), C.randomMoves(['M', "M'", 'M2', 'U', "U'", 'U2'], 20));
  const before = badEdges(s).length;
  // センターが揃っている(または M2 ずれ)ときは U で揃っていないエッジの数は変わらない
  if (s[4] === 0 || s[4] === 3) check(badEdges(C.applyAlg(s, ['U'])).length === before, 'U keeps bad count');
  check(_internal.eoDone(s) === (before === 0), 'eoDone matches badEdges');
}
// SB square: 手数の範囲を指定したら、正解も選択肢も範囲内
for (const [a, b] of [[2, 5], [3, 6], [6, 9], [2, 9], [4, 8]]) {
  for (let i = 0; i < 15; i++) {
    const p = generate('sbSq', { minLen: a, maxLen: b });
    const nums = p.choices.map((c) => Number(c.label.replace('手', '')));
    check(nums.every((n) => n >= a && n <= b) && nums.includes(Number(p.caseKey.replace('手', ''))), `sbSq range ${a}-${b}: ${nums} ${p.caseKey}`);
  }
}
// SB 手順入力: square のもう一つのエッジとコーナーの位置・向きの指定
{
  const all = sbPieceCount({ side: 'front' });
  check(all === 5180, `piece count all ${all}`);
  const sum = (key, list) => list.reduce((a, v) => a + sbPieceCount({ side: 'front', [key]: v }), 0);
  check(sum('coOri', Object.keys(CO_ORIS)) === all, 'corner ori partition');
  check(sum('coPos', CORNER_POSITIONS.map((p) => [p])) === all, 'corner pos partition');
  check(sum('e2Pos', DR_POSITIONS.map((p) => [p])) === all, 'edge2 pos partition');
  check(sum('e2Ori', ['good', 'bad']) === all, 'edge2 ori partition');
  check(sbPieceCount({ side: 'front', drPos: ['FR'], e2Pos: ['FR'] }) === 0, 'impossible combo');
  for (const side of ['front', 'back']) {
    const c = side === 'front' ? 'DRF' : 'DRB', e = side === 'front' ? 'FR' : 'BR';
    for (const opts of [{ coPos: ['UFR'], coOri: 'cw' }, { e2Pos: ['UB'], e2Ori: 'bad', coPos: ['DFR', 'DBR'], coOri: 'good' }, { drPos: ['DR'], drOri: 'bad', e2Pos: ['UL'], coPos: ['UBL'], coOri: 'ccw' }]) {
      const all2 = DR_POSITIONS;
      const p = generate('sbSolve', { side, drPos: all2, drOri: 'any', ...opts });
      const ok = (pos, ori, v, o) => (!pos || pos.includes(v)) && (!ori || ori === o);
      check(p.optLen >= 2 && p.square === side && ok(opts.e2Pos, opts.e2Ori, p.e2Pos, p.e2Ori) && ok(opts.coPos, opts.coOri, p.coPos, p.coOri) && ok(opts.drPos, opts.drOri, p.drPos, p.drOri), `piece cond ${side} ${JSON.stringify(opts)} → ${p.e2Pos}/${p.e2Ori} ${p.coPos}/${p.coOri}`);
    }
  }
  // 時計回りの定義: UFR の位置で D 色が R 面にあれば時計回り
  const n = sbPieceCount({ side: 'front', coPos: ['UFR'], coOri: 'cw' }), m = sbPieceCount({ side: 'front', coPos: ['UFR'], coOri: 'ccw' });
  check(n > 0 && m > 0, 'cw/ccw both occur');
}
// SB 手順入力: QSTM で手数を指定すると、その QSTM 最短手数の問題が出る
for (const side of ['front', 'back']) {
  for (const len of [2, 6, 8, 11]) {
    const p = generate('sbSolve', { side, len, metric: 'qstm' });
    check(p.qOptLen === len && p.caseKey === `${side} QSTM${len}手`, `sbSolve qstm ${side} ${len}: ${p.qOptLen}`);
  }
}
// SB 手順入力: 指定どおりの手数・square。180°回しをボタン 2 回で入力しても揃う
// パッドは U U' M M' R R'。r は M' R、r' は M R' で入力する
const PRESS = { r: ["M'", 'R'], "r'": ['M', "R'"] };
const quarter = (m) => (m.endsWith('2') ? [m[0], m[0]] : [m]).flatMap((q) => PRESS[q] || [q]);
for (const side of ['front', 'back']) {
  for (const len of [2, 4, 6, 9]) {
    const p = generate('sbSolve', { side, len });
    check(p.square === side && p.optLen === len && C.isSolvedAt(p.colors, C.FB_STICKERS), `sbSolve ${side} ${len} meta`);
    for (const alg of p.sbSols[side]) {
      const presses = alg.split(' ').flatMap(quarter);
      check(solvesSquare(p.colors, side, presses), `sbSolve ${side} ${len} solves: ${alg}`);
      check(alg.split(' ').length >= len && mergeMoves(presses).length === alg.split(' ').length, `sbSolve merge ${alg}`);
    }
    check(!solvesSquare(p.colors, side, []), 'sbSolve unsolved at start');
    check(p.qOptLen === qtmLen(p.qtmSols[side][0].split(' ')), 'sbSolve qOptLen');
    check(p.highlight.split('').filter((x) => x === '1').length === 8, 'sbSolve highlights only the 3 square pieces + R center');
  }
}
// SB 手順入力のヒント: 毎回 QSTM の最短手順の最初の 1 手を回し、手数が減る。最後の 1 手は出さない
for (const [side, opts] of [['front', { len: 7 }], ['back', { len: 5, metric: 'qstm' }], ['both', { len: 6, lenMax: 7 }]]) {
  const p0 = generate('sbSolve', { side, ...opts });
  let p = p0;
  for (let n = 1; ; n++) {
    const h = sbHintNext(p);
    if (!h) { check(p.optLen <= 1, `hint stops only at last move ${side}`); break; }
    check(h.hints.length === n && h.hintOf === p0 && h.caseKey === p0.caseKey, `hint meta ${side}`);
    check(h.qOptLen < p.qOptLen && h.optLen <= p.optLen && h.optLen >= p.optLen - 1, `hint shortens ${side} ${p.qOptLen}->${h.qOptLen}`);
    check(C.isSolvedAt(C.applyAlg(p.colors, C.parseAlg(h.hints[n - 1])), C.FB_STICKERS), `hint keeps FB ${side}`);
    check(JSON.stringify(C.applyAlg(p.colors, C.parseAlg(h.hints[n - 1]))) === JSON.stringify(h.colors), `hint board ${side}`);
    const ks = side === 'both' ? ['front', 'back'] : [side];
    for (const k of ks) for (const alg of h.sbSols[k]) check(solvesSquare(h.colors, k, alg.split(' ').flatMap(quarter)), `hint sol ${side} ${alg}`);
    check(!solvesSquare(h.colors, side, []), `hint not solved yet ${side}`);
    p = h;
  }
  check(p !== p0, `hint used at least once ${side}`);
}
// SB 手順入力(DR エッジの位置で指定): DR エッジが指定した位置にあり、示した最短手順で揃う
const piece0 = (n) => C.piecesStickers([n]);
for (const pos of DR_POSITIONS) {
  for (const side of ['front', 'back']) {
    const ori = side === 'front' ? 'good' : 'bad';
    const p = generate('sbSolve', { side, drPos: [pos], drOri: ori });
    // D 色(3)のステッカーの面で向きを確かめる
    const dAt = piece0(pos).find((i) => C.applyAlg(C.solved(), p.scramble)[i] === 3);
    const dFace = C.FACES[Math.floor(dAt / 9)];
    check(p.drOri === ori && ((['FR', 'BR'].includes(pos) ? 'FB' : 'UD').includes(dFace) === (ori === 'good')), `sbSolve DR@${pos} eo ${ori} (${dFace})`);
    const at = C.applyAlg(C.solved(), p.scramble);
    const piece = C.piecesStickers([pos]);
    check(p.drPos === pos && piece.some((i) => at[i] === 3) && piece.some((i) => at[i] === 1), `sbSolve DR@${pos} ${side}`);
    check(p.optLen >= 2 && p.sbSols[side][0].split(' ').length === p.optLen && solvesSquare(p.colors, side, p.sbSols[side][0]), `sbSolve DR@${pos} ${side} solution`);
  }
}
const sqDone = (st, k) => C.isSolvedAt(st, C.piecesStickers(SQUARES[k].pieces));
// QTM の解答例: 揃う / HTM の解より QTM で長くない / 短い順 / 小さい手数では本当に最短
const SB_QUARTER = ['U', "U'", 'R', "R'", 'r', "r'", 'M', "M'"];
const shorterQ = (st, k, depth) => sqDone(st, k) || (depth > 0 && SB_QUARTER.some((m) => shorterQ(C.applyAlg(st, [m]), k, depth - 1)));
for (let i = 0; i < 40; i++) {
  const p = i % 2 ? generate('sbSq') : generate('sbSolve', { side: i % 4 ? 'front' : 'back', len: 2 + (i % 5) });
  for (const [k, list] of Object.entries(p.qtmSols)) {
    const qs = list.map((a) => qtmLen(a.split(' ')));
    check(list.every((a) => sqDone(C.applyAlg(p.colors, a), k)), `qtm solves ${k}`);
    check(qs.every((q, j) => !j || qs[j - 1] <= q), `qtm sorted ${qs}`);
    check(qs[0] <= Math.min(...p.sbSols[k].map((a) => qtmLen(a.split(' ')))), `qtm <= htm-sol qtm ${k}`);
    if (qs[0] <= 5) check(!shorterQ(p.colors, k, qs[0] - 1), `qtm optimal ${k} ${list[0]}`);
  }
}
// SB square: 示した手順で square が揃う / FB は揃ったまま / 手数より短い解がない
const SB_SET = C.expandMoveSet(['U', 'R', 'r', 'M']);
const anyShorter = (st, k, depth) => {
  if (sqDone(st, k)) return true;
  if (!depth) return false;
  return SB_SET.some((m) => anyShorter(C.applyAlg(st, [m]), k, depth - 1));
};
for (let i = 0; i < 60; i++) {
  const p = generate('sbSq');
  check(C.isSolvedAt(p.colors, C.FB_STICKERS), 'sbSq FB solved');
  check(p.colors[4] === 0, 'sbSq centers aligned');
  const best = Number(p.caseKey.replace('手', ''));
  check(p.choices[p.answer].label === p.caseKey, 'sbSq answer label');
  for (const k of Object.keys(SQUARES)) {
    const m = p.explain.match(new RegExp(`${SQUARES[k].name} (\\d+)手 \\(([^/)]+)`));
    const len = Number(m[1]);
    check(sqDone(C.applyAlg(p.colors, m[2].trim()), k), `sbSq ${k} solution works`);
    check(len >= best && p.aufAnswers.includes(k) === (len === best), `sbSq ${k} answer set`);
    if (len <= 4) check(!anyShorter(p.colors, k, len - 1), `sbSq ${k} optimal`);
  }
}
// SB 学習: 手数ごとの一覧を合わせると 2 手以上の全ケース。各ケースの盤面は一覧の手数どおり
for (const side of ['front', 'back']) {
  let tot = 0, totQ = 0;
  for (let n = 2; n <= 10; n++) tot += sbCatalog({ side, len: n, metric: 'stm' }).length;
  for (let n = 2; n <= 11; n++) totQ += sbCatalog({ side, len: n, metric: 'qstm' }).length;
  check(tot === 5180 && totQ === 5180, `sbCatalog ${side} total ${tot} ${totQ}`);
  const list = sbCatalog({ side, len: 4, metric: 'qstm' });
  check(list.every((c, i) => !i || list[i - 1].stm <= c.stm), 'sbCatalog sorted');
  for (const c of list.slice(0, 40)) {
    const p = sbCaseProblem(side, c.id);
    check(p.qOptLen === c.qstm && p.optLen === c.stm && p.caseNo === c.id, `sbCaseProblem ${side}#${c.id}`);
    check(C.isSolvedAt(p.colors, C.FB_STICKERS) && p.colors[4] === 0, 'sbCaseProblem FB/centers');
    check(sqDone(C.applyAlg(p.colors, p.qtmSols[side][0]), side), 'sbCaseProblem solution');
    const g = generate('sbSolve', { side, caseNo: c.id });
    check(g.caseNo === c.id, 'genSbSolve caseNo');
  }
  const pc = sbCatalog({ side, drPos: ['UF'], drOri: 'good', e2Pos: null, e2Ori: 'any', coPos: null, coOri: 'any' });
  check(pc.length === sbPieceCount({ side, drPos: ['UF'], drOri: 'good', e2Pos: null, e2Ori: 'any', coPos: null, coOri: 'any' }) && pc.every((c) => c.dr.pos === 'UF' && c.dr.ori === 'good'), 'sbCatalog pieces');
}
// SB 検索: R 面ステッカーの位置 3 つで全 5184 ケースが 1 つずつ決まり、盤面の R 面の色がタップした位置にある
for (const side of ['front', 'back']) {
  const n = SEARCH_PIECES[side];
  const ids = new Set();
  let cnt = 0, ok = true;
  for (const dr of sbPlaceSpots(n.dr)) for (const e2 of sbPlaceSpots(n.e2)) for (const co of sbPlaceSpots(n.co)) {
    const r = sbSearch(side, { dr, e2, co });
    if (r.id == null) continue;
    cnt++;
    ids.add(r.id);
    if (r.stm === 255 || ![dr, e2, co].every((i) => r.colors[i] === 1)) ok = false;
    if (cnt % 97 === 0 && r.stm >= 2) {
      const p = sbCaseProblem(side, r.id);
      if (p.optLen !== r.stm || [...r.highlight].some((h, i) => h === '1' && p.colors[i] !== r.colors[i])) ok = false;
    }
  }
  check(cnt === 5184 && ids.size === 5184 && ok, `sbSearch ${side} ${cnt} ${ids.size}`);
}
// LSE EO: 表の手数が総当たりと一致・解答例で揃う・条件どおりに出る
{
  const L = await import('../js/lse.js');
  const brute = (cols, depth) => L.solvesEo(cols, []) || (depth > 0 && L.MOVES.some((m) => brute(C.applyAlg(cols, [m]), depth - 1)));
  for (const n of L.START_LENS) {
    for (let i = 0; i < (n <= 5 ? 6 : 2); i++) {
      const p = L.genLseEo({ by: 'len', len: n });
      check(p && p.optQ === n, `lseEo len ${n}`);
      check(C.isSolvedAt(p.colors, C.F2B_STICKERS) && (p.colors[4] === 0 || p.colors[31] === 0), 'lseEo start');
      for (const a of p.lseSols) check(L.solvesEo(p.colors, a.split(' ')) && qtmLen(a.split(' ')) === n, `lseEo sol ${a}`);
      if (n <= 6) check(!brute(p.colors, n - 1), `lseEo optimal ${n}`);
      check(L.solvesEo(C.applyAlg(C.solved(), p.scramble.split(' ')), p.lseSols[0].split(' ')), 'lseEo scramble');
    }
  }
  const p = L.genLseEo({ by: 'pos', counts: [4], pos: { UF: 'bad', DB: 'good' } });
  check(p.badPos.length === 4 && p.badPos.includes('UF') && !p.badPos.includes('DB'), `lseEo pos ${p.badPos}`);
}
// EOLR: 表の手数が総当たりと一致・解答例とスクランブルが合う・条件どおりに出る
{
  const E = await import('../js/eolr.js');
  const brute = (cols, depth) => E.solvesEolr(cols, []) || (depth > 0 && E.MOVES.some((m) => brute(C.applyAlg(cols, [m]), depth - 1)));
  const I = E._internal;
  let mism = 0;
  for (let k = 0; k < 3000; k++) {
    const x = Math.floor(Math.random() * I.N), mi = k % 4;
    if (I.encS(E.fromColors(C.applyAlg(I.toColors(I.decR(x), 0), [E.MOVES[mi]]))) !== I.stepR(x, mi)) mism++;
  }
  check(!mism, `eolr move table ${mism}`);
  check(E.EOLR_LENS[0] === 1 && E.EOLR_LENS.at(-1) === 13, `eolr lens ${E.EOLR_LENS}`);
  for (const n of E.EOLR_LENS) {
    for (let i = 0; i < (n <= 6 ? 5 : 2); i++) {
      const p = E.genEolr({ by: 'len', len: n });
      check(p && p.optQ === n, `eolr len ${n}`);
      check(C.isSolvedAt(p.colors, C.F2B_STICKERS) && (p.colors[4] === 0 || p.colors[31] === 0), 'eolr start');
      check(C.applyAlg(C.solved(), p.scramble.split(' ')).every((v, j) => v === p.colors[j]), 'eolr scramble');
      for (const a of p.lseSols) check(E.solvesEolr(p.colors, a.split(' ')) && qtmLen(a.split(' ')) === n, `eolr sol ${a}`);
      if (n <= 7) check(!brute(p.colors, n - 1), `eolr optimal ${n}`);
      check(!E.solvesEolr(p.colors, []), 'eolr unsolved');
    }
  }
  // 完成形: UL と UR が入れ替わっていてもよい。U 色が D 面でないとだめ
  check(E.solvesEolr(C.solved(), ['U', 'M', 'M']) && E.solvesEolr(C.solved(), ["U'", 'M', 'M']) && !E.solvesEolr(C.solved(), ['U', 'M']), 'eolr U M2 / U-prime M2');
  const p = E.genEolr({ by: 'pos', counts: [0], ul: ['UR'], ur: ['UL'] });
  check(p && p.badPos.length === 0, 'eolr pos counts');
  const st = E.fromColors(p.colors);
  check(st.perm[3] === 2 && st.perm[2] === 3, 'eolr pos ul/ur');
  check(E.eolrCount({ by: 'pos', counts: [0], ul: ['UR'], ur: ['UL'] }) > 0 && E.eolrCount({ by: 'pos', ul: ['UL'], ur: ['UL'] }) === 0, 'eolr count');
}
// EOLRb: 完成形・最短・スクランブル・条件
{
  const B = await import('../js/eolrb.js');
  const unp = (a) => a.replace(/[()]/g, '');
  // 最初の AUF は (U) のようにカッコ付き、手数に数えない(2026-12-12)
  const aq = (a) => qtmLen(a.split(' ').filter((m) => m[0] !== '('));
  const ex = (a) => unp(a).split(' ').flatMap((m) => (m.endsWith('2') ? [m[0], m[0]] : [m]));
  check(B.solvesEolrb(C.solved(), ['U']) && B.solvesEolrb(C.solved(), ["U'"]) && !B.solvesEolrb(C.solved(), []) && !B.solvesEolrb(C.solved(), ['U', 'U']), 'eolrb goal U');
  check(B.solvesEolrb(C.solved(), ['M', 'U']), 'eolrb goal center F/B');
  const brute = (cols, depth) => B.solvesEolrb(cols, []) || (depth > 0 && B.MOVES.some((m) => brute(C.applyAlg(cols, [m]), depth - 1)));
  for (const n of B.eolrbLens()) {
    for (let i = 0; i < (n <= 6 ? 4 : 1); i++) {
      const p = B.genEolrb({ by: 'len', len: n });
      check(p && p.optQ === n, `eolrb len ${n}`);
      check(C.isSolvedAt(p.colors, C.F2B_STICKERS) && (p.colors[4] === 0 || p.colors[31] === 0), 'eolrb start');
      check(C.applyAlg(C.solved(), p.scramble.split(' ')).every((v, j) => v === p.colors[j]), 'eolrb scramble');
      for (const a of p.lseSols) check(B.solvesEolrb(p.colors, ex(a)) && aq(a) === n && !/\(/.test(a.split(' ').slice(1).join(' ')), `eolrb sol ${a}`);
      if (n <= 7) check(['', 'U', 'U2', "U'"].every((u) => !brute(C.applyAlg(p.colors, u ? [u] : []), n - 1)), `eolrb optimal ${n}`);
    }
  }
  const p = B.genEolrb({ by: 'pos', counts: [2], ul: ['DF'], ur: null });
  check(p && p.badPos.length === 2, 'eolrb pos');
  // ケース一覧: 960 ケース、代表の形はコーナーが揃っていて、解答例で揃う。選んだケースから出題
  const cases = B.eolrbCases();
  check(cases.length === 960 && new Set(cases.map((c) => c.id)).size === 960, `eolrb cases ${cases.length}`);
  const UCs = C.piecesStickers(C.U_CORNERS);
  for (const c of cases.filter((_, i) => i % 37 === 0)) {
    for (const center of ['u', 'd']) {
      const q = B.eolrbCaseProblem(c.id, center);
      check(q && q.optQ === (center === 'd' ? c.lenD : c.lenU) && C.isSolvedAt(q.colors, UCs) && C.isSolvedAt(q.colors, C.F2B_STICKERS), `eolrb case ${c.id} ${center}`);
      for (const a of q.lseSols) check(B.solvesEolrb(q.colors, ex(a)) && aq(a) === q.optQ, `eolrb case sol ${a}`);
      check(C.applyAlg(C.solved(), q.scramble.split(' ')).every((v, j) => v === q.colors[j]), 'eolrb case scramble');
    }
    const g = B.genEolrb({ by: 'cases', cases: [c.id] });
    check(c.lenU === 0 ? !g : g && g.lrbCase === c.id && g.optQ > 0, 'eolrb case gen');
  }
  // r・R も使う短い手順: 99 ケース(最初の AUF を数えない)(代表の形)。r・R の完成形 = SB・FB が元どおり、U を何回か回すとコーナーが揃い
  // そのとき UL・UR も元の位置(= ブロックが U 面のどこにあってもよい)、EO が揃っている。<M,U> より短い
  const F2Bx = C.F2B_STICKERS.filter((i) => i !== 13 && i !== 40);
  const E = await import('../js/eolr.js');
  const rrOk = (cols, alg) => {
    let st = C.applyAlg(cols, unp(alg).split(' '));
    if (!C.isSolvedAt(st, F2Bx)) return false;
    for (let k = 0; !C.isSolvedAt(st, UCs); k++) { if (k === 3) return false; st = C.applyAlg(st, ['U']); }
    const s = E.fromColors(st);
    return s.perm[2] === 2 && s.perm[3] === 3 && s.ori.every((o, i) => o === (i === 2 || i === 3 ? 0 : s.c % 2));
  };
  let nrr = 0;
  for (const c of cases) {
    for (const center of ['u', 'd']) {
      const q = B.eolrbCaseProblem(c.id, center);
      if (!q.rr) continue;
      if (center === 'u') nrr++;
      check(q.rr.q < q.optQ && q.rr.sols.every((a) => rrOk(q.colors, a) && aq(a) === q.rr.q), `eolrb rr ${c.id} ${center}`);
    }
  }
  check(nrr === 99, `eolrb rr cases ${nrr}`);
  // r・R・F の手順: FB・SB も元どおりで同じ完成形。<M,U> と r・R だけの最短より短い
  let nrf = 0;
  for (const c of cases) {
    const q = B.eolrbCaseProblem(c.id, 'u');
    if (!q.rf) continue;
    nrf++;
    check(q.rf.q < q.optQ && (!q.rr || q.rf.q < q.rr.q) && q.rf.sols.every((a) => rrOk(q.colors, a) && aq(a) === q.rf.q && /F/.test(a)), `eolrb rf ${c.id}`);
  }
  check(nrf === 195, `eolrb rf cases ${nrf}`);
  // r・R・f の手順(24 ケース): FB・SB・センターも元どおりで同じ完成形。r・R・F の最短より短い
  let nrw = 0;
  for (const c of cases) {
    const q = B.eolrbCaseProblem(c.id, 'u');
    if (!q.rw) continue;
    nrw++;
    const rfBest = Math.min(q.optQ, q.rr ? q.rr.q : 99, q.rf ? q.rf.q : 99);
    check(q.rw.q < rfBest && q.rw.sols.every((a) => rrOk(q.colors, a) && C.isSolvedAt(C.applyAlg(q.colors, unp(a).split(' ')), C.F2B_STICKERS) && aq(a) === q.rw.q && /f/.test(a)), `eolrb rw ${c.id}`);
  }
  check(nrw === 24, `eolrb rw cases ${nrw}`);
  // 練習の出題(AUF ありの形)でも、付いている r・R の手順で揃う
  let nrr2 = 0;
  const rrIds = cases.filter((c) => B.eolrbCaseProblem(c.id, 'u').rr).map((c) => c.id);
  for (let i = 0; i < 300; i++) {
    const g = B.genEolrb({ by: 'cases', cases: rrIds });
    if (!g.rr) continue;
    nrr2++;
    check(g.rr.sols.every((a) => rrOk(g.colors, a) && aq(a) === g.rr.q) && g.rr.q < g.optQ, 'eolrb rr gen');
    if (g.rf) check(g.rf.sols.every((a) => rrOk(g.colors, a) && aq(a) === g.rf.q) && g.rf.q < g.rr.q, 'eolrb rf gen');
    if (g.rw) check(g.rw.sols.every((a) => rrOk(g.colors, a) && aq(a) === g.rw.q), 'eolrb rw gen');
  }
  check(nrr2 > 0, 'eolrb rr gen some');
}
// SB 手順入力「短い方」: 指定手数が front/back の短い方。短い方の解答例でどちらかが揃う
for (const metric of ['stm', 'qstm']) {
  for (let i = 0; i < 6; i++) {
    const n = 4 + i;
    const p = generate('sbSolve', { side: 'both', len: n, metric });
    check((metric === 'qstm' ? p.qOptLen : p.optLen) === n, `sbSolve both ${metric} ${n}`);
    const bestQ = Object.values(p.qtmSols).map((l) => l[0]).sort((a, b) => qtmLen(a.split(' ')) - qtmLen(b.split(' ')))[0];
    check(solvesSquare(p.colors, 'both', bestQ.split(' ')) && qtmLen(bestQ.split(' ')) === p.qOptLen, 'sbSolve both sol');
    check(!solvesSquare(p.colors, 'both', []), 'sbSolve both unsolved');
  }
}
// 範囲指定: front と back の両方の最短手数が 最短〜最長 に入る
for (const [metric, lo, hi] of [['stm', 3, 5], ['qstm', 6, 9], ['stm', 2, 2], ['qstm', 11, 11]]) {
  for (let i = 0; i < 4; i++) {
    const p = generate('sbSolve', { side: 'both', len: lo, lenMax: hi, metric });
    const lens = Object.keys(SQUARES).map((k) => (metric === 'qstm' ? qtmLen(p.qtmSols[k][0].split(' ')) : p.sbSols[k][0].split(' ').length));
    check(lens.every((n) => n >= lo && n <= hi), `sbSolve both range ${metric} ${lo}-${hi}: ${lens}`);
  }
  const q = generate('sbSolve', { side: 'front', len: lo, lenMax: hi, metric });
  const n = metric === 'qstm' ? q.qOptLen : q.optLen;
  check(n >= lo && n <= hi, `sbSolve front range ${metric} ${lo}-${hi}: ${n}`);
}
// レート戦: SB 手数当ての短い方の QSTM がちょうど指定の手数
for (const q of [2, 6, 11]) {
  const p = generate('sbSq', { minLen: 2, maxLen: 11, metric: 'qstm', exactQ: q });
  check(p.qOptLen === q, `sbSq exactQ ${q}: ${p.qOptLen}`);
}
// レートの計算(store.js は localStorage を使うので仮のものを置く)
{
  const mem = {};
  globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const S = await import('../js/store.js');
  check(S.ratingOf('eolr').r === 1000, 'rating start');
  const up = S.recordAnswer({ drill: 'eolr', caseKey: 'x', ok: true, mode: 'practice', combo: 0, rateQ: 10 }).rating;
  const up2 = S.recordAnswer({ drill: 'eolr', caseKey: 'x', ok: true, mode: 'practice', combo: 0, rateQ: 3 }).rating;
  check(up.delta > up2.delta && up2.delta >= 1, `harder correct gains more: ${up.delta} ${up2.delta}`);
  const dn = S.recordAnswer({ drill: 'eolr', caseKey: 'x', ok: false, mode: 'practice', combo: 0, rateQ: 3 }).rating;
  check(dn.delta < -30, `easy miss loses a lot: ${dn.delta}`);
  check(S.recordAnswer({ drill: 'eolr', caseKey: 'x', ok: true, mode: 'review', combo: 0, rateQ: 5 }).rating === null, 'review not rated');
  check(S.recordAnswer({ drill: 'cmll', caseKey: 'x', ok: true, mode: 'practice', combo: 0, rateQ: 5 }).rating === null, 'cmll not rated');
  check(S.ratingOf('eolr').n === 3 && S.ratingOf('eolr').hist.length === 3, 'rating history');
  // ずっと 6 手の問題を半分正解すると 1000 付近に落ち着く
  let ev = [];
  for (let i = 0; i < 400; i++) ev.push(...S.recordAnswer({ drill: 'lseEo', caseKey: 'x', ok: i % 2 === 0, mode: 'test', combo: 0, rateQ: 6 }).events);
  check(Math.abs(S.ratingOf('lseEo').r - 1000) < 40, `converges ${S.ratingOf('lseEo').r}`);
  for (let i = 0; i < 40; i++) ev.push(...S.recordAnswer({ drill: 'lseEo', caseKey: 'x', ok: true, mode: 'practice', combo: 0, rateQ: 12 }).events);
  check(ev.some((e) => e.type === 'rankup'), 'rankup event');
  check(S.rankOf(799).name === 'ブロンズ' && S.rankOf(1000).name === 'ゴールド', 'ranks');
}
// CMLL をキューブで揃える: 出題時は未完成、答えの手順で完成、持ち替え・M・AUF を足しても完成、R で崩れる
for (let i = 0; i < 100; i++) {
  const p = generate(i % 2 ? 'cmllSolveAuf' : 'cmllSolve', {});
  check(p.solveCube && !cmllDone(p.colors), 'cmllSolve start not solved');
  const s = C.applyAlg(p.colors, p.revealAlg);
  check(cmllDone(s), `cmllSolve reveal solves ${p.revealAlg}`);
  for (const t of ['y', 'x2', "z'", 'M', 'U2', "x y2 M' z"]) check(cmllDone(C.applyAlg(s, t)), `cmllSolve after ${t}`);
  check(!cmllDone(C.applyAlg(s, 'R')), 'cmllSolve R breaks');
}
console.log('cmllSolve ok');
console.log('cmllEo bad-edge counts', JSON.stringify(dist));

// EO遷移: 手順の作用(エッジの移動+反転)が、実際に回した後の badEdges と一致する
for (let i = 0; i < 400; i++) {
  const p = generate(i % 2 ? 'cmllEoAuf' : 'cmllEo', {});
  const before = badEdges(p.colors);
  const vec = LSE_POS.map((x) => (before.includes(x) ? 1 : 0));
  for (const e of p.eoAnswers) {
    const a = eoAction(`${e.auf} ${p.alg}`);
    const got = LSE_POS.filter((_, k) => eoApply(a, vec)[k]);
    check(got.join() === e.bad.join(), `eoAction ${e.auf} ${p.alg}: ${got} vs ${e.bad}`);
  }
}
// 持ち替え・M 列ずれの入った手順も読める
check(eoAction("R U R' U R U2 R' y") && eoAction("r U R' U R U2 r'") && eoAction("M' R U R' U R U2 R'"), 'eoAction rotation/M');
console.log('eoAction ok');
// 学習 CMLL後のAUF: 回す前に (前AUF+手順) を回すと回した後になり、最後の AUF で答える色の面が揃う。練習の pairs も同じ最後の AUF
{
  const D = await import('../js/drills.js');
  for (const c of D.CMLL_CASES) {
    for (const f of ['', 'U', 'U2', "U'"]) {
      for (const pre of ['', 'U2']) {
        const r = D.cmllAfterCase(c.alg, f, pre);
        check(r && r.finalAuf === f, `afterCase ${c.name} ${f}`);
        const got = C.applyAlg(r.before, C.parseAlg([pre, c.alg].filter(Boolean).join(' ')));
        check(C.isSolvedAt(got, C.F2B_STICKERS), `afterCase f2b ${c.name}`);
        for (const t of D.AFTER_TARGETS) check(D.aufToward(r.faceOf(t), t) === f, `afterCase target ${c.name} ${t}`);
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const c = D.CMLL_CASES[i % 42], f = ['', 'U', 'U2', "U'"][i % 4];
    const p = generate(i % 2 ? 'cmllAfterAuf' : 'cmllAfter', { pairs: [[c.name, f]], target: ['R'], preAufs: ['U'] });
    check(p.eoAnswers.some((e) => D.aufToward(e.face, 'R') === f) && p.alg === c.alg, `after pairs ${c.name} ${f}`);
  }
  console.log('afterLearn ok');
}
// EOLRb 学習詳細のスクランブル: 完成状態から回すと、どの手順(r・R・F・f 込みも)でもそのケースの盤面になる
{
  const B = await import('../js/eolrb.js');
  const { u2p } = await import('../js/player.js');
  let lenSum = 0, cnt = 0;
  for (const c of B.eolrbCases()) for (const ce of ['u', 'd']) {
    const p = B.eolrbCaseProblem(c.id, ce);
    if (!p) continue;
    for (const alg of [...p.lseSols, ...['rr', 'rf', 'rw'].flatMap((k) => (p[k] ? p[k].sols : []))]) {
      const s = B.fullScramble(p.colors, u2p(alg).replace(/[()]/g, ' ').trim().split(/\s+/));
      // 同じケース: UL・UR の位置、6 か所の向き、コーナーのずれ、センターの U/D 面か F/B 面かが同じ。LSE 以外は同じ。4c とセンター M2 は問わない
      const got = s && C.applyAlg(C.solved(), s);
      const { stateOf, NON_LSE } = B._internalB, R2 = (await import('../js/eolr.js'))._internal;
      const key = (cols) => { const y = stateOf(cols), st = R2.decR(y >> 2); return [st.perm.indexOf(2), st.perm.indexOf(3), st.ori.join(''), y & 3, st.c % 2].join('|'); };
      check(got && key(got) === key(p.colors) && NON_LSE().every((i) => got[i] === p.colors[i]) && B._internalB.buildFree()[B._internalB.stateOf(C.applyAlg(got, C.parseAlg(alg)))] === 0, `eolrb fullScramble ${c.id} ${ce} ${alg}`);
      lenSum += s ? s.length : 0; cnt++;
    }
  }
  console.log('eolrb scramble ok', (lenSum / cnt).toFixed(1));
}
// EOLRb: 出題した局面から学習一覧のケース番号に戻せる(AUF・センターU/D がランダムでも)
{
  const B = await import('../js/eolrb.js');
  const ids = new Set(B.eolrbCases().map((c) => c.id));
  for (const c of B.eolrbCases()) for (const ce of ['u', 'd']) check(B.eolrbCaseProblem(c.id, ce).lrbCaseId === c.id, `lrbCaseId ${c.id} ${ce}`);
  const some = B.eolrbCases().slice(0, 960).map((c) => c.id);
  for (let i = 0; i < 300; i++) { const p = B.genEolrb({ by: 'cases', cases: [some[i % some.length]] }); check(!p || p.lrbCaseId === some[i % some.length], `genEolrb case ${some[i % some.length]}`); }
  for (let i = 0; i < 200; i++) { const p = B.genEolrb({ by: 'len', len: 1 + (i % 12) }); if (p) check(p.lrbCaseId == null || ids.has(p.lrbCaseId), 'random case id'); }
  console.log('lrbCaseId ok');
}
// EOLRb 自分の手順の判定: 表の手順(<M,U>・r・R・F 込み・f 込み)は全部揃う判定、FB を崩す手や揃わない手は外れ
{
  const B = await import('../js/eolrb.js');
  let n = 0;
  for (const c of B.eolrbCases()) for (const ce of ['u', 'd']) {
    const q = B.eolrbCaseProblem(c.id, ce);
    for (const a of [...q.lseSols, ...['rr', 'rf', 'rw'].flatMap((k) => (q[k] ? q[k].sols : []))]) { n++; check(B.judgeEolrbAlg(q.colors, C.parseAlg(a)).ok, `judge ${c.id}${ce} ${a}`); }
    if (q.optQ > 0) check(!B.judgeEolrbAlg(q.colors, []).ok, `judge empty ${c.id}`);
    check(B.judgeEolrbAlg(q.colors, C.parseAlg(q.lseSols[0] + ' R')).reason === 'f2b', `judge f2b ${c.id}`);
  }
  console.log('eolrb judge ok', n);
}
console.log(fail ? `${fail} failures` : 'all passed');
process.exit(fail ? 1 : 0);
