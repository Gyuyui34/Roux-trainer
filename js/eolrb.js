// EOLRb 練習: EO を揃え、UL・UR エッジを UF・UB に入れて、U 面のコーナーと合わせた 1×1×3 のブロックを U 面に 2 つ作る。
// 完成形(ユーザー指定 2026-11-03): EO が揃い、UL・UR が UF・UB にあり(どちらがどちらでもよい)、
// それぞれ両隣のコーナーと 1×1×3 のブロックになっている(U を何回か回せば UL・UR が元の位置に戻り、コーナーも揃う)。
// EO: U センターが U/D 面なら 6 本とも U/D 色が U/D 面。F/B 面なら UL・UR の 2 本は U 色が U 面、残り 4 本は U/D 面以外(EOLR と同じ考え方)。
// 局面 = エッジの位置(720) × 向き(64) × センター(4) × コーナーのずれ(4)。手数は QSTM。
import * as C from './cube.js';
import { EDGE_POS, sortSols } from './lse.js';
import { _internal as R, LR_BAD_COUNTS, fromColors as edgeState, badOf } from './eolr.js';
import { EOLRB_RR } from './eolrbRR.js';
import { EOLRB_F } from './eolrbF.js';
import { EOLRB_FW } from './eolrbFw.js';

const { stepR, decR, toColors, FULL, A_T, scrambleOf, CORNER_STK } = R;
export const MOVES = ['U', "U'", 'M', "M'"];
const N = R.N * 4;
const UF = 0, UB = 1, UL = 2, UR = 3;
const SOLVED = C.solved();
const step = (y, mi) => stepR(y >> 2, mi) * 4 + A_T[(y & 3) * 4 + mi];

// y = 局面(エッジ) * 4 + a(あと何回 U を回せばコーナーが揃うか)
function isEolrb(y) {
  const x = y >> 2, a = y & 3;
  const s = decR(x);
  if (![UF, UB].includes(s.perm.indexOf(UL)) || ![UF, UB].includes(s.perm.indexOf(UR))) return false;
  // UL・UR(UF・UB にある)は U 色が U 面。残り 4 本は センターが U/D 面なら 0、F/B 面なら 1
  if (!s.ori.every((o, i) => o === (i === UF || i === UB ? 0 : s.c % 2))) return false;
  // U を a 回まわしてコーナーを揃えたとき、UL・UR が元の位置に来ればブロックになっている
  let z = x;
  for (let k = 0; k < a; k++) z = stepR(z, 0);
  const t = decR(z);
  return t.perm[UL] === UL && t.perm[UR] === UR;
}

let DIST = null;
function build() {
  if (DIST) return DIST;
  DIST = new Int8Array(N).fill(-1);
  let frontier = [];
  for (let y = 0; y < N; y++) if (FULL[y] >= 0 && isEolrb(y)) { DIST[y] = 0; frontier.push(y); }
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const y of frontier) for (let mi = 0; mi < 4; mi++) {
      const z = step(y, mi);
      if (DIST[z] < 0) { DIST[z] = d; next.push(z); }
    }
    frontier = next;
  }
  return DIST;
}

// 最初の AUF(U を回すだけ)は手数に数えない(ユーザー指定 2026-12-12)。FREE[y] = min_k DIST[U^k y]
let FREE = null;
function buildFree() {
  if (FREE) return FREE;
  const D = build();
  FREE = new Int8Array(N).fill(-1);
  for (let y = 0; y < N; y++) {
    if (D[y] < 0) continue;
    let m = D[y], z = y;
    for (let k = 1; k < 4; k++) { z = step(z, 0); m = Math.min(m, D[z]); }
    FREE[y] = m;
  }
  return FREE;
}
// AUF は (U) のようにカッコを付けて書く(k = 先に U を回す回数)
const AUF_TXT = ['', '(U)', '(U2)', "(U')"];

