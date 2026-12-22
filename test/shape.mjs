// 試験で使う手紙の代わりの形: 太い H と輪
export function shape(w = 390, h = 760) {
  const m = { w, h, a: new Uint8Array(w * h) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const H = y > 200 && y < 370 && ((x > 60 && x < 115) || (x > 275 && x < 330) || (y > 260 && y < 310 && x > 60 && x < 330));
    const r = Math.hypot(x - 195, y - 480);
    if (H || (r < 85 && r > 38)) m.a[y * w + x] = 1;
  }
  return m;
}
