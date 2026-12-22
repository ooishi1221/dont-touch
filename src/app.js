import { Box, ONE, HZ } from "./sim.js";
import { press, SQUEEZE } from "./letter.js";
import { seal, open } from "./envelope.js";
import { Light } from "./light.js";
import { Sound } from "./sound.js";

const SEC = 20, S = SEC * HZ; // はじまりから手紙までの歩数
const NMAX = 10000, SPEED = 110, AREA = 300000;
const PUSH = ONE * 0.5; // さわった 1 粒を押す強さ（1 歩に半画素）
const BLOW = 300; // 止まった手紙にさわった時、指のまわりを弾く速さ（画素/秒）
const $ = (id) => document.getElementById(id);
const canvas = $("sky");
const FACE = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",sans-serif';

const DEFAULT = { text: "You waited", ps: "Thank you for not touching.", ink: null, seed: 1222 };
let letter = (location.hash.length > 1 && open(location.hash.slice(1))) || DEFAULT;

let light, sound = null;
let world, scale, box = null, twin = null, peak = 1, moveMax = 1;
let mode = "cover", rate = 1, acc = 0, fade = 0, fadeTo = 0, fadeV = 1.8, dir = 1;
let prevX, prevY, building = 0, redShare = 0, redN = 0, lateBy = 0, clock = 0;
let sayT = 0, own = false; // own: 書いた本人が、渡す前に試している

// ---------- 一度きり ----------
// 覚えるのは手紙の指紋だけ、この端末の中だけ
const mark = () => { let h = 0x811c9dc5; for (const c of seal(letter)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); return "gone:" + (h >>> 0).toString(36); };
const isGone = () => { try { return !!localStorage.getItem(mark()); } catch { return false; } };
function lose() { if (!own) try { localStorage.setItem(mark(), "1"); } catch { /* 覚えられない端末では、開き直すと待てる */ } }

try { light = new Light(canvas, NMAX); } catch { $("title").textContent = "The sand can't move on this screen."; throw 0; }

// ---------- 画面の大きさ → 箱の大きさ（広さはどの端末でも同じ） ----------
function measure() {
  const W = innerWidth, H = innerHeight, dpr = Math.min(3, devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  scale = Math.sqrt((W * H) / AREA);
  return { w: Math.round(W / scale), h: Math.round(H / scale) };
}

// ---------- 手紙 → 型（1 の所に粒が並ぶ） ----------
// 改行が無ければ、文字がいちばん大きくなる行数を選ぶ
function lines(text, w, h) {
  const t = text.split("\n").map((q) => q.trim()).filter(Boolean);
  if (t.length !== 1) return t;
  const words = t[0].split(/\s+/);
  if (words.length > 1) { // 空白のある文は、単語で折る。いちばん大きく見える折り方を選ぶ
    const g = document.createElement("canvas").getContext("2d"); g.font = `800 100px ${FACE}`;
    let out = [t[0]], top = 0;
    for (let cuts = 0; cuts < 1 << Math.min(9, words.length - 1); cuts++) {
      const rows = [words[0]];
      for (let i = 1; i < words.length; i++) (cuts >> (i - 1)) & 1 ? rows.push(words[i]) : (rows[rows.length - 1] += " " + words[i]);
      const f = Math.min((w * 0.9) / Math.max(...rows.map((q) => g.measureText(q).width)), (h * 0.54) / (rows.length * 108));
      if (f > top * 1.02) { top = f; out = rows; }
    }
    return out;
  }
  const c = [...t[0]]; let best = 1, big = 0;
  for (let r = 1; r <= Math.min(4, c.length); r++) {
    const per = Math.ceil(c.length / r), f = Math.min((w * 0.9) / per, (h * 0.62) / (r * 1.08));
    if (f > big * 1.02) { big = f; best = r; }
  }
  const per = Math.ceil(c.length / best);
  return Array.from({ length: best }, (_, i) => c.slice(i * per, (i + 1) * per).join("")).filter(Boolean);
}
function stencil(L, w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = g.strokeStyle = "#fff"; g.lineJoin = g.lineCap = "round";
  const mid = L.ps ? 0.4 : 0.47, room = L.ps ? 0.54 : 0.64; // 追伸があれば、下をあける
  if (L.ink) {
    const s = Math.min(w * 0.9, h * room), ox = w / 2, oy = h * mid;
    g.lineWidth = s * 0.052;
    for (const q of L.ink) {
      g.beginPath();
      for (let i = 0; i < q.length; i += 2) { const X = ox + (q[i] / 100) * s, Y = oy + (q[i + 1] / 100) * s; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }
      if (q.length === 2) g.lineTo(ox + (q[0] / 100) * s + 0.1, oy + (q[1] / 100) * s);
      g.stroke();
    }
  } else {
    const rows = lines(L.text, w, h), fit = w * 0.9, cap = Math.min(h * 0.42, w * 0.7);
    const m = rows.map((r) => {
      g.font = `800 100px ${FACE}`;
      const b = g.measureText(r), bw = b.actualBoundingBoxLeft + b.actualBoundingBoxRight;
      const f = Math.min((fit / bw) * 100, (cap / (b.actualBoundingBoxAscent + b.actualBoundingBoxDescent)) * 100);
      return { r, f, up: (b.actualBoundingBoxAscent * f) / 100, dn: (b.actualBoundingBoxDescent * f) / 100, mid: ((b.actualBoundingBoxRight - b.actualBoundingBoxLeft) / 2) * (f / 100) };
    });
    const gap = w * 0.055; let tall = m.reduce((a, q) => a + q.up + q.dn, 0) + gap * (m.length - 1);
    const z = Math.min(1, (h * room) / tall); tall *= z;
    let y = h * mid - tall / 2; g.textAlign = "left";
    for (const q of m) { g.font = `800 ${q.f * z}px ${FACE}`; g.fillText(q.r, w / 2 - q.mid * z, y + q.up * z); y += (q.up + q.dn + gap) * z; }
  }
  const d = g.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h); let ink = 0;
  for (let i = 0; i < a.length; i++) if (d[i * 4 + 3] > 127) { a[i] = 1; ink++; }
  return { w, h, a, ink };
}

