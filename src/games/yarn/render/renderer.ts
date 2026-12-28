import { matrix, program, row } from '../../../shared/gl';
import { Theme } from '../../../shared/themes';
import { castRay, meshesOf, PatchMesh, STRIDE, thickness } from '../core/mesh';
import { COLOURS, MODELS, YarnModel } from '../core/models';
import { basketFor, canOpenExtra, topColour, YarnEvent } from '../core/rules';
import { add, cross, norm, sub, V3 } from '../core/surface';
import { FILL, OPEN, SLOTS } from '../core/types';
import type { Session } from '../game/session';
import { drawShape } from './shapes';

/** Half the view across its short side, as a tangent. */
const LENS = 0.26;
/** Size of a stitch. */
const WALE = 0.115;
const COURSE = 0.085;

const rgb = (c: string): V3 => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as V3;
const tint = (c: string, k: number): string => {
  const to = k > 0 ? 255 : 0;
  return `rgb(${rgb(c).map((v) => Math.round(v * 255 * (1 - Math.abs(k)) + to * Math.abs(k))).join()})`;
};
const bright = (c: string): number => rgb(c).reduce((s, v, i) => s + v * [0.3, 0.59, 0.11][i], 0);
/** A shape's colour on yarn of this colour. */
const inkOn = (c: string): string => (bright(c) > 0.62 ? 'rgba(50,34,20,0.75)' : 'rgba(255,255,255,0.92)');
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (k: number) => 1 - (1 - clamp(k, 0, 1)) ** 3;

