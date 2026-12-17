import { heartIcon, icons, pauseIcon, rocksLogo } from '../../shared/icons';
import { GameModule, Shell } from '../types';
import { Events, H, noEvents, RocksSim, START_LIVES, STEP_HZ, W, WAVE_BONUS } from './core/sim';
import { loadRocks, recordRocksGame, resetRocks, RocksProgress } from './game/storage';
import { RocksRenderer } from './render/renderer';

/** A press that moves less than this (CSS pixels) is a tap. */
const TAP_PX = 10;
/** The stick does nothing inside this many pixels, and pushes fully at STICK_REACH. */
const STICK_DEAD = 8;
const STICK_REACH = 56;
/** Most steps run in one frame, so a slow frame cannot snowball. */
const MAX_STEPS = 12;

type Phase = 'ready' | 'playing' | 'paused' | 'over';

const warpIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>`;

const TURN_LEFT = new Set(['ArrowLeft', 'a', 'A']);
const TURN_RIGHT = new Set(['ArrowRight', 'd', 'D']);
const THRUST_KEYS = new Set(['ArrowUp', 'w', 'W']);
const WARP_KEYS = new Set(['ArrowDown', 's', 'S', 'Shift', 'x', 'X']);

export function createRocks(shell: Shell): GameModule {
  const progress: RocksProgress = loadRocks();
  const { sfx, openModal, closeModal, modalOpen } = shell;

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'rb-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="rb-home">
    <div class="logo">${rocksLogo}</div>
    <h1>Rock Blaster</h1>
    <p>Rocks drift across a field with no edges. Steer your ship and blast them into smaller and smaller pieces, and keep clear of the saucers.</p>
    <button class="btn" id="rb-play">Play</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="rb-settings-home">Settings</button>
    <button class="btn secondary" id="rb-hub">All puzzles</button>
    <div class="total" id="rb-total"></div>
  </section>

  <section class="screen" id="rb-game">
    <header class="topbar">
      <button class="icon-btn" id="rb-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b>Rock Blaster</b><span id="rb-sub"></span></div>
      <button class="icon-btn" id="rb-restart" aria-label="Start again">${icons.restart}</button>
      <button class="icon-btn" id="rb-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="rb-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <div class="hearts" id="rb-lives" aria-label="Lives"></div>
      <div class="stats" id="rb-stats"></div>
      <button class="icon-btn" id="rb-warp" aria-label="Warp">${warpIcon}</button>
      <button class="icon-btn" id="rb-pause" aria-label="Pause">${pauseIcon}</button>
    </div>
    <div class="stage" id="rb-stage" style="touch-action:none">
      <canvas id="rb-board"></canvas>
      <div class="snake-overlay" id="rb-overlay" hidden><span></span></div>
    </div>
  </section>`;

  const canvas = $<HTMLCanvasElement>('#rb-board');
  const renderer = new RocksRenderer(canvas, shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
  });

  // ---------- Screens ----------
  function show(id: 'home' | 'game') {
    shell.show(`rb-${id}`);
    if (id === 'home') {
      pause();
      const p = progress;
      $('#rb-play').textContent = p.games ? 'Play again' : 'Play';
      $('#rb-total').textContent = p.games
        ? `Best score: ${p.bestScore} · Furthest wave: ${p.bestWave} · ${p.games} ${p.games === 1 ? 'game' : 'games'}`
        : '';
    } else requestAnimationFrame(() => renderer.resize());
  }
  $('#rb-play').addEventListener('click', begin);
  $('#rb-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#rb-settings-home').addEventListener('click', shell.openSettings);
  $('#rb-settings').addEventListener('click', shell.openSettings);
  $('#rb-hub').addEventListener('click', shell.goHub);
  $('#rb-theme').addEventListener('click', shell.cycleTheme);
  $('#rb-restart').addEventListener('click', () => {
    const s = sim;
    // A game with a score is worth asking about before it is thrown away.
    if (!s || s.over || s.score === 0) return begin();
    pause();
    openModal(
      `<h2>Start again?</h2>
       <p>This game and its score of ${s.score} will be lost.</p>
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
  let sim: RocksSim | null = null;
  let phase: Phase = 'ready';
  let raf = 0;
  let last = 0;
  let acc = 0;

  function begin() {
    closeModal();
    sim = new RocksSim((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    renderer.setSim(sim);
    phase = 'ready';
    acc = 0;
    last = performance.now();
    press = null;
    keysHeld.clear();
    show('game');
    setOverlay('Drag to steer and fly. Your ship fires by itself.');
    updateHud();
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  function setOverlay(text: string | null) {
    const o = $('#rb-overlay');
    o.hidden = !text;
    o.querySelector('span')!.textContent = text ?? '';
  }

  function updateHud(lostLife = false) {
    const s = sim;
    if (!s) return;
    const lives = $('#rb-lives');
    const shown = Math.max(START_LIVES, s.lives);
    lives.innerHTML = Array.from({ length: shown }, (_, i) => heartIcon(i < s.lives)).join('');
    if (lostLife) lives.children[s.lives]?.classList.add('lost');
    $('#rb-stats').innerHTML = `Score <b>${s.score}</b> · Best <b>${Math.max(progress.bestScore, s.score)}</b>`;
    $('#rb-sub').textContent = `Wave ${s.wave}`;
    $<HTMLButtonElement>('#rb-pause').disabled = phase !== 'playing';
    updateWarpButton();
  }

  let warpReady = true;
  function updateWarpButton() {
    const s = sim;
    const ready = !!s && phase === 'playing' && s.shipAlive && s.warpLeft <= 0 && s.gapLeft <= 0;
    if (ready === warpReady) return;
    warpReady = ready;
    $<HTMLButtonElement>('#rb-warp').disabled = !ready;
  }

  /** Start, or carry on after a pause. */
  function go() {
    const s = sim;
    if (!s || phase === 'over' || phase === 'playing' || modalOpen()) return;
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
    press = null;
    renderer.stick = null;
    sim?.setStick(null);
    setOverlay('Paused. Tap to carry on');
    updateHud();
  }
  $('#rb-pause').addEventListener('click', pause);

  function warp() {
    const s = sim;
    if (!s || phase !== 'playing') return;
    const ev = noEvents();
    if (s.warp(ev)) {
      renderer.warp(ev.warped!.fromX, ev.warped!.fromY, s.shipX, s.shipY);
      sfx.whoosh(0.16);
      shell.vibrate(10);
      updateWarpButton();
    }
  }
  $('#rb-warp').addEventListener('click', warp);

  function handle(ev: Events) {
    const s = sim!;
    let hud = false;
    for (const h of ev.rocksHit) renderer.rockHit(h.x, h.y, h.size, h.points);
    if (ev.rocksHit.length) {
      sfx.blip();
      shell.vibrate(5);
      hud = true;
    }
    if (ev.saucerCame) sfx.whoosh(0.1);
    if (ev.saucerHit) {
      renderer.saucerHit(ev.saucerHit.x, ev.saucerHit.y, ev.saucerHit.points);
      sfx.ding();
      shell.vibrate([10, 30, 10]);
      hud = true;
    }
    if (ev.extraLife) {
      renderer.label(s.shipX, s.shipY - 1.2, '+1 life');
      sfx.ding(0.1);
      hud = true;
    }
    if (ev.waveCleared) {
      renderer.label(W / 2, H / 2 - 3, `Wave ${s.wave} cleared  +${WAVE_BONUS * s.wave}`);
      sfx.chime();
      shell.vibrate([20, 60, 20]);
      hud = true;
    }
    if (ev.waveStarted) {
      renderer.label(W / 2, H / 2 - 3, `Wave ${s.wave}`);
      hud = true;
    }
    if (ev.respawned) hud = true;
    if (ev.playerHit) {
      renderer.shipHit(ev.playerHit.x, ev.playerHit.y);
      sfx.thud();
      shell.vibrate([30, 40, 30]);
      updateHud(true);
      hud = false;
    }
    if (ev.gameOver) {
      phase = 'over';
      renderer.stick = null;
      const prev = progress.bestScore;
      const best = recordRocksGame(progress, s.score, s.wave) && s.score > 0;
      updateHud();
      setTimeout(() => showOver(s, best, prev), 900);
    }
    if (hud) updateHud();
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
        // Keys win while any are held; otherwise the touch stick steers.
        if (keysHeld.size) {
          const turn = (anyHeld(TURN_RIGHT) ? 1 : 0) - (anyHeld(TURN_LEFT) ? 1 : 0);
          s.setKeys(turn, anyHeld(THRUST_KEYS));
        } else if (!press) s.setStick(null);
        acc += dt;
        const stepMs = 1000 / STEP_HZ;
        let n = 0;
        while (acc >= stepMs && n++ < MAX_STEPS && phase === 'playing') {
          acc -= stepMs;
          handle(s.step());
        }
        if (acc >= stepMs) acc = 0;
        updateWarpButton();
      }
    }
    renderer.draw();
  }

  // ---------- Input ----------
  // Press anywhere and drag: a stick appears where the finger went down. The ship turns to
  // point the way you drag and flies that way, harder the further you drag. A quick tap
  // warps. A press starts the game; a tap carries on after a pause.
  const stage = $('#rb-stage');
  let press: { id: number; x: number; y: number; moved: boolean; started: boolean } | null = null;

  function stagePoint(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  stage.addEventListener('pointerdown', (e) => {
    const s = sim;
    if (!s || phase === 'over' || modalOpen() || press) return;
    sfx.unlock();
    const p = stagePoint(e);
    press = { id: e.pointerId, x: p.x, y: p.y, moved: false, started: phase === 'ready' };
    if (phase === 'ready') go();
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
  });
  stage.addEventListener('pointermove', (e) => {
    const pr = press;
    const s = sim;
    if (!pr || pr.id !== e.pointerId || !s) return;
    const p = stagePoint(e);
    const dx = p.x - pr.x;
    const dy = p.y - pr.y;
    const len = Math.hypot(dx, dy);
    if (len > TAP_PX) pr.moved = true;
    if (phase !== 'playing' || !pr.moved) return;
    renderer.stick = { x: pr.x, y: pr.y, dx, dy, reach: STICK_REACH };
    if (len < STICK_DEAD) s.setStick(null);
    else s.setStick(Math.atan2(dx, -dy), (len - STICK_DEAD) / (STICK_REACH - STICK_DEAD));
  });
  const endPress = (e: PointerEvent, cancelled: boolean) => {
    const pr = press;
    if (!pr || pr.id !== e.pointerId) return;
    press = null;
    renderer.stick = null;
    sim?.setStick(null);
    if (cancelled || pr.moved || pr.started) return;
    if (phase === 'paused') go();
    else if (phase === 'playing') warp();
  };
  stage.addEventListener('pointerup', (e) => endPress(e, false));
  stage.addEventListener('pointercancel', (e) => endPress(e, true));

  const keysHeld = new Set<string>();
  const anyHeld = (set: Set<string>) => [...set].some((k) => keysHeld.has(k));
  document.addEventListener('keydown', (e) => {
    if (!sim || !$('#rb-game').classList.contains('active') || modalOpen()) return;
    const k = e.key;
    if (TURN_LEFT.has(k) || TURN_RIGHT.has(k) || THRUST_KEYS.has(k)) {
      e.preventDefault();
      keysHeld.add(k);
      if (phase === 'ready') go();
    } else if (WARP_KEYS.has(k)) {
      e.preventDefault();
      if (!e.repeat) warp();
    } else if (k === ' ' || k === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (phase === 'playing') pause();
      else go();
    } else if (k === 'p' || k === 'P') pause();
  });
  document.addEventListener('keyup', (e) => {
    keysHeld.delete(e.key);
    // Shift changes the key's name (a / A), so let go of both.
    keysHeld.delete(e.key.toLowerCase());
    keysHeld.delete(e.key.toUpperCase());
  });
  window.addEventListener('blur', () => keysHeld.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') pause();
  });

  function showOver(s: RocksSim, best: boolean, prev: number) {
    if (sim !== s || !$('#rb-game').classList.contains('active')) return;
    if (best) sfx.chime();
    openModal(
      `<h2>${best ? 'New best score!' : 'Game over'}</h2>
       <div class="result-line">Score <b>${s.score}</b> · Wave ${s.wave}</div>
       <p>${best ? (prev ? `Your old best was ${prev}.` : 'Your first full game.') : `Your best is ${progress.bestScore}.`}</p>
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
  (window as unknown as { __rocks: unknown }).__rocks = {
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
    id: 'rocks',
    name: 'Rock Blaster',
    tagline: 'Steer through drifting rocks and blast them into smaller and smaller pieces.',
    icon: rocksLogo,
    summary: () => ({ status: progress.games ? `Best ${progress.bestScore}` : 'Start playing', stars: 0 }),
    enter: () => show('home'),
    leave: () => {
      stop();
      sim = null;
      phase = 'ready';
      press = null;
      keysHeld.clear();
      renderer.setSim(null);
    },
    resetProgress: () => resetRocks(progress),
    modalLocked: () => false,
  };
}