function stateOf(cols) {
  const s = edgeState(cols);
  let a = 0, st = cols;
  while (a < 4 && !CORNER_STK.every((k) => st[k] === SOLVED[k])) { st = C.applyAlg(st, ['U']); a++; }
  return R.encS(s) * 4 + (a % 4);
}

// 最初の AUF を数えない最短手順。AUF があれば先頭に (U) などを付ける
export function solutions(y, want = 4) {
  const D = build(), f = buildFree()[y], out = [];
  const TRY = [3, 1, 2, 0]; // M' → U' の多い手順を先に集める
  const walk = (z, path) => {
    if (out.length >= 3000) return;
    const d = D[z];
    if (d === 0) { out.push(path.slice()); return; }
    for (const mi of TRY) {
      const w = step(z, mi);
      if (D[w] === d - 1) { path.push(MOVES[mi]); walk(w, path); path.pop(); }
    }
  };
  let z = y;
  for (let k = 0; k < 4; k++, z = step(z, 0)) if (D[z] === f) walk(z, k ? [AUF_TXT[k]] : []);
  return sortSols(out, want);
}

// 最短より 1 手多い <M,U> の手順(ユーザー要望 2026-12-25、解答の表でボタンを押すと出す)。最初の AUF は数えない。
// 無駄のある手順は除く: 打ち消し合う手(U U' など)、同じ手 3 回(U U U = U')、途中で一度揃う(最短 + 余計な 1 手)、
// AUF の後の 1 手目が U(それは別の AUF の最短 + 1 手と同じなので AUF として扱う)
export function plusOne(y, want = 40) {
  const D = build(), f = buildFree()[y], out = [];
  if (f < 0) return { q: f + 1, sols: [] };
  const L = f + 1;
  const INV = [1, 0, 3, 2];
  const TRY = [3, 1, 2, 0];
  const walk = (z, path, last, run) => {
    if (out.length >= 3000) return;
    const r = L - (path.length - base);
    if (r === 0) { if (D[z] === 0) out.push(path.slice()); return; }
    if (D[z] === 0 || D[z] > r) return;
    for (const mi of TRY) {
      if (path.length === base && mi < 2) continue; // 1 手目は M 系
      if (last >= 0 && INV[last] === mi) continue;
      if (mi === last && run >= 2) continue;
      const w = step(z, mi);
      if (D[w] > r - 1) continue;
      path.push(MOVES[mi]); walk(w, path, mi, mi === last ? run + 1 : 1); path.pop();
    }
  };
  let base = 0, z = y;
  for (let k = 0; k < 4; k++, z = step(z, 0)) { base = k ? 1 : 0; walk(z, k ? [AUF_TXT[k]] : [], -1, 0); }
  return { q: L, sols: sortSols(out, want) };
}

// EO の種類(ユーザー要望 2026-12-30): 向きが悪いエッジを U 面 4 か所(UF UB UL UR)と D 面 2 か所(DF DB)に分けて数え、
// U 面に 2 本のときは隣どうし(adj)か向かい合わせ(opp)かも分ける。U を回しても変わらないので、ケース(AUF 違いはまとめる)ごとに決まる。
// bad は EDGE_POS の順の 0/1
export const EO_TYPES = [
  { k: '0', u: 0, d: 0, name: 'すべて合う' },
  { k: '1-1', u: 1, d: 1, name: '上1・下1' },
  { k: '2a-0', u: 2, d: 0, name: '上2(隣)' },
  { k: '2o-0', u: 2, d: 0, name: '上2(向かい)' },
  { k: '0-2', u: 0, d: 2, name: '下2' },
  { k: '3-1', u: 3, d: 1, name: '上3・下1' },
  { k: '4-0', u: 4, d: 0, name: '上4' },
  { k: '2a-2', u: 2, d: 2, name: '上2(隣)・下2' },
  { k: '2o-2', u: 2, d: 2, name: '上2(向かい)・下2' },
  { k: '4-2', u: 4, d: 2, name: '6本すべて' },
];
export function eoTypeOf(bad) {
  const u = bad[0] + bad[1] + bad[2] + bad[3], d = bad[4] + bad[5];
  if (!u && !d) return '0';
  const pair = u === 2 ? ((bad[0] && bad[1]) || (bad[2] && bad[3]) ? 'o' : 'a') : '';
  return `${u}${pair}-${d}`;
}
export const eoTypeName = (k) => (EO_TYPES.find((t) => t.k === k) || {}).name || k;

