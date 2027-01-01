import { icons, pauseIcon } from '../../../shared/icons';
import { Shell } from '../../types';
import { holeControls } from '../controls';
import { CandyProgress, loadCandy, resetCandy, saveCandy } from '../game/storage';
import { Sitting, notePlate, notePlay, restLeft } from '../game/rest';
import { CandyRenderer, INTRO } from './renderer';
import { CandyEvents, CandySim, FINISH_AT, STEP_HZ, State } from './sim';

/** Most steps run in one frame: enough to keep real time down to ten frames a second. */
const MAX_STEPS = 6;
/** Seconds between clearing a plate and the next one. */
const NEXT_AFTER = 1.4;
/** Pops closer together than this climb the scale. */
const RUN_GAP = 700;
/** Runs of this many pieces get a cheer. */
const CHEERS: [number, string][] = [[15, 'Sweet!'], [40, 'Delicious!'], [80, 'Sugar rush!'], [150, 'Unstoppable!']];
/** Seconds of sliding about under something too big before the game says so. */
const TOO_BIG_AFTER = 0.7;
const POWER_SAYS = { boom: 'Boom!', giant: 'Giant hole!' };

type Phase = 'ready' | 'playing' | 'paused' | 'cleared';

export interface CandyMode {
  progress: CandyProgress;
  begin(): void;
  pause(): void;
  leave(): void;
  reset(): void;
  setAutoFinish(on: boolean): void;
}

/** Candy mode's own screen: no clock, no rivals, one plate after another until a break is due. */
export function createCandy(shell: Shell, root: HTMLElement, sitting: Sitting, goHome: () => void): CandyMode {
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
  /** Pieces eaten in this run, how far up the scale the pops are, and the best run here. */
  let run = 0;
  let note = 0;
  let lastBite = 0;
  let bestRun = 0;
  let blocked = 0;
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
    const power = s.giant > 0 ? ` · Giant <b>${Math.ceil(s.giant)}</b>` : '';
    // Finishing by hand, the last few pieces are worth counting.
    const left = !s.autoFinish && s.eaten >= FINISH_AT ? ` · <b>${s.bodies.length - s.eatenCount}</b> left` : '';
    const stats = `Size <b>${s.size}</b> of ${s.sizes} · <b>${Math.floor(s.eaten * 100)}%</b> eaten${left}${power}`;
    if ($('stats').innerHTML !== stats) $('stats').innerHTML = stats;
    $<HTMLButtonElement>('pause').disabled = phase !== 'playing';
  }

  function load() {
    sim = new CandySim(progress.stage);
    sim.autoFinish = progress.autoFinish;
    renderer!.setSim(sim);
    acc = 0;
    run = note = bestRun = blocked = 0;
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
    setOverlay(progress.stage === 1 ? 'Drag to move. Eat small sweets to grow, then bring down the towers.' : `${sim!.plate.world.name}: ${sim!.plate.world.hint.toLowerCase()}`);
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
      const was = now - lastBite < RUN_GAP ? run : 0;
      run = was + ev.eaten.length;
      lastBite = now;
      bestRun = Math.max(bestRun, run);
      const cheer = CHEERS.find(([n]) => was < n && run >= n);
      if (cheer && !s.finishing) renderer!.say(cheer[1], `${cheer[0]} in a row`);
      if (now - lastPop > 45) {
        note = was ? note + 1 : 0;
        lastPop = now;
        sfx.pop(note);
        shell.vibrate(note % 4 === 0 ? 8 : 4);
      }
    }
    for (const p of ev.powers) {
      renderer!.power(p);
      renderer!.say(POWER_SAYS[p]);
      if (p === 'boom') sfx.thud();
      else sfx.whoosh();
    }
    if (ev.grew) {
      renderer!.grew();
      renderer!.say(`Size ${s.size}!`, s.size === s.sizes ? 'Now everything fits' : '');
      sfx.ding();
      shell.vibrate(25);
    }
    if (ev.broke >= 5 && now - lastThud > 350) {
      lastThud = now;
      sfx.thud();
      shell.vibrate(18);
      renderer!.jolt(Math.min(0.8, 0.3 + ev.broke / 60));
    }
    if (ev.finishing) {
      renderer!.jolt(1);
      renderer!.say('Big gulp!');
      sfx.whoosh(0.4);
    }
    warn(s);
    if (ev.cleared) {
      phase = 'cleared';
      nextIn = NEXT_AFTER;
      progress.stage = s.stage + 1;
      saveCandy(progress);
      notePlate(sitting);
      renderer!.say(`Plate ${s.stage} cleared!`, restLeft(sitting) ? 'Time for a break' : `Best run: ${bestRun} in a row`);
      sfx.chime();
      shell.vibrate([15, 40, 15]);
    }
  }

  /** Say so when the player keeps trying to swallow something that doesn't fit yet. */
  function warn(s: CandySim) {
    const under = !s.finishing && s.bodies.some((b) => b.state < State.Falling && b.z - b.hz < 0.1 && !s.fits(b) && Math.hypot(b.x - s.x, b.y - s.y) < Math.max(s.r, b.hx) * 0.7);
    blocked = under || blocked < 0 ? blocked + 1 / STEP_HZ : 0;
    if (blocked < TOO_BIG_AFTER) return;
    renderer!.say('Too big for now', 'Eat smaller sweets to grow');
    // Not again for a good while.
    blocked = -20;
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
        notePlay(sitting);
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
      // The home screen counts the break down.
      if (restLeft(sitting)) return goHome();
      // Straight on to a bigger plate, with the finger still down if it is.
      load();
      phase = 'playing';
      renderer!.say(sim!.plate.world.name, sim!.plate.world.hint, 3);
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

  /** Takes effect at once, on the plate being played too. */
  function setAutoFinish(on: boolean) {
    progress.autoFinish = on;
    saveCandy(progress);
    if (sim) sim.autoFinish = on;
    hud();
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

  return { progress, begin, pause, leave, reset: () => resetCandy(progress), setAutoFinish };
}
