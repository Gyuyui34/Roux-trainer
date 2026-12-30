import * as S from './store.js';
import * as FX from './fx.js';
import * as Sync from './sync.js';
import { generate, AFTER_TARGETS, ulurStickers, ulurLabels, DRILLS, CMLL_CASES, cmllDone, identifyCmll, solvesCase, solvesSquare, mergeMoves, qtmLen, DR_POSITIONS, DR_ORIS, CORNER_POSITIONS, CO_ORIS, sbPieceCount, sbCatalog, sbCaseProblem, sbHintNext, sbSearch, sbPlaceSpots, slotOf, SEARCH_PIECES, LSE_POS, eoAction, eoApply, eoActionKey, cmllAfterCase, centerOf } from './drills.js';
import { CMLL_SETS } from './cmll.js';
import { CubeView, ORIENTATIONS, COLOR_JA, COLOR_HEX, schemeFor } from './view3d.js';
import { applyAlg, solved, parseAlg, invertAlg, STICKERS, FACES, stickerAt } from './cube.js';
import { Player, u2p, invMove } from './player.js';
import { EDGE_POS, BAD_COUNTS, START_LENS, eoCount, solvesEo } from './lse.js';
import { LR_BAD_COUNTS, EOLR_LENS, eolrCount, solvesEolr } from './eolr.js';
import { eolrbLens, eolrbCount, solvesEolrb, eolrbCases, eolrbCaseProblem, fullScramble, eolrGroups, judgeEolrbAlg, solvesEolrbAny, EO_TYPES, eoTypeName, eoAufOf } from './eolrb.js';

const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
let tab = 'home';
let quiz = null;
let pendingReload = false; // 新しい版に入れ替わり、読み込み直しを待っている
let settingsPage = null; // 設定タブの中の画面('algs' = CMLL 手順表)
let selectedDay = S.dayKey();

