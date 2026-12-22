// 手紙をリンクの後ろ（#）に入れる。# の後ろはサーバーに送られない。
// 種で軽く混ぜてあるのは、受け取った人がうっかり先に読まないため（暗号ではない）。
import { rng } from "./letter.js";

const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export function seal(letter) {
  const seed = letter.seed & 0xffff, R = rng(seed + 1);
  const u = new TextEncoder().encode(JSON.stringify([letter.text || "", letter.ps || "", letter.ink || 0]));
  const o = new Uint8Array(u.length + 2);
  o[0] = seed >> 8; o[1] = seed & 255;
  for (let i = 0; i < u.length; i++) o[i + 2] = u[i] ^ ((R() * 256) | 0);
  return b64(o);
}

export function open(s) {
  try {
    const o = unb64(s), seed = (o[0] << 8) | o[1], R = rng(seed + 1);
    const u = new Uint8Array(o.length - 2);
    for (let i = 0; i < u.length; i++) u[i] = o[i + 2] ^ ((R() * 256) | 0);
    const [text, ps, ink] = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(u));
    if (typeof text !== "string" || typeof ps !== "string") return null;
    const strokes = Array.isArray(ink) ? ink.filter((q) => Array.isArray(q) && q.every(Number.isFinite)).slice(0, 200) : null;
    if (!text && !strokes?.length) return null;
    return { text: text.slice(0, 40), ps: ps.slice(0, 200), ink: strokes?.length ? strokes : null, seed };
  } catch { return null; }
}
