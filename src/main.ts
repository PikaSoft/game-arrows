import './styles.css';
import { createArrows } from './games/arrows/ui';
import { createBeams } from './games/beams/ui';
import { createBricks } from './games/bricks/ui';
import { createBridges } from './games/bridges/ui';
import { createCages } from './games/cages/ui';
import { createCodes } from './games/codes/ui';
import { createCrates } from './games/crates/ui';
import { createDig } from './games/dig/ui';
import { createFall } from './games/fall/ui';
import { createFence } from './games/fence/ui';
import { createFlip } from './games/flip/ui';
import { createFruit } from './games/fruit/ui';
import { createGlider } from './games/glider/ui';
import { createGobble } from './games/gobble/ui';
import { createHop } from './games/hop/ui';
import { createRaiders } from './games/raiders/ui';
import { createRocks } from './games/rocks/ui';
import { createHole } from './games/hole/ui';
import { createIce } from './games/ice/ui';
import { createLanes } from './games/lanes/ui';
import { createLights } from './games/lights/ui';
import { createLines } from './games/lines/ui';
import { createLoop } from './games/loop/ui';
import { createMerge } from './games/merge/ui';
import { createMines } from './games/mines/ui';
import { createNumbers } from './games/numbers/ui';
import { createPairs } from './games/pairs/ui';
import { createPegs } from './games/pegs/ui';
import { createPicture } from './games/picture/ui';
import { createTents } from './games/tents/ui';
import { createTones } from './games/tones/ui';
import { createTumble } from './games/tumble/ui';
import { createWords } from './games/words/ui';
import { createApart } from './games/apart/ui';
import { createYarn } from './games/yarn/ui';
import { createPipes } from './games/pipes/ui';
import { createSandglass } from './games/sandglass/ui';
import { createShapes } from './games/shapes/ui';
import { createSnakeGame } from './games/snake/ui';
import { createSqueeze } from './games/squeeze/ui';
import { createStars } from './games/stars/ui';
import { createStack } from './games/stack/ui';
import { createSweets } from './games/sweets/ui';
import { createPins } from './games/pins/ui';
import { createBubbles } from './games/bubbles/ui';
import { createSlings } from './games/slings/ui';
import { createScrews } from './games/screws/ui';
import { HELP } from './games/help';
import { GameModule, Shell } from './games/types';
import { hubLogo, starIcon } from './shared/icons';
import { loadSettings, orderByFavourites, saveSettings, toggleFavourite } from './shared/settings';
import { Sfx, vibrate } from './shared/sfx';
import { applyTheme, resolveTheme, Theme, THEME_ORDER, themeLabel } from './shared/themes';
import { startUpdateCheck } from './shared/updateCheck';

const settings = loadSettings();
const sfx = new Sfx();
sfx.enabled = settings.sound;

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const app = $('#app');

app.innerHTML = `
  <section class="screen hub" id="hub">
    <div class="hub-head">
      <div class="logo">${hubLogo}</div>
      <h1>Pocket Puzzles</h1>
      <p>Pick a puzzle. Your progress in each one is saved on this device.</p>
    </div>
    <div class="game-cards" id="game-cards"></div>
    <button class="btn secondary" id="hub-settings">Settings</button>
  </section>
  <div class="modal" id="modal" hidden><div class="card" id="card"></div></div>
  <div class="toast" id="toast"></div>
`;

// ---------- Theme ----------
let theme = resolveTheme(settings.theme);
applyTheme(theme);
const themeListeners: ((t: Theme) => void)[] = [];
function setTheme(id: string) {
  settings.theme = id;
  saveSettings(settings);
  theme = resolveTheme(id);
  applyTheme(theme);
  for (const fn of themeListeners) fn(theme);
}
try {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (settings.theme === 'auto') setTheme('auto');
  });
} catch {
  /* old browsers */
}

// ---------- Toast & modal ----------
let toastTimer = 0;
function toast(msg: string) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 1600);
}

