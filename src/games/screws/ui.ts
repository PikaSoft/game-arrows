import { fmt } from '../../shared/format';
import { extraIcons, icons, screwsLogo, starIcon } from '../../shared/icons';
import { LevelSource } from '../../shared/levelSource';
import { GameModule, Shell } from '../types';
import { buildScrewLevel } from './core/levels';
import { YarnEvent } from '../yarn/core/rules';
import { ScrewLevel } from './core/types';
import { Session } from './game/session';
import { loadScrews, ScrewsProgress, recordScrewsClear, resetScrews, saveScrews } from './game/storage';
import { ScrewsRenderer } from './render/renderer';

export function createScrews(shell: Shell): GameModule {
  const progress: ScrewsProgress = loadScrews();
  const { sfx, openModal, closeModal, modalOpen } = shell;
  const levels = new LevelSource<ScrewLevel>(
    buildScrewLevel,
    () => new Worker(new URL('./game/levelWorker.ts', import.meta.url), { type: 'module' }),
  );

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'sw-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="sw-home">
    <div class="logo">${screwsLogo}</div>
    <h1>Take Apart</h1>
    <p>Turn the model round and take out its screws. Sort them into boxes by colour, and watch the parts fall off.</p>
    <button class="btn" id="sw-play"></button>
    <button class="btn secondary" id="sw-open-levels">Levels</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="sw-settings-home">Settings</button>
    <button class="btn secondary" id="sw-hub">All puzzles</button>
    <div class="total" id="sw-total"></div>
  </section>

  <section class="screen" id="sw-levels">
    <div class="levels-head">
      <button class="icon-btn" id="sw-levels-back" aria-label="Back">${icons.back}</button>
      <h2>Take Apart</h2>
    </div>
    <div class="level-grid" id="sw-grid"></div>
  </section>

  <section class="screen" id="sw-game">
    <header class="topbar">
      <button class="icon-btn" id="sw-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b id="sw-title"></b><span id="sw-diff"></span></div>
      <button class="icon-btn" id="sw-restart" aria-label="Restart level">${icons.restart}</button>
      <button class="icon-btn" id="sw-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="sw-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <button class="icon-btn" id="sw-undo" aria-label="Undo">${extraIcons.undo}</button>
      <div class="stats" id="sw-stats"></div>
      <div class="timer" id="sw-timer">0:00</div>
      <button class="icon-btn" id="sw-hint" aria-label="Hint">${icons.bulb}<span class="badge" id="sw-hint-count"></span></button>
    </div>
    <p class="tip" id="sw-tip"></p>
    <div class="stage" id="sw-stage">
      <canvas id="sw-board"></canvas>
      <canvas id="sw-top"></canvas>
      <div class="loading" id="sw-loading" hidden>Building the model…</div>
    </div>
  </section>`;

  // The flat canvas lies over the model and takes every touch.
  const canvas = $<HTMLCanvasElement>('#sw-top');
  const renderer = new ScrewsRenderer($<HTMLCanvasElement>('#sw-board'), canvas, shell.theme());
  renderer.shapes = progress.shapes;
  shell.onTheme((t) => {
    renderer.theme = t;
    renderer.invalidate();
  });

  // ---------- Screens ----------
  type ScreenId = 'home' | 'levels' | 'game';
  function show(id: ScreenId) {
    shell.show(`sw-${id}`);
    if (id === 'home') renderHome();
    if (id === 'levels') renderLevels();
    if (id === 'game') requestAnimationFrame(() => renderer.resize());
  }

  const totalStars = () => Object.values(progress.levels).reduce((s, l) => s + l.stars, 0);

  function renderHome() {
    $('#sw-play').textContent = progress.current === 1 && !progress.levels[1] ? 'Play' : `Play level ${progress.current}`;
    const t = totalStars();
    $('#sw-total').innerHTML = t ? `${starIcon(true)} ${t} stars collected` : '';
  }

  function renderLevels() {
    const grid = $('#sw-grid');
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

  $('#sw-grid').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
    if (t) startLevel(Number(t.dataset.level));
  });
  $('#sw-play').addEventListener('click', () => startLevel(progress.current));
  $('#sw-open-levels').addEventListener('click', () => show('levels'));
  $('#sw-levels-back').addEventListener('click', () => show('home'));
  $('#sw-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#sw-settings-home').addEventListener('click', shell.openSettings);
  $('#sw-settings').addEventListener('click', shell.openSettings);
  $('#sw-hub').addEventListener('click', shell.goHub);
  $('#sw-theme').addEventListener('click', shell.cycleTheme);

  // ---------- Game ----------
  let session: Session | null = null;
  let loadToken = 0;
  let lastTick = performance.now();
  let winShown = false;

  async function startLevel(n: number) {
    closeModal();
    show('game');
    if (!renderer.works) {
      const note = $('#sw-loading');
      note.hidden = false;
      note.textContent = 'Take Apart needs WebGL 2, which this browser does not have.';
      return;
    }
    const token = ++loadToken;
    session = null;
    renderer.setSession(null);
    $('#sw-title').textContent = `Level ${n}`;
    $('#sw-diff').textContent = '';
    $('#sw-tip').textContent = '';
    $('#sw-stats').textContent = '';
    $('#sw-loading').hidden = false;
    const level = await levels.get(n);
    if (token !== loadToken) return;
    $('#sw-loading').hidden = true;
    beginSession(level);
    void levels.get(n + 1); // warm up the next one
  }

  function beginSession(level: ScrewLevel) {
    session = new Session(level);
    const diffEl = $('#sw-diff');
    diffEl.textContent = level.difficulty;
    diffEl.className = `diff-${level.difficulty.split(' ')[0]}`;
    diffEl.title = level.score !== undefined ? `${Math.round(level.score * 100)}% of playthroughs that think one pull ahead get stuck` : '';
    winShown = false;
    lastTick = performance.now();
    renderer.setSession(session);
    // Fill the tip first: it changes the stage's height, which resize() measures.
    $('#sw-tip').textContent = level.tip ?? '';
    renderer.resize();
    updateHud();
  }

  function updateHud() {
    const s = session;
    if (!s) return;
    $('#sw-stats').innerHTML = `Screws left <b>${s.left}</b> of ${s.total}`;
    $<HTMLButtonElement>('#sw-undo').disabled = !s.canUndo || s.won;
    $('#sw-hint-count').textContent = String(s.hints);
    $<HTMLButtonElement>('#sw-hint').disabled = s.hints === 0 || s.won;
    updateTimer();
  }
  function updateTimer() {
    if (session) $('#sw-timer').textContent = fmt(session.elapsedMs);
  }

  /** After any change to the rules' state. `wait` lets the last box leave first. */
  function afterMove(wait = 0) {
    updateHud();
    renderer.invalidate();
    const s = session;
    if (s?.won) setTimeout(() => session === s && showWin(), wait * 1000 + 250);
    else if (s?.stuck) setTimeout(showStuck, wait * 1000 + 500);
  }

  /** Act out a move, with a chime as each box leaves and a thud as parts come off. */
  function act(events: YarnEvent[]) {
    const s = session;
    const { ships, falls } = renderer.act(events);
    const later = (at: number, what: () => void) => setTimeout(() => session === s && what(), at * 1000);
    for (const at of ships) {
      later(at, () => {
        sfx.ding();
        shell.vibrate(18);
      });
    }
    // One thud for all the parts that come off together.
    if (falls.length) later(falls[0] + 0.1, () => {
      sfx.thud();
      shell.vibrate(14);
    });
    afterMove(Math.max(0.6, ...ships, ...falls.map((t) => t + 0.6)));
  }

  // ---------- Input ----------
  // Tap a screw to take it out, drag to turn the model and pinch or scroll to zoom.
  const touches = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  let dragged = false;
  let spread = 0;

  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const gap = () => {
    const [a, b] = [...touches.values()];
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!session || modalOpen()) return;
    sfx.unlock();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer can already be gone.
    }
    const p = local(e);
    touches.set(e.pointerId, { ...p, sx: p.x, sy: p.y });
    if (touches.size > 1) {
      dragged = true;
      spread = gap();
      return;
    }
    dragged = false;
  });

  canvas.addEventListener('pointermove', (e) => {
    const t = touches.get(e.pointerId);
    if (!t) return;
    const p = local(e);
    const [dx, dy] = [p.x - t.x, p.y - t.y];
    if (!dragged && Math.hypot(p.x - t.sx, p.y - t.sy) <= 8) return;
    dragged = true;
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
    if (touches.size > 1) spread = gap();
    if (touches.size || dragged || e.type !== 'pointerup' || modalOpen()) return;
    tap(t.sx, t.sy);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  // The locked box and hole wait for the click: a card opened any sooner would take that click
  // as a tap outside it, and close again.
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    if (dragged || modalOpen()) return;
    const what = renderer.lockedAt(e.clientX - r.left, e.clientY - r.top);
    if (what) ask(what);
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
    const i = renderer.screwAt(x, y);
    if (i === null) return;
    const res = s.tap(i);
    if (!res) return;
    if (typeof res === 'string') {
      shell.vibrate(12);
      sfx.thud();
      renderer.shake(i);
      if (res === 'full') {
        renderer.shakeHoles();
        shell.toast('The spare holes are full, and no box wants that colour');
      }
      return;
    }
    sfx.blip();
    shell.vibrate(8);
    act(res);
  }

  $('#sw-undo').addEventListener('click', undo);
  function undo() {
    const s = session;
    if (!s || !s.undo()) return;
    sfx.blip();
    renderer.sync();
    afterMove();
  }

  $('#sw-hint').addEventListener('click', () => {
    const s = session;
    if (!s) return;
    const h = s.hint();
    if (h === null) return;
    if (h === 'dead') {
      shell.toast('No way out from here: undo a few screws');
      return;
    }
    if (h === 'unsure') {
      shell.toast('Can\'t see a way from here. Try undoing a few screws');
      return;
    }
    sfx.ding();
    shell.vibrate(15);
    renderer.face(h);
    updateHud();
  });

  function open(what: 'box' | 'hole') {
    const s = session;
    if (!s) return;
    const events = what === 'box' ? s.openExtra() : s.openHole() && [];
    if (!events) return;
    closeModal();
    sfx.whoosh();
    shell.vibrate(20);
    act(events);
  }

  function ask(what: 'box' | 'hole') {
    const [title, text] =
      what === 'box'
        ? ['Extra box?', 'A fourth box opens for the rest of the level, and the next colour in line arrives now. It costs a star.']
        : ['Extra hole?', 'You get a sixth spare hole for the rest of the level. It costs a star.'];
    openModal(
      `<h2>${title}</h2>
       <p>${text}</p>
       <div class="actions">
         <button class="btn" data-action="open">Open it</button>
         <button class="btn small secondary" data-action="close">Not now</button>
       </div>`,
      (action) => (action === 'open' ? open(what) : closeModal()),
    );
  }

  function showStuck() {
    const s = session;
    if (!s || !s.stuck || modalOpen() || !$('#sw-game').classList.contains('active')) return;
    openModal(
      `<h2>Out of holes</h2>
       <p>The spare holes are full and no box wants any screw you can reach. Undo is free; an extra hole or box costs a star.</p>
       <div class="actions">
         <button class="btn" data-action="undo">Undo</button>
         <div class="row">
           <button class="btn small secondary" data-action="hole" ${s.canOpenHole ? '' : 'disabled'}>Extra hole</button>
           <button class="btn small secondary" data-action="box" ${s.canOpenExtra ? '' : 'disabled'}>Extra box</button>
         </div>
         <button class="btn small secondary" data-action="restart">Restart</button>
       </div>`,
      (action) => {
        if (action === 'undo') {
          closeModal();
          undo();
        } else if (action === 'hole' || action === 'box') open(action);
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
  $('#sw-restart').addEventListener('click', restartLevel);

  function showWin() {
    const s = session;
    if (!s || winShown || !s.won) return;
    winShown = true;
    const stars = s.stars();
    const { newBestTime, prev } = recordScrewsClear(progress, s.level.number, stars, s.elapsedMs);
    sfx.chime();
    renderer.celebrate();
    shell.vibrate([20, 60, 20]);
    const used = [s.hintsUsed ? `${s.hintsUsed} ${s.hintsUsed === 1 ? 'hint' : 'hints'}` : '', s.extraOpen ? 'extra box' : '', s.holeOpen ? 'extra hole' : ''].filter(Boolean).join(', ') || 'no help';
    const note = stars < 3 ? `<p>Each hint, the extra box and the extra hole cost a star each. Finish without them for three stars.</p>` : '';
    setTimeout(() => {
      if (session !== s) return;
      openModal(
        `<h2>Level ${s.level.number}: all in pieces</h2>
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
  }).observe($('#sw-stage'));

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
  (window as unknown as { __screws: unknown }).__screws = {
    get session() {
      return session;
    },
    renderer,
    progress,
  };

  return {
    id: 'screws',
    name: 'Take Apart',
    tagline: 'Unscrew a 3D model piece by piece and sort the screws into boxes.',
    icon: screwsLogo,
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
    resetProgress: () => resetScrews(progress),
    settings: () => ({
      html: `<div class="setting"><span>Shapes on the screws</span><button class="switch" role="switch" id="sw-shapes" aria-label="Shapes on the screws" aria-checked="${progress.shapes}"></button></div>`,
      bind: (card) => {
        card.querySelector<HTMLButtonElement>('#sw-shapes')!.addEventListener('click', (e) => {
          progress.shapes = renderer.shapes = !progress.shapes;
          saveScrews(progress);
          renderer.invalidate();
          (e.currentTarget as HTMLElement).setAttribute('aria-checked', String(progress.shapes));
        });
      },
    }),
    modalLocked: () => winShown,
  };
}
