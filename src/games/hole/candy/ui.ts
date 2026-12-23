import { icons, pauseIcon } from '../../../shared/icons';
import { Shell } from '../../types';
import { holeControls } from '../controls';
import { CandyProgress, loadCandy, resetCandy, saveCandy } from '../game/storage';
import { CandyRenderer, INTRO } from './renderer';
import { CandyEvents, CandySim, STEP_HZ, widthOf, widthText } from './sim';

/** Most steps run in one frame, so a slow frame cannot snowball. */
const MAX_STEPS = 4;
/** Seconds between clearing a plate and the next one. */
const NEXT_AFTER = 1.6;
/** Pops closer together than this climb the scale. */
const RUN_GAP = 450;

type Phase = 'ready' | 'playing' | 'paused' | 'cleared';

export interface CandyMode {
  progress: CandyProgress;
  begin(): void;
  pause(): void;
  leave(): void;
  reset(): void;
}

/** Candy mode's own screen: no clock, no rivals, one plate after another. */
export function createCandy(shell: Shell, root: HTMLElement, goHome: () => void): CandyMode {
  const progress = loadCandy();
  const { sfx, modalOpen, closeModal } = shell;
  root.insertAdjacentHTML(
    'beforeend',
    `<section class="screen" id="hh-candy">
    <header class="topbar">
      <button class="icon-btn" id="hh-c-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b>Candy</b><span id="hh-c-sub"></span></div>
      <button class="icon-btn" id="hh-c-restart" aria-label="Start this plate again">${icons.restart}</button>
      <button class="icon-btn" id="hh-c-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="hh-c-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="hud">
      <div class="stats" id="hh-c-stats"></div>
      <button class="icon-btn" id="hh-c-pause" aria-label="Pause">${pauseIcon}</button>
    </div>
    <div class="stage" id="hh-c-stage" style="touch-action:none">
      <canvas id="hh-c-board"></canvas>
      <canvas id="hh-c-top"></canvas>
      <div class="snake-overlay" id="hh-c-overlay" hidden><span></span></div>
    </div>
  </section>`,
  );
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector(`#hh-c-${id}`) as T;

  let renderer: CandyRenderer | null = null;
  let sim: CandySim | null = null;
  let phase: Phase = 'ready';
  let raf = 0;
  let last = 0;
  let acc = 0;
  let nextIn = 0;
  let run = 0;
  let lastPop = 0;
  let lastThud = 0;
  shell.onTheme((t) => {
    if (renderer) renderer.theme = t;
  });

  const setOverlay = (text: string | null) => {
    const o = $('overlay');
    o.hidden = !text;
    o.querySelector('span')!.textContent = text ?? '';
  };

  function hud() {
    const s = sim;
    if (!s) return;
    $('sub').textContent = `Plate ${s.stage}`;
    const stats = `Hole <b>${widthText(widthOf(s.stage, s.r))}</b> wide · <b>${Math.floor(s.eaten * 100)}%</b> eaten`;
    if ($('stats').innerHTML !== stats) $('stats').innerHTML = stats;
    $<HTMLButtonElement>('pause').disabled = phase !== 'playing';
  }

  function load() {
    sim = new CandySim(progress.stage);
    renderer!.setSim(sim);
    acc = 0;
    run = 0;
    hud();
  }

  function begin() {
    closeModal();
    shell.show('hh-candy');
    // Made on first use, so nobody pays for a 3D canvas they never look at.
    renderer ??= new CandyRenderer($<HTMLCanvasElement>('board'), $<HTMLCanvasElement>('top'), shell.theme());
    if (!renderer.works) {
      setOverlay('Candy mode needs WebGL 2, which this browser does not have.');
      return;
    }
    phase = 'ready';
    controls.drop();
    load();
    renderer.resize();
    setOverlay(progress.stage === 1 ? 'Drag to move. Undermine the sweets and watch them fall.' : 'Drag to move');
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function go() {
    if (!sim || modalOpen() || (phase !== 'ready' && phase !== 'paused')) return;
    sfx.unlock();
    phase = 'playing';
    acc = 0;
    setOverlay(null);
    hud();
  }

  function pause() {
    if (phase !== 'playing') return;
    phase = 'paused';
    controls.drop();
    setOverlay('Paused. Tap to carry on');
    // Counting every piece as it goes would write to storage many times a second.
    saveCandy(progress);
    hud();
  }

  function handle(ev: CandyEvents, now: number) {
    const s = sim!;
    if (ev.eaten.length) {
      progress.eaten += ev.eaten.length;
      for (const b of ev.eaten) renderer!.burst(b);
      if (now - lastPop > 45) {
        run = now - lastPop < RUN_GAP ? run + 1 : 0;
        lastPop = now;
        sfx.pop(run);
        shell.vibrate(run % 4 === 0 ? 8 : 4);
      }
    }
    if (ev.broke >= 5 && now - lastThud > 350) {
      lastThud = now;
      sfx.thud();
      shell.vibrate(18);
    }
    if (ev.finishing) sfx.whoosh();
    if (ev.cleared) {
      phase = 'cleared';
      nextIn = NEXT_AFTER;
      progress.stage = s.stage + 1;
      saveCandy(progress);
      renderer!.say(`Plate ${s.stage} cleared!`);
      sfx.chime();
      shell.vibrate([15, 40, 15]);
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
      else if (renderer!.age > INTRO) {
        s.setMove(...controls.read());
        acc += dt;
        const stepMs = 1000 / STEP_HZ;
        let n = 0;
        while (acc >= stepMs && n++ < MAX_STEPS && phase === 'playing') {
          acc -= stepMs;
          handle(s.step(), now);
        }
        if (acc >= stepMs) acc = 0;
        hud();
      }
    } else if (phase === 'cleared' && !modalOpen() && (nextIn -= dt / 1000) <= 0) {
      // Straight on to a bigger plate, with the finger still down if it is.
      load();
      phase = 'playing';
      renderer!.say(sim!.plate.name);
      hud();
    }
    renderer!.draw();
  }

  const controls = holeControls({
    stage: $('stage'),
    ready: () => !!sim && root.querySelector('#hh-candy')!.classList.contains('active') && !modalOpen(),
    playing: () => phase === 'playing',
    paused: () => phase === 'paused',
    go,
    pause,
    showStick: (st) => {
      if (renderer) renderer.stick = st;
    },
  });

  $('pause').addEventListener('click', pause);
  $('theme').addEventListener('click', shell.cycleTheme);
  $('settings').addEventListener('click', shell.openSettings);
  $('back').addEventListener('click', () => {
    closeModal();
    goHome();
  });
  $('restart').addEventListener('click', () => {
    // Between plates the next one is already on its way.
    if (sim && phase !== 'cleared') begin();
  });
  new ResizeObserver(() => {
    if (sim) renderer?.resize();
  }).observe($('stage'));

  function leave() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (sim) saveCandy(progress);
    sim = null;
    phase = 'ready';
    controls.drop();
    renderer?.setSim(null);
  }

  // Hook for automated browser tests.
  (window as unknown as { __candy: unknown }).__candy = {
    get sim() {
      return sim;
    },
    get phase() {
      return phase;
    },
    get renderer() {
      return renderer;
    },
    progress,
  };

  return { progress, begin, pause, leave, reset: () => resetCandy(progress) };
}
