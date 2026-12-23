import { Theme } from '../../../shared/themes';
import { StickView } from '../render/renderer';
import { Look, Power, Shape } from './build';
import { Body, CandySim, FLARE, State } from './sim';

/** Seconds a new plate takes to build itself. */
export const INTRO = 1.5;
/** How far the camera looks down, and half its view across the short side, as a tangent. */
const PITCH = 0.95;
const LENS = 0.34;
const SHADOW_SIZE = 1536;
const FLOATS = 16;
const SHAPES: Shape[] = ['box', 'can', 'ball', 'gum', 'ring'];
/** How rounded each shape's edges are. 1 is a ball; 0 means its mesh already has its final form. */
const ROUND: Record<Shape, number> = { box: 0.32, can: 0.45, ball: 1, gum: 0, ring: 0 };
/** Towards the light. */
const SUN = norm([-0.5, 0.35, 1]);

type V3 = [number, number, number];
function norm(v: V3): V3 {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}
const rgb = (c: string): V3 => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as V3;
const blend = (a: V3, b: V3, k: number): V3 => [0, 1, 2].map((i) => a[i] * (1 - k) + b[i] * k) as V3;

/** Each vertex is a corner (scaled by the half-size, less the rounding) and a normal. */
interface Mesh {
  verts: number[];
  index: number[];
}

function boxMesh(): Mesh {
  const verts: number[] = [];
  const index: number[] = [];
  const steps: [number, number][] = [[-1, -1], [-1, 0], [1, 0], [1, 1]];
  for (let axis = 0; axis < 3; axis++) {
    for (const s of [-1, 1]) {
      const base = verts.length / 6;
      for (const [cu, nu] of steps) {
        for (const [cv, nv] of steps) {
          const c: V3 = [0, 0, 0];
          const n: V3 = [0, 0, 0];
          c[axis] = n[axis] = s;
          c[(axis + 1) % 3] = cu;
          n[(axis + 1) % 3] = nu;
          c[(axis + 2) % 3] = cv;
          n[(axis + 2) % 3] = nv;
          verts.push(...c, ...norm(n));
        }
      }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const a = base + i * 4 + j;
        index.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
      }
    }
  }
  return { verts, index };
}

/** Spin a profile of [radius, height, normal out, normal up] about z. */
function spun(profile: number[][], turns = 20): Mesh {
  const verts: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= turns; i++) {
    const [c, s] = [Math.cos((i / turns) * Math.PI * 2), Math.sin((i / turns) * Math.PI * 2)];
    for (const [r, z, nr, nz] of profile) {
      const l = Math.hypot(nr, nz) || 1;
      verts.push(c * r, s * r, z, (c * nr) / l, (s * nr) / l, nz / l);
    }
  }
  const m = profile.length;
  for (let i = 0; i < turns; i++) for (let j = 0; j < m - 1; j++) {
    const a = i * m + j;
    index.push(a, a + 1, a + m, a + 1, a + m + 1, a + m);
  }
  return { verts, index };
}

const arc = (n: number, fn: (a: number) => number[], from = -Math.PI / 2, to = Math.PI / 2) =>
  Array.from({ length: n + 1 }, (_, i) => fn(from + ((to - from) * i) / n));

const MESHES: Record<Shape, Mesh> = {
  box: boxMesh(),
  can: spun([[0, -1, 0, -1], [1, -1, 0, -1], [1, -1, 1, -1], [1, -1, 1, 0], [1, 1, 1, 0], [1, 1, 1, 1], [1, 1, 0, 1], [0, 1, 0, 1]], 40),
  ball: spun(arc(10, (a) => [0, 0, Math.cos(a), Math.sin(a)])),
  gum: spun([[0, -1, 0, -1], [0.92, -1, 0, -1], [1, -0.88, 1, -0.3], [0.97, -0.5, 1, 0.12], [0.88, 0.1, 1, 0.25], [0.74, 0.55, 1, 0.6], [0.5, 0.86, 0.6, 1], [0.22, 0.98, 0.15, 1], [0, 1, 0, 1]]),
  ring: spun(arc(10, (a) => [0.66 + 0.34 * Math.cos(a), Math.sin(a), Math.cos(a), Math.sin(a)], 0, Math.PI * 2), 24),
};

