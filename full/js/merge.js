// 複数の端末の記録を統合する(3方向マージ)
// base = 前回同期したときの内容(共通の祖先)、local = この端末、remote = 同期先
// 数(問題数・XP など)は「base からの増え方」を両方足す。履歴は両方を残す。
// 設定など値そのものは、変えた側を採る(両方で変えたらこの端末を優先)。

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 数: local + remote - base
const num = (b, l, r) => (l ?? 0) + (r ?? 0) - (b ?? 0);

// { n, correct, ... } のように中身がすべて数のオブジェクト
function counters(b = {}, l = {}, r = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) out[k] = num(b[k], l[k], r[k]);
  return out;
}

// オブジェクトの各キーに f を当てる。base にあって片方で消えたキーは消す(f が undefined を返すと消す)
function eachKey(b, l, r, f, { keepDeleted = false } = {}) {
  b = isObj(b) ? b : {}; l = isObj(l) ? l : {}; r = isObj(r) ? r : {};
  const out = {};
  for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
    const inL = k in l, inR = k in r, inB = k in b;
    if (!keepDeleted && inB && (!inL || !inR)) {
      // 片方で消した: もう片方で変えていなければ消す
      const other = inL ? l[k] : r[k];
      if (same(other, b[k])) continue;
    }
    const v = f(b[k], l[k], r[k], k);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// 印(キー → 付けた時刻): 両方にあるもの+片方だけで付けたもの。片方で外したら外す
const marks = (b, l, r) => eachKey(b, l, r, (bv, lv, rv) => lv ?? rv);

// 値そのもの: 変えた側を採る。両方オブジェクトならキーごとに
export function value(b, l, r) {
  if (l === undefined) return same(r, b) ? undefined : r;
  if (r === undefined) return same(l, b) ? undefined : l;
  if (same(l, r)) return l;
  if (same(l, b)) return r;
  if (same(r, b)) return l;
  if (isObj(l) && isObj(r)) return eachKey(b, l, r, value);
  return l;
}

// 重複しない記録の配列(key で同じものを判定)。片方で消したものは消す
function uniqList(b = [], l = [], r = [], key, { sortBy, cap, keepDeleted = false } = {}) {
  const bk = new Set((b || []).map(key));
  const lk = new Set((l || []).map(key));
  const rk = new Set((r || []).map(key));
  const seen = new Set();
  const out = [];
  for (const x of [...(l || []), ...(r || [])]) {
    const k = key(x);
    if (seen.has(k)) continue;
    seen.add(k);
    if (!keepDeleted && bk.has(k) && (!lk.has(k) || !rk.has(k))) continue;
    out.push(x);
  }
  if (sortBy) out.sort((x, y) => sortBy(x) - sortBy(y));
  return cap && out.length > cap ? out.slice(out.length - cap) : out;
}

// 印のない配列: 同じものが何個あるかで 3方向マージ
function multiset(b = [], l = [], r = []) {
  const cnt = (a) => a.reduce((m, x) => { const k = JSON.stringify(x); m.set(k, (m.get(k) || 0) + 1); return m; }, new Map());
  const B = cnt(b || []), L = cnt(l || []), R = cnt(r || []);
  const out = [];
  for (const x of [...(l || []), ...(r || [])]) {
    const k = JSON.stringify(x);
    if (!L.has(k) && !R.has(k)) continue;
    const n = (L.get(k) || 0) + (R.get(k) || 0) - (B.get(k) || 0);
    for (let i = 0; i < n; i++) out.push(x);
    L.delete(k); R.delete(k);
  }
  return out;
}

function day(b = {}, l = {}, r = {}) {
  b ||= {}; l ||= {}; r ||= {};
  const out = { ...value(b, l, r) };
  out.practice = eachKey(b.practice, l.practice, r.practice, (bv, lv, rv) => counters(bv, lv, rv), { keepDeleted: true });
  out.tests = multiset(b.tests, l.tests, r.tests);
  out.goalDone = !!(l.goalDone || r.goalDone);
  out.xp = num(b.xp, l.xp, r.xp);
  if (l.rate || r.rate) out.rate = counters(b.rate, l.rate, r.rate);
  return out;
}

const timeKey = (x) => `${x[0]}|${x[1]}`;

function rating(b, l, r) {
  if (!l) return r;
  if (!r) return l;
  b ||= {};
  const base = b.r ?? 1000;
  const hist = uniqList(b.hist, l.hist, r.hist, timeKey, { sortBy: (x) => x[0], cap: 300, keepDeleted: true });
  const rr = Math.max(100, base + (l.r - base) + (r.r - base));
  return {
    ...l,
    r: rr,
    n: num(b.n, l.n, r.n),
    best: Math.max(l.best ?? rr, r.best ?? rr, rr),
    peakRank: Math.max(l.peakRank ?? 0, r.peakRank ?? 0),
    hist,
  };
}

// 日ごとの記録から連続日数を数え直す
function streak(days, l = {}, r = {}, addDays, todayKey) {
  const goals = Object.keys(days).filter((k) => days[k].goalDone).sort();
  let best = Math.max(l.best || 0, r.best || 0);
  let run = 0, prev = null;
  for (const k of goals) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  const last = prev;
  // 統合前の各端末の連続日数のほうが長い(古い記録が消えている)ときはそちらを使う
  let current = run;
  for (const s of [l, r]) if (s.lastGoalDay === last && (s.current || 0) > current) current = s.current;
  return { current: last ? current : 0, best: Math.max(best, current), lastGoalDay: last || l.lastGoalDay || r.lastGoalDay || null };
}

// dailyGoal: その日の合計がノルマに届いていれば達成扱いにする
export function merge(base, local, remote, { addDays, dailyGoal = 20 } = {}) {
  const b = base || {}, l = local || {}, r = remote || {};
  // どこかの端末で「すべての記録を消去」した: 消したあとの記録だけを残す
  const tl = l.resetAt || 0, tr = r.resetAt || 0, tb = b.resetAt || 0;
  if (remote && tl > tr && tl > tb) return { ...l };
  if (local && tr > tl) return { ...r };
  const out = { ...value(b, l, r) };
  out.version = 1;
  out.createdAt = Math.min(l.createdAt || Infinity, r.createdAt || Infinity, Date.now());
  out.xp = num(b.xp, l.xp, r.xp);
  out.stamps = num(b.stamps, l.stamps, r.stamps);
  out.days = eachKey(b.days, l.days, r.days, day, { keepDeleted: true });
  for (const d of Object.values(out.days)) {
    const total = Object.values(d.practice || {}).reduce((a, x) => a + (x.n || 0) + (x.testN || 0), 0);
    if (total >= dailyGoal) d.goalDone = true;
  }
  out.streak = addDays ? streak(out.days, l.streak, r.streak, addDays) : value(b.streak, l.streak, r.streak);
  out.caseStats = eachKey(b.caseStats, l.caseStats, r.caseStats,
    (bv, lv, rv) => eachKey(bv, lv, rv, counters, { keepDeleted: true }), { keepDeleted: true });
  out.sbCaseStats = eachKey(b.sbCaseStats, l.sbCaseStats, r.sbCaseStats, counters, { keepDeleted: true });
  out.caseTimes = eachKey(b.caseTimes, l.caseTimes, r.caseTimes,
    (bv, lv, rv) => eachKey(bv, lv, rv, (x, y, z) => uniqList(x, y, z, timeKey, { sortBy: (t) => t[0], cap: 100, keepDeleted: true }), { keepDeleted: true }),
    { keepDeleted: true });
  out.mistakes = uniqList(b.mistakes, l.mistakes, r.mistakes, (m) => m.id, { sortBy: (m) => -m.at, cap: 150 });
  out.tests = uniqList(b.tests, l.tests, r.tests, (t) => `${t.at}|${t.key}`, { sortBy: (t) => t.at, keepDeleted: true });
  out.ratings = eachKey(b.ratings, l.ratings, r.ratings, rating, { keepDeleted: true });
  out.badges = eachKey(b.badges, l.badges, r.badges, (bv, lv, rv) => Math.min(lv ?? Infinity, rv ?? Infinity), { keepDeleted: true });
  out.eolrbMem = marks(b.eolrbMem, l.eolrbMem, r.eolrbMem);
  out.afterMem = marks(b.afterMem, l.afterMem, r.afterMem);
  out.eolrbHist = eachKey(b.eolrbHist, l.eolrbHist, r.eolrbHist, (x, y, z) => uniqList(x, y, z, timeKey, { sortBy: (t) => t[0], cap: 20, keepDeleted: true }), { keepDeleted: true });
  if (!Object.keys(out.eolrbHist).length) delete out.eolrbHist;
  out.eolrbLearning = marks(b.eolrbLearning, l.eolrbLearning, r.eolrbLearning);
  // 覚えた と 覚え中 は両方は付かない: 両方付いたら新しく付けた方を残す
  for (const id of Object.keys(out.eolrbLearning)) if (out.eolrbMem[id] != null) { if (out.eolrbMem[id] >= out.eolrbLearning[id]) delete out.eolrbLearning[id]; else delete out.eolrbMem[id]; }
  if (!Object.keys(out.eolrbLearning).length) delete out.eolrbLearning;
  // 学習ごとに最後に開いた詳細のケース { [学習]: { id, at } }: 新しく開いた方を採る
  out.learnLast = eachKey(b.learnLast, l.learnLast, r.learnLast, (bv, lv, rv) => ((lv?.at || 0) >= (rv?.at || 0) ? lv ?? rv : rv), { keepDeleted: true });
  if (!Object.keys(out.learnLast).length) delete out.learnLast;
  out.lastOpenDay = [l.lastOpenDay, r.lastOpenDay].filter(Boolean).sort().pop() || null;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}
