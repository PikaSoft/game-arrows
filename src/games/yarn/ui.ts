import { fmt } from '../../shared/format';
import { extraIcons, icons, yarnLogo, starIcon } from '../../shared/icons';
import { LevelSource } from '../../shared/levelSource';
import { GameModule, Shell } from '../types';
import { buildYarnLevel } from './core/levels';
import { YarnEvent } from './core/rules';
import { YarnLevel } from './core/types';
import { Session } from './game/session';
import { loadYarn, YarnProgress, recordYarnClear, resetYarn, saveYarn } from './game/storage';
import { YarnRenderer } from './render/renderer';

export function createYarn(shell: Shell): GameModule {
  const progress: YarnProgress = loadYarn();
  const { sfx, openModal, closeModal, modalOpen } = shell;
  const levels = new LevelSource<YarnLevel>(
    buildYarnLevel,
    () => new Worker(new URL('./game/levelWorker.ts', import.meta.url), { type: 'module' }),
  );

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'yn-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="yn-home">
    <div class="logo">${yarnLogo}</div>
    <h1>Loose Thread</h1>
    <p>Unravel a knitted model, patch by patch. Turn it round, tap a patch, and wind the yarn into the basket of its colour.</p>
    <button class="btn" id="yn-play"></button>
    <button class="btn secondary" id="yn-open-levels">Levels</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="yn-settings-home">Settings</button>
    <button class="btn secondary" id="yn-hub">All puzzles</button>
    <div class="total" id="yn-total"></div>
  </section>

  <section class="screen" id="yn-levels">
    <div class="levels-head">
      <button class="icon-btn" id="yn-levels-back" aria-label="Back">${icons.back}</button>
      <h2>Loose Thread</h2>
    </div>
    <div class="level-grid" id="yn-grid"></div>
  </section>

  <section class="screen" id="yn-game">
    <header class="topbar">
      <button class="icon-btn" id="yn-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b id="yn-title"></b><span id="yn-diff"></span></div>
      <button class="icon-btn" id="yn-restart" aria-label="Restart level">${icons.restart}</button>
      <button class="icon-btn" id="yn-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="yn-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <button class="icon-btn" id="yn-undo" aria-label="Undo">${extraIcons.undo}</button>
      <div class="stats" id="yn-stats"></div>
      <div class="timer" id="yn-timer">0:00</div>
      <button class="icon-btn" id="yn-hint" aria-label="Hint">${icons.bulb}<span class="badge" id="yn-hint-count"></span></button>
    </div>
    <p class="tip" id="yn-tip"></p>
    <div class="stage" id="yn-stage">
      <canvas id="yn-board"></canvas>
      <canvas id="yn-top"></canvas>
      <div class="loading" id="yn-loading" hidden>Knitting the model…</div>
    </div>
  </section>`;

  // The flat canvas lies over the model and takes every touch.
  const canvas = $<HTMLCanvasElement>('#yn-top');
  const renderer = new YarnRenderer($<HTMLCanvasElement>('#yn-board'), canvas, shell.theme());
  renderer.shapes = progress.shapes;
  shell.onTheme((t) => {
    renderer.theme = t;
    renderer.invalidate();
  });

  // ---------- Screens ----------
  type ScreenId = 'home' | 'levels' | 'game';
  function show(id: ScreenId) {
    shell.show(`yn-${id}`);
    if (id === 'home') renderHome();
    if (id === 'levels') renderLevels();
    if (id === 'game') requestAnimationFrame(() => renderer.resize());
  }

  const totalStars = () => Object.values(progress.levels).reduce((s, l) => s + l.stars, 0);

  function renderHome() {
    $('#yn-play').textContent = progress.current === 1 && !progress.levels[1] ? 'Play' : `Play level ${progress.current}`;
    const t = totalStars();
    $('#yn-total').innerHTML = t ? `${starIcon(true)} ${t} stars collected` : '';
  }

  function renderLevels() {
    const grid = $('#yn-grid');
    const tiles: string[] = [];
    for (let n = 1; n <= progress.unlocked + 1; n++) {
      if (n > progress.unlocked) {
        tiles.push(`<button class="tile locked" disabled aria-label="Level ${n}, locked">${icons.lock}</button>`);
        break;
      }
      const rec = progress.levels[n];
      const stars = rec ? [0, 1, 2].map((i) => starIcon(i < rec.stars)).join('') : '';
      const cls = n === progress.current ? 'tile current' : 'tile';
      tiles.push(`<button class="${cls}" data-level="${n}" aria-label="Level ${n}"><b>${n}</b><span class="stars">${stars}</span></button>`);
    }
    grid.innerHTML = tiles.join('');
    grid.querySelector('.current')?.scrollIntoView({ block: 'center' });
  }

  $('#yn-grid').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
    if (t) startLevel(Number(t.dataset.level));
  });
  $('#yn-play').addEventListener('click', () => startLevel(progress.current));
  $('#yn-open-levels').addEventListener('click', () => show('levels'));
  $('#yn-levels-back').addEventListener('click', () => show('home'));
  $('#yn-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#yn-settings-home').addEventListener('click', shell.openSettings);
  $('#yn-settings').addEventListener('click', shell.openSettings);
  $('#yn-hub').addEventListener('click', shell.goHub);
  $('#yn-theme').addEventListener('click', shell.cycleTheme);

  // ---------- Game ----------
  let session: Session | null = null;
  let loadToken = 0;
  let lastTick = performance.now();
  let winShown = false;

  async function startLevel(n: number) {
    closeModal();
    show('game');
    if (!renderer.works) {
      const note = $('#yn-loading');
      note.hidden = false;
      note.textContent = 'Loose Thread needs WebGL 2, which this browser does not have.';
      return;
    }
    const token = ++loadToken;
    session = null;
    renderer.setSession(null);
    $('#yn-title').textContent = `Level ${n}`;
    $('#yn-diff').textContent = '';
    $('#yn-tip').textContent = '';
    $('#yn-stats').textContent = '';
    $('#yn-loading').hidden = false;
    const level = await levels.get(n);
    if (token !== loadToken) return;
    $('#yn-loading').hidden = true;
    beginSession(level);
    void levels.get(n + 1); // warm up the next one
  }

  function beginSession(level: YarnLevel) {
    session = new Session(level);
    const diffEl = $('#yn-diff');
    diffEl.textContent = level.difficulty;
    diffEl.className = `diff-${level.difficulty.split(' ')[0]}`;
    diffEl.title = level.score !== undefined ? `${Math.round(level.score * 100)}% of playthroughs that think one pull ahead get stuck` : '';
    winShown = false;
    lastTick = performance.now();
    renderer.setSession(session);
    // Fill the tip first: it changes the stage's height, which resize() measures.
    $('#yn-tip').textContent = level.tip ?? '';
    renderer.resize();
    updateHud();
  }

  function updateHud() {
    const s = session;
    if (!s) return;
    $('#yn-stats').innerHTML = `Yarn left <b>${s.left}</b> of ${s.total}`;
    $<HTMLButtonElement>('#yn-undo').disabled = !s.canUndo || s.won;
    $('#yn-hint-count').textContent = String(s.hints);
    $<HTMLButtonElement>('#yn-hint').disabled = s.hints === 0 || s.won;
    updateTimer();
  }
  function updateTimer() {
    if (session) $('#yn-timer').textContent = fmt(session.elapsedMs);
  }

  /** After any change to the rules' state. `wait` lets the last basket ship first. */
  function afterMove(wait = 0) {
    updateHud();
    renderer.invalidate();
    const s = session;
    if (s?.won) setTimeout(() => session === s && showWin(), wait * 1000 + 250);
    else if (s?.stuck) setTimeout(showStuck, wait * 1000 + 500);
  }

  /** Act out a move, with a chime as each basket ships. */
  function act(events: YarnEvent[]) {
    const s = session;
    const ships = renderer.act(events);
    for (const at of ships) {
      setTimeout(() => {
        if (session !== s) return;
        sfx.ding();
        shell.vibrate(18);
      }, at * 1000);
    }
    afterMove(Math.max(0.5, ...ships));
  }

  // ---------- Input ----------
  // Tap a patch to unravel its top layer, hold it to see every layer, drag to turn the
  // model and pinch or scroll to zoom.
  const HOLD_MS = 380;
  const touches = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  let dragged = false;
  let peeked = false;
  let holdTimer = 0;
  let spread = 0;

  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const gap = () => {
    const [a, b] = [...touches.values()];
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  };
  function endPeek() {
    clearTimeout(holdTimer);
    if (peeked) renderer.peek(null);
  }

  canvas.addEventListener('pointerdown', (e) => {
    const s = session;
    if (!s || modalOpen()) return;
    sfx.unlock();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer can already be gone.
    }
    const p = local(e);
    touches.set(e.pointerId, { ...p, sx: p.x, sy: p.y });
    endPeek();
    if (touches.size > 1) {
      dragged = true;
      spread = gap();
      return;
    }
    dragged = peeked = false;
    holdTimer = window.setTimeout(() => {
      if (session !== s || dragged || modalOpen()) return;
      const i = renderer.patchAt(p.x, p.y);
      if (i === null) return;
      peeked = true;
      renderer.peek(i, p.x, p.y);
      shell.vibrate(8);
    }, HOLD_MS);
  });

  canvas.addEventListener('pointermove', (e) => {
    const t = touches.get(e.pointerId);
    if (!t) return;
    const p = local(e);
    const [dx, dy] = [p.x - t.x, p.y - t.y];
    if (!dragged && Math.hypot(p.x - t.sx, p.y - t.sy) <= 8) return;
    if (!dragged) {
      dragged = true;
      endPeek();
    }
    t.x = p.x;
    t.y = p.y;
    if (touches.size === 1) renderer.turn(dx, dy);
    else {
      const now = gap();
      renderer.zoomBy(now / spread);
      spread = now;
    }
  });

  const lift = (e: PointerEvent) => {
    const t = touches.get(e.pointerId);
    if (!touches.delete(e.pointerId) || !t) return;
    endPeek();
    if (touches.size > 1) spread = gap();
    if (touches.size || dragged || peeked || e.type !== 'pointerup' || modalOpen()) return;
    tap(t.sx, t.sy);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  // The locked basket waits for the click: a card opened any sooner would take that click
  // as a tap outside it, and close again.
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    if (dragged || peeked || modalOpen() || !session?.canOpenExtra) return;
    if (renderer.onLocked(e.clientX - r.left, e.clientY - r.top)) askExtra();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      renderer.zoomBy(Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );

  function tap(x: number, y: number) {
    const s = session;
    if (!s || s.won) return;
    const i = renderer.patchAt(x, y);
    if (i === null) return;
    const res = s.tap(i);
    if (!res) return;
    if (typeof res === 'string') {
      shell.vibrate(12);
      sfx.thud();
      renderer.shake(i);
      if (res === 'full') {
        renderer.shakeSlots();
        shell.toast('The slots are full, and no basket wants that colour');
      }
      return;
    }
    sfx.pour(0.4, 0.1);
    sfx.blip();
    shell.vibrate(8);
    act(res);
  }

  $('#yn-undo').addEventListener('click', undo);
  function undo() {
    const s = session;
    if (!s || !s.undo()) return;
    sfx.blip();
    renderer.sync();
    afterMove();
  }

  $('#yn-hint').addEventListener('click', () => {
    const s = session;
    if (!s) return;
    const h = s.hint();
    if (h === null) return;
    if (h === 'dead') {
      shell.toast('No way out from here: undo a few pulls');
      return;
    }
    if (h === 'unsure') {
      shell.toast('Can\'t see a way from here. Try undoing a few pulls');
      return;
    }
    sfx.ding();
    shell.vibrate(15);
    renderer.face(h);
    updateHud();
  });

  function openExtra() {
    const s = session;
    const events = s?.openExtra();
    if (!events) return;
    closeModal();
    sfx.whoosh();
    shell.vibrate(20);
    act(events);
  }

  function askExtra() {
    openModal(
      `<h2>Extra basket?</h2>
       <p>A fourth basket opens for the rest of the level, and the next colour in line arrives now. It costs a star.</p>
       <div class="actions">
         <button class="btn" data-action="open">Open it</button>
         <button class="btn small secondary" data-action="close">Not now</button>
       </div>`,
      (action) => (action === 'open' ? openExtra() : closeModal()),
    );
  }

  function showStuck() {
    const s = session;
    if (!s || !s.stuck || modalOpen() || !$('#yn-game').classList.contains('active')) return;
    openModal(
      `<h2>In a tangle</h2>
       <p>The slots are full and no basket wants any yarn you can reach. Undo is free; an extra basket costs a star.</p>
       <div class="actions">
         <button class="btn" data-action="undo">Undo</button>
         <div class="row">
           <button class="btn small secondary" data-action="extra" ${s.canOpenExtra ? '' : 'disabled'}>Extra basket</button>
           <button class="btn small secondary" data-action="restart">Restart</button>
         </div>
       </div>`,
      (action) => {
        if (action === 'undo') {
          closeModal();
          undo();
        } else if (action === 'extra') openExtra();
        else restartLevel();
      },
      false,
    );
  }

  function restartLevel() {
    if (!session) return;
    closeModal();
    beginSession(session.level);
  }
  $('#yn-restart').addEventListener('click', restartLevel);

  function showWin() {
    const s = session;
    if (!s || winShown || !s.won) return;
    winShown = true;
    const stars = s.stars();
    const { newBestTime, prev } = recordYarnClear(progress, s.level.number, stars, s.elapsedMs);
    sfx.chime();
    renderer.celebrate();
    shell.vibrate([20, 60, 20]);
    const used = [s.hintsUsed ? `${s.hintsUsed} ${s.hintsUsed === 1 ? 'hint' : 'hints'}` : '', s.extraOpen ? 'extra basket' : ''].filter(Boolean).join(', ') || 'no help';
    const note = stars < 3 ? `<p>Each hint costs a star, and so does the extra basket. Finish without them for three stars.</p>` : '';
    setTimeout(() => {
      if (session !== s) return;
      openModal(
        `<h2>Level ${s.level.number}: all wound up</h2>
         <div class="big-stars">${[0, 1, 2].map((i) => starIcon(i < stars)).join('')}</div>
         <div class="result-line">${fmt(s.elapsedMs)} · ${used} ${
           newBestTime ? (prev ? '<span class="best">· New best time!</span>' : '') : `· Best ${fmt(prev!.bestMs)}`
         }</div>
         ${note}
         <div class="actions">
           <button class="btn" data-action="next">Next level</button>
           <div class="row">
             <button class="btn small secondary" data-action="replay">Replay</button>
             <button class="btn small secondary" data-action="levels">Levels</button>
           </div>
         </div>`,
        (action) => {
          if (action === 'next') startLevel(s.level.number + 1);
          else if (action === 'replay') startLevel(s.level.number);
          else if (action === 'levels') {
            closeModal();
            show('levels');
          }
        },
        false,
      );
    }, 700);
  }

  // Re-measure whenever the stage changes size (window resize, the tip or HUD reflowing).
  new ResizeObserver(() => {
    if (session) renderer.resize();
  }).observe($('#yn-stage'));

  setInterval(() => {
    const now = performance.now();
    const dt = now - lastTick;
    lastTick = now;
    const s = session;
    if (!s) return;
    if (s.timerRunning && !modalOpen() && document.visibilityState === 'visible') {
      s.elapsedMs += Math.min(dt, 1000);
      updateTimer();
    }
  }, 200);

  // Hook for automated browser tests.
  (window as unknown as { __yarn: unknown }).__yarn = {
    get session() {
      return session;
    },
    renderer,
    progress,
  };

  return {
    id: 'yarn',
    name: 'Loose Thread',
    tagline: 'Unravel a knitted 3D model and sort the yarn into baskets.',
    icon: yarnLogo,
    summary: () => {
      const started = Object.keys(progress.levels).length > 0;
      return { status: started ? `Level ${progress.current}` : 'Start playing', stars: totalStars() };
    },
    enter: () => show('home'),
    leave: () => {
      loadToken++;
      session = null;
      renderer.setSession(null);
    },
    resetProgress: () => resetYarn(progress),
    settings: () => ({
      html: `<div class="setting"><span>Shapes on the yarn</span><button class="switch" role="switch" id="yn-shapes" aria-label="Shapes on the yarn" aria-checked="${progress.shapes}"></button></div>`,
      bind: (card) => {
        card.querySelector<HTMLButtonElement>('#yn-shapes')!.addEventListener('click', (e) => {
          progress.shapes = renderer.shapes = !progress.shapes;
          saveYarn(progress);
          renderer.invalidate();
          (e.currentTarget as HTMLElement).setAttribute('aria-checked', String(progress.shapes));
        });
      },
    }),
    modalLocked: () => winShown,
  };
}
