import { matrix, program, row } from '../../../shared/gl';
import { Theme } from '../../../shared/themes';
import { COLOURS } from '../../yarn/core/models';
import { canOpenExtra, YarnEvent } from '../../yarn/core/rules';
import { add, cross, norm, sub, V3 } from '../../yarn/core/surface';
import { FILL, OPEN } from '../../yarn/core/types';
import { drawShape } from '../../yarn/render/shapes';
import { Fit, fitOf, flatOf, Spot } from '../core/fit';
import { cast, HEAD, lathe, Solid, STRIDE } from '../core/solids';
import type { Session } from '../game/session';

/** Half the view across its short side, as a tangent. */
const LENS = 0.26;
/** Seconds for a screw to turn out, to fly to its place, and to hop from a hole to a box. */
const TURN = 0.32;
const FLY = 0.3;
const HOP = 0.28;
/** Seconds a part takes to drop out of sight, and between one part and the next. */
const DROP = 1.1;
const NEXT = 0.09;
/** How far a screw comes out before it flies off. */
const LIFT = 0.42;
/** A tap this many pixels from a screw still counts. */
const NEAR = 20;

const rgb = (c: string): V3 => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as V3;
const tint = (c: string, k: number): string => {
  const to = k > 0 ? 255 : 0;
  return `rgb(${rgb(c).map((v) => Math.round(v * 255 * (1 - Math.abs(k)) + to * Math.abs(k))).join()})`;
};
const bright = (c: string): number => rgb(c).reduce((s, v, i) => s + v * [0.3, 0.59, 0.11][i], 0);
/** A shape's colour on a screw of this colour. */
const inkOn = (c: string): string => (bright(c) > 0.62 ? 'rgba(50,34,20,0.75)' : 'rgba(255,255,255,0.92)');
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (k: number) => 1 - (1 - clamp(k, 0, 1)) ** 3;
const smooth = (k: number) => k * k * (3 - 2 * k);