// ---------- Shaders ----------
const PIECE_VS = `#version 300 es
layout(location=0) in vec3 c;
layout(location=1) in vec3 n;
layout(location=2) in vec4 iPos;
layout(location=3) in vec4 iTurn;
layout(location=4) in vec4 iHalf;
layout(location=5) in vec4 iColor;
uniform mat4 view, light;
out vec3 vWorld, vLocal, vNormal, vColor;
out vec4 vShade;
flat out float vLook;
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 h = iHalf.xyz;
  float r = iHalf.w * min(h.x, min(h.y, h.z));
  vec3 local = c * (h - r) + n * r;
  vNormal = turn(iTurn, iHalf.w > 0.0 ? n : normalize(n / h));
  vLocal = local;
  vWorld = iPos.xyz + turn(iTurn, local * iPos.w);
  vColor = iColor.rgb;
  // Ten is added to the look of candy that has just become small enough to eat.
  vLook = iColor.a;
  vShade = light * vec4(vWorld, 1.0);
  gl_Position = view * vec4(vWorld, 1.0);
}`;

const SHADE = `
uniform highp sampler2DShadow shade;
float sun(vec4 s, float bias) {
  vec3 p = s.xyz * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;
  float t = 0.0, d = 0.9 / float(${SHADOW_SIZE});
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) t += texture(shade, vec3(p.xy + vec2(i, j) * d, p.z - bias));
  return t / 9.0;
}`;

const PIECE_FS = `#version 300 es
precision highp float;
in vec3 vWorld, vLocal, vNormal, vColor;
in vec4 vShade;
flat in float vLook;
uniform vec3 eye, sunDir, hole, tint;
uniform float depth, flash, time;
out vec4 color;
${SHADE}
float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  // Candy standing between you and the hole turns to mesh, so the hole is never lost.
  vec3 toHole = vec3(hole.xy, 0.0) - eye;
  float len = length(toHole);
  vec3 dir = toHole / len;
  float along = dot(vWorld - eye, dir);
  float off = length(vWorld - eye - dir * along);
  if (along < len - hole.z * 1.8 && off < hole.z * (0.75 + 0.25 * along / len)) {
    ivec2 g = ivec2(gl_FragCoord.xy) / 2;
    if (((g.x + g.y) & 1) == 0) discard;
  }
  vec3 n = normalize(vNormal), v = normalize(eye - vWorld), base = vColor;
  vec3 cream = vec3(1.0, 0.96, 0.9);
  float gloss = 1.0, glow = 0.0, look = vLook;
  if (look > 9.5) {
    look -= 10.0;
    glow = flash;
  }
  if (look < 0.5) {
  } else if (look < 1.5) {
    // Sugar: a frosting of bright and dull grains.
    float g = hash(floor(vLocal * 16.0));
    base = mix(base, cream, 0.12 + 0.3 * step(0.62, g));
    gloss = 0.25 + 1.2 * step(0.9, g);
  } else if (look < 2.5) {
    float s = fract((atan(vLocal.y, vLocal.x) / 6.2832 * 2.0) + vLocal.z * 0.9);
    float w = fwidth(vLocal.z) * 1.5 + 0.02;
    base = mix(base, cream, smoothstep(0.5 - w, 0.5, s) * (1.0 - smoothstep(1.0 - w, 1.0, s)));
  } else if (look < 3.5) {
    vec2 g = abs(fract(vLocal.xy * 2.4) - 0.5);
    base *= 1.0 - 0.22 * smoothstep(0.34, 0.44, max(g.x, g.y));
    gloss = 0.35;
  } else if (look < 4.5) {
    // Hundreds and thousands.
    vec3 q = floor(vLocal * 7.0);
    float g = hash(q);
    vec3 f = fract(vLocal * 7.0) - 0.5;
    if (g > 0.72 && dot(f, f) < 0.16) base = 0.62 + 0.38 * cos(6.2832 * (g * 9.0 + vec3(0.0, 0.33, 0.67)));
    gloss = 0.6;
  } else if (look < 5.5) {
    float b = smoothstep(0.1, 0.13, abs(vLocal.z));
    base = mix(cream, base, b);
    gloss = 0.5;
  } else if (look < 6.5) {
    // Jelly: light gets in at the edges and comes out brighter.
    float edge = 1.0 - max(dot(n, v), 0.0);
    base = mix(base * 0.92, mix(base, vec3(1.0), 0.45), edge * edge);
    gloss = 2.2;
  } else {
    glow = 0.35 + 0.25 * sin(time * 5.0);
  }
  float d = dot(n, sunDir);
  float lit = max(d, 0.0) * sun(vShade, 0.0016 + 0.003 * (1.0 - max(d, 0.0)));
  float sky = 0.5 + 0.5 * n.z;
  // Less light gets down between things near the ground.
  float low = 0.8 + 0.2 * smoothstep(-0.2, 1.2, vWorld.z);
  vec3 col = base * (mix(vec3(0.5, 0.4, 0.5), vec3(0.7, 0.7, 0.78), sky) * low + vec3(0.48, 0.44, 0.38) * lit);
  vec3 h = normalize(sunDir + v);
  col += gloss * (0.5 * pow(max(dot(n, h), 0.0), 60.0) * step(0.01, lit) + 0.16 * pow(1.0 - max(dot(n, v), 0.0), 3.0) * sky);
  col = mix(col, vec3(1.0, 0.97, 0.82), glow * 0.7);
  col = mix(col, tint * 0.12, smoothstep(0.0, -depth * 0.75, vWorld.z));
  color = vec4(col, 1.0);
}`;

