import { fmt } from '../../shared/format';
import { extraIcons, icons, screwsLogo, starIcon } from '../../shared/icons';
import { LevelSource } from '../../shared/levelSource';
import { GameModule, Shell } from '../types';
import { buildScrewsLevel } from './core/levels';
import { STEP_HZ, StepEvents } from './core/sim';
import { ScrewsLevel } from './core/types';
import { ScrewsSession } from './game/session';
import { loadScrews, recordScrewsClear, resetScrews, ScrewsProgress } from './game/storage';
import { ScrewsRenderer } from './render/renderer';

export function createScrews(shell: Shell): GameModule {
  const progress: ScrewsProgress = loadScrews();
  const { sfx, openModal, closeModal, modalOpen } = shell;
  const levels = new LevelSource<ScrewsLevel>(
    buildScrewsLevel,
    () => new Worker(new URL('./game/levelWorker.ts', import.meta.url), { type: 'module' }),
  );

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'us-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="us-home">
    <div class="logo">${screwsLogo}</div>
    <h1>Unscrewed</h1>
    <p>Move the screws from hole to hole until every plate drops off the board.</p>
    <button class="btn" id="us-play"></button>
    <button class="btn secondary" id="us-open-levels">Levels</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="us-settings-home">Settings</button>
    <button class="btn secondary" id="us-hub">All puzzles</button>
    <div class="total" id="us-total"></div>
  </section>

  <section class="screen" id="us-levels">
    <div class="levels-head">
      <button class="icon-btn" id="us-levels-back" aria-label="Back">${icons.back}</button>
      <h2>Unscrewed</h2>
    </div>
    <div class="level-grid" id="us-grid"></div>
  </section>

  <section class="screen" id="us-game">
    <header class="topbar">
      <button class="icon-btn" id="us-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b id="us-title"></b><span id="us-diff"></span></div>
      <button class="icon-btn" id="us-restart" aria-label="Restart level">${icons.restart}</button>
      <button class="icon-btn" id="us-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="us-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <button class="icon-btn" id="us-undo" aria-label="Undo">${extraIcons.undo}</button>
      <div class="stats" id="us-stats"></div>
      <div class="timer" id="us-timer">0:00</div>
      <button class="icon-btn" id="us-hint" aria-label="Hint">${icons.bulb}<span class="badge" id="us-hint-count"></span></button>
    </div>
    <p class="tip" id="us-tip"></p>
    <div class="stage" id="us-stage">
      <canvas id="us-board"></canvas>
      <div class="loading" id="us-loading" hidden>Screwing it together…</div>
    </div>
  </section>`;

  const canvas = $<HTMLCanvasElement>('#us-board');
  const renderer = new ScrewsRenderer(canvas, shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
  });

  // ---------- Screens ----------
  type ScreenId = 'home' | 'levels' | 'game';
  function show(id: ScreenId) {
    shell.show(`us-${id}`);
    if (id !== 'game') stop();
    if (id === 'home') renderHome();
    if (id === 'levels') renderLevels();
    if (id === 'game') requestAnimationFrame(() => renderer.resize());
  }

  const totalStars = () => Object.values(progress.levels).reduce((s, l) => s + l.stars, 0);

  function renderHome() {
    $('#us-play').textContent = progress.current === 1 && !progress.levels[1] ? 'Play' : `Play level ${progress.current}`;
    const t = totalStars();
    $('#us-total').innerHTML = t ? `${starIcon(true)} ${t} stars collected` : '';
  }

  function renderLevels() {
    const grid = $('#us-grid');
    const tiles: string[] = [];
    for (let n = 1; n <= progress.unlocked; n++) {
      const rec = progress.levels[n];
      const stars = rec ? [0, 1, 2].map((i) => starIcon(i < rec.stars)).join('') : '';
      const cls = n === progress.current ? 'tile current' : 'tile';
      tiles.push(`<button class="${cls}" data-level="${n}" aria-label="Level ${n}"><b>${n}</b><span class="stars">${stars}</span></button>`);
    }
    const locked = progress.unlocked + 1;
    tiles.push(`<button class="tile locked" disabled aria-label="Level ${locked}, locked">${icons.lock}</button>`);
    grid.innerHTML = tiles.join('');
    grid.querySelector('.current')?.scrollIntoView({ block: 'center' });
  }

  $('#us-grid').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
    if (t) startLevel(Number(t.dataset.level));
  });
  $('#us-play').addEventListener('click', () => startLevel(progress.current));
  $('#us-open-levels').addEventListener('click', () => show('levels'));
  $('#us-levels-back').addEventListener('click', () => show('home'));
  $('#us-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#us-settings-home').addEventListener('click', shell.openSettings);
  $('#us-settings').addEventListener('click', shell.openSettings);
  $('#us-hub').addEventListener('click', shell.goHub);
  $('#us-theme').addEventListener('click', shell.cycleTheme);

  // ---------- Game ----------
  let session: ScrewsSession | null = null;
  let winShown = false;
  let stuckShown = false;
  let loadToken = 0;
  let acc = 0;
  let last = 0;
  let raf = 0;
  let lastKnock = 0;

  /** Leave the current level and stop drawing. */
  function stop() {
    loadToken++;
    cancelAnimationFrame(raf);
    raf = 0;
    session = null;
    renderer.setLevel(null, null);
  }

  async function startLevel(n: number) {
    closeModal();
    stop();
    winShown = false;
    show('game');
    const token = loadToken;
    $('#us-title').textContent = `Level ${n}`;
    $('#us-diff').textContent = '';
    $('#us-tip').textContent = '';
    $('#us-stats').textContent = '';
    $('#us-timer').textContent = fmt(0);
    $('#us-loading').hidden = false;
    const l = await levels.get(n);
    if (token !== loadToken) return;
    $('#us-loading').hidden = true;
    session = new ScrewsSession(l);
    renderer.setLevel(session.sim, l);
    const diffEl = $('#us-diff');
    diffEl.textContent = l.difficulty;
    diffEl.className = `diff-${l.difficulty.split(' ')[0]}`;
    diffEl.title = `About ${Math.round(l.luck * 100)} in 100 careless tries clear it`;
    $('#us-tip').textContent = l.tip ?? '';
    renderer.resize();
    stuckShown = false;
    acc = 0;
    updateHud();
    last = performance.now();
    raf = requestAnimationFrame(loop);
    void levels.get(n + 1); // warm up the next one
  }

  function updateHud() {
    const s = session;
    if (!s) return;
    const left = s.sim.plates.length;
    $('#us-stats').innerHTML = `Plates <b>${left}</b> · Moves <b>${s.moves}</b> / ${s.level.par}`;
    $<HTMLButtonElement>('#us-undo').disabled = !s.canUndo;
    $('#us-hint-count').textContent = String(s.hintsLeft);
    $<HTMLButtonElement>('#us-hint').disabled = s.hintsLeft === 0 || s.sim.won;
  }

  function handle(s: ScrewsSession, ev: StepEvents) {
    const now = performance.now();
    if (ev.knock > 2.5 && now - lastKnock > 120) {
      lastKnock = now;
      sfx.blip();
    }
    for (const p of ev.dropped) {
      renderer.drop(p);
      sfx.pop(s.level.plates.length - s.sim.plates.length);
      shell.vibrate(15);
    }
    if (ev.dropped.length) updateHud();
    if (s.sim.won) showWin(s);
    else if (ev.settled) checkStuck();
  }

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(now - last, 50);
    last = now;
    const s = session;
    if (!s) return;
    if (!winShown && !modalOpen()) {
      s.elapsedMs += dt;
      acc += dt;
      const stepMs = 1000 / STEP_HZ;
      while (acc >= stepMs) {
        acc -= stepMs;
        if (!s.sim.asleep && !winShown) handle(s, s.sim.step());
      }
      $('#us-timer').textContent = fmt(s.elapsedMs);
    }
    renderer.draw();
  }

  // ---------- Input ----------
  canvas.addEventListener('pointerdown', (e) => {
    const s = session;
    if (!s || winShown || modalOpen() || !e.isPrimary) return;
    sfx.unlock();
    const hole = renderer.holeAt(e.clientX, e.clientY);
    if (hole < 0) {
      renderer.lifted = -1;
      return;
    }
    if (s.sim.screwed[hole]) {
      renderer.lifted = renderer.lifted === hole ? -1 : hole;
      sfx.blip();
      return;
    }
    const from = renderer.lifted;
    if (from < 0) return;
    if (!s.move(from, hole)) {
      renderer.refuse(hole);
      sfx.thud();
      shell.vibrate(20);
      shell.toast('A plate covers that hole');
      return;
    }
    renderer.lifted = -1;
    renderer.hint = null;
    renderer.fly({ from, to: hole });
    sfx.whoosh();
    shell.vibrate(8);
    updateHud();
    // A move that disturbs nothing leaves the board asleep, so no step will report it.
    if (s.sim.asleep) checkStuck();
  });

  function undo() {
    const s = session;
    if (!s || winShown || !s.undo()) return;
    renderer.setSim(s.sim);
    stuckShown = false;
    sfx.blip();
    updateHud();
  }
  $('#us-undo').addEventListener('click', undo);

  function restart() {
    const s = session;
    if (!s || winShown) return;
    closeModal();
    s.restart();
    renderer.setSim(s.sim);
    stuckShown = false;
    acc = 0;
    updateHud();
  }
  $('#us-restart').addEventListener('click', restart);

  $('#us-hint').addEventListener('click', () => {
    const s = session;
    if (!s || winShown) return;
    if (renderer.hint) {
      shell.toast('Move the ringed screw to the other ringed hole');
      return;
    }
    if (!s.sim.asleep) {
      shell.toast('Wait for the plates to settle');
      return;
    }
    const h = s.hint();
    if (!h) return;
    if (h.rewound) {
      renderer.setSim(s.sim);
      shell.toast(`Went back ${h.rewound} ${h.rewound === 1 ? 'move' : 'moves'} to a route that works`);
    }
    renderer.hint = h;
    renderer.lifted = h.from;
    stuckShown = false;
    updateHud();
  });

  function checkStuck() {
    if (!session?.sim.stuck || stuckShown) return;
    stuckShown = true;
    sfx.thud();
    openModal(
      `<h2>No hole to use</h2>
       <p>Plates cover every empty hole, so no screw can move. Undo is free.</p>
       <div class="actions">
         <button class="btn" data-action="undo">Undo</button>
         <button class="btn secondary" data-action="restart">Restart</button>
       </div>`,
      (action) => {
        closeModal();
        if (action === 'undo') undo();
        else restart();
      },
    );
  }

  function showWin(s: ScrewsSession) {
    if (winShown) return;
    winShown = true;
    updateHud();
    const l = s.level;
    const { stars, moves, elapsedMs } = s;
    const { newBestMoves, newBestTime, prev } = recordScrewsClear(progress, l.number, stars, moves, elapsedMs);
    sfx.chime();
    renderer.confetti();
    shell.vibrate([20, 60, 20]);
    const note = stars === 3 ? '' : s.hintsUsed ? '<p>Each hint costs a star. Clear it without them for three.</p>' : `<p>Clear it in ${l.par} moves for three stars.</p>`;
    const best = !prev ? '' : newBestMoves ? '<span class="best">· Fewest moves yet!</span>' : newBestTime ? '<span class="best">· New best time!</span>' : `· Best ${prev.bestMoves}`;
    setTimeout(() => {
      if (session !== s) return;
      openModal(
        `<h2>Level ${l.number} cleared</h2>
         <div class="big-stars">${[0, 1, 2].map((i) => starIcon(i < stars)).join('')}</div>
         <div class="result-line">${moves} moves · ${fmt(elapsedMs)} ${best}</div>
         ${note}
         <div class="actions">
           <button class="btn" data-action="next">Next level</button>
           <div class="row">
             <button class="btn small secondary" data-action="replay">Replay</button>
             <button class="btn small secondary" data-action="levels">Levels</button>
           </div>
         </div>`,
        (action) => {
          if (action === 'next') startLevel(l.number + 1);
          else if (action === 'replay') startLevel(l.number);
          else if (action === 'levels') {
            closeModal();
            show('levels');
          }
        },
        false,
      );
    }, 900);
  }

  // Re-measure whenever the stage changes size (window resize, the tip reflowing).
  new ResizeObserver(() => {
    if (session) renderer.resize();
  }).observe($('#us-stage'));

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
    name: 'Unscrewed',
    tagline: 'Move screws from hole to hole until every plate drops.',
    icon: screwsLogo,
    summary: () => {
      const started = Object.keys(progress.levels).length > 0;
      return { status: started ? `Level ${progress.current}` : 'Start playing', stars: totalStars() };
    },
    enter: () => show('home'),
    leave: stop,
    resetProgress: () => resetScrews(progress),
    modalLocked: () => winShown && session !== null,
  };
}