const PART_VS = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
uniform mat4 view;
uniform mat3 turn;
uniform vec3 pivot, move;
out vec3 vWorld, vNormal, vLocal;
void main() {
  vWorld = turn * (p - pivot) + pivot + move;
  vNormal = turn * n;
  vLocal = p;
  gl_Position = view * vec4(vWorld, 1.0);
}`;

const LIGHT = `
uniform vec3 eye, sun;
vec3 lit(vec3 base, vec3 n, vec3 at, float shine) {
  vec3 v = normalize(eye - at);
  float d = max(dot(n, sun), 0.0);
  vec3 col = base * (0.5 + 0.1 * n.y + 0.56 * d);
  col += shine * pow(max(dot(n, normalize(sun + v)), 0.0), 40.0);
  return col + 0.07 * pow(1.0 - max(dot(n, v), 0.0), 3.0);
}`;

const PART_FS = `#version 300 es
precision highp float;
in vec3 vWorld, vNormal, vLocal;
uniform vec3 colour;
uniform float glow;
out vec4 color;
${LIGHT}
void main() {
  color = vec4(mix(lit(colour, normalize(vNormal), vWorld, 0.16), vec3(1.0, 0.97, 0.8), glow), 1.0);
}`;

/** The screw is made round the y axis with its head up, and `turn` stands it on its seat. */
const SCREW_FS = `#version 300 es
precision highp float;
in vec3 vWorld, vNormal, vLocal;
uniform vec3 colour, ink;
uniform float glow, shape, shank;
uniform sampler2D shapes;
out vec4 color;
${LIGHT}
void main() {
  // Until it moves, the shank stays inside the part, even one thinner than it is long.
  if (vLocal.y < -shank) discard;
  float r = length(vLocal.xz) / ${HEAD};
  bool head = vLocal.y > 0.021;
  vec3 base = head ? colour : vec3(0.8, 0.82, 0.85);
  // A dark line round the foot of the head, so it stands out on a part of its own colour.
  if (!head && vLocal.y > 0.0 && r < 1.1) base = vec3(0.22, 0.2, 0.22);
  if (head && r < 0.8) {
    vec2 q = vec2(vLocal.x, -vLocal.z) / ${HEAD} / 0.78;
    float a = texture(shapes, vec2((shape + q.x * 0.5 + 0.5) / ${COLOURS.length + 1}.0, 0.5 - q.y * 0.5)).a;
    base = mix(base, ink, a * 0.85);
  }
  color = vec4(mix(lit(base, normalize(vNormal), vWorld, 0.35), vec3(1.0, 0.98, 0.85), glow), 1.0);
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
out vec4 color;
void main() { color = vec4(0.0, 0.0, 0.0, 0.26 * (1.0 - smoothstep(0.2, 1.0, length(at)))); }`;

/** Head up, with its seat at y = 0: a threaded shank, a washer and a domed head. */
const screwSolid = (): Solid => {
  const thread: [number, number][] = [[0, -0.4]];
  for (let i = 0; i <= 5; i++) thread.push([0.055, -0.36 + i * 0.065], [0.035, -0.33 + i * 0.065]);
  return lathe([
    ...thread,
    [0.04, 0], [HEAD * 1.22, 0], [HEAD * 1.22, 0.02], [HEAD * 0.98, 0.02],
    [HEAD, 0.05], [HEAD * 0.93, 0.072], [HEAD * 0.75, 0.084], [0, 0.09],
  ]);
};

interface Mesh {
  vao: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
  count: number;
}
interface Gpu {
  part: WebGLProgram;
  screw: WebGLProgram;
  floor: WebGLProgram;
  shapes: WebGLTexture;
  empty: WebGLVertexArrayObject;
  screwMesh: Mesh;
  parts: Mesh[];
}

/** Boxes and screws as drawn. They run behind the rules, which change at once. Times are in seconds. */
interface BoxView {
  colour: number;
  slot: number;
  inAt: number;
  outAt: number;
  /** When its last screw so far is in place. */
  ready: number;
}
interface ScrewView {
  colour: number;
  /** Coming out of the model: which screw, and when. */
  screw: number;
  from: number;
  held: number;
  box: BoxView | null;
  spot: number;
  /** When it hops from its hole to its box. */
  hop: number;
}
/** A part on its way down. */
interface Fall {
  part: number;
  from: number;
  push: V3;
  axis: V3;
  spin: number;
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
export interface Acted {
  /** How many seconds from now each box leaves. */
  ships: number[];
  /** And when each part comes off. */
  falls: number[];
}

/** A turn of `a` about an axis, columns first. */
function turnBy([x, y, z]: V3, a: number): Float32Array {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const k = 1 - c;
  return new Float32Array([
    x * x * k + c, y * x * k + z * s, z * x * k - y * s,
    x * y * k - z * s, y * y * k + c, z * y * k + x * s,
    x * z * k + y * s, y * z * k - x * s, z * z * k + c,
  ]);
}
const STILL = turnBy([0, 1, 0], 0);

/** Draws the model in WebGL 2, with the boxes, holes and flying screws on a flat canvas over it. */
export class ScrewsRenderer {
  /** Show each colour's shape on the screws in the model, in place of the slots. */
  shapes = false;
  private gl: WebGL2RenderingContext | null;
  private gpu: Gpu | null = null;
  private flat: CanvasRenderingContext2D;
  private uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private session: Session | null = null;
  private fit: Fit | null = null;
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
  private boxes: BoxView[] = [];
  private current: (BoxView | null)[] = [];
  private screws: ScrewView[] = [];
  private falls: Fall[] = [];
  /** Parts no longer in the model, whether still falling or not. */
  private gone = new Set<number>();
  private shaken = { screw: -1, parts: [] as number[], at: -9 };
  private holesShaken = -9;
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
    // Every colour's shape, then the cross a screwdriver fits.
    const n = COLOURS.length + 1;
    const sheet = document.createElement('canvas');
    sheet.width = 64 * n;
    sheet.height = 64;
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#fff';
    for (let i = 0; i < n - 1; i++) drawShape(ctx, i, i * 64 + 32, 32, 24);
    drawCross(ctx, (n - 1) * 64 + 32, 32, 23);
    const shapes = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, shapes);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    this.gpu = {
      part: program(gl, PART_VS, PART_FS),
      screw: program(gl, PART_VS, SCREW_FS),
      floor: program(gl, FLOOR_VS, FLOOR_FS),
      shapes,
      empty: gl.createVertexArray()!,
      screwMesh: this.mesh(screwSolid()),
      parts: [],
    };
  }

  private mesh(s: Solid): Mesh {
    const gl = this.gl!;
    const vao = gl.createVertexArray()!;
    const buffers = [gl.createBuffer()!, gl.createBuffer()!];
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.verts), gl.STATIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STRIDE * 4, i * 12);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(s.index), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buffers, count: s.index.length };
  }

  /** Send the model's parts to the graphics card, in place of the last model's. */
  private upload(): void {
    const { gl, gpu } = this;
    if (!gl || !gpu || !this.session) return;
    for (const p of gpu.parts) {
      gl.deleteVertexArray(p.vao);
      p.buffers.forEach((b) => gl.deleteBuffer(b));
    }
    gpu.parts = this.session.model.parts.map((p) => this.mesh(p.solid));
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
    this.bits = [];
    if (fresh) {
      this.fit = fitOf(s.model);
      const lo: V3 = [9, 9, 9];
      const hi: V3 = [-9, -9, -9];
      const each = (f: (p: V3) => void) => {
        for (const { solid: { verts } } of s.model.parts) for (let i = 0; i < verts.length; i += STRIDE) f([verts[i], verts[i + 1], verts[i + 2]]);
      };
      each((p) => p.forEach((v, k) => {
        lo[k] = Math.min(lo[k], v);
        hi[k] = Math.max(hi[k], v);
      }));
      this.mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      this.reach = this.girth = 0;
      each((p) => {
        const d = sub(p, this.mid);
        this.reach = Math.max(this.reach, Math.hypot(...d));
        this.girth = Math.max(this.girth, Math.hypot(d[0], d[2]));
      });
      this.low = lo[1];
      this.upload();
      this.zoom = 1;
      // Swing round to a three-quarter view.
      this.yaw = -0.9;
      this.pitch = 0.55;
      this.aim = { yaw: 0.5, pitch: 0.32 };
    }
    this.sync();
  }

  /** Forget everything in motion and draw the rules' state as it is. */
  sync(): void {
    const s = this.session;
    this.falls = [];
    this.screws = [];
    this.boxes = [];
    this.current = [];
    this.gone = new Set();
    if (s) {
      s.model.parts.forEach((_, i) => s.hasFallen(i) && this.gone.add(i));
      const screw = (colour: number, held: number, box: BoxView | null, spot: number): ScrewView => ({ colour, screw: -1, from: -9, held, box, spot, hop: -9 });
      this.current = s.state.baskets.map((b, slot) => {
        if (!b) return null;
        const v: BoxView = { colour: b.colour, slot, inAt: -9, outAt: Infinity, ready: -9 };
        this.boxes.push(v);
        for (let i = 0; i < b.n; i++) this.screws.push(screw(b.colour, -1, v, i));
        return v;
      });
      s.state.held.forEach((c, i) => {
        if (c !== null) this.screws.push(screw(c, i, null, 0));
      });
    }
    this.invalidate();
  }

  /** Act out what a move did. */
  act(events: YarnEvent[]): Acted {
    const now = performance.now() / 1000;
    const s = this.session!;
    const ships: number[] = [];
    for (const e of events) {
      if (e.kind === 'wind' || e.kind === 'hold') {
        const box = e.kind === 'wind' ? this.current[e.slot] : null;
        this.screws.push({ colour: e.colour, screw: e.patch, from: now, held: e.kind === 'hold' ? e.held : -1, box, spot: e.kind === 'wind' ? e.spot : 0, hop: -9 });
        if (box) box.ready = Math.max(box.ready, now + TURN + FLY);
      } else if (e.kind === 'jump') {
        const v = this.screws.find((x) => x.held === e.held && !x.box);
        const b = this.current[e.slot]!;
        if (!v) continue;
        v.box = b;
        v.spot = e.spot;
        v.hop = Math.max(v.from + TURN + FLY, b.inAt + 0.22, now);
        b.ready = Math.max(b.ready, v.hop + HOP);
      } else if (e.kind === 'ship') {
        const b = this.current[e.slot]!;
        b.outAt = Math.max(b.ready, b.inAt + 0.25) + 0.08;
        ships.push(b.outAt - now);
        this.current[e.slot] = null;
      } else {
        const last = this.boxes.filter((b) => b.slot === e.slot).pop();
        const b: BoxView = { colour: e.colour, slot: e.slot, inAt: last ? last.outAt + 0.16 : now, outAt: Infinity, ready: 0 };
        this.boxes.push(b);
        this.current[e.slot] = b;
      }
    }
    // Parts nothing holds any more, the ones on top first.
    const loose = s.model.parts.map((_, i) => i).filter((i) => s.hasFallen(i) && !this.gone.has(i)).reverse();
    const falls = loose.map((part, k) => {
      const wait = TURN * 0.8 + k * NEXT;
      const t = this.fit!.targets[part];
      let away = sub(t.mid, this.mid);
      away = norm([away[0], 0, away[2]]);
      this.gone.add(part);
      this.falls.push({
        part,
        from: now + wait,
        push: [away[0] * 1.3, 0.9, away[2] * 1.3],
        axis: norm([away[2] + 0.2, 0.3 * (part % 2 ? 1 : -1), -away[0]]),
        spin: 1.6 + (part % 3) * 0.7,
      });
      return wait;
    });
    this.invalidate();
    return { ships, falls };
  }

  /** Shake a screw that won't come out, and whatever stands in front of it. */
  shake(screw: number): void {
    const s = this.session!;
    this.shaken = { screw, parts: this.spotOf(screw).behind.filter((p) => !s.hasFallen(p)), at: performance.now() / 1000 };
    this.invalidate();
  }
  shakeHoles(): void {
    this.holesShaken = performance.now() / 1000;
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

  private spotOf(screw: number): Spot {
    return this.fit!.spots[this.session!.level.spots[screw]];
  }
  /** The middle of a screw's head. */
  private headOf(screw: number): V3 {
    const s = this.spotOf(screw);
    return add(s.at, s.out, 0.09);
  }

  /** Turn the view until a screw can be seen, looking straight at it if possible. */
  face(screw: number): void {
    const { out } = this.spotOf(screw);
    const was = [this.yaw, this.pitch];
    const straight = [Math.abs(out[1]) > 0.95 ? this.yaw : Math.atan2(out[0], out[2]), clamp(Math.asin(clamp(out[1], -1, 1)), -1.2, 1.2)];
    const visible = ([yaw, pitch]: number[]): boolean => {
      [this.yaw, this.pitch] = [yaw, pitch];
      this.look();
      return this.canSee(screw);
    };
    // Something may be in the way: try views from all round, the straightest first.
    const round: number[][] = [];
    for (let a = 0; a < 20; a++) for (const pitch of [-0.8, -0.4, -0.1, 0.15, 0.4, 0.7, 1, 1.3]) round.push([(a / 20) * Math.PI * 2, pitch]);
    const facing = ([yaw, pitch]: number[]) => (Math.sin(yaw) * out[0] + Math.cos(yaw) * out[2]) * Math.cos(pitch) + Math.sin(pitch) * out[1];
    const tries = [straight, ...round.sort((a, b) => facing(b) - facing(a))];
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
  private get boxW(): number {
    return Math.min(92, (this.w - 50) / 4);
  }
  private get boxH(): number {
    return this.boxW * 0.86;
  }
  /** Space at the top for the boxes and holes. The model is drawn below it. */
  private get stageTop(): number {
    return this.boxH + this.holeR * 2 + 28;
  }
  private get holeR(): number {
    return Math.min(16, this.boxW * 0.19);
  }
  private boxX(i: number): number {
    return this.w / 2 + (i - 1.5) * (this.boxW + 10);
  }
  private holeAt(i: number): [number, number] {
    const gap = this.holeR * 2 + 7;
    return [this.boxX(0) - this.boxW / 2 + this.holeR + 2 + i * gap, 8 + this.boxH + 10 + this.holeR];
  }
  private spotAt(b: { slot: number }, spot: number): [number, number] {
    const w = this.boxW;
    const [dx, dy] = [[-0.22, 0.6], [0.22, 0.6], [0, 0.28]][spot];
    return [this.boxX(b.slot) + dx * w, 8 + dy * w];
  }
  /** Was the locked box, or the locked hole, tapped? */
  lockedAt(x: number, y: number): 'box' | 'hole' | null {
    const s = this.session;
    if (!s) return null;
    if (s.canOpenExtra && Math.abs(x - this.boxX(OPEN)) < this.boxW / 2 && y < 12 + this.boxH) return 'box';
    const [hx, hy] = this.holeAt(s.state.held.length);
    return s.canOpenHole && Math.hypot(x - hx, y - hy) < this.holeR + 5 ? 'hole' : null;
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
    const far = dist + this.reach * 4;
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

  /** Is the middle of a screw's head in plain view? */
  private canSee(screw: number): boolean {
    const s = this.session!;
    const to = sub(this.headOf(screw), this.eye);
    const far = Math.hypot(...to);
    const dir = norm(to);
    const { out } = this.spotOf(screw);
    if (out[0] * dir[0] + out[1] * dir[1] + out[2] * dir[2] > -0.05) return false;
    return this.fit!.targets.every((t, i) => s.hasFallen(i) || cast(t, this.eye, dir) > far - 0.02);
  }

  /** The screw nearest to a point on the canvas, of those in view and close enough, or null. */
  screwAt(x: number, y: number): number | null {
    const s = this.session;
    if (!s || y < this.stageTop) return null;
    this.look();
    const near = s.level.spots.flatMap((_, i) => {
      if (s.isOut(i)) return [];
      const head = this.headOf(i);
      const [px, py] = this.project(head);
      // A head's own size on screen, for when the model is zoomed in.
      const [ex, ey] = this.project(add(head, this.axes[0], HEAD * 1.2));
      const d = Math.hypot(px - x, py - y);
      return d < Math.max(NEAR, Math.hypot(ex - px, ey - py)) ? [{ i, d }] : [];
    });
    return near.sort((a, b) => a.d - b.d).find(({ i }) => this.canSee(i))?.i ?? null;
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
    this.falls = this.falls.filter((f) => now < f.from + DROP);
    this.boxes = this.boxes.filter((b) => now < b.outAt + 0.35);
    this.screws = this.screws.filter((x) => !x.box || this.boxes.includes(x.box));
    this.drawModel(now);
    this.drawFlat(now, dt);
    busy ||= this.falls.length > 0 || this.bits.length > 0 || s.hinted !== null;
    busy ||= now < this.shaken.at + 0.4 || now < this.holesShaken + 0.4;
    busy ||= this.boxes.some((b) => b.outAt < Infinity || now < b.inAt + 0.3) || this.screws.some((x) => now < Math.max(x.from + TURN + FLY, x.hop + HOP));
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
    if (this.pitch > 0 && this.gone.size < s.model.parts.length) {
      gl.useProgram(gpu.floor);
      gl.bindVertexArray(gpu.empty);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      gl.uniformMatrix4fv(this.u(gpu.floor, 'view'), false, this.view);
      gl.uniform4f(this.u(gpu.floor, 'disc'), this.mid[0], this.low - 0.02, this.mid[2], this.girth * 1.15);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    }

    const [right, up, back] = this.axes;
    // The light travels with you, so no side is ever dark.
    const sun = norm(add(add(add([0, 0, 0], right, -0.5), up, 0.75), back, 0.75));
    const wobble = now - this.shaken.at;
    const jolt = wobble < 0.35 ? Math.sin(wobble * 50) * 0.03 * (1 - wobble / 0.35) : 0;
    const use = (p: WebGLProgram) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(this.u(p, 'view'), false, this.view);
      gl.uniform3fv(this.u(p, 'eye'), this.eye);
      gl.uniform3fv(this.u(p, 'sun'), sun);
    };
    gl.enable(gl.DEPTH_TEST);

    const p = gpu.part;
    use(p);
    const drawPart = (i: number, turn: Float32Array, move: V3, glow: number) => {
      gl.uniform3fv(this.u(p, 'colour'), rgb(s.model.parts[i].hex));
      gl.uniform3fv(this.u(p, 'pivot'), this.fit!.targets[i].mid);
      gl.uniformMatrix3fv(this.u(p, 'turn'), false, turn);
      gl.uniform3fv(this.u(p, 'move'), move);
      gl.uniform1f(this.u(p, 'glow'), glow);
      gl.bindVertexArray(gpu.parts[i].vao);
      gl.drawElements(gl.TRIANGLES, gpu.parts[i].count, gl.UNSIGNED_SHORT, 0);
    };
    s.model.parts.forEach((_, i) => {
      if (this.gone.has(i)) return;
      const hit = this.shaken.parts.includes(i) && wobble < 0.35;
      drawPart(i, STILL, hit ? add([0, 0, 0], right, jolt) : [0, 0, 0], hit ? 0.25 * (1 - wobble / 0.35) : 0);
    });
    for (const f of this.falls) {
      const t = Math.max(0, now - f.from);
      const far = this.reach * 0.5;
      drawPart(f.part, turnBy(f.axis, f.spin * t), [f.push[0] * t, (f.push[1] * t - 6.5 * t * t) * far, f.push[2] * t], 0);
    }

    const q = gpu.screw;
    use(q);
    gl.bindTexture(gl.TEXTURE_2D, gpu.shapes);
    gl.bindVertexArray(gpu.screwMesh.vao);
    gl.uniform3f(this.u(q, 'pivot'), 0, 0, 0);
    const drawScrew = (i: number, colour: number, lift: number, spin: number, glow: number, nudge: number) => {
      const { at, out } = this.spotOf(i);
      const [a, b] = flatOf(out);
      const [c, d] = [Math.cos(spin), Math.sin(spin)];
      const x = add(add([0, 0, 0], a, c), b, d);
      const { hex } = COLOURS[colour];
      gl.uniformMatrix3fv(this.u(q, 'turn'), false, new Float32Array([...x, ...out, ...cross(x, out)]));
      gl.uniform3fv(this.u(q, 'move'), add(add(at, out, lift), right, nudge));
      gl.uniform3fv(this.u(q, 'colour'), rgb(hex));
      gl.uniform3fv(this.u(q, 'ink'), this.shapes ? (bright(hex) > 0.62 ? [0.2, 0.13, 0.08] : [1, 1, 1]) : rgb(hex).map((v) => v * 0.3));
      gl.uniform1f(this.u(q, 'shape'), this.shapes ? colour : COLOURS.length);
      gl.uniform1f(this.u(q, 'glow'), glow);
      gl.uniform1f(this.u(q, 'shank'), lift);
      gl.drawElements(gl.TRIANGLES, gpu.screwMesh.count, gl.UNSIGNED_SHORT, 0);
    };
    s.level.spots.forEach((_, i) => {
      if (s.isOut(i)) return;
      // Every cross at its own angle, but shapes the right way up.
      const spin = this.shapes ? 0 : i * 1.3;
      const hint = i === s.hinted ? 0.3 + 0.3 * Math.sin(now * 6) : 0;
      drawScrew(i, s.level.layers[i][0], i === s.hinted ? 0.04 + 0.04 * Math.sin(now * 6) : 0, spin, hint, i === this.shaken.screw ? jolt : 0);
    });
    for (const v of this.screws) {
      const k = (now - v.from) / TURN;
      if (v.screw >= 0 && k < 1) drawScrew(v.screw, v.colour, LIFT * k * k, (this.shapes ? 0 : v.screw * 1.3) + k * 11, 0, 0);
    }
    gl.bindVertexArray(null);
  }

  private drawFlat(now: number, dt: number): void {
    const ctx = this.flat;
    const s = this.session!;
    const { theme } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Spare holes.
    const since = now - this.holesShaken;
    const jig = since < 0.4 ? Math.sin(since * 45) * 4 * (1 - since / 0.4) : 0;
    const full = !s.state.held.includes(null);
    const holes = s.state.held.length;
    for (let i = 0; i < holes; i++) {
      const [x, y] = this.holeAt(i);
      ctx.beginPath();
      ctx.arc(x + jig, y, this.holeR, 0, Math.PI * 2);
      ctx.fillStyle = theme.surface;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = full ? theme.danger : theme.muted;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + jig, y, this.holeR * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = theme.muted;
      ctx.fill();
    }
    if (s.canOpenHole) {
      const [x, y] = this.holeAt(holes);
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.muted;
      ctx.beginPath();
      ctx.arc(x, y, this.holeR - 1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      this.drawPlus(x, y, this.holeR * 0.62);
    }

    // What is next in the queue.
    const queue = s.level.queue.slice(s.state.next, s.state.next + 2);
    const y = this.holeAt(0)[1];
    const size = this.holeR * 1.7;
    const edge = this.boxX(3) + this.boxW / 2;
    ctx.fillStyle = theme.muted;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    if (queue.length) ctx.fillText('Next', edge - queue.length * (size + 5) - 3, y);
    queue.forEach((c, i) => {
      const x = edge - (queue.length - i) * (size + 5) + 5;
      ctx.beginPath();
      ctx.roundRect(x, y - size / 2, size, size, 6);
      ctx.fillStyle = COLOURS[c].hex;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = tint(COLOURS[c].hex, -0.35);
      ctx.stroke();
      ctx.fillStyle = inkOn(COLOURS[c].hex);
      drawShape(ctx, c, x + size / 2, y, size * 0.27);
    });

    for (let i = 0; i < OPEN + 1; i++) if (!this.boxes.some((b) => b.slot === i)) this.drawPlace(i, i === OPEN && canOpenExtra(s.level, s.state));
    for (const b of this.boxes) {
      const dy = this.boxDrop(b, now);
      ctx.save();
      ctx.globalAlpha = clamp(1 + dy / this.boxH, 0, 1);
      ctx.translate(0, dy);
      this.drawBox(b);
      ctx.restore();
    }
    for (const x of this.screws) this.drawFlying(x, now);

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

  /** How far above its place a box is, as it comes and goes. */
  private boxDrop(b: BoxView, now: number): number {
    if (now > b.outAt) return -this.boxH * 1.1 * clamp((now - b.outAt) / 0.3, 0, 1) ** 2;
    return -this.boxH * 1.1 * (1 - ease((now - b.inAt) / 0.25));
  }

  private drawPlus(x: number, y: number, r: number): void {
    const ctx = this.flat;
    ctx.fillStyle = this.theme.accent;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(2, r * 0.2);
    ctx.beginPath();
    ctx.moveTo(x - r * 0.48, y);
    ctx.lineTo(x + r * 0.48, y);
    ctx.moveTo(x, y - r * 0.48);
    ctx.lineTo(x, y + r * 0.48);
    ctx.stroke();
  }

  /** An empty place for a box; `locked` for the extra one. */
  private drawPlace(i: number, locked: boolean): void {
    const ctx = this.flat;
    const [w, h] = [this.boxW, this.boxH];
    const x = this.boxX(i) - w / 2;
    ctx.save();
    ctx.globalAlpha = locked ? 1 : 0.35;
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.theme.muted;
    ctx.beginPath();
    ctx.roundRect(x + 2, 10, w - 4, h - 4, 12);
    ctx.stroke();
    if (locked) {
      ctx.setLineDash([]);
      this.drawPlus(x + w / 2, 8 + h * 0.4, w * 0.17);
      ctx.fillStyle = this.theme.muted;
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Extra', x + w / 2, 8 + h * 0.8);
    }
    ctx.restore();
  }

  /** An open box from above, with three holes to fill. */
  private drawBox(b: BoxView): void {
    const ctx = this.flat;
    const { hex } = COLOURS[b.colour];
    const [w, h] = [this.boxW, this.boxH];
    const [x, y] = [this.boxX(b.slot) - w / 2, 8];
    ctx.beginPath();
    ctx.roundRect(x, y + 3, w, h - 3, 13);
    ctx.fillStyle = tint(hex, -0.38);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h - 5, 13);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + 5, y + 5, w - 10, h - 15, 9);
    ctx.fillStyle = tint(hex, -0.2);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tint(hex, 0.35);
    ctx.stroke();
    for (let i = 0; i < FILL; i++) {
      const [sx, sy] = this.spotAt(b, i);
      ctx.beginPath();
      ctx.arc(sx, sy, w * 0.145, 0, Math.PI * 2);
      ctx.fillStyle = tint(hex, -0.55);
      ctx.fill();
      ctx.fillStyle = tint(hex, 0.15);
      drawShape(ctx, b.colour, sx, sy, w * 0.075);
    }
  }

  /** A screw out of the model: on its way, in a hole or in a box. */
  private drawFlying(v: ScrewView, now: number): void {
    if (now < v.from + TURN) return;
    const ctx = this.flat;
    const { hex } = COLOURS[v.colour];
    let r = this.boxW * 0.155;
    let [px, py] = v.held >= 0 ? this.holeAt(v.held) : [0, 0];
    let alpha = 1;
    let spin = 0;
    if (v.box) {
      const [tx, ty] = this.spotAt(v.box, v.spot);
      const drop = this.boxDrop(v.box, now);
      if (v.held >= 0 && now < v.hop + HOP) {
        const k = clamp((now - v.hop) / HOP, 0, 1);
        px += (tx - px) * smooth(k);
        py += (ty - py) * smooth(k) - Math.sin(k * Math.PI) * 14;
      } else {
        [px, py] = [tx, ty + drop];
        alpha = clamp(1 + drop / this.boxH, 0, 1);
      }
    }
    const k = (now - v.from - TURN) / FLY;
    if (v.screw >= 0 && k < 1) {
      const { at, out } = this.spotOf(v.screw);
      const top = add(at, out, LIFT + 0.09);
      const [sx, sy] = this.project(top);
      const [ex, ey] = this.project(add(top, this.axes[0], HEAD));
      const e = smooth(k);
      px = sx + (px - sx) * e;
      py = sy + (py - sy) * e - Math.sin(k * Math.PI) * 24;
      r = Math.hypot(ex - sx, ey - sy) * (1 - e) + r * e;
      spin = (1 - e) * 6;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px, py);
    ctx.rotate(spin);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
    ctx.fillStyle = '#d5d8dd';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tint(hex, -0.45);
    ctx.stroke();
    ctx.fillStyle = inkOn(hex);
    drawShape(ctx, v.colour, 0, 0, r * 0.5);
    ctx.restore();
  }
}

/** The cross-shaped slot in a screw's head. */
function drawCross(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const w = r * 0.32;
  ctx.beginPath();
  ctx.roundRect(x - r, y - w, r * 2, w * 2, w * 0.6);
  ctx.roundRect(x - w, y - r, w * 2, r * 2, w * 0.6);
  ctx.fill();
}