const GROUND_VS = `#version 300 es
layout(location=0) in vec3 c;
layout(location=1) in vec3 n;
uniform mat4 view, light;
uniform vec3 hole, spot;
uniform float wall, depth;
out vec3 vWorld;
out vec4 vShade;
void main() {
  float down = (1.0 - c.z) * 0.5 * depth;
  vWorld = wall > 0.5 ? vec3(hole.xy + c.xy * (hole.z + down * ${FLARE.toFixed(2)}), -down) : vec3(spot.xy + c.xy * 90.0, 0.0);
  vShade = light * vec4(vWorld, 1.0);
  gl_Position = view * vec4(vWorld, 1.0);
}`;

const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec4 vShade;
uniform vec3 hole, plate, plate2, cloth, tint, rimLow;
uniform float wall, radius, share, depth;
out vec4 color;
${SHADE}
void main() {
  if (wall > 0.5) {
    // The cylinder comes with a lid. Leave the hole open.
    if (vWorld.z > -0.0005) discard;
    float k = -vWorld.z / depth;
    float bands = 0.92 + 0.08 * step(0.5, fract(-vWorld.z * 1.4));
    color = vec4(tint * bands * mix(0.72, 0.07, smoothstep(0.0, 0.62, k)), 1.0);
    return;
  }
  vec2 d = vWorld.xy - hole.xy;
  float to = length(d), px = fwidth(to);
  if (to < hole.z) discard;
  // The plate has a scalloped edge and a ring of dots; the cloth under it is checked.
  float far = length(vWorld.xy), a = atan(vWorld.y, vWorld.x), fw = fwidth(far);
  float n = floor(radius * 3.0);
  float edge = radius + 0.22 * abs(sin(a * n * 0.5));
  vec2 g = fract(vWorld.xy / 3.2);
  vec3 below = cloth * (1.0 - 0.05 * (step(0.5, g.x) + step(0.5, g.y)));
  below *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 1.1, length(vWorld.xy - vec2(0.35, -0.25)) - radius));
  vec3 top = mix(plate, plate2, 0.35 * smoothstep(fw, 0.0, abs(far - radius + 1.0) - 0.05));
  vec2 dot2 = vec2((fract(a / 6.2832 * n) - 0.5) * 6.2832 * radius / n, far - radius + 0.42);
  top = mix(top, plate2, 0.8 * (1.0 - smoothstep(0.2, 0.2 + fw, length(dot2))));
  vec3 col = mix(top, below, smoothstep(edge, edge + fw, far));
  col *= 0.72 + 0.28 * sun(vShade, 0.0012);
  // The rim fills clockwise from the top as the plate empties.
  float w = 0.1 + 0.03 * hole.z;
  float turn = fract(atan(d.x, -d.y) / 6.2832 + 1.0);
  vec3 rim = turn < share ? tint : rimLow;
  col = mix(rim, col, smoothstep(w - px, w, to - hole.z));
  color = vec4(col, 1.0);
}`;

const EMPTY_FS = `#version 300 es
precision mediump float;
void main() {}`;

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join('\n') || 'Shader link failed');
  }
  return p;
}

/** A matrix (columns first) from three rows of [x, y, z, offset] and one for w. */
const matrix = (rows: number[][]): Float32Array => new Float32Array([0, 1, 2, 3].flatMap((c) => rows.map((r) => r[c])));
const row = (dir: V3, at: V3, k: number, add = 0): number[] => [dir[0] * k, dir[1] * k, dir[2] * k, -(dir[0] * at[0] + dir[1] * at[1] + dir[2] * at[2]) * k + add];

const POWER_COLORS: Record<Power, string> = { boom: '#ff5a6e', giant: '#ffd650' };

interface Crumb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  color: string;
  size: number;
}

/** Everything the graphics card holds. Built again if the browser takes the context away. */
interface Gpu {
  piece: WebGLProgram;
  caster: WebGLProgram;
  ground: WebGLProgram;
  vaos: { vao: WebGLVertexArrayObject; count: number }[];
  instances: WebGLBuffer;
  shadowTex: WebGLTexture;
  shadowFbo: WebGLFramebuffer;
}

/** Draws candy mode in WebGL 2, with sprinkles, words and the touch stick on a flat canvas over it. */
export class CandyRenderer {
  sim: CandySim | null = null;
  stick: StickView | null = null;
  /** Seconds since the plate began to build itself. */
  age = 0;

  private gl: WebGL2RenderingContext | null;
  private gpu: Gpu | null = null;
  private flat: CanvasRenderingContext2D;
  private uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private data = new Float32Array(0);
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  /** Most pixels per point, and the average time between frames. */
  private sharpest = 2;
  private pace = 1 / 60;
  private span = 14;
  private camX = 0;
  private camY = 0;
  private lastT = 0;
  private view = new Float32Array(16);
  private crumbs: Crumb[] = [];
  private words: { text: string; small: string; t: number; life: number } | null = null;
  /** Rings that spread over the plate, how hard the view shakes, and how brightly new prey glows. */
  private waves: { x: number; y: number; from: number; to: number; t: number; color: string }[] = [];
  private shake = 0;
  private flash = 0;
  private fresh = new Set<number>();
  /** Radius the hole had when the last plate ended, for the next one to open from. */
  private opening = 0;

  constructor(private canvas: HTMLCanvasElement, private top: HTMLCanvasElement, public theme: Theme) {
    this.flat = top.getContext('2d')!;
    this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!this.gl) return;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.gpu = null;
    });
    canvas.addEventListener('webglcontextrestored', () => this.build());
    this.build();
  }

  /** False when this browser can't draw candy mode at all. */
  get works(): boolean {
    return this.gl !== null;
  }

  private build(): void {
    const gl = this.gl!;
    this.uniforms.clear();
    const instances = gl.createBuffer()!;
    const vaos = SHAPES.map((s) => {
      const { verts, index } = MESHES[s];
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      for (const i of [0, 1]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
      }
      for (let i = 2; i < 6; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribDivisor(i, 1);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
      return { vao, count: index.length };
    });
    gl.bindVertexArray(null);
    const shadowTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const shadowFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.gpu = { piece: program(gl, PIECE_VS, PIECE_FS), caster: program(gl, PIECE_VS, EMPTY_FS), ground: program(gl, GROUND_VS, GROUND_FS), vaos, instances, shadowTex, shadowFbo };
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, this.sharpest);
    this.cssW = r.width;
    this.cssH = r.height;
    for (const c of [this.canvas, this.top]) {
      c.width = Math.max(1, Math.round(r.width * this.dpr));
      c.height = Math.max(1, Math.round(r.height * this.dpr));
    }
  }

  /** On a device that can't keep up, draw fewer pixels: smooth matters more than sharp. */
  private keepUp(dt: number): void {
    // Building the plate and coming back to the tab say nothing about speed.
    if (this.age < INTRO || dt >= 0.1) return;
    this.pace += (dt - this.pace) * 0.03;
    if (this.pace < 1 / 45 || this.dpr <= 1) return;
    this.sharpest = Math.max(1, this.dpr - 0.35);
    this.pace = 1 / 60;
    this.resize();
  }

  setSim(s: CandySim | null): void {
    // Going on to the next plate, the view pulls back from where it was.
    const onward = !!s && !!this.sim && s.stage === this.sim.stage + 1;
    this.sim = s;
    this.age = 0;
    this.stick = null;
    this.words = null;
    this.crumbs = [];
    this.waves = [];
    this.shake = this.flash = 0;
    this.opening = onward ? s!.plate.radius * 2 : 0;
    if (!s) return;
    this.data = new Float32Array(s.bodies.length * FLOATS);
    this.span = this.spanFor(s) * (onward ? 1.6 : 1);
    this.camX = s.x * 0.88;
    this.camY = s.y * 0.74;
  }

  say(text: string, small = '', life = 1.8): void {
    this.words = { text, small, t: 0, life };
  }

  /** The hole reached a new size: a ring spreads from it, and what it can now eat lights up. */
  grew(): void {
    const s = this.sim!;
    this.waves.push({ x: s.x, y: s.y, from: s.r, to: s.r * 3, t: 0, color: '#ffffff' });
    this.flash = 1;
    this.fresh.clear();
    const room = s.radiusAt(s.size) * 0.96;
    const before = s.radiusAt(s.size - 1) * 0.96;
    for (const b of s.bodies) if (b.need > before && b.need <= room && b.state < State.Falling) this.fresh.add(b.id);
  }

  power(p: Power): void {
    const s = this.sim!;
    this.waves.push({ x: s.x, y: s.y, from: s.r, to: s.r + (p === 'boom' ? 7 : 4), t: 0, color: POWER_COLORS[p] });
    if (p === 'boom') this.jolt(1);
  }

  /** Shake the view. 1 is as hard as it gets. */
  jolt(k: number): void {
    this.shake = Math.min(1, Math.max(this.shake, k));
  }

  /** Sprinkles jump out of the hole when something goes in. */
  burst(b: Body): void {
    if (this.crumbs.length > 160) return;
    const s = this.sim!;
    const [x, y] = this.project(s.x, s.y, 0.1);
    const u = Math.min(this.cssW, this.cssH) / this.span;
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      this.crumbs.push({
        x: x + Math.cos(a) * s.r * u * 0.8, y: y + Math.sin(a) * s.r * u * 0.6, vx: Math.cos(a) * 90, vy: -130 - Math.random() * 170,
        t: 0, life: 0.5 + Math.random() * 0.35, color: i ? b.color : '#fff4e2', size: 2 + Math.random() * 2.5,
      });
    }
  }

  private spanFor(s: CandySim): number {
    // The view pulls back more slowly than the hole grows, so that it grows on screen too.
    if (s.finishing) return this.span + 1.5;
    return 11.5 + s.radiusAt(s.size) * 3.2 + s.plate.height * 0.15;
  }

  private project(x: number, y: number, z: number): [number, number] {
    const m = this.view;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * 0.5 * this.cssW,
      (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 * this.cssH,
    ];
  }

  private at(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.uniforms.get(p);
    if (!m) this.uniforms.set(p, (m = new Map()));
    if (!m.has(name)) m.set(name, this.gl!.getUniformLocation(p, name));
    return m.get(name)!;
  }

  draw(): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    const s = this.sim;
    if (!s || !this.cssW) return;
    this.age += dt;
    this.keepUp(dt);
    this.drawScene(s, dt);
    this.drawFlat(dt);
  }

  // ---------- The scene ----------
  private drawScene(s: CandySim, dt: number): void {
    const gl = this.gl;
    const gpu = this.gpu;
    if (!gl || !gpu) return;

    // Follow the hole, looking a little towards the middle of the plate and up at the towers.
    const ease = 1 - Math.exp(-dt * 6);
    this.span += (this.spanFor(s) - this.span) * (1 - Math.exp(-dt * 2.5));
    this.camX += (s.x * 0.88 - this.camX) * ease;
    this.camY += (s.y * 0.74 - this.camY) * ease;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.flash = Math.max(0, this.flash - dt * 0.8);
    const jig = this.shake ** 2 * this.span * 0.025;
    const target: V3 = [this.camX + Math.sin(this.age * 71) * jig, this.camY - this.span * 0.06 + Math.sin(this.age * 97) * jig, 0];
    const dist = this.span / 2 / LENS;
    const [c, n] = [Math.cos(PITCH), Math.sin(PITCH)];
    const eye: V3 = [target[0], target[1] + dist * c, dist * n];
    const wide = this.cssW / Math.min(this.cssW, this.cssH) * LENS;
    const high = this.cssH / Math.min(this.cssW, this.cssH) * LENS;
    const ahead: V3 = [0, -c, -n];
    const [near, far] = [1, dist * 5 + 40];
    const zk = (far + near) / (far - near);
    this.view = matrix([
      row([1, 0, 0], eye, 1 / wide),
      row([0, -n, c], eye, 1 / high),
      row(ahead, eye, zk, (-2 * far * near) / (far - near)),
      row(ahead, eye, 1),
    ]);
    // The sun's view: a box round what the camera can see.
    const reach = Math.min(s.plate.radius + 2, this.span * Math.max(0.8, (0.62 * Math.max(wide, high)) / LENS));
    const right = norm([-SUN[1], SUN[0], 0]);
    const up: V3 = [-SUN[2] * right[1], SUN[2] * right[0], SUN[0] * right[1] - SUN[1] * right[0]];
    const mid: V3 = reach >= s.plate.radius + 2 ? [0, 0, 0] : target;
    const light = matrix([row(right, mid, 1 / reach), row(up, mid, 1 / reach), row(SUN, mid, -1 / (reach + 18)), [0, 0, 0, 1]]);

    const groups = this.fillInstances(s);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    const pieces = (p: WebGLProgram, view: Float32Array) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(this.at(p, 'view'), false, view);
      gl.uniformMatrix4fv(this.at(p, 'light'), false, light);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.instances);
      groups.forEach(([from, count], i) => {
        if (!count) return;
        gl.bindVertexArray(gpu.vaos[i].vao);
        for (let a = 0; a < 4; a++) gl.vertexAttribPointer(a + 2, 4, gl.FLOAT, false, FLOATS * 4, (from * FLOATS + a * 4) * 4);
        gl.drawElementsInstanced(gl.TRIANGLES, gpu.vaos[i].count, gl.UNSIGNED_SHORT, 0, count);
      });
    };

    gl.enable(gl.DEPTH_TEST);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    pieces(gpu.caster, light);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const bg = rgb(this.theme.bg);
    const night = (bg[0] + bg[1] + bg[2]) / 3 < 0.5;
    const { world } = s.plate;
    // The world's colours, turned down in dark themes.
    const shade = (c: string, k: number): V3 => (night ? blend(rgb(c), [0.09, 0.08, 0.15], k) : rgb(c));
    const cloth = shade(world.cloth, 0.72);
    gl.clearColor(cloth[0], cloth[1], cloth[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, gpu.shadowTex);

    // The last plate ended with the hole over everything. The next one closes in from there.
    const k = Math.min(1, this.age / 0.9);
    const r = s.r + Math.max(0, this.opening - s.r) * (1 - k) ** 3;
    const tint = rgb(world.hole);
    const g = gpu.ground;
    gl.useProgram(g);
    gl.uniformMatrix4fv(this.at(g, 'view'), false, this.view);
    gl.uniformMatrix4fv(this.at(g, 'light'), false, light);
    gl.uniform3f(this.at(g, 'hole'), s.x, s.y, r);
    gl.uniform3f(this.at(g, 'spot'), target[0], target[1], 0);
    gl.uniform3fv(this.at(g, 'tint'), tint);
    gl.uniform3fv(this.at(g, 'cloth'), cloth);
    gl.uniform3fv(this.at(g, 'plate'), shade(world.plate, 0.6));
    gl.uniform3fv(this.at(g, 'plate2'), shade(world.trim, 0.35));
    gl.uniform3fv(this.at(g, 'rimLow'), blend(tint, [1, 1, 1], 0.78));
    gl.uniform1f(this.at(g, 'radius'), s.plate.radius);
    gl.uniform1f(this.at(g, 'share'), s.progress);
    gl.uniform1f(this.at(g, 'depth'), s.depth);
    for (const [wall, mesh] of [[0, 0], [1, 1]]) {
      gl.uniform1f(this.at(g, 'wall'), wall);
      gl.bindVertexArray(gpu.vaos[mesh].vao);
      // The instance slots are on for this mesh, so they must point at something even though unused.
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.instances);
      for (let a = 2; a < 6; a++) gl.vertexAttribPointer(a, 4, gl.FLOAT, false, FLOATS * 4, 0);
      gl.drawElementsInstanced(gl.TRIANGLES, gpu.vaos[mesh].count, gl.UNSIGNED_SHORT, 0, 1);
    }

    gl.useProgram(gpu.piece);
    gl.uniform3fv(this.at(gpu.piece, 'eye'), eye);
    gl.uniform3fv(this.at(gpu.piece, 'sunDir'), SUN);
    gl.uniform3f(this.at(gpu.piece, 'hole'), s.x, s.y, s.r);
    gl.uniform3fv(this.at(gpu.piece, 'tint'), tint);
    gl.uniform1f(this.at(gpu.piece, 'depth'), s.depth);
    gl.uniform1f(this.at(gpu.piece, 'flash'), this.flash);
    gl.uniform1f(this.at(gpu.piece, 'time'), this.age);
    pieces(gpu.piece, this.view);
    gl.bindVertexArray(null);
  }

  /** Write every piece into the instance data, sorted by shape. Returns [first, count] per shape. */
  private fillInstances(s: CandySim): [number, number][] {
    const d = this.data;
    let n = 0;
    return SHAPES.map((shape) => {
      const from = n;
      for (const b of s.bodies) {
        if (b.shape !== shape || b.state === State.Gone) continue;
        // A new plate builds itself from the bottom up, each piece dropping into place.
        const t = Math.min(1, Math.max(0, (this.age - 0.1 - (b.z / s.plate.height) * 0.9) / 0.4));
        if (t <= 0) continue;
        const e = 1 - (1 - t) ** 3;
        const c = this.rgbOf(b.color);
        d.set([b.x, b.y, b.z + (1 - e) * 3, e, b.q[0], b.q[1], b.q[2], b.q[3], b.hx, b.hy, b.hz, ROUND[shape], c[0], c[1], c[2], b.look + (this.flash && this.fresh.has(b.id) ? 10 : 0)], n * FLOATS);
        n++;
      }
      return [from, n - from];
    });
  }

  private colors = new Map<string, V3>();
  private rgbOf(c: string): V3 {
    let v = this.colors.get(c);
    if (!v) this.colors.set(c, (v = rgb(c)));
    return v;
  }

  // ---------- On top ----------
  private drawFlat(dt: number): void {
    const ctx = this.flat;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    this.crumbs = this.crumbs.filter((c) => (c.t += dt) < c.life);
    for (const c of this.crumbs) {
      c.vy += 620 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      ctx.globalAlpha = Math.min(1, (1 - c.t / c.life) * 2);
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.size, 0, Math.PI * 2);
      ctx.fill();
    }
    this.drawWaves(ctx, dt);
    this.drawPowers(ctx);
    const w = this.words;
    if (w) {
      w.t += dt;
      const k = w.t / w.life;
      if (k >= 1) this.words = null;
      else {
        const pop = 1 + 0.25 * Math.max(0, 1 - w.t / 0.2);
        ctx.globalAlpha = Math.min(1, (1 - k) * 3);
        ctx.font = `800 ${Math.round(26 * pop)}px ui-rounded, system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 7;
        ctx.strokeStyle = this.theme.bg;
        ctx.fillStyle = this.theme.text;
        ctx.strokeText(w.text, this.cssW / 2, this.cssH * 0.16, this.cssW - 24);
        ctx.fillText(w.text, this.cssW / 2, this.cssH * 0.16, this.cssW - 24);
        if (w.small) {
          ctx.font = '700 15px ui-rounded, system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
          ctx.strokeText(w.small, this.cssW / 2, this.cssH * 0.16 + 28, this.cssW - 24);
          ctx.fillText(w.small, this.cssW / 2, this.cssH * 0.16 + 28, this.cssW - 24);
        }
      }
    }
    ctx.globalAlpha = 1;
    const st = this.stick;
    if (!st) return;
    const len = Math.hypot(st.dx, st.dy);
    const k = len > st.reach ? st.reach / len : 1;
    ctx.strokeStyle = ctx.fillStyle = this.theme.line;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.reach, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(st.x + st.dx * k, st.y + st.dy * k, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawWaves(ctx: CanvasRenderingContext2D, dt: number): void {
    this.waves = this.waves.filter((w) => (w.t += dt * 1.6) < 1);
    for (const w of this.waves) {
      const r = w.from + (w.to - w.from) * (1 - (1 - w.t) ** 3);
      ctx.globalAlpha = (1 - w.t) * 0.8;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2 + 8 * (1 - w.t);
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const [x, y] = this.project(w.x + Math.cos(a) * r, w.y + Math.sin(a) * r, 0);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** A sign over each glowing treat, so it's clear what it does. */
  private drawPowers(ctx: CanvasRenderingContext2D): void {
    if (this.age < INTRO) return;
    for (const b of this.sim!.bodies) {
      if (!b.power || b.state >= State.Falling || b.look !== Look.Special) continue;
      const [x, y0] = this.project(b.x, b.y, b.z + b.hz);
      const y = y0 - 18 - Math.sin(this.age * 3 + b.id) * 3;
      if (x < -20 || x > this.cssW + 20 || y < -20 || y > this.cssH + 20) continue;
      ctx.fillStyle = POWER_COLORS[b.power];
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      if (b.power === 'giant') {
        ctx.moveTo(x, y + 6);
        ctx.lineTo(x, y - 6);
        ctx.moveTo(x - 5, y - 1);
        ctx.lineTo(x, y - 6);
        ctx.lineTo(x + 5, y - 1);
      } else {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.moveTo(x + Math.cos(a) * 2.5, y + Math.sin(a) * 2.5);
          ctx.lineTo(x + Math.cos(a) * 7.5, y + Math.sin(a) * 7.5);
        }
      }
      ctx.stroke();
    }
  }
}
