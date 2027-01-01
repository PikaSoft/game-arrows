import { fmt } from '../../shared/format';
import { holeLogo, icons, pauseIcon } from '../../shared/icons';
import { GameModule, Shell } from '../types';
import { createCandy } from './candy/ui';
import { holeControls } from './controls';
import { Events, HOLES, HoleSim, MAX_SIZE, NAMES, STEP_HZ } from './core/sim';
import { loadSitting, notePlay, PLATES_PER_SITTING, restLeft } from './game/rest';
import { HoleProgress, loadHole, recordHoleGame, resetHole } from './game/storage';
import { HOLE_COLORS, HoleRenderer } from './render/renderer';

/** Most steps run in one frame, so a slow frame cannot snowball. */
const MAX_STEPS = 8;
/** The clock turns red and ticks for this many seconds at the end. */
const LAST_SECONDS = 10;

type Phase = 'ready' | 'playing' | 'paused' | 'over';

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const clock = (t: number) => {
  const s = Math.ceil(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createHole(shell: Shell): GameModule {
  const progress: HoleProgress = loadHole();
  const sitting = loadSitting();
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
    <p>You are a hole in the ground. Swallow the town, from traffic cones to towers, and grow bigger than your rivals before time runs out. Or take your time with a table of candy.</p>
    <p class="hole-rest" id="hh-rest" hidden>Time for a break! That was ${PLATES_PER_SITTING} plates. You can play again in <b></b>.</p>
    <button class="btn" id="hh-play">Town</button>
    <button class="btn" id="hh-play-candy">Candy</button>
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

  const candy = createCandy(shell, root, sitting, () => show('home'));

  // ---------- Breaks ----------
  let restTimer = 0;

  /** Lock both modes while a break is on, and count it down on the home screen. */
  function showRest() {
    clearTimeout(restTimer);
    const left = restLeft(sitting);
    $('#hh-rest').hidden = !left;
    // Rounded up, so that it never says 0:00 while the buttons are still locked.
    $('#hh-rest b').textContent = fmt(left + 999);
    $<HTMLButtonElement>('#hh-play').disabled = $<HTMLButtonElement>('#hh-play-candy').disabled = left > 0;
    if (left) restTimer = window.setTimeout(showRest, left % 1000 || 1000);
  }

  // ---------- Screens ----------
  function show(id: 'home' | 'game') {
    shell.show(`hh-${id}`);
    if (id === 'home') {
      pause();
      candy.leave();
      showRest();
      const p = progress;
      const c = candy.progress;
      $('#hh-play-candy').textContent = c.stage > 1 ? `Candy · plate ${c.stage}` : 'Candy';
      $('#hh-total').innerHTML = [
        p.games ? `Town: best ${p.bestScore} · biggest size ${p.bestSize} · won ${p.wins} of ${p.games}` : '',
        c.eaten ? `Candy: ${c.eaten.toLocaleString('en-CA')} pieces eaten` : '',
      ]
        .filter(Boolean)
        .join('<br>');
    } else requestAnimationFrame(() => renderer.resize());
  }
  $('#hh-play').addEventListener('click', begin);
  $('#hh-play-candy').addEventListener('click', () => {
    stop();
    sim = null;
    candy.begin();
  });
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
    controls.drop();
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
    controls.drop();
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
      controls.drop();
      setOverlay('Time!');
      const prev = progress.bestScore;
      const best = recordHoleGame(progress, me.score, me.size, s.place);
      updateHud();
      setTimeout(() => showOver(s, best, prev), 900);
    }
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
        notePlay(sitting);
        s.setMove(...controls.read());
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
  const stage = $('#hh-stage');
  const controls = holeControls({
    stage,
    ready: () => !!sim && phase !== 'over' && $('#hh-game').classList.contains('active') && !modalOpen(),
    playing: () => phase === 'playing',
    paused: () => phase === 'paused',
    go,
    pause,
    showStick: (st) => {
      renderer.stick = st;
    },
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
    tagline: 'Slide a hole round town, swallow everything that fits and outgrow your rivals. Or topple towers of candy, with no clock.',
    icon: holeLogo,
    summary: () => {
      const parts = [];
      if (progress.games) parts.push(`Best ${progress.bestScore}`);
      if (candy.progress.stage > 1) parts.push(`Candy plate ${candy.progress.stage}`);
      return { status: parts.join(' · ') || 'Start playing', stars: 0 };
    },
    enter: () => show('home'),
    leave: () => {
      clearTimeout(restTimer);
      candy.leave();
      stop();
      sim = null;
      phase = 'ready';
      controls.drop();
      renderer.setSim(null);
    },
    resetProgress: () => {
      resetHole(progress);
      candy.reset();
    },
    settings: () => ({
      html: `<div class="setting"><span>Candy finishes by itself</span><button class="switch" role="switch" id="hh-c-autofinish" aria-label="Candy finishes by itself" aria-checked="${candy.progress.autoFinish}"></button></div>`,
      bind: (card) => {
        card.querySelector<HTMLButtonElement>('#hh-c-autofinish')!.addEventListener('click', (e) => {
          candy.setAutoFinish(!candy.progress.autoFinish);
          (e.currentTarget as HTMLElement).setAttribute('aria-checked', String(candy.progress.autoFinish));
        });
      },
    }),
    modalLocked: () => false,
  };
}
