// 端末間の記録の同期(GitHub Gist に置いた 1 つのファイルを各端末が統合して書き戻す)
// 設定(トークンなど)と前回同期した内容はこの端末だけに置き、同期しない
import * as S from './store.js';
import { merge } from './merge.js';

const CFG_KEY = 'rouxTrainer.sync';
const BASE_KEY = 'rouxTrainer.syncBase';
const BASE_ID_KEY = 'rouxTrainer.syncBaseId'; // 前回同期した内容がどの Gist のものか(つなぎ直しても二重に数えない)
const FILE = 'roux-trainer-sync.json';
const API = 'https://api.github.com';

let cfg = loadCfg();
let running = null; // 実行中の同期
let again = false; // 実行中にもう一度頼まれた
let timer = null;
let listener = () => {};

function loadCfg() {
  try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch (e) { return {}; }
}
function saveCfg() {
  try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { /* 容量超過など */ }
  listener('status');
}
function loadBase() {
  try { return JSON.parse(localStorage.getItem(BASE_KEY)); } catch (e) { return null; }
}
function saveBase(text) {
  try { localStorage.setItem(BASE_KEY, text); } catch (e) { /* 容量超過など */ }
}

export const status = () => ({ on: !!(cfg.token && cfg.gistId), last: cfg.last || null, error: cfg.error || null, login: cfg.login || null, busy: !!running });
// kind: 'data'(記録が変わった)/'status'(同期の状態だけ変わった)
export const onChange = (f) => { listener = f; };

async function gh(path, opts = {}, token = cfg.token) {
  const res = await fetch(API + path, {
    ...opts,
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (res.status === 401) throw new Error('トークンが無効か期限切れです');
  if (res.status === 404) throw Object.assign(new Error('同期先が見つかりません'), { notFound: true });
  if (!res.ok) throw new Error(`GitHub エラー ${res.status}`);
  return res.json();
}

async function readGist() {
  const g = await gh(`/gists/${cfg.gistId}`);
  const f = g.files && g.files[FILE];
  if (!f) return null;
  let text = f.content;
  // 1MB を超えると API では途中までしか返らないので、ファイル本体を取りに行く
  if (f.truncated) {
    const res = await fetch(f.raw_url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`GitHub エラー ${res.status}`);
    text = await res.text();
  }
  return text ? JSON.parse(text) : null;
}

// トークンを確かめ、同期用の Gist を探す(なければ作る)
export async function connect(token) {
  token = token.trim();
  const user = await gh('/user', {}, token);
  let gistId = null;
  for (let page = 1; page <= 10 && !gistId; page++) {
    const list = await gh(`/gists?per_page=100&page=${page}`, {}, token);
    const hit = list.find((g) => g.files && g.files[FILE]);
    if (hit) gistId = hit.id;
    if (list.length < 100) break;
  }
  if (!gistId) {
    const g = await gh('/gists', {
      method: 'POST',
      body: JSON.stringify({ description: 'Roux Trainer の記録(端末間の同期用)', public: false, files: { [FILE]: { content: JSON.stringify(S.get()) } } }),
    }, token);
    gistId = g.id;
    saveBase(JSON.stringify(S.get()));
    localStorage.setItem(BASE_ID_KEY, gistId);
  } else if (localStorage.getItem(BASE_ID_KEY) !== gistId) {
    // この端末で初めて同期する: 共通の過去はないものとして両方を足す
    localStorage.removeItem(BASE_KEY);
  }
  localStorage.setItem(BASE_ID_KEY, gistId);
  cfg = { token, gistId, login: user.login, last: null, error: null };
  saveCfg();
  return syncNow();
}

export function disconnect() {
  cfg = {};
  clearTimeout(timer);
  saveCfg();
}

// すぐ同期する。実行中ならそれが終わってからもう一度
export function syncNow() {
  if (!cfg.token || !cfg.gistId) return Promise.resolve(false);
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
      cfg.error = null;
      cfg.last = Date.now();
      return true;
    } catch (e) {
      cfg.error = e.message || String(e);
      return false;
    } finally {
      running = null;
      saveCfg();
    }
  })();
  listener('status');
  return running;
}

async function syncOnce() {
  const remote = await readGist();
  // ここから書き込み前までは途中で記録が変わらないよう一度に行う
  const local = S.get();
  const base = loadBase();
  const merged = merge(base, local, remote, { addDays: S.addDays, dailyGoal: (local.settings || {}).dailyGoal || 20 });
  const text = JSON.stringify(merged);
  const changedLocal = text !== JSON.stringify(local);
  S.replaceData(merged);
  // 書き込みに失敗しても、この端末は同期先の内容を取り込み済み
  if (remote) saveBase(JSON.stringify(remote));
  if (changedLocal) listener('data');
  if (!remote || text !== JSON.stringify(remote)) {
    await gh(`/gists/${cfg.gistId}`, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content: text } } }) });
  }
  saveBase(text);
}

// 記録を保存したら少し待ってから同期する(続けて解いている間はまとめる)
export function schedule(ms = 15000) {
  if (!cfg.token || !cfg.gistId) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), ms);
}

export function start() {
  S.onSave(() => schedule());
  document.addEventListener('visibilitychange', () => {
    // 戻ってきたら取り込み、離れるときは書き出す
    if (document.visibilityState === 'visible') syncNow();
    else if (timer) { clearTimeout(timer); syncNow(); }
  });
  addEventListener('online', () => syncNow());
  syncNow();
}
