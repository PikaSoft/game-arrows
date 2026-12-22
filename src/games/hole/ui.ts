import { holeLogo, icons, pauseIcon } from '../../shared/icons';
import { GameModule, Shell } from '../types';
import { Events, HOLES, HoleSim, MAX_SIZE, NAMES, STEP_HZ } from './core/sim';
import { HoleProgress, loadHole, recordHoleGame, resetHole } from './game/storage';
import { HOLE_COLORS, HoleRenderer } from './render/renderer';

/** The stick does nothing inside this many pixels, and gives full speed at STICK_REACH. */
const STICK_DEAD = 6;
const STICK_REACH = 44;
/** Most steps run in one frame, so a slow frame cannot snowball. */
const MAX_STEPS = 8;
/** The clock turns red and ticks for this many seconds at the end. */
const LAST_SECONDS = 10;

type Phase = 'ready' | 'playing' | 'paused' | 'over';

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

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const clock = (t: number) => {
  const s = Math.ceil(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createHole(shell: Shell): GameModule {
  const progress: HoleProgress = loadHole();
  const { sfx, openModal, closeModal, modalOpen } = shell;

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'hh-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="hh-home">
    <div class="logo">${holeLogo}</div>
    <h1>Hungry Hole</h1>
    <p>You are a hole in the ground. Swallow the town, from traffic cones to towers, and grow bigger than your rivals before time runs out.</p>
    <button class="btn" id="hh-play">Play</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="hh-settings-home">Settings</button>
    <button class="btn secondary" id="hh-hub">All puzzles</button>
    <div class="total" id="hh-total"></div>
  </section>

  <section class="screen" id="hh-game">
    <header class="topbar">
      <button class="icon-btn" id="hh-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b>Hungry Hole</b><span id="hh-sub"></span></div>
      <button class="icon-btn" id="hh-restart" aria-label="Start again">${icons.restart}</button>
      <button class="icon-btn" id="hh-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="hh-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <div class="hole-clock" id="hh-clock" aria-label="Time left"></div>
      <div class="stats" id="hh-stats"></div>
      <button class="icon-btn" id="hh-pause" aria-label="Pause">${pauseIcon}</button>
    </div>
    <div class="stage" id="hh-stage" style="touch-action:none">
      <canvas id="hh-board"></canvas>
      <div class="snake-overlay" id="hh-overlay" hidden><span></span></div>
    </div>
  </section>`;

  const canvas = $<HTMLCanvasElement>('#hh-board');
  const renderer = new HoleRenderer(canvas, shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
  });

  // ---------- Screens ----------
  function show(id: 'home' | 'game') {
    shell.show(`hh-${id}`);
    if (id === 'home') {
      pause();
      const p = progress;
      $('#hh-play').textContent = p.games ? 'Play again' : 'Play';
      $('#hh-total').textContent = p.games
        ? `Best score: ${p.bestScore} · Biggest size: ${p.bestSize} · Won ${p.wins} of ${p.games}`
        : '';
    } else requestAnimationFrame(() => renderer.resize());
  }
  $('#hh-play').addEventListener('click', begin);
  $('#hh-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#hh-settings-home').addEventListener('click', shell.openSettings);
  $('#hh-settings').addEventListener('click', shell.openSettings);
  $('#hh-hub').addEventListener('click', shell.goHub);
  $('#hh-theme').addEventListener('click', shell.cycleTheme);
  $('#hh-restart').addEventListener('click', () => {
    const s = sim;
    // A round with a score is worth asking about before it is thrown away.
    if (!s || s.over || s.player.score === 0) return begin();
    pause();
    openModal(
      `<h2>Start again?</h2>
       <p>This round and its score of ${s.player.score} will be lost.</p>
       <div class="actions">
         <button class="btn" data-action="again">Start again</button>
         <button class="btn small secondary" data-action="keep">Keep playing</button>
       </div>`,
      (action) => {
        if (action === 'again') begin();
        else closeModal();
      },
    );
  });

  // ---------- Game ----------
  let sim: HoleSim | null = null;
  let phase: Phase = 'ready';
  let raf = 0;
  let last = 0;
  let acc = 0;
  let shownClock = '';

  function begin() {
    closeModal();
    sim = new HoleSim((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    renderer.setSim(sim);
    phase = 'ready';
    acc = 0;
    last = performance.now();
    dropStick();
    keysHeld.clear();
    show('game');
    setOverlay('Drag to move. Swallow anything that fits.');
    updateHud();
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  function setOverlay(text: string | null) {
    const o = $('#hh-overlay');
    o.hidden = !text;
    o.querySelector('span')!.textContent = text ?? '';
  }

  function updateClock() {
    const s = sim!;
    const text = clock(s.timeLeft);
    if (text === shownClock) return;
    shownClock = text;
    const el = $('#hh-clock');
    el.textContent = text;
    const low = s.timeLeft <= LAST_SECONDS;
    el.classList.toggle('low', low);
    if (low && phase === 'playing') sfx.blip();
    // Rivals score all the time, so your place is checked every second as well.
    updateHud();
  }

  function updateHud() {
    const s = sim;
    if (!s) return;
    const p = s.player;
    $('#hh-stats').innerHTML = `Score <b>${p.score}</b> · <b>${ordinal(s.place)}</b> of ${HOLES}`;
    $('#hh-sub').textContent = p.size >= MAX_SIZE ? `Size ${p.size} (biggest)` : `Size ${p.size}`;
    $<HTMLButtonElement>('#hh-pause').disabled = phase !== 'playing';
    updateClock();
  }

  /** Start, or carry on after a pause. */
  function go() {
    if (!sim || phase === 'over' || phase === 'playing' || modalOpen()) return;
    sfx.unlock();
    phase = 'playing';
    last = performance.now();
    acc = 0;
    setOverlay(null);
    updateHud();
  }

  function pause() {
    if (phase !== 'playing') return;
    phase = 'paused';
    dropStick();
    keysHeld.clear();
    setOverlay('Paused. Tap to carry on');
    updateHud();
  }
  $('#hh-pause').addEventListener('click', pause);

  function handle(ev: Events) {
    const s = sim!;
    const me = s.player;
    for (const it of ev.swallowed) renderer.label(it.x, it.y, `+${it.points}`);
    if (ev.swallowed.length) {
      const most = Math.max(...ev.swallowed.map((i) => i.points));
      if (most >= 18) {
        sfx.thud();
        shell.vibrate(20);
      } else {
        sfx.blip();
        shell.vibrate(5);
      }
    }
    if (ev.grew) {
      renderer.label(me.x, me.y - me.r - 0.6, `Size ${me.size}!`, true);
      sfx.ding();
    }
    for (const h of ev.holes) {
      if (h.by === 0) {
        renderer.label(h.x, h.y, `${NAMES[h.who]} swallowed  +${h.points}`, true);
        sfx.chomp();
        shell.vibrate([15, 30, 15]);
      } else if (h.who === 0) {
        setOverlay(`${NAMES[h.by]} swallowed you! Back in a moment`);
        sfx.thud();
        shell.vibrate([30, 40, 30]);
      }
    }
    if (ev.back) setOverlay(null);
    if (ev.swallowed.length || ev.holes.length) updateHud();
    if (ev.over) {
      phase = 'over';
      dropStick();
      setOverlay('Time!');
      const prev = progress.bestScore;
      const best = recordHoleGame(progress, me.score, me.size, s.place);
      updateHud();
      setTimeout(() => showOver(s, best, prev), 900);
    }
  }

  function steer(s: HoleSim) {
    // Keys win while any are held; otherwise the touch stick steers.
    let dx = 0;
    let dy = 0;
    for (const k of keysHeld) {
      dx += KEYS[k][0];
      dy += KEYS[k][1];
    }
    if (!keysHeld.size && press) {
      const len = Math.hypot(press.dx, press.dy);
      if (len > STICK_DEAD) {
        const push = Math.min(1, (len - STICK_DEAD) / (STICK_REACH - STICK_DEAD)) / len;
        dx = press.dx * push;
        dy = press.dy * push;
      }
    }
    s.setMove(dx, dy);
  }

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(now - last, 100);
    last = now;
    const s = sim;
    if (!s) return;
    if (phase === 'playing') {
      if (modalOpen() || document.visibilityState !== 'visible') pause();
      else {
        steer(s);
        acc += dt;
        const stepMs = 1000 / STEP_HZ;
        let n = 0;
        while (acc >= stepMs && n++ < MAX_STEPS && phase === 'playing') {
          acc -= stepMs;
          handle(s.step());
        }
        if (acc >= stepMs) acc = 0;
        updateClock();
      }
    }
    renderer.draw();
  }

  // ---------- Input ----------
  // Press anywhere and drag: a stick appears where the finger went down, and the hole moves
  // the way you drag. A press starts the round or carries on after a pause.
  const stage = $('#hh-stage');
  let press: { id: number; x: number; y: number; dx: number; dy: number } | null = null;

  function dropStick() {
    press = null;
    renderer.stick = null;
  }

  stage.addEventListener('pointerdown', (e) => {
    if (!sim || phase === 'over' || modalOpen() || press) return;
    go();
    const r = canvas.getBoundingClientRect();
    press = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top, dx: 0, dy: 0 };
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!press || press.id !== e.pointerId) return;
    const r = canvas.getBoundingClientRect();
    press.dx = e.clientX - r.left - press.x;
    press.dy = e.clientY - r.top - press.y;
    renderer.stick = { x: press.x, y: press.y, dx: press.dx, dy: press.dy, reach: STICK_REACH };
  });
  const endPress = (e: PointerEvent) => {
    if (press?.id === e.pointerId) dropStick();
  };
  stage.addEventListener('pointerup', endPress);
  stage.addEventListener('pointercancel', endPress);

  const keysHeld = new Set<string>();
  document.addEventListener('keydown', (e) => {
    if (!sim || !$('#hh-game').classList.contains('active') || modalOpen()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k in KEYS) {
      e.preventDefault();
      if (phase === 'paused' && e.repeat) return;
      keysHeld.add(k);
      go();
    } else if (k === ' ' || k === 'enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (phase === 'playing') pause();
      else go();
    } else if (k === 'p') pause();
  });
  document.addEventListener('keyup', (e) => keysHeld.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keysHeld.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') pause();
  });

  function showOver(s: HoleSim, best: boolean, prev: number) {
    if (sim !== s || !$('#hh-game').classList.contains('active')) return;
    setOverlay(null);
    const place = s.place;
    if (best || place === 1) sfx.chime();
    const rows = s
      .standings()
      .map((i, k) => {
        const h = s.holes[i];
        return `<li class="${i === 0 ? 'me' : ''}"><span>${k + 1}</span><i style="background:${HOLE_COLORS[i]}"></i><b>${NAMES[i]}</b><span>Size ${h.size}</span><em>${h.score}</em></li>`;
      })
      .join('');
    openModal(
      `<h2>${place === 1 ? 'You win!' : `You came ${ordinal(place)}`}</h2>
       <ol class="hole-table">${rows}</ol>
       <p>${best ? (prev ? `New best score! Your old best was ${prev}.` : 'Your first best score.') : `Your best is ${progress.bestScore}.`}</p>
       <div class="actions">
         <button class="btn" data-action="again">Play again</button>
         <button class="btn small secondary" data-action="home">Home</button>
       </div>`,
      (action) => {
        if (action === 'again') begin();
        else {
          closeModal();
          show('home');
        }
      },
      false,
    );
  }

  new ResizeObserver(() => {
    if (sim) renderer.resize();
  }).observe(stage);

  // Hook for automated browser tests.
  (window as unknown as { __hole: unknown }).__hole = {
    get sim() {
      return sim;
    },
    get phase() {
      return phase;
    },
    progress,
    go,
  };

  return {
    id: 'hole',
    name: 'Hungry Hole',
    tagline: 'Slide a hole round town, swallow everything that fits and outgrow your rivals.',
    icon: holeLogo,
    summary: () => ({ status: progress.games ? `Best ${progress.bestScore}` : 'Start playing', stars: 0 }),
    enter: () => show('home'),
    leave: () => {
      stop();
      sim = null;
      phase = 'ready';
      dropStick();
      keysHeld.clear();
      renderer.setSim(null);
    },
    resetProgress: () => resetHole(progress),
    modalLocked: () => false,
  };
}