// 出題モード → 記録のキー(AUF なし / AUF ランダムで記録を分ける)
// 片手の手順で練習した記録は末尾に Oh を付けたキーで別に保存する
const drillOf = (cfg) => {
  if (cfg.menu === 'sb') return 'sbSq';
  if (cfg.menu === 'lseEo') return 'lseEo';
  if (cfg.menu === 'eolr') return 'eolr';
  if (cfg.menu === 'eolrb') return 'eolrb';
  if (cfg.menu === 'sbSolve' || cfg.menu === 'sbLearn' || cfg.menu === 'sbSearch') return 'sbSolve';
  const base = cfg.kind === 'eo' ? (cfg.auf === 'random' ? 'cmllEoAuf' : 'cmllEo')
    : cfg.kind === 'after' ? (cfg.auf === 'random' ? 'cmllAfterAuf' : 'cmllAfter')
    : cfg.kind === 'edge' ? (cfg.auf === 'random' ? 'cmllEdgeAuf' : 'cmllEdge')
    : cfg.kind === 'solve' ? (cfg.auf === 'random' ? 'cmllSolveAuf' : 'cmllSolve')
    : (cfg.auf === 'random' ? 'cmllAuf' : 'cmll');
  return S.get().settings.algSlot === 'oh' ? `${base}Oh` : base;
};
// 練習するケース: 選んだセットのうち、個別に外したケースを除いたもの
const selectedCases = (cfg) => CMLL_CASES.filter((c) => cfg.sets.includes(c.set) && !(cfg.excluded || []).includes(c.name));
const cfgLabel = (key) => (key === 'all' ? '全ケース' : key.startsWith('cases:') ? `${key.split(',').length}ケース選択` : key);
const baseDrill = (k) => k.replace(/Oh$/, '');
// 今はないモード(記録だけ残っているもの)は名前をそのまま出す
const drillName = (k) => (!DRILLS[baseDrill(k)] ? k : DRILLS[baseDrill(k)].noSlot ? DRILLS[k].name : `${DRILLS[baseDrill(k)].name}・${k.endsWith('Oh') ? '片手' : '両手'}`);
const MENU_LABEL = { cmll: 'CMLL', sb: 'SB 手数当て', sbSolve: 'SB 手順入力', sbLearn: 'SB 学習', sbSearch: 'SB 検索', lseEo: 'LSE EO', eolr: 'EOLR', eolrb: 'EOLRb' };
const SQ_LABEL = { front: 'Front square', back: 'Back square' };
// 並び: U' | U | r / r' | R / R' (U' と U は縦 2 段分)
const PAD_MOVES = ["U'", 'U', "M'", 'r', 'R', 'M', "r'", "R'"];
// パソコンのキーボード操作(広い画面のときだけボタンにキーを表示する)
// 手順入力: csTimer のバーチャルキューブと同じキー(ユーザー指定)
const MOVE_KEYMAP = { i: 'R', k: "R'", j: 'U', f: "U'", u: 'r', m: "r'", 5: 'M', 6: 'M', a: 'M', x: "M'", '.': "M'", s: "M'" };
const AUF_KEYS = ['z', 'x', 'c', 'v'];
const AUF_KEYS_EO = ['1', '2', '3', '4'];
const EO_KEYS = { UB: ['W'], UL: ['A'], UR: ['D'], UF: ['S', 'X'], DB: ['I', '@'], DF: ['K', 'J', '/'] }; // @ と / は日本語キーボードの位置(ユーザー指定)
function kbdOf(m) {
  const k = [...Object.keys(MOVE_KEYMAP).filter((x) => MOVE_KEYMAP[x] === m), ...Object.keys(EXTRA_KEYMAP).filter((x) => EXTRA_KEYMAP[x] === m)].map((x) => x.toUpperCase()).join('/');
  return k ? `<kbd class="kbd">${k}</kbd>` : '';
}
const KIND_LABEL = { alg: '手順を当てる', eo: 'CMLL後のEO', after: 'CMLL後のAUF', edge: 'CMLL後のUL/UR', solve: 'キューブで揃える' };
// CMLL後のAUF: 答える色(複数選んだら 1 問ごとにその中からランダム)
const afterTargetsOf = (cfg) => {
  const t = (cfg.afterTargets || [cfg.afterTarget || 'L']).filter((f) => ['L', 'F', 'R', 'B'].includes(f));
  return t.length ? t : ['L'];
};
// CMLL後のAUF(AUFランダム): 出題する手順の前の AUF(複数選択、既定は 4 つ全部)
const PRE_AUFS = ['', 'U', 'U2', "U'"];
const preAufsOf = (cfg) => {
  const a = (cfg.afterPreAufs || PRE_AUFS).filter((x) => PRE_AUFS.includes(x));
  return a.length ? a : PRE_AUFS;
};
// CMLL後のAUF: 答えの面(上から見た図の配置)とキー
const FACE_CELLS = [['B', '後'], ['L', '左'], ['R', '右'], ['F', '前']];
const FACE_KEYS = { B: ['W'], L: ['A'], R: ['D'], F: ['S'] };
// パソコン向け表示(広い画面)か。CSS の @media と同じ条件
const isWide = () => matchMedia('(min-width: 900px) and (min-height: 560px)').matches;
const kindLabels = () => (isWide() ? KIND_LABEL : { alg: KIND_LABEL.alg, eo: KIND_LABEL.eo, after: KIND_LABEL.after, edge: KIND_LABEL.edge });
// CMLL をキューブで揃えるモード: csTimer のバーチャルキューブと同じキー割り当て(ユーザー指定)
const SOLVE_KEYMAP = {
  i: 'R', k: "R'", d: 'L', e: "L'", j: 'U', f: "U'", s: 'D', l: "D'", h: 'F', g: "F'", w: 'B', o: "B'",
  u: 'r', m: "r'", v: 'l', r: "l'", 5: 'M', 6: 'M', x: "M'", '.': "M'",
  t: 'x', y: 'x', b: "x'", n: "x'", ';': 'y', a: "y'", p: 'z', q: "z'",
  z: 'd', '/': "d'", c: "u'", ',': 'u',
};
const SOLVE_GUIDE = [['R', "R'", 'L', "L'", 'U', "U'", 'D', "D'", 'F', "F'", 'B', "B'"], ['r', "r'", 'l', "l'", 'M', "M'", 'u', "u'", 'd', "d'"], ['x', "x'", 'y', "y'", 'z', "z'"]];
// EOLRb で自分の手順に合わせて増やすボタン(F L D B l など)のキー: 上の csTimer の割り当てのうち、手順入力のキーと重ならないもの(持ち替え・u d は除く)
const EXTRA_KEYMAP = Object.fromEntries(Object.entries(SOLVE_KEYMAP).filter(([k, m]) => !(k in MOVE_KEYMAP) && /^[LDFBl]'?$/.test(m)));
const solveKeysOf = (m) => Object.keys(SOLVE_KEYMAP).filter((k) => SOLVE_KEYMAP[k] === m).map((k) => k.toUpperCase()).join(' ');
const AUF_LABEL = { none: 'AUFなし', random: 'AUFランダム' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const fmtTime = (ms) => {
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(2)}秒` : `${Math.floor(s / 60)}分${(s % 60).toFixed(1).padStart(4, '0')}秒`;
};
const accColor = (p) => (p >= 90 ? 'var(--ok)' : p >= 70 ? 'var(--accent)' : 'var(--ng)');

// 復習する間違い(今あるモードのものだけ)
// キューブで揃える問題はキーボード操作なので、パソコン向け表示のときだけ
const liveMistakes = () => S.get().mistakes.filter((m) => DRILLS[baseDrill(m.drill)] && (isWide() || !baseDrill(m.drill).startsWith('cmllSolve')));

// SB 学習では「短い方」を front として扱う(設定は残す)
const learnSideFix = (cfg) => (cfg.sbSide === 'both' ? { ...cfg, sbSide: 'front' } : cfg);

// 練習設定(前回の設定を引き継ぐ)
function practiceCfg() {
  const cfg = { auf: 'none', kind: 'alg', menu: 'cmll', sbMin: 2, sbMax: 9, sbMinQ: 2, sbMaxQ: 11, sbSqMetric: 'stm', sbLen: 5, sbLenQ: 8, sbLenMax: 5, sbLenQMax: 8, sbMetric: 'stm', sbSide: 'front', sbBy: 'len', sbDr: [...DR_POSITIONS], sbOri: 'any', sbE2: [...DR_POSITIONS], sbE2Ori: 'any', sbCo: [...CORNER_POSITIONS], sbCoOri: 'any', sbPick: ['dr'], eoBy: 'len', eoLen: 5, eoCounts: [...BAD_COUNTS], eoPos: {}, lrBy: 'len', lrLen: 7, lrCounts: [...LR_BAD_COUNTS], lrPos: {}, lrUL: [...EDGE_POS], lrUR: [...EDGE_POS], lrbBy: 'len', lrbLen: 8, lrbCounts: [...LR_BAD_COUNTS], lrbPos: {}, lrbUL: [...EDGE_POS], lrbUR: [...EDGE_POS], lsets: [...CMLL_SETS], lexcluded: [], lcat: 'cmll', litem: null, ...(S.get().lastPractice || { drill: 'cmll', sets: [...CMLL_SETS], weak: true, testN: 10 }) };
  // 以前の設定で上限と下限が近すぎる場合は広げる
  if (!['any', 'good', 'bad'].includes(cfg.sbOri)) cfg.sbOri = 'any';
  if (!['any', 'good', 'bad'].includes(cfg.sbE2Ori)) cfg.sbE2Ori = 'any';
  if (!['any', ...Object.keys(CO_ORIS)].includes(cfg.sbCoOri)) cfg.sbCoOri = 'any';
  if (!Array.isArray(cfg.sbE2) || !cfg.sbE2.length) cfg.sbE2 = [...DR_POSITIONS];
  if (!Array.isArray(cfg.sbCo) || !cfg.sbCo.length) cfg.sbCo = [...CORNER_POSITIONS];
  if (!Array.isArray(cfg.sbPick) || !cfg.sbPick.length) cfg.sbPick = ['dr'];
  if (!['stm', 'qstm'].includes(cfg.sbMetric)) cfg.sbMetric = 'stm';
  if (!(cfg.sbLenQ >= 2 && cfg.sbLenQ <= 11)) cfg.sbLenQ = 8;
  // SB 手順入力の手数は 最短〜最長 の範囲。最長が最短より小さければ最短に合わせる
  if (!(cfg.sbLenMax >= cfg.sbLen)) cfg.sbLenMax = cfg.sbLen;
  if (!(cfg.sbLenQMax >= cfg.sbLenQ && cfg.sbLenQMax <= 11)) cfg.sbLenQMax = cfg.sbLenQ;
  if (!MENU_LABEL[cfg.menu]) cfg.menu = 'cmll';
  // すっきり版: 練習は CMLL(EO / AUF / UL/UR)・SB 手順入力・LSE EOLRb だけ
  const catOf = (m) => (m === 'cmll' ? 'cmll' : m.startsWith('sb') ? 'sb' : 'lse');
  if (!CATS[cfg.cat]) cfg.cat = catOf(cfg.menu);
  if (cfg.cat !== 'fb') cfg.menu = CAT_MENU[cfg.cat];
  else if (!Object.values(CAT_MENU).includes(cfg.menu)) cfg.menu = 'cmll';
  if (!PRACTICE_ITEMS.cmll[cfg.kind]) cfg.kind = 'eo';
  if (!CATS[cfg.lcat]) cfg.lcat = 'cmll';
  if (!Array.isArray(cfg.lsets) || !cfg.lsets.length) cfg.lsets = [...CMLL_SETS];
  if (!Array.isArray(cfg.lexcluded)) cfg.lexcluded = [];
  if (!['len', 'pos'].includes(cfg.eoBy)) cfg.eoBy = 'len';
  if (!START_LENS.includes(cfg.eoLen)) cfg.eoLen = 5;
  if (!Array.isArray(cfg.eoCounts) || !cfg.eoCounts.length) cfg.eoCounts = [...BAD_COUNTS];
  if (!cfg.eoPos || typeof cfg.eoPos !== 'object') cfg.eoPos = {};
  if (!['len', 'pos'].includes(cfg.lrBy)) cfg.lrBy = 'len';
  if (!EOLR_LENS.includes(cfg.lrLen)) cfg.lrLen = 7;
  if (!Array.isArray(cfg.lrCounts) || !cfg.lrCounts.length) cfg.lrCounts = [...LR_BAD_COUNTS];
  if (!cfg.lrPos || typeof cfg.lrPos !== 'object') cfg.lrPos = {};
  for (const k of ['lrUL', 'lrUR', 'lrbUL', 'lrbUR']) if (!Array.isArray(cfg[k]) || !cfg[k].length) cfg[k] = [...EDGE_POS];
  if (!['len', 'pos'].includes(cfg.lrbBy)) cfg.lrbBy = 'len';
  if (!Array.isArray(cfg.lrbCounts) || !cfg.lrbCounts.length) cfg.lrbCounts = [...LR_BAD_COUNTS];
  if (!cfg.lrbPos || typeof cfg.lrbPos !== 'object') cfg.lrbPos = {};
  // EO の種類(複数可、全部 = 問わない)。練習は lrbTypes、学習一覧は lrbLTypes
  for (const k of ['lrbTypes', 'lrbLTypes']) if (!Array.isArray(cfg[k]) || !cfg[k].length) cfg[k] = EO_TYPES.map((t) => t.k);
  // EOLRb の表は大きいので、EOLRb を選んだときだけ作る
  if (cfg.menu === 'eolrb' && !eolrbLens().includes(cfg.lrbLen)) cfg.lrbLen = 8;
  if (cfg.sbMax - cfg.sbMin < 3) { cfg.sbMin = Math.min(cfg.sbMin, 6); cfg.sbMax = cfg.sbMin + 3; }
  if (!['stm', 'qstm'].includes(cfg.sbSqMetric)) cfg.sbSqMetric = 'stm';
  // 「短い方」(front/back の両方から最短)は手順入力の最短手数の条件だけ。学習では front として扱う(設定は残す)
  if (!['front', 'back', 'both'].includes(cfg.sbSide)) cfg.sbSide = 'front';
  if (cfg.sbSide === 'both' && cfg.menu !== 'sbLearn') cfg.sbBy = 'len';
  if (!(cfg.sbMinQ >= 2 && cfg.sbMaxQ <= 11 && cfg.sbMaxQ - cfg.sbMinQ >= 3)) { cfg.sbMinQ = 2; cfg.sbMaxQ = 11; }
  return cfg;
}

// ---------------- 共通 ----------------
document.getElementById('tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  FX.unlockAudio();
  switchTab(b.dataset.tab);
});
document.addEventListener('pointerdown', () => FX.unlockAudio(), { once: true });

function switchTab(t) {
  tab = t;
  settingsPage = null;
  closeLearnState();
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  render();
}

function render() {
  document.body.classList.toggle('quiz-mode', !!quiz);
  document.body.classList.toggle('learn-mode', !quiz && !!learn);
  if (quiz) return;
  if (pendingReload && !learn) { location.reload(); return; }
  window.scrollTo(0, 0);
  if (learn) {
    // 詳細を開いたらそのケースを覚えておく。一覧に戻ったら、そのケースを選んだ状態(枠で光らせる)で、そのケースのページを出す(ユーザー指定 2026-12-13)
    if (learn.mode !== 'search' && learn.list) {
      if (learn.detail != null) { learn.lastDetail = learn.detail; saveLearnLast(); }
      else if (learn.lastDetail != null) { learn.sel = learn.lastDetail; learn.lastDetail = null; if (learn.page != null) learn.page = pageOf(learn, learn.sel); }
    }
    learn.mode === 'search' ? renderSearch() : learn.mode === 'cmll' ? renderCmllLearn() : learn.mode === 'eolrb' ? renderEolrbLearn() : learn.mode === 'after' ? renderAfterLearn() : learn.detail != null ? renderLearnDetail() : renderLearn();
    if (learn && learn.detail == null) markSel();
    return;
  }
  if (tab === 'home') renderHome();
  if (tab === 'learn') renderLearnTab();
  if (tab === 'history') renderHistory();
  if (tab === 'settings') (settingsPage === 'algs' ? renderAlgs() : renderSettings());
}

function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

const modalQueue = [];
function showModal(html, onClose) {
  modalQueue.push({ html, onClose });
  if (modalQueue.length === 1) openNextModal();
}
function openNextModal() {
  const m = modalQueue[0];
  if (!m) return;
  modalRoot.innerHTML = `<div class="modal-bg"><div class="modal">${m.html}<button class="btn primary" data-close>OK</button></div></div>`;
  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    modalRoot.innerHTML = '';
    modalQueue.shift();
    if (m.onClose) m.onClose();
    openNextModal();
  };
  modalRoot.querySelector('[data-close]').onclick = close;
}

function stampCard(streakDay, todayDone) {
  // 今日が何日目のマスか
  const cur = todayDone ? streakDay : streakDay + 1;
  const cycleStart = Math.floor((cur - 1) / 7) * 7;
  let html = '<div class="stamps">';
  for (let i = 1; i <= 7; i++) {
    const day = cycleStart + i;
    const done = day < cur || (day === cur && todayDone);
    const cls = ['stamp', done ? 'done' : '', day === cur ? 'today' : '', i === 7 ? 'jackpot' : ''].join(' ');
    html += `<div class="${cls}"><b>${day}日</b><span>+${S.stampReward(day)}</span></div>`;
  }
  return html + '</div>';
}

// 同じ種類の演出がいくつもたまったとき(テスト中に何度もレベルアップしたときなど)は 1 つにまとめる。
// まとめないと同じ見た目のポップアップが続き、OK を押しても閉じないように見える
function mergeEvents(events) {
  const out = [];
  for (const ev of events) {
    const same = ev.type === 'levelup' ? out.find((x) => x.type === 'levelup')
      : ev.type === 'rankup' ? out.find((x) => x.type === 'rankup' && x.drill === ev.drill)
        : ev.type === 'goal' ? out.find((x) => x.type === 'goal') : null;
    if (!same) { out.push({ ...ev }); continue; }
    if (ev.type === 'levelup') { same.from = Math.min(same.from ?? same.level, ev.level); same.level = Math.max(same.level, ev.level); }
    if (ev.type === 'rankup' && ev.r > same.r) { same.rank = ev.rank; same.r = ev.r; }
  }
  return out;
}

function handleEvents(events) {
  return; // すっきり版: ログインボーナス・レベル・ノルマ・バッジ・レートの演出は出さない
  for (const ev of mergeEvents(events)) {
    if (ev.type === 'goal') {
      FX.sfxFanfare();
      FX.confetti();
      showModal(`<div class="huge">🔥</div><h3>${ev.streak}日連続 達成!</h3>
        <div class="sub">今日のノルマをクリアしました</div>${stampCard(ev.streak, true)}
        <div class="reward">+${ev.bonus} XP</div>`);
    }
    if (ev.type === 'levelup') {
      FX.sfxFanfare();
      FX.confetti(80);
      showModal(`<div class="huge">⭐</div><h3>レベルアップ!</h3><div class="reward">Lv.${ev.level}</div>`);
    }
    if (ev.type === 'badge') toast(`🏅 バッジ獲得「${ev.badge.name}」`);
    if (ev.type === 'rankup') {
      FX.sfxFanfare();
      FX.confetti(120);
      showModal(`<div class="huge">${ev.rank.icon}</div><h3>${RATE_NAME[ev.drill] || ev.drill} 昇格!</h3>
        <div class="reward">${ev.rank.name}</div><div class="sub">レート ${ev.r}</div>`);
    }
  }
}

// ---------------- ホーム(練習) / 学習 の選択 ----------------
// プルダウン 1 = 分類、プルダウン 2 = 項目。FB はまだ項目がない
const CATS = { fb: 'FB', sb: 'SB', cmll: 'CMLL', lse: 'LSE' };
const PRACTICE_ITEMS = { fb: {}, sb: { sbSolve: '手順入力' }, cmll: { eo: 'EO', after: 'AUF', edge: 'UL/UR' }, lse: { eolrb: 'EOLRb' } };
const LEARN_ITEMS = { fb: {}, sb: { ss: 'SS' }, cmll: { algs: '手順表', after: 'AUF' }, lse: { eolrb: 'EOLRb' } };
const CAT_MENU = { sb: 'sbSolve', cmll: 'cmll', lse: 'eolrb' };
const practiceItem = (cfg) => (cfg.cat === 'cmll' ? cfg.kind : cfg.cat === 'fb' ? null : CAT_MENU[cfg.cat]);
const learnItemOf = (cfg) => {
  const items = LEARN_ITEMS[cfg.lcat] || {};
  return items[cfg.litem] ? cfg.litem : Object.keys(items)[0] || null;
};
const selectsHtml = (cat, items, item) => `<div class="selrow">
    <select id="cat">${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${cat === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    ${Object.keys(items).length ? `<select id="item">${Object.entries(items).map(([k, v]) => `<option value="${k}" ${item === k ? 'selected' : ''}>${v}</option>`).join('')}</select>` : ''}
  </div>`;
const notYet = (cat) => `<div class="sub">${CATS[cat]}はまだありません(今後追加するかもしれません)。</div>`;

// CMLL の練習設定(EO / AUF / UL/UR)
function cmllOpts(cfg) {
  const d = S.get();
  const nSel = selectedCases(cfg).length;
  return `<div class="opt"><span class="sub">手順</span>
        <div class="chips" id="slothome">${Object.entries(SLOT_NAMES).map(([k, v]) => `<button class="chip ${d.settings.algSlot === k ? 'on' : ''}" data-slot="${k}">${v}</button>`).join('')}</div></div>
      ${cfg.kind === 'after' ? `<div class="opt"><span class="sub">答える色</span>
        <div class="chips" id="aftertarget">${AFTER_TARGETS.map((f) => `<button class="chip ${afterTargetsOf(cfg).includes(f) ? 'on' : ''}" data-target="${f}">${f}面色(${COLOR_JA[schemeFor(d.settings.up, d.settings.front)[FACES.indexOf(f)]]})</button>`).join('')}</div></div>` : ''}
      <div class="opt"><span class="sub">AUF</span>
        <div class="chips" id="aufmode">${Object.entries(AUF_LABEL).map(([k, v]) => `<button class="chip ${cfg.auf === k ? 'on' : ''}" data-auf="${k}">${v}</button>`).join('')}</div></div>
      ${cfg.kind === 'edge' ? `<div class="opt"><span class="sub">ULとURの区別</span>
        <div class="chips" id="edgedist">${[[true, '区別する'], [false, '区別しない']].map(([v, l]) => `<button class="chip ${(cfg.edgeDistinct !== false) === v ? 'on' : ''}" data-dist="${v}">${l}</button>`).join('')}</div></div>` : ''}
      ${(cfg.kind === 'after' || cfg.kind === 'edge') && cfg.auf === 'random' ? `<div class="opt"><span class="sub">手順の前のAUF</span>
        <div class="chips" id="afteraufs">${PRE_AUFS.map((a) => `<button class="chip ${preAufsOf(cfg).includes(a) ? 'on' : ''}" data-fa="${a}">${a || 'なし'}</button>`).join('')}</div></div>` : ''}
      <div class="opt" style="margin-bottom:0"><span class="sub">ケース</span></div>
      <div class="chips" id="sets">${CMLL_SETS.map((s) => `<button class="chip ${cfg.sets.includes(s) ? 'on' : ''}" data-set="${s}">${s}</button>`).join('')}</div>
      <button class="btn" id="pickcases" style="margin:10px 0 0;padding:11px;font-size:15px">ケースを個別に選ぶ<small>選択中 ${nSel} / 42 ケース</small></button>
      <label class="set" style="border:0;padding-bottom:0"><span>苦手なケースを多めに出す<br><span class="sub">正答率が低いケースほど出やすくなります</span></span><input type="checkbox" id="weak" ${cfg.weak ? 'checked' : ''}></label>
      <div class="sub desc">${cfg.kind === 'edge'
        ? `${cfg.auf === 'random' ? '向きがランダムに変わります。手順の前のAUFは自分で判断し、' : ''}手順表の手順を回した後、ULエッジとURエッジ(回す前の盤面で強調表示)がLSEのどの位置にあるかを答えます。${cfg.edgeDistinct === false ? 'ULとURは区別せず、2つの位置だけ答えます。' : ''}`
        : cfg.kind === 'after'
        ? `${cfg.auf === 'random' ? '向きがランダムに変わります。手順の前のAUFは自分で判断し(答えるのは面だけ)、' : ''}手順表の手順を回した後、${afterTargetsOf(cfg).length > 1 ? `選んだ色(${afterTargetsOf(cfg).join('・')}面色から1問ごとにランダム)` : afterTargetsOf(cfg)[0] === 'L' ? 'FBのL面と同じ色' : `${afterTargetsOf(cfg)[0]}面のセンターと同じ色`}のU面コーナーのステッカーが前・右・後・左のどの面にあるか(=最後のAUF)を答えます。`
        : (cfg.auf === 'random' ? '向きがランダムに変わります。手順の前のAUFを選び、手順表の手順を回した後に向きが揃っていないLSEのエッジをすべて選びます。' : '手順表の手順を回した後、向きが揃っていないLSEのエッジをすべて選びます。')}</div>`;
}

// SB の設定(手順入力 / SB学習)
function sbOpts(cfg, isLearn) {
  return `<div class="opt"><span class="sub">square</span>
        <div class="chips" id="sbside">${Object.entries(isLearn ? SQ_LABEL : { ...SQ_LABEL, both: '短い方' }).map(([k, v]) => `<button class="chip ${cfg.sbSide === k ? 'on' : ''}" data-side="${k}">${v}</button>`).join('')}</div></div>
      <div class="opt"><span class="sub">出題条件</span>
        <div class="chips" id="sbby">${[['len', '最短手数'], ...(cfg.sbSide === 'both' || isLearn ? [] : [['dr', 'ピースの位置と向き']]), ...(isLearn ? [['search', 'キューブで指定']] : [])].map(([k, v]) => `<button class="chip ${(isLearn && cfg.ssSearch ? 'search' : cfg.sbBy) === k ? 'on' : ''}" data-by="${k}">${v}</button>`).join('')}</div></div>
      ${isLearn && cfg.ssSearch ? '<div class="sub">squareを作る3つのピース(DRエッジ・FR/BRエッジ・DRF/DRBコーナー)それぞれについて、R面の色のステッカーがある場所を3Dキューブをタップして指定すると、そのケースの最短手順(QSTM / STM)と揃うアニメーションを表示します。指定していないピースがあるときは、条件に合うケースを一覧で見られます。</div>' : `${cfg.sbBy === 'dr' ? pieceOpts(cfg) : `<div class="opt"><span class="sub">最短手数</span>
        <div class="row" style="gap:6px"><div class="chips" id="sbmetric">${[['stm', 'STM'], ['qstm', 'QSTM']].map(([k, v]) => `<button class="chip ${cfg.sbMetric === k ? 'on' : ''}" data-metric="${k}">${v}</button>`).join('')}</div>
        <select id="sblen">${(cfg.sbMetric === 'qstm' ? SB_LENS_Q : SB_LENS).map((n) => `<option value="${n}" ${n === sbLenOf(cfg) ? 'selected' : ''}>${n}手</option>`).join('')}</select>
        <span class="sub">〜</span><select id="sblenmax">${(cfg.sbMetric === 'qstm' ? SB_LENS_Q : SB_LENS).map((n) => `<option value="${n}" ${n === sbLenMaxOf(cfg) ? 'selected' : ''}>${n}手</option>`).join('')}</select></div></div>`}
      <div class="sub desc">FBだけ揃った状態から、${cfg.sbBy === 'dr' ? `squareの3つのピースが選んだ位置・向きにある${isLearn ? 'ケース' : '問題'}を出します。エッジのEOは、基準の色(DRはD色、FRはF色、BRはB色)がU/D面を向いていれば合っている、とします(FR・BRの位置にあるときはF/B面)。コーナーはD色がU/D面なら合っていて、そうでなければD色がU/D面から外側に見て時計回り・反時計回りどちらの隣にあるかで分けます。${isLearn ? '' : '最短手数は問題文に表示されます。'}` : `${cfg.sbSide === 'both' ? 'Front と Back の両方の最短手数' : '選んだsquareの最短手数'}が${cfg.sbMetric === 'qstm' ? 'QSTM' : 'STM'}で${sbLenLabel(cfg)}(両端を含む)の${isLearn ? 'ケース' : '問題'}を出します。`}${isLearn ? '条件に合うケースを一覧にして、最短手順で揃うアニメーションを流します。タップするとそのケースの詳細が見られます。' : "U' U M' M r r' R R' のボタンを順に押して手順を入力し(M' R は r、M R' は r' に自動変換)、squareがSTMかQSTMのどちらかで最短手数で揃えば正解です(揃っても手数が多いと不正解)。"}</div>`}`;
}

// 練習・学習の設定のボタン操作(画面にある要素だけつなぐ)
function bindOpts(cfg, update, rerender) {
  const $ = (s) => app.querySelector(s);
  app.querySelectorAll('.desc').forEach((el) => { el.onclick = () => el.classList.toggle('open'); });
  const kit = EO_KIT[cfg.menu];
  if ($('#eoby') && kit) {
    $('#eoby').onclick = (e) => { const b = e.target.closest('[data-by]'); if (b) update({ [kit.by]: b.dataset.by }); };
    if ($('#eolen')) $('#eolen').onchange = (e) => update({ [kit.len]: Number(e.target.value) });
    // 数は複数選択。問わない → 全部。問わない状態から押したらそれだけ。全部外れたら問わないに戻す
    const ALLC = kit.COUNTS;
    if ($('#eocnt')) $('#eocnt').onclick = (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      if (b.dataset.v === '*') { update({ [kit.counts]: [...ALLC] }); return; }
      const v = Number(b.dataset.v);
      const cur = cfg[kit.counts];
      const set = cur.length === ALLC.length ? new Set() : new Set(cur);
      set.has(v) ? set.delete(v) : set.add(v);
      update({ [kit.counts]: set.size ? ALLC.filter((x) => set.has(x)) : [...ALLC] });
    };
    // 位置はタップするたびに 問わない → 悪い → 合っている → 問わない
    if ($('#eopos')) $('#eopos').onclick = (e) => {
      const b = e.target.closest('[data-pos]');
      if (!b) return;
      const cur = cfg[kit.pos][b.dataset.pos];
      const nextV = !cur ? 'bad' : cur === 'bad' ? 'good' : null;
      const pos = { ...cfg[kit.pos] };
      if (nextV) pos[b.dataset.pos] = nextV; else delete pos[b.dataset.pos];
      update({ [kit.pos]: pos });
    };
    if ($('#eoposreset')) $('#eoposreset').onclick = () => update({ [kit.pos]: {} });
    if ($('#eotype')) $('#eotype').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) update({ [kit.types]: toggleEoType(cfg[kit.types], b.dataset.t) }); };
    for (const [id, key] of [['#lrul', kit.ul], ['#lrur', kit.ur]]) {
      const el = $(id);
      if (el) el.onclick = (e) => {
        const b = e.target.closest('[data-pos]');
        if (!b) return;
        if (b.dataset.pos === '*') { update({ [key]: [...EDGE_POS] }); return; }
        const set = cfg[key].length === EDGE_POS.length ? new Set() : new Set(cfg[key]);
        set.has(b.dataset.pos) ? set.delete(b.dataset.pos) : set.add(b.dataset.pos);
        update({ [key]: set.size ? EDGE_POS.filter((x) => set.has(x)) : [...EDGE_POS] });
      };
    }
    if (!kit.count(lseEoCond(cfg))) app.querySelectorAll('#go-practice, #go-learn').forEach((b) => { b.disabled = true; });
  }
  if ($('#sbby')) {
    $('#sbby').onclick = (e) => { const b = e.target.closest('[data-by]'); if (b) update(app.querySelector('#go-learn') ? { ssSearch: b.dataset.by === 'search' } : { sbBy: b.dataset.by }); };
    const [kLo, kHi] = cfg.sbMetric === 'qstm' ? ['sbLenQ', 'sbLenQMax'] : ['sbLen', 'sbLenMax'];
    if ($('#sblen')) $('#sblen').onchange = (e) => { const v = Number(e.target.value); update({ [kLo]: v, [kHi]: Math.max(v, sbLenMaxOf(cfg)) }); };
    if ($('#sblenmax')) $('#sblenmax').onchange = (e) => { const v = Number(e.target.value); update({ [kHi]: v, [kLo]: Math.min(v, sbLenOf(cfg)) }); };
    if ($('#sbmetric')) $('#sbmetric').onclick = (e) => { const b = e.target.closest('[data-metric]'); if (b) update({ sbMetric: b.dataset.metric }); };
    // 位置は複数選択(問わない = 全部。問わない状態から位置を押したらその位置だけ。全部外れたら問わないに戻す)、向きは1つ選ぶ
    const multi = (id, key, all) => {
      const el = $(id);
      if (el) el.onclick = (e) => {
        const b = e.target.closest('[data-pos]');
        if (!b) return;
        const p = b.dataset.pos;
        if (p === '*') { update({ [key]: [...all] }); return; }
        const set = cfg[key].length === all.length ? new Set() : new Set(cfg[key]);
        set.has(p) ? set.delete(p) : set.add(p);
        update({ [key]: set.size ? all.filter((x) => set.has(x)) : [...all] });
      };
    };
    if ($('#sbpick')) $('#sbpick').onclick = (e) => {
      const b = e.target.closest('[data-pick]');
      if (!b) return;
      const set = new Set(cfg.sbPick);
      set.has(b.dataset.pick) ? set.delete(b.dataset.pick) : set.add(b.dataset.pick);
      if (!set.size) { toast('1つ以上選んでください'); return; }
      update({ sbPick: PIECE_KEYS.filter((k) => set.has(k)) });
    };
    const single = (id, key) => {
      const el = $(id);
      if (el) el.onclick = (e) => { const b = e.target.closest('[data-ori]'); if (b) update({ [key]: b.dataset.ori }); };
    };
    multi('#sbdr', 'sbDr', DR_POSITIONS);
    multi('#sbe2', 'sbE2', DR_POSITIONS);
    multi('#sbco', 'sbCo', CORNER_POSITIONS);
    single('#sbori', 'sbOri');
    single('#sbe2ori', 'sbE2Ori');
    single('#sbcoori', 'sbCoOri');
    if (cfg.sbBy === 'dr' && !(app.querySelector('#go-learn') && cfg.ssSearch) && !sbPieceCount(pieceCond(cfg))) app.querySelectorAll('#go-practice, #go-learn').forEach((b) => { b.disabled = true; });
  }
  if ($('#sbside')) $('#sbside').onclick = (e) => { const b = e.target.closest('[data-side]'); if (b) update({ sbSide: b.dataset.side }); };
  // CMLL(練習は sets / excluded、学習の手順表は lsets / lexcluded)
  if ($('#sets')) {
    const [kS, kE] = $('#sets').dataset.learn ? ['lsets', 'lexcluded'] : ['sets', 'excluded'];
    $('#sets').onclick = (e) => {
      const b = e.target.closest('[data-set]');
      if (!b) return;
      const sets = new Set(cfg[kS]);
      sets.has(b.dataset.set) ? sets.delete(b.dataset.set) : sets.add(b.dataset.set);
      if (!sets.size) { toast('1つ以上選んでください'); return; }
      // セットを付け直したときは、そのセットのケースを全部選んだ状態に戻す
      const excluded = (cfg[kE] || []).filter((n) => !(sets.has(b.dataset.set) && n.split(' ')[0] === b.dataset.set));
      update({ [kS]: CMLL_SETS.filter((x) => sets.has(x)), [kE]: excluded });
    };
    $('#pickcases').onclick = () => openCasePicker(kS, kE, rerender);
  }
  if ($('#aufmode')) $('#aufmode').onclick = (e) => { const b = e.target.closest('[data-auf]'); if (b) update({ auf: b.dataset.auf }); };
  if ($('#slothome')) $('#slothome').onclick = (e) => { const b = e.target.closest('[data-slot]'); if (b) { S.updateSettings({ algSlot: b.dataset.slot }); rerender(); } };
  if ($('#edgedist')) $('#edgedist').onclick = (e) => { const b = e.target.closest('[data-dist]'); if (b) update({ edgeDistinct: b.dataset.dist === 'true' }); };
  if ($('#afteraufs')) $('#afteraufs').onclick = (e) => {
    const b = e.target.closest('[data-fa]');
    if (!b) return;
    const cur = preAufsOf(cfg);
    const a = b.dataset.fa;
    const next = cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a];
    if (!next.length) { toast('AUFは1つ以上選んでください'); return; }
    update({ afterPreAufs: PRE_AUFS.filter((x) => next.includes(x)) });
  };
  if ($('#aftertarget')) $('#aftertarget').onclick = (e) => {
    const b = e.target.closest('[data-target]');
    if (!b) return;
    // 複数選べる。最後の 1 つは外せない
    const cur = afterTargetsOf(cfg);
    const f = b.dataset.target;
    const next = cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f];
    if (!next.length) { toast('色は1つ以上選んでください'); return; }
    update({ afterTargets: ['L', 'F', 'R', 'B'].filter((x) => next.includes(x)) });
  };
  if ($('#weak')) $('#weak').onchange = (e) => update({ weak: e.target.checked });
}

// ---------------- ホーム(練習) ----------------
function renderHome() {
  const cfg = practiceCfg();
  const item = practiceItem(cfg);
  const items = PRACTICE_ITEMS[cfg.cat];
  const d = S.get();
  const nSel = selectedCases(cfg).length;
  const setsLabel = nSel === CMLL_CASES.length ? '全ケース' : `${nSel}ケース`;
  const summary = cfg.cat === 'fb' ? 'FBはまだありません'
    : cfg.cat === 'cmll' ? `CMLL ${items[cfg.kind]} ・ ${AUF_LABEL[cfg.auf]} ・ ${setsLabel} ・ ${SLOT_NAMES[d.settings.algSlot]}手順`
    : cfg.cat === 'sb' ? `SB 手順入力 ・ ${cfg.sbSide === 'both' ? 'Front/Backの短い方' : SQ_LABEL[cfg.sbSide]} ・ ${cfg.sbBy === 'dr' ? pieceLabel(cfg) : `${cfg.sbMetric === 'qstm' ? 'QSTM ' : ''}${sbLenLabel(cfg)}`}`
    : `LSE EOLRb ・ ${lseEoLabel(cfg)}`;
  app.innerHTML = `
    <button class="btn primary go" id="go-practice" ${cfg.cat === 'fb' ? 'disabled' : ''}>練習スタート<small>${esc(summary)}</small></button>
    <div class="card">${selectsHtml(cfg.cat, items, item)}</div>
    ${cfg.cat === 'fb' ? `<div class="card">${notYet('fb')}</div>` : `<h2>練習の設定</h2>
    <div class="card">${cfg.cat === 'cmll' ? cmllOpts(cfg) : cfg.cat === 'sb' ? sbOpts(cfg, false) : lseEoOpts(cfg)}</div>`}`;
  const update = (patch) => { S.setLastPractice({ ...practiceCfg(), ...patch }); renderHome(); };
  app.querySelector('#cat').onchange = (e) => {
    const cat = e.target.value;
    update({ cat, ...(CAT_MENU[cat] ? { menu: CAT_MENU[cat] } : {}) });
  };
  const itemEl = app.querySelector('#item');
  if (itemEl) itemEl.onchange = (e) => update(cfg.cat === 'cmll' ? { kind: e.target.value } : { menu: e.target.value });
  if (cfg.cat === 'fb') return;
  app.querySelector('#go-practice').onclick = () => startQuiz('practice');
  bindOpts(cfg, update, renderHome);
}

// ---------------- 学習 ----------------
function learnCfgOf(cfg) {
  const it = learnItemOf(cfg);
  if (it === 'ss') return learnSideFix({ ...cfg, menu: 'sbLearn', sbBy: 'len' }); // SS に「ピースの位置と向き」はない(キューブで指定で代わりになる、ユーザー指示)
  if (it === 'eolrb') return { ...cfg, menu: 'eolrb' };
  return cfg;
}
const learnCases = (cfg) => CMLL_CASES.filter((c) => cfg.lsets.includes(c.set) && !(cfg.lexcluded || []).includes(c.name));

function renderLearnTab() {
  const base = practiceCfg();
  const it = learnItemOf(base);
  const cfg = learnCfgOf(base);
  const items = LEARN_ITEMS[base.lcat];
  const slot = S.get().settings.algSlot;
  const nL = learnCases(cfg).length;
  let opts = '', summary = '';
  if (it === 'ss') {
    // SS(SB検索と SB学習をまとめたもの): 条件の 1 つとして「キューブで指定」(= SB検索)
    summary = cfg.ssSearch ? `SS ・ ${SQ_LABEL[cfg.sbSide]} ・ キューブで指定`
      : `SS ・ ${SQ_LABEL[cfg.sbSide]} ・ ${cfg.sbBy === 'dr' ? pieceLabel(cfg) : `${cfg.sbMetric === 'qstm' ? 'QSTM ' : ''}${sbLenLabel(cfg)}`} ・ ${learnList(cfg).length}ケース`;
    opts = sbOpts(cfg, true);
  } else if (it === 'algs') {
    summary = `CMLL 手順表 ・ ${nL === CMLL_CASES.length ? '全ケース' : `${nL}ケース`} ・ ${SLOT_NAMES[slot]}`;
    opts = `<div class="opt"><span class="sub">手順</span>
        <div class="chips" id="slothome">${Object.entries(SLOT_NAMES).map(([k, v]) => `<button class="chip ${slot === k ? 'on' : ''}" data-slot="${k}">${v}</button>`).join('')}</div></div>
      <div class="opt" style="margin-bottom:0"><span class="sub">ケース</span></div>
      <div class="chips" id="sets" data-learn="1">${CMLL_SETS.map((s) => `<button class="chip ${cfg.lsets.includes(s) ? 'on' : ''}" data-set="${s}">${s}</button>`).join('')}</div>
      <button class="btn" id="pickcases" style="margin:10px 0 0;padding:11px;font-size:15px">ケースを個別に選ぶ<small>選択中 ${nL} / 42 ケース</small></button>
      <div class="sub" style="margin-top:10px">選んだケースの手順を一覧で表示します。ケースをタップすると、その手順のアニメーションが見られます。手順の編集は設定タブの「CMLL 手順表」でできます。</div>`;
  } else if (it === 'eolrb') {
    const n = eolrbLearnList(cfg).length;
    summary = `LSE EOLRb ・ ${eolrbLearnLabel(cfg)} ・ ${n}ケース`;
    opts = eolrbLearnOpts(cfg);
  } else if (it === 'after') {
    summary = `CMLL AUF ・ ${afterLearnLabel(cfg)} ・ ${afterLearnList(cfg).length}ケース`;
    opts = afterLearnOpts(cfg);
  }
  app.innerHTML = `
    <button class="btn primary go" id="go-learn" ${it ? '' : 'disabled'}>学習スタート<small>${esc(it ? summary : `${CATS[base.lcat]}はまだありません`)}</small></button>
    <div class="card">${selectsHtml(base.lcat, items, it)}</div>
    ${it ? `<h2>学習の設定</h2><div class="card">${opts}</div>` : `<div class="card">${notYet(base.lcat)}</div>`}`;
  const update = (patch) => { S.setLastPractice({ ...practiceCfg(), ...patch }); renderLearnTab(); };
  app.querySelector('#cat').onchange = (e) => update({ lcat: e.target.value, litem: null });
  const itemEl = app.querySelector('#item');
  if (itemEl) itemEl.onchange = (e) => update({ litem: e.target.value });
  if (!it) return;
  app.querySelector('#go-learn').onclick = () => {
    if (it === 'ss') (cfg.ssSearch ? openSearch(cfg) : openLearn(cfg));
    else if (it === 'algs') { learn = withLearnLast({ mode: 'cmll', cfg, list: learnCases(cfg), detail: null }); render(); }
    else if (it === 'eolrb') { learn = withLearnLast({ mode: 'eolrb', cfg, list: eolrbLearnList(cfg), page: 0, detail: null }); render(); }
    else if (it === 'after') { learn = withLearnLast({ mode: 'after', cfg, list: afterLearnList(cfg), page: 0, detail: null }); render(); }
  };
  if (it === 'eolrb') bindEolrbLearnOpts(cfg, update);
  if (it === 'after') bindAfterLearnOpts(cfg, update);
  bindOpts(cfg, update, renderLearnTab);
}

// ---------------- クイズ ----------------
// 出題に使う手順(設定で選んだ枠。自分の手順がなければ初期手順)
const SLOT_NAMES = { two: '両手', oh: '片手' };
const SB_LENS = [2, 3, 4, 5, 6, 7, 8, 9];
// SB手順入力の「ピースの位置と向き」: square の DR エッジ・もう一つのエッジ・コーナーそれぞれの位置(複数可)と向き
const SQ_E2 = { front: 'FR', back: 'BR' };
const SQ_CO = { front: 'DRF', back: 'DRB' };
// 指定するピース(sbPick: 'dr' 'e2' 'co')だけ条件に入れる。選ばなかったピースは問わない
const pieceCond = (cfg) => {
  const on = (k) => cfg.sbPick.includes(k);
  return {
    side: cfg.sbSide,
    drPos: on('dr') ? cfg.sbDr : DR_POSITIONS, drOri: on('dr') ? cfg.sbOri : 'any',
    e2Pos: on('e2') ? cfg.sbE2 : null, e2Ori: on('e2') ? cfg.sbE2Ori : 'any',
    coPos: on('co') ? cfg.sbCo : null, coOri: on('co') ? cfg.sbCoOri : 'any',
  };
};
const PIECE_KEYS = ['dr', 'e2', 'co'];
// テストの自己ベストを分ける鍵。DR だけ指定のときは以前と同じ形
const sbPieceKey = (cfg) => {
  const c = pieceCond(cfg);
  const opt = (tag, pos, all, ori) => (!pos || (pos.length === all.length && ori === 'any') ? '' : ` ${tag}:${pos.join(',')} ${ori}`);
  return `${cfg.sbSide} DR:${c.drPos.join(',')} ${c.drOri}${opt('E2', c.e2Pos, DR_POSITIONS, c.e2Ori)}${opt('C', c.coPos, CORNER_POSITIONS, c.coOri)}`;
};
const pieceName = (k, side) => ({ dr: 'DRエッジ', e2: `${SQ_E2[side]}エッジ`, co: `${SQ_CO[side]}コーナー` })[k];
function pieceOpts(cfg) {
  // 位置は「問わない」(全部)か、1つ以上を選ぶ
  const group = (title, id, list, sel, oriId, oris, ori) => `<div class="opt"><span class="sub">${title}の位置(複数可)</span>
      <div class="chips" id="${id}"><button class="chip ${sel.length === list.length ? 'on' : ''}" data-pos="*">問わない</button>${list.map((p) => `<button class="chip ${sel.length < list.length && sel.includes(p) ? 'on' : ''}" data-pos="${p}">${p}</button>`).join('')}</div></div>
    <div class="opt"><span class="sub">${title}の向き</span>
      <div class="chips" id="${oriId}">${Object.entries({ any: '問わない', ...oris }).map(([k, v]) => `<button class="chip ${ori === k ? 'on' : ''}" data-ori="${k}">${v}</button>`).join('')}</div></div>`;
  const n = sbPieceCount(pieceCond(cfg));
  const on = (k) => cfg.sbPick.includes(k);
  return `<div class="opt"><span class="sub">指定するピース(複数可)</span>
      <div class="chips" id="sbpick">${PIECE_KEYS.map((k) => `<button class="chip ${on(k) ? 'on' : ''}" data-pick="${k}">${pieceName(k, cfg.sbSide)}</button>`).join('')}</div></div>`
    + (on('dr') ? group('DRエッジ', 'sbdr', DR_POSITIONS, cfg.sbDr, 'sbori', DR_ORIS, cfg.sbOri) : '')
    + (on('e2') ? group(pieceName('e2', cfg.sbSide), 'sbe2', DR_POSITIONS, cfg.sbE2, 'sbe2ori', DR_ORIS, cfg.sbE2Ori) : '')
    + (on('co') ? group(pieceName('co', cfg.sbSide), 'sbco', CORNER_POSITIONS, cfg.sbCo, 'sbcoori', CO_ORIS, cfg.sbCoOri) : '')
    + `<div class="sub" id="sbcount" style="${n ? '' : 'color:var(--ng)'}">${n ? `条件に合う置き方: ${n}通り(全5184通り中、最短2手以上)` : 'この条件に合う置き方はありません。条件をゆるめてください'}</div>`;
}
const pieceLabel = (cfg) => {
  const on = (k) => cfg.sbPick.includes(k);
  const part = (k, name, pos, all, ori, oris) => (!on(k) || (pos.length === all.length && ori === 'any') ? '' : `${name}:${pos.length === all.length ? '位置問わず' : pos.join(' ')}${ori === 'any' ? '' : `(${oris[ori]})`}`);
  return [part('dr', 'DR', cfg.sbDr, DR_POSITIONS, cfg.sbOri, DR_ORIS), part('e2', SQ_E2[cfg.sbSide], cfg.sbE2, DR_POSITIONS, cfg.sbE2Ori, DR_ORIS), part('co', SQ_CO[cfg.sbSide], cfg.sbCo, CORNER_POSITIONS, cfg.sbCoOri, CO_ORIS)].filter(Boolean).join(' ・ ') || '位置・向き 指定なし';
};
// QSTM は 180° を 2 手と数えるので長くなる(最長 11 手)
const SB_LENS_Q = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const sbLenOf = (cfg) => (cfg.sbMetric === 'qstm' ? cfg.sbLenQ : cfg.sbLen);
const sbLenMaxOf = (cfg) => (cfg.sbMetric === 'qstm' ? cfg.sbLenQMax : cfg.sbLenMax);
const sbLenLabel = (cfg) => (sbLenOf(cfg) === sbLenMaxOf(cfg) ? `${sbLenOf(cfg)}手` : `${sbLenOf(cfg)}〜${sbLenMaxOf(cfg)}手`);
const SB_GAP = 3;
const algFor = (c, slot) => S.customAlg(c.name, slot) || c.alg;
const algOf = (c) => algFor(c, S.get().settings.algSlot);

// EO の種類のチップ(複数可、問わない = 全部)。向きが悪いエッジを U 面(上)と D 面(下)に分けて数える(ユーザー要望 2026-12-30)
function eoTypeChips(id, cur) {
  const any = cur.length === EO_TYPES.length;
  let last = -1;
  const chips = EO_TYPES.map((t) => {
    const n = t.u + t.d, br = n !== last && last >= 0 ? '<span class="eotbr"></span>' : '';
    last = n;
    return `${br}<button class="chip ${!any && cur.includes(t.k) ? 'on' : ''}" data-t="${t.k}">${t.name}</button>`;
  });
  return `<div class="opt"><span class="sub">EOの種類(複数可、向きが悪いエッジの数を上=U面・下=D面で)</span>
      <div class="chips" id="${id}"><button class="chip ${any ? 'on' : ''}" data-t="*">問わない</button>${chips.join('')}</div></div>`;
}
// 問わない → 全部。問わない状態から押したらそれだけ。全部外れたら問わないに戻す
function toggleEoType(cur, v) {
  const ALL = EO_TYPES.map((t) => t.k);
  if (v === '*') return ALL;
  const set = cur.length === ALL.length ? new Set() : new Set(cur);
  set.has(v) ? set.delete(v) : set.add(v);
  return set.size ? ALL.filter((x) => set.has(x)) : ALL;
}

// LSE EO と EOLR の出題条件: 最短手数(QSTM) か、向きが悪いエッジの数と位置(EOLR は UL・UR エッジの位置も)
const EO_KIT = {
  lseEo: { name: 'LSE EO', by: 'eoBy', len: 'eoLen', counts: 'eoCounts', pos: 'eoPos', COUNTS: BAD_COUNTS, LENS: () => START_LENS, count: eoCount },
  eolr: { name: 'EOLR', by: 'lrBy', len: 'lrLen', counts: 'lrCounts', pos: 'lrPos', ul: 'lrUL', ur: 'lrUR', COUNTS: LR_BAD_COUNTS, LENS: () => EOLR_LENS, count: eolrCount },
  eolrb: { name: 'EOLRb', by: 'lrbBy', len: 'lrbLen', counts: 'lrbCounts', pos: 'lrbPos', ul: 'lrbUL', ur: 'lrbUR', COUNTS: LR_BAD_COUNTS, LENS: eolrbLens, count: eolrbCount, types: 'lrbTypes' },
};
const allOrNull = (list) => (list.length === EDGE_POS.length ? null : list);
function lseEoCond(cfg) {
  const k = EO_KIT[cfg.menu];
  if (cfg.menu === 'eolrb' && cfg.lrbCases) return { by: 'cases', cases: cfg.lrbCases };
  if (cfg[k.by] === 'len') return { by: 'len', len: cfg[k.len] };
  const c = { by: 'pos', counts: cfg[k.counts].length === k.COUNTS.length ? null : cfg[k.counts], pos: cfg[k.pos] };
  if (k.ul) { c.ul = allOrNull(cfg[k.ul]); c.ur = allOrNull(cfg[k.ur]); }
  if (k.types && cfg[k.types].length < EO_TYPES.length) c.types = cfg[k.types];
  return c;
}
function lseEoLabel(cfg) {
  const c = lseEoCond(cfg);
  if (c.by === 'cases') return c.cases.length === 1 ? `ケース No.${eolrbCaseNo(c.cases[0])}` : cfg.lrbEo ? `EO ${eoTypeName(cfg.lrbEo)} ${c.cases.length}ケース` : `覚えた${c.cases.length}ケース`;
  if (c.by === 'len') return `QSTM ${c.len}手`;
  const bad = EDGE_POS.filter((p) => c.pos[p] === 'bad'), good = EDGE_POS.filter((p) => c.pos[p] === 'good');
  const parts = [c.types ? `EO ${c.types.map(eoTypeName).join('/')}` : '', c.counts ? `悪い${c.counts.join('/')}個` : '', bad.length ? `悪い:${bad.join(',')}` : '', good.length ? `合う:${good.join(',')}` : '',
    c.ul ? `UL→${c.ul.join('/')}` : '', c.ur ? `UR→${c.ur.join('/')}` : ''].filter(Boolean);
  return parts.length ? parts.join(' ・ ') : '条件なし';
}
function lseEoOpts(cfg) {
  const k = EO_KIT[cfg.menu], lr = !!k.ul, lrb = cfg.menu === 'eolrb';
  const n = k.count(lseEoCond(cfg));
  const counts = cfg[k.counts], pos = cfg[k.pos];
  const all = counts.length === k.COUNTS.length;
  const posLabel = { bad: '悪い', good: '合う' };
  const lrChips = (id, key, name) => {
    const any = cfg[key].length === EDGE_POS.length;
    return `<div class="opt"><span class="sub">${name}エッジの今の位置(複数可)</span>
      <div class="chips" id="${id}"><button class="chip ${any ? 'on' : ''}" data-pos="*">問わない</button>${EDGE_POS.map((p) => `<button class="chip ${!any && cfg[key].includes(p) ? 'on' : ''}" data-pos="${p}">${p}</button>`).join('')}</div></div>`;
  };
  return `<div class="opt"><span class="sub">出題条件</span>
      <div class="chips" id="eoby">${[['len', '最短手数'], ['pos', lrb ? 'EOの種類・UL/URの位置' : lr ? 'EOとUL/URの位置' : 'EOの数と位置']].map(([v, l]) => `<button class="chip ${cfg[k.by] === v ? 'on' : ''}" data-by="${v}">${l}</button>`).join('')}</div></div>
    ${cfg[k.by] === 'len' ? `<div class="opt"><span class="sub">最短手数(QSTM)</span>
      <select id="eolen">${k.LENS().map((x) => `<option value="${x}" ${x === cfg[k.len] ? 'selected' : ''}>${x}手</option>`).join('')}</select></div>`
    : `<div class="opt"><span class="sub">向きが悪いエッジの数(複数可)</span>
      <div class="chips" id="eocnt"><button class="chip ${all ? 'on' : ''}" data-v="*">問わない</button>${k.COUNTS.map((x) => `<button class="chip ${!all && counts.includes(x) ? 'on' : ''}" data-v="${x}">${x}個</button>`).join('')}</div></div>
    ${k.types ? eoTypeChips('eotype', cfg[k.types]) : ''}
    <div class="opt"><span class="sub">位置ごとの向き(タップで 問わない → 悪い → 合う)</span>
      <div class="chips" id="eopos">${EDGE_POS.map((p) => `<button class="chip eop ${pos[p] || ''}" data-pos="${p}">${p}${pos[p] ? ` ${posLabel[pos[p]]}` : ''}</button>`).join('')}<button class="chip" id="eoposreset">すべて問わない</button></div></div>
    ${lr ? lrChips('lrul', k.ul, 'UL') + lrChips('lrur', k.ur, 'UR') : ''}`}
    <div class="sub" style="${n ? '' : 'color:var(--ng)'}">${n ? `条件に合う形: ${n}通り(${lr ? 'エッジの位置と向き、' : ''}センター${lrb ? '・コーナー' : ''}の位置も含む)` : 'この条件に合う形はありません。条件をゆるめてください'}</div>
    <div class="sub desc">${lrb ? "CMLLまで終わった状態(U面センターはU面かD面)から、EOを揃えて、ULとURのエッジをUF・UBに入れ(どちらにどちらが入ってもよい)、U面のコーナーと合わせて1×1×3のブロックをU面に2つ作る手順を U' U M' M のボタンで入力します。" : lr
    ? "CMLLまで終わった状態(U面センターはU面かD面)から、EOを揃えて、ULとURのエッジをU色がD面を向くようにDF・DBに入れる手順(どちらにどちらが入ってもよい)を U' U M' M のボタンで入力します。"
    : "CMLLまで終わった状態(U面センターはU面かD面)から、LSEのEOを揃える手順を U' U M' M のボタンで入力します。"}QSTM(90°を1手、180°は2手)で最短なら正解です。すべてのピースに色を付けます。${lr ? `U面センターがF/B面のままでも完成にできます。U面センターがU/D面のときは、6本ともU/D色がU/D面を向いていれば揃っています。U面センターがF/B面のときは、${lrb ? 'UF・UBのUL・URエッジはU色がU面' : 'DF・DBのUL・URエッジはU色がD面'}、残り4本はU/D色がU/D面以外を向いていれば揃っています(センターを戻すMでそろって合う形)。` : "手順の最後には、U/D面のセンターがU/D面に来るようにM列も合わせます(その手も手数に入ります)。向きは、U/D色がU/D面を向いていれば合っている、とします(センターがM/M'ずれのときは、UF・UB・DF・DBのエッジはF/B面向きで合っている)。"}${cfg[k.by] === 'pos' ? '最短手数は問題文に表示されます。' : ''}</div>`;
}

// ---------- レート ----------
const RATE_MENUS = { sb: 'sbSq', sbSolve: 'sbSolve', lseEo: 'lseEo', eolr: 'eolr', eolrb: 'eolrb' };
const RATE_NAME = { sbSq: 'SB 手数当て', sbSolve: 'SB 手順入力', lseEo: 'LSE EO', eolr: 'EOLR', eolrb: 'EOLRb' };
const SB_Q_LENS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
// レート戦で出せる最短手数(QSTM)
const ratedLens = (drill) => ({ sbSq: SB_Q_LENS, sbSolve: SB_Q_LENS, lseEo: START_LENS, eolr: EOLR_LENS, eolrb: eolrbLens() })[drill];
// 問題の難易度(最短手数 QSTM)。わからない問題は null(レート対象外)
const rateQOf = (p) => p.optQ ?? p.qOptLen ?? null;
// 自分のレートに合う手数のまわりから、近いほど出やすく選ぶ
function pickRatedLen(drill) {
  const t = S.lenForRating(S.ratingOf(drill).r);
  const lens = ratedLens(drill);
  const w = lens.map((q) => Math.exp(-((q - t) ** 2) / (2 * 0.8 * 0.8)));
  let x = Math.random() * w.reduce((a, v) => a + v, 0);
  for (let i = 0; i < lens.length; i++) { x -= w[i]; if (x <= 0) return lens[i]; }
  return lens[lens.length - 1];
}
function ratedOpts(cfg) {
  const drill = RATE_MENUS[cfg.menu];
  const q = pickRatedLen(drill);
  if (drill === 'sbSq') return { minLen: 2, maxLen: 11, metric: 'qstm', exactQ: q };
  if (drill === 'sbSolve') return { len: q, lenMax: q, side: cfg.sbSide, metric: 'qstm' };
  return { by: 'len', len: q };
}
const rankBadge = (r) => { const k = S.rankOf(r); return `<span class="rank r${S.rankIndex(r)}">${k.icon} ${k.name}</span>`; };
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `${n}` : '±0');

function genOpts(cfg) {
  if (cfg.rated) return ratedOpts(cfg);
  if (EO_KIT[cfg.menu]) return lseEoCond(cfg);
  if (cfg.menu === 'sb') return cfg.sbSqMetric === 'qstm' ? { minLen: cfg.sbMinQ, maxLen: cfg.sbMaxQ, metric: 'qstm' } : { minLen: cfg.sbMin, maxLen: cfg.sbMax };
  if (cfg.caseNo != null) return { side: cfg.sbSide, caseNo: cfg.caseNo };
  if (cfg.menu === 'sbSolve') return cfg.sbBy === 'dr' ? pieceCond(cfg) : { len: sbLenOf(cfg), lenMax: sbLenMaxOf(cfg), side: cfg.sbSide, metric: cfg.sbMetric };
  return { sets: cfg.sets, only: selectedCases(cfg).map((c) => c.name), stats: cfg.weak ? (S.get().caseStats[drillOf(cfg)] || {}) : null, algOf, target: afterTargetsOf(cfg), preAufs: preAufsOf(cfg), distinct: cfg.edgeDistinct !== false, pairs: cfg.afterPairs || null };
}

function startQuiz(mode, override = null) {
  const cfg = override || practiceCfg();
  quiz = { mode, cfg, drill: drillOf(cfg), idx: 0, correct: 0, combo: 0, maxCombo: 0, xp: 0, answered: false, problems: null, mistakesIds: [] };
  if (mode === 'test' && (cfg.menu === 'sb' || cfg.menu === 'sbSolve' || EO_KIT[cfg.menu])) {
    quiz.problems = Array.from({ length: cfg.testN }, () => generate(quiz.drill, genOpts(cfg)));
    quiz.total = cfg.testN;
    quiz.cfgKey = EO_KIT[cfg.menu] ? lseEoLabel(cfg) : cfg.menu === 'sb' ? (cfg.sbSqMetric === 'qstm' ? `QSTM ${cfg.sbMinQ}-${cfg.sbMaxQ}手` : `${cfg.sbMin}-${cfg.sbMax}手`) : (cfg.sbBy === 'dr' ? sbPieceKey(cfg) : `${cfg.sbSide} ${cfg.sbMetric === 'qstm' ? 'QSTM' : ''}${sbLenLabel(cfg)}`);
  } else if (mode === 'test') {
    const pool = selectedCases(cfg);
    const seq = [];
    while (seq.length < cfg.testN) seq.push(...[...pool].sort(() => Math.random() - 0.5));
    quiz.problems = seq.slice(0, cfg.testN).map((c) => ({ ...generate(baseDrill(quiz.drill), { sets: cfg.sets, forceCase: c.name, algOf, target: afterTargetsOf(cfg), preAufs: preAufsOf(cfg), distinct: cfg.edgeDistinct !== false }), drill: quiz.drill }));
    quiz.total = cfg.testN;
    quiz.cfgKey = pool.length === CMLL_CASES.length ? 'all'
      : (cfg.excluded || []).length ? `cases:${pool.map((c) => c.name).join(',')}` : cfg.sets.join(',');
  }
  if (mode === 'review') {
    const ms = liveMistakes().slice(0, 20);
    quiz.problems = ms.map((m) => {
      const pr = { ...m.problem, colors: m.problem.colors.split('').map(Number) };
      // 旧形式(AUF 固定のみ)の EO 問題を読み替える
      if (pr.eoBad && !pr.eoAnswers) pr.eoAnswers = [{ auf: '', bad: pr.eoBad, after: pr.after }];
      return pr;
    });
    quiz.mistakesIds = ms.map((m) => m.id);
    quiz.total = ms.length;
  }
  render();
  buildQuizView();
  if (mode === 'test') countdown(() => { quiz.startT = performance.now(); tickTimer(); nextProblem(); });
  else nextProblem();
}

function buildQuizView() {
  const title = quiz.cfg.rated ? '⚔ レート戦' : { practice: '練習', test: 'テスト', review: '復習' }[quiz.mode];
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="quit">✕</button>
      <div style="text-align:center;flex:1"><div style="font-weight:800">${title} ・ ${quiz.mode === 'review' ? '間違えた問題' : drillName(quiz.drill)}</div><div class="sub" id="qcount"></div></div>
      ${quiz.mode === 'test' ? '<div class="timer" id="timer">0.00</div>' : '<div class="combo" id="combo"></div>'}
    </div>
    ${quiz.total ? '<div class="progress"><i id="qprog" style="width:0"></i></div>' : ''}
    <div class="wide2">
    <div class="wmain"><div id="scene" class="scene"></div></div>
    <div class="wside">
    <div class="prompt" id="prompt"></div>
    <div class="aufrow" id="aufrow" hidden>${['', 'U', 'U2', "U'"].map((a) => `<button class="aufbtn" data-auf="${a}">${a || 'なし'}</button>`).join('')}</div>
    <div class="choices" id="choices"></div>
    <div class="feedback" id="feedback"></div>
    </div>
    </div>
  `;
  const sceneEl = app.querySelector('#scene');
  quiz.view = new CubeView(sceneEl);
  const s = S.get().settings;
  quiz.view.setScheme(s.up, s.front);
  const tools = document.createElement('div');
  tools.className = 'view-tools';
  const sbQuiz = ['sbSq', 'sbSolve'].includes(quiz.drill) || quiz.mode === 'review';
  quiz.view.showBack(s.showBack !== false);
  tools.innerHTML = `<button data-v="back" class="dtog ${s.showBack !== false ? 'on' : ''}">裏面</button>`
    + `<button data-v="emph" class="dtog ${s.hideEmph ? '' : 'on'}" hidden>強調</button>`
    + '<button data-v="top">上から</button><button data-v="reset">視点リセット</button>'
    + (sbQuiz ? `<button data-v="d" class="dtog ${s.hideD ? '' : 'on'}">D面色</button>` : '')
    + (quiz.drill === 'sbSolve' || quiz.mode === 'review' ? `<button data-v="len" class="dtog ${s.hideLen ? '' : 'on'}">手数</button>` : '');
  tools.addEventListener('pointerdown', (e) => e.stopPropagation());
  tools.onclick = (e) => {
    const v = e.target.dataset.v;
    if (v === 'top') quiz.view.setView(-88, 0, true);
    if (v === 'emph') {
      // CMLL後のAUF: L面色の U面コーナーステッカーを強調する/しない
      S.updateSettings({ hideEmph: !S.get().settings.hideEmph });
      e.target.classList.toggle('on', !S.get().settings.hideEmph);
      applyEmph();
    }
    if (v === 'reset') quiz.view.setView(...DRILLS.cmll.view, true);
    if (v === 'd') {
      setShowD(!!S.get().settings.hideD);
      e.target.classList.toggle('on', !S.get().settings.hideD);
      if (quiz.view.colors) quiz.view.setColors(quiz.view.colors, quiz.view.highlight);
    }
    if (v === 'back') {
      // 裏側から見た小さいキューブを出す/消す
      const on = S.get().settings.showBack === false;
      S.updateSettings({ showBack: on });
      quiz.view.showBack(on);
      e.target.classList.toggle('on', on);
    }
    if (v === 'len') {
      // SB 手順入力の問題文の最短手数を見せる/隠す
      S.updateSettings({ hideLen: !S.get().settings.hideLen });
      e.target.classList.toggle('on', !S.get().settings.hideLen);
      if (quiz.current) app.querySelector('#prompt').textContent = promptText(quiz.current);
    }
  };
  sceneEl.appendChild(tools);
  const afterLabel = document.createElement('div');
  afterLabel.id = 'afterlabel';
  afterLabel.className = 'after-label';
  afterLabel.textContent = 'CMLLを回した後';
  afterLabel.hidden = true;
  sceneEl.appendChild(afterLabel);
  const animLabel = document.createElement('div');
  animLabel.id = 'animlabel';
  animLabel.className = 'anim-label';
  animLabel.hidden = true;
  sceneEl.appendChild(animLabel);
  // CMLL後のEO: 判定後に「回す前」(左)と「回した後」(右)を並べて見せる。視点は 2 つで連動
  const pair = document.createElement('div');
  pair.id = 'eopair';
  pair.className = 'eopair';
  pair.hidden = true;
  pair.innerHTML = '<div class="eohalf"><div class="after-label before">回す前</div></div><div class="eohalf"><div class="after-label" id="eoafterlabel">回した後</div></div>';
  sceneEl.after(pair);
  const halves = pair.querySelectorAll('.eohalf');
  quiz.eoBefore = new CubeView(halves[0], { scale: 0.54 });
  quiz.eoAfter = new CubeView(halves[1], { scale: 0.54 });
  quiz.eoBefore.setScheme(s.up, s.front);
  quiz.eoAfter.setScheme(s.up, s.front);
  linkViews(quiz.eoBefore, quiz.eoAfter);
  app.querySelector('#quit').onclick = () => {
    if (quiz.mode === 'test') askConfirm('テストを中断しますか?', 'このテストは記録されません。', '中断する', endQuiz);
    else endQuiz();
  };
  // AUF ランダムでは AUF と手順の両方を選んだ時点で判定する(順番は自由)
  // 手のボタンは押した瞬間(pointerdown)に入力する。2本の指で同時に押しても両方入る
  app.querySelector('#choices').addEventListener('pointerdown', (e) => {
    // CMLL後のEO のエッジも押した瞬間に切り替える(同時押し可)
    const cellEl = e.target.closest('.eocell:not(.facecell):not(.edgecell)');
    if (cellEl && quiz && !quiz.answered) {
      const pos = cellEl.dataset.pos;
      quiz.selEdges = quiz.selEdges.includes(pos) ? quiz.selEdges.filter((x) => x !== pos) : [...quiz.selEdges, pos];
      cellEl.classList.toggle('sel');
      FX.sfxTick();
      return;
    }
    // CMLL後の UL/UR: 1 回目に押した位置が UL、2 回目が UR。印の付いた位置をもう一度押すと外す。2 つ決まったら判定
    const edgeEl = e.target.closest('.edgecell');
    if (edgeEl && quiz && !quiz.answered) {
      const pos = edgeEl.dataset.pos;
      if (!quiz.current.distinct) {
        // 区別しない: 押した位置を切り替えるだけ(どちらを UL / UR にしても同じ)
        if (quiz.selUL === pos) quiz.selUL = null;
        else if (quiz.selUR === pos) quiz.selUR = null;
        else if (!quiz.selUL) quiz.selUL = pos;
        else if (!quiz.selUR) quiz.selUR = pos;
        else return;
      } else if (quiz.selUL === pos) quiz.selUL = null;
      else if (quiz.selUR === pos) quiz.selUR = null;
      else if (!quiz.selUL) quiz.selUL = pos;
      else if (!quiz.selUR) quiz.selUR = pos;
      else return;
      showEdgeSel();
      FX.sfxTick();
      if (quiz.selUL && quiz.selUR) answerEdge();
      return;
    }
    // CMLL後のAUF: 面を押した瞬間に選ぶ。AUF も選んであればそのまま判定
    const faceEl = e.target.closest('.facecell');
    if (faceEl && quiz && !quiz.answered) {
      quiz.selFace = faceEl.dataset.face;
      app.querySelectorAll('.facecell').forEach((x) => x.classList.toggle('sel', x === faceEl));
      FX.sfxTick();
      if (!quiz.current.aufAnswers || quiz.selAuf !== null) answerEo();
      return;
    }
    const padEl = e.target.closest('.padbtn[data-mv]');
    if (!padEl || !quiz || quiz.answered) return;
    const before = quiz.seq.slice();
    quiz.seq.push(padEl.dataset.mv);
    FX.sfxTick();
    showSeq();
    seqCube(before, padEl.dataset.mv);
  });
  app.querySelector('#choices').onclick = (e) => {
    const padEl = e.target.closest('.padbtn');
    if (padEl && padEl.dataset.mv) return;
    if (padEl && quiz && !quiz.answered) {
      if (padEl.id === 'padok') { answerSeq(padEl); return; }
      if (padEl.id === 'padhint') { useHint(); return; }
      const before = quiz.seq.slice();
      let undo = null;
      if (padEl.id === 'padback') undo = quiz.seq.pop();
      else if (padEl.id === 'padclear') quiz.seq = [];
      FX.sfxTick();
      showSeq();
      // 1手戻すときは取り消した手を逆に回す。クリアは最初の盤面にすぐ戻す
      seqCube(before, undo ? invMove(undo) : null);
      return;
    }
    const b = e.target.closest('.choice');
    if (!b || !quiz || quiz.answered) return;
    if (!quiz.current.aufAnswers) { answer(Number(b.dataset.i), b, null); return; }
    quiz.selAlg = Number(b.dataset.i);
    app.querySelectorAll('.choice').forEach((x) => x.classList.toggle('picked', x === b));
    if (quiz.selAuf !== null) answer(quiz.selAlg, b, quiz.selAuf);
  };
  app.querySelector('#aufrow').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.aufbtn');
    if (!b || !quiz || quiz.answered) return;
    quiz.selAuf = b.dataset.auf;
    app.querySelectorAll('.aufbtn').forEach((x) => x.classList.toggle('picked', x === b));
    if (quiz.current.faceAns) { if (quiz.selFace) answerEo(); return; }
    if (quiz.selAlg !== null) answer(quiz.selAlg, app.querySelector(`.choice[data-i="${quiz.selAlg}"]`), quiz.selAuf);
  });
}

function countdown(done) {
  const el = document.createElement('div');
  el.className = 'countdown';
  document.body.appendChild(el);
  let n = 3;
  const step = () => {
    if (n === 0) { el.remove(); done(); return; }
    el.innerHTML = `<span>${n}</span>`;
    FX.sfxTick();
    n--;
    setTimeout(step, 700);
  };
  step();
}

function tickTimer() {
  if (!quiz || quiz.mode !== 'test' || quiz.finished) return;
  const el = document.getElementById('timer');
  if (el && quiz.startT) el.textContent = ((performance.now() - quiz.startT) / 1000).toFixed(2);
  requestAnimationFrame(tickTimer);
}

function nextProblem() {
  if (!quiz) return;
  stopAnim();
  if (quiz.total && quiz.idx >= quiz.total) { finishQuiz(); return; }
  const p = quiz.problems ? quiz.problems[quiz.idx] : { ...generate(baseDrill(quiz.drill), genOpts(quiz.cfg)), drill: quiz.drill };
  quiz.current = p;
  quiz.answered = false;
  quiz.selAlg = null;
  quiz.selAuf = null;
  const aufRow = app.querySelector('#aufrow');
  aufRow.hidden = !p.aufAnswers;
  const rowOpts = p.rowOpts || ['', 'U', 'U2', "U'"].map((a) => [a, a || 'なし']);
  const aufKeys = p.eoAnswers ? AUF_KEYS_EO : AUF_KEYS;
  aufRow.innerHTML = rowOpts.map(([v, label], i) => `<button class="aufbtn" data-auf="${esc(v)}">${esc(label)}${aufKeys[i] ? `<kbd class="kbd">${aufKeys[i].toUpperCase()}</kbd>` : ''}</button>`).join('');
  quiz.view.allowHideD = !p.lseEo; // D面色を隠す設定は SB だけ
  quiz.view.setColors(p.colors, p.highlight || null);
  quiz.view.setView(...DRILLS.cmll.view, quiz.idx > 0);
  aufRow.classList.toggle('two', rowOpts.length === 2);
  aufRow.classList.toggle('eo', !!p.eoAnswers);
  app.querySelector('#choices').classList.toggle('nums', !!p.highlight && !p.inputPad);
  app.querySelector('#prompt').textContent = promptText(p);
  quiz.selEdges = [];
  quiz.selFace = null;
  quiz.selUL = null;
  quiz.selUR = null;
  const emphBtn = app.querySelector('.view-tools [data-v="emph"]');
  if (emphBtn) emphBtn.hidden = !p.faceAns && !p.edgeAns;
  applyEmph();
  const afterLabel = app.querySelector('#afterlabel');
  if (afterLabel) afterLabel.hidden = true;
  // CMLL後のEO では裏面の小キューブとボタンを出さない
  sceneEl0(p);
  app.querySelector('#scene').classList.toggle('compact', !!p.eoAnswers);
  app.querySelector('#scene').classList.remove('solved-view', 'anim-view');
  quiz.seq = [];
  quiz.solve = null;
  if (p.solveCube) {
    app.querySelector('#choices').innerHTML = solvePanel();
    quiz.solve = { colors: p.colors, moves: [], firstT: null, resets: 0 };
    app.querySelector('#solvereset').onclick = solveReset;
    app.querySelector('#solvereveal').onclick = solveReveal;
    showSolve();
    tickSolve();
  } else if (p.inputPad) {
    app.querySelector('#choices').innerHTML = `<div class="seq" id="seq"></div>
      ${p.padMoves ? ((pm) => `<div class="pad pad4${pm.length > 4 ? ' more' : ''}">${pm.map((m) => `<button class="padbtn" data-mv="${esc(m)}">${esc(m)}${kbdOf(m)}</button>`).join('')}</div>`)(padMovesOf(p))
    : `<div class="pad">${PAD_MOVES.map((m) => `<button class="padbtn${m[0] === 'U' ? ' tall' : ''}" data-mv="${esc(m)}">${esc(m)}${kbdOf(m)}</button>`).join('')}</div>`}
      <div class="padrow${canHint(p) ? ' four' : ''}">${canHint(p) ? '<button class="padbtn sm hint" id="padhint">💡ヒント<kbd class="kbd">H</kbd></button>' : ''}<button class="padbtn sm" id="padback">⌫ 1手戻す<kbd class="kbd">BS</kbd></button><button class="padbtn sm" id="padclear">クリア<kbd class="kbd">Del</kbd></button><button class="padbtn sm ok" id="padok">決定<kbd class="kbd">Enter</kbd></button></div>`;
    showSeq();
  } else if (p.eoAnswers) {
    app.querySelector('#choices').innerHTML = p.edgeAns ? edgeBoard(p) : p.faceAns ? faceBoard(p) : eoBoard(p);
    app.querySelector('#eosubmit').onclick = answerEo;
  } else {
    app.querySelector('#choices').innerHTML = p.choices.map((c, i) =>
      `<button class="choice" data-i="${i}"><span>${esc(c.label)}${i < 9 ? `<kbd class="kbd">${i + 1}</kbd>` : ''}</span><small>${esc(c.sub || '')}</small></button>`).join('');
  }
  app.querySelector('#feedback').innerHTML = p.sbSols || p.lseEo ? '<button class="btn" id="reveal">答えを見る<kbd class="kbd">/</kbd><small>不正解として記録されます</small></button>' : '';
  if (p.sbSols || p.lseEo) app.querySelector('#reveal').onclick = reveal;
  const qc = app.querySelector('#qcount');
  qc.textContent = quiz.total ? `${quiz.idx + 1} / ${quiz.total}` : `${quiz.idx + 1}問目 ・ 正解 ${quiz.correct}${quiz.cfg.rated ? ` ・ レート ${S.ratingOf(quiz.drill).r}` : ''}`;
  const prog = app.querySelector('#qprog');
  if (prog) prog.style.width = `${pct(quiz.idx, quiz.total)}%`;
  updateCombo(false);
  quiz.shownT = performance.now();
}

function updateCombo(pop) {
  const el = app.querySelector('#combo');
  if (!el) return;
  el.textContent = quiz.combo >= 2 ? `${quiz.combo} COMBO` : '';
  if (pop) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
}

function answer(i, btn, auf) {
  if (!quiz || quiz.answered) return;
  quiz.answered = true;
  const p = quiz.current;
  app.querySelectorAll('.picked').forEach((x) => x.classList.remove('picked'));
  const aufOk = !p.aufAnswers || p.aufAnswers.includes(auf);
  const ok = i === p.answer && aufOk;
  if (p.aufAnswers) {
    app.querySelectorAll('.aufbtn').forEach((x) => {
      const a = x.dataset.auf;
      if (p.aufAnswers.includes(a)) x.classList.add('correct');
      else if (a === auf) x.classList.add('wrong');
      else x.classList.add('dim');
    });
  }
  const btns = [...app.querySelectorAll('.choice')];
  btns.forEach((b, k) => {
    if (k === p.answer) b.classList.add('correct');
    else if (k === i) b.classList.add('wrong');
    else b.classList.add('dim');
  });
  settle(ok, btn.getBoundingClientRect(), i === p.answer ? (p.rowName === 'square' ? '手数は正解、squareが違います' : '手順は正解、AUFが違います') : '不正解…');
}

// 判定後の共通処理(効果音・記録・XP・次の問題へ)
// EOLRb: 覚え中・覚えたのケースの、自動切替までの進み具合(解答画面に 1 行)
function lrbProgHtml(id, changed) {
  const g = S.eolrbProgress(id);
  const no = (eolrbCases().find((c) => c.id === id) || {}).no;
  if (!g) return quiz.cfg.lrbPromote ? `<div class="lprog"><span>No.${no} 未確認 ・ 正解すると「覚え中」になります</span></div>` : '';
  if (changed === 'done') return `<div class="lprog done">${ICON_MEM}<span>No.${no} を「覚えた」にしました</span></div>`;
  if (changed === 'started') return `<div class="lprog lrn">${ICON_LRN}<span>No.${no} を「覚え中」にしました</span></div>`;
  if (changed === 'learning') return `<div class="lprog lrn">${ICON_LRN}<span>No.${no} を「覚え中」に戻しました</span></div>`;
  if (g.state === 'learning') {
    if (!g.auto) return `<div class="lprog lrn">${ICON_LRN}<span>No.${no} 覚え中</span></div>`;
    const dots = Array.from({ length: g.n }, (_, i) => `<i class="${i < g.streak ? 'on' : ''}"></i>`).join('');
    const restDays = Math.max(0, g.needDays - g.days);
    return `<div class="lprog lrn">${ICON_LRN}<span>No.${no} 覚え中 ・ ${g.streak}/${g.n}回 連続正解${g.sec ? `(${g.sec}秒以内)` : ''}</span><span class="pdots">${dots}</span><span class="sub">正解した日 ${g.days}/${g.needDays}日${restDays ? `(あと${restDays}日)` : ''}</span></div>`;
  }
  if (!g.auto || !g.back) return `<div class="lprog done">${ICON_MEM}<span>No.${no} 覚えた</span></div>`;
  return `<div class="lprog done">${ICON_MEM}<span>No.${no} 覚えた</span>${g.wrong ? `<span class="sub">続けて不正解 ${g.wrong}/${g.back}回(あと${g.back - g.wrong}回で覚え中に戻ります)</span>` : ''}</div>`;
}
function settle(ok, rect, wrongMsg) {
  const p = quiz.current;
  const flash = document.createElement('div');
  flash.className = `flash ${ok ? 'ok' : 'ng'}`;
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), 500);

  if (ok) { quiz.correct++; quiz.combo++; quiz.maxCombo = Math.max(quiz.maxCombo, quiz.combo); FX.sfxCorrect(quiz.combo); } else { quiz.combo = 0; FX.sfxWrong(); }

  // 間違えた問題にはヒントを使う前の盤面を残す
  const stored = { ...(p.hintOf || p), colors: (p.hintOf || p).colors.join('') };
  const { gained, events, rating } = S.recordAnswer({
    drill: p.drill || quiz.drill, caseKey: p.caseKey, ok, mode: quiz.mode === 'test' ? 'test' : quiz.mode === 'review' ? 'review' : 'practice', combo: quiz.combo,
    problem: ok || quiz.mode === 'review' ? null : stored,
    timeMs: quiz.mode === 'review' ? 0 : performance.now() - quiz.shownT,
    sbCase: p.caseNo != null && p.square ? `${p.square}#${p.caseNo}` : null,
    // 学習の「このケースを練習」は同じケースの繰り返しなのでレートは動かさない
    // ヒントを使ったときは、正解ならヒントで減った手数、不正解なら元の手数でレートを計算する
    rateQ: quiz.cfg.caseNo != null || quiz.cfg.lrbCases ? null : rateQOf(ok || !p.hintOf ? p : p.hintOf),
  });
  if (rating) { quiz.rateDelta = (quiz.rateDelta || 0) + rating.delta; quiz.rateNow = rating.after; }
  quiz.lrbProg = '';
  // EOLRb: ケースごとの記録と、覚え中⇔覚えたの自動切替(ヒント・答えを見た回は不正解扱い)
  if (p.eolrb && p.lrbCaseId != null && quiz.mode !== 'review') {
    const ch = S.recordEolrbCase(p.lrbCaseId, ok && !p.hintOf, performance.now() - quiz.shownT, !!quiz.cfg.lrbPromote);
    quiz.lrbProg = lrbProgHtml(p.lrbCaseId, ch);
    if (ch) {
      const no = (eolrbCases().find((c) => c.id === p.lrbCaseId) || {}).no;
      toast(ch === 'done' ? `○ No.${no} を「覚えた」にしました` : ch === 'started' ? `△ No.${no} を「覚え中」にしました` : `△ No.${no} を「覚え中」に戻しました`);
    }
  }
  quiz.xp += gained;
  if (quiz.mode === 'review' && ok) S.removeMistake(quiz.mistakesIds[quiz.idx]);
  const r = rect;
  updateCombo(ok);
  // テスト中はタイムに影響しないよう、演出は完走後にまとめて出す
  if (quiz.mode === 'test') quiz.pending = [...(quiz.pending || []), ...events];
  else handleEvents(events);
  quiz.idx++;

  if (quiz.mode === 'test') {
    setTimeout(nextProblem, ok ? 220 : 650);
    return;
  }
  const fb = app.querySelector('#feedback');
  // SB は答えを覚えるのが目的なので、正解しても次へを押すまで答えを出しておく
  const anim = !!(p.sbSols || p.lseEo); // 答えの手順をアニメーションで見せる問題
  // CMLL後のEO は回す前/回した後を見比べるので、正解でも次へを押すまで進まない(ユーザー指定)
  const autoNext = ok && S.get().settings.autoNext && !anim && !p.eoAnswers;
  // 解答例の表まで 1 画面に収まるよう、キューブを小さくする
  fb.classList.toggle('sb', anim);
  // 手順入力ではボタンを隠すので、アニメーションが見えるよう少しだけ小さくする
  if (anim) app.querySelector('#scene').classList.add('anim-view');
  fb.innerHTML = `<div class="row between"><div><div class="res ${ok ? 'ok' : 'ng'}">${ok ? (quiz.combo >= 3 ? `正解!🔥×${quiz.combo}` : '正解!') : wrongMsg}${ok && p.inputPad && quiz.okVia ? `<span class="via">${quiz.okVia}</span>` : ''}</div>
    ${p.inputPad && quiz.seq.length ? seqSummary(p) : ''}
    ${quiz.lrbProg || ''}
    ${anim ? '' : `<div class="sub mono">${esc(p.explain)}</div>`}</div>
    ${autoNext || p.eoAnswers ? '' : '<button class="btn primary" id="next" style="width:auto;padding:12px 22px;margin:0">次へ<kbd class="kbd">Enter</kbd></button>'}</div>
    ${p.lseEo ? lseEoTable(p) : p.sbSols ? sbTable(p) : ''}
    ${anim ? '<div class="animhint">キューブをタップすると、途中なら最初の局面に戻して停止、最初の局面なら再生、右の余白で1手進む、左の余白で1手戻る</div>' : ''}
    ${p.eolrb && p.lrbCaseId != null ? '<div class="animhint">表の手順をタップすると、このケースの一覧で表示する手順になります(「選んだ手順だけ正解」のときは正解の手順にもなります)</div>' : ''}
    <details class="scr"><summary>この盤面の作り方(スクランブル)</summary><div class="mono">${esc(anim ? u2p(p.scramble) : p.scramble)}</div></details>`;
  if (autoNext) {
    setTimeout(() => { if (quiz && !modalQueue.length) nextProblem(); else if (quiz) afterModals(nextProblem); }, p.eoAnswers ? 1600 : p.solveCube ? 1500 : 800);
  } else if (p.eoAnswers) {
    // CMLL後のEO: 「回答する」ボタンをそのまま目立つ「次へ」ボタンに変える(同じ位置・同じ大きさ)
    const sub = app.querySelector('#eosubmit');
    // 不正解のときは見直せるよう、2 秒間は次へを押せない(ユーザー指定)
    sub.disabled = !ok;
    if (!ok) setTimeout(() => { if (quiz && quiz.current === p) sub.disabled = false; }, 2000);
    sub.textContent = '次へ ▶';
    sub.classList.add('next-hot');
    sub.onclick = nextProblem;
  } else {
    fb.querySelector('#next').onclick = nextProblem;
  }
  // SB・LSE EO: 表の最初の手順を自動で流す。表の手順をタップするとその手順に切り替える
  if (anim) {
    fb.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => { tr.onclick = () => { playAlg(tr.dataset.alg); if (p.eolrb && p.lrbCaseId != null) lrbPickFromQuiz(p, tr); }; });
    if (p.eolrb && p.lrbCaseId != null) {
      lrbMarkPicked(p);
      bindLrbMy(p, (tr) => { playAlg(tr.dataset.alg); lrbPickFromQuiz(p, tr); }, () => lrbMarkPicked(p));
    }
    playAlg((fb.querySelector('.soltab tr.best[data-alg]') || fb.querySelector('.soltab tr[data-alg]')).dataset.alg);
  }
}