function build(L) {
  world = measure();
  const m = stencil(L, world.w, world.h);
  if (m.ink < 60) return false;
  // 粒が小さくなりすぎると計算が荒れるので、墨が少ない手紙は粒も少なく
  const least = 3.2 * (1 - SQUEEZE), n = Math.min(NMAX, Math.floor((m.ink * 1.1547) / (least * least)));
  box = press(Box, ONE, HZ, m, { n, seed: L.seed, speed: SPEED });
  peak = 0; for (let i = 0; i < n; i++) peak += box.heat[i]; peak /= n;
  moveMax = (box.n * ((SPEED / HZ) * ONE) ** 2) / 2;
  box.step = S; twin = null; redN = 0; redShare = 0;
  prevX = box.x.slice(); prevY = box.y.slice();
  return true;
}

// ---------- 言葉 ----------
const on = (id, v) => $(id).classList.toggle("on", v);
const show = (id, v) => { $(id).hidden = !v; };
// 真ん中の言葉。前の言葉が消えきってから、次が出る
function say(t, hold) {
  clearTimeout(sayT); const busy = $("say").classList.contains("on"); on("say", false);
  sayT = setTimeout(() => { $("say").textContent = t; on("say", true); if (hold) sayT = setTimeout(quiet, hold); }, busy ? 1500 : 60);
}
const quiet = () => { clearTimeout(sayT); on("say", false); };
// 下のボタン。main は塗り、plain はその下の文字だけ
function acts(...list) {
  on("acts", list.length > 0);
  if (list.length) for (const id of ["open", "write", "share", "tryIt"]) show(id, list.includes(id));
}
function clear() { for (const i of ["title", "ps", "desk"]) on(i, false); acts(); }
function writing(t, plain) { $("write").textContent = t; $("write").className = plain ? "plain" : "main"; }

// ---------- 流れ ----------
let said = 0;
const LINES = [[1.7, "Don't touch.", 3300], [7, "Touch it, and it's gone forever.", 3600], [12.6, "You want to, don't you.", 2600]]; // 最後の 3 秒は、何も言わない
function wait() {
  mode = "wait"; dir = 1; rate = 1; acc = 0; said = 0; fadeTo = 1; fadeV = 1.8; clock = 0;
  clear(); quiet();
}