function openModal(html: string, onClick: (action: string, el: HTMLElement) => void, dismissable = true) {
  const modal = $('#modal');
  const card = $('#card');
  card.innerHTML = html;
  modal.hidden = false;
  // A card that scrolled last time it was open would otherwise reopen part way down.
  card.scrollTop = 0;
  modal.onclick = (e) => {
    if (e.target === modal && dismissable) closeModal();
  };
  card.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (b) onClick(b.dataset.action!, b);
  };
}
function closeModal() {
  $('#modal').hidden = true;
}
const modalOpen = () => !$('#modal').hidden;

// ---------- Screens & routing ----------
function show(id: string) {
  for (const s of app.querySelectorAll('.screen')) s.classList.toggle('active', s.id === id);
}

const games: GameModule[] = [];
let activeGame: GameModule | null = null;

function goHub() {
  if (location.hash && location.hash !== '#/') location.hash = '#/';
  else route();
}

function route() {
  const id = location.hash.replace(/^#\/?/, '').split('/')[0];
  const game = games.find((g) => g.id === id) ?? null;
  closeModal();
  if (activeGame && activeGame !== game) activeGame.leave();
  activeGame = game;
  if (game) game.enter();
  else {
    renderHub();
    show('hub');
  }
}

function renderHub() {
  // Alphabetical by name, with starred favourites (also alphabetical) at the top.
  const byName = [...games].sort((a, b) => a.name.localeCompare(b.name));
  $('#game-cards').innerHTML = orderByFavourites(byName, settings.favourites)
    .map((g) => {
      const s = g.summary();
      const fav = settings.favourites.includes(g.id);
      return `<div class="game-card-wrap">
        <button class="game-card" data-game="${g.id}">
          <span class="game-icon">${g.icon}</span>
          <span class="game-text">
            <b>${g.name}</b>
            <span class="tagline">${g.tagline}</span>
            <span class="game-status">${s.status}${s.stars ? ` · ${starIcon(true)} ${s.stars}` : ''}</span>
          </span>
        </button>
        <button class="fav-toggle" data-fav="${g.id}" aria-pressed="${fav}"
          aria-label="${fav ? 'Remove' : 'Add'} ${g.name} ${fav ? 'from' : 'to'} favourites">${starIcon(fav)}</button>
      </div>`;
    })
    .join('');
}

$('#game-cards').addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const f = target.closest<HTMLElement>('[data-fav]');
  if (f) {
    const id = f.dataset.fav!;
    const on = toggleFavourite(settings, id);
    saveSettings(settings);
    renderHub();
    const name = games.find((g) => g.id === id)?.name ?? '';
    toast(on ? `${name} added to favourites` : `${name} removed from favourites`);
    // Keep focus on the same game's star after the list is redrawn.
    $<HTMLElement>(`[data-fav="${id}"]`)?.focus();
    return;
  }
  const c = target.closest<HTMLElement>('[data-game]');
  if (!c) return;
  sfx.unlock();
  location.hash = `#/${c.dataset.game}`;
});