// EOLRb の解答画面: 選んでいる手順の行に印。行をタップすると、このケースの一覧の表示手順(<M,U> の行なら正解の手順も)にする(ユーザー要望 2026-12-14)
// <M,U> の手順 = 最短 + 最短+1手。+1手の行(data-k p1)も選ぶときは mu として保存する
// 自分で追加した手順(data-k my)も <M,U> と同じ扱いで選べる(一覧の表示・『選んだ手順だけ』の正解、ユーザー要望 2026-12-26)
const lrbMuList = (p) => [...p.lseSols, ...(p.p1 ? p.p1.sols : []), ...lrbMyAlgs(p)];
const lrbKind = (tr) => (!tr.dataset.k || tr.dataset.k === 'p1' || tr.dataset.k === 'my' ? 'mu' : tr.dataset.k);
function lrbRepList(rep, k) { return k === 'mu' ? lrbMuList(rep) : (rep[k] ? rep[k].sols : []); }
function lrbMarkPicked(p) {
  const key = lrbPickKey(p.lrbCaseId, p.lrbCenter), pick = S.eolrbPick()[key] || {};
  const rep = eolrbCaseProblem(p.lrbCaseId, p.lrbCenter);
  const shown = lrbMode(rep, key);
  const bodyOf = (k) => { const list = lrbRepList(rep, k), b = pick[k] != null ? lrbBody(pick[k]) : null; return lrbBody(list.find((x) => lrbBody(x) === b) || list[0] || ''); };
  const bodies = {};
  app.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => {
    const k = lrbKind(tr);
    bodies[k] ??= bodyOf(k);
    const on = lrbBody(tr.dataset.alg) === bodies[k];
    tr.classList.toggle('picked', on);
    const tags = on ? [k === shown ? '一覧' : '', k === shown && S.get().settings.lrbStrict ? '正解' : ''].filter(Boolean) : [];
    let tag = tr.querySelector('.ptag');
    if (!tag) { tag = document.createElement('span'); tag.className = 'ptag'; tr.querySelector('.alg').appendChild(tag); }
    tag.textContent = on ? `✓ 選択中${tags.length ? `(${tags.join('・')})` : ''}` : '';
  });
}
function lrbPickFromQuiz(p, tr) {
  const k = lrbKind(tr);
  const rep = eolrbCaseProblem(p.lrbCaseId, p.lrbCenter);
  const repAlg = lrbRepList(rep, k).find((a) => lrbBody(a) === lrbBody(tr.dataset.alg));
  if (!repAlg) return;
  S.setEolrbPick(lrbPickKey(p.lrbCaseId, p.lrbCenter), k, repAlg);
  lrbMarkPicked(p);
}

// 解答手順のアニメーション(player.js)。キューブ本体のタップで停止/再生(どちらも最初の盤面から)、左右の余白で 1 手ずつ
let player = null;
function stopAnim() {
  if (player) player.stop();
  player = null;
  if (quiz && quiz.view) quiz.view.onTap = null;
  const l = app.querySelector('#animlabel');
  if (l) l.hidden = true;
}

function playAlg(alg) {
  if (!quiz) return;
  stopAnim();
  const p = quiz.current;
  app.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => tr.classList.toggle('playing', tr.dataset.alg === alg));
  const label = app.querySelector('#animlabel');
  label.hidden = false;
  // ヒントを使った問題は、ヒントを使う前の盤面からヒントの手も含めて再生する
  const o = p.hintOf && p.hints ? p.hintOf : p;
  const pl = new Player(quiz.view, { label }).load(o.colors, o.highlight, o === p ? alg : [...p.hints, alg].join(' '));
  player = pl;
  quiz.view.onTap = (side) => pl.tap(side);
  pl.start();
}

// LSE EO / EOLR を入力した手順で揃えたか
const lseSolves = (p, moves) => (p.eolrb ? solvesEolrb : p.eolr ? solvesEolr : solvesEo)(p.colors, moves);
// EOLRb は r・R・F などの手も入力できる(自分の手順に合わせてボタンが増える)。その手の後は LSE 以外も元どおりかを見る
const lrbDone = (p, moves) => lseSolves(p, moves) || !!(p.eolrb && solvesEolrbAny(p.colors, moves));

