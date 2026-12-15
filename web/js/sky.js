// The sky behind the galaxy: background stars and a nebula, drawn with WebGL.
// Colours follow the Hubble palette (oxygen in teal, sulphur in amber), thinned to smoke;
// `tint` goes from 0, plain silver, to 1, full colour.
// It is drawn only when the view turns. Without WebGL the background stays plain.
const NOISE = `
precision highp float;
varying vec2 at;
uniform mat3 turn;
uniform vec2 span;
uniform float tint;
float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Each octave is turned, otherwise the noise grid shows as straight edges.
const mat3 TILT = mat3(0., .8, .6, -.8, .36, -.48, -.6, -.48, .64);
float fbm(vec3 p) { float v = 0., a = .5; p = TILT * p; for (int i = 0; i < 6; i++) { v += a * noise(p + 40.); p = TILT * p * 2.03 + 11.7; a *= .5; } return v; }
void main() {
  vec3 d = normalize(turn * vec3(at.x * span.x, -at.y * span.y, 1.));
  vec3 p = d * 2.9 + 4.;
  vec3 warp = vec3(fbm(p + 3.1), fbm(p + 7.9), fbm(p + 13.3));
  float gas = fbm(p + warp * 2.3);
  float band = exp(-pow((d.y + .22 * sin(d.x * 2.4)) * 1.55, 2.));
  float cloud = smoothstep(.35, .72, gas) * (.20 + .80 * band);
  float dust = smoothstep(.40, .64, fbm(p * 2.3 + warp.zxy * 1.8));
  float warm = smoothstep(.42, .60, fbm(p * 1.1 + warp * .7 + 21.));
  vec3 color = mix(vec3(.060, .300, .320), vec3(.460, .200, .070), warm);
  // Bright folds where the gas is dense, dark lanes where dust hides it.
  float fold = pow(smoothstep(.52, .84, gas), 2.);
  color = color * cloud * (1. - .74 * dust) * 1.3 + mix(vec3(.10, .24, .25), vec3(.34, .22, .12), warm) * fold * band * (1. - .5 * dust);
  color += vec3(.012, .022, .024) * band;
  // Smoke rather than paint: most of the colour and half of the light are taken away.
  float grey = dot(color, vec3(.30, .55, .15));
  color = mix(vec3(.96, 1.02, 1.03) * grey, color, tint * .55) * .56;
  // Soft ceiling: text laid over the sky keeps its contrast.
  gl_FragColor = vec4(color / (1. + color * 1.1), 1.);
}`;
const FULL = 'attribute vec2 p; varying vec2 at; void main() { at = p; gl_Position = vec4(p, 0., 1.); }';
const COPY = `
precision highp float;
varying vec2 at;
uniform sampler2D image;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() { gl_FragColor = vec4(vec3(.031, .051, .055) + texture2D(image, at * .5 + .5).rgb + (grain(gl_FragCoord.xy) - .5) / 160., 1.); }`;
const STAR_V = `
attribute vec4 star;
uniform mat3 view;
uniform vec2 span;
uniform float ratio;
varying float light;
varying float heat;
void main() {
  vec3 p = view * star.xyz;
  light = fract(star.w);
  heat = floor(star.w) / 8.;
  gl_Position = p.z > .01 ? vec4(p.x / p.z / span.x, -p.y / p.z / span.y, 0., 1.) : vec4(2., 2., 2., 1.);
  gl_PointSize = (1.5 + 2.6 * light * light) * ratio;
}`;
const STAR_F = `
precision mediump float;
varying float light;
varying float heat;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  vec3 color = mix(vec3(.72, .86, 1.), vec3(1., .80, .60), heat);
  gl_FragColor = vec4(color * (.20 + .60 * light) * smoothstep(1., .2, d), 1.);
}`;

// Repeatable pseudo-random numbers: the same sky every time.
function seeded(seed) {
  let s = seed;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Sky {
  tint = 1;

  constructor(canvas) {
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ready = false; });
    canvas.addEventListener('webglcontextrestored', () => { this.#setup(); this.redraw?.(); });
    this.#setup();
  }

  #setup() {
    const gl = this.gl = this.canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    this.ready = false;
    if (!gl) return;
    const program = (v, f) => {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('Sky shader', gl.getShaderInfoLog(s)); return null; }
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
    };
    this.gas = program(FULL, NOISE);
    this.copy = program(FULL, COPY);
    this.stars = program(STAR_V, STAR_F);
    if (!this.gas || !this.copy || !this.stars) return;

    const buffer = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); return b; };
    this.quad = buffer([-1, -1, 3, -1, -1, 3]);
    const random = seeded(26), points = [];
    this.count = 1500;
    for (let i = 0; i < this.count; i++) {
      // Half of the stars gather along the galactic band.
      const a = random() * 2 * Math.PI, y = i % 2 ? random() * 2 - 1 : (random() + random() + random() - 1.5) * 0.5, r = Math.sqrt(1 - y * y);
      points.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.floor(random() * 8) + Math.min(0.99, random() ** 2.6));
    }
    this.points = buffer(points);
    this.texture = gl.createTexture();
    this.frame = gl.createFramebuffer();
    this.low = null;
    this.ready = true;
  }

  // view: 3x3 rotation, row by row. focal: distance to the screen in CSS pixels.
  draw(width, height, view, focal) {
    if (!this.ready || !width || !height) return;
    const { gl, canvas } = this, ratio = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; this.low = null; }
    const span = [width / 2 / focal, height / 2 / focal];
    // WebGL reads matrices column by column: passing rows gives the inverse rotation.
    const back = new Float32Array(view), forth = new Float32Array([view[0], view[3], view[6], view[1], view[4], view[7], view[2], view[5], view[8]]);
    const use = (p, name, b, size) => { gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, b); const l = gl.getAttribLocation(p, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); };
    const at = (p, n) => gl.getUniformLocation(p, n);

    if (!this.low) {
      this.low = [Math.max(1, Math.round(width / 2.5)), Math.max(1, Math.round(height / 2.5))];
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.low[0], this.low[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.viewport(0, 0, ...this.low);
    use(this.gas, 'p', this.quad, 2);
    gl.uniformMatrix3fv(at(this.gas, 'turn'), false, back);
    gl.uniform2f(at(this.gas, 'span'), ...span);
    gl.uniform1f(at(this.gas, 'tint'), this.tint);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    use(this.copy, 'p', this.quad, 2);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    use(this.stars, 'star', this.points, 4);
    gl.uniformMatrix3fv(at(this.stars, 'view'), false, forth);
    gl.uniform2f(at(this.stars, 'span'), ...span);
    gl.uniform1f(at(this.stars, 'ratio'), ratio);
    gl.drawArrays(gl.POINTS, 0, this.count);
  }
}

export function rotation(yaw, pitch) {
  const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch);
  return [a, 0, b, d * b, c, -d * a, -c * b, d, c * a];
}
