import { icons, slingsLogo, starIcon } from '../../shared/icons';
import { LevelSource } from '../../shared/levelSource';
import { GameModule, Shell } from '../types';
import { isLandmark, slingsStars } from './core/difficulty';
import { buildSlingsLevel } from './core/levels';
import { STEP_HZ } from './core/physics';
import { PULL_MAX, PULL_MIN, SlingsSim, StepEvents } from './core/sim';
import { SlingsLevel } from './core/types';
import { loadSlings, recordSlingsClear, resetSlings, saveSlings, SlingsProgress } from './game/storage';
import { Aim, SlingsRenderer } from './render/renderer';

/** An aim this close to the hint counts as the hint, in aiming steps. */
const SNAP = 4;

export function createSlings(shell: Shell): GameModule {
  const progress: SlingsProgress = loadSlings();
  const { sfx, openModal, closeModal, modalOpen } = shell;
  const levels = new LevelSource<SlingsLevel>(
    buildSlingsLevel,
    () => new Worker(new URL('./game/levelWorker.ts', import.meta.url), { type: 'module' }),
  );

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'sl-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="sl-home">
    <div class="logo">${slingsLogo}</div>
    <h1>Chick Flick</h1>
    <p>The foxes took the eggs. Fling chicks at their forts and bring the roof down.</p>
    <button class="btn" id="sl-play"></button>
    <button class="btn secondary" id="sl-open-levels">Levels</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="sl-settings-home">Settings</button>
    <button class="btn secondary" id="sl-hub">All puzzles</button>
    <div class="total" id="sl-total"></div>
  </section>

  <section class="screen" id="sl-levels">
    <div class="levels-head">
      <button class="icon-btn" id="sl-levels-back" aria-label="Back">${icons.back}</button>
      <h2>Chick Flick</h2>
    </div>
    <div class="level-grid" id="sl-grid"></div>
  </section>

  <section class="screen" id="sl-game">
    <header class="topbar">
      <button class="icon-btn" id="sl-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b id="sl-title"></b><span id="sl-diff"></span></div>
      <button class="icon-btn" id="sl-restart" aria-label="Restart level">${icons.restart}</button>
      <button class="icon-btn" id="sl-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="sl-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <div class="stats" id="sl-stats"></div>
      <button class="icon-btn" id="sl-hint" aria-label="Hint">${icons.bulb}</button>
    </div>
    <p class="tip" id="sl-tip"></p>
    <div class="stage" id="sl-stage">
      <canvas id="sl-board"></canvas>
      <div class="loading" id="sl-loading" hidden>Building the fort…</div>
    </div>
  </section>`;

  const canvas = $<HTMLCanvasElement>('#sl-board');
  const renderer = new SlingsRenderer(canvas, shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
  });

  // ---------- Screens ----------
  type ScreenId = 'home' | 'levels' | 'game';
  function show(id: ScreenId) {
    shell.show(`sl-${id}`);
    if (id !== 'game') stop();
    if (id === 'home') renderHome();
    if (id === 'levels') renderLevels();
    if (id === 'game') requestAnimationFrame(() => renderer.resize());
  }

  const totalStars = () => Object.values(progress.levels).reduce((s, l) => s + l.stars, 0);

  function renderHome() {
    $('#sl-play').textContent = progress.current === 1 && !progress.levels[1] ? 'Play' : `Play level ${progress.current}`;
    const t = totalStars();
    $('#sl-total').innerHTML = t ? `${starIcon(true)} ${t} stars collected` : '';
  }

  function renderLevels() {
    const grid = $('#sl-grid');
    const tiles: string[] = [];
    for (let n = 1; n <= progress.unlocked + 1; n++) {
      if (n > progress.unlocked) {
        tiles.push(`<button class="tile locked" disabled aria-label="Level ${n}, locked">${icons.lock}</button>`);
        break;
      }
      const rec = progress.levels[n];
      const stars = rec ? [0, 1, 2].map((i) => starIcon(i < rec.stars)).join('') : '';
      const special = isLandmark(n);
      const cls = `tile${n === progress.current ? ' current' : ''}${special ? ' landmark' : ''}`;
      tiles.push(`<button class="${cls}" data-level="${n}" aria-label="Level ${n}${special ? ', landmark' : ''}"><b>${n}</b><span class="stars">${stars}</span></button>`);
    }
    grid.innerHTML = tiles.join('');
    grid.querySelector('.current')?.scrollIntoView({ block: 'center' });
  }

  $('#sl-grid').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
    if (t) startLevel(Number(t.dataset.level));
  });
  $('#sl-play').addEventListener('click', () => startLevel(progress.current));
  $('#sl-open-levels').addEventListener('click', () => show('levels'));
  $('#sl-levels-back').addEventListener('click', () => show('home'));
  $('#sl-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#sl-settings-home').addEventListener('click', shell.openSettings);
  $('#sl-settings').addEventListener('click', shell.openSettings);
  $('#sl-hub').addEventListener('click', shell.goHub);
  $('#sl-theme').addEventListener('click', shell.cycleTheme);

  // ---------- Game ----------
  let sim: SlingsSim | null = null;
  let level: SlingsLevel | null = null;
  let over = false;
  let hinted = false;
  let winShown = false;
  let loadToken = 0;
  let acc = 0;
  let last = 0;
  let raf = 0;
  let drag: { id: number; x: number; y: number } | null = null;

  /** Leave the level: nothing runs while another screen is showing. */
  function stop() {
    loadToken++;
    cancelAnimationFrame(raf);
    raf = 0;
    sim = null;
    level = null;
    drag = null;
    winShown = false;
    renderer.setSim(null);
  }

  async function startLevel(n: number) {
    closeModal();
    stop();
    show('game');
    const token = ++loadToken;
    renderer.draw();
    $('#sl-title').textContent = `Level ${n}`;
    $('#sl-diff').textContent = '';
    $('#sl-tip').textContent = '';
    $('#sl-stats').textContent = '';
    $('#sl-loading').hidden = false;
    const l = await levels.get(n);
    if (token !== loadToken) return;
    $('#sl-loading').hidden = true;
    hinted = false;
    begin(l);
    void levels.get(n + 1); // warm up the next one
    if (!progress.turnTold && window.innerWidth < 600 && window.innerHeight > window.innerWidth) {
      progress.turnTold = true;
      saveSlings(progress);
      shell.toast('Turn your phone sideways for a bigger view');
    }
  }

  /** Put the level back to its start. A used hint stays used, and stays in view. */
  function begin(l: SlingsLevel) {
    level = l;
    sim = new SlingsSim(l, l.chicks);
    renderer.setSim(sim);
    over = winShown = false;
    acc = 0;
    drag = null;
    const diffEl = $('#sl-diff');
    diffEl.textContent = l.name ? `${l.name} · ${l.difficulty}` : l.difficulty;
    diffEl.className = `diff-${l.difficulty.split(' ')[0]}`;
    diffEl.title = `A well-aimed first throw knocks out ${Math.round(l.ease * 100)}% of the foxes on average`;
    const shot = l.solution[0];
    if (hinted) renderer.hint = shot;
    $('#sl-tip').textContent = !hinted ? (l.tip ?? '') : shot.tap > 0 ? 'Pull back to the red ring, then tap when the chick reaches the second one.' : 'Pull back to the red ring and let go.';
    renderer.resize();
    updateHud();
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
  }

  function updateHud() {
    const s = sim;
    if (!s) return;
    $('#sl-stats').innerHTML = `Foxes <b>${s.foxesLeft}</b> · Chicks <b>${s.chicksLeft}</b>`;
    $<HTMLButtonElement>('#sl-hint').disabled = hinted || over;
  }

  let lastThud = 0;
  function handle(ev: StepEvents) {
    renderer.effects(ev);
    const now = performance.now();
    if (ev.blasts.length) {
      sfx.thud();
      sfx.whoosh(0.4);
      shell.vibrate([40, 30, 60]);
    }
    if (ev.powers.length) sfx.blip();
    if (ev.foxes.length) {
      sfx.pop(4 + level!.foxes.length - sim!.foxesLeft);
      shell.vibrate(25);
    }
    // A collapse has dozens of knocks, so space the sounds out.
    if ((ev.breaks.length || ev.hits.some((h) => h.power > 14)) && now - lastThud > 110) {
      lastThud = now;
      sfx.thud();
      if (ev.breaks.length) shell.vibrate(12);
    }
    if (ev.foxes.length || ev.turnOver) updateHud();
    if (!over && (sim!.phase === 'won' || sim!.phase === 'lost')) finish();
  }

  function finish() {
    over = true;
    updateHud();
    if (sim!.phase === 'won') showWin();
    else {
      sfx.thud();
      setTimeout(showLost, 500, sim);
    }
  }

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(now - last, 50);
    last = now;
    const s = sim;
    if (!s) return;
    // The fort goes on falling behind the card at the end.
    if (over || !modalOpen()) {
      acc += dt;
      const stepMs = 1000 / STEP_HZ;
      while (acc >= stepMs) {
        acc -= stepMs;
        handle(s.step());
        renderer.track();
      }
    }
    renderer.draw();
  }

  // ---------- Input ----------
  /** The pull for a drag that began at the press and is now here. Null when too short. */
  function aimFrom(e: PointerEvent): Aim | null {
    if (!drag) return null;
    const k = PULL_MAX / renderer.fullDrag;
    let px = Math.max(0, (drag.x - e.clientX) * k);
    let py = (e.clientY - drag.y) * k;
    const l = Math.sqrt(px * px + py * py);
    if (l < PULL_MIN) return null;
    if (l > PULL_MAX) {
      px *= PULL_MAX / l;
      py *= PULL_MAX / l;
    }
    const h = renderer.hint;
    if (h && Math.abs(px - h.px) <= SNAP && Math.abs(py - h.py) <= SNAP) return { px: h.px, py: h.py };
    return { px: Math.trunc(px), py: Math.trunc(py) };
  }

  canvas.addEventListener('pointerdown', (e) => {
    const s = sim;
    if (!s || over || modalOpen() || drag) return;
    sfx.unlock();
    if (s.ready) {
      const ev: StepEvents = { hits: [], breaks: [], foxes: [], blasts: [], powers: [], gone: [], turnOver: false };
      s.tap(ev);
      handle(ev);
      return;
    }
    // A press while things still fall is kept, ready to aim as soon as the next chick is up.
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id === e.pointerId) renderer.aim = aimFrom(e);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (drag?.id !== e.pointerId) return;
    const aim = aimFrom(e);
    drag = null;
    renderer.aim = null;
    if (!aim || !sim || over || modalOpen() || !sim.launch(aim.px, aim.py)) return;
    renderer.launched(aim);
    renderer.hint = null;
    sfx.whoosh();
    shell.vibrate(10);
    updateHud();
  });
  canvas.addEventListener('pointercancel', (e) => {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    renderer.aim = null;
  });

  $('#sl-restart').addEventListener('click', () => {
    if (!level) return;
    closeModal();
    begin(level);
  });

  $('#sl-hint').addEventListener('click', () => {
    if (!level || hinted || over) return;
    // The throw was worked out from the start, so the hint goes back there.
    hinted = true;
    begin(level);
  });

  function showLost(from: SlingsSim) {
    // The player may have restarted or left while the card was on its way.
    if (sim !== from || !level) return;
    const l = level;
    const n = from.foxesLeft;
    openModal(
      `<h2>Out of chicks</h2>
       <p>${n === 1 ? 'One fox is' : `${n} foxes are`} still standing.</p>
       <div class="actions">
         <button class="btn" data-action="retry">Try again</button>
         <button class="btn secondary" data-action="levels">Levels</button>
       </div>`,
      (action) => {
        closeModal();
        if (action === 'retry') begin(l);
        else show('levels');
      },
      false,
    );
  }

  function showWin() {
    const s = sim!;
    const l = level!;
    winShown = true;
    const par = l.solution.length;
    const earned = slingsStars(s.thrown, par);
    const stars = hinted ? Math.min(2, earned) : earned;
    const { newBest, prev } = recordSlingsClear(progress, l.number, stars, s.thrown);
    sfx.chime();
    renderer.confetti();
    shell.vibrate([20, 60, 20]);
    const count = (n: number) => `${n} chick${n === 1 ? '' : 's'}`;
    const note = stars === 3 ? '' : earned === 3 ? '<p>Clear it without the hint for three stars.</p>' : `<p>Use ${count(par)} for three stars.</p>`;
    const best = !prev ? '' : newBest ? '<span class="best">· New best!</span>' : `· Best ${prev.bestThrows}`;
    setTimeout(() => {
      if (sim !== s) return;
      openModal(
        `<h2>Level ${l.number} cleared</h2>
         <div class="big-stars">${[0, 1, 2].map((i) => starIcon(i < stars)).join('')}</div>
         <div class="result-line">${count(s.thrown)} thrown ${best}</div>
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
    }, 1300);
  }

  // Re-measure whenever the stage changes size (turning the phone, the tip reflowing).
  new ResizeObserver(() => {
    if (sim) renderer.resize();
  }).observe($('#sl-stage'));

  // Hook for automated browser tests.
  (window as unknown as { __slings: unknown }).__slings = {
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
    id: 'slings',
    name: 'Chick Flick',
    tagline: 'Fling chicks from a slingshot and bring down the foxes\' forts.',
    icon: slingsLogo,
    summary: () => {
      const started = Object.keys(progress.levels).length > 0;
      return { status: started ? `Level ${progress.current}` : 'Start playing', stars: totalStars() };
    },
    enter: () => show('home'),
    leave: stop,
    resetProgress: () => resetSlings(progress),
    modalLocked: () => winShown,
  };
}