// 出題条件は EOLR と同じ形: { by: 'len', len } / { by: 'pos', counts, pos, ul, ur }
export const LRB_BAD_COUNTS = LR_BAD_COUNTS;
function matchY(y, o) {
  const D = buildFree();
  if ((y >> 2) % 2 || D[y] <= 0) return false; // U センターが U/D 面で、AUF だけでは揃わない
  if (o.by === 'len') return D[y] === o.len;
  const s = decR(y >> 2), bad = badOf(s);
  const n = bad.reduce((p, b) => p + b, 0);
  if (o.counts && !o.counts.includes(n)) return false;
  if (o.types && !o.types.includes(eoTypeOf(bad))) return false;
  if (o.pos && !EDGE_POS.every((p, i) => !o.pos[p] || (o.pos[p] === 'bad') === !!bad[i])) return false;
  if (o.ul && !o.ul.includes(EDGE_POS[s.perm.indexOf(UL)])) return false;
  if (o.ur && !o.ur.includes(EDGE_POS[s.perm.indexOf(UR)])) return false;
  return true;
}
const cache = new Map();
function candidates(o) {
  const key = JSON.stringify(o);
  if (cache.has(key)) return cache.get(key);
  const r = [];
  for (let y = 0; y < N; y++) if (FULL[y] >= 0 && matchY(y, o)) r.push(y);
  if (cache.size > 20) cache.clear();
  cache.set(key, r);
  return r;
}
// 条件に合う局面の数(エッジの位置・向き、センター、コーナーのずれ)
export const eolrbCount = (o) => candidates(o).length;

// r・R も使うと <M,U> より短く揃うケースなら、その最短手順(QSTM、最初の AUF は数えない)。{ q, sols } / なければ null
// ケース番号は U を a 回まわしてコーナーを揃えた形の UL・UR の位置とエッジの向きで決まる(センター U/D・他の 4 本の並びは関係ない)
function altKey(y) {
  const a = y & 3;
  let x = y >> 2;
  if (x % 2) return null; // U センターが F/B 面の局面は出題しない
  for (let k = 0; k < a; k++) x = stepR(x, 0);
  const s = decR(x);
  const ob = s.ori.reduce((v, o, i) => v | (o << i), 0);
  return [(s.perm.indexOf(UL) * 6 + s.perm.indexOf(UR)) * 64 + ob, a];
}
// データはケースごと [手数, [aT, 手順...], ...]。今の形(a)から aT の形へは U を (a - aT) mod 4 回(AUF)
const altOf = (T, y) => {
  const k = altKey(y), e = k && T[k[0]];
  if (!e) return null;
  const sols = [];
  for (const [aT, ...ss] of e.slice(1)) {
    const auf = AUF_TXT[(k[1] - aT + 4) % 4];
    for (const alg of ss) sols.push(auf ? `${auf} ${alg}` : alg);
  }
  return { q: e[0], sols };
};
export const eolrbRR = (y) => altOf(EOLRB_RR, y);
// r・R に加えて F も使うと、<M,U> と r・R だけの最短より短く揃う局面(2026-12-11)
export const eolrbRF = (y) => altOf(EOLRB_F, y);
// r・R・f を使うと r・R・F より短く揃うケース(2026-12-11 ユーザー指定、AUF を数えない数え方で 24 ケース)
export const eolrbRW = (y) => altOf(EOLRB_FW, y);