// 届いた。ここで時間を止める。さわるまで、ずっとこのまま
function hold() {
  mode = "hold"; rate = 0; acc = 0; clock = 0; quiet();
  prevX.set(box.x); prevY.set(box.y); box.kick(0, true);
  if (letter.ps) { $("ps").textContent = letter.ps; $("ps").lang = /[ぁ-んァ-ヶ一-龠]/.test(letter.ps) ? "ja" : "en"; setTimeout(() => { if (mode === "hold") on("ps", true); }, 1500); }
}

function touch(e) {
  const x = e.clientX / scale, y = e.clientY / scale;
  if (mode === "wait") {
    if (clock < 2.6) return; // 「ひらく」を 2 回押した指で、終わらせない
    lose(); lateBy = (S - box.step) / HZ;
    twin = box.clone(); box.nudge(x, y, PUSH);
    mode = "broken"; clock = 0; said = 0; quiet(); sound?.tick();
  } else if (mode === "broken") box.nudge(x, y, PUSH);
  else if (mode === "hold") {
    lose(); box.blow(x, y, 110, (BLOW / HZ) * ONE);
    mode = "burst"; clock = 0; rate = 0.3; on("ps", false); sound?.tick();
  }
}
canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); touch(e); });

// 全部消えて暗くなってから、はじめて出す
function over() {
  mode = "over"; rate = 0; sound?.hush();
  if (own) { build(letter); building = 1; return; } // 渡す前の砂嵐に戻す
  writing(letter === DEFAULT ? "Write a letter" : "Write back"); acts("write");
}

// いまの速さ（1 = ふつうの時間）
const ease = (a) => { a = Math.max(0, Math.min(1, a)); return a * a * (3 - 2 * a); };
function pace() {
  if (mode === "sending") return Math.min(9, 0.05 + clock * clock * 0.9, 0.8 + (box.step / HZ) * 4);
  if (mode === "burst") return 0.3 + 0.7 * ease(clock / 1.1);
  if (mode === "broken") return 1; // さわった人のためには、時間は止まってくれない
  return 0.02 + 0.98 * ease(Math.abs(box.step - S) / HZ / 0.5);
}

function advance(dt) {
  const want = pace(); rate += (want - rate) * Math.min(1, dt * (mode === "sending" ? 9 : 60));
  if (mode === "wait" && want < rate) rate = want;
  acc += dt * HZ * rate;
  const limit = performance.now() + 12;
  while (acc >= 1) {
    if (dir < 0 && box.step <= 0) { acc = 0; return stowed(); }
    prevX.set(box.x); prevY.set(box.y);
    const last = acc < 2;
    if (dir > 0) { box.forward(last); twin?.forward(); } else box.backward(last);
    acc -= 1;
    if (mode === "wait" && box.step >= S) return hold();
    if (performance.now() > limit) { if (acc > 1) { acc = 0; box.kick(0, true); } break; }
  }
}

function script(dt) {
  clock += dt;
  if (mode === "wait") {
    if (said < LINES.length && clock >= LINES[said][0]) { const [, t, hold] = LINES[said++]; say(t, hold); }
  } else if (mode === "broken") {
    // あと少しだった時は、こわれた手紙が通り過ぎるのを、だまって見せる
    if (!said && clock > (lateBy < 3.2 ? lateBy + 1 : 0.9)) { said = 1; say(lateBy < 3.2 ? `You were ${lateBy.toFixed(1)} seconds away.` : "It won't come now.", 3800); }
    if (clock > 6) { fadeTo = 0; fadeV = 0.8; }
    if (clock > 11.5) over();
  } else if (mode === "burst") {
    if (clock > 2.6) { fadeTo = 0; fadeV = 0.7; }
    if (clock > 8.6) over();
  }
}

