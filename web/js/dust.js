// The belts of dust between orbits, drawn with WebGL on their own transparent layer.
// Only this layer and the notes are redrawn while the orbits turn; the sky behind stays still.
import { seed, speed } from './orbits.js';

const VERTEX = `
precision highp float;
attribute vec4 grain;
attribute vec2 look;
uniform mat3 view;
uniform vec3 eye;
uniform vec4 lens;
uniform vec4 state;
varying vec4 color;
void main() {
  float a = grain.y + state.x * grain.w, r = grain.x * state.y;
  vec3 p = view * (vec3(cos(a) * r, grain.z * state.y, sin(a) * r) - eye);
  float depth = p.z + lens.w, scale = lens.x / max(depth, 1.);
  gl_Position = depth > 12. ? vec4(p.xy * scale / lens.yz * vec2(1., -1.) + state.zw, 0., 1.) : vec4(2., 2., 2., 1.);
  float size = (.75 + 1.5 * look.x * look.x) * clamp(scale * .9, .62, 1.15);
  gl_PointSize = max(1.6, size * RATIO);
  // Grains smaller than a pixel are drawn fainter rather than smaller.
  float light = (.30 + .85 * look.x) * min(1., size * RATIO / 1.6) * state.y;
  color = vec4(mix(vec3(.80, .86, .86), vec3(.93, .84, .72), look.y), 1.) * light;
}`;
const FRAGMENT = `
precision mediump float;
varying vec4 color;
void main() { gl_FragColor = color * smoothstep(1., .35, length(gl_PointCoord - .5) * 2.); }`;

export class Dust {
  #shape = '';

  constructor(canvas) {
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ready = false; });
    canvas.addEventListener('webglcontextrestored', () => { this.#setup(); this.#shape = ''; this.set(this.belts || []); });
    this.#setup();
  }

  #setup() {
    const gl = this.gl = this.canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    this.ready = false;
    this.count = 0;
    if (!gl) return;
    this.ratio = Math.min(2, devicePixelRatio || 1);
    const p = this.program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX.replaceAll('RATIO', this.ratio.toFixed(2))], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('Dust shader', gl.getShaderInfoLog(s)); return; }
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    this.buffer = gl.createBuffer();
    this.at = Object.fromEntries(['view', 'eye', 'lens', 'state'].map(n => [n, gl.getUniformLocation(p, n)]));
    this.ready = true;
  }

  // width: of the window. A large screen gets more grains, so the belts look as dense as on a small one.
  set(belts, width = 1440) {
    this.belts = belts;
    const crowd = Math.round(Math.max(0.75, Math.min(2.25, (width / 1440) ** 1.4)) * 4) / 4;
    const shape = `${crowd} ${belts.map(b => `${b.r},${b.width}`).join(' ')}`;
    if (shape === this.#shape || !this.ready) return;
    this.#shape = shape;
    const grains = [];
    let i = 0;
    const next = () => seed(`grain${i++}`);
    for (const { r, width } of belts) {
      for (let k = 0, n = crowd * Math.max(1800, Math.min(5200, Math.round(r * width * 0.42))); k < n; k++) {
        // Thick in the middle of the belt, loose at its edges.
        const at = r + (next() + next() + next() - 1.5) * width * 0.95;
        grains.push(at, next() * 2 * Math.PI, (next() + next() - 1) * width * 0.3, speed(at) * (0.85 + next() * 0.3), next() ** 1.7, next());
      }
    }
    const { gl } = this;
    this.count = grains.length / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grains), gl.STATIC_DRAW);
  }

  // shift: where the middle of the disc is, from the middle of the window, in CSS pixels.
  draw(width, height, view, cam, focal, time, open, shift) {
    if (!this.ready || !width || !height) return;
    const { gl, canvas, ratio, at } = this, w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.count) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const [name, size, from] of [['grain', 4, 0], ['look', 2, 16]]) {
      const l = gl.getAttribLocation(this.program, name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, 24, from);
    }
    gl.uniformMatrix3fv(at.view, false, new Float32Array([view[0], view[3], view[6], view[1], view[4], view[7], view[2], view[5], view[8]]));
    gl.uniform3f(at.eye, cam.x, cam.y, cam.z);
    gl.uniform4f(at.lens, focal, width / 2, height / 2, cam.dist);
    gl.uniform4f(at.state, time, open, shift[0] / (width / 2), -shift[1] / (height / 2));
    gl.drawArrays(gl.POINTS, 0, this.count);
  }
}