// ===== EOLRb: 自分の手順(ユーザー要望 2026-12-26) =====
// 解答画面・学習の詳細で、キーボードで手順を打つと揃うかを判定し、表に追加できる。保存は手順の本体(最初の AUF を除く)だけ、
// 表示するときに、その盤面で揃う AUF を先頭に付ける。練習では、その手順に使う手のボタンを出す
const AUF_PRE = [[], ['U'], ['U2'], ["U'"]], AUF_SHOW = ['', '(U)', '(U2)', "(U')"];
function lrbWithAuf(colors, body) {
  const ms = body.split(' ');
  for (let k = 0; k < 4; k++) if (solvesEolrbAny(colors, [...AUF_PRE[k], ...ms])) return [AUF_SHOW[k], body].filter(Boolean).join(' ');
  return null;
}
const lrbMyBodies = (p) => (p && p.eolrb && p.lrbCaseId != null ? S.eolrbMy()[lrbPickKey(p.lrbCaseId, p.lrbCenter)] || [] : []);
const lrbMyPairs = (p) => lrbMyBodies(p).map((body) => ({ body, alg: lrbWithAuf(p.colors, body) })).filter((x) => x.alg);
const lrbMyAlgs = (p) => lrbMyPairs(p).map((x) => x.alg);
// 使っている手の種類
function lrbMoveKind(ms) {
  const f = [...new Set(ms.map((m) => m[0]))], only = (set) => f.every((x) => set.includes(x));
  return only('UM') ? '<M,U> だけ' : only('UMRr') ? 'r・R 込み' : only('UMRrF') ? 'F 込み' : only('UMRrFf') ? 'f 込み' : `${f.filter((x) => !'UM'.includes(x)).join(' ')} を使う`;
}
// 練習のボタン: いつもの U' U M' M に、自分の手順で使う手を足す(『選んだ手順だけ』なら選んだ手順の手だけ)
// 解答の表にある手順すべて(最短・最短+1手・r・R / F 込み / f 込み・自分の手順)
const lrbTableAlgs = (p) => [...p.lseSols, ...(p.p1 ? p.p1.sols : []), ...LRB_ALTS.flatMap(([k]) => (p[k] ? p[k].sols : [])), ...lrbMyAlgs(p)];
const EXTRA_ORDER = ['R', 'r', 'F', 'f', 'L', 'l', 'D', 'd', 'B', 'b', 'S', 'E', 'u'];
function padMovesOf(p) {
  if (!p.eolrb || p.lrbCaseId == null) return p.padMoves;
  // 「未確認のケースを練習」は表のどの手順でも正解なので、表の手順で使う手のボタンを全部出す
  const src = quiz && quiz.cfg.lrbPromote ? lrbTableAlgs(p) : lrbStrictOn(p) ? [lrbChosen(p.lrbCaseId, p.lrbCenter).alg] : lrbMyAlgs(p);
  const used = new Set();
  for (const a of src) for (const m of parseAlg(a)) used.add(m[0]);
  return [...p.padMoves, ...EXTRA_ORDER.filter((f) => used.has(f)).flatMap((f) => [f, `${f}'`])];
}
// 入力した手順の判定
function lrbJudgeInput(p, text) {
  const t = text.trim();
  if (!t) return { html: '手順を入力すると、このケースが揃うかを判定します(最初の AUF は自動で付けます)' };
  let ms;
  try { ms = parseAlg(t); } catch (e) { return { err: true, html: esc(e.message) }; }
  if (ms.some((m) => 'xyz'.includes(m[0]))) return { err: true, html: '持ち替え(x y z)は使えません' };
  const body = lrbBody(ms);
  if (!body) return { err: true, html: 'AUF だけの手順です' };
  if (!lrbWithAuf(p.colors, body)) {
    const why = [0, 1, 2, 3].map((k) => judgeEolrbAlg(p.colors, [...AUF_PRE[k], ...body.split(' ')]).reason);
    return { err: true, html: `✗ 揃いません(${why.includes('eolrb') ? 'EOLRb の形になっていません' : 'FB・SB か U 面のコーナーが崩れます'})` };
  }
  const bms = body.split(' '), q = qtmLen(bms), d = q - p.optQ;
  const info = `QSTM ${q}手(&lt;M,U&gt; の最短 ${p.optQ}手${d > 0 ? `より${d}手多い` : d < 0 ? `より${-d}手短い` : 'と同じ'})・ ${esc(lrbMoveKind(bms))}`;
  if (lrbMyBodies(p).includes(body)) return { ok: true, dup: true, body, html: `✓ 揃います ・ ${info}<br>もう自分の手順に入っています` };
  const inTable = [...p.lseSols, ...(p.p1 ? p.p1.sols : []), ...['rr', 'rf', 'rw'].flatMap((k) => (p[k] ? p[k].sols : []))].some((a) => lrbBody(a) === body);
  if (inTable) return { ok: true, dup: true, body, html: `✓ 揃います ・ ${info}<br>表にある手順です(表の行をタップすると選べます)` };
  return { ok: true, body, html: `✓ 揃います ・ ${info}` };
}
function lrbMyHtml(p) {
  if (!p.eolrb || p.lrbCaseId == null) return '';
  const pairs = lrbMyPairs(p);
  const tbl = pairs.length ? `<table class="soltab">${pairs.map(({ body, alg }, i) => `<tr class="my" data-k="my" data-alg="${esc(alg)}">${i ? '' : `<th rowspan="${pairs.length}" class="sq">自分</th>`}
      <td class="n">✎${qtmLen(body.split(' '))}手</td><td class="alg">${esc(u2p(alg))}</td><td class="del"><button class="mydel" type="button" data-body="${esc(body)}" title="削除">✕</button></td></tr>`).join('')}</table>` : '';
  // 自分の手順はセンター(U面/D面)ごと(手順の選択と同じ)
  return `<div id="lrbmy"><div class="soltitle">自分の手順(センター${p.lrbCenter === 'd' ? 'D' : 'U'}面のとき)${pairs.length ? ` ${pairs.length}個` : ''}</div>${tbl}
    <div class="myadd"><input id="myalg" class="mono" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="例: M' U M U2 r R'" aria-label="自分の手順"><button class="btn primary" id="myaddbtn" type="button" disabled>表に追加<kbd class="kbd">Enter</kbd></button></div>
    <div class="myjudge sub" id="myjudge"></div><div class="sub kbdnote">キーボード: A で入力欄へ、Enter で追加、Esc で入力欄から出る</div></div>`;
}
// onRow: 表の行を押したとき(その画面の処理)。after: 追加・削除の後
function bindLrbMy(p, onRow, after) {
  const box = app.querySelector('#lrbmy');
  if (!box) return;
  const key = lrbPickKey(p.lrbCaseId, p.lrbCenter);
  const inp = box.querySelector('#myalg'), btn = box.querySelector('#myaddbtn'), out = box.querySelector('#myjudge');
  let cur = null;
  const check = () => {
    const r = lrbJudgeInput(p, inp.value);
    cur = r.ok && !r.dup ? r : null;
    btn.disabled = !cur;
    out.innerHTML = r.html;
    out.classList.toggle('ok', !!r.ok);
    out.classList.toggle('ng', !!r.err);
  };
  const refresh = (text = '') => {
    box.outerHTML = lrbMyHtml(p);
    bindLrbMy(p, onRow, after);
    const nb = app.querySelector('#lrbmy');
    if (text) { nb.querySelector('#myalg').value = text; }
    if (after) after();
    return nb;
  };
  inp.oninput = check;
  inp.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); btn.click(); } else if (e.key === 'Escape') { e.preventDefault(); inp.blur(); }
  };
  btn.onclick = () => {
    if (!cur) return;
    S.addEolrbMy(key, cur.body);
    const body = cur.body, typing = document.activeElement === inp;
    const nb = refresh();
    if (typing) nb.querySelector('#myalg').focus(); // キーボードで追加したら、続けて入力できるよう入力欄に残る
    // 追加した手順をそのまま選んで再生する
    const tr = [...nb.querySelectorAll('tr[data-alg]')].find((x) => lrbBody(x.dataset.alg) === body);
    if (tr) onRow(tr);
    toast('自分の手順に追加して、選択中にしました');
  };
  box.querySelectorAll('.mydel').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); S.removeEolrbMy(key, b.dataset.body); refresh(inp.value); app.querySelector('#myalg').dispatchEvent(new Event('input')); };
  });
  box.querySelectorAll('tr[data-alg]').forEach((tr) => { tr.onclick = () => onRow(tr); });
  check();
}

// LSE EO の解答例: QSTM で最短の手順
function lseEoTable(p) {
  const rows = p.lseSols.map((alg, i) => `<tr class="best" data-k="mu" data-alg="${esc(alg)}">${i ? '' : `<th rowspan="${p.lseSols.length}" class="sq">${p.eolrb ? 'EOLRb' : p.eolr ? 'EOLR' : 'EO'}</th>`}
      <td class="n">★${p.optQ}手</td><td class="alg">${esc(u2p(alg))}</td></tr>`).join('');
  // EOLRb: r・R も使うともっと短く揃う局面は、その手順を下に追加で出す(ユーザー要望 2026-12-10)
  const rr = p.rr ? `<div class="soltitle">r・R も使うと${p.optQ - p.rr.q}手短くなります(SB とコーナーも元どおり、最後の AUF はなくてよい)</div><table class="soltab">${p.rr.sols.map((alg, i) => `<tr class="rr" data-k="rr" data-alg="${esc(alg)}">${i ? '' : `<th rowspan="${p.rr.sols.length}" class="sq">r・R</th>`}
      <td class="n">◆${p.rr.q}手</td><td class="alg">${esc(u2p(alg))}</td></tr>`).join('')}</table>` : '';
  // r・R に加えて F も使うと、もっと短く揃う局面(ユーザー要望 2026-12-11)。FB も元どおりになる
  const rf = p.rf ? `<div class="soltitle">F も使うと${p.optQ - p.rf.q}手短くなります(FB・SB・コーナーも元どおり、最後の AUF はなくてよい)</div><table class="soltab">${p.rf.sols.map((alg, i) => `<tr class="rf" data-k="rf" data-alg="${esc(alg)}">${i ? '' : `<th rowspan="${p.rf.sols.length}" class="sq">F 込み</th>`}
      <td class="n">◆${p.rf.q}手</td><td class="alg">${esc(u2p(alg))}</td></tr>`).join('')}</table>` : '';
  // r・R・f を使うと r・R・F よりも短い局面(ユーザー指定の 36 ケース、2026-12-11)。f は S 列も動かすので DL とセンターも元どおりになる
  const rw = p.rw ? `<div class="soltitle">f も使うと${p.optQ - p.rw.q}手短くなります(FB・SB・コーナー・センターも元どおり、最後の AUF はなくてよい)</div><table class="soltab">${p.rw.sols.map((alg, i) => `<tr class="rw" data-k="rw" data-alg="${esc(alg)}">${i ? '' : `<th rowspan="${p.rw.sols.length}" class="sq">f 込み</th>`}
      <td class="n">◆${p.rw.q}手</td><td class="alg">${esc(u2p(alg))}</td></tr>`).join('')}</table>` : '';
  return `<div class="soltitle">QSTM(90°ごとに1手、180°は2手${p.eolrb ? '。最初の AUF (U) は数えない' : ''})</div><table class="soltab">${rows}</table>${lrbP1Html(p)}${rr}${rf}${rw}${lrbMyHtml(p)}`;
}
// EOLRb: 最短より 1 手多い <M,U> の手順。最初は隠しておき、ボタンで出す(ユーザー要望 2026-12-25)。開いた状態はアプリを閉じるまで続く
let lrbP1Open = false;
// +1手が無いケースはボタンも出さない。+1手の行も <M,U> の手順として選べる(一覧の表示・『選んだ手順だけ』の正解、ユーザー指定 2026-12-25)
function lrbP1Html(p) {
  const r = p.eolrb && p.p1;
  if (!r) return '';
  // 選んでいる手順が +1手なら、最初から開いておく
  const picked = p.lrbCaseId != null && r.sols.includes((S.eolrbPick()[lrbPickKey(p.lrbCaseId, p.lrbCenter)] || {}).mu);
  if (picked) lrbP1Open = true;
  const tbl = `<table class="soltab">${r.sols.map((alg, i) => `<tr class="p1" data-k="p1" data-alg="${esc(alg)}">${i ? '' : `<th rowspan="${r.sols.length}" class="sq">+1手</th>`}
      <td class="n">${r.q}手</td><td class="alg">${esc(u2p(alg))}</td></tr>`).join('')}</table>`;
  const lbl = (on) => (on ? '▲ 最短+1手を隠す' : '▼ 最短+1手の手順を見る');
  return `<button class="chip dchip p1btn ${lrbP1Open ? 'on' : ''}" type="button"><span class="p1lbl">${lbl(lrbP1Open)}</span>(${r.sols.length}個)</button><div class="p1box" ${lrbP1Open ? '' : 'hidden'}><div class="soltitle">最短より 1 手多い手順(&lt;M,U&gt;、QSTM ${r.q}手。U U' のような打ち消し合う手や、途中で一度揃うものは除く)</div>${tbl}</div>`;
}
app.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('.p1btn');
  if (!b) return;
  lrbP1Open = !lrbP1Open;
  app.querySelectorAll('.p1btn').forEach((x) => {
    x.classList.toggle('on', lrbP1Open);
    x.querySelector('.p1lbl').textContent = lrbP1Open ? '▲ 最短+1手を隠す' : '▼ 最短+1手の手順を見る';
    x.nextElementSibling.hidden = !lrbP1Open;
  });
});

// SB の解答例: square ごとに短い順。最短の行を強調する
function sbTable(p) {
  const htm = (alg) => alg.split(' ').length;
  const qtm = (alg) => alg.split(' ').reduce((a, m) => a + (m.endsWith('2') ? 2 : 1), 0);
  const table = (sols, count) => {
    const best = Math.min(...Object.values(sols).map((l) => count(l[0])));
    const rows = Object.entries(sols).map(([k, list]) => list.map((alg, i) => {
      const n = count(alg);
      return `<tr class="${n === best ? 'best' : ''}" data-alg="${esc(alg)}">${i ? '' : `<th rowspan="${list.length}" class="sq">${k === 'front' ? 'Front' : 'Back'}</th>`}
      <td class="n">${n === best ? '★' : ''}${n}手</td>
      <td class="alg">${esc(u2p(alg))}</td></tr>`;
    }).join('')).join('');
    return `<table class="soltab">${rows}</table>`;
  };
  return `${p.qtmSols ? `<div class="soltitle">QSTM(90°ごとに1手、中層も含む)</div>${table(p.qtmSols, qtm)}` : ''}
    <div class="soltitle">STM(中層・180°も1手)</div>${table(p.sbSols, htm)}`;
}

// 入力中の手順。同じ層が続いたら R R → R2 のようにまとめて手数を数える
function showSeq() {
  const el = app.querySelector('#seq');
  if (!el) return;
  const merged = mergeMoves(quiz.seq);
  const h = quiz.current.hints;
  el.innerHTML = (h ? `<span class="sub hintmv">💡${esc(u2p(h.join(' ')))} の後:</span> ` : '') + (quiz.seq.length
    ? `<span class="mono">${esc(u2p(merged.join(' ')) || '(打ち消し合って0手)')}</span><b>QSTM ${quiz.current.lseEo ? lseQ(quiz.current, merged) : qtmLen(merged)}${quiz.current.lseEo ? '' : ` / STM ${merged.length}`}</b>`
    : '<span class="sub">ボタンを押して手順を入力</span>');
}

// SB 手順入力のヒント(テスト以外)。押すと最短手順の最初の 1 手を回し、その盤面を新しい問題にする。
// ヒントで回した手は取り消せない。入力途中の手はヒントの前に消す
const canHint = (p) => !!(p.sbSols && p.inputPad && quiz.mode !== 'test');
function useHint() {
  const p = quiz.current;
  const next = sbHintNext(p);
  if (!next) { toast('最後の1手は自分で入力してください'); return; }
  const m = next.hints[next.hints.length - 1];
  quiz.current = next;
  quiz.seq = [];
  FX.sfxTick();
  showSeq();
  app.querySelector('#prompt').textContent = promptText(next);
  // 入力途中の手は消して元の盤面に戻し、そこからヒントの手を回す
  const view = quiz.view;
  view.cancelMove();
  view.setColors(p.colors, p.highlight || null);
  view.beginMove(m);
  view.tween(1, m.includes('2') ? 420 : 300).then((ok) => {
    if (!ok) return;
    view.endMove();
    view.setColors(next.colors, next.highlight || null);
  });
  // 次の 1 手で揃うところまで来たら、それ以上はヒントを出さない
  if (next.optLen <= 1) app.querySelector('#padhint').disabled = true;
}

// 判定後はボタンを隠して、解答例の表まで 1 画面に収める
function hidePad() {
  app.querySelectorAll('.pad, .padrow').forEach((el) => { el.hidden = true; });
}

// LSE 系の手数(QSTM)。EOLRb は最初の AUF(先頭の U 系)を数えない(ユーザー指定 2026-12-12)
const lseQ = (p, merged) => qtmLen(p.eolrb && merged.length && merged[0][0] === 'U' ? merged.slice(1) : merged);

// 入力した手順の手数を STM と QSTM で並べ、最短だった方に印を付ける
function seqSummary(p) {
  const merged = mergeMoves(quiz.seq);
  if (p.lseEo) {
    const q = lseQ(p, merged), auf = p.eolrb && merged.length && merged[0][0] === 'U';
    const ok = lrbDone(p, quiz.seq) && q <= p.optQ;
    return `<div class="sub seqsum">入力: <span class="mono">${esc(u2p((auf ? [`(${merged[0]})`, ...merged.slice(1)] : merged).join(' ')))}</span><br>
    <span class="${ok ? 'hit' : ''}">QSTM ${q}手${auf ? '(最初の AUF は数えない)' : ''}(最短${p.optQ}手)${ok ? ' ✓' : ''}</span></div>`;
  }
  const solved = solvesSquare(p.colors, p.square, quiz.seq);
  const item = (name, n, opt) => `<span class="${solved && n <= opt ? 'hit' : ''}">${name} ${n}手(最短${opt}手)${solved && n <= opt ? ' ✓' : ''}</span>`;
  return `<div class="sub seqsum">${p.hints ? `ヒント${p.hints.length}回: <span class="mono">${esc(u2p(p.hints.join(' ')))}</span>(元の最短 QSTM ${p.hintOf.qOptLen}手 / STM ${p.hintOf.optLen}手)<br>` : ''}入力: <span class="mono">${esc(u2p(merged.join(' ')))}</span><br>
    ${item('QSTM', qtmLen(merged), p.qOptLen ?? '-')} ・ ${item('STM', merged.length, p.optLen)}</div>`;
}

// 入力中の手順をキューブにそのまま反映する。before の盤面から手 m を短く回して今の盤面にする
function seqCube(before, m) {
  const p = quiz.current, view = quiz.view;
  const now = (seq) => [applyAlg(p.colors, seq), p.highlight ? applyAlg(p.highlight.split(''), seq).join('') : null];
  const [cs, hs] = now(quiz.seq);
  view.cancelMove();
  if (!m) { view.setColors(cs, hs); return; }
  view.setColors(...now(before));
  view.beginMove(m);
  view.tween(1, m.includes('2') ? 260 : 180).then((ok) => {
    if (!ok) return;
    view.endMove();
    view.setColors(cs, hs);
  });
}

// ===== CMLL をキューブで揃える(パソコンのキーボード操作) =====
function solvePanel() {
  const row = (ms) => `<div class="skeys">${ms.map((m) => `<span><b>${esc(m)}</b><kbd class="kbd">${esc(solveKeysOf(m))}</kbd></span>`).join('')}</div>`;
  return `<div class="solvebox">
    <div class="solvestat"><div><div class="sub">手数</div><b id="solven">0</b></div><div><div class="sub">タイム</div><b id="solvet">0.00</b></div></div>
    <div class="seq" id="solveseq"></div>
    <div class="padrow"><button class="padbtn sm" id="solvereset">↺ 最初の盤面に戻す<kbd class="kbd">BS</kbd></button><button class="padbtn sm" id="solvereveal">答えを見る<kbd class="kbd">Tab</kbd><small>不正解</small></button></div>
    <details class="keyguide" open><summary>キー割り当て(csTimer と同じ)</summary>${SOLVE_GUIDE.map(row).join('')}</details>
  </div>`;
}

function showSolve() {
  const sv = quiz && quiz.solve;
  if (!sv) return;
  const n = app.querySelector('#solven');
  if (n) n.textContent = sv.moves.length;
  const seq = app.querySelector('#solveseq');
  if (seq) seq.innerHTML = sv.moves.length ? `<span class="mono">${esc(sv.moves.join(' '))}</span>` : '<span class="sub">キーを押すとキューブが回ります</span>';
}

