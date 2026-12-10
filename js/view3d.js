// CSS 3D でキューブを描く。ドラッグで視点を回せる。
import * as C from './cube.js';

const FACE_TRANSFORM = {
  U: 'rotateX(90deg)', D: 'rotateX(-90deg)', F: '', B: 'rotateY(180deg)',
  R: 'rotateY(90deg)', L: 'rotateY(-90deg)',
};

export const COLOR_HEX = {
  white: '#f4f4f4', yellow: '#ffd500', green: '#00b44a', blue: '#1565e8', red: '#e5242b', orange: '#ff7a00',
};
export const COLOR_JA = { white: '白', yellow: '黄', green: '緑', blue: '青', red: '赤', orange: 'オレンジ' };

// 基準配色(白上・緑前)から全 24 通りの持ち方を作る
const STANDARD = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];
export const ORIENTATIONS = (() => {
  const res = new Map();
  const centers = [4, 13, 22, 31, 40, 49];
  let frontier = [C.solved()];
  const seen = new Set();
  while (frontier.length) {
    const next = [];
    for (const s of frontier) {
      const key = centers.map((i) => s[i]).join('');
      if (seen.has(key)) continue;
      seen.add(key);
      const cols = centers.map((i) => STANDARD[s[i]]);
      res.set(`${cols[0]}-${cols[2]}`, cols);
      for (const r of ['x', 'y', 'z']) next.push(C.applyAlg(s, [r]));
    }
    frontier = next;
  }
  return res;
})();

export function schemeFor(up, front) {
  return ORIENTATIONS.get(`${up}-${front}`) || ORIENTATIONS.get('yellow-green');
}

// ステッカーを 1 枚ずつ 3D 上に置く。手のアニメーションでは、その層のステッカーをまとめて回す
const ROT_SIGN = [1, -1, 1]; // 正の軸から見た時計回り → CSS の回転角の向き(x, y, z)
const ROT_FN = ['rotateX', 'rotateY', 'rotateZ'];

export class CubeView {
  // true なら、強調表示で色を付けたピースでも D 面の色(揃った状態で D 面にある色)のステッカーは灰色にする
  static hideD = false;

  constructor(host, { scale = 0.48, noDrag = false } = {}) {
    this.host = host;
    this.scale = scale;
    this.yaw = -35;
    this.pitch = -28;
    this.scheme = schemeFor('yellow', 'green');
    host.classList.add('scene');
    this.cube = document.createElement('div');
    this.cube.className = 'cube3d';
    host.appendChild(this.cube);
    this.tileEls = [];
    this.stickerEls = [];
    C.STICKERS.forEach(() => {
      const tile = document.createElement('div');
      tile.className = 'tile';
      const st = document.createElement('div');
      st.className = 'sticker';
      tile.appendChild(st);
      this.cube.appendChild(tile);
      this.tileEls.push(tile);
      this.stickerEls.push(st);
    });
    this.layout();
    if (!noDrag) this.bindDrag();
    new ResizeObserver(() => this.layout()).observe(host);
  }

  layout() {
    const size = Math.min(this.host.clientWidth, this.host.clientHeight) * this.scale;
    this.size = size;
    this.cube.style.width = this.cube.style.height = `${size}px`;
    const u = size / 3;
    C.STICKERS.forEach((s, i) => {
      const el = this.tileEls[i];
      el.style.width = el.style.height = `${u}px`;
      el.style.left = el.style.top = `${(size - u) / 2}px`;
      const c = s.pos.map((v, a) => v * u + s.normal[a] * (u / 2));
      el.style.transform = `translate3d(${c[0]}px, ${-c[1]}px, ${c[2]}px) ${FACE_TRANSFORM[C.FACES[s.face]]}`;
    });
    if (this.emph || this.hints) this.drawHints();
    this.apply();
  }

  // 裏側から見た小さいキューブを host の左下に重ねる。色・手のアニメ・視点の回転はこのキューブに合わせて動く
  showBack(on) {
    if (on && !this.back) {
      const el = document.createElement('div');
      el.className = 'backview';
      el.innerHTML = '<span class="backlabel">裏</span>';
      this.host.appendChild(el);
      this.back = new CubeView(el, { scale: 0.56, noDrag: true });
      this.back.scheme = this.scheme;
      this.back.allowHideD = this.allowHideD;
      if (this.colors) this.back.setColors(this.colors, this.highlight);
      if (this.moving) { this.back.beginMove(this.moving.m, this.moving.progress); }
      this.apply();
    } else if (!on && this.back) {
      this.back.host.remove();
      this.back = null;
    }
  }

