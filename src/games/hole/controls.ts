import { StickView } from './render/renderer';

/** The stick does nothing inside this many pixels, and gives full speed at STICK_REACH. */
const STICK_DEAD = 6;
const STICK_REACH = 44;

const KEYS: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  a: [-1, 0],
  arrowright: [1, 0],
  d: [1, 0],
  arrowup: [0, -1],
  w: [0, -1],
  arrowdown: [0, 1],
  s: [0, 1],
};

interface Host {
  stage: HTMLElement;
  /** Whether this mode's screen is open and taking input. */
  ready(): boolean;
  playing(): boolean;
  paused(): boolean;
  /** Start, or carry on after a pause. */
  go(): void;
  pause(): void;
  showStick(s: StickView | null): void;
}

/**
 * Steering for both modes. Press anywhere and drag: a stick appears where the finger went
 * down, and the hole moves the way you drag. A press starts the round or carries on after a
 * pause. Arrows and WASD steer too, and Space, Enter and P pause.
 */
export function holeControls(host: Host): { drop(): void; read(): [number, number] } {
  const { stage } = host;
  const held = new Set<string>();
  let press: { id: number; x: number; y: number; dx: number; dy: number } | null = null;

  const dropStick = () => {
    press = null;
    host.showStick(null);
  };

  stage.addEventListener('pointerdown', (e) => {
    if (!host.ready() || press) return;
    host.go();
    const r = stage.getBoundingClientRect();
    press = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top, dx: 0, dy: 0 };
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!press || press.id !== e.pointerId) return;
    const r = stage.getBoundingClientRect();
    press.dx = e.clientX - r.left - press.x;
    press.dy = e.clientY - r.top - press.y;
    host.showStick({ x: press.x, y: press.y, dx: press.dx, dy: press.dy, reach: STICK_REACH });
  });
  const endPress = (e: PointerEvent) => {
    if (press?.id === e.pointerId) dropStick();
  };
  stage.addEventListener('pointerup', endPress);
  stage.addEventListener('pointercancel', endPress);

  document.addEventListener('keydown', (e) => {
    if (!host.ready() || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k in KEYS) {
      e.preventDefault();
      if (host.paused() && e.repeat) return;
      held.add(k);
      host.go();
    } else if (k === ' ' || k === 'enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (host.playing()) host.pause();
      else host.go();
    } else if (k === 'p') host.pause();
  });
  document.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') host.pause();
  });

  return {
    /** Forget anything held down. */
    drop() {
      dropStick();
      held.clear();
    },
    /** Which way to go, length up to 1. Keys win while any are held. */
    read() {
      let [dx, dy] = [0, 0];
      for (const k of held) {
        dx += KEYS[k][0];
        dy += KEYS[k][1];
      }
      if (!held.size && press) {
        const len = Math.hypot(press.dx, press.dy);
        if (len > STICK_DEAD) {
          const push = Math.min(1, (len - STICK_DEAD) / (STICK_REACH - STICK_DEAD)) / len;
          dx = press.dx * push;
          dy = press.dy * push;
        }
      }
      return [dx, dy];
    },
  };
}
