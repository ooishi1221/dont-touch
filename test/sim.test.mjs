import test from "node:test";
import assert from "node:assert/strict";
import { Box, ONE, HZ } from "../src/sim.js";
import { press } from "../src/letter.js";
import { seal, open } from "../src/envelope.js";
import { shape } from "./shape.mjs";

const m = shape(), N = 10000, S = 20 * HZ;
const letter = press(Box, ONE, HZ, m, { n: N, seed: 7, speed: 110 });
const on = (b, sx = 0, sy = 0) => { let c = 0; for (let i = 0; i < N; i++) { const X = ((b.x[i] / ONE) | 0) - sx, Y = ((b.y[i] / ONE) | 0) - sy; if (X >= 0 && Y >= 0 && X < m.w && Y < m.h && m.a[Y * m.w + X]) c++; } return c / N; };
const start = letter.clone(); for (let i = 0; i < S; i++) start.backward();

test("20 秒戻して 20 秒進めると、手紙に 1 ビットもずれずに着く", () => {
  const b = start.clone(); for (let i = 0; i < S; i++) b.forward();
  assert.equal(b.hash(), letter.hash()); assert.ok(b.same(letter));
});
test("はじまりの砂嵐に、字の形は残っていない（ずらした形と差が無い）", () => {
  const o = []; for (let a = 0; a < 16; a++) for (const r of [18, 26, 34]) o.push(on(start, Math.round(r * Math.cos(a * Math.PI / 8)), Math.round(r * Math.sin(a * Math.PI / 8))));
  const mean = o.reduce((p, q) => p + q, 0) / o.length;
  assert.ok(Math.abs(on(start) - mean) < 0.012, `${on(start)} / ${mean}`);
  assert.ok(on(letter) > 0.99);
});
test("はじめに 1 粒を 1/65536 画素だけ押すと、手紙は来ない", () => {
  const b = start.clone(); b.nudge(195, 700, 1); for (let i = 0; i < S; i++) b.forward();
  let red = 0; for (let i = 0; i < N; i++) if (Math.hypot(b.x[i] - letter.x[i], b.y[i] - letter.y[i]) > ONE / 2) red++;
  assert.ok(red > N * 0.99, `${red}`); assert.ok(on(b) < 0.3, `${on(b)}`);
});
test("1 秒前にさわると、こわれるのは近くだけ", () => {
  const b = start.clone(); for (let i = 0; i < S - HZ; i++) b.forward(); b.nudge(195, 700, ONE / 2); for (let i = 0; i < HZ; i++) b.forward();
  assert.ok(on(b) > 0.95, `${on(b)}`);
});
test("止まった手紙を指で弾くと、もう手紙には見えない", () => {
  const b = letter.clone(); b.blow(195, 420, 110, (300 / HZ) * ONE); for (let i = 0; i < HZ * 2; i++) b.forward();
  assert.ok(on(b) < 0.4, `${on(b)}`);
});
test("封をして開けると、同じ手紙。壊れた封は開かない", () => {
  const L = { text: "おかえり\nmy dear", ps: "追伸 ♪", ink: null, seed: 7 };
  assert.deepEqual(open(seal(L)), L);
  const D = { text: "", ps: "", ink: [[0, 0, 10.5, -20], [3, 4]], seed: 9 }; assert.deepEqual(open(seal(D)), D);
  for (const bad of ["", "x", "!!!!", "AAAAAAAA", seal(L).slice(0, -5)]) assert.equal(open(bad), null);
});