// 局面 → 学習一覧のケース番号(id)。U を回してコーナーを揃えた形の UL・UR の位置と 6 か所の向き。
// センターが F/B 面(M ずれ)の局面はケースに当てはまらないので null
function caseOf(y) {
  let z = y;
  for (let k = 0; k < 4 && (z & 3) !== 0; k++) z = step(z, 0);
  const s = decR(z >> 2);
  if (s.c % 2) return null;
  return { id: (s.perm.indexOf(UL) * 6 + s.perm.indexOf(UR)) * 64 + s.ori.reduce((v, o, i) => v | (o << i), 0), center: s.c ? 'd' : 'u' };
}
function problemOf(y) {
  const s = decR(y >> 2), a = y & 3;
  const d = buildFree()[y]; // 最初の AUF は数えない
  const bad = badOf(s);
  return {
    lseEo: true,
    eolrb: true,
    inputPad: true,
    padMoves: ["U'", 'U', "M'", 'M'],
    colors: toColors(s, a),
    highlight: null,
    optQ: d,
    lseSols: solutions(y, 40), // 同じ手数の手順は最大 40 個(ユーザー指定 2026-12-12)
    rr: eolrbRR(y), // r・R を使うともっと短い手順(解答の表に追加で出す)
    rf: eolrbRF(y), // r・R・F を使うと、さらに短い手順
    rw: eolrbRW(y), // r・R・f を使うと、r・R・F よりさらに短い手順
    scramble: scrambleOf(y >> 2, a).join(' '),
    prompt: `EOLRbを最短で揃える手順を入力(QSTM ${d}手、最初の AUF は数えない)`,
    caseKey: `QSTM${d}手`,
    badPos: EDGE_POS.filter((_, i) => bad[i]),
    p1: (() => { const r = plusOne(y); return r.sols.length ? r : null; })(), // 最短 + 1 手の <M,U> 手順(なければ null)
    lrbCaseId: caseOf(y)?.id ?? null,
    lrbCenter: caseOf(y)?.center ?? null, // 一覧のケースの形のセンター(U面/D面)
  };
}

export function genEolrb(opts = {}) {
  if (opts.by === 'cases') return genEolrbCase(opts.cases);
  const o = opts.by ? opts : { by: 'len', len: 8 };
  const list = candidates(o);
  if (!list.length) return null;
  return problemOf(list[Math.floor(Math.random() * list.length)]);
}