// 解いている間のタイム表示(問題を出してからの時間)
function tickSolve() {
  const sv = quiz && quiz.solve;
  if (!sv || quiz.answered || sv.ticking) return;
  sv.ticking = true;
  const step = () => {
    if (!quiz || quiz.solve !== sv || quiz.answered) { sv.ticking = false; return; }
    const el = app.querySelector('#solvet');
    if (el) el.textContent = ((performance.now() - quiz.shownT) / 1000).toFixed(2);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// キューブを 1 手回す。前の手のアニメーションが残っていたら打ち切って次の手を回す
function solveMove(m) {
  const sv = quiz.solve;
  const before = sv.colors;
  sv.colors = applyAlg(before, [m]);
  sv.moves.push(m);
  if (sv.firstT == null) sv.firstT = performance.now();
  const view = quiz.view;
  view.cancelMove();
  view.setColors(before, null);
  view.beginMove(m);
  const after = sv.colors;
  view.tween(1, m.includes('2') ? 160 : 110).then((ok) => {
    if (!ok) return;
    view.endMove();
    view.setColors(after, null);
  });
  showSolve();
  tickSolve();
  if (cmllDone(sv.colors)) {
    const p = quiz.current;
    const now = performance.now();
    const total = now - quiz.shownT, exec = now - sv.firstT;
    p.explain = `${p.explain}\n${sv.moves.length}手(手順は${parseAlg(p.alg).length}手) ・ ${fmtTime(total)}(観察 ${fmtTime(total - exec)} + 実行 ${fmtTime(exec)})${sv.resets ? ` ・ やり直し${sv.resets}回` : ''}`;
    quiz.answered = true;
    app.querySelector('#solveseq').classList.add('correct');
    app.querySelector('#solvet').textContent = (total / 1000).toFixed(2);
    hideSolveBtns();
    settle(true, app.querySelector('#solveseq').getBoundingClientRect());
  }
}

function hideSolveBtns() {
  app.querySelectorAll('.solvebox .padrow').forEach((el) => { el.hidden = true; });
}

// 最初の盤面に戻す(タイムはそのまま進む)
function solveReset() {
  const sv = quiz && quiz.solve;
  if (!sv || quiz.answered) return;
  if (sv.moves.length) sv.resets++;
  sv.colors = quiz.current.colors;
  sv.moves = [];
  quiz.view.cancelMove();
  quiz.view.setColors(sv.colors, null);
  FX.sfxTick();
  showSolve();
}

// 答えを見る: 不正解として記録し、手順表の手順を最初の盤面から再生する
function solveReveal() {
  const sv = quiz && quiz.solve;
  if (!sv || quiz.answered) return;
  quiz.answered = true;
  const p = quiz.current;
  app.querySelector('#solveseq').classList.add('wrong');
  hideSolveBtns();
  quiz.view.cancelMove();
  settle(false, app.querySelector('#solvereveal').getBoundingClientRect(), '答え');
  if (quiz && quiz.current === p && quiz.mode !== 'test') playAlg(p.revealAlg);
}

// EOLRb: 手順の「本体」= 最初の AUF(U の手)を除き、同じ層の続きをまとめた形(U2 と U2' は同じ)。選んだ手順との比較に使う
function lrbBody(moves) {
  const toks = (Array.isArray(moves) ? moves : String(moves).replace(/[()]/g, ' ').trim().split(/\s+/)).filter(Boolean);
  const turns = (m) => (m.includes('2') ? 2 : m.endsWith("'") ? 3 : 1);
  // 同じ層が続いたらまとめ、打ち消し合ったら消して前の手とまたまとめる(U U' や M M' をはさんだ入力も同じ手順として扱う)
  const st = [];
  for (const m of toks) {
    const top = st[st.length - 1];
    if (top && top[0] === m[0]) { top[1] = (top[1] + turns(m)) % 4; if (!top[1]) st.pop(); } else st.push([m[0], turns(m)]);
  }
  while (st.length && st[0][0] === 'U') st.shift(); // 最初の AUF は問わない
  return st.map(([f, t]) => f + ['', '', '2', "'"][t]).join(' ');
}
// このケース(とセンター)で選んでいる <M,U> の手順(なければ表の先頭)
function lrbChosen(id, center) {
  const rep = eolrbCaseProblem(id, center);
  // 一覧に表示している手順 = 正解の手順。r・R / F 込み / f 込み の行を選んでいればその手順(ユーザー要望 2026-12-26)
  return { rep, alg: lrbAltAlg(rep, lrbPickKey(id, center)) };
}
// 「未確認のケースを練習」では『選んだ手順だけ』を使わない(どの手順でも揃えば正解、ユーザー要望 2026-12-27)
const lrbStrictOn = (p) => !!(S.get().settings.lrbStrict && p.eolrb && p.lrbCaseId != null && !(quiz && quiz.cfg.lrbPromote));

// SB 手順入力: 入力した手順で square が揃えば正解
function answerSeq(btn) {
  if (!quiz || quiz.answered) return;
  const p = quiz.current;
  if (!quiz.seq.length) { toast('手順を入力してください'); return; }
  quiz.answered = true;
  if (p.lseEo) {
    // LSE EO は QSTM で最短なら正解
    const done = lrbDone(p, quiz.seq);
    const shortest = done && lseQ(p, mergeMoves(quiz.seq)) <= p.optQ;
    // 自分で追加した手順と同じなら、最短でなくても正解(ユーザー要望 2026-12-26)
    const mine = done && lrbMyBodies(p).includes(lrbBody(quiz.seq));
    // 「選んだ手順だけ正解」: 最短でも、このケースで選んでいる手順と違えば不正解(ユーザー要望 2026-12-14)
    // 選んだ手順が最短+1手なら、その手順で揃えれば正解(ユーザー指定 2026-12-25)
    const ch = lrbStrictOn(p) ? lrbChosen(p.lrbCaseId, p.lrbCenter) : null, chosen = ch ? ch.alg : null;
    const chosenP1 = !!(ch && ch.rep.p1 && ch.rep.p1.sols.includes(chosen));
    const same = chosen != null && done && lrbBody(quiz.seq) === lrbBody(chosen);
    const chosenMy = !!(ch && lrbMyBodies(ch.rep).includes(lrbBody(chosen)));
    const chosenAlt = !!(ch && !lrbMuList(ch.rep).includes(chosen));
    const other = chosen != null && done && !same && (shortest || chosenP1 || chosenMy || chosenAlt || mine);
    // 「未確認のケースを練習」では、表の手順なら選んでいなくても正解(表にない手順は不正解、ユーザー指定 2026-12-27)
    const free = !!quiz.cfg.lrbPromote;
    const inTable = free && done && lrbTableAlgs(p).some((a) => lrbBody(a) === lrbBody(quiz.seq));
    const ok = free ? shortest || inTable : chosen != null ? same : shortest || mine;
    quiz.okVia = ok && (chosenMy || (!shortest && mine)) ? '自分の手順' : ok && free && !shortest ? '表の手順' : '';
    app.querySelector('#seq').classList.add(ok ? 'correct' : 'wrong');
    hidePad();
    settle(ok, btn.getBoundingClientRect(), other ? `${shortest ? '最短ですが、' : ''}選んだ手順(${u2p(lrbBody(chosen))})と違います` : done && free ? '揃いましたが表にない手順です' : done ? '揃いましたが最短ではありません' : p.eolrb ? 'EOLRbが揃っていません' : p.eolr ? 'EOLRが揃っていません' : 'EOとセンターが揃っていません');
    return;
  }
  // STM・QSTM のどちらかで最短なら正解。揃っていても両方で手数が多ければ不正解
  const solved = solvesSquare(p.colors, p.square, quiz.seq);
  const merged = mergeMoves(quiz.seq);
  const stmOk = solved && merged.length <= p.optLen;
  const qOk = solved && qtmLen(merged) <= (p.qOptLen ?? Infinity);
  const ok = stmOk || qOk;
  quiz.okVia = stmOk && qOk ? 'STM・QSTMの両方で最短' : stmOk ? 'STMで最短' : qOk ? 'QSTMで最短' : '';
  app.querySelector('#seq').classList.add(ok ? 'correct' : 'wrong');
  hidePad();
  settle(ok, btn.getBoundingClientRect(), solved ? '揃いましたが最短ではありません' : 'squareが揃いません');
}

// 答えを見る: 正解を表示して不正解として記録する
function reveal() {
  if (!quiz || quiz.answered) return;
  quiz.answered = true;
  const p = quiz.current;
  app.querySelectorAll('.picked').forEach((x) => x.classList.remove('picked'));
  app.querySelectorAll('.choice').forEach((b, k) => b.classList.add(k === p.answer ? 'correct' : 'dim'));
  app.querySelectorAll('.aufbtn').forEach((x) => x.classList.add((p.aufAnswers || []).includes(x.dataset.auf) ? 'correct' : 'dim'));
  hidePad();
  settle(false, app.querySelector('#reveal').getBoundingClientRect(), '答え');
}

// 2 つのキューブの視点を連動させる(どちらをドラッグしても両方回る)
function linkViews(a, b) {
  for (const [x, y] of [[a, b], [b, a]]) {
    const orig = x.apply.bind(x);
    x.apply = () => {
      orig();
      if (y.pitch === x.pitch && y.yaw === x.yaw) return;
      y.cube.style.transition = x.cube.style.transition;
      y.pitch = x.pitch;
      y.yaw = x.yaw;
      y.apply();
    };
  }
}

// 出題ごとにシーンを戻す。CMLL後のEO は裏面表示なし、判定後の 2 つ並びも隠す
function sceneEl0(p) {
  const sceneEl = app.querySelector('#scene');
  const eo = !!p.eoAnswers;
  sceneEl.hidden = false;
  sceneEl.classList.toggle('noback', eo);
  quiz.view.showBack(!eo && S.get().settings.showBack !== false);
  const pair = app.querySelector('#eopair');
  if (pair) pair.hidden = true;
}

// CMLL→EO: 選んだエッジの集合が過不足なく一致したら正解
function answerEo() {
  if (!quiz || quiz.answered) return;
  const p = quiz.current;
  if (p.edgeAns) { answerEdge(); return; }
  const withAuf = !!p.aufAnswers;
  if (withAuf && quiz.selAuf === null) { toast('先にAUFを選んでください'); return; }
  if (p.faceAns && !quiz.selFace) { toast('面を選んでください'); return; }
  quiz.answered = true;
  const auf = withAuf ? quiz.selAuf : '';
  // AUF が正しければその AUF で回した後、違えば正解の AUF の結果で答え合わせする
  // CMLL後のAUF(AUF は選ばない): 正解の AUF のどれかで回した結果の面と一致すれば正解
  const byFace = p.faceAns && !withAuf;
  const entry = byFace ? p.eoAnswers.find((e) => e.face === quiz.selFace) : p.eoAnswers.find((e) => e.auf === auf);
  const shown = entry || p.eoAnswers[0];
  const sel = new Set(quiz.selEdges);
  const bad = new Set(shown.bad || []);
  const edgesOk = byFace ? !!entry : p.faceAns ? quiz.selFace === shown.face : sel.size === bad.size && [...sel].every((x) => bad.has(x));
  const ok = !!entry && edgesOk;
  if (withAuf) {
    app.querySelectorAll('.aufbtn').forEach((x) => {
      x.classList.remove('picked');
      const a = x.dataset.auf;
      if (p.aufAnswers.includes(a)) x.classList.add('correct');
      else if (a === auf) x.classList.add('wrong');
      else x.classList.add('dim');
    });
  }
  app.querySelectorAll('.facecell').forEach((c) => {
    const f = c.dataset.face;
    c.classList.remove('sel');
    if (f === shown.face) c.classList.add(f === quiz.selFace ? 'hit' : 'miss');
    else if (f === quiz.selFace) c.classList.add('extra');
  });
  app.querySelectorAll('.eocell').forEach((c) => {
    const pos = c.dataset.pos;
    c.classList.remove('sel');
    if (bad.has(pos) && sel.has(pos)) c.classList.add('hit');
    else if (bad.has(pos)) c.classList.add('miss');
    else if (sel.has(pos)) c.classList.add('extra');
  });
  // 回す前(左)と回した後(右)を並べて 3D で見せて確かめられるようにする
  quiz.eoBefore.setColors(p.colors);
  quiz.eoAfter.setColors(shown.after.split('').map(Number));
  applyEmph();
  // ボタンの位置が動かないよう、2 つ並びの高さは出題中のキューブの高さに合わせる
  const sceneEl = app.querySelector('#scene');
  const pair = app.querySelector('#eopair');
  pair.style.height = `${sceneEl.offsetHeight}px`;
  sceneEl.hidden = true;
  pair.hidden = false;
  quiz.eoBefore.setView(-40, -25);
  const label = app.querySelector('#eoafterlabel');
  if (label) label.textContent = withAuf || (byFace && shown.auf) ? `${shown.auf || 'AUFなし'} → 回した後` : '回した後';
  const submit = app.querySelector('#eosubmit');
  submit.disabled = true;
  const missed = [...bad].filter((x) => !sel.has(x)).length;
  const extra = [...sel].filter((x) => !bad.has(x)).length;
  let msg = `不正解…(見逃し ${missed} ・ 余分 ${extra})`;
  if (byFace) msg = `不正解…正解は${[...new Set(p.eoAnswers.map((e) => e.face))].join('・')}面`;
  else if (p.faceAns) msg = entry ? `不正解…正解は${shown.face}面` : edgesOk ? '面は正解、AUFが違います' : `不正解…AUFが違います(正しいAUFの場合: ${shown.face}面)`;
  else if (!entry) msg = edgesOk ? 'エッジは正解、AUFが違います' : `不正解…AUFが違います(正しいAUFの場合: 見逃し ${missed} ・ 余分 ${extra})`;
  settle(ok, submit.getBoundingClientRect(), msg);
}

// 42 ケースから練習するケースを個別に選ぶ(セットごとにまとめて切り替えも可)
function openCasePicker(kS = 'sets', kE = 'excluded', after = renderHome) {
  const cfg = practiceCfg();
  const sel = new Set(CMLL_CASES.filter((c) => cfg[kS].includes(c.set) && !(cfg[kE] || []).includes(c.name)).map((c) => c.name));
  const body = () => CMLL_SETS.map((set) => {
    const cs = CMLL_CASES.filter((c) => c.set === set);
    const n = cs.filter((c) => sel.has(c.name)).length;
    return `<div class="pick-set"><div class="row between"><b>${set} <span class="sub">${n}/${cs.length}</span></b>
      <button class="chip" data-all="${set}">${n === cs.length ? '全部外す' : '全部選ぶ'}</button></div>
      <div class="pick-grid">${cs.map((c) => `<button class="pick ${sel.has(c.name) ? 'on' : ''}" data-c="${esc(c.name)}">${caseDiagram(c)}</button>`).join('')}</div></div>`;
  }).join('');
  openSheet(`<h3>ケースを選ぶ</h3><div class="sub">タップで選択/解除。</div>
    <div id="pickbody" class="pick-body">${body()}</div>
    <div class="row" style="gap:10px;margin-top:10px"><button class="btn" id="pcancel" style="flex:1;margin:0">やめる</button><button class="btn primary" id="pok" style="flex:2;margin:0">決定(<span id="pn">${sel.size}</span>ケース)</button></div>`,
  (el, close) => {
    const refresh = () => { el.querySelector('#pickbody').innerHTML = body(); el.querySelector('#pn').textContent = sel.size; };
    el.querySelector('#pickbody').onclick = (e) => {
      const all = e.target.closest('[data-all]');
      if (all) {
        const cs = CMLL_CASES.filter((c) => c.set === all.dataset.all);
        const full = cs.every((c) => sel.has(c.name));
        cs.forEach((c) => (full ? sel.delete(c.name) : sel.add(c.name)));
        refresh();
        return;
      }
      const b = e.target.closest('[data-c]');
      if (!b) return;
      sel.has(b.dataset.c) ? sel.delete(b.dataset.c) : sel.add(b.dataset.c);
      refresh();
    };
    el.querySelector('#pcancel').onclick = close;
    el.querySelector('#pok').onclick = () => {
      if (!sel.size) { toast('1つ以上選んでください'); return; }
      const sets = CMLL_SETS.filter((x) => CMLL_CASES.some((c) => c.set === x && sel.has(c.name)));
      const excluded = CMLL_CASES.filter((c) => sets.includes(c.set) && !sel.has(c.name)).map((c) => c.name);
      S.setLastPractice({ ...practiceCfg(), [kS]: sets, [kE]: excluded });
      close();
      after();
    };
  });
}

// U 面(上から見た図)の右に、D 面のエッジを後ろ→前の順で縦に並べる(行の高さを揃えて前後を対応させる)
function eoBoard(p) {
  const cell = (pos, label) => `<button class="eocell" data-pos="${pos}"><b>${label}</b><span>${pos}</span><kbd class="kbd">${EO_KEYS[pos].join(' ')}</kbd></button>`;
  return `<div class="eoboard">
      <div class="eopanel"><div class="eotitle">U面のエッジ</div>
        <div class="eogrid">
          <i></i>${cell('UB', '後')}<i></i>
          ${cell('UL', '左')}<i class="eoc">U</i>${cell('UR', '右')}
          <i></i>${cell('UF', '前')}<i></i>
        </div></div>
      <div class="eopanel"><div class="eotitle">D面のエッジ</div>
        <div class="eodcol">${cell('DB', '後')}<i class="eoc">D</i>${cell('DF', '前')}</div></div>
    </div>
    <div class="row between" style="margin-top:8px;align-items:flex-start;gap:10px">
      <details class="scr" style="margin:0;flex:1;min-width:0"><summary>回す手順を見る</summary><div class="mono">${esc(p.alg)}</div></details>
      <button class="btn primary" id="eosubmit">回答する</button>
    </div>
    <div class="sub" style="margin-top:4px">何も選ばずに回答すると「全部揃う」</div>`;
}

// CMLL後のAUF: U 面を上から見た図の 4 辺に面のボタンを置く(押すとすぐ回答)
// CMLL後のAUF: U面コーナー 4 つのステッカーのうち FB の L面色のものの番号
const lStickers = (colors, lc) => new Set(colors.map((c, i) => i).filter((i) => {
  const { pos } = STICKERS[i];
  return pos[1] === 1 && Math.abs(pos[0]) === 1 && Math.abs(pos[2]) === 1 && colors[i] === lc;
}));
// 出題中のキューブと、判定後の「回す前/回した後」の 3 つに強調を付ける(設定でオフにできる)
// EOLRb: 見えない B・L・D 面にある BU・LU・DF のステッカーを、強調の写しと同じ位置に(強調はしない)
// 出すのは、その位置に UL・UR エッジがあって、隠れているステッカーが LU(L 面色)か RU(R 面色)のときだけ。
// 手順を始める前の形(start と同じ色)のときだけ出し、回している途中・回した後は出さない(ユーザー指定 2026-12-10)
const LRB_SPOTS = ['BU', 'LU', 'DF'].map((f) => stickerAt(f));
const LRB_SIDE = [solved()[stickerAt('LU')], solved()[stickerAt('RU')]];
const LRB_HINTS = (start) => {
  const key = start.join();
  return (cols) => (cols.join() === key ? new Set(LRB_SPOTS.filter((i) => LRB_SIDE.includes(cols[i]))) : null);
};
function applyEmph() {
  const p = quiz && quiz.current;
  if (quiz.view) quiz.view.setHints(p && p.eolrb ? LRB_HINTS(p.colors) : null);
  const hide = !!S.get().settings.hideEmph;
  const on = !!(p && p.faceAns && p.lColor != null && !hide);
  const edge = !!(p && p.edgeAns && !hide);
  const views = [[quiz.view, p && p.colors], [quiz.eoBefore, p && p.colors], [quiz.eoAfter, quiz.eoAfter && quiz.eoAfter.colors]];
  for (const [v, cols] of views) {
    if (!v) continue;
    v.setEmph(!cols ? null : on ? lStickers(cols, p.lColor) : edge ? new Set(ulurStickers(cols)) : null);
    // UL / UR を区別するときは、エッジのステッカーに L / R の文字を出す(強調の設定とは別)
    v.setLabels(cols && p && p.edgeAns && p.distinct !== false ? ulurLabels(cols) : null);
  }
}

// CMLL後の UL/UR: LSE の 6 か所(U 面 4 つ+D 面の前後)。1 回目が UL、2 回目が UR
function edgeBoard(p) {
  const cell = (pos, label) => `<button class="eocell edgecell" data-pos="${pos}"><b>${label}</b><span>${pos}</span><i class="etag"></i><kbd class="kbd">${EO_KEYS[pos].join(' ')}</kbd></button>`;
  return `<div class="eoboard">
      <div class="eopanel"><div class="eotitle">U面のエッジ</div>
        <div class="eogrid">
          <i></i>${cell('UB', '後')}<i></i>
          ${cell('UL', '左')}<i class="eoc">U</i>${cell('UR', '右')}
          <i></i>${cell('UF', '前')}<i></i>
        </div></div>
      <div class="eopanel"><div class="eotitle">D面のエッジ</div>
        <div class="eodcol">${cell('DB', '後')}<i class="eoc">D</i>${cell('DF', '前')}</div></div>
    </div>
    <div class="row between" style="margin-top:8px;align-items:flex-start;gap:10px">
      <details class="scr" style="margin:0;flex:1;min-width:0"><summary>回す手順を見る</summary><div class="mono">${esc(p.alg)}</div></details>
      <button class="btn primary" id="eosubmit" disabled>${p.distinct === false ? '2か所タップ' : 'UL→URの順'}</button>
    </div>`;
}
function showEdgeSel() {
  app.querySelectorAll('.edgecell').forEach((c) => {
    const pos = c.dataset.pos;
    const tag = quiz.selUL === pos ? 'UL' : quiz.selUR === pos ? 'UR' : '';
    const d = quiz.current.distinct;
    c.classList.toggle('sel', !!tag);
    c.querySelector('.etag').textContent = d ? tag : tag ? '✓' : '';
  });
}
// UL・UR の両方が合えば正解。AUF ランダムでは正解の AUF のどれかで回した結果と一致すれば正解
function answerEdge() {
  if (!quiz || quiz.answered) return;
  const p = quiz.current;
  if (!quiz.selUL || !quiz.selUR) { toast('ULとURの位置をタップしてください'); return; }
  quiz.answered = true;
  const d = p.distinct !== false;
  const sel = [quiz.selUL, quiz.selUR];
  // 区別しないときは 2 つの位置の組が一致すれば正解
  const score = (e) => (d ? (e.ul === quiz.selUL) + (e.ur === quiz.selUR) : sel.filter((x) => x === e.ul || x === e.ur).length);
  const entry = p.eoAnswers.find((e) => score(e) === 2);
  // 外れたときは、合っている数が多い AUF の結果で答え合わせを見せる
  const shown = entry || [...p.eoAnswers].sort((a, b) => score(b) - score(a))[0];
  const ok = !!entry;
  app.querySelectorAll('.edgecell').forEach((c) => {
    const pos = c.dataset.pos;
    c.classList.remove('sel');
    let want = shown.ul === pos ? 'UL' : shown.ur === pos ? 'UR' : '';
    let got = quiz.selUL === pos ? 'UL' : quiz.selUR === pos ? 'UR' : '';
    if (!d) { want = want ? '✓' : ''; got = got ? '✓' : ''; }
    if (want && want === got) c.classList.add('hit');
    else if (want) c.classList.add('miss');
    else if (got) c.classList.add('extra');
    c.querySelector('.etag').textContent = want || (got ? (d ? `${got}✕` : '✕') : '');
  });
  quiz.eoBefore.setColors(p.colors);
  quiz.eoAfter.setColors(shown.after.split('').map(Number));
  applyEmph();
  const sceneEl = app.querySelector('#scene');
  const pair = app.querySelector('#eopair');
  pair.style.height = `${sceneEl.offsetHeight}px`;
  sceneEl.hidden = true;
  pair.hidden = false;
  quiz.eoBefore.setView(-40, -25);
  const label = app.querySelector('#eoafterlabel');
  if (label) label.textContent = shown.auf ? `${shown.auf} → 回した後` : '回した後';
  const submit = app.querySelector('#eosubmit');
  submit.disabled = true;
  const n = score(shown);
  settle(ok, submit.getBoundingClientRect(), `不正解…(${n === 1 ? '片方だけ正解' : '両方違います'}) 正解は ${d ? `UL→${shown.ul}・UR→${shown.ur}` : `${shown.ul}・${shown.ur}`}`);
}

function faceBoard(p) {
  const cell = (f) => `<button class="eocell facecell" data-face="${f}"><b>${FACE_CELLS.find((x) => x[0] === f)[1]}</b><span>${f}面</span><kbd class="kbd">${FACE_KEYS[f].join(' ')}</kbd></button>`;
  return `<div class="eoboard">
      <div class="eopanel"><div class="eotitle">${p.target || 'L'}面色のステッカーがある面</div>
        <div class="eogrid">
          <i></i>${cell('B')}<i></i>
          ${cell('L')}<i class="eoc">U</i>${cell('R')}
          <i></i>${cell('F')}<i></i>
        </div></div>
    </div>
    <div class="row between" style="margin-top:8px;align-items:flex-start;gap:10px">
      <details class="scr" style="margin:0;flex:1;min-width:0"><summary>回す手順を見る</summary><div class="mono">${esc(p.alg)}</div></details>
      <button class="btn primary" id="eosubmit" disabled>面をタップ</button>
    </div>`;
}

function afterModals(fn) {
  const wait = () => (modalQueue.length ? setTimeout(wait, 200) : fn());
  wait();
}

function finishQuiz() {
  if (quiz.mode === 'test') {
    quiz.finished = true;
    const timeMs = performance.now() - quiz.startT;
    const { pb, prev, events } = S.recordTest({ drill: quiz.drill, cfg: quiz.cfgKey, n: quiz.total, correct: quiz.correct, timeMs });
    renderResult({ timeMs, pb, prev });
    afterModals(() => {
      if (pb) { FX.sfxFanfare(); FX.confetti(); }
      handleEvents([...(quiz && quiz.pending ? quiz.pending : []), ...events]);
    });
    return;
  }
  if (quiz.mode === 'review') {
    renderResult({});
  }
}

function renderResult({ timeMs, pb, prev }) {
  const q = quiz;
  const acc = pct(q.correct, q.total);
  app.innerHTML = `
    <h1>${q.mode === 'test' ? 'テスト結果' : '復習おわり'}</h1>
    <div class="card" style="text-align:center">
      ${timeMs ? `<div class="sub">完走タイム</div><div class="big" style="font-size:44px">${fmtTime(timeMs)}</div>
      ${pb ? '<div class="reward" style="color:var(--accent);font-weight:900;font-size:22px">🏆 自己ベスト更新!</div>' : ''}
      <div class="sub">${prev ? `これまでのベスト ${fmtTime(prev.timeMs)}` : ''}${!pb && acc < 90 ? '(自己ベストは正答率90%以上が対象)' : ''}</div>` : ''}
      <div class="row" style="justify-content:space-around;margin-top:14px">
        <div><div class="sub">正答率</div><div class="big" style="color:${accColor(acc)}">${acc}%</div></div>
        <div><div class="sub">正解</div><div class="big">${q.correct}/${q.total}</div></div>
        <div><div class="sub">獲得</div><div class="big" style="color:var(--accent)">+${q.xp}</div></div>
      </div>
      ${q.rateNow != null ? `<div class="rdelta ${q.rateDelta >= 0 ? 'up' : 'down'}" style="margin-top:12px">レート <b>${q.rateNow}</b>(${signed(q.rateDelta)}) ${rankBadge(q.rateNow)}</div>` : ''}
    </div>
    ${q.mode === 'test' ? '<button class="btn primary" id="again">もう一度挑戦</button>' : ''}
    <button class="btn" id="home">ホームへ</button>
  `;
  const again = app.querySelector('#again');
  if (again) again.onclick = () => startQuiz('test');
  app.querySelector('#home').onclick = endQuiz;
}

function endQuiz() {
  stopAnim();
  const q = quiz;
  quiz = null;
  if (q && q.mode === 'practice' && q.idx > 0) toast(`おつかれさま!${q.idx}問 ・ 正答率${pct(q.correct, q.idx)}%`);
  render();
}

// SB 手順入力で「手数」を隠す設定のときは、問題文の最短手数(QSTM n手 / STM m手)を消す
const promptText = (p) => {
  // 『選んだ手順だけ』で最短+1手の手順を選んでいるケースは、問題文もその手数にする(2026-12-25)
  if (p.eolrb && quiz && quiz.cfg.lrbPromote) return `EOLRbを揃える手順を入力(解答の表にある手順ならどれでも正解、最短は QSTM ${p.optQ}手、最初の AUF は数えない)`;
  if (p.eolrb && lrbStrictOn(p)) {
    const ch = lrbChosen(p.lrbCaseId, p.lrbCenter);
    const alt = LRB_ALTS.find(([k]) => ch.rep[k] && ch.rep[k].sols.includes(ch.alg));
    if (alt) return `EOLRbを選んだ${alt[1]}の手順で揃える(QSTM ${ch.rep[alt[0]].q}手、最初の AUF は数えない)`;
    if (lrbMyBodies(ch.rep).includes(lrbBody(ch.alg))) return `EOLRbを選んだ自分の手順で揃える(QSTM ${qtmLen(lrbBody(ch.alg).split(' '))}手、最初の AUF は数えない)`;
  }
  if (p.eolrb && lrbStrictOn(p) && p.p1) {
    const ch = lrbChosen(p.lrbCaseId, p.lrbCenter);
    if (ch.rep.p1 && ch.rep.p1.sols.includes(ch.alg)) return `EOLRbを選んだ最短+1手の手順で揃える(QSTM ${p.p1.q}手、最初の AUF は数えない)`;
  }
  if (p.edgeAns) {
    const sc = schemeFor(S.get().settings.up, S.get().settings.front);
    const nm = (i) => COLOR_JA[sc[i]];
    return p.prompt.replace('ULエッジとURエッジ', `ULエッジ(${nm(0)}${nm(4)})とURエッジ(${nm(0)}${nm(1)})`);
  }
  if (p.faceAns && p.lColor != null) {
    const st = S.get().settings;
    const t = p.target || 'L';
    return p.prompt.replace(`${t}面色`, `${t}面色(${COLOR_JA[schemeFor(st.up, st.front)[p.lColor]]})`);
  }
  return p.sbSols && p.inputPad && S.get().settings.hideLen ? p.prompt.replace(/\(QSTM \d+手 \/ STM \d+手\)/, '') : p.prompt;
};

function setShowD(on) {
  S.updateSettings({ hideD: !on });
  CubeView.hideD = !on;
}
const showDChip = () => `<button class="chip dchip ${S.get().settings.hideD ? '' : 'on'}" id="showd">D面の色を表示</button>`;

// ---------------- SB 学習 ----------------
// 条件に合うケース(square の 3 ピースの置き方)を 12 個ずつ並べ、最短手順で揃うアニメーションを流す。
// 画面に見えているキューブだけ動かす。タップで詳細
let learn = null; // { cfg, list, page, detail(一覧の番号 or null) }
let learnPlayers = [];
let learnObserver = null;
const LEARN_PER = 12;
// ページの区切り。ふつうは 12 個ずつ。list.pageStarts(各ページの先頭の番号)があればそれを使う(EOLRb の EOLR ケースごと: まとまりを途中で切らない)
const pageOf = (lr, i) => {
  const ps = lr.list && lr.list.pageStarts;
  if (!ps) return Math.floor(i / LEARN_PER);
  let p = 0;
  while (p + 1 < ps.length && ps[p + 1] <= i) p++;
  return p;
};
const pageCount = (lr) => (lr.list && lr.list.pageStarts ? Math.max(1, lr.list.pageStarts.length) : Math.max(1, Math.ceil(lr.list.length / LEARN_PER)));
const pageStart = (lr, p) => (lr.list && lr.list.pageStarts ? (lr.list.pageStarts[p] ?? 0) : p * LEARN_PER);
const pageEnd = (lr, p) => (lr.list && lr.list.pageStarts ? (lr.list.pageStarts[p + 1] ?? lr.list.length) : (p + 1) * LEARN_PER);
const learnCond = (cfg) => (cfg.sbBy === 'dr' ? pieceCond(cfg) : { side: cfg.sbSide, len: sbLenOf(cfg), lenMax: sbLenMaxOf(cfg), metric: cfg.sbMetric });
const learnMemo = new Map();
function learnList(cfg) {
  const key = JSON.stringify(learnCond(cfg));
  if (!learnMemo.has(key)) learnMemo.set(key, sbCatalog(learnCond(cfg)));
  return learnMemo.get(key);
}

function stopLearnPlayers() {
  learnPlayers.forEach((pl) => pl.stop());
  learnPlayers = [];
  if (learnObserver) learnObserver.disconnect();
  learnObserver = null;
}
function closeLearnState() {
  stopLearnPlayers();
  learn = null;
}
function openLearn(cfg) {
  learn = withLearnLast({ cfg, list: learnList(cfg), page: 0, detail: null });
  render();
}
// 学習ごとに最後に開いた詳細のケース(記録と一緒に保存し、端末間でも同期する。一覧の条件が変わっても同じケースを探せるようにケースの名前で持つ)
const learnLastKey = (lr) => lr.mode || 'ss';
const learnCaseId = (lr, c) => (lr.mode === 'eolrb' ? String(c.id) : lr.mode === 'cmll' ? c.name : lr.mode === 'after' ? afterMemId(c.c, c.auf) : `${c.side}#${c.id}`);
// 学習条件(一覧の絞り込み)ごとにも覚える(ユーザー要望 2026-12-13)。見た目だけの設定(センターU/D・強調色)は条件に入れない
const sortJ = (a) => (Array.isArray(a) ? [...a].sort().join(',') : '');
function learnCondKey(lr) {
  const cfg = lr.cfg || {}, slot = S.get().settings.algSlot;
  const cases = `${slot}|${sortJ(cfg.lsets)}|${sortJ(cfg.lexcluded)}`;
  let cond;
  if (lr.mode === 'eolrb') { const o = lrbLearn(cfg); cond = `${sortJ(o.counts.map(String))}|${o.mem}`; }
  else if (lr.mode === 'cmll') cond = cases;
  else if (lr.mode === 'after') { const o = alLearn(cfg); cond = `${cases}|${o.pre}|${o.mem}`; }
  else cond = lr.from ? `search|${JSON.stringify(lr.from.place)}|${lr.from.side}` : `${cfg.sbSide}|${cfg.sbMetric}|${sbLenLabel(cfg)}`;
  return `${learnLastKey(lr)}|${cond}`;
}
function saveLearnLast() {
  const c = learn.list[learn.detail];
  if (!c) return;
  const id = learnCaseId(learn, c);
  S.setLearnLast(learnLastKey(learn), id);
  S.setLearnLast(learnCondKey(learn), id);
}
// 学習を始めるとき: 前回最後に開いたケースが一覧にあれば、そのページを開いてそのケースを選んだ状態にする
function withLearnLast(lr) {
  lr.paused = true; // アニメは停止(最初の局面)で開くのが既定。スペースやタップで再生(ユーザー指定 2026-12-13)
  // その条件で最後に開いたケース。その条件で開いたことがなければ、その学習で最後に開いたケース(一覧にあれば)
  const find = (rec) => (rec ? lr.list.findIndex((c) => learnCaseId(lr, c) === rec.id) : -1);
  let i = find(S.learnLast()[learnCondKey(lr)]);
  if (i < 0) i = find(S.learnLast()[learnLastKey(lr)]);
  if (i >= 0) { lr.sel = i; if (lr.page != null) lr.page = pageOf(lr, i); }
  return lr;
}
function newLearnView(host, scale) {
  const view = new CubeView(host, { scale });
  const st = S.get().settings;
  view.setScheme(st.up, st.front);
  view.setView(...DRILLS.cmll.view);
  return view;
}

function renderLearn() {
  stopLearnPlayers();
  const { cfg, list } = learn;
  const pages = Math.max(1, Math.ceil(list.length / LEARN_PER));
  learn.page = Math.max(0, Math.min(learn.page, pages - 1));
  const start = learn.page * LEARN_PER;
  const items = list.slice(start, start + LEARN_PER);
  const cond = cfg.sbBy === 'dr' ? pieceLabel(cfg) : `${cfg.sbMetric === 'qstm' ? 'QSTM ' : 'STM '}${sbLenLabel(cfg)}`;
  const pager = (id) => (pages > 1 ? `<div class="pager" id="${id}"><button data-pg="-1" ${learn.page ? '' : 'disabled'}>‹ 前へ</button><span class="sub">${learn.page + 1} / ${pages} ページ</span><button data-pg="1" ${learn.page < pages - 1 ? '' : 'disabled'}>次へ ›</button></div>` : '');
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="lclose">✕</button>
      <div style="text-align:center;flex:1;min-width:0"><div style="font-weight:800">SS ・ ${SQ_LABEL[cfg.sbSide]}</div><div class="sub">${esc(cond)} ・ ${list.length}ケース</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="dbar"><button class="chip dchip" id="lplay">${learn.paused ? '▶ 全て再生' : '⏸ 全て停止'}</button>${showDChip()}</div>
    ${list.length ? '' : '<div class="card sub">条件に合うケースがありません。</div>'}
    ${pager('pgtop')}
    <div class="lgrid">${items.map((c, i) => `<div class="lcell" data-i="${i}"><div class="lscene"></div>
      <div class="lcap"></div></div>`).join('')}</div>
    ${pager('pgbot')}
    <div class="sub" style="text-align:center;margin-top:6px">キューブをタップすると詳しく見られます。</div>`;
  // SB 検索から開いた一覧は、閉じると検索に戻る
  app.querySelector('#lclose').onclick = () => { const from = learn.from; closeLearnState(); learn = from || null; render(); };
  app.querySelector('#showd').onclick = () => { setShowD(!!S.get().settings.hideD); renderLearn(); };
  app.querySelectorAll('.pager').forEach((el) => {
    el.onclick = (e) => { const b = e.target.closest('[data-pg]'); if (b) { learn.page += Number(b.dataset.pg); renderLearn(); window.scrollTo(0, 0); } };
  });
  const cells = [...app.querySelectorAll('.lcell')];
  const entries = new Map();
  items.forEach((c, i) => {
    const view = newLearnView(cells[i].querySelector('.lscene'), 0.5);
    const p = sbCaseProblem(c.side, c.id);
    const pl = new Player(view, { sound: false, label: cells[i].querySelector('.lcap') }).load(p.colors, p.highlight, p.qtmSols[p.square][0]);
    pl.paused = true;
    learnPlayers.push(pl);
    entries.set(cells[i], pl);
    view.onTap = () => { learn.detail = start + i; render(); };
    cells[i].querySelector('.lcap').onclick = view.onTap;
  });
  // 見えているキューブだけ動かす。始まりを少しずつずらして、全部が同時に回らないようにする
  const visible = new Set();
  learnObserver = new IntersectionObserver((list2) => {
    for (const en of list2) {
      const pl = entries.get(en.target);
      if (!pl) continue;
      if (en.isIntersecting) {
        visible.add(pl);
        if (!learn.paused) setTimeout(() => { if (learn && !learn.paused && visible.has(pl)) pl.resume(); }, Math.random() * 700);
      } else { visible.delete(pl); pl.pause(); }
    }
  }, { threshold: 0.2 });
  // 全て停止(最初の盤面に戻す) / 全て再生(ページを移っても続く)
  app.querySelector('#lplay').onclick = (e) => {
    learn.paused = !learn.paused;
    e.target.textContent = learn.paused ? '▶ 全て再生' : '⏸ 全て停止';
    if (learn.paused) learnPlayers.forEach((pl) => pl.rewind());
    else visible.forEach((pl) => pl.resume());
  };
  cells.forEach((c) => learnObserver.observe(c));
}

function renderLearnDetail() {
  stopLearnPlayers();
  const { cfg, list } = learn;
  const idx = learn.detail;
  const c = list[idx];
  const p = sbCaseProblem(c.side, c.id);
  const rec = (S.get().sbCaseStats || {})[`${c.side}#${c.id}`];
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="lback" aria-label="一覧へ">‹</button>
      <div style="text-align:center;flex:1"><div style="font-weight:800">${SQ_LABEL[c.side]} ・ ケース ${idx + 1} / ${list.length}</div><div class="sub">最短 QSTM ${c.qstm}手 / STM ${c.stm}手</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="dbar">${p.highlight ? '' : `<button class="chip dchip ${S.get().settings.showBack !== false ? 'on' : ''}" id="showback">裏面</button>`}${showDChip()}</div>
    <div class="wide2"><div class="wmain">
    <div id="lscene" class="scene anim-view"></div>
    <div class="pager"><button id="lprev" ${idx ? '' : 'disabled'}>‹ 前のケース</button><button id="lnext" ${idx < list.length - 1 ? '' : 'disabled'}>次のケース ›</button></div>
    <div class="sub lrec">${rec ? `このケースの練習: ${rec.n}回 ・ 正解 ${rec.correct}回(${pct(rec.correct, rec.n)}%)` : 'このケースはまだ練習していません'}</div>
    </div><div class="wside">
    <div class="feedback">${sbTable(p)}<div class="animhint">キューブをタップすると、途中なら最初の局面に戻して停止、最初の局面なら再生、右の余白で1手進む、左の余白で1手戻る。表の手順をタップするとその手順を再生します</div></div>
    <button class="btn primary" id="lpractice" style="margin-top:12px">このケースを練習<small>手順入力で、このケースだけをくり返し出題します</small></button>
    </div></div>`;
  const sceneEl = app.querySelector('#lscene');
  const view = newLearnView(sceneEl, 0.48);
  view.showBack(!p.highlight && S.get().settings.showBack !== false);
  const label = document.createElement('div');
  label.className = 'anim-label';
  sceneEl.appendChild(label);
  const play = (alg) => {
    stopLearnPlayers();
    app.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => tr.classList.toggle('playing', tr.dataset.alg === alg));
    const pl = new Player(view, { label }).load(p.colors, p.highlight, alg);
    learnPlayers.push(pl);
    detailPlay(pl, view);
  };
  app.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => { tr.onclick = () => play(tr.dataset.alg); });
  play(app.querySelector('.soltab tr[data-alg]').dataset.alg);
  const go = (d) => { learn.detail = idx + d; render(); };
  app.querySelector('#lback').onclick = () => { learn.page = Math.floor(idx / LEARN_PER); learn.detail = null; learn.detailStop = undefined; render(); };
  app.querySelector('#showd').onclick = () => { setShowD(!!S.get().settings.hideD); renderLearnDetail(); };
  const sbBtn = app.querySelector('#showback');
  if (sbBtn) sbBtn.onclick = () => { S.updateSettings({ showBack: S.get().settings.showBack === false }); renderLearnDetail(); };
  app.querySelector('#lprev').onclick = () => go(-1);
  app.querySelector('#lnext').onclick = () => go(1);
  app.querySelector('#lpractice').onclick = () => {
    stopLearnPlayers();
    startQuiz('practice', { ...cfg, menu: 'sbSolve', sbSide: c.side, caseNo: c.id });
  };
}

// ---------------- 学習: CMLL 手順表 ----------------
// 選んだケースの手順を一覧にし、タップしたケースの手順をアニメーションで見せる
const cmllStart = (alg) => applyAlg(solved(), invertAlg(parseAlg(alg)));
function renderCmllLearn() {
  stopLearnPlayers();
  const slot = S.get().settings.algSlot;
  const { list } = learn;
  if (learn.detail != null) { renderCmllDetail(); return; }
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="lclose">✕</button>
      <div style="text-align:center;flex:1;min-width:0"><div style="font-weight:800">CMLL 手順表 ・ ${SLOT_NAMES[slot]}</div><div class="sub">${list.length}ケース ・ タップでアニメーション</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="card" style="padding:4px 12px">${list.map((c, i) => `<button class="algrow" data-i="${i}">${caseDiagram(c)}
      <div style="flex:1;min-width:0"><div class="sub"><b style="color:var(--text)">${c.set}</b>${S.customAlg(c.name, slot) ? ' ・ <span style="color:var(--accent)">自分の手順</span>' : ''}</div>
      <div class="mono algtext">${esc(algFor(c, slot))}</div></div><span class="sub">▶</span></button>`).join('')}</div>`;
  app.querySelector('#lclose').onclick = () => { closeLearnState(); render(); };
  app.querySelectorAll('.algrow').forEach((b) => { b.onclick = () => { learn.detail = Number(b.dataset.i); render(); }; });
}

function renderCmllDetail() {
  const slot = S.get().settings.algSlot;
  const { list } = learn;
  const idx = learn.detail;
  const c = list[idx];
  const alg = parseAlg(algFor(c, slot)).join(' ');
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="lback" aria-label="一覧へ">‹</button>
      <div style="text-align:center;flex:1"><div style="font-weight:800">${c.set} ・ ${idx + 1} / ${list.length}</div><div class="sub">${SLOT_NAMES[slot]}の手順</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="wide2"><div class="wmain">
    <div id="lscene" class="scene anim-view"></div>
    <div class="pager"><button id="lprev" ${idx ? '' : 'disabled'}>‹ 前のケース</button><button id="lnext" ${idx < list.length - 1 ? '' : 'disabled'}>次のケース ›</button></div>
    </div><div class="wside">
    <div class="card"><div class="row" style="gap:10px">${caseDiagram(c)}<div style="min-width:0"><b>${c.set}</b><div class="mono algtext">${esc(algFor(c, slot))}</div></div></div></div>
    <div class="animhint">キューブをタップすると、途中なら最初の局面に戻して停止、最初の局面なら再生、右の余白で1手進む、左の余白で1手戻る</div>
    </div></div>`;
  const sceneEl = app.querySelector('#lscene');
  const view = newLearnView(sceneEl, 0.48);
  view.showBack(S.get().settings.showBack !== false);
  const label = document.createElement('div');
  label.className = 'anim-label';
  sceneEl.appendChild(label);
  const pl = new Player(view, { label }).load(cmllStart(alg), null, alg);
  learnPlayers.push(pl);
  detailPlay(pl, view);
  const go = (d) => { learn.detail = idx + d; render(); };
  app.querySelector('#lback').onclick = () => { learn.detail = null; learn.detailStop = undefined; render(); };
  app.querySelector('#lprev').onclick = () => go(-1);
  app.querySelector('#lnext').onclick = () => go(1);
}

// ---------------- 学習: LSE EOLRb ケース一覧 ----------------
// ユーザー指定 2026-12-10: AUF 違いと U 面センターの位置(U/D)はまとめて全 960 ケース。
// 悪いエッジの数 → UL・UR の位置 → 最短手数 の順に 12 個ずつ並べ、QSTM 最短の手順で揃うアニメーションを流す。
// ケースごとに「覚えた」の印を付けられる(S.eolrbMem)。タップで詳細
const LRB_COUNTS = [0, 2, 4, 6];
// 覚えた(○)・覚え中(△)の線画アイコン(ユーザー要望 2026-12-14、絵文字から変更)
const ICON_MEM = '<svg class="mki" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6.2" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
const ICON_LRN = '<svg class="mki" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3.6 L16.6 15.4 H3.4 Z" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/></svg>';
const LRB_MEM = { all: '全部', none: '未確認', todo: 'まだ覚えていない', learning: '覚え中', done: '覚えた' };
const eolrbCaseNo = (id) => (eolrbCases().find((c) => c.id === id) || {}).no;
const lrbLearn = (cfg) => ({
  counts: Array.isArray(cfg.lrbLCounts) && cfg.lrbLCounts.length ? cfg.lrbLCounts : [...LRB_COUNTS],
  mem: LRB_MEM[cfg.lrbLMem] ? cfg.lrbLMem : 'all',
  center: cfg.lrbLCenter === 'd' ? 'd' : 'u',
  types: cfg.lrbLTypes && cfg.lrbLTypes.length ? cfg.lrbLTypes : EO_TYPES.map((t) => t.k),
  sort: ['len', 'eolr', 'eo'].includes(cfg.lrbLSort) ? cfg.lrbLSort : 'std', // 並び順: std=悪い数→UL/UR位置→最短、len=手数の短い順(ユーザー要望 2026-12-14)
});
function eolrbLearnList(cfg) {
  const o = lrbLearn(cfg), mem = S.eolrbMem(), lrn = S.eolrbLearning();
  // まだ覚えていない = 覚えたの印がない(覚え中も入る)、覚え中 = 覚え中の印だけ、未確認 = ○も△もない(ユーザー要望 2026-12-23)
  const okMem = (id) => (o.mem === 'all' ? true : o.mem === 'none' ? !mem[id] && !lrn[id] : o.mem === 'learning' ? !!lrn[id] : (o.mem === 'done') === !!mem[id]);
  const list = eolrbCases().filter((c) => o.counts.includes(c.bad) && o.types.includes(c.eo) && okMem(c.id));
  // 手数の短い順: 一覧に出している形(センターU/D)の最短手数。同じ手数ならいつもの順
  if (o.sort === 'len') list.sort((p, q) => lrbLen(p, o.center) - lrbLen(q, o.center));
  if (o.sort === 'eolr') {
    // EOLR のケースごと(ユーザー要望 2026-12-25): まとまりの番号 → まとまりの中の順。ページはまとまりを途中で切らない
    const G = eolrGroups().of;
    list.sort((p, q) => G.get(p.id).g.no - G.get(q.id).g.no || G.get(p.id).k - G.get(q.id).k);
    list.grp = list.map((c) => G.get(c.id).g.no);
    list.pageStarts = [];
    let n = LEARN_PER;
    list.forEach((c, i) => {
      if (i > 0 && list.grp[i] === list.grp[i - 1]) { n++; return; }
      const size = list.grp.slice(i).findIndex((g) => g !== list.grp[i]);
      if (n + (size < 0 ? list.length - i : size) > LEARN_PER) { list.pageStarts.push(i); n = 0; }
      n++;
    });
  }
  if (o.sort === 'eo') {
    // EO の種類ごと(ユーザー要望 2026-12-30): 種類の順 → いつもの順。種類ごとに新しいページから(12 個ずつ)、見出しを付ける
    const T = new Map(EO_TYPES.map((t, i) => [t.k, i]));
    // 種類の中は、悪いエッジが決まった位置に来るように U を回した形で UL → UR の位置 → 最短手数 の順(ユーザー要望 2026-12-30)
    const P = (x) => EDGE_POS.indexOf(x);
    list.forEach((c) => { c.eoAuf ||= eoAufOf(c.id); });
    list.sort((p, q) => T.get(p.eo) - T.get(q.eo) || P(p.eoAuf.ul) - P(q.eoAuf.ul) || P(p.eoAuf.ur) - P(q.eoAuf.ur) || lrbLen(p, o.center) - lrbLen(q, o.center) || p.no - q.no);
    list.eoTurn = true;
    list.eoGrp = list.map((c) => c.eo);
    list.pageStarts = [];
    list.forEach((c, i) => {
      const first = list.eoGrp.indexOf(c.eo);
      if ((i - first) % LEARN_PER === 0) list.pageStarts.push(i);
    });
  }
  return list;
}
function eolrbLearnLabel(cfg) {
  const o = lrbLearn(cfg);
  return [o.counts.length === LRB_COUNTS.length ? '' : `悪い${o.counts.join('/')}個`, o.mem === 'all' ? '' : LRB_MEM[o.mem], `センター${o.center === 'd' ? 'D' : 'U'}面`, o.types.length < EO_TYPES.length ? `EO ${o.types.map(eoTypeName).join('/')}` : '', o.sort === 'len' ? '手数の短い順' : o.sort === 'eolr' ? 'EOLRのケースごと' : o.sort === 'eo' ? 'EOの種類ごと' : ''].filter(Boolean).join(' ・ ');
}
function eolrbLearnOpts(cfg) {
  const st = S.get().settings;
  const o = lrbLearn(cfg), mem = S.eolrbMem();
  const nMem = eolrbCases().filter((c) => mem[c.id]).length;
  const chip = (attr, v, on, label) => `<button class="chip ${on ? 'on' : ''}" data-${attr}="${v}">${label}</button>`;
  return `<div class="opt"><span class="sub">悪いエッジの数(複数可)</span>
      <div class="chips" id="lrbcnt">${chip('v', '*', o.counts.length === LRB_COUNTS.length, '問わない')}${LRB_COUNTS.map((n) => chip('v', n, o.counts.length < LRB_COUNTS.length && o.counts.includes(n), `${n}個`)).join('')}</div></div>
    ${eoTypeChips('lrbtype', o.types)}
    <div class="opt"><span class="sub">表示するケース</span>
      <div class="chips" id="lrbmem">${Object.entries(LRB_MEM).map(([k, v]) => chip('mem', k, o.mem === k, v)).join('')}</div></div>
    <div class="opt"><span class="sub">一覧で見せる形(U面センター)</span>
      <div class="chips" id="lrbcenter">${chip('c', 'u', o.center === 'u', 'U面')}${chip('c', 'd', o.center === 'd', 'D面')}</div></div>
    <div class="opt"><span class="sub">並び順</span>
      <div class="chips" id="lrbsort">${chip('s', 'std', o.sort === 'std', '悪いエッジの数の順')}${chip('s', 'len', o.sort === 'len', '手数の短い順')}${chip('s', 'eolr', o.sort === 'eolr', 'EOLRのケースごと')}${chip('s', 'eo', o.sort === 'eo', 'EOの種類ごと')}</div></div>
    <div class="opt"><span class="sub">練習の正解(手順入力)</span>
      <div class="chips" id="lrbstrict">${chip('st', 'off', !st.lrbStrict, '最短ならどの手順でも')}${chip('st', 'on', !!st.lrbStrict, '選んだ手順だけ')}</div>
      ${st.lrbStrict ? '<div class="sub">ケースごとに選んだ手順(一覧に表示する手順。&lt;M,U&gt;・最短+1手・r・R・F 込み・f 込み・自分の手順から選べます。詳細の表や練習の解答画面で、行をタップして選びます。選んでいなければ表の一番上)と同じ手順だけを正解にします。最初の AUF と、U2・U2\' の向きは問いません。</div>' : ''}</div>
    <div class="opt"><span class="sub">印の自動切替(覚え中 → 覚えた、覚えた → 覚え中)</span>
      <div class="chips" id="lrbauto">${chip('auto', 'on', st.lrbAutoOn !== false, 'する')}${chip('auto', 'off', st.lrbAutoOn === false, 'しない')}</div>
      ${st.lrbAutoOn === false ? '' : `<div class="autoopts">
      <div class="autorow"><span>続けて正解</span><div class="chips" id="lrban">${[3, 5, 7, 10].map((n) => chip('n', n, st.lrbAutoN === n, `${n}回`)).join('')}</div></div>
      <div class="autorow"><span>正解した日</span><div class="chips" id="lrbdays">${[1, 2, 3].map((n) => chip('d', n, st.lrbAutoDays === n, `${n}日以上`)).join('')}</div></div>
      <div class="autorow"><span>タイム</span><div class="chips" id="lrbsec">${[0, 2, 3, 5].map((n) => chip('sec', n, (st.lrbAutoSec || 0) === n, n ? `${n}秒以内` : '問わない')).join('')}</div></div>
      <div class="autorow"><span>覚え中に戻す</span><div class="chips" id="lrbback">${[0, 2, 3].map((n) => chip('b', n, st.lrbAutoBack === n, n ? `${n}回続けて不正解` : '戻さない')).join('')}</div></div>
      <div class="sub">覚え中のケースは、直近${st.lrbAutoN}回がすべて正解で、正解した日が${st.lrbAutoDays}日以上${st.lrbAutoSec ? `、どれも${st.lrbAutoSec}秒以内` : ''}になると「覚えた」になります。${st.lrbAutoBack ? `覚えたケースを${st.lrbAutoBack}回続けて間違えると「覚え中」に戻ります。` : ''}答えを見た回は不正解として数えます。</div></div>`}</div>
    <div class="sub">表示するケース: ${eolrbLearnList(cfg).length}ケース ・ 覚えた ${nMem} / ${eolrbCases().length}ケース</div>
    <div class="sub desc">EOLRbの全960ケースを並べ、QSTM最短の手順で揃うアニメーションを流します。最初にUを回すだけの違い(AUF)と、U面センターがU面かD面かは同じケースにまとめ、コーナーが揃った向きで表示します。並び順は 悪いエッジの数 → UL・URの位置 → 最短手数 です(『手数の短い順』にすると最短手数の順、同じ手数ならこの順)。『EOLRのケースごと』にすると、コーナーを見なければ同じ EOLR のケース(エッジだけを U で回すと移り合うケース。ふつうは4つ、U2 で同じ形になるものは2つ、U で同じ形になるものは1つ)をまとめて、EOLR の最短手数の順に並べます。『EOの種類ごと』にすると、向きが悪いエッジが上(U面)と下(D面)に何本あるか(上に2本なら隣どうしか向かい合わせか)で分けて並べ、種類ごとにまとめて練習できます。ケースをタップすると解答例を詳しく見られ、「覚えた」の印を付けたり、そのケースを練習したりできます。</div>`;
}
function bindEolrbLearnOpts(cfg, update) {
  const $ = (s) => app.querySelector(s);
  const o = lrbLearn(cfg);
  $('#lrbcnt').onclick = (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    if (b.dataset.v === '*') { update({ lrbLCounts: [...LRB_COUNTS] }); return; }
    const set = o.counts.length === LRB_COUNTS.length ? new Set() : new Set(o.counts);
    const v = Number(b.dataset.v);
    set.has(v) ? set.delete(v) : set.add(v);
    update({ lrbLCounts: set.size ? LRB_COUNTS.filter((x) => set.has(x)) : [...LRB_COUNTS] });
  };
  $('#lrbmem').onclick = (e) => { const b = e.target.closest('[data-mem]'); if (b) update({ lrbLMem: b.dataset.mem }); };
  $('#lrbcenter').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) update({ lrbLCenter: b.dataset.c }); };
  $('#lrbtype').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) update({ lrbLTypes: toggleEoType(o.types, b.dataset.t) }); };
  $('#lrbsort').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) update({ lrbLSort: b.dataset.s }); };
  // 印の自動切替の設定(記録と一緒に保存・同期)
  const setAuto = (patch) => { S.updateSettings(patch); render(); };
  const onChip = (sel, attr, f) => { const el = $(sel); if (el) el.onclick = (e) => { const b = e.target.closest(`[data-${attr}]`); if (b) f(b.dataset[attr]); }; };
  onChip('#lrbstrict', 'st', (v) => setAuto({ lrbStrict: v === 'on' }));
  onChip('#lrbauto', 'auto', (v) => setAuto({ lrbAutoOn: v === 'on' }));
  onChip('#lrban', 'n', (v) => setAuto({ lrbAutoN: Number(v) }));
  onChip('#lrbdays', 'd', (v) => setAuto({ lrbAutoDays: Number(v) }));
  onChip('#lrbsec', 'sec', (v) => setAuto({ lrbAutoSec: Number(v) }));
  onChip('#lrbback', 'b', (v) => setAuto({ lrbAutoBack: Number(v) }));
}
const lrbLen = (c, center) => (center === 'd' ? c.lenD : c.lenU);
const lrbTitle = (c) => `No.${c.no}`;
// 一覧の代表の形(AUF なし)で r・R も使うと短くなるか
// 別解の種類: rr = r・R も使う、rf = r・R・F も使う、rw = r・R・f も使う。
// 一覧で表示する種類と、種類ごとに選んだ手順はケースごとに保存する(S.eolrbPick、ユーザー要望 2026-12-12)。
// 詳細の表で手順をタップすると、その種類のその手順が一覧の表示になる。一覧のボタンはその種類で選んだ手順を出す
const LRB_ALTS = [['rr', 'r・R'], ['rf', 'F 込み'], ['rw', 'f 込み']];
// 手順の選択はケースとセンター(U面/D面)ごと。U面は従来どおりケース id、D面は 'id d'(ユーザー要望 2026-12-14)
const lrbPickKey = (id, center) => (center === 'd' ? `${id}d` : String(id));
const lrbMode = (p, id) => { const m = (S.eolrbPick()[id] || {}).m; return m && m !== 'mu' && p[m] ? m : 'mu'; };
const lrbAltAlg = (p, id) => {
  const m = lrbMode(p, id), list = m === 'mu' ? lrbMuList(p) : p[m].sols, a = (S.eolrbPick()[id] || {})[m];
  // 選んだ手順は最初の AUF を除いた本体で探す(EO の種類ごとの一覧では U を回した形で出すので AUF が変わる)
  if (a == null) return list[0];
  const b = lrbBody(a);
  return list.find((x) => lrbBody(x) === b) || list[0];
};
const lrbAltBtns = (c, center) => {
  const p = lrbCaseP(c, center), on = lrbMode(p, lrbPickKey(c.id, center));
  const bs = LRB_ALTS.filter(([k]) => p[k]).map(([k, n]) => `<button class="lrrb ${k} ${on === k ? 'on' : ''}" data-m="${k}">${n}で ${p[k].q}手</button>`);
  return bs.length ? `<div class="lrrbs">${bs.join('')}</div>` : '';
};
// EO の種類ごとの一覧では、悪いエッジが決まった位置に来るように U を回した形で見せる(手順の最初の AUF もその形に合わせる)
const lrbTurned = (c) => !!(learn && learn.list && learn.list.eoTurn && c.eoAuf);
const lrbCaseP = (c, center) => eolrbCaseProblem(c.id, center, lrbTurned(c) ? c.eoAuf.k : 0);
const lrbSub = (c) => `UL→${lrbTurned(c) ? c.eoAuf.ul : c.ul} UR→${lrbTurned(c) ? c.eoAuf.ur : c.ur} ・ 悪い${c.bad}個${c.bad ? `(${c.badPos.join(' ')})` : ''} ・ EOLR No.${eolrGroups().of.get(c.id).g.no}`;

function renderEolrbLearn() {
  stopLearnPlayers();
  if (learn.detail != null) { renderEolrbDetail(); return; }
  const { cfg, list } = learn;
  const center = lrbLearn(cfg).center;
  const mem = S.eolrbMem(), lrn = S.eolrbLearning();
  const pages = pageCount(learn);
  learn.page = Math.max(0, Math.min(learn.page || 0, pages - 1));
  const start = pageStart(learn, learn.page);
  const items = list.slice(start, pageEnd(learn, learn.page));
  const pager = (id) => (pages > 1 ? `<div class="pager" id="${id}"><button data-pg="-1" ${learn.page ? '' : 'disabled'}>‹ 前へ</button><span class="sub">${learn.page + 1} / ${pages} ページ</span><button data-pg="1" ${learn.page < pages - 1 ? '' : 'disabled'}>次へ ›</button></div>` : '');
  // EOLR のケースごと: まとまりの最初のケースの前に見出し(グリッドの 1 行全部)を入れる
  const grp = list.grp;
  const eoGrp = list.eoGrp;
  const eoHead = (c, i) => {
    const k = start + i;
    if (i > 0 && eoGrp[k - 1] === c.eo) return '';
    const n = eoGrp.filter((x) => x === c.eo).length, first = eoGrp.indexOf(c.eo);
    const t = EO_TYPES.find((x) => x.k === c.eo);
    const cont = k > first ? `(続き ${k - first + 1}〜${Math.min(first + n, pageEnd(learn, learn.page)) - first})` : '';
    return `<div class="lghead"><b>${t.name}</b><span class="sub">悪い${t.u + t.d}個 ・ ${n}ケース${cont}</span><button class="chip eoprac" data-eo="${c.eo}">この${n}ケースを練習</button></div>`;
  };
  const head = (c, i) => {
    if (eoGrp) return eoHead(c, i);
    if (!grp || (i > 0 && grp[start + i - 1] === grp[start + i])) return '';
    const { g } = eolrGroups().of.get(c.id);
    const n = list.slice(start + i).findIndex((x) => eolrGroups().of.get(x.id).g !== g);
    const shown = n < 0 ? list.length - start - i : n;
    return `<div class="lghead"><b>EOLR No.${g.no}</b><span class="sub">悪い${g.bad}個 ・ EOLR ${center === 'd' ? g.lenD : g.lenU}手 ・ EOLRb ${g.members.length}ケース${shown < g.members.length ? `(うち${shown}ケースを表示)` : ''}</span></div>`;
  };
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="lclose">✕</button>
      <div style="text-align:center;flex:1;min-width:0"><div style="font-weight:800">LSE EOLRb</div><div class="sub">${esc(eolrbLearnLabel(cfg))} ・ ${list.length}ケース</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="dbar"><button class="chip dchip" id="lplay">${learn.paused ? '▶ 全て再生' : '⏸ 全て停止'}</button></div>
    ${list.length ? '' : '<div class="card sub">条件に合うケースがありません。</div>'}
    ${pager('pgtop')}
    <div class="lgrid ${grp ? 'g4' : ''}">${items.map((c, i) => `${head(c, i)}<div class="lcell" data-i="${i}"><div class="lno"><span class="lttl"><b>${lrbTitle(c)}</b><small>${lrbLen(c, center)}手</small></span><span class="lmarks"><button class="lmemb lmk ${mem[c.id] ? 'on' : ''}" data-id="${c.id}" title="覚えた" aria-label="覚えた">${ICON_MEM}</button><button class="llrn lmk ${lrn[c.id] ? 'on' : ''}" data-id="${c.id}" title="覚え中" aria-label="覚え中">${ICON_LRN}</button></span></div><div class="lscene"></div><div class="lcap"></div>${lrbAltBtns(c, center)}</div>`).join('')}</div>
    ${pager('pgbot')}
    <div class="sub" style="text-align:center;margin-top:6px">キューブをタップすると詳しく見られます。<span class="kbdnote"><br>キーボード: I J K L(矢印)で選ぶ、Enter で開く、M で覚えた、N で覚え中、, . でページ</span></div>`;
  app.querySelector('#lclose').onclick = () => { closeLearnState(); render(); };
  // EO の種類ごと: 見出しのボタンで、一覧に出ているその種類のケースをまとめて練習(ユーザー要望 2026-12-30)
  app.querySelectorAll('.eoprac').forEach((b) => {
    b.onclick = () => { stopLearnPlayers(); startQuiz('practice', { ...cfg, menu: 'eolrb', lrbCases: list.filter((c) => c.eo === b.dataset.eo).map((c) => c.id), lrbPromote: false, lrbEo: b.dataset.eo }); };
  });
  // 一覧でも ⭕覚えた / 🔺覚え中 の印を付け外しできる(ユーザー要望 2026-12-10, 12-14)。画面は作り直さずボタンだけ変える
  const syncMarks = (cell, id) => {
    cell.querySelector('.lmemb').classList.toggle('on', !!S.eolrbMem()[id]);
    cell.querySelector('.llrn').classList.toggle('on', !!S.eolrbLearning()[id]);
  };
  app.querySelectorAll('.lmk').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = Number(btn.dataset.id);
      if (btn.classList.contains('lmemb')) { const on = !S.eolrbMem()[id]; S.setEolrbMem(id, on); FX.sfxMark('mem', on); }
      else { const on = !S.eolrbLearning()[id]; S.setEolrbLearning(id, on); FX.sfxMark('lrn', on); }
      syncMarks(btn.closest('.lcell'), id);
    };
  });
  app.querySelectorAll('.pager').forEach((el) => {
    el.onclick = (e) => { const b = e.target.closest('[data-pg]'); if (b) { learn.page += Number(b.dataset.pg); renderEolrbLearn(); window.scrollTo(0, 0); } };
  });
  const cells = [...app.querySelectorAll('.lcell')];
  const entries = new Map();
  items.forEach((c, i) => {
    const p = lrbCaseP(c, center);
    const view = newLearnView(cells[i].querySelector('.lscene'), 0.5);
    view.setHints(LRB_HINTS(p.colors));
    const pl = new Player(view, { sound: false, label: cells[i].querySelector('.lcap') }).load(p.colors, p.highlight, lrbAltAlg(p, lrbPickKey(c.id, center)));
    pl.paused = true;
    learnPlayers.push(pl);
    entries.set(cells[i], pl);
    // r・R(・F)も使うと短くなるケース: ボタンで再生する手順を切り替える(ユーザー要望 2026-12-10, 12-11)。もう一度押すと <M,U> に戻る
    cells[i].querySelectorAll('.lrrb').forEach((rb) => {
      rb.onclick = (e) => {
        e.stopPropagation();
        const k = rb.dataset.m;
        const pk = lrbPickKey(c.id, center);
        S.setEolrbPick(pk, lrbMode(p, pk) === k ? 'mu' : k);
        cells[i].querySelectorAll('.lrrb').forEach((b) => b.classList.toggle('on', lrbMode(p, pk) === b.dataset.m));
        const wasOn = !pl.paused;
        pl.pause();
        pl.load(p.colors, p.highlight, lrbAltAlg(p, lrbPickKey(c.id, center)));
        pl.paused = true;
        if (wasOn) pl.resume();
      };
    });
    view.onTap = () => { learn.detail = start + i; render(); };
    cells[i].querySelector('.lcap').onclick = view.onTap;
  });
  const visible = new Set();
  learnObserver = new IntersectionObserver((list2) => {
    for (const en of list2) {
      const pl = entries.get(en.target);
      if (!pl) continue;
      if (en.isIntersecting) {
        visible.add(pl);
        if (!learn.paused) setTimeout(() => { if (learn && !learn.paused && visible.has(pl)) pl.resume(); }, Math.random() * 700);
      } else { visible.delete(pl); pl.pause(); }
    }
  }, { threshold: 0.2 });
  app.querySelector('#lplay').onclick = (e) => {
    learn.paused = !learn.paused;
    e.target.textContent = learn.paused ? '▶ 全て再生' : '⏸ 全て停止';
    if (learn.paused) learnPlayers.forEach((pl) => pl.rewind());
    else visible.forEach((pl) => pl.resume());
  };
  cells.forEach((c) => learnObserver.observe(c));
}