// ---------- Settings ----------
function openSettings() {
  const sw = (id: string, on: boolean) => `<button class="switch" role="switch" data-action="${id}" aria-checked="${on}"></button>`;
  const opts = THEME_ORDER.map((id) => `<option value="${id}" ${id === settings.theme ? 'selected' : ''}>${themeLabel(id)}</option>`).join('');
  // Only the game being played can be reset from here. On the home screen there's no game
  // open, so say where to find the reset instead of listing every game.
  const resets = activeGame
    ? `<button class="btn small secondary" data-action="reset" data-game="${activeGame.id}">Reset ${activeGame.name}</button>`
    : '<p class="setting-note">To reset a game\'s progress, open its settings from inside the game.</p>';
  const extra = activeGame?.settings?.();
  openModal(
    `<h2>Settings</h2>
     <div class="setting"><span>Sound</span>${sw('sound', settings.sound)}</div>
     <div class="setting"><span>Vibration</span>${sw('haptics', settings.haptics)}</div>
     <div class="setting"><span>Colours</span><select class="select" id="theme-select">${opts}</select></div>
     ${extra?.html ?? ''}
     <div class="actions" style="margin-top:18px">
       <button class="btn small" data-action="close">Done</button>
       <div class="row">${resets}</div>
     </div>`,
    (action, el) => {
      if (action === 'sound' || action === 'haptics') {
        settings[action] = !settings[action];
        el.setAttribute('aria-checked', String(settings[action]));
        sfx.enabled = settings.sound;
        saveSettings(settings);
        if (action === 'haptics' && settings.haptics) vibrate(30);
      } else if (action === 'reset') {
        const g = games.find((x) => x.id === el.dataset.game)!;
        if (el.dataset.confirm) {
          g.resetProgress();
          closeModal();
          toast(`${g.name} progress reset`);
          route();
        } else {
          el.dataset.confirm = '1';
          el.textContent = `Tap again to erase ${g.name} progress`;
          el.classList.add('danger');
        }
      } else if (action === 'close') closeModal();
    },
  );
  $<HTMLSelectElement>('#theme-select').addEventListener('change', (e) => setTheme((e.target as HTMLSelectElement).value));
  extra?.bind($('#card'));
}
$('#hub-settings').addEventListener('click', openSettings);

// ---------- How to play ----------
const escapeHtml = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The open game's rules and tutorial tips. Real-time games pause while a card is open. */
function openHelp() {
  if (!activeGame) return;
  const h = HELP[activeGame.id];
  if (!h) return;
  openModal(
    `<h2>How to play</h2>
     <p class="help-goal">${escapeHtml(h.goal)}</p>
     <ul class="help-tips">${h.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
     <div class="actions"><button class="btn small" data-action="close">Got it</button></div>`,
    (action) => {
      if (action === 'close') closeModal();
    },
  );
}
// Every game has a ? button in its top bar and a How to play button on its home screen.
app.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-help]')) openHelp();
});

// ---------- Games ----------
const shell: Shell = {
  app,
  sfx,
  settings,
  theme: () => theme,
  onTheme: (fn) => themeListeners.push(fn),
  setTheme,
  cycleTheme: () => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(settings.theme) + 1) % THEME_ORDER.length];
    setTheme(next);
    toast(themeLabel(next));
  },
  show,
  goHub,
  toast,
  openModal,
  closeModal,
  modalOpen,
  openSettings,
  vibrate: (p) => {
    if (settings.haptics) vibrate(p);
  },
};

games.push(
  createArrows(shell),
  createSandglass(shell),
  createSnakeGame(shell, 'classic'),
  createSnakeGame(shell, 'trails'),
  createSqueeze(shell),
  createPipes(shell),
  createLines(shell),
  createCrates(shell),
  createLights(shell),
  createIce(shell),
  createPicture(shell),
  createNumbers(shell),
  createTents(shell),
  createMines(shell),
  createBricks(shell),
  createStack(shell),
  createLanes(shell),
  createMerge(shell),
  createWords(shell),
  createStars(shell),
  createLoop(shell),
  createFruit(shell),
  createRaiders(shell),
  createCodes(shell),
  createBeams(shell),
  createTones(shell),
  createBridges(shell),
  createShapes(shell),
  createPairs(shell),
  createCages(shell),
  createPegs(shell),
  createTumble(shell),
  createFlip(shell),
  createFence(shell),
  createGlider(shell),
  createHop(shell),
  createFall(shell),
  createGobble(shell),
  createRocks(shell),
  createHole(shell),
  createSweets(shell),
  createPins(shell),
  createYarn(shell),
  createBubbles(shell),
  createSlings(shell),
  createScrews(shell),
  createApart(shell),
  createDig(shell),
);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalOpen() && !activeGame?.modalLocked?.()) closeModal();
});
window.addEventListener('hashchange', route);

(window as unknown as { __shell: unknown }).__shell = { settings, games };

route();
startUpdateCheck();
