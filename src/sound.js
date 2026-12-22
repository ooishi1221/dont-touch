// 音も物理のまま。動いている力 → 雨の音、溜まった力 → 和音。
// 手紙の瞬間は粒が全部止まるので、雨はひとりでに止む。
export class Sound {
  constructor() {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    const c = (this.c = new A());
    const out = c.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 4;
    this.master = c.createGain(); this.master.gain.value = 0.9; out.connect(this.master).connect(c.destination); this.out = out;
    const len = c.sampleRate * 4, b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { // まばらな粒の音を混ぜた、雨みたいなざわめき
      const d = b.getChannelData(ch); let p = 0;
      for (let i = 0; i < len; i++) { p = p * 0.93 + (Math.random() * 2 - 1) * 0.07; d[i] = p * 0.9 + (Math.random() < 0.0012 ? (Math.random() * 2 - 1) * 0.8 : 0); }
    }
    const s = (this.rain = c.createBufferSource()); s.buffer = b; s.loop = true;
    const f = (this.dark = c.createBiquadFilter()); f.type = "lowpass"; f.frequency.value = 3000;
    this.rainGain = c.createGain(); this.rainGain.gain.value = 0;
    s.connect(f).connect(this.rainGain).connect(out); s.start();
    this.chordGain = c.createGain(); this.chordGain.gain.value = 0; this.chordGain.connect(out);
    this.oscs = [73.42, 146.83, 220, 329.63, 369.99, 554.37].map((hz, i) => { // D の低いところから
      const o = c.createOscillator(), g = c.createGain(); o.type = i < 2 ? "triangle" : "sine"; o.frequency.value = hz; g.gain.value = [0.5, 0.36, 0.26, 0.17, 0.13, 0.05][i];
      o.connect(g).connect(this.chordGain); o.start(); return { o, hz, off: ((i * 37) % 11) - 5 };
    });
  }
  resume() { this.c?.resume?.(); }
  // move: 動く力 0〜1、held: 溜まった力 0〜1、rate: 時間の速さ、red: ずれた割合
  set(move, held, rate, red) {
    if (!this.c) return; const t = this.c.currentTime, r = Math.min(1, Math.abs(rate));
    this.rainGain.gain.setTargetAtTime(0.66 * move * Math.sqrt(r), t, 0.05);
    this.dark.frequency.setTargetAtTime(180 + 5200 * r * (1 - red * 0.7), t, 0.06);
    this.rain.playbackRate.setTargetAtTime(Math.max(0.08, Math.min(1.9, Math.abs(rate))), t, 0.06);
    this.chordGain.gain.setTargetAtTime(0.34 * Math.pow(Math.max(0, held), 1.4), t, 0.05);
    for (const q of this.oscs) q.o.frequency.setTargetAtTime(q.hz * (1 + red * q.off * 0.012), t, 0.1);
  }
  tick() { // さわった時の、小さい割れる音
    if (!this.c) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = "triangle"; o.frequency.setValueAtTime(2300, t); o.frequency.exponentialRampToValueAtTime(180, t + 0.16);
    g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g).connect(this.out); o.start(); o.stop(t + 0.32);
  }
  hush() { if (this.c) this.set(0, 0, 1, 0); }
}
