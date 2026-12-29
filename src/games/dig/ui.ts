import { digLogo, icons, pauseIcon } from '../../shared/icons';
import { GameModule, Shell } from '../types';
import { ItemId, ITEMS, MAX_ITEMS, RELIC_PRIZE, tierValue, UpgradeId, UPGRADES } from './core/economy';
import { DigEvent, DigSim, LOW_FUEL, STEP_HZ } from './core/sim';
import { BEDROCK, BuildingId, GAS, LAVA, ORE, ORES, RELIC } from './core/world';
import { DigProgress, loadDig, resetDig, saveDig } from './game/storage';
import { DigRenderer } from './render/renderer';

type Phase = 'ready' | 'running' | 'paused';

export const FIRST_TIP = 'Drag down to dig, sideways to drive, up to fly. Watch your fuel.';

/** How far to drag, in pixels, for full speed; and how far before it counts at all. */
const STICK_REACH = 54;
const STICK_DEAD = 9;
/** Seconds of play between saves while nothing else has caused one. */
const SAVE_EVERY = 2;

const money = (n: number) => `$${Math.floor(n).toLocaleString('en-CA')}`;

const ITEM_ICONS: Record<ItemId, string> = {
  fuel: '<path d="M6 4h9l3 3v13H6z"/><path d="M9 4v3h4"/><path d="M12 11c2 2.500 2 5 0 5s-2-2.500 0-5z"/>',
  repair: '<path d="M14.500 6.500a4 4 0 0 0-5 5L4 17l3 3 5.500-5.500a4 4 0 0 0 5-5L15 12l-3-3z"/>',
  dynamite: '<rect x="5" y="9" width="4.500" height="11" rx="1"/><rect x="9.500" y="9" width="4.500" height="11" rx="1"/><path d="M9.500 9c0-4 4-5 7-3"/><path d="M18 4v3M20 5.500h-3"/>',
  teleport: '<ellipse cx="12" cy="19" rx="7" ry="2"/><path d="M12 16V4"/><path d="M7.500 8.500L12 4l4.500 4.500"/>',
};
const itemIcon = (id: ItemId) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ITEM_ICONS[id]}</svg>`;

export function createDig(shell: Shell): GameModule {
  const progress: DigProgress = loadDig();
  const { sfx, openModal, closeModal, modalOpen } = shell;

  const root = document.createElement('div');
  root.className = 'game-root';
  root.id = 'dd-root';
  shell.app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;

  root.innerHTML = `
  <section class="screen home" id="dd-home">
    <div class="logo">${digLogo}</div>
    <h1>Deep Dig</h1>
    <p>Dig for ore, haul it up before the fuel runs out, and spend it on a better digger. Something is buried at the very bottom.</p>
    <button class="btn" id="dd-play">Start digging</button>
    <button class="btn secondary" id="dd-new" hidden>New mine</button>
    <button class="btn secondary" data-help>How to play</button>
    <button class="btn secondary" id="dd-settings-home">Settings</button>
    <button class="btn secondary" id="dd-hub">All puzzles</button>
    <div class="total" id="dd-total"></div>
  </section>

  <section class="screen" id="dd-game">
    <header class="topbar">
      <button class="icon-btn" id="dd-back" aria-label="Back">${icons.back}</button>
      <div class="title"><b>Deep Dig</b><span id="dd-depth"></span></div>
      <button class="icon-btn" id="dd-pause" aria-label="Pause">${pauseIcon}</button>
      <button class="icon-btn" id="dd-theme" aria-label="Change colours">${icons.palette}</button>
      <button class="icon-btn" data-help aria-label="How to play">${icons.help}</button>
      <button class="icon-btn" id="dd-settings" aria-label="Settings">${icons.gear}</button>
    </header>
    <div class="dd-hud">
      <div class="dd-gauge" id="dd-fuel"><span>Fuel</span><div><i></i></div><b></b></div>
      <div class="dd-gauge hull" id="dd-hull"><span>Hull</span><div><i></i></div><b></b></div>
      <div class="dd-money"><b id="dd-cash"></b><span id="dd-hold"></span></div>
    </div>
    <div class="stage" id="dd-stage">
      <canvas id="dd-board"></canvas>
      <div class="snake-overlay" id="dd-overlay" hidden><span></span></div>
      <button class="btn small dd-enter" id="dd-enter" hidden></button>
    </div>
    <div class="dd-items">
      ${ITEMS.map((i, n) => `<button data-item="${i.id}" title="${i.name} (${n + 1})">${itemIcon(i.id)}<span>${i.name}</span><b></b></button>`).join('')}
    </div>
  </section>`;

  const renderer = new DigRenderer($<HTMLCanvasElement>('#dd-board'), shell.theme());
  shell.onTheme((t) => {
    renderer.theme = t;
  });

  // ---------- Game state ----------
  let sim: DigSim | null = null;
  let phase: Phase = 'ready';
  let raf = 0;
  let last = 0;
  let acc = 0;
  /** `sim.time` at the last save, and whether the player has been told saving fails. */
  let savedAt = 0;
  let warned = false;

  function save() {
    if (!sim) return;
    progress.saved = sim.toSave();
    progress.bestDepth = Math.max(progress.bestDepth, sim.depth);
    savedAt = sim.time;
    if (!saveDig(progress) && !warned) {
      warned = true;
      shell.toast("This browser isn't saving your mine");
    }
  }

  // ---------- Screens ----------
  function show(id: 'home' | 'game') {
    shell.show(`dd-${id}`);
    if (id === 'home') {
      stop();
      const p = progress;
      const s = p.saved ? DigSim.fromSave(p.saved) : null;
      $('#dd-play').textContent = s ? `Carry on (${money(s.cash)}, ${s.depth ? `${s.depth} m down` : 'at the surface'})` : 'Start digging';
      const fresh = $('#dd-new');
      fresh.hidden = !s;
      fresh.textContent = 'New mine';
      fresh.classList.remove('danger');
      delete fresh.dataset.confirm;
      $('#dd-total').textContent = p.bestDepth ? `Deepest ${p.bestDepth} m · ${money(p.earned)} sold${p.relics ? ` · relics found: ${p.relics}` : ''}` : '';
    } else requestAnimationFrame(() => renderer.resize());
  }

  /** Open the saved mine, or a new one if there isn't one (or it can't be read). */
  function start() {
    closeModal();
    sim = (progress.saved && DigSim.fromSave(progress.saved)) || new DigSim((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    show('game');
    renderer.setSim(sim);
    clearInput();
    phase = 'ready';
    acc = 0;
    setOverlay(sim.time > 0 ? 'Drag to carry on' : FIRST_TIP);
    save();
    updateHud();
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
  }

  function stop() {
    save();
    cancelAnimationFrame(raf);
    raf = 0;
    sim = null;
    renderer.setSim(null);
  }

  $('#dd-play').addEventListener('click', () => {
    sfx.unlock();
    start();
  });
  $('#dd-new').addEventListener('click', (e) => {
    const b = e.currentTarget as HTMLElement;
    if (!b.dataset.confirm) {
      b.dataset.confirm = '1';
      b.textContent = 'Tap again to abandon this mine';
      b.classList.add('danger');
      return;
    }
    sfx.unlock();
    progress.saved = null;
    start();
  });
  $('#dd-back').addEventListener('click', () => {
    closeModal();
    show('home');
  });
  $('#dd-settings-home').addEventListener('click', shell.openSettings);
  $('#dd-settings').addEventListener('click', shell.openSettings);
  $('#dd-hub').addEventListener('click', shell.goHub);
  $('#dd-theme').addEventListener('click', shell.cycleTheme);

  function setOverlay(text: string | null) {
    const o = $('#dd-overlay');
    o.hidden = !text;
    o.querySelector('span')!.textContent = text ?? '';
  }

  function gauge(id: string, value: number, max: number, low: boolean) {
    const g = $(id);
    g.classList.toggle('low', low);
    g.querySelector('i')!.style.width = `${(100 * value) / max}%`;
    g.querySelector('b')!.textContent = String(Math.ceil(value));
  }

  function updateHud() {
    const s = sim;
    if (!s) return;
    gauge('#dd-fuel', s.fuel, s.tank, s.fuel < s.tank * LOW_FUEL);
    gauge('#dd-hull', s.hull, s.maxHull, s.hull < s.maxHull * 0.3);
    $('#dd-cash').textContent = money(s.cash);
    const n = s.cargoCount;
    const hold = $('#dd-hold');
    hold.textContent = `Hold ${n}/${s.hold}`;
    hold.classList.toggle('full', n >= s.hold);
    $('#dd-depth').textContent = s.depth ? `${s.depth} m` : 'Surface';
    $<HTMLButtonElement>('#dd-pause').disabled = phase !== 'running';
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-item]')) {
      const have = s.items[b.dataset.item as ItemId];
      b.querySelector('b')!.textContent = String(have);
      b.disabled = have === 0;
    }
    const at = s.building;
    const enter = $('#dd-enter');
    enter.hidden = !at || modalOpen();
    if (at) enter.textContent = at.name;
  }

  function go() {
    if (!sim || modalOpen() || phase === 'running') return;
    sfx.unlock();
    phase = 'running';
    last = performance.now();
    setOverlay(null);
    updateHud();
  }

  function pause() {
    if (phase !== 'running') return;
    phase = 'paused';
    clearInput();
    save();
    setOverlay('Paused. Drag to carry on');
    updateHud();
  }
  $('#dd-pause').addEventListener('click', pause);

  // ---------- Loop ----------
  function handle(ev: DigEvent) {
    const s = sim!;
    if (ev.type === 'drill') sfx.drill(ev.seconds);
    else if (ev.type === 'dug') {
      renderer.dug(ev.tile, ev.x, ev.y);
      const { x, y } = { x: ev.x + 0.5, y: ev.y + 0.1 };
      if (ev.tile >= ORE) {
        const ore = ORES[ev.tile - ORE];
        if (ev.kept) {
          renderer.label(x, y, `${ore.name} ${money(ore.value)}`);
          sfx.ding();
          shell.vibrate(8);
          if (s.cargoCount >= s.hold) shell.toast('Hold full. Head up and sell');
        } else {
          renderer.label(x, y, `Hold full: ${ore.name.toLowerCase()} lost`);
          sfx.thud();
        }
      } else if (ev.tile === RELIC) {
        renderer.label(x, y, 'The relic!');
        sfx.chime();
        shell.toast('You found it! Now bring it up');
      } else if (ev.tile === LAVA) renderer.label(x, y, 'Lava!');
      else if (ev.tile === GAS) {
        renderer.label(x, y, 'Gas!');
        renderer.burst(x, y, '#ff9d3c', 24, 4, 520);
      }
    } else if (ev.type === 'blocked') {
      sfx.thud();
      shell.toast(ev.tile === BEDROCK ? (s.atSurface ? 'Solid slab. Drive clear of the building to dig' : 'Nothing gets through that') : 'Too hard to drill. Go round, or use dynamite');
    } else if (ev.type === 'hurt') {
      renderer.shake();
      if (ev.from === 'fall') renderer.label(s.x, s.y - 0.6, 'Ouch!');
      sfx.thud();
      shell.vibrate([30, 30, 30]);
    } else if (ev.type === 'towed') {
      progress.tows++;
      renderer.burst(ev.x, ev.y, '#ffb13b', 30, 4, 700);
      sfx.thud();
      shell.vibrate([40, 40, 40]);
      save();
      showTowed(ev);
    } else {
      progress.relics++;
      save();
      showWon();
    }
  }

  let hudTick = 0;
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(now - last, 100);
    last = now;
    const s = sim;
    if (!s) return;
    // Cards stop the clock; play carries on as soon as they close.
    if (modalOpen()) clearInput();
    else if (phase === 'running') {
      steer();
      acc += dt;
      const stepMs = 1000 / STEP_HZ;
      while (acc >= stepMs && sim && !modalOpen()) {
        acc -= stepMs;
        for (const ev of s.step()) handle(ev);
      }
      progress.bestDepth = Math.max(progress.bestDepth, s.depth);
      if (s.time - savedAt > SAVE_EVERY) save();
    }
    if (++hudTick % 5 === 0) updateHud();
    renderer.draw();
  }

  // ---------- Input ----------
  // Press anywhere and drag: a stick appears where the finger went down. Keys win while held.
  const stage = $('#dd-stage');
  const canvas = $('#dd-board');
  let press: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  const keys = new Set<string>();
  const KEYS: Record<string, [number, number]> = {
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
  };

  function clearInput() {
    press = null;
    keys.clear();
    renderer.stick = null;
    sim?.steer(0, 0);
  }

  function steer() {
    if (keys.size) {
      let x = 0;
      let y = 0;
      for (const k of keys) {
        x += KEYS[k][0];
        y += KEYS[k][1];
      }
      sim!.steer(x, y);
      return;
    }
    if (!press) return sim!.steer(0, 0);
    const len = Math.hypot(press.dx, press.dy);
    if (len < STICK_DEAD) return sim!.steer(0, 0);
    const k = Math.min(1, len / STICK_REACH) / len;
    sim!.steer(press.dx * k, press.dy * k);
  }

  stage.addEventListener('pointerdown', (e) => {
    if (!sim || modalOpen() || press || (e.target as HTMLElement).closest('button')) return;
    go();
    const r = canvas.getBoundingClientRect();
    press = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top, dx: 0, dy: 0 };
    renderer.stick = { ...press, reach: STICK_REACH };
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events */
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!press || press.id !== e.pointerId) return;
    const r = canvas.getBoundingClientRect();
    press.dx = e.clientX - r.left - press.x;
    press.dy = e.clientY - r.top - press.y;
    renderer.stick = { ...press, reach: STICK_REACH };
  });
  const release = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    press = null;
    renderer.stick = null;
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('keydown', (e) => {
    if (!sim || modalOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (KEYS[k]) {
      e.preventDefault();
      if (!e.repeat) {
        go();
        keys.add(k);
      }
    } else if (e.repeat) return;
    else if (k === 'p' || k === ' ') {
      e.preventDefault();
      if (phase === 'running') pause();
      else go();
    } else if (k === 'e' || k === 'enter') {
      if ((e.target as HTMLElement).closest?.('button')) return;
      e.preventDefault();
      enterBuilding();
    } else if (ITEMS[Number(k) - 1]) use(ITEMS[Number(k) - 1].id);
  });
  document.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') return;
    pause();
    save();
  });
  window.addEventListener('pagehide', save);

  // ---------- Items ----------
  $('.dd-items').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
    if (!b) return;
    // Give the focus back, or Space would press the button again.
    b.blur();
    use(b.dataset.item as ItemId);
  });

  function use(id: ItemId) {
    const s = sim;
    if (!s || modalOpen()) return;
    const { x, y } = s;
    if (!s.items[id]) return;
    if (!s.useItem(id)) {
      const why: Record<ItemId, string> = {
        fuel: 'The tank is already full',
        repair: 'Nothing to mend',
        dynamite: s.drill ? 'Stop drilling first' : 'Nothing here to blast',
        teleport: 'You are already at the surface',
      };
      shell.toast(why[id]);
      return;
    }
    if (id === 'dynamite') {
      renderer.burst(x, y, '#ffb13b', 40, 5, 600);
      renderer.shake();
      sfx.thud();
      shell.vibrate([20, 20, 40]);
    } else if (id === 'teleport') {
      renderer.burst(s.x, s.y, '#8fe0ff', 26, 3, 600);
      sfx.whoosh();
    } else sfx.blip();
    save();
    updateHud();
  }

  // ---------- Buildings ----------
  $('#dd-enter').addEventListener('click', enterBuilding);
  function enterBuilding() {
    const at = sim?.building;
    if (!at || modalOpen()) return;
    sfx.unlock();
    openShop(at.id);
    updateHud();
  }

  const row = (title: string, about: string, action: string, label: string, enabled: boolean) =>
    `<div class="dd-row"><div><b>${title}</b><span>${about}</span></div><button class="btn small" data-action="${action}" ${enabled ? '' : 'disabled'}>${label}</button></div>`;

  function shopHtml(id: BuildingId): string {
    const s = sim!;
    const cash = `<p class="dd-cash">You have <b>${money(s.cash)}</b></p>`;
    if (id === 'pump') {
      const cost = s.fillCost;
      const pay = Math.min(cost, s.cash);
      return `<h2>Fuel pump</h2>${cash}${row('Fuel', `${Math.ceil(s.fuel)} of ${s.tank} L`, 'fill', cost ? (pay && pay < cost ? `Part fill ${money(pay)}` : `Fill ${money(cost)}`) : 'Full', pay > 0)}`;
    }
    if (id === 'buyer') {
      const lines = ORES.map((o, i) => ({ o, n: s.cargo[i] })).filter((l) => l.n);
      return `<h2>Ore buyer</h2>${cash}${
        lines.length
          ? `<ul class="dd-ore">${lines.map(({ o, n }) => `<li><i style="background:${o.color}"></i><span>${o.name}</span><span>${n} x ${money(o.value)}</span><b>${money(n * o.value)}</b></li>`).join('')}</ul>
             <div class="actions"><button class="btn" data-action="sell">Sell all for ${money(s.cargoValue)}</button></div>`
          : '<p>Your hold is empty. Bring up some ore.</p>'
      }`;
    }
    if (id === 'supply') {
      const cost = s.mendCost;
      const pay = Math.min(cost, s.cash);
      return `<h2>Supply shop</h2>${cash}${row('Mend hull', `${Math.ceil(s.hull)} of ${s.maxHull}`, 'mend', cost ? (pay && pay < cost ? `Part mend ${money(pay)}` : money(cost)) : 'Sound', pay > 0)}${ITEMS.map((i) =>
        row(`${i.name} <em>x${s.items[i.id]}</em>`, i.about, `item:${i.id}`, s.items[i.id] >= MAX_ITEMS ? 'Full' : money(i.price), s.items[i.id] < MAX_ITEMS && s.cash >= i.price),
      ).join('')}`;
    }
    return `<h2>Workshop</h2>${cash}${UPGRADES.map((u) => {
      const tier = s.levels[u.id];
      const cost = s.upgradeCost(u.id);
      const now = u.show(tierValue(u.id, tier));
      return row(`${u.name} <em>${tier + 1}/6</em>`, cost === null ? now : `${now} → ${u.show(tierValue(u.id, tier + 1))}`, `up:${u.id}`, cost === null ? 'Best' : money(cost), cost !== null && s.cash >= cost);
    }).join('')}`;
  }

  function openShop(id: BuildingId) {
    const html = () => `${shopHtml(id)}<div class="actions" style="margin-top:16px"><button class="btn small secondary" data-action="close">Leave</button></div>`;
    openModal(html(), (action, el) => {
      const s = sim;
      if (!s || action === 'close') return closeModal();
      const [what, which] = action.split(':');
      let done = false;
      if (what === 'fill') done = s.fill();
      else if (what === 'mend') done = s.mend();
      else if (what === 'item') done = s.buyItem(which as ItemId);
      else if (what === 'up') done = s.upgrade(which as UpgradeId);
      else if (what === 'sell') {
        const got = s.sell();
        progress.earned += got;
        done = got > 0;
      }
      if (!done) return;
      if (what === 'sell' || what === 'up') sfx.chime();
      else sfx.blip();
      save();
      updateHud();
      // Redraw in place, keeping the scroll.
      const card = el.closest<HTMLElement>('.card');
      if (card) card.innerHTML = html();
    });
  }

  // ---------- Cards ----------
  function showTowed(ev: Extract<DigEvent, { type: 'towed' }>) {
    const lost = [ev.lost ? `the ${ev.lost} ore in your hold` : '', ev.relic ? 'the relic, which is back where it was' : ''].filter(Boolean);
    openModal(
      `<h2>${ev.reason === 'fuel' ? 'Out of fuel' : 'Digger wrecked'}</h2>
       <p>You were towed to the surface${ev.fee ? ` for ${money(ev.fee)}` : ''}.${lost.length ? ` You lost ${lost.join(', and ')}.` : ''} Your upgrades, items and tunnels are safe.</p>
       <div class="actions"><button class="btn" data-action="close">Carry on</button></div>`,
      () => closeModal(),
      false,
    );
  }

  function showWon() {
    const s = sim!;
    const mins = Math.max(1, Math.round(s.time / 60));
    sfx.chime();
    openModal(
      `<h2>You brought up the relic!</h2>
       <div class="result-line"><b>${money(RELIC_PRIZE)}</b> prize</div>
       <p>It took ${mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`} in this mine. Keep digging here as long as you like, or start a new mine from the home screen.</p>
       <div class="actions"><button class="btn" data-action="close">Keep digging</button></div>`,
      () => closeModal(),
      false,
    );
  }

  new ResizeObserver(() => {
    if (sim) renderer.resize();
  }).observe(stage);

  // Hook for automated browser tests.
  (window as unknown as { __dig: unknown }).__dig = {
    get sim() {
      return sim;
    },
    get phase() {
      return phase;
    },
    progress,
  };

  return {
    id: 'dig',
    name: 'Deep Dig',
    tagline: 'Dig for ore, sell it, build a better digger and go deeper.',
    icon: digLogo,
    summary: () => ({ status: progress.bestDepth ? `Deepest ${progress.bestDepth} m` : progress.saved ? 'Mine started' : 'Start playing', stars: 0 }),
    enter: () => show('home'),
    leave: stop,
    resetProgress: () => {
      // Drop the open mine first, or leaving it would save it again.
      sim = null;
      resetDig(progress);
    },
    modalLocked: () => false,
  };
}