// ---- ケース一覧(学習)。ユーザー指定 2026-12-10: 最初に U を回すだけの違い(AUF)は同じケース、
// U 面センターが U 面か D 面かも区別しない → UL・UR の位置(30) × エッジの向き(32) = 960 ケース。
// 代表の形はコーナーが揃った向き(a = 0)。UL・UR 以外の 4 本はどれがどこでも手数・手順は変わらない。
// id = (UL の位置 * 6 + UR の位置) * 64 + 向きのビット
const PERMS6 = (() => {
  const out = [], rec = (p, rest) => { if (!rest.length) { out.push(p); return; } rest.forEach((v, i) => rec([...p, v], rest.filter((_, j) => j !== i))); };
  rec([], [0, 1, 4, 5]);
  return out;
})();
function caseY(id, c, k = 0) {
  const ob = id % 64, ulp = Math.floor(id / 64 / 6), urp = Math.floor(id / 64) % 6;
  const ori = EDGE_POS.map((_, i) => (ob >> i) & 1);
  const free = [0, 1, 2, 3, 4, 5].filter((i) => i !== ulp && i !== urp);
  // 残り 4 本の並べ方は、たどり着ける(FULL >= 0)ものを使う。k 番目(ランダム用)から探す
  for (let t = 0; t < PERMS6.length; t++) {
    const others = PERMS6[(t + k) % PERMS6.length];
    const perm = new Array(6);
    perm[ulp] = UL; perm[urp] = UR;
    free.forEach((pos, j) => { perm[pos] = others[j]; });
    const y = R.encS({ perm, ori, c }) * 4;
    if (FULL[y] >= 0) return y;
  }
  return -1;
}
let CASES = null;
// 全 960 ケース: 悪いエッジの数 → UL・UR の位置 → 最短手数(センター U 面) の順
export function eolrbCases() {
  if (CASES) return CASES;
  const D = buildFree(), out = [];
  for (let ulp = 0; ulp < 6; ulp++) for (let urp = 0; urp < 6; urp++) {
    if (ulp === urp) continue;
    for (let ob = 0; ob < 64; ob++) {
      const id = (ulp * 6 + urp) * 64 + ob;
      const yu = caseY(id, 0), yd = caseY(id, 2);
      if (yu < 0 || yd < 0) continue;
      const bad = badOf(decR(yu >> 2)).reduce((p, b) => p + b, 0);
      out.push({ id, ul: EDGE_POS[ulp], ur: EDGE_POS[urp], bad, eo: eoTypeOf(EDGE_POS.map((_, i) => (ob >> i) & 1)), badPos: EDGE_POS.filter((_, i) => (ob >> i) & 1), lenU: D[yu], lenD: D[yd] });
    }
  }
  const order = (c) => EDGE_POS.indexOf(c.ul) * 6 + EDGE_POS.indexOf(c.ur);
  out.sort((p, q) => p.bad - q.bad || order(p) - order(q) || p.lenU - q.lenU || p.id - q.id);
  out.forEach((c, i) => { c.no = i + 1; });
  CASES = out;
  return out;
}
// EOLR のケースごとのまとまり(ユーザー要望 2026-12-25)。EOLR はコーナーを見ないので、エッジ(とセンター)だけを U で回した形は
// 同じ EOLR のケース。EOLRb の 960 ケースは、エッジだけを U で回すと移り合う 4 つ(U2 で同じ形になるなら 2 つ、U で同じなら 1 つ)ずつ、
// 248 の EOLR のケースに分かれる(4 つ 236・2 つ 4・1 つ 8)。
// 並び: 悪いエッジの数 → EOLR の最短手数(センター U 面、最初の AUF は数えない) → まとまりの中で一番前の EOLRb ケースの順。
// まとまりの中は、一番前のケースからエッジを U で 1 回ずつ回した順(= U 面コーナーのずれが 1 つずつ違う)
let GROUPS = null;
const idOfS = (s) => (s.perm.indexOf(UL) * 6 + s.perm.indexOf(UR)) * 64 + s.ori.reduce((v, o, i) => v | (o << i), 0);
const eolrFree = (x) => { let m = 99; for (let k = 0; k < 4; k++) { if (R.DIST[x] >= 0) m = Math.min(m, R.DIST[x]); x = stepR(x, 0); } return m; };
export function eolrGroups() {
  if (GROUPS) return GROUPS;
  const cases = eolrbCases(), seen = new Set(), groups = [];
  for (const c of cases) { // cases はいつもの順なので、最初に出会ったケースがまとまりの先頭
    if (seen.has(c.id)) continue;
    const members = [];
    let x = caseY(c.id, 0) >> 2;
    for (let k = 0; k < 4; k++) {
      const id = idOfS(decR(x));
      if (!members.includes(id)) members.push(id);
      x = stepR(x, 0);
    }
    members.forEach((id) => seen.add(id));
    groups.push({ members, bad: c.bad, first: c.no, lenU: eolrFree(caseY(c.id, 0) >> 2), lenD: eolrFree(caseY(c.id, 2) >> 2) });
  }
  groups.sort((p, q) => p.bad - q.bad || p.lenU - q.lenU || p.first - q.first);
  const of = new Map();
  groups.forEach((g, i) => { g.no = i + 1; g.members.forEach((id, k) => of.set(id, { g, k })); });
  GROUPS = { list: groups, of };
  return GROUPS;
}
// ケースの代表の形(AUF なし)。center: 'u' | 'd'。k: 代表の形から U を k 回まわした形で出す(EO の種類ごとの一覧用)
export function eolrbCaseProblem(id, center = 'u', k = 0) {
  let y = caseY(id, center === 'd' ? 2 : 0);
  if (y < 0) return null;
  for (let i = 0; i < k; i++) y = step(y, 0);
  return problemOf(y);
}
// EO の種類ごとの一覧(ユーザー要望 2026-12-30): U 面の悪いエッジが決まった位置に来るように U を回す回数。
// 上1=UF、上2(隣)=UF・UL、上2(向かい)=UF・UB、上3=UF・UL・UR(UB だけ合う)。上0・上4 は回さない。
// 合う回し方が 2 つ以上なら 0 → 1(U) → 3(U') → 2(U2) の順で選ぶ。返り値 { k, ul, ur }(回した後の UL・UR エッジの位置)
const EO_CANON = { 1: [1, 0, 0, 0], 2: { a: [1, 0, 1, 0], o: [1, 1, 0, 0] }, 3: [1, 0, 1, 1] };
export function eoAufOf(id) {
  let y = caseY(id, 0);
  const at = [];
  for (let k = 0; k < 4; k++) { at.push(y); y = step(y, 0); }
  const info = (k) => { const s = decR(at[k] >> 2); return { k, ul: EDGE_POS[s.perm.indexOf(UL)], ur: EDGE_POS[s.perm.indexOf(UR)], bad: badOf(s) }; };
  const b0 = info(0).bad, u = b0[0] + b0[1] + b0[2] + b0[3];
  let want = EO_CANON[u];
  if (u === 2) want = want[(b0[0] && b0[1]) || (b0[2] && b0[3]) ? 'o' : 'a'];
  for (const k of [0, 1, 3, 2]) {
    const r = info(k);
    if (!want || want.every((v, i) => v === r.bad[i])) return { k, ul: r.ul, ur: r.ur };
  }
  return { k: 0, ul: info(0).ul, ur: info(0).ur };
}
// 選んだケースから出題: センター(U/D)と最初の AUF はランダム(揃っている形になる AUF は除く)
function genEolrbCase(ids) {
  if (!ids || !ids.length) return null;
  const D = buildFree();
  for (let t = 0; t < 50; t++) {
    const id = ids[Math.floor(Math.random() * ids.length)];
    let y = caseY(id, Math.random() < 0.5 ? 0 : 2, Math.floor(Math.random() * 24));
    if (y < 0) continue;
    const k = Math.floor(Math.random() * 4);
    for (let i = 0; i < k; i++) y = step(y, 0);
    if (D[y] <= 0) continue;
    const p = problemOf(y);
    p.lrbCase = id;
    return p;
  }
  return null;
}

