import { bubblesLogo, icons, starIcon } from '../../shared/icons';
import { LevelSource } from '../../shared/levelSource';
import { GameModule, Shell } from '../types';
import { aimAt, trace } from './core/aim';
import { bestShot } from './core/bot';
import { BubblesGame, HINTS } from './core/game';
import { buildBubblesLevel } from './core/levels';
import { BOMB, BubblesLevel, DUCK, EMPTY } from './core/types';
import { BubblesProgress, loadBubbles, recordBubblesClear, recordBubblesEndless, resetBubbles, saveBubbles } from './game/storage';
import { SteadyPoint } from './game/steady';
import { BubblesRenderer } from './render/renderer';

const num = (n: number) => n.toLocaleString('en-CA');
const many = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`;

export function createBubbles(shell: Shell): GameModule {
  const progress: BubblesProgress = loadBubbles();
  const { sfx, openModal, closeModal, modalOpen } = shell;
  const levels = new LevelSource<BubblesLevel>(
    buildBubblesLevel,
    () => new Worker(new URL('./game/levelWorker.ts', import.meta.url), { type: 'module' }),
  );

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'bu-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="bu-home">
    <div class="logo">${bubblesLogo}</div>
    <h1>Bubble Pop</h1>
    <p>Shoot bubbles to match three or more of a colour. Anything left hanging drops off.</p>
    <button class="btn" id="bu-play"></button>
    <button class="btn" id="bu-endless"></button>
    <button class="btn secondary" id="bu-open-levels">Levels</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="bu-settings-home">Settings</button>
    <button class="btn secondary" id="bu-hub">All puzzles</button>
    <div class="total" id="bu-total"></div>
  </section>

  <section class="screen" id="bu-levels">
    <div class="levels-head">
      <button class="icon-btn" id="bu-levels-back" aria-label="Back">${icons.back}</button>
      <h2>Bubble Pop</h2>
    </div>
    <div class="level-grid" id="bu-grid"></div>
  </section>

  <section class="screen" id="bu-game">
    <header class="topbar">
      <button class="icon-btn" id="bu-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b id="bu-title"></b><span id="bu-diff"></span></div>
      <button class="icon-btn" id="bu-restart" aria-label="Restart">${icons.restart}</button>
      <button class="icon-btn" id="bu-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="bu-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <div class="ss-moves" id="bu-moves"></div>
      <div class="stats ss-goals" id="bu-goals"></div>
      <button class="icon-btn" id="bu-hint" aria-label="Hint">${icons.bulb}<span class="badge" id="bu-hint-count"></span></button>
    </div>
    <p class="tip" id="bu-tip"></p>
    <div class="stage" id="bu-stage">
      <canvas id="bu-board"></canvas>
      <div class="loading" id="bu-loading" hidden>Blowing bubbles…</div>
    </div>
  </section>`;

  const canvas = $<HTMLCanvasElement>('#bu-board');
  const renderer = new BubblesRenderer(canvas, shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
    renderer.invalidate();
  });

  // ---------- Screens ----------
  type ScreenId = 'home' | 'levels' | 'game';
  function show(id: ScreenId) {
    shell.show(`bu-${id}`);
    if (id === 'home') renderHome();
    if (id === 'levels') renderLevels();
    if (id === 'game') requestAnimationFrame(() => renderer.resize());
    else quit();
  }

  const totalStars = () => Object.values(progress.levels).reduce((s, l) => s + l.stars, 0);

  function renderHome() {
    $('#bu-play').textContent = progress.current === 1 && !progress.levels[1] ? 'Play' : `Play level ${progress.current}`;
    $('#bu-endless').textContent = progress.endless ? `Continue endless · ${num(progress.endless.score)}` : 'Endless';
    const t = totalStars();
    $('#bu-total').innerHTML = [t ? `${starIcon(true)} ${t} stars collected` : '', progress.best ? `Best endless score: ${num(progress.best)}` : ''].filter(Boolean).join('<br>');
  }

  function renderLevels() {
    const grid = $('#bu-grid');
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

  $('#bu-grid').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
    if (t) startLevel(Number(t.dataset.level));
  });
  $('#bu-play').addEventListener('click', () => startLevel(progress.current));
  $('#bu-endless').addEventListener('click', () => startEndless(false));
  $('#bu-open-levels').addEventListener('click', () => show('levels'));
  $('#bu-levels-back').addEventListener('click', () => show('home'));
  $('#bu-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#bu-settings-home').addEventListener('click', shell.openSettings);
  $('#bu-settings').addEventListener('click', shell.openSettings);
  $('#bu-hub').addEventListener('click', shell.goHub);
  $('#bu-theme').addEventListener('click', shell.cycleTheme);

  // ---------- Game ----------
  let game: BubblesGame | null = null;
  let loadToken = 0;
  let endTimer = 0;
  /** True while the result card is up, so Escape can't close it on to a finished board. */
  let ended = false;
  /** Pops still to be heard. */
  let sfxTimers: number[] = [];
  /** The best score before this endless game started, to tell whether it was beaten. */
  let bestBefore = 0;

  /** Leave the board: nothing left running, and a level still loading is ignored when it arrives. */
  function quit() {
    loadToken++;
    clearTimeout(endTimer);
    sfxTimers.forEach(clearTimeout);
    sfxTimers = [];
    game = null;
    ended = false;
    pointer = null;
    renderer.setBoard(null);
    renderer.stop();
  }

  async function startLevel(n: number) {
    closeModal();
    quit();
    show('game');
    const token = loadToken;
    $('#bu-title').textContent = `Level ${n}`;
    for (const id of ['diff', 'tip', 'moves', 'goals']) $(`#bu-${id}`).textContent = '';
    $('#bu-loading').hidden = false;
    const l = await levels.get(n);
    if (token !== loadToken) return;
    begin(BubblesGame.level(l));
    void levels.get(n + 1); // warm up the next one
  }

  function startEndless(fresh: boolean) {
    closeModal();
    quit();
    show('game');
    bestBefore = progress.best;
    begin(BubblesGame.endless(Math.floor(Math.random() * 1e9), fresh ? null : progress.endless));
    if (fresh) {
      progress.endless = null;
      saveBubbles(progress);
    }
  }

  function begin(g: BubblesGame) {
    game = g;
    const l = g.level;
    $('#bu-loading').hidden = true;
    $('#bu-title').textContent = l ? `Level ${l.number}` : 'Endless';
    const diffEl = $('#bu-diff');
    diffEl.textContent = l ? l.difficulty : '';
    diffEl.className = l ? `diff-${l.difficulty.split(' ')[0]}` : '';
    diffEl.title = l?.score !== undefined ? `A simple player misses the goal ${l.score}% of the time` : '';
    $('#bu-tip').textContent = l?.tip ?? '';
    renderer.setBoard(g.board);
    renderer.resize();
    updateHud();
    updateLauncher();
  }

  const duck = BubblesRenderer.picture(DUCK);
  function updateHud() {
    const g = game;
    if (!g) return;
    const l = g.level;
    const count = l ? g.shotsLeft : g.shots;
    $('#bu-moves').innerHTML = `<b>${count}</b> ${l ? (count === 1 ? 'bubble' : 'bubbles') : count === 1 ? 'shot' : 'shots'}`;
    const chip = (body: string, label: string, done = false) => `<span class="ss-goal${done ? ' done' : ''}" title="${label}">${body}</span>`;
    let goals: string;
    if (!l) goals = chip(`<b>${num(g.score)}</b>`, 'Score') + chip(`Best ${num(Math.max(bestBefore, g.score))}`, 'Best score');
    else if (l.goal === 'score') goals = chip(`<b>${num(g.score)}</b> / ${num(l.target)}`, 'Score', g.won);
    else if (l.goal === 'ducks') goals = chip(`<img src="${duck}" alt="Ducklings to free"><b>${g.left || '✓'}</b>`, `${many(g.left, 'duckling')} to free`, g.won);
    else goals = chip(`Clear <b>${g.left || '✓'}</b>`, `${many(g.left, 'bubble')} to clear`, g.won);
    $('#bu-goals').innerHTML = goals;
    $('#bu-hint-count').textContent = String(g.hints);
    $<HTMLButtonElement>('#bu-hint').disabled = !g.hints || g.over;
  }

  function updateLauncher() {
    const g = game;
    if (!g) return;
    renderer.current = g.shotsLeft > 0 ? g.current : EMPTY;
    renderer.next = g.shotsLeft > 1 ? g.next : EMPTY;
    renderer.invalidate();
  }

  function clearGuide() {
    renderer.guide = null;
    renderer.hinting = false;
    renderer.invalidate();
  }

  function swap() {
    const g = game;
    if (!g || renderer.busy || !g.swap()) return;
    clearGuide();
    sfx.blip();
    updateLauncher();
  }

  function shoot(aim: number) {
    const g = game;
    if (!g || g.over || renderer.busy) return;
    const colours = g.colours.length;
    const r = g.shoot(aim)!;
    // Saved now, not when the animation ends, so closing the app part way loses nothing.
    if (!g.level) recordBubblesEndless(progress, g.over ? null : g.save(), g.score);
    sfx.whoosh(0.1);
    updateLauncher();
    renderer.play(
      r,
      g.board,
      () => {
        if (r.ball === BOMB) sfx.thud();
        sfxTimers = [];
        const n = Math.min(8, r.popped.length + r.dropped.length);
        if (n) for (let k = 0; k < n; k++) sfxTimers.push(window.setTimeout(() => sfx.pop(k), k * 45));
        else if (r.ball !== BOMB) sfx.pop(0);
        shell.vibrate(r.dropped.length > 4 || r.ball === BOMB ? 20 : 8);
        updateHud();
      },
      () => {
        if (!g.level && g.colours.length > colours) shell.toast('A new colour joins in');
        if (g.over) endTimer = window.setTimeout(showEnd, g.won ? 800 : 500);
      },
    );
  }

  // Drag to aim and let go to shoot. A tap on the launcher swaps the two bubbles.
  let pointer: { id: number; aim: number | null; tap: boolean; steady: SteadyPoint | null } | null = null;
  function toField(x: number, y: number): [number, number] {
    const r = canvas.getBoundingClientRect();
    return renderer.toField(x - r.left, y - r.top);
  }
  /** Aim at the pointer. Fingers are steadied; a mouse is steady already. */
  function aimWith(e: PointerEvent) {
    const g = game;
    if (!g || !pointer) return;
    let at: [number, number] = [e.clientX, e.clientY];
    if (pointer.steady) at = pointer.steady.move(...at, e.timeStamp);
    else if (e.pointerType !== 'mouse') pointer.steady = new SteadyPoint(...at, e.timeStamp);
    const aim = aimAt(...toField(...at));
    pointer.aim = aim;
    renderer.hinting = false;
    renderer.guide = aim === null ? null : trace(g.board, aim);
    renderer.invalidate();
  }
  canvas.addEventListener('pointerdown', (e) => {
    sfx.unlock();
    const g = game;
    if (!g || g.over || renderer.busy || modalOpen() || pointer || e.button) return;
    canvas.setPointerCapture(e.pointerId);
    pointer = { id: e.pointerId, aim: null, tap: renderer.onLauncher(...toField(e.clientX, e.clientY)), steady: null };
    if (!pointer.tap) aimWith(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointer || e.pointerId !== pointer.id) return;
    // Dragging off the launcher starts aiming.
    if (pointer.tap && renderer.onLauncher(...toField(e.clientX, e.clientY))) return;
    pointer.tap = false;
    aimWith(e);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!pointer || e.pointerId !== pointer.id) return;
    const { tap, steady } = pointer;
    const aim = steady ? aimAt(...toField(...steady.release(e.timeStamp))) : pointer.aim;
    pointer = null;
    if (tap) swap();
    else if (aim === null || modalOpen()) clearGuide();
    else shoot(aim);
  });
  canvas.addEventListener('pointercancel', (e) => {
    if (pointer?.id !== e.pointerId) return;
    pointer = null;
    clearGuide();
  });

  $('#bu-hint').addEventListener('click', () => {
    const g = game;
    if (!g || g.over || !g.hints || renderer.busy || renderer.hinting) return;
    const s = bestShot(g);
    g.hints--;
    if (s.swap) g.swap();
    updateLauncher();
    renderer.guide = trace(g.board, s.aim);
    renderer.hinting = true;
    renderer.invalidate();
    sfx.blip();
    updateHud();
  });

  function restart() {
    const g = game;
    if (!g) return;
    if (g.level) {
      closeModal();
      quit();
      begin(BubblesGame.level(g.level));
    } else if (g.shots && !g.over) {
      openModal(
        `<h2>Start again?</h2><p>This endless game will be lost. Your best score is kept.</p>
         <div class="actions"><button class="btn" data-action="new">New game</button><button class="btn small secondary" data-action="close">Keep playing</button></div>`,
        (action) => (action === 'new' ? startEndless(true) : closeModal()),
      );
    } else startEndless(true);
  }
  $('#bu-restart').addEventListener('click', restart);

  function showEnd() {
    const g = game;
    if (!g || ended || !g.over) return;
    ended = true;
    const l = g.level;
    let html: string;
    if (!l) {
      const best = g.score > bestBefore;
      if (best) renderer.celebrate();
      sfx.chime();
      html = `<h2>Over the line</h2>
        <div class="result-line"><b>${num(g.score)}</b> points in ${many(g.shots, 'shot')} ${best ? '<span class="best">· New best!</span>' : `· Best ${num(progress.best)}`}</div>
        <div class="actions"><button class="btn" data-action="again">Play again</button><button class="btn small secondary" data-action="home">Done</button></div>`;
    } else if (g.won) {
      const stars = g.stars();
      const { newBest, prev } = recordBubblesClear(progress, l.number, stars, g.shots);
      renderer.celebrate();
      sfx.chime();
      shell.vibrate([20, 60, 20]);
      const note = stars < 3 ? `<p>${g.hints < HINTS ? 'Each hint costs a star. ' : ''}Finish in ${many(l.par, 'shot')} or fewer for three stars.</p>` : '';
      html = `<h2>Level ${l.number} cleared</h2>
        <div class="big-stars">${[0, 1, 2].map((i) => starIcon(i < stars)).join('')}</div>
        <div class="result-line">${many(g.shots, 'shot')} (par ${l.par}) ${newBest ? (prev ? '<span class="best">· New best!</span>' : '') : `· Best ${prev!.bestShots}`}</div>
        ${note}
        <div class="actions"><button class="btn" data-action="next">Next level</button>
          <div class="row"><button class="btn small secondary" data-action="again">Replay</button><button class="btn small secondary" data-action="levels">Levels</button></div></div>`;
    } else {
      sfx.thud();
      const todo = l.goal === 'score' ? many(g.left, 'point') : many(g.left, l.goal === 'ducks' ? 'duckling' : 'bubble');
      html = `<h2>${g.board.crossed ? 'Over the line' : 'Out of bubbles'}</h2>
        <p>Still to go: ${todo}.</p>
        <div class="actions"><button class="btn" data-action="again">Try again</button><button class="btn small secondary" data-action="levels">Levels</button></div>`;
    }
    openModal(
      html,
      (action) => {
        if (action === 'next') startLevel(l!.number + 1);
        else if (action === 'again') restart();
        else {
          closeModal();
          show(action === 'levels' ? 'levels' : 'home');
        }
      },
      false,
    );
  }

  new ResizeObserver(() => {
    if (game) renderer.resize();
  }).observe($('#bu-stage'));

  // Hook for automated browser tests.
  (window as unknown as { __bubbles: unknown }).__bubbles = {
    get game() {
      return game;
    },
    renderer,
    progress,
    bestShot,
  };

  return {
    id: 'bubbles',
    name: 'Bubble Pop',
    tagline: 'Shoot bubbles to match three or more.',
    icon: bubblesLogo,
    summary: () => {
      const started = Object.keys(progress.levels).length > 0;
      const parts = [started ? `Level ${progress.current}` : '', progress.best ? `Best ${num(progress.best)}` : ''].filter(Boolean);
      return { status: parts.join(' · ') || 'Start playing', stars: totalStars() };
    },
    enter: () => show('home'),
    leave: quit,
    resetProgress: () => resetBubbles(progress),
    modalLocked: () => ended,
  };
}