// ---------- 描く ----------
function paint() {
  if (!box) return light.draw(0, { w: 1, h: 1 }, 1, 0);
  const { n, x, y, heat } = box, b = light.buf, f = Math.max(0, Math.min(1, acc)), k = 1 / ONE;
  const shutter = Math.min(2.2, Math.abs(rate)) * (HZ / 50); // 開いている間に進む歩数
  let move = 0, held = 0, red = 0; const D2 = (ONE * 0.6) ** 2;
  for (let i = 0, o = 0; i < n; i++, o += 6) {
    const dx = x[i] - prevX[i], dy = y[i] - prevY[i];
    b[o] = (prevX[i] + dx * f) * k; b[o + 1] = (prevY[i] + dy * f) * k;
    b[o + 2] = dx * k * shutter; b[o + 3] = dy * k * shutter;
    const h = heat[i] / peak; b[o + 4] = h > 1.4 ? 1.4 : h;
    move += dx * dx + dy * dy; held += heat[i];
    let r = 0;
    if (twin) { const ex = x[i] - twin.x[i], ey = y[i] - twin.y[i], e2 = ex * ex + ey * ey; if (e2 > D2) { red++; r = 1; } else r = e2 / D2; }
    b[o + 5] = r;
  }
  redN = red; redShare = twin ? red / n : 0;
  // 止まっている間は、息をするくらいだけ光がゆれる。和音は少しずつ遠くへ
  const still = mode === "hold", breath = still ? 1 - 0.05 * (1 - Math.cos(clock * 1.1)) : 1;
  if (still) held *= 0.45 + 0.55 * Math.exp(-clock / 7);
  light.draw(n, world, 0.8, fade * breath);
  if (sound && mode !== "over" && fade > 0.004) sound.set(Math.min(1.3, move / 2 / moveMax) * fade, (held / n / peak) * fade, rate, redShare);
}

let lastT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0); lastT = t;
  if (building) return prepare();
  fade += (fadeTo - fade) * Math.min(1, dt * fadeV);
  if (mode === "hold") clock += dt;
  else if (box && ["wait", "broken", "burst", "sending"].includes(mode)) { advance(dt); script(dt); }
  paint();
}

// 手紙の瞬間から、はじまりを計算する（読む人には見せない）
function prepare() {
  const end = performance.now() + 26;
  while (box.step > 0 && performance.now() < end) box.backward();
  $("open").textContent = "Open";
  if (box.step === 0) { building = 0; prevX.set(box.x); prevY.set(box.y); box.kick(0, true); if (own && mode === "over") { fadeTo = 1; fadeV = 1.8; stowed(); } else if (opened) begin(); }
}
let opened = false;
function begin() { wait(); }
function load() {
  fade = 0; fadeTo = 0; own = false; quiet();
  on("ps", false); on("desk", false);
  if (isGone()) { // もう開けない手紙
    mode = "gone"; box = null; building = 0; opened = false;
    $("title").textContent = "The letter is gone."; on("title", true); writing("Write a letter"); return acts("write");
  }
  if (!build(letter)) { letter = DEFAULT; build(letter); }
  building = 1;
  if (opened) return clear();
  mode = "cover"; $("title").textContent = "A letter for you."; on("title", true); $("open").disabled = false;
  if (letter === DEFAULT) { writing("Write a letter", true); acts("open", "write"); } else acts("open");
}

$("open").onclick = () => {
  if (opened) return; opened = true;
  try { sound = sound || new Sound(); sound.resume(); } catch { sound = null; }
  if (building) { $("open").disabled = true; } else begin();
};

// ---------- 書く ----------
let strokes = [], drawing = null, byHand = false;
const pad = $("pad");
function padFit() { const r = pad.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); pad.width = r.width * d; pad.height = r.height * d; padDraw(); }
function padDraw() {
  const g = pad.getContext("2d"), W = pad.width, H = pad.height, s = Math.min(W * 0.96, H * 0.96);
  g.clearRect(0, 0, W, H); g.strokeStyle = "#ffcf94"; g.lineWidth = s * 0.052; g.lineCap = g.lineJoin = "round";
  if (!strokes.length && !drawing) { g.fillStyle = "#6f6b64"; g.font = `${17 * (devicePixelRatio || 1)}px "Hiragino Mincho ProN",serif`; g.textAlign = "center"; g.fillText("Draw here", W / 2, H / 2); }
  for (const q of drawing ? [...strokes, drawing] : strokes) { g.beginPath(); for (let i = 0; i < q.length; i += 2) { const X = W / 2 + (q[i] / 100) * s, Y = H / 2 + (q[i + 1] / 100) * s; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } if (q.length === 2) g.lineTo(W / 2 + (q[0] / 100) * s + 0.1, H / 2 + (q[1] / 100) * s); g.stroke(); }
}
function padAt(e) { const r = pad.getBoundingClientRect(), s = Math.min(r.width * 0.96, r.height * 0.96), c = (v) => Math.max(-50, Math.min(50, Math.round(v * 2) / 2)); return [c(((e.clientX - r.left - r.width / 2) / s) * 100), c(((e.clientY - r.top - r.height / 2) / s) * 100)]; }
pad.addEventListener("pointerdown", (e) => { e.preventDefault(); pad.setPointerCapture(e.pointerId); drawing = padAt(e); padDraw(); });
pad.addEventListener("pointermove", (e) => { if (!drawing) return; const p = padAt(e), n = drawing.length; if (Math.hypot(p[0] - drawing[n - 2], p[1] - drawing[n - 1]) >= 1.8) { drawing.push(...p); padDraw(); } });
const lift = () => { if (drawing) { strokes.push(drawing); drawing = null; padDraw(); ready(); } };
pad.addEventListener("pointerup", lift); pad.addEventListener("pointercancel", lift);
const ready = () => { $("send").disabled = byHand ? !strokes.length : !$("text").value.trim(); };
$("text").addEventListener("input", ready);

