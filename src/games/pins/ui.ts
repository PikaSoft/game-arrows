import { fmt } from '../../shared/format';
import { icons, pinsLogo, starIcon } from '../../shared/icons';
import { LevelSource } from '../../shared/levelSource';
import { GameModule, Shell } from '../types';
import { pinsStars } from './core/difficulty';
import { buildPinsLevel } from './core/levels';
import { PinsSim, STEP_HZ, StepEvents } from './core/sim';
import { PinsLevel } from './core/types';
import { loadPins, PinsProgress, recordPinsClear, resetPins } from './game/storage';
import { PinsRenderer } from './render/renderer';

export function createPins(shell: Shell): GameModule {
  const progress: PinsProgress = loadPins();
  const { sfx, openModal, closeModal, modalOpen } = shell;
  const levels = new LevelSource<PinsLevel>(
    buildPinsLevel,
    () => new Worker(new URL('./game/levelWorker.ts', import.meta.url), { type: 'module' }),
  );

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'pn-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="pn-home">
    <div class="logo">${pinsLogo}</div>
    <h1>Pin Drop</h1>
    <p>Pull the pins in the right order. Colour the grey balls, dodge the bombs and fill the cup.</p>
    <button class="btn" id="pn-play"></button>
    <button class="btn secondary" id="pn-open-levels">Levels</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="pn-settings-home">Settings</button>
    <button class="btn secondary" id="pn-hub">All puzzles</button>
    <div class="total" id="pn-total"></div>
  </section>

  <section class="screen" id="pn-levels">
    <div class="levels-head">
      <button class="icon-btn" id="pn-levels-back" aria-label="Back">${icons.back}</button>
      <h2>Pin Drop</h2>
    </div>
    <div class="level-grid" id="pn-grid"></div>
  </section>

  <section class="screen" id="pn-game">
    <header class="topbar">
      <button class="icon-btn" id="pn-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b id="pn-title"></b><span id="pn-diff"></span></div>
      <button class="icon-btn" id="pn-restart" aria-label="Restart level">${icons.restart}</button>
      <button class="icon-btn" id="pn-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="pn-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <div class="stats" id="pn-stats"></div>
      <div class="timer" id="pn-timer">0:00</div>
      <button class="btn small" id="pn-finish" hidden>Finish</button>
      <button class="icon-btn" id="pn-hint" aria-label="Hint">${icons.bulb}</button>
    </div>
    <p class="tip" id="pn-tip"></p>
    <div class="stage" id="pn-stage">
      <canvas id="pn-board"></canvas>
      <div class="loading" id="pn-loading" hidden>Filling the tank…</div>
    </div>
  </section>`;

  const canvas = $<HTMLCanvasElement>('#pn-board');
  const renderer = new PinsRenderer(canvas, shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
  });

  // ---------- Screens ----------
  type ScreenId = 'home' | 'levels' | 'game';
  function show(id: ScreenId) {
    shell.show(`pn-${id}`);
    if (id === 'home') renderHome();
    if (id === 'levels') renderLevels();
    if (id === 'game') requestAnimationFrame(() => renderer.resize());
  }

  const totalStars = () => Object.values(progress.levels).reduce((s, l) => s + l.stars, 0);

  function renderHome() {
    $('#pn-play').textContent = progress.current === 1 && !progress.levels[1] ? 'Play' : `Play level ${progress.current}`;
    const t = totalStars();
    $('#pn-total').innerHTML = t ? `${starIcon(true)} ${t} stars collected` : '';
  }

  function renderLevels() {
    const grid = $('#pn-grid');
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

  $('#pn-grid').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
    if (t) startLevel(Number(t.dataset.level));
  });
  $('#pn-play').addEventListener('click', () => startLevel(progress.current));
  $('#pn-open-levels').addEventListener('click', () => show('levels'));
  $('#pn-levels-back').addEventListener('click', () => show('home'));
  $('#pn-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#pn-settings-home').addEventListener('click', shell.openSettings);
  $('#pn-settings').addEventListener('click', shell.openSettings);
  $('#pn-hub').addEventListener('click', shell.goHub);
  $('#pn-theme').addEventListener('click', shell.cycleTheme);

  // ---------- Game ----------
  let sim: PinsSim | null = null;
  let level: PinsLevel | null = null;
  let over = false;
  let hinted = false;
  let winShown = false;
  let loadToken = 0;
  let elapsedMs = 0;
  let acc = 0;
  let last = performance.now();
  let raf = 0;

  async function startLevel(n: number) {
    closeModal();
    show('game');
    const token = ++loadToken;
    sim = null;
    level = null;
    renderer.setSim(null, null);
    $('#pn-title').textContent = `Level ${n}`;
    $('#pn-diff').textContent = '';
    $('#pn-tip').textContent = '';
    $('#pn-stats').textContent = '';
    $('#pn-finish').hidden = true;
    $('#pn-loading').hidden = false;
    const l = await levels.get(n);
    if (token !== loadToken) return;
    $('#pn-loading').hidden = true;
    begin(l, false);
    void levels.get(n + 1); // warm up the next one
  }

  /** Put the level back to its start. A used hint stays used. */
  function begin(l: PinsLevel, keepHint: boolean) {
    level = l;
    sim = new PinsSim(l, l.goal);
    // Already at rest: levels are saved after everything has settled.
    sim.settle();
    renderer.setSim(sim, l);
    over = winShown = false;
    if (!keepHint) hinted = false;
    elapsedMs = 0;
    acc = 0;
    const diffEl = $('#pn-diff');
    diffEl.textContent = l.difficulty;
    diffEl.className = `diff-${l.difficulty.split(' ')[0]}`;
    diffEl.title = `About ${Math.round(l.luck * 100)} in 100 random orders pass`;
    $('#pn-tip').textContent = l.tip ?? '';
    renderer.resize();
    updateHud();
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
  }

  const share = (n: number) => Math.floor((n / level!.total) * 100);

  function updateHud() {
    const s = sim;
    if (!s || !level) return;
    $('#pn-stats').innerHTML = `Saved <b>${share(s.saved)}%</b> · Goal <b>${Math.ceil((level.goal / level.total) * 100)}%</b>`;
    $('#pn-finish').hidden = over || !s.canStop || s.finished;
    $<HTMLButtonElement>('#pn-hint').disabled = hinted || over;
    updateTimer();
  }
  function updateTimer() {
    $('#pn-timer').textContent = fmt(elapsedMs);
  }

  function pull(i: number) {
    const s = sim;
    if (!s || over || modalOpen() || i < 0 || !s.pull(i)) return;
    sfx.unlock();
    sfx.whoosh();
    shell.vibrate(8);
    if (renderer.hint === i) renderer.hint = -1;
    updateHud();
  }

  let lastPop = 0;
  function handle(ev: StepEvents) {
    renderer.effects(ev);
    const now = performance.now();
    if (ev.blasts.length) {
      sfx.thud();
      shell.vibrate([40, 30, 60]);
    }
    if (ev.bursts.length) {
      sfx.pop(4);
      shell.vibrate(15);
    }
    // Balls land in the cup many at a time, so space the sounds out.
    if (ev.saved.length && now - lastPop > 70) {
      lastPop = now;
      sfx.pop(Math.floor((sim!.saved / level!.total) * 8));
    }
    if (ev.saved.length || ev.settled || ev.destroyed.length) updateHud();
    if (sim!.finished) finish();
  }

  /** The level is over: either everything is done, or the player chose to stop. */
  function finish() {
    const s = sim;
    if (!s || !level || over) return;
    over = true;
    updateHud();
    if (s.failed || s.saved < level.goal) {
      sfx.thud();
      shell.vibrate([30, 40, 30]);
      setTimeout(showLost, 650, s);
    } else showWin();
  }
  $('#pn-finish').addEventListener('click', () => {
    if (sim?.canStop) finish();
  });

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(now - last, 50);
    last = now;
    const s = sim;
    if (!s) return;
    if (!over && !modalOpen()) {
      elapsedMs += dt;
      acc += dt;
      const stepMs = 1000 / STEP_HZ;
      while (acc >= stepMs) {
        acc -= stepMs;
        if (!s.asleep && !over) handle(s.step());
      }
      updateTimer();
    }
    renderer.draw();
  }

  // ---------- Input ----------
  // A press picks the nearest pin; letting go pulls it, whether or not the finger moved
  // (so both a tap and a tug on the ring work). Sliding back over another pin cancels.
  let press: { id: number; pin: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!sim || over || modalOpen() || press) return;
    sfx.unlock();
    const pin = renderer.pinAt(e.clientX, e.clientY);
    if (pin < 0) return;
    press = { id: e.pointerId, pin };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    press = null;
    const now = renderer.pinAt(e.clientX, e.clientY);
    if (now < 0 || now === p.pin) pull(p.pin);
  });
  canvas.addEventListener('pointercancel', () => {
    press = null;
  });

  function restartLevel() {
    if (!level) return;
    closeModal();
    begin(level, true);
  }
  $('#pn-restart').addEventListener('click', restartLevel);

  $('#pn-hint').addEventListener('click', () => {
    if (!level || hinted || over) return;
    // The order was worked out from the start, so the hint goes back there.
    if (sim!.pulled.some(Boolean)) begin(level, true);
    hinted = true;
    renderer.hint = level.solution[0];
    shell.toast('Pull the glowing pin first');
    updateHud();
  });

  const LOST = {
    grey: ['A grey ball got in', 'Every ball needs some colour before it reaches the cup.'],
    bomb: ['A bomb got in', 'Set bombs off inside the tank, away from the balls.'],
    lost: ['Not enough balls', 'Too few balls are left to reach the goal.'],
  };

  function showLost(from: PinsSim) {
    // The player may have restarted or left while the card was on its way.
    if (sim !== from || !level) return;
    const l = level;
    const [title, text] = LOST[from.failed ?? 'lost'];
    openModal(
      `<h2>${title}</h2>
       <p>${text}</p>
       <div class="actions">
         <button class="btn" data-action="retry">Try again</button>
         <button class="btn secondary" data-action="levels">Levels</button>
       </div>`,
      (action) => {
        closeModal();
        if (action === 'retry') begin(l, true);
        else show('levels');
      },
      false,
    );
  }

  function showWin() {
    const s = sim;
    if (!s || !level || winShown) return;
    winShown = true;
    const l = level;
    const earned = pinsStars(s.saved, l.best);
    const stars = hinted ? Math.min(2, earned) : earned;
    const saved = share(s.saved);
    const { newBestSaved, newBestTime, prev } = recordPinsClear(progress, l.number, stars, saved, elapsedMs);
    sfx.chime();
    renderer.confetti();
    shell.vibrate([20, 60, 20]);
    const note = stars === 3 ? '' : earned === 3 ? '<p>Clear it without the hint for three stars.</p>' : '<p>Save more of the balls for three stars.</p>';
    const best = !prev ? '' : newBestSaved ? '<span class="best">· Most saved yet!</span>' : newBestTime ? '<span class="best">· New best time!</span>' : `· Best ${prev.bestSaved}%`;
    setTimeout(() => {
      if (sim !== s) return;
      openModal(
        `<h2>Level ${l.number} cleared</h2>
         <div class="big-stars">${[0, 1, 2].map((i) => starIcon(i < stars)).join('')}</div>
         <div class="result-line">${saved}% saved · ${fmt(elapsedMs)} ${best}</div>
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
    if (sim) renderer.resize();
  }).observe($('#pn-stage'));

  // Hook for automated browser tests.
  (window as unknown as { __pins: unknown }).__pins = {
    get sim() {
      return sim;
    },
    get level() {
      return level;
    },
    renderer,
    progress,
  };

  return {
    id: 'pins',
    name: 'Pin Drop',
    tagline: 'Pull pins to drop the balls into the cup. Mind the bombs.',
    icon: pinsLogo,
    summary: () => {
      const started = Object.keys(progress.levels).length > 0;
      return { status: started ? `Level ${progress.current}` : 'Start playing', stars: totalStars() };
    },
    enter: () => show('home'),
    leave: () => {
      loadToken++;
      cancelAnimationFrame(raf);
      raf = 0;
      sim = null;
      level = null;
      press = null;
      renderer.setSim(null, null);
    },
    resetProgress: () => resetPins(progress),
    modalLocked: () => winShown,
  };
}