// 詳細のスクランブル: 完成したキューブから回すと、表示中の手順のケースになる(ユーザー要望 2026-12-13)。
// 後半は表示中の手順の逆(最初の AUF の括弧も含めて戻す)、前半はその手順を回した後の形を <M,U> 最短で作る手
const lrbTokens = (alg) => u2p(alg).replace(/[()]/g, ' ').trim().split(/\s+/).filter(Boolean);
const lrbScramble = (colors, alg) => {
  const full = fullScramble(colors, lrbTokens(alg));
  return full ? full.join(' ') : lrbTokens(alg).reverse().map(invMove).join(' ');
};
function renderEolrbDetail() {
  const { cfg, list } = learn;
  const idx = learn.detail;
  const c = list[idx];
  const center = learn.center || lrbLearn(cfg).center;
  const p = lrbCaseP(c, center);
  const mem = S.eolrbMem(), lrn = S.eolrbLearning();
  const memIds = eolrbCases().filter((x) => mem[x.id]).map((x) => x.id);
  const lrnIds = eolrbCases().filter((x) => lrn[x.id]).map((x) => x.id);
  const newIds = eolrbCases().filter((x) => !mem[x.id] && !lrn[x.id]).map((x) => x.id);
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="lback" aria-label="一覧へ">‹</button>
      <div style="text-align:center;flex:1"><div style="font-weight:800">EOLRb ・ ${lrbTitle(c)}(${idx + 1} / ${list.length})</div><div class="sub">${esc(lrbSub(c))}</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="dbar"><button class="chip dchip ${center === 'u' ? 'on' : ''}" data-c="u">センターU面 ${c.lenU}手</button><button class="chip dchip ${center === 'd' ? 'on' : ''}" data-c="d">センターD面 ${c.lenD}手</button></div>
    <div class="wide2"><div class="wmain">
    <div id="lscene" class="scene anim-view"></div>
    <div class="lscr"><span class="sub">スクランブル(完成状態から)</span> <span class="mono" id="lscr"></span></div>
    <div class="pager"><button id="lprev" ${idx ? '' : 'disabled'}>‹ 前のケース</button><button id="lnext" ${idx < list.length - 1 ? '' : 'disabled'}>次のケース ›</button></div>
    </div><div class="wside">
    <div class="lmarkrow"><button class="lmbig mem ${mem[c.id] ? 'on' : ''}" id="lmem">${ICON_MEM}<span>覚えた</span><kbd class="kbd">M</kbd></button><button class="lmbig lrn ${lrn[c.id] ? 'on' : ''}" id="llrn">${ICON_LRN}<span>覚え中</span><kbd class="kbd">N</kbd></button></div>
    <div class="lcur"><span class="sub">表示中の手順</span><span class="mono" id="lcur"></span></div><div class="feedback">${lseEoTable(p)}<div class="animhint">キューブをタップすると、途中なら最初の局面に戻して停止、最初の局面なら再生、右の余白で1手進む、左の余白で1手戻る。表の手順をタップするとその手順を再生し、一覧にもその手順を表示します(次回以降も)。キーボード: I K(上下キー)で表の手順を選んで Enter で切替、J L(左右キー)で前後のケース、M で覚えた、N で覚え中、BS で一覧へ、スペースで停止/再生、, . で1手戻る/進む</div></div>
    <button class="btn primary" id="lpractice" style="margin-top:12px">このケースを練習<small>手順入力で、このケースだけをくり返し出題します(AUFとセンターU/Dはランダム)</small></button>
    <button class="btn" id="lpracnew" style="margin-top:8px" ${newIds.length ? '' : 'disabled'}>未確認のケースを練習<small>${newIds.length ? `未確認の${newIds.length}ケースからランダムに出題します。正解したケースは覚え中になります` : '未確認のケースはありません'}</small></button>
    <button class="btn" id="lpraclrn" style="margin-top:8px" ${lrnIds.length ? '' : 'disabled'}>覚え中のケースを練習<small>${lrnIds.length ? `覚え中の${lrnIds.length}ケースからランダムに出題します` : 'まだ覚え中のケースがありません'}</small></button>
    <button class="btn" id="lpracmem" style="margin-top:8px" ${memIds.length ? '' : 'disabled'}>覚えたケースを練習<small>${memIds.length ? `覚えた${memIds.length}ケースからランダムに出題します` : 'まだ覚えたケースがありません'}</small></button>
    </div></div>`;
  const sceneEl = app.querySelector('#lscene');
  const view = newLearnView(sceneEl, 0.48);
  // 裏面の小キューブなし、手順はキューブの下に一覧と同じ形で出す(キューブに重ならないように、ユーザー指定 2026-12-13)
  view.setHints(LRB_HINTS(p.colors));
  const label = document.createElement('div');
  label.className = 'lcap ldcap';
  sceneEl.after(label);
  const play = (alg) => {
    stopLearnPlayers();
    app.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => tr.classList.toggle('playing', tr.dataset.alg === alg));
    app.querySelector('#lscr').textContent = lrbScramble(p.colors, alg);
    app.querySelector('#lcur').textContent = u2p(alg);
    const pl = new Player(view, { label }).load(p.colors, p.highlight, alg);
    learnPlayers.push(pl);
    detailPlay(pl, view);
  };
  // 表の手順をタップすると、その手順を一覧に表示する手順にする(次回以降も、ユーザー要望 2026-12-12)
  const pickRow = (tr) => { S.setEolrbPick(lrbPickKey(c.id, center), lrbKind(tr), tr.dataset.alg); play(tr.dataset.alg); };
  app.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => { tr.onclick = () => pickRow(tr); });
  bindLrbMy(p, pickRow);
  // 一覧で r・R / F 込みに切り替えていたケースは、その手順から再生する
  play(lrbAltAlg(p, lrbPickKey(c.id, center)));
  const go = (d) => { learn.detail = idx + d; render(); window.scrollTo(0, 0); };
  app.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { learn.center = b.dataset.c; render(); }; });
  // mem・lrn は保存データそのものなので、付け外しの前に新しい状態を決めておく
  app.querySelector('#lmem').onclick = () => { const on = !mem[c.id]; S.setEolrbMem(c.id, on); FX.sfxMark('mem', on); render(); };
  app.querySelector('#llrn').onclick = () => { const on = !lrn[c.id]; S.setEolrbLearning(c.id, on); FX.sfxMark('lrn', on); render(); };
  app.querySelector('#lback').onclick = () => { learn.page = pageOf(learn, idx); learn.detail = null; learn.detailStop = undefined; learn.center = null; render(); };
  app.querySelector('#lprev').onclick = () => go(-1);
  app.querySelector('#lnext').onclick = () => go(1);
  const practice = (ids, promote = false) => { stopLearnPlayers(); startQuiz('practice', { ...cfg, menu: 'eolrb', lrbCases: ids, lrbPromote: promote, lrbEo: null }); };
  app.querySelector('#lpractice').onclick = () => practice([c.id]);
  app.querySelector('#lpracnew').onclick = () => { if (newIds.length) practice(newIds, true); };
  app.querySelector('#lpracmem').onclick = () => { if (memIds.length) practice(memIds); };
  app.querySelector('#lpraclrn').onclick = () => { if (lrnIds.length) practice(lrnIds); };
}

// ---------------- 学習: CMLL後のAUF ケース一覧 ----------------
// 2026-12-10: ケース = CMLL ケース(42)。最後の AUF は「なし」で統一(ユーザー指定)= 回した後はコーナーが揃った向き。
// 各ケースは「回す前」と「回した後」のキューブを並べ、答える色の U 面コーナーステッカーを強調する。
// 手順の前の AUF を選ぶと、回す前のキューブがその AUF を戻した向きになる(回した後は同じ)
const FINAL_AUFS = ['', 'U', 'U2', "U'"];
const FACE_JA = { F: '前', R: '右', B: '後', L: '左' };
const AL_MEM = { all: '全部', todo: 'まだ覚えていない', done: '覚えた' };
const aufName = (a) => a || 'なし';
const alLearn = (cfg) => ({
  target: AFTER_TARGETS.includes(cfg.alTarget) ? cfg.alTarget : 'L',
  pre: PRE_AUFS.includes(cfg.alPre) ? cfg.alPre : '',
  finals: [''], // 最後の AUF はなしで統一(ユーザー指定 2026-12-10)
  mem: AL_MEM[cfg.alMem] ? cfg.alMem : 'all',
});
const afterMemId = (c, auf, slot = S.get().settings.algSlot) => `${slot}|${c.name}|${auf}`;
function afterLearnList(cfg) {
  const o = alLearn(cfg), mem = S.afterMem();
  const out = [];
  for (const c of learnCases(cfg)) {
    for (const auf of o.finals) {
      const on = !!mem[afterMemId(c, auf)];
      if (o.mem === 'all' || (o.mem === 'done') === on) out.push({ c, auf });
    }
  }
  return out;
}
function afterLearnLabel(cfg) {
  const o = alLearn(cfg);
  const n = learnCases(cfg).length;
  return [SLOT_NAMES[S.get().settings.algSlot], n === CMLL_CASES.length ? '' : `${n}ケース選択`, `${o.target}面色`, o.pre ? `手順の前に${o.pre}` : '',
    o.mem === 'all' ? '' : AL_MEM[o.mem]].filter(Boolean).join(' ・ ');
}
function afterLearnOpts(cfg) {
  const o = alLearn(cfg), mem = S.afterMem(), st = S.get().settings, slot = st.algSlot;
  const nL = learnCases(cfg).length;
  const nMem = CMLL_CASES.filter((c) => mem[afterMemId(c, '')]).length;
  const chip = (attr, v, on, label) => `<button class="chip ${on ? 'on' : ''}" data-${attr}="${v}">${label}</button>`;
  const scheme = schemeFor(st.up, st.front);
  return `<div class="opt"><span class="sub">手順</span>
      <div class="chips" id="slothome">${Object.entries(SLOT_NAMES).map(([k, v]) => chip('slot', k, slot === k, v)).join('')}</div></div>
    <div class="opt" style="margin-bottom:0"><span class="sub">ケース</span></div>
    <div class="chips" id="sets" data-learn="1">${CMLL_SETS.map((x) => chip('set', x, cfg.lsets.includes(x), x)).join('')}</div>
    <button class="btn" id="pickcases" style="margin:10px 0 12px;padding:11px;font-size:15px">ケースを個別に選ぶ<small>選択中 ${nL} / 42 ケース(手順表と共通)</small></button>
    <div class="opt"><span class="sub">答える色</span>
      <div class="chips" id="altarget">${AFTER_TARGETS.map((f) => chip('t', f, o.target === f, `${f}面色(${COLOR_JA[scheme[FACES.indexOf(f)]]})`)).join('')}</div></div>
    <div class="opt"><span class="sub">手順の前のAUF</span>
      <div class="chips" id="alpre">${PRE_AUFS.map((a) => chip('pre', a, o.pre === a, aufName(a))).join('')}</div></div>
    <div class="opt"><span class="sub">表示するケース</span>
      <div class="chips" id="almem">${Object.entries(AL_MEM).map(([k, v]) => chip('mem', k, o.mem === k, v)).join('')}</div></div>
    <div class="sub">表示するケース: ${afterLearnList(cfg).length}ケース ・ 覚えた ${nMem} / ${CMLL_CASES.length}ケース(${SLOT_NAMES[slot]})</div>
    <div class="sub desc">CMLLの各ケースについて、「回す前」と「回した後」のキューブを並べます。最後のAUFはなしで統一し、回した後はコーナーが揃った向きになります。答える色のU面コーナーステッカーを白枠で強調します。手順の前のAUFを選ぶと、回す前のキューブがその向きになります(そのAUFを回してから手順を回す形)。手順は手順表の${SLOT_NAMES[slot]}の手順です。ケースをタップすると大きく見られ、「覚えた」の印を付けたり、そのケースを練習したりできます。</div>`;
}
function bindAfterLearnOpts(cfg, update) {
  const $ = (q) => app.querySelector(q);
  $('#altarget').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) update({ alTarget: b.dataset.t }); };
  $('#alpre').onclick = (e) => { const b = e.target.closest('[data-pre]'); if (b) update({ alPre: b.dataset.pre }); };
  $('#almem').onclick = (e) => { const b = e.target.closest('[data-mem]'); if (b) update({ alMem: b.dataset.mem }); };
}
// 一覧・詳細の上で強調する色(答える色)をその場で切り替える(ユーザー要望 2026-12-10)。学習の設定にも保存する
function afterTargetChips(cfg) {
  const st = S.get().settings, scheme = schemeFor(st.up, st.front), t = alLearn(cfg).target;
  return `<span class="altchips">${AFTER_TARGETS.map((f) => `<button class="chip dchip altchip ${t === f ? 'on' : ''}" data-t="${f}" style="--c:${COLOR_HEX[scheme[FACES.indexOf(f)]]}"><i></i>${f}</button>`).join('')}</span>`;
}
function bindAfterTargetChips() {
  app.querySelectorAll('.altchip').forEach((b) => {
    b.onclick = () => {
      learn.cfg = { ...learn.cfg, alTarget: b.dataset.t };
      S.setLastPractice({ ...practiceCfg(), alTarget: b.dataset.t });
      render();
    };
  });
}
// 一覧・詳細の 1 ケース分の盤面と説明
function afterItem(cfg, it) {
  const o = alLearn(cfg);
  const alg = parseAlg(algOf(it.c)).join(' ');
  const r = cmllAfterCase(alg, it.auf, o.pre);
  const lc = r.before[centerOf(o.target)];
  const face = r.faceOf(o.target);
  return { ...r, alg, lc, face, text: `${o.target}面色 → ${FACE_JA[face]}(${face}面)`, sub: `最後のAUF ${aufName(it.auf)}` };
}
function afterPairHtml(cls = '') {
  return `<div class="alpair ${cls}"><div class="alhalf"><div class="after-label before">回す前</div></div><span class="alarr">→</span><div class="alhalf"><div class="after-label">回した後</div></div></div>`;
}
// 回す前・回した後のキューブを作る(視点は連動、答える色のステッカーを強調)
function mountAfterPair(el, x, scale) {
  const halves = el.querySelectorAll('.alhalf');
  const views = [x.before, x.after].map((cols, i) => {
    const v = newLearnView(halves[i], scale);
    v.setColors(cols, null);
    v.setEmph(S.get().settings.hideEmph ? null : lStickers(cols, x.lc));
    return v;
  });
  linkViews(views[0], views[1]);
  return views;
}
function renderAfterLearn() {
  stopLearnPlayers();
  if (learn.detail != null) { renderAfterDetail(); return; }
  const { cfg, list } = learn;
  const mem = S.afterMem();
  const pages = Math.max(1, Math.ceil(list.length / LEARN_PER));
  learn.page = Math.max(0, Math.min(learn.page || 0, pages - 1));
  const start = learn.page * LEARN_PER;
  const items = list.slice(start, start + LEARN_PER);
  const pager = (id) => (pages > 1 ? `<div class="pager" id="${id}"><button data-pg="-1" ${learn.page ? '' : 'disabled'}>‹ 前へ</button><span class="sub">${learn.page + 1} / ${pages} ページ</span><button data-pg="1" ${learn.page < pages - 1 ? '' : 'disabled'}>次へ ›</button></div>` : '');
  const xs = items.map((it) => afterItem(cfg, it));
  const emphOn = !S.get().settings.hideEmph;
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="lclose">✕</button>
      <div style="text-align:center;flex:1;min-width:0"><div style="font-weight:800">CMLL 後のAUF</div><div class="sub">${esc(afterLearnLabel(cfg))} ・ ${list.length}ケース</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="dbar">${afterTargetChips(cfg)}<button class="chip dchip ${emphOn ? 'on' : ''}" id="alemph">強調</button></div>
    ${list.length ? '' : '<div class="card sub">条件に合うケースがありません。</div>'}
    ${pager('pgtop')}
    <div class="lgrid algrid">${items.map((it, i) => { const id = afterMemId(it.c, it.auf); return `<div class="lcell" data-i="${i}"><div class="lno"><span>${esc(it.c.name)}</span><button class="lmemb ${mem[id] ? 'on' : ''}" data-id="${esc(id)}">${mem[id] ? '✓ 覚えた' : '覚えた?'}</button></div>${afterPairHtml()}<div class="lcap alcap">${esc(xs[i].text)}</div></div>`; }).join('')}</div>
    ${pager('pgbot')}
    <div class="sub" style="text-align:center;margin-top:6px">ケースをタップすると詳しく見られます。キューブはドラッグで向きを変えられます。</div>`;
  app.querySelector('#lclose').onclick = () => { closeLearnState(); render(); };
  app.querySelector('#alemph').onclick = () => { S.updateSettings({ hideEmph: !S.get().settings.hideEmph }); render(); };
  bindAfterTargetChips();
  app.querySelectorAll('.lmemb').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.id, on = !S.afterMem()[id];
      S.setAfterMem(id, on);
      btn.classList.toggle('on', on);
      btn.textContent = on ? '✓ 覚えた' : '覚えた?';
    };
  });
  app.querySelectorAll('.pager').forEach((el) => {
    el.onclick = (e) => { const b = e.target.closest('[data-pg]'); if (b) { learn.page += Number(b.dataset.pg); renderAfterLearn(); window.scrollTo(0, 0); } };
  });
  app.querySelectorAll('.lcell').forEach((cell, i) => {
    const views = mountAfterPair(cell.querySelector('.alpair'), xs[i], 0.62);
    const open = () => { learn.detail = start + i; render(); window.scrollTo(0, 0); };
    views.forEach((v) => { v.onTap = open; });
    cell.querySelector('.alcap').onclick = open;
  });
}
function renderAfterDetail() {
  const { cfg, list } = learn;
  const idx = learn.detail;
  const it = list[idx];
  const o = alLearn(cfg);
  const x = afterItem(cfg, it);
  const id = afterMemId(it.c, it.auf);
  const mem = S.afterMem();
  const memPairs = CMLL_CASES.filter((c) => mem[afterMemId(c, '')]).map((c) => [c.name, '']);
  const full = [o.pre, x.alg].filter(Boolean).join(' ');
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="lback" aria-label="一覧へ">‹</button>
      <div style="text-align:center;flex:1"><div style="font-weight:800">CMLL 後のAUF ・ ${esc(it.c.name)}(${idx + 1} / ${list.length})</div><div class="sub">${esc(x.sub)} ・ ${SLOT_NAMES[S.get().settings.algSlot]}の手順</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="dbar">${afterTargetChips(cfg)}<button class="chip dchip ${S.get().settings.hideEmph ? '' : 'on'}" id="alemph">強調</button></div>
    <div class="wide2"><div class="wmain">
    ${afterPairHtml('big')}
    <div class="pager"><button id="lprev" ${idx ? '' : 'disabled'}>‹ 前のケース</button><button id="lnext" ${idx < list.length - 1 ? '' : 'disabled'}>次のケース ›</button></div>
    </div><div class="wside">
    <div class="card"><div class="row" style="gap:10px">${caseDiagram(it.c)}<div style="min-width:0"><b>${esc(x.text)}</b><div class="sub">${esc(x.sub)}${o.pre ? ` ・ 手順の前に ${esc(o.pre)}` : ''}</div><div class="mono algtext">${esc(full)}</div></div></div></div>
    <button class="btn ${mem[id] ? 'primary' : ''}" id="lmem" style="margin:12px 0;padding:11px;font-size:15px">${mem[id] ? '✓ 覚えた(タップで外す)' : '覚えた印を付ける'}</button>
    <div id="lscene" class="scene anim-view"></div>
    <div class="animhint">回す前から手順を回すアニメーションです。キューブをタップすると、途中なら最初の局面に戻して停止、最初の局面なら再生、右の余白で1手進む、左の余白で1手戻る</div>
    <button class="btn primary" id="lpractice" style="margin-top:12px">このケースを練習<small>CMLL後のAUFで、このケースだけをくり返し出題します</small></button>
    <button class="btn" id="lpracmem" style="margin-top:8px" ${memPairs.length ? '' : 'disabled'}>覚えたケースを練習<small>${memPairs.length ? `覚えた${memPairs.length}ケースからランダムに出題します` : 'まだ覚えたケースがありません'}</small></button>
    </div></div>`;
  mountAfterPair(app.querySelector('.alpair'), x, 0.6);
  const sceneEl = app.querySelector('#lscene');
  const view = newLearnView(sceneEl, 0.48);
  const label = document.createElement('div');
  label.className = 'anim-label';
  sceneEl.appendChild(label);
  const pl = new Player(view, { label }).load(x.before, null, full);
  learnPlayers.push(pl);
  detailPlay(pl, view);
  const go = (d) => { learn.detail = idx + d; render(); window.scrollTo(0, 0); };
  app.querySelector('#alemph').onclick = () => { S.updateSettings({ hideEmph: !S.get().settings.hideEmph }); render(); };
  bindAfterTargetChips();
  app.querySelector('#lmem').onclick = () => { S.setAfterMem(id, !mem[id]); render(); };
  app.querySelector('#lback').onclick = () => { learn.page = Math.floor(idx / LEARN_PER); learn.detail = null; learn.detailStop = undefined; render(); };
  app.querySelector('#lprev').onclick = () => go(-1);
  app.querySelector('#lnext').onclick = () => go(1);
  // 練習: 手順の前の AUF が「なし」なら AUF なし、それ以外は AUF ランダム(その前 AUF だけ)。答える色は学習で選んだ色
  const practice = (pairs) => {
    stopLearnPlayers();
    startQuiz('practice', { ...cfg, menu: 'cmll', kind: 'after', auf: o.pre ? 'random' : 'none', afterPreAufs: o.pre ? [o.pre] : PRE_AUFS, afterTargets: [o.target], afterPairs: pairs, sets: [...CMLL_SETS], excluded: [] });
  };
  app.querySelector('#lpractice').onclick = () => practice([[it.c.name, it.auf]]);
  app.querySelector('#lpracmem').onclick = () => { if (memPairs.length) practice(memPairs); };
}

// ---------------- 記録(日ごとの練習の履歴) ----------------
// 記録のキーを「分類 項目」にまとめる(AUF・片手/両手などの細かい違いは分けない)
const HIST_CAT = [[/^cmllEo/, 'CMLL EO'], [/^cmllAfter/, 'CMLL AUF'], [/^cmllEdge/, 'CMLL UL/UR'], [/^cmllSolve/, 'CMLL 揃える'], [/^cmll/, 'CMLL 手順'],
  [/^sbSolve$/, 'SB 手順入力'], [/^sbSq$/, 'SB 手数当て'], [/^lseEo$/, 'LSE EO'], [/^eolrb$/, 'LSE EOLRb'], [/^eolr$/, 'LSE EOLR']];
const histCatOf = (drill) => (HIST_CAT.find(([re]) => re.test(drill)) || [null, drill])[1];
function dayItems(d) {
  const out = new Map();
  if (!d) return out;
  for (const [dr, p] of Object.entries(d.practice)) {
    const n = p.n + p.testN;
    if (n) out.set(histCatOf(dr), (out.get(histCatOf(dr)) || 0) + n);
  }
  return out;
}
const dayCount = (d) => [...dayItems(d).values()].reduce((a, x) => a + x, 0);
// 学習で「覚えた」の印を付けたケースを、印を付けた日ごとに数える(印の時刻から作る。外すと記録からも消える)
const MEM_CAT = [['LSE EOLRb', () => S.eolrbMem()], ['CMLL AUF', () => S.afterMem()]];
function memByDay() {
  const out = new Map();
  for (const [cat, get] of MEM_CAT) {
    for (const t of Object.values(get())) {
      const k = S.dayKey(new Date(t));
      const m = out.get(k) || new Map();
      m.set(cat, (m.get(cat) || 0) + 1);
      out.set(k, m);
    }
  }
  return out;
}

function renderHistory() {
  const data = S.get();
  const todayK = S.dayKey();
  const now = new Date();
  const weeks = 17;
  const start = S.addDays(todayK, -(weeks - 1) * 7 - now.getDay());
  let cells = '';
  const mems = memByDay();
  for (let i = 0; i < weeks * 7; i++) {
    const k = S.addDays(start, i);
    if (k > todayK) { cells += '<i style="visibility:hidden"></i>'; continue; }
    const n = dayCount(data.days[k]) + (mems.has(k) ? 1 : 0);
    const lvl = n === 0 ? '' : n < 10 ? 'l1' : n < 20 ? 'l2' : n < 40 ? 'l3' : 'l4';
    cells += `<i data-d="${k}" class="${lvl} ${k === selectedDay ? 'sel' : ''}"></i>`;
  }
  const items = dayItems(data.days[selectedDay]);
  const total = [...items.values()].reduce((a, x) => a + x, 0);
  const mem = mems.get(selectedDay) || new Map();
  const memTotal = [...mem.values()].reduce((a, x) => a + x, 0);
  const memTable = memTotal ? `<table style="margin-top:${total ? 14 : 0}px"><tr><th>覚えたケース</th><th class="r">ケース数</th></tr>
      ${[...mem.entries()].map(([k, n]) => `<tr><td>${esc(k)}</td><td class="r">${n}ケース</td></tr>`).join('')}
      ${mem.size > 1 ? `<tr class="total"><td><b>合計</b></td><td class="r"><b>${memTotal}ケース</b></td></tr>` : ''}</table>` : '';
  app.innerHTML = `<h1>記録</h1>
    <div class="card"><div class="row between sub" style="margin-bottom:8px"><span>直近${weeks}週間</span><span>色が濃いほど多く練習した日</span></div><div class="heat" id="heat">${cells}</div></div>
    <h2>${selectedDay.replace(/-/g, '/')}${selectedDay === todayK ? '(今日)' : ''}</h2>
    <div class="card">${total ? `<table><tr><th>練習した項目</th><th class="r">問題数</th></tr>
      ${[...items.entries()].map(([k, n]) => `<tr><td>${esc(k)}</td><td class="r">${n}問</td></tr>`).join('')}
      <tr class="total"><td><b>合計</b></td><td class="r"><b>${total}問</b></td></tr></table>` : ''}${memTable}${total || memTotal ? '' : '<div class="empty">この日の練習はありません</div>'}</div>`;
  app.querySelector('#heat').onclick = (e) => { const c = e.target.closest('[data-d]'); if (c) { selectedDay = c.dataset.d; renderHistory(); } };
}

// ---------------- SB 検索 ----------------
// square の 3 ピースそれぞれの R 面ステッカーの位置を 3D キューブのタップで指定し、そのケースの最短手順を出す。
// 3 つとも指定したらケースが 1 つに決まる。指定していないピースがあれば、条件に合うケースを一覧(SB 学習の一覧)で見られる
const SEARCH_KEYS = ['dr', 'e2', 'co'];
function openSearch(cfg) {
  learn = { mode: 'search', cfg, side: cfg.sbSide === 'back' ? 'back' : 'front', place: { dr: null, e2: null, co: null }, active: 'dr', paused: true };
  render();
}
// ボタンに収まるよう短く書く
const oriText = (k, ori) => ({ good: k === 'co' ? '向き○' : 'EO○', bad: 'EO×', cw: '時計回り', ccw: '反時計回り' })[ori];
// 指定したピースだけの条件で SB 学習の一覧を開くための設定
function searchListCfg(s, info) {
  const on = SEARCH_KEYS.filter((k) => info[k]);
  return {
    ...s.cfg, menu: 'sbLearn', sbSide: s.side, sbBy: 'dr', sbPick: on.length ? on : ['dr'],
    sbDr: info.dr ? [info.dr.pos] : [...DR_POSITIONS], sbOri: info.dr ? info.dr.ori : 'any',
    sbE2: info.e2 ? [info.e2.pos] : [...DR_POSITIONS], sbE2Ori: info.e2 ? info.e2.ori : 'any',
    sbCo: info.co ? [info.co.pos] : [...CORNER_POSITIONS], sbCoOri: info.co ? info.co.ori : 'any',
  };
}

function renderSearch() {
  stopLearnPlayers();
  const s = learn;
  const st = S.get().settings;
  const rCol = COLOR_JA[schemeFor(st.up, st.front)[1]];
  app.innerHTML = `
    <div class="quiz-top">
      <button class="x" id="sclose">✕</button>
      <div style="text-align:center;flex:1;min-width:0"><div style="font-weight:800">SS ・ キューブで指定</div><div class="sub">R面の色(${rCol})のステッカーの位置をタップ</div></div>
      <div style="width:40px"></div>
    </div>
    <div class="wide2"><div class="wmain">
    <div class="chips sside" id="sside">${Object.entries(SQ_LABEL).map(([k, v]) => `<button class="chip" data-side="${k}">${v}</button>`).join('')}</div>
    <div class="spieces" id="spieces"></div>
    <div class="dbar"><button class="chip dchip" id="sreset">リセット</button></div>
    <div id="sscene" class="scene searchscene"></div>
    <div class="sub shint" id="shint"></div>
    </div><div class="wside"><div id="sres"></div></div></div>`;
  const view = newLearnView(app.querySelector('#sscene'), 0.5);
  view.allowHideD = false; // 指定用のキューブは常に D 面の色も見せる
  if (s.view) view.setView(...s.view);
  view.showBack(st.showBack !== false);
  s.editor = view;
  view.onTapSticker = (i) => {
    const piece = SEARCH_PIECES[s.side][s.active];
    if (!sbPlaceSpots(piece).includes(i)) { toast(`${pieceName(s.active, s.side)}のR面はそこには来ません(点線の場所をタップ)`); return; }
    // 同じ場所にある別のピースは外す
    for (const k of SEARCH_KEYS) if (k !== s.active && s.place[k] != null && slotOf(s.place[k]) === slotOf(i)) s.place[k] = null;
    s.place[s.active] = i;
    const next = SEARCH_KEYS.find((k) => s.place[k] == null);
    if (next) s.active = next;
    refreshSearch();
  };
  app.querySelector('#sclose').onclick = () => { closeLearnState(); render(); };
  app.querySelector('#sreset').onclick = () => { s.place = { dr: null, e2: null, co: null }; s.active = 'dr'; refreshSearch(); };
  app.querySelector('#sside').onclick = (e) => {
    const b = e.target.closest('[data-side]');
    if (!b || b.dataset.side === s.side) return;
    // DR エッジはそのまま。もう一つのエッジとコーナーは別のピースになるので外す
    s.side = b.dataset.side;
    s.place.e2 = s.place.co = null;
    if (s.place.dr != null) s.active = 'e2';
    refreshSearch();
  };
  app.querySelector('#spieces').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { s.active = b.dataset.k; refreshSearch(); } };
  refreshSearch();
}

function refreshSearch() {
  stopLearnPlayers();
  const s = learn;
  const r = sbSearch(s.side, s.place);
  const view = s.editor;
  s.view = [view.pitch, view.yaw];
  app.querySelectorAll('#sside [data-side]').forEach((b) => b.classList.toggle('on', b.dataset.side === s.side));
  app.querySelector('#spieces').innerHTML = SEARCH_KEYS.map((k) => {
    const i = r.info[k];
    return `<button class="spiece ${s.active === k ? 'on' : ''} ${i ? 'set' : ''}" data-k="${k}"><b>${pieceName(k, s.side)}</b><span>${i ? `${i.pos} ・ ${oriText(k, i.ori)}` : '未指定'}</span></button>`;
  }).join('');
  view.setColors(r.colors, r.highlight);
  view.setMarks(new Set(sbPlaceSpots(SEARCH_PIECES[s.side][s.active])));
  app.querySelector('#shint').textContent = `${pieceName(s.active, s.side)}のR面のステッカーがある場所をタップ(点線の場所に置けます)。ドラッグで回せます。`;
  const res = app.querySelector('#sres');
  if (r.id == null) {
    const lcfg = searchListCfg(s, r.info);
    const n = learnList(lcfg).length;
    const placed = SEARCH_KEYS.filter((k) => r.info[k]).length;
    res.innerHTML = `<div class="card sres"><div class="sub">${placed ? `あと${3 - placed}つ指定するとケースが1つに決まります。` : '3つのピースを指定するとケースが1つに決まります。'}</div>
      <button class="btn" id="slist" ${n ? '' : 'disabled'}>今の指定に合うケースを一覧で見る<small>${n}ケース(最短2手以上)</small></button></div>`;
    app.querySelector('#slist').onclick = () => {
      const from = learn;
      learn = { cfg: lcfg, list: learnList(lcfg), page: 0, detail: null, from, paused: true };
      render();
    };
    return;
  }
  if (!r.stm) {
    res.innerHTML = '<div class="card sres"><b>squareは揃っています(0手)。</b></div>';
    return;
  }
  const p = sbCaseProblem(r.side, r.id);
  const rec = (S.get().sbCaseStats || {})[`${r.side}#${r.id}`];
  res.innerHTML = `
    <div class="card sres">
      <div class="row between"><b>${SQ_LABEL[r.side]} ・ 最短 QSTM ${r.qstm}手 / STM ${r.stm}手</b>${showDChip()}</div>
      <div id="sanim" class="scene anim-view"></div>
      <div class="sub lrec">${rec ? `このケースの練習: ${rec.n}回 ・ 正解 ${rec.correct}回(${pct(rec.correct, rec.n)}%)` : 'このケースはまだ練習していません'}</div>
      <div class="feedback">${sbTable(p)}<div class="animhint">キューブをタップすると、途中なら最初の局面に戻して停止、最初の局面なら再生、右の余白で1手進む、左の余白で1手戻る。表の手順をタップするとその手順を再生します</div></div>
      <button class="btn primary" id="spractice" style="margin-top:12px">このケースを練習<small>手順入力で、このケースだけをくり返し出題します</small></button>
    </div>`;
  const sceneEl = res.querySelector('#sanim');
  const av = newLearnView(sceneEl, 0.48);
  const label = document.createElement('div');
  label.className = 'anim-label';
  sceneEl.appendChild(label);
  const play = (alg) => {
    stopLearnPlayers();
    res.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => tr.classList.toggle('playing', tr.dataset.alg === alg));
    const pl = new Player(av, { label }).load(p.colors, p.highlight, alg);
    learnPlayers.push(pl);
    detailPlay(pl, av);
  };
  res.querySelectorAll('.soltab tr[data-alg]').forEach((tr) => { tr.onclick = () => play(tr.dataset.alg); });
  play(res.querySelector('.soltab tr[data-alg]').dataset.alg);
  res.querySelector('#showd').onclick = () => { setShowD(!!S.get().settings.hideD); refreshSearch(); };
  res.querySelector('#spractice').onclick = () => {
    stopLearnPlayers();
    startQuiz('practice', { ...s.cfg, menu: 'sbSolve', sbSide: r.side, caseNo: r.id });
  };
}

