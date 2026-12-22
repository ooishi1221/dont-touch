// 手紙（文字か、手で描いた線）を、粒の並びにする。

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// mask: { w, h, a: Uint8Array（0 か 1） }。1 の所にだけ、できるだけ等間隔で n 粒を置く。
// 置き場所をばらまいてから、近すぎる粒どうしを押し広げて、はみ出た粒は中へ戻す。
export function settle(mask, n, seed, rounds = 60) {
  const { w, h, a } = mask, R = rng(seed);
  const ink = [];
  for (let i = 0; i < a.length; i++) if (a[i]) ink.push(i);
  if (!ink.length) return null;
  const x = new Float64Array(n), y = new Float64Array(n);
  // 墨の画素を n 等分して 1 粒ずつ（最初から偏りを少なく）
  for (let i = 0; i < n; i++) {
    const p = ink[Math.min(ink.length - 1, Math.floor(((i + R()) / n) * ink.length))];
    x[i] = (p % w) + R(); y[i] = Math.floor(p / w) + R();
  }
  const s = Math.sqrt((ink.length / n) * 1.1547); // 六方に詰めた時の間隔
  const d = s * 1.02, cols = Math.ceil(w / d) + 1, rows = Math.ceil(h / d) + 1;
  const head = new Int32Array(cols * rows), next = new Int32Array(n);
  const inside = (px, py) => px >= 0 && py >= 0 && px < w && py < h && a[(py | 0) * w + (px | 0)] === 1;
  for (let it = 0; it < rounds; it++) {
    head.fill(-1);
    for (let i = 0; i < n; i++) { const c = ((y[i] / d) | 0) * cols + ((x[i] / d) | 0); next[i] = head[c]; head[c] = i; }
    const g = 0.5 * (1 - (it / rounds) * 0.5);
    const ox = x.slice(), oy = y.slice();
    for (let i = 0; i < n; i++) {
      const cx = (ox[i] / d) | 0, cy = (oy[i] / d) | 0;
      let fx = 0, fy = 0;
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(rows - 1, cy + 1); gy++)
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(cols - 1, cx + 1); gx++)
          for (let j = head[gy * cols + gx]; j >= 0; j = next[j]) {
            if (j === i) continue;
            const dx = ox[i] - ox[j], dy = oy[i] - oy[j], r = Math.hypot(dx, dy) || 1e-6;
            if (r < d) { const f = (d - r) / r; fx += dx * f; fy += dy * f; }
          }
      let nx = ox[i] + fx * g, ny = oy[i] + fy * g;
      if (!inside(nx, ny)) { if (inside(nx, oy[i])) ny = oy[i]; else if (inside(ox[i], ny)) nx = ox[i]; else { nx = ox[i]; ny = oy[i]; } }
      x[i] = nx; y[i] = ny;
    }
  }
  return { x, y, s, ink: ink.length };
}

// 手紙の形から、箱を作る。粒は全部、手紙の上で止まっている。
// 押し縮められた力だけが溜まっていて、それがほどけると粒 1 つあたり speed（画素/秒）の動きになる。
export const SQUEEZE = 0.34; // 手紙の瞬間に、どれだけ押し縮めておくか
export function press(Box, ONE, HZ, mask, { n, seed, speed, squeeze = SQUEEZE }) {
  const g = settle(mask, n, seed);
  if (!g) return null;
  const d = g.s / (1 - squeeze), v = (speed / HZ) * ONE;
  const b = new Box({ w: mask.w, h: mask.h, n, d, k: 1 });
  for (let i = 0; i < n; i++) { b.x[i] = Math.round(g.x[i] * ONE); b.y[i] = Math.round(g.y[i] * ONE); }
  b.kick(0, true);
  b.k = (n * v * v / 2) / b.potential();
  return b;
}