export const solvesEolrb = (colors, moves) => build()[stateOf(C.applyAlg(colors, moves))] === 0;

let lens = null;
export const eolrbLens = () => lens || (lens = [...new Set(candidates({ by: 'pos' }).map((y) => buildFree()[y]))].sort((p, q) => p - q));

export const _internalB = { isEolrb, stateOf, build, buildFree, N, NON_LSE: () => NON_LSE };

// 完成したキューブから回すスクランブル(ユーザー要望 2026-12-13): 手順を回した後の形(LSE だけ崩れた形。4c とセンターの M2 は問わない)を
// 完成状態から <M,U> 最短で作り、その後に手順の逆を続ける。手順の後が LSE だけの崩れでなければ null
const SOLVED_B = C.solved();
const NON_LSE = (() => {
  const lse = new Set([...R.CORNER_STK]);
  const st = C.applyAlg(SOLVED_B, []);
  // U・M で動くステッカーは LSE の部分(エッジ・センター・U 面コーナー)
  for (const m of ['U', 'M']) C.MOVES[m].perm.forEach((j, i) => { if (j !== i) { lse.add(i); lse.add(j); } });
  return st.map((_, i) => i).filter((i) => !lse.has(i));
})();
const FACE_OF = (m) => m[0];
const turnsOf = (m) => (m.endsWith("2'") || m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1);
// 同じ層が続いたらまとめる(U U → U2、U U' → なし)
export function mergeMoves(ms) {
  const out = [];
  for (const m of ms) {
    const last = out[out.length - 1];
    if (last && FACE_OF(last) === FACE_OF(m)) {
      const t = (turnsOf(last) + turnsOf(m)) % 4;
      out.pop();
      if (t) out.push(FACE_OF(m) + ['', '', '2', "'"][t]);
    } else out.push(m);
  }
  return out.length === ms.length ? out : mergeMoves(out);
}
const PERM4 = [];
for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) for (let d = 0; d < 4; d++) if (new Set([a, b, c, d]).size === 4) PERM4.push([a, b, c, d]);
// colors: 手順を回す前の盤面 / tokens: 手順の手(括弧を外したもの)。完成状態から回すと colors になる手の列を返す
export function fullScramble(colors, tokens) {
  const end = C.applyAlg(colors, tokens.map((m) => (m.endsWith("2'") ? m.slice(0, -1) : m)));
  if (!NON_LSE.every((i) => end[i] === SOLVED_B[i])) return null;
  const y0 = stateOf(end);
  if ((y0 & 3) === 4 || R.FULL[y0] < 0) return null;
  // 4c(UL・UR 以外の 4 本のエッジの入れ替わり)と M2 のセンターのずれは問わない(ユーザー指定 2026-12-13)。
  // 同じ EOLRb のケースになる形のうち、完成状態から一番近いものを選ぶ
  const s = R.decR(y0 >> 2), a = y0 & 3;
  const pos4 = [0, 1, 2, 3, 4, 5].filter((i) => s.perm[i] !== UL && s.perm[i] !== UR);
  const pcs4 = pos4.map((i) => s.perm[i]);
  let y = y0;
  for (const q of PERM4) for (const dc of [0, 2]) {
    const perm = s.perm.slice();
    pos4.forEach((i, k) => { perm[i] = pcs4[q[k]]; });
    const z = R.encS({ perm, ori: s.ori, c: (s.c + dc) % 4 }) * 4 + a;
    if (R.FULL[z] >= 0 && R.FULL[z] < R.FULL[y]) y = z;
  }
  const inv = tokens.slice().reverse().map((m) => (m.endsWith("2'") ? m.slice(0, -1) : m.endsWith('2') ? m : m.endsWith("'") ? m.slice(0, -1) : m + "'"));
  return mergeMoves([...R.scrambleOf(y >> 2, y & 3), ...inv]);
}

