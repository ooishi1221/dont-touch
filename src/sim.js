// 時間を 1 ビットも違わずに戻せる、粒の箱。
//
// 位置 x と速さ v を整数で持ち、進む時は「速さに力を足す → 位置に速さを足す」、
// 戻る時は「位置から速さを引く → 速さから力を引く」。力は位置だけで決まり、
// 整数に切ってから足し引きするので、丸めの誤差が残らない（Levesque & Verlet, 1993 の考え方）。
// 粒どうしに足す力は必ず同じ整数の正と負。足す順番が変わっても答えは変わらない。

export const ONE = 65536; // 1 画素 = 65536 目盛り
export const HZ = 240; // 1 秒に進む歩数

export class Box {
  constructor({ w, h, n, d, k }) {
    this.w = w; this.h = h; this.n = n;
    this.d = d; // 粒が押し合いはじめる距離（画素）
    this.k = k; // 押し返す強さ（離れ 1 あたり、1 歩で変わる速さ）
    this.D = Math.round(d * ONE);
    this.x = new Int32Array(n); this.y = new Int32Array(n);
    this.vx = new Int32Array(n); this.vy = new Int32Array(n);
    this.heat = new Float32Array(n); // いま押し縮められている分（見た目と音にだけ使う）
    this.step = 0;
    this.cols = Math.max(1, Math.ceil(w / d)); this.rows = Math.max(1, Math.ceil(h / d));
    this.head = new Int32Array(this.cols * this.rows);
    this.next = new Int32Array(n);
    this.cell = new Int32Array(n);
  }

  clone() {
    const b = new Box(this);
    b.x.set(this.x); b.y.set(this.y); b.vx.set(this.vx); b.vy.set(this.vy);
    b.heat.set(this.heat); b.step = this.step;
    return b;
  }

  // 位置だけから力を出して、速さに sign 倍して足す
  kick(sign, wantHeat) {
    const { x, y, vx, vy, n, D, k, head, next, cell, cols, rows, heat } = this;
    const D2 = D * D, invD = 1 / D, invD2 = 1 / D2, W = this.w * ONE, H = this.h * ONE;
    head.fill(-1);
    if (wantHeat) heat.fill(0);
    for (let i = 0; i < n; i++) {
      let cx = (x[i] * invD) | 0, cy = (y[i] * invD) | 0;
      if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
      if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
      const c = cy * cols + cx;
      cell[i] = c; next[i] = head[c]; head[c] = i;
    }
    // 押し合う力は dx * k * (1 - r^2/D^2)^2。触れはじめも、すれ違う時も、なめらか。
    // 組は 1 回ずつ: 同じマスの残り・右・下の 3 マス
    const cells = head.length;
    for (let i = 0; i < n; i++) {
      const c = cell[i], cx = c % cols, b = c + cols, X = x[i], Y = y[i];
      const right = cx + 1 < cols, down = b < cells;
      let ax = 0, ay = 0, hi = 0;
      for (let m = 0; m < 5; m++) {
        let j = m === 0 ? next[i]
          : m === 1 ? (right ? head[c + 1] : -1)
          : m === 2 ? (down && cx > 0 ? head[b - 1] : -1)
          : m === 3 ? (down ? head[b] : -1)
          : (down && right ? head[b + 1] : -1);
        while (j >= 0) {
          const dx = x[j] - X, dy = y[j] - Y, r2 = dx * dx + dy * dy;
          if (r2 < D2) {
            const p = 1 - r2 * invD2, f = k * p * p;
            const fx = sign * ((dx * f) | 0), fy = sign * ((dy * f) | 0);
            ax -= fx; ay -= fy; vx[j] += fx; vy[j] += fy;
            if (wantHeat) { const e = p * p * p; hi += e; heat[j] += e; }
          }
          j = next[j];
        }
      }
      vx[i] += ax; vy[i] += ay;
      if (wantHeat) heat[i] += hi;
      // 壁も、めり込んだ分だけ押し返すやわらかい壁
      if (X < D) vx[i] += sign * (((D - X) * 0.1) | 0); else if (X > W - D) vx[i] -= sign * (((X - W + D) * 0.1) | 0);
      if (Y < D) vy[i] += sign * (((D - Y) * 0.1) | 0); else if (Y > H - D) vy[i] -= sign * (((Y - H + D) * 0.1) | 0);
    }
  }

  forward(wantHeat = false) {
    const { x, y, vx, vy, n } = this;
    this.kick(1, wantHeat);
    for (let i = 0; i < n; i++) { x[i] += vx[i]; y[i] += vy[i]; }
    this.step++;
  }

  backward(wantHeat = false) {
    const { x, y, vx, vy, n } = this;
    for (let i = 0; i < n; i++) { x[i] -= vx[i]; y[i] -= vy[i]; }
    this.kick(-1, wantHeat);
    this.step--;
  }

  // 1 粒だけ、ほんの少し押す
  nudge(px, py, push) {
    const X = px * ONE, Y = py * ONE;
    let best = -1, b2 = Infinity;
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - X, dy = this.y[i] - Y, r2 = dx * dx + dy * dy;
      if (r2 < b2) { b2 = r2; best = i; }
    }
    const dx = this.x[best] - X, dy = this.y[best] - Y, r = Math.sqrt(b2) || 1;
    this.vx[best] += Math.round((dx / r) * push); this.vy[best] += Math.round((dy / r) * push);
  }

  // 指のまわりを、外へ弾く
  blow(px, py, reach, push) {
    const X = px * ONE, Y = py * ONE, R2 = (reach * ONE) ** 2;
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - X, dy = this.y[i] - Y, r2 = dx * dx + dy * dy, f = (push * Math.exp(-r2 / R2)) / (Math.sqrt(r2) || 1);
      this.vx[i] += Math.round(dx * f); this.vy[i] += Math.round(dy * f);
    }
  }

  same(o) {
    for (let i = 0; i < this.n; i++)
      if (this.x[i] !== o.x[i] || this.y[i] !== o.y[i] || this.vx[i] !== o.vx[i] || this.vy[i] !== o.vy[i]) return false;
    return true;
  }

  hash() { // FNV-1a。はじまりに戻れたかの指紋
    let h = 0x811c9dc5;
    for (const a of [this.x, this.y, this.vx, this.vy])
      for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 0x01000193); h ^= h >>> 15; }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  kinetic() {
    let s = 0; const { vx, vy, n } = this;
    for (let i = 0; i < n; i++) s += vx[i] * vx[i] + vy[i] * vy[i];
    return s / 2;
  }
  potential() { // heat を取った直後だけ正しい
    let s = 0; for (let i = 0; i < this.n; i++) s += this.heat[i];
    return (s / 2) * (this.k * this.D * this.D) / 6;
  }
}
