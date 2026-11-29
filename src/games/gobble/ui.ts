import { gobbleLogo, icons, pauseIcon } from '../../shared/icons';
import { attachSwipe, keyDir } from '../snake/input/swipe';
import { GameModule, Shell } from '../types';
import { Dir, Events, GobbleSim, ProwlerKind, START_LIVES } from './core/sim';
import { GobbleProgress, loadGobble, recordGame, resetGobble } from './game/storage';
import { GobbleRenderer } from './render/renderer';

type Phase = 'ready' | 'running' | 'paused' | 'over';

export const FIRST_TIP = 'Swipe to move one square. Tap to gobble the number you are on. Eat every number that fits the rule. Tap to start.';

const CAUGHT: Record<ProwlerKind, string> = {
  roamer: 'A Roamer got you!',
  tracker: 'A Tracker caught up with you!',
  sower: 'A Sower bumped into you!',
};

export function createGobble(shell: Shell): GameModule {
  const progress: GobbleProgress = loadGobble();
  const { sfx, openModal, closeModal, modalOpen } = shell;

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'ng-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="ng-home">
    <div class="logo">${gobbleLogo}</div>
    <h1>Number Gobble</h1>
    <p>Each board has a rule, like "Multiples of 4" or "Equals 12". Move around the grid and gobble every number that fits, and keep away from the Prowlers.</p>
    <button class="btn" id="ng-play">Play</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="ng-settings-home">Settings</button>
    <button class="btn secondary" id="ng-hub">All puzzles</button>
    <div class="total" id="ng-total"></div>
  </section>

  <section class="screen" id="ng-game">
    <header class="topbar">
      <button class="icon-btn" id="ng-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b>Gobble</b><span id="ng-sub"></span></div>
      <button class="icon-btn" id="ng-restart" aria-label="Start again">${icons.restart}</button>
      <button class="icon-btn" id="ng-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="ng-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <div class="stats" id="ng-stats"></div>
      <button class="icon-btn" id="ng-pause" aria-label="Pause">${pauseIcon}</button>
    </div>
    <div class="stage" id="ng-stage">
      <canvas id="ng-board"></canvas>
      <div class="snake-overlay" id="ng-overlay" hidden><span></span></div>
    </div>
  </section>`;

  const renderer = new GobbleRenderer($<HTMLCanvasElement>('#ng-board'), shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
    renderer.draw();
  });

  // ---------- Screens ----------
  function show(id: 'home' | 'game') {
    shell.show(`ng-${id}`);
    if (id === 'home') {
      stop();
      const p = progress;
      $('#ng-total').textContent = p.runs ? `Best score: ${p.best} · furthest board ${p.bestBoard} · most numbers ${p.bestEaten}` : '';
      $('#ng-play').textContent = p.runs ? 'Play again' : 'Play';
    } else requestAnimationFrame(() => renderer.resize());
  }
  $('#ng-play').addEventListener('click', start);
  $('#ng-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#ng-settings-home').addEventListener('click', shell.openSettings);
  $('#ng-settings').addEventListener('click', shell.openSettings);
  $('#ng-hub').addEventListener('click', shell.goHub);
  $('#ng-theme').addEventListener('click', shell.cycleTheme);
  $('#ng-restart').addEventListener('click', () => {
    closeModal();
    start();
  });

  // ---------- Game ----------
  let sim: GobbleSim | null = null;
  let phase: Phase = 'ready';
  let raf = 0;
  let last = 0;
  /** Board number shown in the overlay while the sim rests between boards. */
  let restingFor = 0;

  function start() {
    closeModal();
    show('game');
    sim = new GobbleSim((Math.random() * 2 ** 32) >>> 0);
    renderer.setSim(sim);
    phase = 'ready';
    restingFor = 0;
    setOverlay(progress.runs ? `Board 1: ${sim.spec.rule.text}. Tap to start` : FIRST_TIP);
    updateHud();
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  function setOverlay(text: string | null) {
    const o = $('#ng-overlay');
    o.hidden = !text;
    o.querySelector('span')!.textContent = text ?? '';
  }

  function updateHud() {
    const s = sim;
    if (!s) return;
    const hearts = '♥'.repeat(s.lives) + '♡'.repeat(Math.max(0, START_LIVES - s.lives));
    $('#ng-stats').innerHTML = `<b>${s.score}</b> · Board <b>${s.board}</b> · <span class="hop-lives" aria-label="${s.lives} lives">${hearts}</span> · Left <b>${s.remaining()}</b> · Best <b>${Math.max(progress.best, s.score)}</b>`;
    $('#ng-sub').textContent = `Board ${s.board}`;
    $<HTMLButtonElement>('#ng-pause').disabled = phase !== 'running';
  }

  function go() {
    if (!sim || phase === 'over' || modalOpen()) return;
    sfx.unlock();
    if (phase === 'ready' || phase === 'paused') {
      phase = 'running';
      last = performance.now();
      setOverlay(sim.rest > 0 ? `Board ${sim.board}: ${sim.spec.rule.text}` : null);
      updateHud();
    }
  }

  function pause() {
    if (phase !== 'running') return;
    phase = 'paused';
    setOverlay('Paused. Tap to carry on');
    updateHud();
  }
  $('#ng-pause').addEventListener('click', pause);

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(now - last, 100);
    last = now;
    const s = sim;
    if (!s) return;
    if (phase === 'running') {
      if (modalOpen() || document.visibilityState !== 'visible') pause();
      else {
        handle(s.step(dt));
        if (restingFor && s.rest === 0) {
          restingFor = 0;
          setOverlay(null);
        }
      }
    }
    renderer.draw();
  }

  /** Sounds, toasts and the end of the game after anything happens. */
  function handle(ev: Events) {
    const s = sim!;
    if (ev.ate) {
      sfx.chomp();
      shell.vibrate(10);
    }
    if (ev.missed) {
      sfx.thud();
      shell.vibrate([30, 40, 30]);
      shell.toast(ev.missed.why);
    }
    if (ev.caught) {
      sfx.thud();
      shell.vibrate([40, 40, 40]);
      if (!ev.over) shell.toast(CAUGHT[ev.caught]);
    }
    if (ev.spawned) sfx.blip();
    if (ev.boardClear) {
      sfx.chime();
      restingFor = s.board;
      setOverlay(`Board ${s.board}: ${s.spec.rule.text}`);
      if (ev.extraLife) shell.toast('Board cleared! Extra life');
    }
    if (ev.over) {
      phase = 'over';
      setTimeout(showOver, 900);
    }
    if (ev.ate || ev.missed || ev.caught || ev.boardClear || ev.sowed || ev.over) updateHud();
  }

  /** Run a move if the game is going; the first touch or key starts it instead. */
  function act(fn: (s: GobbleSim) => Events) {
    const s = sim;
    if (!s || phase === 'over' || modalOpen()) return;
    if (phase !== 'running') {
      go();
      return;
    }
    handle(fn(s));
    renderer.draw();
  }
  const move = (d: Dir) => act((s) => s.move(d));
  const eat = () => act((s) => s.eat());

  // ---------- Touch and keys ----------
  const stage = $('#ng-stage');
  attachSwipe(stage, (d) => move(d as Dir), eat, { once: true });

  document.addEventListener('keydown', (e) => {
    if (!sim || !$('#ng-game').classList.contains('active') || modalOpen()) return;
    const k = e.key;
    const d = keyDir(k);
    let used = true;
    if (d !== undefined) {
      if (!e.repeat) move(d as Dir);
    } else if (k === ' ' || k === 'Enter') {
      if (!e.repeat) eat();
    } else if (k === 'p' || k === 'P') pause();
    else used = false;
    if (used) e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') pause();
  });

  function showOver() {
    const s = sim;
    if (!s || !$('#ng-game').classList.contains('active')) return;
    const prev = recordGame(progress, s.score, s.board, s.eaten);
    const best = s.score > prev && s.score > 0;
    if (best) sfx.chime();
    openModal(
      `<h2>${best ? 'New best score!' : 'Game over'}</h2>
       <div class="result-line"><b>${s.score}</b> points · board ${s.board}</div>
       <p>${s.eaten} ${s.eaten === 1 ? 'number' : 'numbers'} gobbled, ${s.cleared} ${s.cleared === 1 ? 'board' : 'boards'} cleared. ${best ? (prev ? `Your old best was ${prev}.` : 'Your first game.') : `Your best is ${progress.best}.`}</p>
       <div class="actions">
         <button class="btn" data-action="again">Play again</button>
         <button class="btn small secondary" data-action="home">Home</button>
       </div>`,
      (action) => {
        if (action === 'again') start();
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
  (window as unknown as { __gobble: unknown }).__gobble = {
    get sim() {
      return sim;
    },
    get phase() {
      return phase;
    },
    progress,
  };

  return {
    id: 'gobble',
    name: 'Number Gobble',
    tagline: 'Gobble the numbers that fit the rule; dodge the Prowlers.',
    icon: gobbleLogo,
    summary: () => ({ status: progress.runs ? `Best ${progress.best} · board ${progress.bestBoard}` : 'Start playing', stars: 0 }),
    enter: () => show('home'),
    leave: () => {
      stop();
      sim = null;
      renderer.setSim(null);
    },
    resetProgress: () => resetGobble(progress),
    modalLocked: () => false,
  };
}