  setScheme(up, front) {
    this.scheme = schemeFor(up, front);
    if (this.back) this.back.scheme = this.scheme;
    if (this.colors) this.setColors(this.colors, this.highlight);
  }

  // highlight: 54 文字の '0'/'1'。'1' のステッカーだけ色を付ける
  setColors(colors, highlight = null) {
    this.colors = colors;
    this.highlight = highlight;
    if (this.back) { this.back.allowHideD = this.allowHideD; this.back.setColors(colors, highlight); }
    // 強調表示のときは、それ以外を同じ灰色の半透明にして裏側のステッカーを透かして見せる
    this.cube.classList.toggle('xray', !!highlight);
    // 透けている(強調表示)ときは裏面の小キューブと裏面ボタンを出さない
    this.host.classList.toggle('xray-host', !!highlight);
    colors.forEach((c, i) => {
      const ghost = !!highlight && (highlight[i] === '0' || (CubeView.hideD && this.allowHideD !== false && c === 3));
      this.stickerEls[i].style.background = ghost ? '' : COLOR_HEX[this.scheme[c]];
      this.stickerEls[i].classList.toggle('ghost', ghost);
    });
    if (this.emph || this.hints) this.drawHints();
  }

  // 指定したステッカー(番号の集合)を目立たせる(CMLL後のAUF の L面色ステッカー)
  // 強調したステッカーが今見えない面(L 面・B 面など)にあるときは、その面の外側に浮かせた写しを出す
  setEmph(set) {
    this.emph = set && set.size ? set : null;
    this.stickerEls.forEach((el, i) => el.classList.toggle('emph', !!set && set.has(i)));
    this.drawHints();
  }
  // 強調はせず、見えない面にあるときだけ浮かせた写しを出すステッカー(EOLRb の BU・LU・DF、ユーザー指定 2026-12-10)
  // set の代わりに関数(colors → 番号の集合)も渡せる。色が変わるたびに計算し直す
  setHints(set) {
    this.hints = typeof set === 'function' ? set : set && set.size ? set : null;
    this.drawHints();
  }

  // 浮かせた写し: 元のステッカーの位置から面の外へ離し、裏返して置く。
  // 裏面は描かないので、元の面がこちらを向いていない(隠れている)ときだけ見える
  drawHints() {
    if (this.hintEls) this.hintEls.forEach((el) => el.remove());
    this.hintEls = [];
    if (!this.emph && !this.hints) return;
    const u = this.size / 3;
    const hs = typeof this.hints === 'function' ? (this.colors ? this.hints(this.colors) : null) : this.hints;
    const all = new Set([...(this.emph || []), ...(hs || [])]);
    for (const i of all) {
      const s = C.STICKERS[i];
      const tile = document.createElement('div');
      tile.className = 'tile hint';
      const st = document.createElement('div');
      st.className = this.emph && this.emph.has(i) ? 'sticker emph' : 'sticker';
      const src = this.stickerEls[i];
      st.style.background = src.style.background;
      if (src.dataset.lab) st.dataset.lab = src.dataset.lab;
      tile.appendChild(st);
      tile.style.width = tile.style.height = `${u}px`;
      tile.style.left = tile.style.top = `${(this.size - u) / 2}px`;
      const c = s.pos.map((v, a) => v * u + s.normal[a] * (u / 2 + u * 0.8));
      tile.style.transform = `translate3d(${c[0]}px, ${-c[1]}px, ${c[2]}px) ${FACE_TRANSFORM[C.FACES[s.face]]} rotateY(180deg)`;
      this.cube.appendChild(tile);
      this.hintEls.push(tile);
    }
  }

  // ステッカーの表面に文字を出す(番号→文字の Map。CMLL後の UL/UR で L / R)
  setLabels(map) {
    this.stickerEls.forEach((el, i) => {
      const t = map && map.get(i);
      if (t) el.dataset.lab = t; else delete el.dataset.lab;
    });
  }

  // 指定したステッカー(番号の集合)に印を付ける(SB 検索でピースを置ける場所)
  setMarks(set) {
    this.stickerEls.forEach((el, i) => el.classList.toggle('cand', !!set && set.has(i)));
    if (this.back) this.back.setMarks(set);
  }