// ---------------- 記録 ----------------
let algView = 'two';
let algSetFilter = 'all';

// ケースの上面図(上面+側面の上段。エッジは灰色)
function caseDiagram(c) {
  const st = applyAlg(solved(), c.inv);
  const s = S.get().settings;
  const scheme = schemeFor(s.up, s.front);
  const col = (i) => COLOR_HEX[scheme[st[i]]];
  const gray = '#3a3f4b';
  const U = 18, T = 7, G = 2;
  const o = T + G;
  let out = '';
  const rect = (x, y, w, h, fill) => { out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${fill}"/>`; };
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
    const i = r * 3 + k;
    const corner = r !== 1 && k !== 1;
    rect(o + k * (U + G), o + r * (U + G), U, U, corner || i === 4 ? col(i) : gray);
  }
  const far = o + 3 * (U + G);
  for (let j = 0; j < 3; j++) {
    const corner = j !== 1;
    rect(o + j * (U + G), far, U, T, corner ? col(18 + j) : gray); // F
    rect(o + (2 - j) * (U + G), 0, U, T, corner ? col(45 + j) : gray); // B
    rect(0, o + j * (U + G), T, U, corner ? col(36 + j) : gray); // L
    rect(far, o + (2 - j) * (U + G), T, U, corner ? col(9 + j) : gray); // R
  }
  const size = far + T;
  return `<svg width="62" height="62" viewBox="0 0 ${size} ${size}">${out}</svg>`;
}

let algPage = 'list'; // 'list' = 手順表, 'eo' = EO遷移
const algPageSeg = () => `<div class="seg" id="apage">${[['list', '手順表'], ['eo', 'EO遷移']].map(([k, v]) => `<button data-p="${k}" class="${algPage === k ? 'on' : ''}">${v}</button>`).join('')}</div>`;
const bindAlgPage = () => { app.querySelector('#apage').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b && b.dataset.p !== algPage) { algPage = b.dataset.p; renderAlgs(); } }; };

function renderAlgs() {
  const slot = S.get().settings.algSlot;
  const cases = CMLL_CASES.filter((c) => algSetFilter === 'all' || c.set === algSetFilter);
  const customN = CMLL_CASES.filter((c) => S.customAlg(c.name, algView)).length;
  app.innerHTML = `<div class="row" style="gap:8px;margin-bottom:10px"><button class="x" id="algback" aria-label="設定へ">‹</button><h1 style="margin:0">CMLL 手順表</h1></div>
    <div class="card">
      <div class="row between"><span>出題に使う手順</span>
        <div class="chips" id="slot">${Object.entries(SLOT_NAMES).map(([k, v]) => `<button class="chip ${slot === k ? 'on' : ''}" data-slot="${k}">${v}</button>`).join('')}</div></div>
      <div class="sub" style="margin-top:8px">手順は自由に貼り替えられます。貼り付けた手順は、そのケースが本当に解けるかを自動で確かめます。</div>
    </div>
    <div class="seg" id="aview">${Object.entries(SLOT_NAMES).map(([k, v]) => `<button data-v="${k}" class="${algView === k ? 'on' : ''}">${v}用の手順</button>`).join('')}</div>
    <div class="row between" style="margin-bottom:10px">
      <select id="afilter">${['all', ...CMLL_SETS].map((x) => `<option value="${x}" ${algSetFilter === x ? 'selected' : ''}>${x === 'all' ? '全セット' : x}</option>`).join('')}</select>
      <button class="chip" id="bulk">まとめて貼り付け</button>
    </div>
    <div class="sub" style="margin-bottom:8px">自分の手順: ${customN} / 42 ケース(残りは初期手順)</div>
    <div class="card" style="padding:4px 12px">${cases.map((c) => {
      const mine = S.customAlg(c.name, algView);
      return `<button class="algrow" data-case="${esc(c.name)}">${caseDiagram(c)}
        <div style="flex:1;min-width:0"><div class="sub"><b style="color:var(--text)">${c.set}</b>${mine ? ' ・ <span style="color:var(--accent)">自分の手順</span>' : ' ・ 初期手順'}</div>
        <div class="mono algtext">${esc(mine || c.alg)}</div></div><span class="sub">✎</span></button>`;
    }).join('')}</div>`;
  app.querySelector('#slot').onclick = (e) => { const b = e.target.closest('[data-slot]'); if (b) { S.updateSettings({ algSlot: b.dataset.slot }); renderAlgs(); } };
  app.querySelector('#aview').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { algView = b.dataset.v; renderAlgs(); } };
  app.querySelector('#afilter').onchange = (e) => { algSetFilter = e.target.value; renderAlgs(); };
  app.querySelector('#bulk').onclick = openBulkPaste;
  app.querySelector('#algback').onclick = () => { settingsPage = null; render(); };
  app.querySelectorAll('.algrow').forEach((b) => { b.onclick = () => openAlgEditor(CMLL_CASES.find((c) => c.name === b.dataset.case)); });
}

// ---------------- EO遷移(CMLL 手順ごとに、回す前の EO → 回した後の EO) ----------------
// 図は「CMLL後のEO」の入力と同じ向き: 上から見た U 面(上=後ろ UB)、D 面のエッジは右に 後ろ(DB)→前(DF)
const EO_AUFS = ['', 'U', 'U2', "U'"];
const eoUi = { slot: null, auf: '', view: 'case', open: false };
const PI = Object.fromEntries(LSE_POS.map((p, k) => [p, k]));
const eoActOf = (c, slot, auf) => eoAction(`${auf} ${algFor(c, slot)}`);
// 作用で動く・反転するエッジ(LSE_POS の番号)
const eoMoved = (a) => LSE_POS.map((_, k) => k).filter((k) => a.src[k] !== k || a.flip[k]);
const usesD = (ks) => ks.includes(PI.DF) || ks.includes(PI.DB);
// 小さな十字の図。v[k] = 1(✕) / 0(○) / null(関係なし)
function eoMini(v, withD) {
  const c = (pos) => { const x = v[PI[pos]]; return `<i class="${x == null ? 'na' : x ? 'x' : 'o'}">${x == null ? '・' : x ? '✕' : '○'}</i>`; };
  return `<span class="eomini${withD ? ' d' : ''}"><i class="e"></i>${c('UB')}<i class="e"></i>${withD ? c('DB') : ''}${c('UL')}<i class="e c">U</i>${c('UR')}${withD ? '<i class="e c">D</i>' : ''}<i class="e"></i>${c('UF')}<i class="e"></i>${withD ? c('DF') : ''}</span>`;
}
// 動くエッジの○✕の全パターン → 回した後(6 本すべて関係するときは、✕の数が偶数のものだけ)
function eoTransitions(a) {
  const ks = eoMoved(a);
  const rows = [];
  for (let m = 0; m < 1 << ks.length; m++) {
    const bad = LSE_POS.map(() => 0);
    ks.forEach((k, i) => { bad[k] = (m >> i) & 1; });
    const n = bad.reduce((x, y) => x + y, 0);
    if (ks.length === 6 && n % 2) continue;
    const after = eoApply(a, bad);
    const show = (arr) => LSE_POS.map((_, k) => (ks.includes(k) ? arr[k] : null));
    rows.push({ n, before: show(bad), after: show(after), key: ks.map((k) => bad[k]).join('') });
  }
  return rows.sort((x, y) => x.n - y.n || (x.key < y.key ? -1 : 1));
}
function eoRule(a) {
  const ks = eoMoved(a);
  if (!ks.length) return '<span class="sub">エッジの向きは変わりません(エッジも動きません)</span>';
  const fl = ks.filter((k) => a.flip[k]).map((k) => LSE_POS[k]);
  const mv = ks.map((k) => `<span class="nowrap">${LSE_POS[a.src[k]]}→${LSE_POS[k]}${a.flip[k] ? '<b class="ng">反転</b>' : ''}</span>`).join(' ');
  return `<div class="eorule"><div><span class="sub">全部○なら✕になる:</span> <b>${fl.length ? fl.join(' ') : 'なし'}</b></div><div class="mono">${mv}</div></div>`;
}
function eoTable(a) {
  const ks = eoMoved(a);
  if (!ks.length) return '';
  const d = usesD(ks);
  const rows = eoTransitions(a);
  return `<details class="eotbl"${eoUi.open ? ' open' : ''}><summary>遷移表(${rows.length}通り)</summary>
    <div class="eopairs${d ? ' d' : ''}">${rows.map((r) => `<div class="eop">${eoMini(r.before, d)}<span class="arr">→</span>${eoMini(r.after, d)}</div>`).join('')}</div></details>`;
}
const eoCaseHead = (c, slot, extra = '') => `<div class="row" style="gap:10px">${caseDiagram(c)}<div style="min-width:0"><b>${c.set}</b>${extra}<div class="mono algtext">${esc(algFor(c, slot))}</div></div></div>`;