// 自分で入力した手順の判定(ユーザー要望 2026-12-26)。r・R・F・f など <M,U> 以外の手も使える。
// 揃う = 手順(+最後の AUF)の後に、LSE 以外(FB・SB・L/R センターなど)が元どおりで、U 面コーナーがずれているだけで、EOLRb の完成形。
// r・R・F 込みの表と同じく、最後の AUF はなくてよい(UL・UR のブロックは U 面のどこでもよい)。
// 戻り値: { ok, reason }。reason = 'f2b'(LSE 以外が崩れる) | 'eolrb'(EOLRb になっていない)
const CORNERS_OK = (st) => { for (let a = 0; a < 4; a++) { if (R.CORNER_STK.every((k) => st[k] === SOLVED_B[k])) return true; st = C.applyMove(st, 'U'); } return false; };
export function judgeEolrbAlg(colors, moves) {
  let end = C.applyAlg(colors, moves);
  if (!NON_LSE.every((i) => end[i] === SOLVED_B[i]) || !CORNERS_OK(end)) return { ok: false, reason: 'f2b' };
  for (let k = 0; k < 4; k++) {
    if (build()[stateOf(end)] === 0) return { ok: true };
    end = C.applyMove(end, 'U');
  }
  return { ok: false, reason: 'eolrb' };
}
export const solvesEolrbAny = (colors, moves) => judgeEolrbAlg(colors, moves).ok;
