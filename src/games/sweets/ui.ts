import { icons, starIcon, sweetsLogo } from '../../shared/icons';
import { LevelSource } from '../../shared/levelSource';
import { GameModule, Shell } from '../types';
import { bestSwap } from './core/bot';
import { ENDLESS_JOINS, SweetsGame } from './core/game';
import { buildSweetsLevel } from './core/levels';
import { Goals, Step, SweetsLevel } from './core/types';
import { loadSweets, recordEndless, recordSweetsClear, resetSweets, saveSweets, SweetsProgress } from './game/storage';
import { CANDY_NAMES } from './render/candies';
import { SweetsRenderer } from './render/renderer';

const num = (n: number) => n.toLocaleString('en-CA');

export function createSweets(shell: Shell): GameModule {
  const progress: SweetsProgress = loadSweets();
  const { sfx, openModal, closeModal, modalOpen } = shell;
  const levels = new LevelSource<SweetsLevel>(
    buildSweetsLevel,
    () => new Worker(new URL('./game/levelWorker.ts', import.meta.url), { type: 'module' }),
  );

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'ss-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="ss-home">
    <div class="logo">${sweetsLogo}</div>
    <h1>Sweet Swap</h1>
    <p>Swap neighbouring candies to line up three or more. Longer lines make candies with powers.</p>
    <button class="btn" id="ss-play"></button>
    <button class="btn" id="ss-endless"></button>
    <button class="btn secondary" id="ss-open-levels">Levels</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="ss-settings-home">Settings</button>
    <button class="btn secondary" id="ss-hub">All puzzles</button>
    <div class="total" id="ss-total"></div>
  </section>

  <section class="screen" id="ss-levels">
    <div class="levels-head">
      <button class="icon-btn" id="ss-levels-back" aria-label="Back">${icons.back}</button>
      <h2>Sweet Swap</h2>
    </div>
    <div class="level-grid" id="ss-grid"></div>
  </section>

  <section class="screen" id="ss-game">
    <header class="topbar">
      <button class="icon-btn" id="ss-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b id="ss-title"></b><span id="ss-diff"></span></div>
      <button class="icon-btn" id="ss-restart" aria-label="Restart">${icons.restart}</button>
      <button class="icon-btn" id="ss-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="ss-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <div class="ss-moves" id="ss-moves"></div>
      <div class="stats ss-goals" id="ss-goals"></div>
      <button class="icon-btn" id="ss-hint" aria-label="Hint">${icons.bulb}<span class="badge" id="ss-hint-count"></span></button>
    </div>
    <p class="tip" id="ss-tip"></p>
    <div class="stage" id="ss-stage">
      <canvas id="ss-board"></canvas>
      <div class="loading" id="ss-loading" hidden>Unwrapping the candies…</div>
    </div>
  </section>`;

  const canvas = $<HTMLCanvasElement>('#ss-board');
  const renderer = new SweetsRenderer(canvas, shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
    renderer.invalidate();
  });

  // ---------- Screens ----------
  type ScreenId = 'home' | 'levels' | 'game';
  function show(id: ScreenId) {
    shell.show(`ss-${id}`);
    if (id === 'home') renderHome();
    if (id === 'levels') renderLevels();
    if (id === 'game') requestAnimationFrame(() => renderer.resize());
    else quit();
  }

  const totalStars = () => Object.values(progress.levels).reduce((s, l) => s + l.stars, 0);

  function renderHome() {
    $('#ss-play').textContent = progress.current === 1 && !progress.levels[1] ? 'Play' : `Play level ${progress.current}`;
    $('#ss-endless').textContent = progress.endless ? `Continue endless · ${num(progress.endless.score)}` : 'Endless';
    const t = totalStars();
    $('#ss-total').innerHTML = [t ? `${starIcon(true)} ${t} stars collected` : '', progress.best ? `Best endless score: ${num(progress.best)}` : ''].filter(Boolean).join('<br>');
  }

  function renderLevels() {
    const grid = $('#ss-grid');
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

  $('#ss-grid').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
    if (t) startLevel(Number(t.dataset.level));
  });
  $('#ss-play').addEventListener('click', () => startLevel(progress.current));
  $('#ss-endless').addEventListener('click', () => startEndless(false));
  $('#ss-open-levels').addEventListener('click', () => show('levels'));
  $('#ss-levels-back').addEventListener('click', () => show('home'));
  $('#ss-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#ss-settings-home').addEventListener('click', shell.openSettings);
  $('#ss-settings').addEventListener('click', shell.openSettings);
  $('#ss-hub').addEventListener('click', shell.goHub);
  $('#ss-theme').addEventListener('click', shell.cycleTheme);

  // ---------- Game ----------
  let game: SweetsGame | null = null;
  let loadToken = 0;
  let endTimer = 0;
  /** True while the result card is up, so Escape can't close it on to a finished board. */
  let ended = false;
  /** The best score before this endless game started, to tell whether it was beaten. */
  let bestBefore = 0;

  /** Leave the board: nothing left running, and a level still loading is ignored when it arrives. */
  function quit() {
    loadToken++;
    clearTimeout(endTimer);
    game = null;
    ended = false;
    pointer = null;
    renderer.setBoard(null, null);
    renderer.stop();
  }

  async function startLevel(n: number) {
    closeModal();
    quit();
    show('game');
    const token = loadToken;
    $('#ss-title').textContent = `Level ${n}`;
    for (const id of ['diff', 'tip', 'moves', 'goals']) $(`#ss-${id}`).textContent = '';
    $('#ss-loading').hidden = false;
    const l = await levels.get(n);
    if (token !== loadToken) return;
    begin(SweetsGame.level(l));
    void levels.get(n + 1); // warm up the next one
  }

  function startEndless(fresh: boolean) {
    closeModal();
    quit();
    show('game');
    bestBefore = progress.best;
    const g = SweetsGame.endless(Math.floor(Math.random() * 1e9), fresh ? null : progress.endless);
    begin(g);
    if (fresh) {
      progress.endless = null;
      saveSweets(progress);
    }
  }

  function begin(g: SweetsGame) {
    game = g;
    const l = g.level;
    $('#ss-loading').hidden = true;
    $('#ss-title').textContent = l ? `Level ${l.number}` : 'Endless';
    const diffEl = $('#ss-diff');
    diffEl.textContent = l ? l.difficulty : '';
    diffEl.className = l ? `diff-${l.difficulty.split(' ')[0]}` : '';
    diffEl.title = l?.score !== undefined ? `A simple player runs out of moves ${l.score}% of the time` : '';
    $('#ss-tip').textContent = l?.tip ?? '';
    $('#ss-hint').hidden = false;
    const b = g.board;
    renderer.setBoard(b, { cells: b.cells.slice(), jelly: b.jelly.slice(), frost: b.frost.slice() });
    renderer.resize();
    shown = null;
    updateHud();
    if (g.over) showEnd();
  }

  const pictures = new Map<number, string>();
  function picture(c: number): string {
    if (!pictures.has(c)) pictures.set(c, SweetsRenderer.picture(c));
    return pictures.get(c)!;
  }

  /** Score as shown: it climbs with the animation, step by step. */
  let shown: number | null = null;
  function updateHud() {
    const g = game;
    if (!g) return;
    const goals: Goals = g.goals;
    const left = g.left;
    const score = shown ?? g.score;
    $('#ss-moves').innerHTML = g.level ? `<b>${g.movesLeft}</b> ${g.movesLeft === 1 ? 'move' : 'moves'}` : `<b>${g.moves}</b> ${g.moves === 1 ? 'move' : 'moves'}`;
    const chip = (body: string, done: boolean, label: string) => `<span class="ss-goal${done ? ' done' : ''}" title="${label}">${body}</span>`;
    const parts: string[] = [];
    if (!g.level) parts.push(chip(`<b>${num(score)}</b>`, false, 'Score'), chip(`Best ${num(Math.max(bestBefore, score))}`, false, 'Best score'));
    if (goals.score) parts.push(chip(`<b>${num(score)}</b> / ${num(goals.score)}`, score >= goals.score, 'Score'));
    // The counts below are the final ones for the move, so they wait for the animation to end.
    const now = shown === null ? left : heldLeft ?? left;
    now.collect.forEach((k) => parts.push(chip(`<img src="${picture(k.c)}" alt="${CANDY_NAMES[k.c]}"><b>${k.n || '✓'}</b>`, !k.n, `${k.n} ${CANDY_NAMES[k.c]} to collect`)));
    if (goals.jelly) parts.push(chip(`<i class="ss-jelly"></i><b>${now.jelly || '✓'}</b>`, !now.jelly, `${now.jelly} coats of jelly left`));
    if (goals.frost) parts.push(chip(`<i class="ss-frost"></i><b>${now.frost || '✓'}</b>`, !now.frost, `${now.frost} layers of frosting left`));
    $('#ss-goals').innerHTML = parts.join('');
    $('#ss-hint-count').textContent = String(g.hints);
    $<HTMLButtonElement>('#ss-hint').disabled = !g.hints || g.over;
  }

  let heldLeft: SweetsGame['left'] | null = null;

  function trySwap(a: number, b: number) {
    const g = game;
    if (!g || g.over || renderer.busy || !g.board.cells[a] || !g.board.cells[b]) return;
    renderer.picked = -1;
    const before = g.score;
    const colours = g.colours.length;
    heldLeft = g.left;
    const steps = g.swap(a, b);
    if (!steps) {
      sfx.thud();
      shell.vibrate(8);
      renderer.playBad(a, b);
      return;
    }
    renderer.hint = null;
    // Saved now, not when the animation ends, so closing the app part way loses nothing.
    if (!g.level) recordEndless(progress, g.over ? null : g.save(), g.score);
    shown = before;
    sfx.whoosh(0.1);
    renderer.play(steps, stepped, () => {
      shown = null;
      updateHud();
      if (!g.level && g.colours.length > colours) shell.toast('A new colour joins in');
      if (g.over) endTimer = window.setTimeout(showEnd, 350);
    });
    updateHud();
  }

  function stepped(s: Step) {
    if (s.kind === 'clear') {
      shown = (shown ?? 0) + s.points;
      sfx.pop(s.chain + 1);
      if (s.blasts.length) sfx.whoosh();
      shell.vibrate(s.blasts.length ? 18 : 8);
      updateHud();
    } else if (s.kind === 'shuffle') {
      shell.toast('No swaps left, so the candies were shuffled');
      sfx.whoosh();
    }
  }

  // Drag a candy towards a neighbour, or tap one and then the other.
  let pointer: { id: number; cell: number; x: number; y: number } | null = null;
  const at = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.addEventListener('pointerdown', (e) => {
    sfx.unlock();
    const g = game;
    if (!g || g.over || renderer.busy || modalOpen() || pointer) return;
    const [x, y] = at(e);
    const cell = renderer.cellAt(x, y);
    if (cell < 0 || !g.board.cells[cell]) {
      renderer.picked = -1;
      renderer.invalidate();
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    pointer = { id: e.pointerId, cell, x, y };
    const p = renderer.picked;
    if (p >= 0 && g.board.neighbours(p).includes(cell)) {
      pointer = null;
      trySwap(p, cell);
      return;
    }
    // Tapping the picked candy again lets go of it.
    renderer.picked = p === cell ? -1 : cell;
    renderer.invalidate();
  });
  canvas.addEventListener('pointermove', (e) => {
    const g = game;
    if (!g || !pointer || e.pointerId !== pointer.id) return;
    const [x, y] = at(e);
    const dx = x - pointer.x;
    const dy = y - pointer.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < renderer.cell * 0.4) return;
    const across = Math.abs(dx) > Math.abs(dy);
    const to = g.board.step(pointer.cell, across ? Math.sign(dx) : 0, across ? 0 : Math.sign(dy));
    const from = pointer.cell;
    pointer = null;
    renderer.picked = -1;
    renderer.invalidate();
    if (to >= 0) trySwap(from, to);
  });
  const release = (e: PointerEvent) => {
    if (pointer?.id === e.pointerId) pointer = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  $('#ss-hint').addEventListener('click', () => {
    const g = game;
    if (!g || g.over || !g.hints || renderer.busy || renderer.hint) return;
    const m = bestSwap(g);
    if (!m) return;
    g.hints--;
    renderer.picked = -1;
    renderer.hint = m;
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
      begin(SweetsGame.level(g.level));
    } else if (g.moves && !g.over) {
      openModal(
        `<h2>Start again?</h2><p>This endless game will be lost. Your best score is kept.</p>
         <div class="actions"><button class="btn" data-action="new">New game</button><button class="btn small secondary" data-action="close">Keep playing</button></div>`,
        (action) => (action === 'new' ? startEndless(true) : closeModal()),
      );
    } else startEndless(true);
  }
  $('#ss-restart').addEventListener('click', restart);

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
      html = `<h2>No swaps left</h2>
        <div class="result-line"><b>${num(g.score)}</b> points in ${num(g.moves)} moves ${best ? '<span class="best">· New best!</span>' : `· Best ${num(progress.best)}`}</div>
        <div class="actions"><button class="btn" data-action="again">Play again</button><button class="btn small secondary" data-action="home">Done</button></div>`;
    } else if (g.won) {
      const stars = g.stars();
      const { newBest, prev } = recordSweetsClear(progress, l.number, stars, g.moves);
      renderer.celebrate();
      sfx.chime();
      shell.vibrate([20, 60, 20]);
      const note = stars < 3 ? `<p>${g.hints < 3 ? 'Each hint costs a star. ' : ''}Finish in ${l.par} moves or fewer for three stars.</p>` : '';
      html = `<h2>Level ${l.number} cleared</h2>
        <div class="big-stars">${[0, 1, 2].map((i) => starIcon(i < stars)).join('')}</div>
        <div class="result-line">${g.moves} ${g.moves === 1 ? 'move' : 'moves'} (par ${l.par}) ${newBest ? (prev ? '<span class="best">· New best!</span>' : '') : `· Best ${prev!.bestMoves}`}</div>
        ${note}
        <div class="actions"><button class="btn" data-action="next">Next level</button>
          <div class="row"><button class="btn small secondary" data-action="again">Replay</button><button class="btn small secondary" data-action="levels">Levels</button></div></div>`;
    } else {
      sfx.thud();
      const left = g.left;
      const todo = [
        left.score ? `${num(left.score)} points` : '',
        ...left.collect.filter((k) => k.n).map((k) => `${k.n} ${CANDY_NAMES[k.c]}`),
        left.jelly ? `${left.jelly} jelly` : '',
        left.frost ? `${left.frost} frosting` : '',
      ].filter(Boolean);
      html = `<h2>${g.stuck ? 'No swaps left' : 'Out of moves'}</h2>
        <p>Still to go: ${todo.join(', ')}.</p>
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
  }).observe($('#ss-stage'));

  // Hook for automated browser tests.
  (window as unknown as { __sweets: unknown }).__sweets = {
    get game() {
      return game;
    },
    renderer,
    progress,
    joins: ENDLESS_JOINS,
  };

  return {
    id: 'sweets',
    name: 'Sweet Swap',
    tagline: 'Swap candies to line up three or more.',
    icon: sweetsLogo,
    summary: () => {
      const started = Object.keys(progress.levels).length > 0;
      const parts = [started ? `Level ${progress.current}` : '', progress.best ? `Best ${num(progress.best)}` : ''].filter(Boolean);
      return { status: parts.join(' · ') || 'Start playing', stars: totalStars() };
    },
    enter: () => show('home'),
    leave: quit,
    resetProgress: () => resetSweets(progress),
    modalLocked: () => ended,
  };
}
