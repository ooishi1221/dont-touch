// src/ を 1 枚の HTML にまとめる。使う道具は node だけ
import { readFileSync as r, writeFileSync as w, mkdirSync } from "node:fs";
const f = (p) => r(new URL(`./src/${p}`, import.meta.url), "utf8");
const js = ["sim.js", "letter.js", "envelope.js", "light.js", "sound.js", "app.js"]
  .map((p) => f(p).replace(/^import .*;\n/gm, "").replace(/^export (?=(const|class|function))/gm, "")).join("\n")
  .replace(/\bopen\(s\)/, "unseal(s)").replace(/open\(location/g, "unseal(location");
const html = f("index.html").replace("<!--STYLE-->", () => `<style>\n${f("style.css")}</style>`).replace("<!--SCRIPT-->", () => `<script type="module">\n${js}</script>`);
mkdirSync(new URL("./dist/", import.meta.url), { recursive: true });
w(new URL("./dist/index.html", import.meta.url), html);
console.log("dist/index.html", (html.length / 1024).toFixed(1), "KB");