$("write").onclick = () => {
  mode = "desk"; quiet(); fadeTo = 0; building = 0;
  try { sound = sound || new Sound(); sound.resume(); sound.hush(); } catch { sound = null; }
  clear();
  on("desk", true); ready(); if (byHand) padFit(); else $("text").focus();
};
$("mode").onclick = () => {
  byHand = !byHand; strokes = []; show("pad", byHand); $("text").hidden = byHand; $("mode").textContent = byHand ? "Type it" : "Draw it"; ready();
  if (byHand) padFit(); else $("text").focus();
};
$("back").onclick = () => { opened = false; load(); };
$("send").onclick = () => {
  document.activeElement?.blur?.();
  const L = { text: byHand ? "" : $("text").value.trim(), ps: $("psIn").value.trim(), ink: byHand ? strokes : null, seed: (Math.random() * 65536) | 0 };
  setTimeout(() => { // キーボードが引っ込んで、画面が元の大きさに戻ってから
    if (!build(L)) return;
    letter = L; on("desk", false); fade = 0; fadeTo = 1; fadeV = 1.8; mode = "sending"; dir = -1; rate = 0; acc = 0; clock = -0.9; own = true;
  }, 320);
};
function stowed() {
  mode = "stowed"; rate = 0; const s = seal(letter);
  history.replaceState(null, "", "#" + s);
  $("title").textContent = "It's in the sand now.\nIt arrives only once."; on("title", true); acts("share", "tryIt"); acc = 0; sound?.hush();
}
$("tryIt").onclick = wait; // 試す時は、消えたことにしない
$("share").onclick = async () => {
  const url = location.origin + location.pathname + location.hash, b = $("share");
  try { if (navigator.share) return await navigator.share({ title: "Don't Touch", text: "A letter in the sand. It arrives only once.", url }); } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; } catch { prompt("Send this link", url); }
  setTimeout(() => (b.textContent = "Send the sand"), 2400);
};

// ---------- 端末の都合 ----------
let rz = 0, lastW = innerWidth;
addEventListener("resize", () => {
  if (mode === "desk") { if (byHand) padFit(); return; }
  if (["over", "gone", "broken", "burst"].includes(mode)) return; // 終わった手紙は、組み直さない
  if (innerWidth === lastW) return; // 帯の出入りや、キーボードの分は無視
  lastW = innerWidth; clearTimeout(rz); rz = setTimeout(() => { const mine = own; load(); own = mine; }, 250);
});
document.addEventListener("visibilitychange", () => { if (document.hidden) sound?.c?.suspend?.(); else sound?.resume(); });
document.addEventListener("gesturestart", (e) => e.preventDefault());
addEventListener("hashchange", () => { const l = open(location.hash.slice(1)); if (l && !own) { letter = l; opened = false; load(); } });

if (location.search === "?dev") globalThis.__snd = () => sound;
if (location.search === "?dev") globalThis.__jump = (to) => { while (box.step < to) { box.forward(); twin?.forward(); } };
globalThis.__s = () => ({ mode, step: box?.step, n: box?.n, d: box?.d, k: box?.k, redN, rate, own, lateBy, clock, hash: box?.hash(), world, fade, building });
load(); requestAnimationFrame(frame);