function renderEoTable() {
  eoUi.slot ||= S.get().settings.algSlot;
  const slot = eoUi.slot;
  const cases = CMLL_CASES.filter((c) => algSetFilter === 'all' || c.set === algSetFilter);
  const chips = (id, list, cur, attr) => `<div class="chips" id="${id}">${list.map(([k, v]) => `<button class="chip ${cur === k ? 'on' : ''}" data-${attr}="${k}">${v}</button>`).join('')}</div>`;
  const aufChips = chips('eoauf', EO_AUFS.map((a) => [a, a || 'なし']), eoUi.auf, 'a');
  let body = '';
  if (eoUi.view === 'case') {
    body = cases.map((c) => {
      const a = eoActOf(c, slot, eoUi.auf);
      return `<div class="card">${eoCaseHead(c, slot)}${a ? eoRule(a) + eoTable(a) : '<div class="sub">この手順は読み取れませんでした</div>'}</div>`;
    }).join('');
  } else {
    const groups = new Map();
    for (const c of cases) {
      const a = eoActOf(c, slot, eoUi.auf);
      if (!a) continue;
      const key = eoActionKey(a);
      if (!groups.has(key)) groups.set(key, { a, members: [] });
      groups.get(key).members.push({ c, a });
    }
    const list = [...groups.values()].sort((x, y) => y.members.length - x.members.length);
    const multi = list.filter((g) => g.members.length > 1);
    const single = list.filter((g) => g.members.length === 1);
    const groupCard = (g, i) => `<div class="card"><div class="row between"><b>グループ ${i + 1}</b><span class="sub">${g.members.length}ケース</span></div>${eoRule(g.a)}
      ${g.members.map((m) => `<div class="eomem">${eoCaseHead(m.c, slot)}</div>`).join('')}${eoTable(g.a)}</div>`;
    body = `<div class="sub" style="margin-bottom:8px">${list.length}グループ(2ケース以上: ${multi.length}、単独: ${single.length})</div>
      ${multi.map(groupCard).join('')}
      ${single.length ? `<details class="card"><summary>ほかと同じにならないケース(${single.length})</summary>${single.map((g, i) => groupCard(g, multi.length + i)).join('')}</details>` : ''}`;
  }
  app.innerHTML = `<h1>CMLL 手順表</h1>
    ${algPageSeg()}
    <div class="card">
      <div class="sub" style="margin-bottom:8px">CMLL の手順を回すと、LSE の6本のエッジ(UB UL UR UF DF DB)の向きがどう変わるかの一覧です。○=向きが揃っている、✕=揃っていない、・=その手順では動かないエッジ。図は上から見たU面(上が後ろ)で、DF・DB が動く手順だけ右に D 面のエッジ(上が DB)を出します。</div>
      <div class="row between"><span>手順</span>${chips('eoslot', Object.entries(SLOT_NAMES), slot, 's')}</div>
      <div class="row between" style="margin-top:8px"><span>表示</span>${chips('eoview', [['case', 'ケースごと'], ['group', 'グループ']], eoUi.view, 'v')}</div>
      ${eoUi.view === 'group' ? '<div class="sub" style="margin-top:8px">遷移表が完全に同じ手順(どの○✕から回しても、回した後が同じになる手順)をまとめて表示します。</div>' : ''}
      <div class="row between" style="margin-top:8px"><span>手順の前のAUF</span>${aufChips}</div>
    </div>
    <div class="row between" style="margin-bottom:10px">
      <select id="afilter">${['all', ...CMLL_SETS].map((x) => `<option value="${x}" ${algSetFilter === x ? 'selected' : ''}>${x === 'all' ? '全セット' : x}</option>`).join('')}</select>
      ${`<button class="chip" id="eoopen">${eoUi.open ? '遷移表をすべて閉じる' : '遷移表をすべて開く'}</button>`}
    </div>
    ${body}`;
  bindAlgPage();
  const on = (id, attr, fn) => { const el = app.querySelector(`#${id}`); if (el) el.onclick = (e) => { const b = e.target.closest(`[data-${attr}]`); if (b) { fn(b.dataset[attr]); renderAlgs(); } }; };
  on('eoslot', 's', (v) => { eoUi.slot = v; });
  on('eoview', 'v', (v) => { eoUi.view = v; });
  on('eoauf', 'a', (v) => { eoUi.auf = v; });
  app.querySelector('#afilter').onchange = (e) => { algSetFilter = e.target.value; renderAlgs(); };
  const op = app.querySelector('#eoopen');
  if (op) op.onclick = () => { eoUi.open = !eoUi.open; app.querySelectorAll('details.eotbl').forEach((d) => { d.open = eoUi.open; }); op.textContent = eoUi.open ? '遷移表をすべて閉じる' : '遷移表をすべて開く'; };
}

// 確認や編集のシートは演出のポップアップとは別の場所に出す(同じ場所だと、出ているポップアップを消してしまい、その後のポップアップが出なくなる)
const sheetRoot = document.createElement('div');
document.body.appendChild(sheetRoot);
function openSheet(html, bind) {
  sheetRoot.innerHTML = `<div class="modal-bg"><div class="modal" style="text-align:left">${html}</div></div>`;
  const close = () => { sheetRoot.innerHTML = ''; };
  bind(sheetRoot.querySelector('.modal'), close);
}

// confirm() はホーム画面アプリや埋め込み表示で使えないことがあるため、画面内で確認する
function askConfirm(title, body, yesLabel, onYes) {
  openSheet(`<h3>${esc(title)}</h3><div class="sub" style="margin-bottom:14px">${esc(body)}</div>
    <button class="btn" id="yes" style="color:var(--ng)">${esc(yesLabel)}</button><button class="btn" id="no">やめる</button>`,
  (el, close) => {
    el.querySelector('#yes').onclick = () => { close(); onYes(); };
    el.querySelector('#no').onclick = close;
  });
}

function openAlgEditor(c) {
  const mine = S.customAlg(c.name, algView);
  openSheet(`<div class="row">${caseDiagram(c)}<div><h3 style="margin:0">${c.set}</h3><div class="sub">${SLOT_NAMES[algView]}用の手順</div></div></div>
    <textarea id="alg" class="algin" rows="3" placeholder="例: R U R' U R U2 R'">${esc(mine || c.alg)}</textarea>
    <div class="sub" id="msg" style="min-height:20px;margin:6px 0 10px">初期手順: <span class="mono">${esc(c.alg)}</span></div>
    <button class="btn primary" id="save">保存</button>
    <div class="row"><button class="btn" id="def" style="flex:1">初期手順に戻す</button><button class="btn" id="cancel" style="flex:1">閉じる</button></div>`,
  (el, close) => {
    const msg = el.querySelector('#msg');
    el.querySelector('#save').onclick = () => {
      const text = el.querySelector('#alg').value.trim();
      const r = identifyCmll(text);
      if (r.error || !solvesCase(c, r.moves)) {
        msg.innerHTML = `<span style="color:var(--ng)">⚠ ${esc(r.error || `このケースではなく ${r.case.set} の別ケースを解く手順です`)}</span>`;
        return;
      }
      S.setCustomAlg(c.name, algView, text === c.alg ? null : text);
      close();
      toast('保存しました');
      renderAlgs();
    };
    el.querySelector('#def').onclick = () => { S.setCustomAlg(c.name, algView, null); close(); renderAlgs(); };
    el.querySelector('#cancel').onclick = close;
  });
}

// 1 行 1 手順で貼り付けると、どのケースの手順かを自動で判定して登録する
function openBulkPaste() {
  openSheet(`<h3>まとめて貼り付け(${SLOT_NAMES[algView]}用)</h3>
    <div class="sub">1行に1手順ずつ貼り付けてください。どのケースの手順かは自動で判定します。順番は自由です。「Pi1: 手順」のようにコロンの前の見出しや、スプレッドシートからのコピー(最後の列を手順として読みます)、括弧も大丈夫です。</div>
    <textarea id="bulkin" class="algin" rows="9" placeholder="R U R' U R U2 R'&#10;F R U R' U' F'&#10;..."></textarea>
    <div id="bulkres" class="sub" style="margin:8px 0;max-height:30vh;overflow:auto"></div>
    <button class="btn primary" id="check">判定して登録</button>
    <button class="btn" id="cancel">閉じる</button>`,
  (el, close) => {
    el.querySelector('#cancel').onclick = () => { close(); renderAlgs(); };
    el.querySelector('#check').onclick = () => {
      const lines = el.querySelector('#bulkin').value.split(/\n/).map((l) => l.trim()).filter(Boolean);
      const done = [], bad = [], seen = new Set();
      for (const line of lines) {
        // 見出し(「Pi 1:」やスプレッドシートの列)を取り除く
        const text = line.split(/[:：\t]/).map((x) => x.trim()).filter(Boolean).pop();
        const r = identifyCmll(text);
        if (r.error) { bad.push(`${line} … ${r.error}`); continue; }
        S.setCustomAlg(r.case.name, algView, text === r.case.alg ? null : text);
        done.push(`${r.case.set}: ${text}${seen.has(r.case.name) ? '(同じケースの前の行を上書き)' : ''}`);
        seen.add(r.case.name);
      }
      el.querySelector('#bulkres').innerHTML = `<div style="color:var(--ok)">${done.length}件 登録しました</div>${done.map((d) => `<div class="mono">✓ ${esc(d)}</div>`).join('')}
        ${bad.length ? `<div style="color:var(--ng);margin-top:6px">${bad.length}件 登録できませんでした</div>${bad.map((d) => `<div class="mono">✗ ${esc(d)}</div>`).join('')}` : ''}`;
      el.querySelector('#bulkin').value = bad.map((b) => b.split(' … ')[0]).join('\n');
    };
  });
}

// ---------------- 設定 ----------------
const COLORS = ['white', 'yellow', 'green', 'blue', 'red', 'orange'];
function renderSettings() {
  const s = S.get().settings;
  const fronts = COLORS.filter((c) => ORIENTATIONS.has(`${s.up}-${c}`));
  const scheme = ORIENTATIONS.get(`${s.up}-${s.front}`);
  app.innerHTML = `<h1>設定</h1>
    <div class="card">
      <label class="set"><span>上面の色</span><select id="up">${COLORS.map((c) => `<option value="${c}" ${c === s.up ? 'selected' : ''}>${COLOR_JA[c]}</option>`).join('')}</select></label>
      <label class="set"><span>前面の色</span><select id="front">${fronts.map((c) => `<option value="${c}" ${c === s.front ? 'selected' : ''}>${COLOR_JA[c]}</option>`).join('')}</select></label>
      <div class="sub" style="padding-top:8px">この持ち方だと 左=${COLOR_JA[scheme[4]]} / 右=${COLOR_JA[scheme[1]]} / 下=${COLOR_JA[scheme[3]]}</div>
    </div>
    <div class="card">
      <label class="set"><span>効果音</span><input type="checkbox" id="sound" ${s.sound ? 'checked' : ''}></label>
      <label class="set"><span>SB の3DでD面の色を表示<small class="sub" style="display:block">オフにすると、色の付いたピースの D 面の色(${COLOR_JA[scheme[3]]})のステッカーを灰色にします</small></span><input type="checkbox" id="showd" ${s.hideD ? '' : 'checked'}></label>
      <label class="set" style="border:0"><span>正解したら自動で次へ(練習)</span><input type="checkbox" id="autonext" ${s.autoNext ? 'checked' : ''}></label>
    </div>
    <h2>CMLL 手順表</h2>
    <div class="card"><button class="setlink" id="openalgs"><span>両手・片手の手順を見る・編集する<small class="sub" style="display:block">出題とアニメーションに使う手順です。貼り替えると自動で確かめます</small></span><span class="sub">›</span></button></div>
    <h2>端末間の同期</h2>
    <div class="card" id="synccard">${syncCardHtml()}</div>
    <h2>データ</h2>
    <div class="card">
      <div class="sub" style="margin-bottom:10px">記録はこの端末のブラウザ内に保存されます。iPhoneでは長期間開かないと消えることがあるので、ときどきバックアップしてください。<span id="persist"></span></div>
      <button class="btn" id="export">バックアップを書き出す</button>
      <button class="btn" id="import">バックアップから復元</button>
      <input type="file" id="file" accept="application/json,.json" hidden>
${undoHtml()}
      <button class="btn" id="reset" style="color:var(--ng)">すべての記録を消去</button>
    </div>
    <div class="sub" style="text-align:center">Roux Trainer v2(すっきり版) ・ <a href="full/" style="color:var(--sub)">全機能版を開く</a></div>`;
  const $ = (id) => app.querySelector(id);
  $('#up').onchange = (e) => {
    const up = e.target.value;
    const front = ORIENTATIONS.has(`${up}-${s.front}`) ? s.front : COLORS.find((c) => ORIENTATIONS.has(`${up}-${c}`));
    S.updateSettings({ up, front });
    renderSettings();
  };
  $('#front').onchange = (e) => { S.updateSettings({ front: e.target.value }); renderSettings(); };
  $('#sound').onchange = (e) => { S.updateSettings({ sound: e.target.checked }); FX.setSound(e.target.checked); };
  $('#showd').onchange = (e) => setShowD(e.target.checked);
  $('#autonext').onchange = (e) => S.updateSettings({ autoNext: e.target.checked });
  bindSyncCard();
  $('#export').onclick = exportData;
  $('#openalgs').onclick = () => { settingsPage = 'algs'; render(); };
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const synced = Sync.status().on;
      S.importJson(await f.text(), synced);
      if (synced) Sync.syncNow();
      toast(synced ? '復元しました(同期している端末すべてに反映します)' : '復元しました');
      render();
    } catch (err) { toast(`復元できませんでした: ${err.message}`); }
  };
  if ($('#undo')) {
    $('#undo').onclick = () => {
      const u = S.undoInfo();
      const synced = Sync.status().on;
      askConfirm(u.kind === 'reset' ? '消去を取り消しますか?' : '復元を取り消しますか?',
        `${u.kind === 'reset' ? '消去する前の記録に戻します。消去のあとに練習した分は足し合わせて残します。' : '復元する前の記録に戻します。'}${synced ? '同期している端末すべてに反映します。' : ''}`,
        '取り消す', () => { S.undo(synced); if (synced) Sync.syncNow(); toast('取り消しました'); render(); });
    };
  }
  $('#reset').onclick = () => {
    const synced = Sync.status().on;
    askConfirm('すべての記録を消去しますか?', `練習の記録・自分の手順がすべて消えます(この端末の設定画面の「消去を取り消す」で戻せます)。${synced ? '同期している端末すべての記録も消えます(ほかの端末は次に開いたときに消えます)。' : ''}`, '消去する', () => {
      S.resetAll(synced);
      if (synced) Sync.syncNow();
      toast('消去しました');
      render();
    });
  };
  if (navigator.storage && navigator.storage.persisted) {
    navigator.storage.persisted().then((p) => { const el = $('#persist'); if (el) el.textContent = p ? '(保存は保護されています)' : ''; });
  }
}

// ---------- 端末間の同期(GitHub Gist) ----------
const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Roux%20Trainer%20sync';
function syncTime(t) {
  if (!t) return 'まだ';
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${S.dayKey(d) === S.dayKey() ? '今日' : `${d.getMonth() + 1}/${d.getDate()}`} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function syncCardHtml() {
  const st = Sync.status();
  if (!st.on) {
    return `<div class="sub" style="margin-bottom:10px">スマホとパソコンなど、複数の端末の記録を自動でまとめます。GitHub の非公開の Gist に記録を置き、各端末が開いたときと練習のあとに統合します(上書きではなく、両方の記録を合わせます)。</div>
      <ol class="sub" style="margin:0 0 10px;padding-left:1.3em;line-height:1.6">
        <li><a href="${TOKEN_URL}" target="_blank" rel="noopener" style="color:var(--accent)">GitHub のトークン作成ページ</a>を開き、「gist」だけにチェックが入った状態で、期限(Expiration)を選んで「Generate token」</li>
        <li>表示された ghp_ で始まる文字列をコピーして下に貼り付け、「同期を始める」</li>
        <li>ほかの端末でも同じトークンを貼り付ける</li>
      </ol>
      <input id="synctoken" type="password" autocomplete="off" placeholder="ghp_..." style="width:100%;box-sizing:border-box;background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:8px">
      <button class="btn" id="syncstart">同期を始める</button>
      <div class="sub" id="syncmsg" style="margin-top:6px"></div>`;
  }
  const err = st.error ? `<div style="color:var(--ng);margin-top:6px">同期できませんでした: ${esc(st.error)}</div>` : '';
  return `<div class="sub" id="syncstat">GitHub(${esc(st.login || '')})と同期中 ・ 最終同期: ${st.busy ? '同期しています…' : syncTime(st.last)}${err}</div>
    <button class="btn" id="syncnow" style="margin-top:10px">今すぐ同期</button>
    <button class="btn" id="syncstop">同期をやめる</button>`;
}
function bindSyncCard() {
  const card = app.querySelector('#synccard');
  if (!card) return;
  const q = (id) => card.querySelector(id);
  if (q('#syncstart')) {
    q('#syncstart').onclick = async () => {
      const token = q('#synctoken').value.trim();
      if (!token) { toast('トークンを貼り付けてください'); return; }
      q('#syncstart').disabled = true;
      q('#syncmsg').textContent = 'つないでいます…';
      try {
        const ok = await Sync.connect(token);
        toast(ok ? '同期しました' : '同期できませんでした');
      } catch (err) {
        toast(`つなげませんでした: ${err.message}`);
      }
      if (tab === 'settings' && !quiz && !learn) renderSettings();
    };
  }
  if (q('#syncnow')) q('#syncnow').onclick = async () => { toast((await Sync.syncNow()) ? '同期しました' : '同期できませんでした'); };
  if (q('#syncstop')) {
    q('#syncstop').onclick = () => askConfirm('同期をやめますか?', 'この端末の記録はそのまま残ります。GitHub の Gist は消さないので、あとでまた同じトークンでつなげます。', 'やめる', () => { Sync.disconnect(); renderSettings(); });
  }
}
Sync.onChange((kind) => {
  if (quiz || learn) return;
  if (kind === 'data') { render(); return; }
  if (tab === 'settings' && settingsPage !== 'algs' && Sync.status().on) {
    const card = app.querySelector('#synccard');
    if (card && card.querySelector('#syncstat')) { card.innerHTML = syncCardHtml(); bindSyncCard(); }
  }
});

// 消去・復元の取り消しボタン(この端末で消去・復元したときだけ)
function undoHtml() {
  const u = S.undoInfo();
  if (!u) return '';
  const d = new Date(u.at);
  const p = (n) => String(n).padStart(2, '0');
  return `<button class="btn" id="undo">${u.kind === 'reset' ? '消去' : '復元'}を取り消す<small class="sub" style="display:block">${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())} の${u.kind === 'reset' ? '消去' : '復元'}の前に戻します</small></button>`;
}

async function exportData() {
  const name = `roux-trainer-backup-${S.dayKey()}.json`;
  const blob = new Blob([S.exportJson()], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------------- 起動 ----------------
FX.setSound(S.get().settings.sound);
CubeView.hideD = !!S.get().settings.hideD;
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
// 更新の即時反映: 起動時とアプリに戻ったときに新しい版を確かめ、入れ替わったら読み込み直す。
// 練習中・学習画面ではホームに戻るまで待つ(記録は解答ごとに保存済み)
function reloadIfIdle() {
  if (pendingReload && !quiz && !learn) location.reload();
}
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    pendingReload = true;
    reloadIfIdle();
  });
}
// 画面の広さが変わったら、ホームの「キューブで揃える」の表示を切り替える
matchMedia('(min-width: 900px) and (min-height: 560px)').addEventListener('change', () => { if (!quiz && tab === 'home' && !learn) render(); });

render();
S.openToday(); // 日付の記録だけ(すっきり版ではログインボーナスを出さない)
Sync.start();

// ===== キーボード操作(パソコン向け) =====
// ボタンを押したのと同じ処理を呼ぶ(押した瞬間に入力するボタンは pointerdown を送る)
function pressDown(el) {
  if (!el || el.disabled) return false;
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
  return true;
}
function pressClick(el) {
  if (!el || el.disabled || el.closest('[hidden]')) return false;
  el.click();
  return true;
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat) return; // 押しっぱなしの自動リピートで選択が切り替わらないように
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  const k = e.key;
  const enter = k === 'Enter' || k === ' ';
  // マウスで押したボタンにフォーカスが残っていると Enter/スペースで二重に押されるので外す
  if (t && t.tagName === 'BUTTON') t.blur();
  let done = false;
  // 確認画面・お知らせ
  if (sheetRoot.firstChild) {
    if (k === 'Escape') done = pressClick(sheetRoot.querySelector('#no'));
  } else if (modalRoot.querySelector('[data-close]')) {
    if (enter || k === 'Escape') done = pressClick(modalRoot.querySelector('[data-close]'));
  } else if (quiz && quiz.view) {
    done = quizKey(e, k, enter);
  } else if (learn) {
    done = learnKey(k);
  }
  if (done) e.preventDefault();
  else if (k === ' ' && document.body.classList.contains('quiz-mode')) e.preventDefault();
});
// 学習のキー(右手だけで押せる割り当て、ユーザー承認 2026-12-13)
// 一覧: I J K L/矢印=カード選択の移動(左右の端から先は前後のページ)、Enter=開く、, .=前/次のページ、M=覚えた切替
// 詳細: I K/↑↓=表示手順(表の行)、J L/←→=前後のケース、BS/Esc=一覧へ(見ていたケースを選んだ状態)、M=覚えた切替
// スペース=再生/停止、Esc=閉じる はそのまま
const LKEY = { i: 'up', I: 'up', ArrowUp: 'up', k: 'down', K: 'down', ArrowDown: 'down', j: 'left', J: 'left', ArrowLeft: 'left', l: 'right', L: 'right', ArrowRight: 'right' };
const learnCells = () => [...app.querySelectorAll('.lgrid .lcell, .algrow')];
const cellIdx = (el) => (el.classList.contains('algrow') ? 0 : pageStart(learn, learn.page || 0)) + Number(el.dataset.i);
function markSel() {
  if (!learn || learn.sel == null) return;
  learnCells().forEach((el) => {
    const on = cellIdx(el) === learn.sel;
    el.classList.toggle('ksel', on);
    if (on) el.scrollIntoView({ block: 'nearest' });
  });
}
function learnKey(k) {
  const q = (sel) => app.querySelector(sel);
  const dir = LKEY[k];
  const kl = k.length === 1 ? k.toLowerCase() : k;
  if (q('#lback')) { // 詳細
    let done = false;
    if (k === 'Escape' || k === 'Backspace') { learn.sel = learn.detail; done = pressClick(q('#lback')); markSel(); return done; }
    if (dir === 'left') return pressClick(q('#lprev'));
    if (dir === 'right') return pressClick(q('#lnext'));
    if (dir === 'up' || dir === 'down') return pickRowKey(dir === 'down' ? 1 : -1);
    if (kl === 'm') return pressClick(q('#lmem'));
    if (kl === 'n') return pressClick(q('#llrn'));
    if (kl === 'a' && q('#myalg')) { q('#myalg').focus(); return true; }
    if (k === 'Enter') return pickRowEnter();
    if (k === ',' || k === '<' || k === '.' || k === '>') return stepPlayKey(k === ',' || k === '<' ? -1 : 1);
    if (k === ' ') return togglePlayKey();
    return false;
  }
  if (k === 'Escape') return pressClick(q('#lclose, #sclose'));
  if (k === ' ') return togglePlayKey();
  const cells = learnCells();
  const turnPage = (d) => {
    const b = q(`.pager [data-pg="${d}"]`);
    if (!b || b.disabled) return false;
    if (learn.sel != null) { // 次(前)のページの、同じ並びの位置のケース(そのページになければ最後のケース)
      const p0 = pageOf(learn, learn.sel), p1 = Math.max(0, Math.min(pageCount(learn) - 1, p0 + d));
      const last = Math.min(pageEnd(learn, p1), learn.list.length) - 1;
      learn.sel = Math.min(last, pageStart(learn, p1) + learn.sel - pageStart(learn, p0));
    }
    pressClick(b);
    markSel();
    return true;
  };
  if (k === ',' || k === '<') return turnPage(-1);
  if (k === '.' || k === '>') return turnPage(1);
  if (!cells.length) return dir === 'up' || dir === 'down' ? pickRowKey(dir === 'down' ? 1 : -1) : k === 'Enter' ? pickRowEnter() : false; // SB 検索の解答表
  const idxs = cells.map(cellIdx);
  let pos = idxs.indexOf(learn.sel);
  if (kl === 'm' || kl === 'n' || k === 'Enter') {
    if (pos < 0) return false;
    const el = cells[pos];
    if (k === 'Enter') { learn.detail = learn.sel; render(); window.scrollTo(0, 0); return true; }
    return pressClick(el.querySelector(kl === 'n' ? '.llrn' : '.lmemb'));
  }
  if (!dir) return false;
  if (pos < 0) { learn.sel = idxs[0]; markSel(); return true; } // 最初の一押しは先頭を選ぶだけ
  let np = pos;
  if (dir === 'left') np = pos - 1;
  else if (dir === 'right') np = pos + 1;
  else {
    // 上下: 見た目の 1 つ上(下)の行で、横の位置が一番近いカード(見出しで行が途中で切れる並びでもずれない)
    const cur = cells[pos], rows = [...new Set(cells.map((el) => el.offsetTop))].sort((p, q) => p - q);
    const r = rows.indexOf(cur.offsetTop) + (dir === 'up' ? -1 : 1);
    if (r < 0) np = -1;
    else if (r >= rows.length) np = cells.length - 1;
    else {
      const inRow = cells.map((el, i) => i).filter((i) => cells[i].offsetTop === rows[r]);
      np = inRow.reduce((b, i) => (Math.abs(cells[i].offsetLeft - cur.offsetLeft) < Math.abs(cells[b].offsetLeft - cur.offsetLeft) ? i : b), inRow[0]);
    }
  }
  if (np < 0) {
    if (dir === 'left' && q('.pager [data-pg="-1"]:not([disabled])')) { learn.sel -= 1; pressClick(q('.pager [data-pg="-1"]')); markSel(); }
    return true;
  }
  if (np >= cells.length) {
    if (dir === 'right' && q('.pager [data-pg="1"]:not([disabled])')) { learn.sel += 1; pressClick(q('.pager [data-pg="1"]')); markSel(); }
    return true;
  }
  learn.sel = idxs[np];
  markSel();
  return true;
}
// 学習の詳細画面: 上下キーで解答の表の行(再生する手順)を選ぶ。タップと同じ(EOLRb は一覧の表示にもなる、ユーザー要望 2026-12-12)
// 端の行の次は反対の端に戻る(ループ、ユーザー指定 2026-12-12)
function pickRowKey(dir) {
  const rows = [...app.querySelectorAll('.soltab tr[data-alg]')].filter((tr) => !tr.closest('[hidden]'));
  if (!rows.length) return false;
  // I K / 上下キーは表の中のカーソル(.kcur)を動かすだけ。Enter で決めるとその手順に切り替わる(ユーザー指定 2026-12-13)
  let cur = rows.findIndex((tr) => tr.classList.contains('kcur'));
  if (cur < 0) cur = rows.findIndex((tr) => tr.classList.contains('playing'));
  const tr = rows[cur < 0 ? 0 : (cur + dir + rows.length) % rows.length];
  rows.forEach((r) => r.classList.toggle('kcur', r === tr));
  tr.scrollIntoView({ block: 'nearest' });
  return true;
}
function pickRowEnter() {
  const tr = app.querySelector('.soltab tr.kcur[data-alg]');
  if (!tr) return false;
  tr.click();
  return true;
}
// マウスで行を押したら、カーソルもその行へ
app.addEventListener('click', (e) => {
  const tr = e.target.closest && e.target.closest('.soltab tr[data-alg]');
  if (tr) app.querySelectorAll('.soltab tr.kcur').forEach((r) => { if (r !== tr) r.classList.remove('kcur'); });
});
// 学習の詳細のアニメ: 一覧で全て停止にしていたら停止(最初の盤面)で開く。詳細で止めた/再生した状態は手順を切り替えても続く(ユーザー指定 2026-12-12)
// learn.detailStop: 詳細での状態(一覧に戻ると消える)。なければ一覧の learn.paused に合わせる
function detailPlay(pl, view) {
  view.onTap = (side) => { pl.tap(side); learn.detailStop = pl.paused; };
  if (learn.detailStop ?? !!learn.paused) pl.rewind();
  else pl.start();
}
// 学習の詳細: , . でアニメを 1 手戻す/進める(キューブの左右の余白のタップと同じ。自動再生は止まり、端では反対の端へ。ユーザー要望 2026-12-13)
function stepPlayKey(dir) {
  if (!learnPlayers.length) return false;
  learnPlayers.forEach((pl) => pl.tap(dir));
  learn.detailStop = learnPlayers[0].paused;
  return true;
}
// 学習: スペースでアニメの再生/停止(キューブのタップと同じ、停止・再生とも最初の盤面から)。一覧では『全て停止/全て再生』
function togglePlayKey() {
  const all = app.querySelector('#lplay');
  if (all) return pressClick(all);
  if (!learnPlayers.length) return false;
  learnPlayers.forEach((pl) => pl.tap(0));
  learn.detailStop = learnPlayers[0].paused;
  return true;
}
function quizKey(e, k, enter) {
  const q = (sel) => app.querySelector(sel);
  if (k === 'Escape') return pressClick(q('#quit'));
  const p = quiz.current;
  if (!p) return false;
  if (quiz.answered) {
    if ((k === 'a' || k === 'A') && q('#myalg')) { q('#myalg').focus(); return true; }
    if (enter || k === 'ArrowRight') return pressClick(q('#next')) || pressClick(q('#eosubmit'));
    return false;
  }
  const lower = k.length === 1 ? k.toLowerCase() : k;
  if (p.solveCube) {
    if (k === 'Backspace') { solveReset(); return true; }
    if (k === 'Tab') { solveReveal(); return true; }
    const mv = SOLVE_KEYMAP[lower];
    if (!mv) return false;
    solveMove(mv);
    return true;
  }
  if ((k === '/' || k === '?') && q('#reveal')) return pressClick(q('#reveal'));
  if (p.inputPad) {
    if (enter) return pressClick(q('#padok'));
    if (k === 'Backspace') return pressClick(q('#padback'));
    if (k === 'Delete') return pressClick(q('#padclear'));
    if (lower === 'h') return pressClick(q('#padhint'));
    if (e.shiftKey) return false;
    const btns = [...app.querySelectorAll('.padbtn[data-mv]')];
    const b = btns.find((x) => x.dataset.mv === MOVE_KEYMAP[lower]) || btns.find((x) => x.dataset.mv === EXTRA_KEYMAP[lower]);
    return b ? pressDown(b) : false;
  }
  // AUF の行
  const aufKeys = p.eoAnswers ? AUF_KEYS_EO : AUF_KEYS;
  const ai = aufKeys.indexOf(lower);
  if (ai >= 0 && !q('#aufrow').hidden) return pressDown(q('#aufrow').querySelectorAll('.aufbtn')[ai]);
  if (p.faceAns) {
    if (enter) return pressClick(q('#eosubmit'));
    const arrow = { ArrowUp: 'B', ArrowLeft: 'L', ArrowRight: 'R', ArrowDown: 'F' }[k];
    const f = arrow || Object.keys(FACE_KEYS).find((x) => FACE_KEYS[x].some((c) => c.toLowerCase() === lower));
    return f ? pressDown(q(`.facecell[data-face="${f}"]`)) : false;
  }
  if (p.eoAnswers) {
    if (enter) return pressClick(q('#eosubmit'));
    const arrow = { ArrowUp: 'UB', ArrowLeft: 'UL', ArrowRight: 'UR', ArrowDown: 'UF' }[k];
    const pos = arrow || Object.keys(EO_KEYS).find((x) => EO_KEYS[x].some((c) => c.toLowerCase() === lower));
    return pos ? pressDown(q(`.eocell[data-pos="${pos}"]`)) : false;
  }
  if (/^[1-9]$/.test(k)) return pressClick(q(`.choice[data-i="${Number(k) - 1}"]`));
  return false;
}