  // 層を回すアニメーション。手 m の層をまとめ、progress(0〜1)で回転角を決める。
  // tween で好きな位置まで動かし、stopTween でその場に止められる(途中で一時停止できる)
  // "U2'" のように 2' と書いた手は ' の向きに 180° 回す
  beginMove(m, progress = 0) {
    this.cancelMove();
    const rev = m.endsWith("2'");
    const { axis, layers, turns: t0 } = C.MOVES[rev ? m.slice(0, -1) : m];
    const turns = rev ? -2 * (C.MOVES[m.slice(0, -2) + "'"].turns === 3 ? 1 : -1) : t0;
    const group = document.createElement('div');
    group.className = 'layer';
    this.cube.appendChild(group);
    const moving = this.tileEls.filter((_, i) => layers.includes(C.STICKERS[i].pos[axis]));
    moving.forEach((el) => group.appendChild(el));
    this.cube.classList.add('turning');
    this.moving = { m, group, tiles: moving, axis, deg: ROT_SIGN[axis] * (turns === 3 ? -90 : turns * 90), progress: 0 };
    if (this.back) this.back.beginMove(m, progress);
    this.setProgress(progress);
  }

  setProgress(p) {
    const mv = this.moving;
    mv.progress = p;
    const e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2; // ease-in-out
    mv.group.style.transform = `${ROT_FN[mv.axis]}(${mv.deg * e}deg)`;
    if (this.back && this.back.moving) this.back.setProgress(p);
  }

  // 今の位置から target まで動かす。1手ぶん(0→1)が ms ミリ秒。止められたら false
  tween(target, ms) {
    this.stopTween();
    const mv = this.moving;
    const from = mv.progress, dur = Math.max(1, Math.abs(target - from) * ms), t0 = performance.now();
    return new Promise((resolve) => {
      const tw = { resolve };
      this.tw = tw;
      const step = (now) => {
        if (this.tw !== tw) return;
        const k = Math.min(1, (now - t0) / dur);
        this.setProgress(from + (target - from) * k);
        if (k < 1) tw.raf = requestAnimationFrame(step);
        else { this.tw = null; resolve(true); }
      };
      tw.raf = requestAnimationFrame(step);
    });
  }

  stopTween() {
    const tw = this.tw;
    if (!tw) return;
    this.tw = null;
    cancelAnimationFrame(tw.raf);
    tw.resolve(false);
  }

  // 回している層を元に戻す(ステッカーの色は変えない)
  endMove() {
    if (this.back) this.back.endMove();
    const mv = this.moving;
    if (!mv) return;
    this.moving = null;
    this.cube.classList.remove('turning');
    mv.tiles.forEach((el) => this.cube.appendChild(el));
    mv.group.remove();
  }

  cancelMove() {
    this.stopTween();
    this.endMove();
  }

  setView(pitch, yaw, animate = false) {
    this.pitch = pitch;
    this.yaw = yaw;
    this.cube.style.transition = animate ? 'transform .35s ease' : '';
    this.apply();
  }

  apply() {
    this.cube.style.transform = `rotateX(${this.pitch}deg) rotateY(${this.yaw}deg)`;
    // 裏側 = 反対側から見る(上下を逆にして 180° 回す)
    if (this.back) {
      this.back.cube.style.transition = this.cube.style.transition;
      this.back.pitch = -this.pitch;
      this.back.yaw = this.yaw + 180;
      this.back.apply();
    }
  }

  bindDrag() {
    // ドラッグで視点を回す。ほとんど動かさずに離したらタップとして onTap(side) を呼ぶ
    // side: キューブの左の余白 -1 / キューブ本体 0 / 右の余白 1
    let last = null, start = null, moved = 0;
    this.host.addEventListener('pointerdown', (e) => {
      last = [e.clientX, e.clientY];
      start = e.target.closest('button') ? null : last;
      moved = 0;
      this.cube.style.transition = '';
      this.host.setPointerCapture(e.pointerId);
    });
    this.host.addEventListener('pointermove', (e) => {
      if (!last) return;
      const dx = e.clientX - last[0], dy = e.clientY - last[1];
      last = [e.clientX, e.clientY];
      moved += Math.abs(dx) + Math.abs(dy);
      this.yaw += dx * 0.6;
      this.pitch = Math.max(-90, Math.min(90, this.pitch - dy * 0.6));
      this.apply();
    });
    const end = () => { last = null; };
    this.host.addEventListener('pointerup', (e) => {
      // onTapSticker があれば、タップしたステッカーの番号を渡す(手を回していないときはタイルの番号 = ステッカーの位置)
      if (start && moved < 10 && this.onTapSticker && !this.moving) {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const tile = hit && hit.closest('.tile');
        const i = tile ? this.tileEls.indexOf(tile) : -1;
        if (i >= 0) this.onTapSticker(i);
      } else if (start && moved < 10 && this.onTap) {
        let l = Infinity, r = -Infinity;
        for (const el of this.tileEls) { const b = el.getBoundingClientRect(); l = Math.min(l, b.left); r = Math.max(r, b.right); }
        this.onTap(e.clientX < l ? -1 : e.clientX > r ? 1 : 0);
      }
      start = null;
      end();
    });
    this.host.addEventListener('pointercancel', end);
  }
}
