// 粒を描く。動いた分だけ線に伸びる（カメラのシャッターと同じ）。
// 色は力のありか: 動いている力は月の光、押し縮められて溜まった力は火の色。
const VS = `#version 300 es
in vec2 q; in vec2 p; in vec2 s; in vec2 e; // 四角の角・位置・伸び・(熱, ずれ)
uniform vec2 world; uniform float size; uniform float px;
out vec2 uv; out float L; out vec2 E;
void main(){
  float l = length(s); vec2 a = l > 1e-4 ? s / l : vec2(1.,0.); vec2 b = vec2(-a.y, a.x);
  float R = size * (2.2 + 4.6 * min(e.x, 1.));
  L = l * .5; uv = vec2(q.x * (L + R), q.y * R); E = e;
  vec2 w = p - s * .5 + a * uv.x + b * uv.y;
  gl_Position = vec4(w.x / world.x * 2. - 1., 1. - w.y / world.y * 2., 0., 1.);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 uv; in float L; in vec2 E; uniform float size; uniform float fade; out vec4 o;
void main(){
  float d = length(vec2(max(abs(uv.x) - L, 0.), uv.y)) / size;
  float core = exp(-d * d * 1.6) * mix(1.05, 2.0, E.x) / (1. + L / size * .4);
  float halo = exp(-d * .62) * .13 * E.x * E.x;
  vec3 moon = vec3(.66, .76, .94), fire = vec3(1., .66, .30), blood = vec3(1., .13, .10);
  vec3 c = mix(moon, fire, smoothstep(.12, .8, E.x));
  c = mix(c, vec3(1., .93, .80), core * core * .42 * smoothstep(.5, 1., E.x));
  c = mix(c, blood, E.y);
  o = vec4(c * (core + halo) * fade, 1.);
}`;

export class Light {
  constructor(canvas, n) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("webgl2");
    this.gl = gl; this.canvas = canvas; this.buf = new Float32Array(n * 6);
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    this.u = Object.fromEntries(["world", "size", "fade"].map((k) => [k, gl.getUniformLocation(pr, k)]));
    const at = (k) => gl.getAttribLocation(pr, k);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at("q")); gl.vertexAttribPointer(at("q"), 2, gl.FLOAT, false, 0, 0);
    this.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    ["p", "s", "e"].forEach((k, i) => { gl.enableVertexAttribArray(at(k)); gl.vertexAttribPointer(at(k), 2, gl.FLOAT, false, 24, i * 8); gl.vertexAttribDivisor(at(k), 1); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0, 0, 0, 1);
  }
  draw(n, world, size, fade) {
    const { gl, u } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (n && fade > 0) {
      gl.uniform2f(u.world, world.w, world.h); gl.uniform1f(u.size, size); gl.uniform1f(u.fade, fade);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, n * 6);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
  }
}