const KNIT_VS = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in float lift;
layout(location=3) in vec2 st;
layout(location=4) in vec2 uv;
uniform mat4 view;
uniform float thick;
uniform vec3 nudge;
out vec3 vWorld, vNormal;
out vec2 vST, vUV;
out float vLift;
void main() {
  vWorld = p + n * thick * lift + nudge;
  vNormal = n;
  vST = st;
  vUV = uv;
  vLift = lift;
  gl_Position = view * vec4(vWorld, 1.0);
}`;

const KNIT_FS = `#version 300 es
precision highp float;
in vec3 vWorld, vNormal;
in vec2 vST, vUV;
in float vLift;
uniform vec3 eye, sun, colour, ink;
uniform float wipe, rows, glow, shape, size, middle;
uniform sampler2D shapes;
out vec4 color;
// Each column of stitches is a row of Vs: two slanting strands that meet in the middle.
float yarn(vec2 q) {
  float m = abs(fract(q.x) - 0.5) * 2.0;
  float a = fract(q.y + m * 0.95);
  return sqrt(sin(3.1416 * a)) * pow(sin(3.1416 * (0.05 + 0.9 * m)), 0.45);
}
void main() {
  if (wipe > 0.0) {
    float r = min(floor(vST.y * rows), rows - 1.0);
    float along = mod(r, 2.0) < 0.5 ? vST.x : 1.0 - vST.x;
    if ((r + along) / rows < wipe) discard;
  }
  vec2 q = vUV / vec2(${WALE}, ${COURSE});
  vec3 dx = dFdx(vWorld), dy = dFdy(vWorld);
  vec2 ux = dFdx(vUV), uy = dFdy(vUV);
  float far = max(fwidth(q.x), fwidth(q.y));
  float crisp = 1.0 - smoothstep(0.3, 0.8, far);
  vec3 v = normalize(eye - vWorld), n = normalize(vNormal);
  bool edge = vLift < 0.71 || (vLift < 0.99 && dot(n, v) < 0.0), inside = !edge && dot(n, v) < 0.0;
  if (inside) n = -n;
  // The sides of a raised patch face you more than the patch does.
  if (edge) n = normalize(n * 0.6 + v);
  float h = mix(0.62, yarn(q), crisp);
  float det = ux.x * uy.y - uy.x * ux.y;
  if (crisp > 0.0 && abs(det) > 1e-12) {
    vec3 T = normalize((dx * uy.y - dy * ux.y) / det), B = normalize((dy * ux.x - dx * uy.x) / det);
    const float e = 0.06;
    float hu = yarn(q + vec2(e, 0.0)) - yarn(q - vec2(e, 0.0));
    float hv = yarn(q + vec2(0.0, e)) - yarn(q - vec2(0.0, e));
    n = normalize(n - crisp * 1.1 * (T * clamp(hu, -0.6, 0.6) + B * clamp(hv, -0.6, 0.6)));
  }
  // Fine fibres twisted along each strand.
  float m = abs(fract(q.x) - 0.5) * 2.0;
  float ply = sin((q.y + m * 0.95) * 25.0 + m * 9.0);
  vec3 base = colour * (1.0 + 0.05 * ply * crisp * (1.0 - smoothstep(0.05, 0.15, far)));
  if (shape >= 0.0) {
    vec2 g = vec2(vUV.x, vUV.y - middle) / (size * 3.4);
    vec2 c = (g - floor(g + 0.5)) * 3.4;
    if (max(abs(c.x), abs(c.y)) < 1.0) {
      float a = textureLod(shapes, vec2((shape + c.x * 0.5 + 0.5) / ${COLOURS.length}.0, c.y * 0.5 + 0.5), 0.0).a;
      base = mix(base, ink, a * 0.8);
    }
  }
  float d = max(dot(n, sun), 0.0);
  vec3 col = base * (0.5 + 0.74 * d) * mix(0.66, 1.12, h);
  col += 0.07 * pow(1.0 - max(dot(n, v), 0.0), 2.5);
  // Darker down the sides, where a patch meets what it lies on.
  col *= mix(0.6, 1.0, smoothstep(0.0, 0.7, vLift));
  if (inside) col *= 0.55;
  col = mix(col, vec3(1.0, 0.97, 0.8), glow);
  color = vec4(col, 1.0);
}`;

const FLOOR_VS = `#version 300 es
uniform mat4 view;
uniform vec4 disc;
out vec2 at;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  gl_Position = view * vec4(disc.x + at.x * disc.w, disc.y, disc.z + at.y * disc.w, 1.0);
}`;
const FLOOR_FS = `#version 300 es
precision mediump float;
in vec2 at;
uniform float dark;
out vec4 color;
void main() { color = vec4(0.0, 0.0, 0.0, dark * (1.0 - smoothstep(0.25, 1.0, length(at)))); }`;

interface Gpu {
  knit: WebGLProgram;
  floor: WebGLProgram;
  shapes: WebGLTexture;
  empty: WebGLVertexArrayObject;
  patches: { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; ibo: WebGLBuffer; count: number }[];
}

/** Baskets and spools as drawn. They run behind the rules, which change at once. Times are in seconds. */
interface BasketView {
  colour: number;
  slot: number;
  inAt: number;
  outAt: number;
  /** When its last spool so far is in place. */
  ready: number;
}
interface SpoolView {
  colour: number;
  /** Winding: from which patch, and when. */
  patch: number;
  from: number;
  done: number;
  held: number;
  basket: BasketView | null;
  spot: number;
  /** When it hops from its slot to its basket. */
  hop: number;
}
/** A layer being unravelled. */
interface Unravel {
  patch: number;
  colour: number;
  thick: number;
  from: number;
  time: number;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  t: number;
  color: string;
}

const HOP = 0.3;

/** Draws the model in WebGL 2, with the baskets, slots and loose strands on a flat canvas over it. */
export class YarnRenderer {
  /** Show each colour's shape on the patches as well. */
  shapes = false;
  private gl: WebGL2RenderingContext | null;
  private gpu: Gpu | null = null;
  private flat: CanvasRenderingContext2D;
  private uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private session: Session | null = null;
  private model: YarnModel | null = null;
  private meshes: PatchMesh[] = [];
  private mid: V3 = [0, 0, 0];
  /** Farthest the model gets from its middle, and from the upright line through it. */
  private reach = 1;
  private girth = 1;
  private low = -1;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private yaw = 0;
  private pitch = 0;
  private zoom = 1;
  /** Where the view is turning to by itself. */
  private aim: { yaw: number; pitch: number } | null = null;
  private view = new Float32Array(16);
  private eye: V3 = [0, 0, 1];
  private axes: [V3, V3, V3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  private baskets: BasketView[] = [];
  private current: (BasketView | null)[] = [];
  private spools: SpoolView[] = [];
  private unravels: Unravel[] = [];
  private shaken = { patch: -1, at: -9 };
  private slotsShaken = -9;
  private peeking: { patch: number; x: number; y: number } | null = null;
  private bits: Bit[] = [];
  private raf = 0;
  private lastT = 0;

  constructor(private canvas: HTMLCanvasElement, private top: HTMLCanvasElement, public theme: Theme) {
    this.flat = top.getContext('2d')!;
    this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!this.gl) return;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.gpu = null;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.build();
      this.upload();
      this.invalidate();
    });
    this.build();
  }

  /** False when this browser can't draw the model at all. */
  get works(): boolean {
    return this.gl !== null;
  }

  private build(): void {
    const gl = this.gl!;
    this.uniforms.clear();
    const n = COLOURS.length;
    const sheet = document.createElement('canvas');
    sheet.width = 64 * n;
    sheet.height = 64;
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#fff';
    for (let i = 0; i < n; i++) drawShape(ctx, i, i * 64 + 32, 32, 28);
    const shapes = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, shapes);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    this.gpu = { knit: program(gl, KNIT_VS, KNIT_FS), floor: program(gl, FLOOR_VS, FLOOR_FS), shapes, empty: gl.createVertexArray()!, patches: [] };
  }

  /** Send the model's patches to the graphics card, in place of the last model's. */
  private upload(): void {
    const { gl, gpu } = this;
    if (!gl || !gpu) return;
    for (const p of gpu.patches) {
      gl.deleteVertexArray(p.vao);
      gl.deleteBuffer(p.vbo);
      gl.deleteBuffer(p.ibo);
    }
    gpu.patches = this.meshes.map((m) => {
      const vao = gl.createVertexArray()!;
      const [vbo, ibo] = [gl.createBuffer()!, gl.createBuffer()!];
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
      let at = 0;
      [3, 3, 1, 2, 2].forEach((size, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, at * 4);
        at += size;
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.index, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, vbo, ibo, count: m.index.length };
    });
  }

  private u(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.uniforms.get(p);
    if (!m) this.uniforms.set(p, (m = new Map()));
    if (!m.has(name)) m.set(name, this.gl!.getUniformLocation(p, name));
    return m.get(name)!;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = r.width;
    this.h = r.height;
    for (const c of [this.canvas, this.top]) {
      const [w, h] = [Math.round(r.width * this.dpr), Math.round(r.height * this.dpr)];
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
    }
    this.invalidate();
  }

  invalidate(): void {
    if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t / 1000));
  }

  /** Show a level from its present state, with nothing moving. */
  setSession(s: Session | null): void {
    const fresh = s && s.level !== this.session?.level;
    this.session = s;
    this.peeking = null;
    this.bits = [];
    if (fresh) {
      this.model = MODELS.find((m) => m.id === s.level.model)!;
      this.meshes = meshesOf(this.model);
      const lo: V3 = [9, 9, 9];
      const hi: V3 = [-9, -9, -9];
      for (const m of this.meshes) for (let i = 0; i < m.verts.length; i += STRIDE) for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], m.verts[i + k]);
        hi[k] = Math.max(hi[k], m.verts[i + k]);
      }
      this.mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      this.reach = this.girth = 0;
      for (const m of this.meshes) for (let i = 0; i < m.verts.length; i += STRIDE) {
        this.reach = Math.max(this.reach, Math.hypot(m.verts[i] - this.mid[0], m.verts[i + 1] - this.mid[1], m.verts[i + 2] - this.mid[2]));
        this.girth = Math.max(this.girth, Math.hypot(m.verts[i] - this.mid[0], m.verts[i + 2] - this.mid[2]));
      }
      this.low = lo[1];
      this.upload();
      this.zoom = 1;
      // Swing round to a three-quarter view.
      this.yaw = -0.9;
      this.pitch = 0.5;
      this.aim = { yaw: 0.45, pitch: 0.28 };
    }
    this.sync();
  }

  /** Forget everything in motion and draw the rules' state as it is. */
  sync(): void {
    const s = this.session;
    this.unravels = [];
    this.spools = [];
    this.baskets = [];
    this.current = [];
    if (s) {
      const spool = (colour: number, held: number, basket: BasketView | null, spot: number): SpoolView => ({ colour, patch: -1, from: -9, done: -9, held, basket, spot, hop: -9 });
      this.current = s.state.baskets.map((b, slot) => {
        if (!b) return null;
        const v: BasketView = { colour: b.colour, slot, inAt: -9, outAt: Infinity, ready: -9 };
        this.baskets.push(v);
        for (let i = 0; i < b.n; i++) this.spools.push(spool(b.colour, -1, v, i));
        return v;
      });
      s.state.held.forEach((c, i) => {
        if (c !== null) this.spools.push(spool(c, i, null, 0));
      });
    }
    this.invalidate();
  }

  /** Act out what a move did. Returns how many seconds from now each basket ships. */
  act(events: YarnEvent[]): number[] {
    const now = performance.now() / 1000;
    const s = this.session!;
    const ships: number[] = [];
    for (const e of events) {
      if (e.kind === 'wind' || e.kind === 'hold') {
        const left = s.level.layers[e.patch].length - s.state.taken[e.patch];
        const time = 0.4 + 0.12 * Math.min(3, this.meshes[e.patch].height);
        this.unravels.push({ patch: e.patch, colour: e.colour, thick: thickness(this.model!.patches[e.patch].tier, left + 1), from: now, time });
        const basket = e.kind === 'wind' ? this.current[e.slot] : null;
        this.spools.push({ colour: e.colour, patch: e.patch, from: now, done: now + time, held: e.kind === 'hold' ? e.held : -1, basket, spot: e.kind === 'wind' ? e.spot : 0, hop: -9 });
        if (basket) basket.ready = Math.max(basket.ready, now + time);
      } else if (e.kind === 'jump') {
        const sp = this.spools.find((x) => x.held === e.held && !x.basket);
        const b = this.current[e.slot]!;
        if (!sp) continue;
        sp.basket = b;
        sp.spot = e.spot;
        sp.hop = Math.max(sp.done, b.inAt + 0.22, now);
        b.ready = Math.max(b.ready, sp.hop + HOP);
      } else if (e.kind === 'ship') {
        const b = this.current[e.slot]!;
        b.outAt = Math.max(b.ready, b.inAt + 0.25) + 0.08;
        ships.push(b.outAt - now);
        this.current[e.slot] = null;
      } else {
        const last = this.baskets.filter((b) => b.slot === e.slot).pop();
        const b: BasketView = { colour: e.colour, slot: e.slot, inAt: last ? last.outAt + 0.16 : now, outAt: Infinity, ready: 0 };
        this.baskets.push(b);
        this.current[e.slot] = b;
      }
    }
    this.invalidate();
    return ships;
  }

  shake(patch: number): void {
    this.shaken = { patch, at: performance.now() / 1000 };
    this.invalidate();
  }
  shakeSlots(): void {
    this.slotsShaken = performance.now() / 1000;
    this.invalidate();
  }
  peek(patch: number | null, x = 0, y = 0): void {
    this.peeking = patch === null ? null : { patch, x, y };
    this.invalidate();
  }

  turn(dx: number, dy: number): void {
    this.aim = null;
    this.yaw -= dx * 0.009;
    this.pitch = clamp(this.pitch + dy * 0.008, -1.45, 1.45);
    this.invalidate();
  }
  zoomBy(k: number): void {
    this.zoom = clamp(this.zoom * k, 0.7, 3);
    this.invalidate();
  }
  /** Turn the view until a patch can be seen, looking straight at it if possible. */
  face(patch: number): void {
    const m = this.meshes[patch];
    const out = norm(add(m.midNormal, norm(sub(m.mid, this.mid)), 0.4));
    const was = [this.yaw, this.pitch];
    const straight = [Math.atan2(out[0], out[2]), clamp(Math.asin(clamp(out[1], -1, 1)), -1.2, 1.2)];
    const visible = ([yaw, pitch]: number[]): boolean => {
      [this.yaw, this.pitch] = [yaw, pitch];
      this.look();
      return this.patchAt(...this.project(m.mid)) === patch;
    };
    // Something may be in the way: look from further and further round.
    const tries = [straight];
    for (const d of [0.5, 1, 1.5, 2.2]) for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      tries.push([straight[0] + Math.cos(a) * d, clamp(straight[1] + Math.sin(a) * d * 0.7, -1.3, 1.3)]);
    }
    const [yaw, pitch] = tries.find(visible) ?? straight;
    [this.yaw, this.pitch] = was;
    const whole = Math.PI * 2;
    this.aim = { yaw: this.yaw + ((((yaw - this.yaw + Math.PI) % whole) + whole) % whole) - Math.PI, pitch };
    this.invalidate();
  }

  celebrate(): void {
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 120 + Math.random() * 320;
      this.bits.push({ x: this.w / 2, y: this.stageTop + (this.h - this.stageTop) * 0.45, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 180, spin: Math.random() * 6, t: 0, color: this.theme.confetti[i % this.theme.confetti.length] });
    }
    this.invalidate();
  }

  // ---------- Layout of the flat parts ----------
  private get basketW(): number {
    return Math.min(92, (this.w - 50) / 4);
  }
  private get basketH(): number {
    return this.basketW * 0.86;
  }
  /** Space at the top for the baskets and slots. The model is drawn below it. */
  private get stageTop(): number {
    return this.basketH + this.slotR * 2 + 28;
  }
  private get slotR(): number {
    return Math.min(17, this.basketW * 0.21);
  }
  private basketX(i: number): number {
    return this.w / 2 + (i - 1.5) * (this.basketW + 10);
  }
  private slotAt(i: number): [number, number] {
    const gap = this.slotR * 2 + 8;
    return [this.basketX(0) - this.basketW / 2 + this.slotR + 2 + i * gap, 8 + this.basketH + 10 + this.slotR];
  }
  private spotAt(b: { slot: number }, spot: number): [number, number] {
    const w = this.basketW;
    const [dx, dy] = [[-0.21, 0.26], [0.21, 0.26], [0, 0.5]][spot];
    return [this.basketX(b.slot) + dx * w, 8 + dy * w];
  }
  /** Was the locked basket tapped? */
  onLocked(x: number, y: number): boolean {
    return Math.abs(x - this.basketX(OPEN)) < this.basketW / 2 && y < 12 + this.basketH;
  }

  // ---------- Camera ----------
  private aspect(): [number, number] {
    const [w, h] = [this.w, Math.max(1, this.h - this.stageTop)];
    return w < h ? [LENS, (LENS * h) / w] : [(LENS * w) / h, LENS];
  }

  private look(): void {
    const [cy, sy, cp, sp] = [Math.cos(this.yaw), Math.sin(this.yaw), Math.cos(this.pitch), Math.sin(this.pitch)];
    const back: V3 = [sy * cp, sp, cy * cp];
    const right: V3 = [cy, 0, -sy];
    const up = cross(back, right);
    const [ax, ay] = this.aspect();
    // On a tall screen only the width is tight, and turning never makes the model wider than its girth.
    const fit = ax < ay ? Math.max(this.girth * 1.08, (this.reach * 1.05 * ax) / ay) : this.reach * 1.05;
    const dist = fit / Math.sin(Math.atan(LENS)) / this.zoom;
    this.eye = add(this.mid, back, dist);
    this.axes = [right, up, back];
    const fwd: V3 = [-back[0], -back[1], -back[2]];
    const near = Math.max(0.1, dist - this.reach * 2);
    const far = dist + this.reach * 3;
    this.view = matrix([
      row(right, this.eye, 1 / ax),
      row(up, this.eye, 1 / ay),
      row(fwd, this.eye, (far + near) / (far - near), (-2 * far * near) / (far - near)),
      row(fwd, this.eye, 1),
    ]);
  }

  private project(p: V3): [number, number] {
    const m = this.view;
    const c = (i: number) => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12];
    const w = c(3);
    return [((c(0) / w + 1) / 2) * this.w, this.stageTop + ((1 - c(1) / w) / 2) * (this.h - this.stageTop)];
  }

  /** The patch seen at a point on the canvas, or null. */
  patchAt(x: number, y: number): number | null {
    const s = this.session;
    if (!s || !this.model || y < this.stageTop) return null;
    this.look();
    const [ax, ay] = this.aspect();
    const [right, up, back] = this.axes;
    let dir = add([0, 0, 0], back, -1);
    dir = add(dir, right, ((x / this.w) * 2 - 1) * ax);
    dir = norm(add(dir, up, (1 - ((y - this.stageTop) / (this.h - this.stageTop)) * 2) * ay));
    let best: number | null = null;
    let near = Infinity;
    this.meshes.forEach((m, i) => {
      const left = s.level.layers[i].length - s.state.taken[i];
      if (!left) return;
      const d = castRay(m, thickness(this.model!.patches[i].tier, left), this.eye, dir);
      if (d < near) [near, best] = [d, i];
    });
    return best;
  }

  // ---------- Drawing ----------
  private frame(t: number): void {
    this.raf = 0;
    const s = this.session;
    if (!this.w) return;
    if (!s) {
      this.clear();
      this.flat.clearRect(0, 0, this.top.width, this.top.height);
      return;
    }
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, t - this.lastT);
    this.lastT = t;
    let busy = false;
    if (this.aim) {
      const k = 1 - Math.exp(-dt * 6);
      this.yaw += (this.aim.yaw - this.yaw) * k;
      this.pitch += (this.aim.pitch - this.pitch) * k;
      if (Math.abs(this.aim.yaw - this.yaw) + Math.abs(this.aim.pitch - this.pitch) < 0.002) this.aim = null;
      else busy = true;
    }
    this.look();
    this.unravels = this.unravels.filter((a) => now < a.from + a.time);
    this.baskets = this.baskets.filter((b) => now < b.outAt + 0.35);
    this.spools = this.spools.filter((x) => !x.basket || this.baskets.includes(x.basket));
    this.drawModel(now);
    this.drawFlat(now, dt);
    busy ||= this.unravels.length > 0 || this.bits.length > 0 || s.hinted !== null;
    busy ||= now < this.shaken.at + 0.4 || now < this.slotsShaken + 0.4;
    busy ||= this.baskets.some((b) => b.outAt < Infinity || now < b.inAt + 0.3) || this.spools.some((x) => now < Math.max(x.done, x.hop + HOP));
    if (busy) this.invalidate();
  }

  private clear(): void {
    const { gl } = this;
    if (!gl) return;
    const bg = rgb(this.theme.bg);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  private drawModel(now: number): void {
    const { gl, gpu } = this;
    const s = this.session!;
    if (!gl || !gpu || gl.isContextLost()) return;
    this.clear();
    gl.viewport(0, 0, this.canvas.width, Math.round((this.h - this.stageTop) * this.dpr));

    // A soft shadow on the floor, seen only from above.
    if (this.pitch > 0 && !s.won) {
      gl.useProgram(gpu.floor);
      gl.bindVertexArray(gpu.empty);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      gl.uniformMatrix4fv(this.u(gpu.floor, 'view'), false, this.view);
      gl.uniform4f(this.u(gpu.floor, 'disc'), this.mid[0], this.low - 0.02, this.mid[2], this.reach * 0.95);
      gl.uniform1f(this.u(gpu.floor, 'dark'), 0.3);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    }

    const p = gpu.knit;
    const [right, up, back] = this.axes;
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(p);
    gl.uniformMatrix4fv(this.u(p, 'view'), false, this.view);
    gl.uniform3fv(this.u(p, 'eye'), this.eye);
    // The light travels with you, so no side is ever dark.
    gl.uniform3fv(this.u(p, 'sun'), norm(add(add(add([0, 0, 0], right, -0.45), up, 0.65), back, 0.8)));
    gl.bindTexture(gl.TEXTURE_2D, gpu.shapes);
    const draw = (i: number, colour: number, thick: number, wipe: number, glow: number, nudge: V3) => {
      const m = this.meshes[i];
      const { hex } = COLOURS[colour];
      gl.uniform3fv(this.u(p, 'colour'), rgb(hex));
      gl.uniform1f(this.u(p, 'thick'), thick);
      gl.uniform1f(this.u(p, 'wipe'), wipe);
      gl.uniform1f(this.u(p, 'rows'), Math.max(1, Math.round(m.height / COURSE / 2)));
      gl.uniform1f(this.u(p, 'glow'), glow);
      gl.uniform3fv(this.u(p, 'nudge'), nudge);
      gl.uniform1f(this.u(p, 'shape'), this.shapes ? colour : -1);
      gl.uniform3fv(this.u(p, 'ink'), bright(hex) > 0.62 ? [0.2, 0.13, 0.08] : [1, 1, 1]);
      gl.uniform1f(this.u(p, 'size'), Math.min(0.13, Math.min(m.width, m.height) * 0.36));
      gl.uniform1f(this.u(p, 'middle'), m.height / 2);
      gl.bindVertexArray(gpu.patches[i].vao);
      gl.drawElements(gl.TRIANGLES, gpu.patches[i].count, gl.UNSIGNED_SHORT, 0);
    };
    const wobble = now - this.shaken.at;
    this.meshes.forEach((_, i) => {
      const c = topColour(s.level, s.state, i);
      if (c === null) return;
      const left = s.level.layers[i].length - s.state.taken[i];
      const k = i === this.shaken.patch && wobble < 0.35 ? Math.sin(wobble * 50) * 0.035 * (1 - wobble / 0.35) : 0;
      const glow = i === s.hinted ? 0.34 + 0.2 * Math.sin(now * 6) : this.peeking?.patch === i ? 0.2 : 0;
      draw(i, c, thickness(this.model!.patches[i].tier, left), 0, glow, [right[0] * k, right[1] * k, right[2] * k]);
    });
    for (const a of this.unravels) draw(a.patch, a.colour, a.thick, Math.max(0.0001, (now - a.from) / a.time), 0, [0, 0, 0]);
    gl.bindVertexArray(null);
  }

  /** Where the loose end of an unravelling patch is on screen. */
  private looseEnd(patch: number, k: number): [number, number] {
    const m = this.meshes[patch];
    const rows = Math.max(1, Math.round(m.height / COURSE / 2));
    const r = Math.min(rows - 1, Math.floor(k * rows));
    const f = clamp(k * rows - r, 0, 1);
    return this.project(this.model!.patches[patch].at(r % 2 ? 1 - f : f, (r + 0.5) / rows));
  }

  private drawFlat(now: number, dt: number): void {
    const ctx = this.flat;
    const s = this.session!;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Holding slots.
    const since = now - this.slotsShaken;
    const jig = since < 0.4 ? Math.sin(since * 45) * 4 * (1 - since / 0.4) : 0;
    const full = !s.state.held.includes(null);
    for (let i = 0; i < SLOTS; i++) {
      const [x, y] = this.slotAt(i);
      ctx.beginPath();
      ctx.arc(x + jig, y, this.slotR, 0, Math.PI * 2);
      ctx.fillStyle = this.theme.surface;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = full ? this.theme.danger : this.theme.muted;
      ctx.stroke();
    }

    // What is next in the queue.
    const queue = s.level.queue.slice(s.state.next, s.state.next + 2);
    const y = this.slotAt(0)[1];
    const size = this.slotR * 1.75;
    const edge = this.basketX(3) + this.basketW / 2;
    ctx.fillStyle = this.theme.muted;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    if (queue.length) ctx.fillText('Next', edge - queue.length * (size + 6) - 2, y);
    queue.forEach((c, i) => {
      const x = edge - (queue.length - i) * (size + 6) + 6;
      ctx.beginPath();
      ctx.roundRect(x, y - size / 2, size, size, 7);
      ctx.fillStyle = COLOURS[c].hex;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = tint(COLOURS[c].hex, -0.35);
      ctx.stroke();
      ctx.fillStyle = inkOn(COLOURS[c].hex);
      drawShape(ctx, c, x + size / 2, y, size * 0.27);
    });

    for (let i = 0; i < OPEN + 1; i++) if (!this.baskets.some((b) => b.slot === i)) this.drawPlace(i, i === OPEN && canOpenExtra(s.level, s.state));
    for (const b of this.baskets) {
      const dy = this.basketDrop(b, now);
      ctx.save();
      ctx.globalAlpha = clamp(1 + dy / this.basketH, 0, 1);
      ctx.translate(0, dy);
      this.drawBasket(b);
      ctx.restore();
    }

    for (const x of this.spools) this.drawSpool(x, now);
    if (this.peeking) this.drawPeek();

    this.bits = this.bits.filter((b) => (b.t += dt) < 1.6);
    for (const b of this.bits) {
      b.vy += 520 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      ctx.save();
      ctx.globalAlpha = clamp((1.6 - b.t) * 2, 0, 1);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.spin + b.t * 6);
      ctx.fillStyle = b.color;
      ctx.fillRect(-4, -2.5, 8, 5);
      ctx.restore();
    }
  }

  /** How far above its place a basket is, as it comes and goes. */
  private basketDrop(b: BasketView, now: number): number {
    if (now > b.outAt) return -this.basketH * 1.1 * clamp((now - b.outAt) / 0.3, 0, 1) ** 2;
    return -this.basketH * 1.1 * (1 - ease((now - b.inAt) / 0.25));
  }

  /** An empty place for a basket; `locked` for the extra one. */
  private drawPlace(i: number, locked: boolean): void {
    const ctx = this.flat;
    const [w, h] = [this.basketW, this.basketH];
    const x = this.basketX(i) - w / 2;
    ctx.save();
    ctx.globalAlpha = locked ? 1 : 0.35;
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.theme.muted;
    ctx.beginPath();
    ctx.roundRect(x + 2, 10, w - 4, h - 4, 14);
    ctx.stroke();
    if (locked) {
      ctx.setLineDash([]);
      ctx.fillStyle = this.theme.accent;
      ctx.beginPath();
      ctx.arc(x + w / 2, 8 + h * 0.4, w * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - w * 0.08, 8 + h * 0.4);
      ctx.lineTo(x + w / 2 + w * 0.08, 8 + h * 0.4);
      ctx.moveTo(x + w / 2, 8 + h * 0.4 - w * 0.08);
      ctx.lineTo(x + w / 2, 8 + h * 0.4 + w * 0.08);
      ctx.stroke();
      ctx.fillStyle = this.theme.muted;
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Extra', x + w / 2, 8 + h * 0.8);
    }
    ctx.restore();
  }

  private drawBasket(b: BasketView): void {
    const ctx = this.flat;
    const { hex } = COLOURS[b.colour];
    const [w, h] = [this.basketW, this.basketH];
    const [x, y] = [this.basketX(b.slot) - w / 2, 8];
    const [dark, light] = [tint(hex, -0.3), tint(hex, 0.25)];
    // The front, woven.
    ctx.beginPath();
    ctx.moveTo(x + 3, y + h * 0.6);
    ctx.lineTo(x + w - 3, y + h * 0.6);
    ctx.lineTo(x + w * 0.9, y + h - 6);
    ctx.quadraticCurveTo(x + w * 0.89, y + h, x + w * 0.82, y + h);
    ctx.lineTo(x + w * 0.18, y + h);
    ctx.quadraticCurveTo(x + w * 0.11, y + h, x + w * 0.1, y + h - 6);
    ctx.closePath();
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.5;
    for (let r = 0; r < 3; r++) for (let i = -1; i < 14; i++) {
      const [cx, cy] = [x + ((i + (r % 2) / 2) * w) / 12, y + h * (0.76 + r * 0.09)];
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(cx + w / 24, cy + 5, cx + w / 12, cy);
      ctx.stroke();
    }
    ctx.restore();
    // The opening and its rope rim.
    ctx.beginPath();
    ctx.roundRect(x + 4, y + 4, w - 8, h * 0.72, 15);
    ctx.fillStyle = '#ecd2ab';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = dark;
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.strokeStyle = hex;
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = light;
    ctx.setLineDash([4, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < FILL; i++) {
      const [sx, sy] = this.spotAt(b, i);
      ctx.beginPath();
      ctx.arc(sx, sy, w * 0.145, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(110, 75, 40, 0.28)';
      ctx.fill();
      ctx.fillStyle = 'rgba(90, 60, 30, 0.4)';
      drawShape(ctx, b.colour, sx, sy, w * 0.065);
    }
  }

  private drawSpool(x: SpoolView, now: number): void {
    const ctx = this.flat;
    const { hex } = COLOURS[x.colour];
    let r = this.basketW * 0.165;
    let [px, py] = x.held >= 0 ? this.slotAt(x.held) : [0, 0];
    let alpha = 1;
    if (x.basket) {
      const [tx, ty] = this.spotAt(x.basket, x.spot);
      const drop = this.basketDrop(x.basket, now);
      if (x.held >= 0 && now < x.hop + HOP) {
        const k = clamp((now - x.hop) / HOP, 0, 1);
        const e = k * k * (3 - 2 * k);
        px += (tx - px) * e;
        py += (ty - py) * e - Math.sin(k * Math.PI) * 14;
      } else {
        [px, py] = [tx, ty + drop];
        alpha = clamp(1 + drop / this.basketH, 0, 1);
      }
    }
    if (now < x.done) {
      const k = clamp((now - x.from) / (x.done - x.from), 0, 1);
      r *= 0.35 + 0.65 * Math.sqrt(k);
      // The strand between the patch and the spool, swinging as it winds.
      const [lx, ly] = this.looseEnd(x.patch, k);
      const sway = Math.sin(now * 22) * 16;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.bezierCurveTo(lx + sway, ly - (ly - py) * 0.35, px - sway, py + (ly - py) * 0.35, px, py);
      ctx.lineWidth = 5;
      ctx.strokeStyle = tint(hex, -0.35);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = hex;
      ctx.stroke();
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px, py);
    if (now < x.done) ctx.rotate(now * 14);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = tint(hex, -0.22);
    for (const [turn, from] of [[0.5, -1], [2.2, 0], [3.9, -1]]) {
      ctx.save();
      ctx.rotate(turn);
      for (let i = from; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(0, r * 1.5, r * (0.65 + i * 0.25), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tint(hex, -0.4);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = inkOn(hex);
    drawShape(ctx, x.colour, 0, 0, r * 0.45);
    ctx.restore();
  }

  /** The layers left in a patch, top layer first. */
  private drawPeek(): void {
    const ctx = this.flat;
    const s = this.session!;
    const { patch, x, y } = this.peeking!;
    const left = s.level.layers[patch].slice(s.state.taken[patch]);
    const r = 15;
    const w = left.length * (r * 2 + 6) + 78;
    const bx = clamp(x - w / 2, 8, this.w - w - 8);
    const by = Math.max(this.stageTop, y - 92);
    ctx.beginPath();
    ctx.roundRect(bx, by, w, 48, 14);
    ctx.fillStyle = this.theme.surface;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.theme.line;
    ctx.stroke();
    ctx.fillStyle = this.theme.text;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Top', bx + 12, by + 24);
    ctx.textAlign = 'right';
    ctx.fillText('Last', bx + w - 10, by + 24);
    left.forEach((c, i) => {
      const { hex } = COLOURS[c];
      const cx = bx + 42 + r + i * (r * 2 + 6);
      ctx.beginPath();
      ctx.arc(cx, by + 24, r, 0, Math.PI * 2);
      ctx.fillStyle = hex;
      ctx.fill();
      ctx.lineWidth = basketFor(s.state, c) >= 0 ? 3 : 1;
      ctx.strokeStyle = basketFor(s.state, c) >= 0 ? this.theme.accent : tint(hex, -0.4);
      ctx.stroke();
      ctx.fillStyle = inkOn(hex);
      drawShape(ctx, c, cx, by + 24, r * 0.5);
    });
  }
}
