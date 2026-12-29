# Game ideas

Ideas for new games in Pocket Puzzles, with notes on how to build each one in this
codebase. Every game here suits how the collection already works: one-thumb play on a
phone, level N built from N as the seed, a solver that proves each board can be
finished and measures its difficulty, and stars, hints and best times kept per game.

The names are working titles. Every game is a general genre, so build original rules
and art for each one and don't copy a specific existing game.

## Contents

| # | Game | Kind | Fit | Effort | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | ~~[Pipe Link](#1-pipe-link)~~ | Rotate tiles | Closest | Small | **Built** (`src/games/pipes/`) |
| 2 | ~~[Colour Lines](#2-colour-lines)~~ | Join dots | Closest | Medium | **Built** (`src/games/lines/`) |
| 3 | ~~[Crate Push](#3-crate-push)~~ | Push puzzle | Closest | Medium to large | **Built** (`src/games/crates/`) |
| 4 | ~~[Light Switch](#4-light-switch)~~ | Toggle grid | Closest | Small | **Built** (`src/games/lights/`) |
| 5 | ~~[Ice Slide](#5-ice-slide)~~ | Slide to exit | Closest | Small | **Built** (`src/games/ice/`) |
| 6 | ~~[Picture Grid](#6-picture-grid)~~ | Deduction | Logic | Medium | **Built** (`src/games/picture/`) |
| 7 | ~~[Number Place](#7-number-place)~~ | Deduction | Logic | Medium | **Built** (`src/games/numbers/`) |
| 8 | ~~[Tents and Trees / Star Battle](#8-tents-and-trees--star-battle)~~ | Deduction | Logic | Medium | **Both built** (`src/games/tents/`, `src/games/stars/`) |
| 9 | ~~[Hidden Mines](#9-hidden-mines)~~ | Deduction | Logic | Medium | **Built** (`src/games/mines/`) |
| 10 | ~~[Brick Breaker](#10-brick-breaker)~~ | Arcade | Arcade | Medium | **Built** (`src/games/bricks/`) |
| 11 | ~~[Stack Tower](#11-stack-tower)~~ | Arcade | Arcade | Small | **Built** (`src/games/stack/`) |
| 12 | ~~[Lane Dodger](#12-lane-dodger)~~ | Arcade | Arcade | Small to medium | **Built** (`src/games/lanes/`) |
| 13 | ~~[Merge Tiles](#13-merge-tiles)~~ | Endless | Number | Small | **Built** (`src/games/merge/`) |
| 14 | ~~[Word Grid](#14-word-grid)~~ | Word | Word | Medium to large | **Built** (`src/games/words/`) |
| 15 | ~~[Colour Loop](#15-colour-loop)~~ | Sort on a belt | Arcade | Medium | **Built** (`src/games/loop/`) |
| 16 | ~~[Fruit Drop](#16-fruit-drop)~~ | Drop and merge | Arcade | Small to medium | **Built** (`src/games/fruit/`) |
| 17 | ~~[Star Raiders](#17-star-raiders)~~ | Shoot the formation | Arcade | Small to medium | **Built** (`src/games/raiders/`) |
| 18 | ~~[Island Bridges](#18-island-bridges)~~ | Deduction | Logic | Medium | **Built** (`src/games/bridges/`) |
| 19 | ~~[Mirror Beam](#19-mirror-beam)~~ | Rotate tiles | Closest | Small | **Built** (`src/games/beams/`) |
| 20 | ~~[Shape Fit](#20-shape-fit)~~ | Place pieces | Endless | Small | **Built** (`src/games/shapes/`) |
| 21 | ~~[Fence Loop](#21-fence-loop)~~ | Deduction | Logic | Medium to large | **Built** (`src/games/fence/`) |
| 22 | ~~[Layer Pairs](#22-layer-pairs)~~ | Match free tiles | Closest | Medium | **Built** (`src/games/pairs/`) |
| 23 | ~~[Two Tones](#23-two-tones)~~ | Deduction | Logic | Small | **Built** (`src/games/tones/`) |
| 24 | ~~[Peg Jump](#24-peg-jump)~~ | Jump puzzle | Closest | Small | **Built** (`src/games/pegs/`) |
| 25 | ~~[Tumble Block](#25-tumble-block)~~ | Roll puzzle | Closest | Small to medium | **Built** (`src/games/tumble/`) |
| 26 | ~~[Cave Glider](#26-cave-glider)~~ | One-tap flyer | Arcade | Small | **Built** (`src/games/glider/`) |
| 27 | ~~[Code Breaker](#27-code-breaker)~~ | Guess the code | Logic | Small | **Built** (`src/games/codes/`) |
| 28 | ~~[Pair Flip](#28-pair-flip)~~ | Memory | Casual | Small | **Built** (`src/games/flip/`) |
| 29 | ~~[Cage Sums](#29-cage-sums)~~ | Deduction | Logic | Medium | **Built** (`src/games/cages/`) |
| 30 | ~~[Sweet Swap](#30-sweet-swap)~~ | Match three | Casual | Medium | **Built** (`src/games/sweets/`) |
| 31 | ~~[Pin Drop](#31-pin-drop)~~ | Physics puzzle | Casual | Medium | **Built** (`src/games/pins/`) |
| 32 | ~~[Loose Thread](#32-loose-thread)~~ | Colour sorting | Casual | Large | **Built** (`src/games/yarn/`) |
| 33 | ~~[Bubble Pop](#33-bubble-pop)~~ | Aim and match | Casual | Medium | **Built** (`src/games/bubbles/`) |
| 34 | ~~[Chick Flick](#34-chick-flick)~~ | Slingshot | Casual | Large | **Built** (`src/games/slings/`) |
| 35 | ~~[Unscrewed](#35-unscrewed)~~ | Physics puzzle | Closest | Large | **Built** (`src/games/screws/`) |
| 36 | ~~[Take Apart](#36-take-apart)~~ | Colour sorting | Casual | Large | **Built** (`src/games/apart/`) |
| 37 | ~~[Deep Dig](#37-deep-dig)~~ | Mining and upgrades | Arcade | Large | **Built** (`src/games/dig/`) |

Effort is a rough guide next to Squeeze: small is under half of its code, large is
more than all of it.

**Top picks (second batch, 18 to 29)**

The first batch (1 to 17) is all built. Of the new ideas:

- **Mirror Beam** and **Two Tones** cost the least: they reuse most of Pipe Link and
  Number Place.
- **Island Bridges** adds a kind of deduction the collection lacks (counting links
  between islands) and still plays with one thumb.
- **Shape Fit** is a calm endless game to sit beside Merge Tiles and Fruit Drop.
- **Layer Pairs** feels most like Arrow Escape (spot the free piece), and a solver can
  promise the deal never dead-ends.

---

## Adding any game: the common checklist

Every game below follows these steps. The per-game sections only cover what differs.

### 1. Folder

Copy the split Squeeze and Sandglass use:

```
src/games/<id>/
  core/types.ts        level and state types, Difficulty
  core/rules.ts        pure rules: legal moves, applying a move, win check
  core/solver.ts       search, returns the shortest or a rated solution
  core/difficulty.ts   TUTORIAL_COUNT, spec for level N, thresholds, rate()
  core/levels.ts       tutorials plus build<Name>Level(n)
  game/session.ts      one level being played: moves, undo, hints, stars
  game/storage.ts      progress in localStorage under "<id>.v1"
  game/levelWorker.ts  calls build<Name>Level in a worker
  render/renderer.ts   Canvas 2D drawing using the shared Theme
  ui.ts                screens, input, modals, exports create<Name>(shell): GameModule
```

`core/` must not touch the DOM, time or `Math.random`. That keeps it testable and the
same on every device.

### 2. Levels from the seed

- Use `Rng` from `src/shared/rng.ts`, seeded with the level number, for every random
  choice. Never use `Math.random` in `core/`.
- Hand-write the first few tutorial levels in `core/levels.ts`, then generate.
- Cap solver work by a count of states, not by time (as Squeeze does), so slow phones
  build the same board as fast ones.
- Build levels through `LevelSource` (`src/shared/levelSource.ts`) with a worker
  (`game/levelWorker.ts`) so big boards never freeze the screen.

### 3. Difficulty and stars

- Measure difficulty from the finished board, not its size, as Arrow Escape and Squeeze
  do. Put the thresholds in `core/difficulty.ts`, use the shared labels (Easy, Medium,
  Hard, Super Hard) and show the raw number when the label is hovered.
- For move-based puzzles use the house rule: par from the solver, three stars within
  par, two within par + 25%, one otherwise.
- Ramp the spec over roughly the first 30 to 45 levels, then vary it with the odd
  easier breather.

### 4. Hooking it up

- Export a `GameModule` (`src/games/types.ts`) from `ui.ts` and add one line to the
  `games.push(...)` list in `src/main.ts`. Add the route `#/<id>`.
- Add an icon to `src/shared/icons.ts` and use the shared theme colours so all themes
  and dark mode work.
- Use `shell.sfx`, `shell.vibrate`, `shell.toast` and `shell.openModal`; don't build
  your own.
- `leave()` must stop every timer and `requestAnimationFrame` loop.

### 5. Tests and docs

- Add `tests/<id>.test.ts` covering at least: the rules on small hand-made boards, the
  solver on a known puzzle, that levels 1 to 60 all build, are solvable and are the same
  when built twice, and storage round trips.
- Run `npm test` and `npm run build` before pushing.
- Add the game to the table at the top of `README.md`, give it its own section (rules,
  levels, how difficulty is measured), and list its storage key under Development.

---

## 1. Pipe Link

> **Built.** Pipe Link is in the collection (`src/games/pipes/`, route `#/pipes`). See the
> Pipe Link section of the README for how it ended up working. The main differences from
> the plan below: taps only turn clockwise, a long-press (or right-click) locks a tile,
> and the difficulty label is measured in waves of deduction like Arrow Escape's, since
> the edge rule alone solves almost every board and so could not tell them apart.
> Wrap-around boards are not built yet.

**Idea.** A grid of pipe tiles (straight, corner, T, cross, end caps). Tap a tile to
turn it 90 degrees. Connect the source to every outlet with no loose ends.

**Rules**

- Tap rotates clockwise. Optionally long-press rotates the other way.
- Solved when every tile connects only to matching neighbours and everything is joined
  to the source. Water fills the pipes live as they connect, which shows progress.
- Stars from par: the fewest taps needed (sum over tiles of turns from the start to the
  solved rotation).

**Generator**

1. Grow a random spanning tree over the grid from the source (randomised Prim's or a
   random walk). Tree edges become pipe openings; leaves are outlets.
2. Each cell's openings define its tile type.
3. Scramble: give each tile a random rotation. Make sure most tiles start wrong.
4. Check there is only one solution, because some tiles (straights, crosses) can look
   right in more than one way. Easiest: run the logic solver below; if it can't finish
   without guessing, reject and try again.

**Solver and difficulty**

- A constraint solver: for each tile keep the set of rotations that are still possible;
  an edge that faces the border must be closed; a tile's opening must match its
  neighbour's. Repeat until nothing changes.
- Difficulty: how many passes the solver needs, or how many tiles can't be fixed from
  their immediate neighbours alone. Bigger boards add a wrap-around mode later
  (edges join the far side) as a "Super Hard" twist.

**Rendering and input.** One tap per tile, no drag. Animate the rotation (about 120 ms)
and the water spreading.

**Watch out for.** Straight tiles have two rotations that look the same, and crosses
have four; count turns to the nearest correct one when working out par.

---

## 2. Colour Lines

> **Built.** Colour Lines is in the collection (`src/games/lines/`, route `#/lines`). See
> the Colour Lines section of the README for how it ended up working. The main
> differences from the plan below: cutting one long random path into pieces almost never
> gave a board with one solution, so the generator instead grows paths by joining
> neighbouring ones and never lets a path run alongside itself. Nearly every board made
> that way has exactly one solution. The label measures how many line ends you check for
> each one with only one way to go, like Arrow Escape's, rather than counting guesses.

**Idea.** Pairs of coloured dots on a grid. Draw a path between each pair. Paths can't
cross, and the finished board must cover every cell.

**Rules**

- Drag from a dot to draw; drawing over another colour's path cuts it back.
- Solved when every pair is joined and every cell is filled.
- Stars: no par needed. Three stars for no hints and no restarts, fewer for each hint.
  Best time is saved.

**Generator**

1. Fill the grid with random non-overlapping paths: start with a random Hamiltonian-ish
   walk (or start with every cell its own path and merge neighbours), then cut it into
   paths of length 3 or more.
2. Keep only the two ends of each path as dots.
3. Run the solver; keep only boards with exactly one solution. Many random boards have
   several, so expect lots of retries on bigger grids.

**Solver and difficulty**

- Backtracking search on paths with strong pruning: a cell with only one way in must
  be used that way, no isolated empty pocket, no colour cut off from its partner.
- Uniqueness: search for a second solution after the first; stop as soon as one is
  found.
- Difficulty: how many times the solver must guess (branch) before the forced moves
  finish it. Zero guesses is Easy.

**Rendering and input.** Thick rounded strokes; the cell under the finger shows a
glowing dot so the finger doesn't hide where you are. Snap to cell centres.

**Watch out for.** Uniqueness checking dominates generation time on 9x9 and up: cap
by solver states and fall back to a smaller board if needed, as Squeeze does.

---

## 3. Crate Push

> **Built.** Crate Push is in the collection (`src/games/crates/`, route `#/crates`). See
> the Crate Push section of the README for how it ended up working. It follows the plan
> below closely. The main difference: rather than pulling crates at random and solving
> forward, the generator pulls backward from solved to every reachable position at
> once, which gives each position's exact par with no forward search. Rooms are cropped
> to their floor, and the label's extra-push count is always even (a crate that goes out
> of its way has to come back), so the bands are 0 to 2, 4 to 6, 8 to 10 and 12 or more.

**Idea.** A worker in a small warehouse pushes crates onto marked spots. Crates can only
be pushed, never pulled, one at a time.

**Rules**

- Swipe or tap a neighbouring cell to step; walking into a crate pushes it if the cell
  beyond is free.
- Tap any reachable floor cell to walk there along the shortest path (doesn't count as
  a move, only pushes count).
- Unlimited undo, as in Sandglass. Pushes count toward par even if undone.
- Stars from par on pushes.

**Generator** (build it backwards, like Arrow Escape)

1. Carve a room: random walls in a small grid, keep it connected.
2. Place crates on their targets.
3. Play backwards: the worker *pulls* crates around randomly for many steps. Every
   state reached by pulling can be solved by pushing in reverse, so the level is always
   solvable.
4. Score the result with the forward solver (below) and keep the hardest of several
   candidates, as Arrow Escape does.

**Solver and difficulty**

- Breadth-first search over (crate positions, worker region) where one move is one
  push. Treat the worker's position as "which connected area it can reach", which
  shrinks the search a lot.
- Prune dead states: a crate in a corner that isn't a target, or two crates side by
  side against a wall.
- Difficulty: pushes in the shortest solution minus the sum of crate-to-target
  distances (the extra work beyond the obvious), similar to Squeeze's "setup moves".

**Rendering and input.** Top-down tiles; animate the worker step by step when walking a
path. A "stuck" card (like Sandglass's) when the solver sees no way out from here.

**Watch out for.** Search size blows up with crate count. Keep 2 to 5 crates and rooms
of about 8x8; cap by states.

---

## 4. Light Switch

> **Built.** Light Switch is in the collection (`src/games/lights/`, route `#/lights`).
> See the Light Switch section of the README for how it ended up working. It follows the
> plan below, with two of the twists in: corner taps (from level 15) and three-step
> lights (from level 30). Whole-row taps are not built. Every board shape tried has at
> most 8 free choices, so the solver always finds the true fewest taps. Hints point at a
> tile rather than tapping it, and cost a star.

**Idea.** A grid of lights. Tapping one toggles it and its four neighbours. Turn every
light off.

**Rules**

- Stars from par: the fewest taps (from the solver). Tapping the same tile twice undoes
  it, so the shortest answer never taps a tile twice.
- Later twists: tapping toggles a different pattern (diagonals, a whole row), or three
  states that cycle instead of on and off.

**Generator**

1. Start from all off.
2. Tap a random set of tiles (using the seeded `Rng`). The resulting board is always
   solvable by tapping the same set.
3. Rate it with the solver; regenerate if par is too low for the level.

**Solver and difficulty**

- Solve exactly with linear algebra over GF(2) (Gaussian elimination on a matrix where
  each tap is a column). Where there is more than one solution, pick the one with
  fewest taps by trying the free variables (there are few).
- Difficulty: par, scaled by board size. "Light chasing" (solve row by row) works on
  any board, so the label measures length more than insight; add the pattern twists to
  keep later levels fresh.

**Rendering and input.** One tap per tile; a ripple animation to the neighbours.

**Watch out for.** Some grid sizes (e.g. 4x4, 5x5) have boards with no solution. That
can't happen here because boards are built by tapping, but keep the generator that way.

---

## 5. Ice Slide

> **Built.** Ice Slide is in the collection (`src/games/ice/`, route `#/ice`). See the
> Ice Slide section of the README for how it ended up working. It follows the plan
> below, with holes (from level 12) and two pucks that slide together (from level 25).
> One-way arrows and keys and doors are not built. A puck that slides over a hole wastes
> the swipe rather than ending the level, so nothing can fail. Each puck has its own
> flag and must stop exactly on it.

**Idea.** A token on an icy grid slides in the swiped direction until it hits a wall or
a rock. Reach the exit.

**Rules**

- Swipe to slide. Optional later pieces: holes that end the level, one-way arrows,
  keys and locked doors, or several tokens moving together on the same swipe.
- Stars from par: the fewest swipes.

**Generator**

1. Scatter rocks at random on a grid with a border.
2. Breadth-first search from the start over stopping points; pick as the exit the
   reachable cell with the longest shortest path (or one of the longest).
3. Reject boards where par is outside the target for the level.

**Solver and difficulty**

- Plain breadth-first search over stopping cells, four moves each. Tiny state space,
  so it's instant even on big boards.
- Difficulty: par, plus how many "dead" stopping cells (from which the exit can't be
  reached) are near the start. Dead ends punish the obvious first move.

**Rendering and input.** Reuse Snake's swipe input (`src/games/snake/input/swipe.ts`).
Animate the slide with a short ease-out.

**Watch out for.** With multiple tokens the state space grows fast; keep it to two.

---

## 6. Picture Grid

> **Built.** Picture Grid is in the collection (`src/games/picture/`, route `#/picture`).
> See the Picture Grid section of the README for how it ended up working. It follows the
> plan below, with hearts and a Fill / Cross switch instead of tapping to cycle, since
> every mark is checked at once and can't be changed. Boards stop at 12x13, which fits a
> phone without zooming, so the zoom camera wasn't needed. There are 13 hand-drawn
> pictures (3 tutorials and 10 for every tenth level); two of the first drafts (a rocket
> and a key) turned out to have more than one answer and were redrawn or replaced.

**Idea.** A grid with number clues on each row and column giving the runs of filled
cells in order. Fill cells to reveal a picture.

**Rules**

- Tap to fill, tap again to mark as empty (an X), tap again to clear. Drag to paint a
  line in one go.
- Mistakes: either check against the answer and cost a heart (like Arrow Escape), or
  allow free play with a check button. Hearts fit the collection better.
- Stars from hearts left, like Arrow Escape. Best time is saved.

**Generator**

- Two options: generated random pictures, or a hand-drawn set of pictures. Random
  pictures are less satisfying, so a mix works best: tutorials and every tenth level
  from a small hand-made set in `core/levels.ts`, the rest generated.
- Random: fill cells with a smoothed noise pattern (so it looks like blobs, not static)
  at 50 to 60 percent density.
- Keep only boards the line solver can finish without guessing.

**Solver and difficulty**

- Line solver: for each row or column, list every placement of the runs that matches
  what's known, and mark cells that are the same in all of them. Repeat across rows and
  columns until nothing changes. If the grid is complete, it's solvable without
  guessing.
- Difficulty: the number of passes needed, and how many cells needed overlap with
  information from a crossing line (rather than being forced by a single line).

**Rendering and input.** The clues take space on a small screen: use the zoom and pan
camera from Arrow Escape (`src/games/arrows/render/camera.ts`) for boards over 10x10.
Grey out a clue once its line is done.

**Watch out for.** Listing placements naively is slow for 20-cell lines; use the
standard left-most and right-most placement trick or a small dynamic programme.

---

## 7. Number Place

> **Built.** Number Place is in the collection (`src/games/numbers/`, route `#/numbers`).
> See the Number Place section of the README for how it ended up working. It follows the
> plan below, with 6x6 boards as the quick variant (extra regions are not built). Puzzles
> that need triples or X-wings turned out too rare to find by random removal, so the top
> tier starts at naked and hidden pairs. Clues come out in mirrored pairs at first, then
> one at a time on later tries, which leaves more room for hard puzzles.

**Idea.** A 9x9 grid split into nine 3x3 boxes. Fill digits 1 to 9 so each row, column
and box holds each digit once.

**Rules**

- Tap a cell, then a digit. Pencil marks mode for small candidate digits.
- Hearts for wrong digits, as with Picture Grid. Hints reveal one cell, preferring one
  the next technique would find.
- Stars from hearts left. Later variants: 6x6 for quick play, or extra regions.

**Generator**

1. Build a full valid grid: backtracking with the seeded `Rng` picking the digit order.
2. Remove clues one at a time in random order, keeping each removal only if the puzzle
   still has exactly one solution.
3. Rate with the technique solver and keep the board if it matches the level's target.

**Solver and difficulty**

- Two solvers: a fast backtracking one (bitmasks) for checking uniqueness, and a
  "human" one that applies techniques in order of difficulty (single candidates,
  hidden singles, pairs, pointing, X-wing and so on).
- Difficulty: the hardest technique needed. That matches how players feel difficulty
  better than clue count does.

**Rendering and input.** Big digit pad under the board; highlight the row, column, box
and all cells with the same digit.

**Watch out for.** Generating hard puzzles takes many attempts. Cap by solver work and
accept the closest match.

---

## 8. Tents and Trees / Star Battle

> **Star Battle is built too** (`src/games/stars/`, route `#/stars`). Randomly grown
> regions almost never give one answer, so the generator repairs them: while a second
> answer exists, it hands one of that answer's stars to a neighbouring region (the
> intended stars never move). It uses Picture Grid's controls (a Star / Dot switch,
> painting and long press), and squares round a star and the rest of a finished row,
> column or region fill with dots by themselves. One star each on 5x5 to 9x9 grids; two
> each on 10x10 from level 35.
>
> **Tents and Trees is built** (`src/games/tents/`, route `#/tents`). See the Tents and Trees section of the README for how it ended up
> working. It plays like Picture Grid (a Tent / Grass switch, hearts, finished lines fill
> themselves). Squares with no tree beside them, and rows or columns with no tents,
> start as grass. Uniqueness is checked by a backtracking search over the squares beside
> trees (with a tent-to-tree pairing check at the end), and boards are kept only if a
> reasoning solver can finish them without guessing. Star Battle could reuse the same
> UI and the wave-based rating.

Two small-grid logic games that play well in short sessions. Build one first; they can
share most of the code.

**Tents and Trees.** Place a tent next to each tree (up, down, left or right). Tents
never touch each other, even diagonally. Numbers on each row and column say how many
tents it holds.

**Star Battle.** The grid is split into regions. Place stars so each row, column and
region has exactly one (or two, on bigger boards), and no two stars touch.

**Rules (both)**

- Tap to place, tap again to mark empty, tap again to clear.
- Hearts for wrong placements, or a free check button; stars from hearts left.

**Generator**

- Tents: place tents at random (not touching), give each a tree next to it, compute row
  and column counts, then check uniqueness.
- Star Battle: place stars first (a valid non-touching layout), grow random regions
  around each, then check uniqueness. Reshuffle region borders until it's unique.

**Solver and difficulty**

- A deduction solver much like Picture Grid's: apply simple rules repeatedly (a full
  row's other cells are empty, a region with one free cell must be a star, cells next
  to a star are empty), then pairs and region overlaps.
- Difficulty: the hardest rule needed, as in Number Place.

**Watch out for.** Uniqueness again dominates generation time; keep boards 6x6 to 10x10.

---

## 9. Hidden Mines

> **Built.** Hidden Mines is in the collection (`src/games/mines/`, route `#/mines`). See
> the Hidden Mines section of the README for how it ended up working. Instead of a
> pulsing start square, the start area opens by itself, so there is no first tap to get
> wrong. Long press flags (the same gesture as Picture Grid's cross), with a Reveal /
> Flag switch for those who prefer taps, and tapping a number whose mines are flagged
> opens the rest around it. Boards that would need a guess are simply rejected, which
> was fast enough that moving mines wasn't needed.

**Idea.** A grid hides mines. Revealing a cell shows how many of its eight neighbours
are mines. Reveal every safe cell. The selling point: every board can be finished
without guessing.

**Rules**

- Tap to reveal, long-press to flag. The first tap is always safe and opens an area.
- Hitting a mine costs a heart (instead of ending the game). Stars from hearts left.
- Best time is saved.

**Generator**

1. Fix the first tap position for the level (from the seed), so level N is the same
   for everyone.
2. Place mines at random, leaving the first tap and its neighbours clear.
3. Run the no-guess solver from the first tap. If it gets stuck, move a mine near the
   stuck frontier or reject and try again.

**Solver and difficulty**

- Simple rules first (a number equal to its covered neighbours means all are mines; a
  number equal to its flags means the rest are safe). Then subset rules between two
  numbers. Then, if needed, a small exact search over the frontier.
- Difficulty: how often the solver needs subset rules or frontier search rather than
  the simple rules, plus mine density.

**Rendering and input.** Long-press must not conflict with page scroll or zoom; reuse
the gesture handling from `src/games/arrows/input/gestures.ts`. A flag/reveal toggle
button helps players who dislike long-press.

**Watch out for.** Because the first tap is fixed, show where to start (a pulsing cell)
so the player doesn't tap elsewhere and lose a heart.

---

## 10. Brick Breaker

> **Built.** Brick Breaker is in the collection (`src/games/bricks/`, route `#/bricks`).
> See the Brick Breaker section of the README for how it ended up working. It follows the
> plan below. Two things the plan didn't foresee: at first a level took a simulated
> player three to six minutes, so walls were capped at six rows and the ball sped up;
> and a brick boxed in between steel and the side wall could take ages to reach, so
> steel is never placed where it would do that. The "sealed off" check also had to allow
> for the wall spanning the full width (the ball only gets in from below, or over the top
> once it breaks through). Instead of a fixed time step per frame, the sim runs at 240
> small steps a second, which is enough that the ball can't skip through a brick.

**Idea.** A paddle at the bottom, a ball, and rows of bricks. Clear every brick in each
numbered level.

**Rules**

- Drag anywhere to move the paddle. Three lives per level, and stars from lives left
  (like hearts in Arrow Escape). Losing every life means trying the level again, as a
  crash does in Snake Trails.
- Bricks that take several hits, unbreakable bricks, and later power-ups (wider paddle,
  slower ball, multi-ball).

**Generator**

- Layouts from the seed: symmetrical patterns look best, so generate half the grid and
  mirror it. Raise rows, hit counts and ball speed with the level number.
- No solver needed; instead check a level has no brick that's sealed off by unbreakable
  ones.

**Simulation.** Put the physics in `core/sim.ts` with a fixed time step, as Snake does
with `step()`. The UI loop runs `step()` as many times as needed per frame, so the game
plays the same at 60 Hz and 120 Hz. Use swept collision (move the ball along its path,
not by jumps) so fast balls don't pass through bricks.

**Difficulty.** Ball speed, brick count and the share of tough bricks, blended like
Snake Trails' label.

**Watch out for.** Ball angles that go almost flat bounce forever; clamp the angle off
the paddle.

---

## 11. Stack Tower

> **Built.** Stack Tower is in the collection (`src/games/stack/`, route `#/stack`). See
> the Stack Tower section of the README for how it ended up working. It follows the plan
> below, including reading the block's position at the tap's own timestamp. The block's
> position is a function of time since it appeared, so the rules stay pure and the tests
> can drop it at exact spots. It uses a flat side view.

**Idea.** A block slides back and forth above the tower. Tap to drop it. Any part hanging
over the block below is cut off and falls. The tower gets narrower as you miss.

**Rules**

- Endless with a best score (height), like Snake. A near-perfect drop (within a few
  pixels) snaps to perfect, and a streak of perfect drops grows the block back a little.
- The slide speeds up slowly with height.

**Generator.** None needed. Use `Rng` seeded per run only for colours and which side
the block enters from.

**Simulation.** A tiny `core/sim.ts`: the moving block's position and width, the stack,
and `drop()` which returns the new width and the cut-off piece. Keep timing in the UI
and the rules pure, so tests can call `drop()` at given positions.

**Rendering.** Side view or a slight isometric view. The camera scrolls up as the tower
grows. The falling cut-off piece is a nice touch with a short gravity animation.

**Watch out for.** Taps on phones have some lag; measure the block's position at the
tap event's timestamp, not when the frame draws.

---

## 12. Lane Dodger

> **Built.** Lane Dodger is in the collection (`src/games/lanes/`, route `#/lanes`). See
> the Lane Dodger section of the README for how it ended up working. It follows the plan
> below, including the 80 ms grace window. Three things a planning test player turned
> up: each pattern has to be checked at the speed the player will be going when they
> reach it, not the speed when it's laid (it's laid 40 rows ahead, and speed rises); the
> runner's collision length has to be short enough that the generator's whole-row model
> holds; and 15 x 0.2 rounding up to 4 in floats.

**Idea.** A runner moves forward in three lanes. Swipe left or right to change lanes and
dodge obstacles; swipe up to jump low ones.

**Rules**

- Endless with a best distance, like Snake. Coins along the way for a second score.
- Speed rises slowly. Patterns of obstacles get tighter.

**Generator**

- Build the course in chunks from a list of hand-designed obstacle patterns, picked by
  `Rng`. Each chunk must leave at least one lane passable at the current speed; check
  this when the chunk is chosen (a tiny search over lane and time).

**Simulation.** Fixed step in `core/sim.ts`. Reuse Snake's swipe input.

**Rendering.** A simple top-down or low-angle 2D view on Canvas; no 3D needed.

**Watch out for.** A swipe that arrives just after a collision feels unfair; give a
short grace window (about 80 ms) for lane changes.

---

## 13. Merge Tiles

> **Built.** Merge Tiles is in the collection (`src/games/merge/`, route `#/merge`). See
> the Merge Tiles section of the README for how it ended up working. It first shipped with
> both twists below as the core rules (three-tile merges and stones); it now merges pairs
> (1, 2, 4, 8…) and keeps the stones, the 5x5 board and its own look. A game in progress
> is saved, so it can be continued. The daily board is not built.

**Idea.** A 4x4 grid of numbered tiles. Swipe to slide every tile; two equal tiles that
meet merge into their sum. A new tile appears after each move. Keep going as long as you
can.

**Rules**

- Endless with a best score and best tile. One undo per game, or a few "remove a tile"
  helpers, give a bit of mercy.
- Optional twist to make it our own: tiles that must merge three at a time, or blocker
  tiles that clear after a few moves.

**Generator.** New tiles come from `Rng` seeded per run. A "daily board" mode could seed
from the date so everyone plays the same game that day.

**Rules code.** `core/rules.ts` with `slide(grid, dir)` returning the new grid, score
gained and the moves for animation. Test it on hand-made grids for all four directions.

**Rendering.** Animate slides and merges (pop on merge). Reuse Snake's swipe input.

**Watch out for.** Each tile must merge only once per move (so 2, 2, 4 left gives 4, 4,
not 8).

---

## 14. Word Grid

> **Built.** Word Grid is in the collection (`src/games/words/`, route `#/words`). See the
> Word Grid section of the README for how it ended up working. The word list is the
> 12dicts 3of6game list (public domain, by Alan Beale), cleaned by
> `tools/build-words.mjs`. It's loaded only by the level builder, which runs in a worker:
> each level carries the words its grid holds, so the game screens never need the list.
> Two changes from the plan: the star targets are a share of the grid's words but capped
> (at most 10, 20 and 30 words), since 40% of 140 words in two minutes is out of reach;
> and the label comes from how many words the grid hides.

**Idea.** A 4x4 or 5x5 grid of letters. Trace words through touching letters before the
timer runs out.

**Rules**

- Drag through neighbouring letters to make a word of three or more letters; each cell
  once per word. Longer words score more.
- A round lasts about two minutes. Stars from the share of possible words found (e.g.
  10%, 25%, 40%).
- Levels from the seed, so everyone gets the same grid for level N.

**Generator**

1. Pick letters from a weighted bag (vowel balance matters) using `Rng`.
2. Find every word in the grid with a trie and a depth-first search.
3. Reject grids with too few words, or with none longer than five letters.

**Word list.** Needs a dictionary of common English words (about 50,000 to 80,000 words,
roughly 300 to 600 KB uncompressed). Load it lazily only when the game opens, and store
it as a compact trie or sorted list. Choose a word list with a licence that allows use
in a free game, and filter out offensive words.

**Difficulty.** Total words available and how many are long; fewer, longer words is
harder.

**Watch out for.** This is the only game that adds a large download. Keep it out of
the main bundle (dynamic `import()`), and say in the README where the word list came
from.

---

## 15. Colour Loop

> **Built.** Colour Loop is in the collection (`src/games/loop/`, route `#/loop`). See the
> Colour Loop section of the README for how it works.

**Idea.** A belt turns in a loop. Tap a column to tip a crate of cubes onto it; trays
below pick off the cubes of their own colour. Cubes nobody wants yet keep circling, and
a belt with no room left jams.

**What was learnt building it**

- It is real time, but everything happens on the step the belt moves a slot. That keeps
  the simulation exact, so undo can restore a snapshot and the solver can play the real
  belt instead of a simplified model of it.
- The solver only proves a careful solution (each tap waits for the belt to settle).
  Rushing is the player's risk to take.
- Every clear uses the same number of taps, so par moves cannot give stars. Stars come
  from undos used instead.
- Random play fails nearly every later level, so "share of random games that jam" is
  useless as a label. The share of taps that jam spreads the levels out properly.

---

## 16. Fruit Drop

> **Built.** Fruit Drop is in the collection (`src/games/fruit/`, route `#/fruit`). See the
> Fruit Drop section of the README for how it works.

**Idea.** Drop fruit into a bucket from the top. Fruit falls and pushes other fruit
about; two of the same kind that touch join into a bigger one. The game ends when the
bucket overflows.

**What was learnt building it**

- Discs are enough. Pushing overlapping pairs apart by weight, then a small bounce and
  some friction, gives a pile that settles in a few passes per step with no library.
- Friction has to turn the fruit as well as slow it, or the pile looks like it is sliding
  on ice. Landed fruit also needs a little rolling resistance, or it rolls along the
  floor for seconds.
- Fruit dropped on exactly the same spot balances in a tall column, which no real pile
  does. A nudge of a fraction of a pixel on each drop is enough to topple it.
- Tests that lean on where a pile ends up break when a constant changes. Putting fruit
  in place directly and testing one thing at a time holds up better.
- "Overflow" needs a pause before it counts (two seconds here), and must ignore fruit
  that is still falling, or a bounce ends the game.

## 17. Star Raiders

> **Built.** Star Raiders is in the collection (`src/games/raiders/`, route `#/raiders`).
> See the Star Raiders section of the README for how it works.

**Idea.** A formation of raiders marches side to side and steps down at each edge, firing
bolts. The player's ship slides along the bottom and shoots back. Endless waves, three
lives, a best score.

**What was learnt building it**

- On a phone, firing by itself is the right call: one thumb moves the ship and nothing
  else is asked of it. Two shots in flight at most keeps aiming worth doing.
- The ship moves with the finger rather than jumping under it (as in Brick Breaker), and
  sits well above the bottom, so the thumb never hides it or the bolts.
- Stepping the formation in jumps, faster as raiders fall, gives the familiar build-up
  of pressure with one timer and no per-raider motion.
- Shields as a grid of small cells are cheap to test against and wear away nicely; bolts
  take two cells, shots one.

---

## 18. Island Bridges

> **Built.** Island Bridges is in the collection (`src/games/bridges/`, route `#/bridges`).
> See the README for how it ended up working. The main differences from the plan below:
> it uses the hearts model of the other deduction games, so bridges are only ever added
> (wrong ones aren't built) and there is no third drag to remove a pair; bridges the
> board itself forbids are refused for free; a tap on the water builds too; and the
> label comes from the hardest of three steps (counting, isolation, trial and error)
> rather than counting passes. Big maps fit the screen without zoom so far.

**Idea.** Numbered islands sit on a grid. Join them with straight bridges, across or up
and down. Each number says how many bridges touch that island. Every island must end up
joined into one group.

**Rules**

- Drag from one island towards another in a straight line to lay a bridge. Dragging the
  same way again makes it a double bridge; a third drag removes it.
- At most two bridges between any pair of islands. Bridges never cross each other or
  pass over an island.
- An island turns solid when its count is met, and red if it goes over.
- Solved when every count is met and all islands are joined.
- Stars: mistakes are not possible to count fairly (players experiment), so use the
  Picture Grid rule: hints and checks used.

**Generator**

1. Scatter islands with `Rng` from `src/shared/rng.ts`: place the first, then grow by
   picking an existing island and a direction and dropping a new island at a random
   distance, adding a bridge (1 or 2) between them. Skip spots that would cross a bridge.
2. Add a few extra bridges between islands that already see each other, so the answer
   is not just a tree.
3. Each island's number is its bridge total. Throw away the bridges.
4. Run the logic solver; if it needs a guess, or finds a second answer, reject and try
   again.

**Solver and difficulty**

- Keep, for each pair of neighbouring islands, the set of bridge counts still possible
  (0, 1, 2). Rules: an island's remaining need must fit what its open neighbours can
  give; a 1 can never bridge to another 1 when that would cut the pair off; crossing
  bridges rule each other out; any choice that splits off a finished group is out.
- Difficulty: the number of passes needed and how often the "no closed group" rule had
  to be used, the same "waves of deduction" idea as Pipe Link.

**Rendering and input.** Islands as circles with the number; bridges as one or two
lines. A drag only has to head roughly the right way; snap to the nearest island in
that direction. Tap an island to light up its bridges.

**Watch out for.** Double bridges must be easy to tell from single ones at small sizes.
Big boards need the zoom and pan from Arrow Escape (`src/games/arrows/render/camera.ts`).

---

## 19. Mirror Beam

> **Built.** Mirror Beam is in the collection (`src/games/beams/`, route `#/beams`). See
> the Mirror Beam section of the README for how it ended up working. The main
> differences from the plan below: crystals that must be lit took the place of splitters
> and filters (they keep the solver simple and still make every mirror count), the
> solver is a search that decides mirrors only as beams reach them rather than Pipe
> Link's constraint passes, and boards may have up to three solutions, with par the
> cheapest.

**Idea.** Lamps around the edge shine coloured beams into a grid of angled mirrors. Tap
a mirror to turn it. Get every beam to the target of its colour.

**Rules**

- Mirrors are `/` or `\`; a tap flips one. Later levels add splitters (a beam goes on
  and also turns), fixed mirrors, walls, and filters that only let one colour through.
- Beams draw live, so the player sees the effect of each tap.
- Solved when every target is lit by its own colour and no target is lit by the wrong
  one.
- Stars from par: the fewest taps from the start position.

**Generator**

1. Place lamps and targets on the edge with `Rng`.
2. Lay a path for each beam through the grid, putting a mirror wherever it turns.
3. Fill some empty cells with decoy mirrors that the solution leaves alone or that must
   face a set way so they don't catch a beam.
4. Scramble about half the mirrors. Check with the solver that the answer is unique.

**Solver and difficulty**

- Reuse the shape of Pipe Link's solver: each mirror keeps its possible states; trace
  each beam as far as the fixed mirrors allow and rule out states that send a beam off
  the board or into the wrong target. Fall back to a capped search for splitters.
- Difficulty: passes needed, plus mirrors that two beams pass through (those are where
  the thinking is).

**Rendering and input.** One tap per cell, as in Pipe Link. Beams glow in the shared
theme colours; give each colour a pattern too (dashes, dots) for colour-blind play.

**Watch out for.** Beams can loop forever between mirrors; stop tracing when a cell and
direction repeats.

---

## 20. Shape Fit

> **Built.** Shape Fit is in the collection (`src/games/shapes/`, route `#/shapes`). See the
> README for how it ended up working. The main differences from the plan below: the
> fairness check goes further (each new set is checked to be placeable in full, not just
> for one piece fitting, for the whole game); there is one undo per game, as in Merge
> Tiles; and points are 10 x lines squared plus a streak bonus.

**Idea.** An 8 by 8 board and three pieces made of squares. Drag a piece onto the board.
A full row or column clears. When none of the three can fit anywhere, the game ends.

**Rules**

- Place all three pieces (in any order) and three new ones arrive.
- Points for each square placed and more for each line cleared; clearing several lines
  at once, or clearing on placements in a row, adds a bonus.
- Endless, with a best score, like Merge Tiles.

**Pieces.** A fixed set of shapes made of one to five squares, with no turning (that
keeps the thumb's job to one drag). Draw them with `Rng` seeded from the game's start,
weighted so big awkward pieces come less often early on.

**Fairness.** After each new set, check whether at least one piece fits. Optionally
bias the draw so a set where nothing fits is rare in the first minute.

**Rendering and input.** The piece lifts above the finger while dragging so the thumb
never hides where it will land, and the board shows a shadow of where it will go and
which lines would clear. Clearing lines flash and fade.

**Watch out for.** Save the game after every placement so leaving and coming back
continues it, as Merge Tiles does.

---

## 21. Fence Loop

> **Built.** Fence Loop is in the collection (`src/games/fence/`, route `#/fence`). See the
> README for how it ended up working. The main differences from the plan below: it uses
> the hearts model of the other deduction games, with a Fence / Cross switch (hold or
> drag as in Star Battle) instead of tapping to cycle; instead of a library of named
> patterns, the solver's third step is inside-and-outside reasoning, which covers most of
> them, with trial and error after it; and boards fit the screen without zoom (up to 8x10).

**Idea.** A grid of dots with some numbers between them. Draw one closed fence along the
lines between dots. Each number says how many of the four sides around it the fence
uses.

**Rules**

- Tap a line between two dots to put fence there; tap again to mark it "no fence" (a
  small cross); a third tap clears it. Dragging along dots draws several at once.
- The fence must be one loop with no branches and no crossings.
- Stars: hints and checks used, as in Picture Grid.

**Generator**

1. Grow a random shape of cells with `Rng` (one connected group with no holes); its
   outline is the loop.
2. Write the count for every cell, then remove clues one at a time while the logic
   solver can still finish.
3. Reject boards the solver can't finish without guessing.

**Solver and difficulty**

- Line states: fence, no fence, unknown. Rules: each dot has 0 or 2 fence lines; each
  clue's count; a loop that closes early, before all fence is joined, is not allowed.
- Add common patterns (two 3s side by side, a 3 in a corner, a 0 next to a 3) as rules
  so the solver thinks the way a player does.
- Difficulty: which rules were needed, and how many passes.

**Rendering and input.** Lines are thin, so make the tap target the whole band between
two dots. Use Colour Lines' path drawing (`src/games/lines/render/renderer.ts`) for the
fence.

**Watch out for.** The "one loop" rule is the hard part to check quickly; keep a
union-find of joined dots. Mis-taps on small boards are the biggest risk, so zoom and pan
from the start.

---

## 22. Layer Pairs

> **Built.** Layer Pairs is in the collection (`src/games/pairs/`, route `#/pairs`). See the
> README for how it ended up working. The main differences from the plan below: undo is
> free and unlimited, so stars come only from hints and shuffles; the HUD counts free
> tiles that have a match rather than pairs; layouts are generated (mirrored, with
> straddling upper layers) rather than picked from a list; and the label comes from the
> share of random playthroughs that get stuck. Piles fit the screen without zoom so far.

**Idea.** A pile of picture tiles stacked in layers. A tile is free when nothing lies on
top of it and it is open on its left or right. Tap two free tiles with the same picture
to take them away. Clear the pile.

**Rules**

- Tap one free tile, then a match. Tapping a covered tile gives a small shake.
- Three shuffles a level, if the player runs out of pairs.
- Hints: 3 per level, showing a pair that keeps the pile solvable.
- HUD: pairs free right now and tiles left (the same idea as Arrow Escape's free count).
- Stars: shuffles and hints used.

**Generator**

1. Pick a layout (a set of tile positions in layers) for level N.
2. Deal backwards: repeatedly take two positions that would be free in the current pile,
   put a matching pair there, and remove them. This guarantees a way through.
3. Mix the picture order a little with `Rng` so the safe order is not obvious.

**Solver and difficulty**

- A search over which free pair to take, capped by states; it proves solvable and
  counts "traps" (pairs that would leave the pile stuck).
- Difficulty: the share of moves at each step that lead to a dead end.

**Rendering and input.** Draw tiles with a slight offset per layer so depth is clear.
Free tiles are brighter. Big layouts use Arrow Escape's camera.

**Watch out for.** Pictures must be simple shapes in the shared theme colours, readable
at small size and in dark mode, and not copied from any traditional tile set.

---

## 23. Two Tones

> **Built.** Two Tones is in the collection (`src/games/tones/`, route `#/tones`). See the
> README for how it ended up working. The main differences from the plan below: it uses
> the hearts model of the other deduction games (every square checked straight away,
> stars from hearts, free hints) instead of hints and checks, input is a colour switch
> with hold and drag as in Star Battle rather than tapping to cycle, edge counters show
> what each line still needs, the first tutorial is 4x4, and trial and error is a fifth
> technique tier for the hardest boards.

**Idea.** Fill a square grid with two colours. No three of one colour in a row, each row
and column has as many of one colour as the other, and no two rows (or columns) are the
same.

**Rules**

- Tap an empty cell to cycle: colour A, colour B, empty. Given cells are locked.
- A rule broken shows on the row or column at once.
- Stars: hints and checks, as in Number Place.

**Generator**

1. Build a full valid grid with a seeded search (`Rng` decides the order of choices).
2. Remove cells while the logic solver can still finish uniquely.

**Solver and difficulty**

- Rules from easiest to hardest: a pair forces both ends; a gap between two of one
  colour is the other colour; a line with all of one colour used fills the rest; a
  line that would copy a finished line is ruled out.
- Difficulty: which rule was needed and how often. Sizes run 6, 8, 10, 12.

**Rendering and input.** Reuse Number Place's grid, selection and undo. Use two shapes
as well as two colours (filled circle, ring) so colour-blind players can play.

**Watch out for.** Odd sizes cannot balance, so keep sizes even.

---

## 24. Peg Jump

> **Built.** Peg Jump is in the collection (`src/games/pegs/`, route `#/pegs`). See the
> README for how it ended up working. The main differences from the plan below: hints
> (3 per level) cost a star; finishing with three or more pegs doesn't clear the level;
> and the label comes from the solver's search effort, since counting every reachable
> position (the planned measure) is far too slow on boards with 20 pegs.

**Idea.** Pegs sit in holes on a board. Jump a peg over a neighbour into an empty hole;
the jumped peg is removed. Finish with one peg left.

**Rules**

- Tap a peg, then a hole two steps away with a peg between. Or drag the peg there.
- Undo is free. Three stars for one peg left on the marked hole, two for one peg
  anywhere, one for finishing with two pegs.

**Generator**

- Early levels: small boards (triangles, crosses, odd shapes) built backwards from a
  single peg by doing jumps in reverse with `Rng`. That proves a solution exists.
- Later: bigger shapes and fewer obvious first moves.

**Solver and difficulty**

- A search capped by states, as Crate Push does (`src/games/crates/core/solver.ts`),
  with the board as a bit set and a seen-set for repeated positions.
- Difficulty: the share of positions reachable from the start that can still be won.
  A low share means many dead ends.

**Rendering and input.** Big holes, clear "can land here" dots when a peg is picked up.
Animate the jump in an arc.

**Watch out for.** The full classic board is huge for a phone search; keep the state cap
and stick to boards built backwards.

---

## 25. Tumble Block

> **Built.** Tumble Block is in the collection (`src/games/tumble/`, route `#/tumble`). See
> the README for how it ended up working. The main differences from the plan below: it is
> drawn flat from above, with the block's height shown by its raised top and side (no
> tilted view, so swipes always match the board's own axes); a fall wastes the move but
> keeps the block where it was instead of restarting the level; and split tiles are left
> out for now (two separate cubes would need their own moves and solver).

**Idea.** A tall block (one square by two) stands on a path of tiles floating over
nothing. Swipe to tip it over and roll it. Stand it upright on the hole to finish.

**Rules**

- Swipe tips the block one way. If any part ends up over nothing, it falls and the
  level restarts.
- Later tiles: weak tiles that break if the block stands upright on them, switches that
  open or close bridges, and split tiles that turn the block into two cubes for a few
  moves.
- Stars from par moves.

**Generator**

1. Lay a path of tiles with `Rng`, walking the block's own moves so the hole is reached.
2. Add side tiles and dead ends, then switches and weak tiles in later levels.
3. Run the solver; keep boards whose shortest answer is long for their size.

**Solver and difficulty**

- A breadth-first search over block position and pose (standing, lying across, lying
  up and down) plus switch states. This is the same shape as Ice Slide's solver.
- Difficulty: shortest path length against how many tiles there are, and how many times
  the answer has to move away from the hole.

**Rendering and input.** A simple tilted view drawn on the canvas (no 3D library), or
flat from above with a shadow for "standing". Swipe input from Ice Slide.

**Watch out for.** Diagonal swipes on a tilted view are confusing; map swipe directions
to the board's own axes and show arrows on the first levels.

---

## 26. Cave Glider

> **Built.** Cave Glider is in the collection (`src/games/glider/`, route `#/glider`). See
> the README for how it ended up working. The main differences from the plan below: the
> cave is a smooth random walk sampled every unit (not chunks), with its slope and bend
> capped from the glider's own climb, sink and speed rather than checked chunk by chunk;
> a test pilot flying 3,000 units on every seed is the passability check. Gems sit
> near the walls and only count towards bests, not a separate score.

**Idea.** A small glider flies through a cave that scrolls past. Hold to climb, let go
to sink. Don't touch the walls. Endless, with a best distance.

**Rules**

- One input only: finger down climbs, finger up sinks.
- The cave narrows and twists more the further you go. Stars or gems to collect add
  points but sit near the walls.
- One life; a run is short, so restarting is instant.

**Course.** Generate the cave in chunks from a seeded `Rng`, as Lane Dodger builds its
course (`src/games/lanes/core/course.ts`): the centre line wanders, the gap shrinks with
distance, and every chunk is checked to be passable at the glider's climb and sink rates.

**Rendering and input.** Fixed time step so every phone feels the same. Parallax rock
layers in the theme colours. Pause when the app is hidden or help opens.

**Watch out for.** Climb and sink speeds decide whether the game feels fair; make them
constants, test that every chunk can be passed, and keep the glider away from the left
edge so there is room to see what's coming.

---

## 27. Code Breaker

> **Built.** Code Breaker is in the collection (`src/games/codes/`, route `#/codes`). See
> the Code Breaker section of the README for how it ended up working. The main
> differences from the plan below: there is no guess limit (stars only), and par is the
> solver's average for the level's size rather than its count for the one code, since a
> single code can fall to a lucky guess.

**Idea.** A hidden row of coloured pegs. Make a guess; you are told how many pegs are the
right colour in the right place and how many are the right colour in the wrong place.
Find the code in as few guesses as you can.

**Rules**

- Pick colours for each slot and press Check. The answer appears as filled and hollow
  dots next to the row.
- Levels add slots (3 to 6), colours (4 to 8), and later allow repeated colours.
- A guess limit; stars from guesses used against par.

**Generator.** The code for level N comes from `Rng` seeded with N.

**Solver and difficulty**

- For small sizes, keep the list of codes still possible and pick the guess that leaves
  the fewest in the worst case. That gives par.
- Difficulty: par guesses and the size of the code space.
- Hints: show one code that still fits every answer so far.

**Rendering and input.** Colour pegs also carry a symbol for colour-blind play. Tap a
slot, then a colour, or tap colours in order to fill slots left to right.

**Watch out for.** The worst-case search gets slow at 6 slots and 8 colours; run it in
the level worker and cap the work.

---

## 28. Pair Flip

> **Built.** Pair Flip is in the collection (`src/games/flip/`, route `#/flip`). See the
> README for how it ended up working. The main differences from the plan below: swapped
> cards slide past each other in plain view (every third miss) rather than one card
> shuffling unseen; look-alike pictures share a shape and colour and differ in style;
> there is no timer bonus star (best times are kept instead); and par is three misses
> per four pairs.

**Idea.** Cards lie face down. Flip two at a time; a match stays up, a miss turns back.
Find every pair.

**Rules**

- Stars from misses against the number of pairs.
- Later levels: bigger grids, cards that look alike, a card that swaps places with
  another after every few misses, and a timer for a bonus star.

**Generator.** Deal with `Rng` seeded by the level number. No solver is needed; par is
a fixed number of misses per grid size.

**Rendering and input.** Flip animation about 200 ms. Pictures are simple shapes in the
theme colours. A short pause before a miss turns back, which the player can skip with a
tap.

**Watch out for.** Very cheap to build; a good first game for someone new to the code.

---

## 29. Cage Sums

> **Built.** Cage Sums is in the collection (`src/games/cages/`, route `#/cages`). See the
> README for how it ended up working. The main differences from the plan below: it uses
> Number Place's hearts and free hints (so stars come from mistakes, not hints and
> checks); boards are kept only when the reasoning solver finishes them rather than
> repaired by splitting cages; sizes run 4 to 8, since cage labels get too small at 9;
> and every attempt has a work budget so the hardest 8x8 boards still build quickly.

**Idea.** A square grid where every row and column has each number once, as in Number
Place. The grid is split into outlined cages, each with a target and a sign. The numbers
in a cage must make the target with that sign.

**Rules**

- Sizes 4 to 8. Cages with + or x can hold any number of cells; - and / cages hold two.
- Notes, undo, checks and hints work as in Number Place.
- Stars: hints and checks used.

**Generator**

1. Build a full Latin square with `Rng` (shuffle rows, columns and symbols of a base
   square).
2. Grow cages by joining neighbouring cells at random, sizes one to four.
3. Pick a sign for each cage that fits its cells and gives a target.
4. Run the solver; if the answer is not unique, split or re-sign a cage and try again.

**Solver and difficulty**

- For each cage, list the number sets that make the target, then combine with the row
  and column rules. Reuse Number Place's candidate tracking
  (`src/games/numbers/core/`).
- Difficulty: how many cage combinations had to be tried, and which rules were needed.

**Rendering and input.** Cage outlines in bold, target and sign in the cage's top-left
cell. Number pad from Number Place.

**Watch out for.** Single-cell cages give a number away; use at most one or two per
board.

---

## 30. Sweet Swap

> **Built.** Sweet Swap is in the collection (`src/games/sweets/`, route `#/sweets`). See
> the Sweet Swap section of the README for how it works.

**Idea.** Swap neighbouring candies to line up three or more. Numbered levels with goals
and a move limit, plus an endless board.

**Not built yet**

- Frosting that spreads, or candies locked in place.
- Goals that bring an item down to the bottom of the board.
- Candies sliding diagonally round frosting.

---

## 31. Pin Drop

> **Built.** Pin Drop is in the collection (`src/games/pins/`, route `#/pins`). See the
> Pin Drop section of the README for how it works.

**Idea.** Pull pins out of a tank in the right order, so the balls colour each other, miss
the bombs and drop into a cup.

**Not built yet**

- Tanks in other shapes, with more than one way out.
- Several cups that each want their own colour.
- Pins that only move part of the way.

---

## 32. Loose Thread

> **Built.** Loose Thread is in the collection (`src/games/yarn/`, route `#/yarn`). See the
> Loose Thread section of the README for how it works.

**Idea.** Unravel a knitted 3D model patch by patch and sort the yarn into baskets by colour,
with only five slots for yarn no basket wants yet.

**Not built yet**

- More models.
- Tools that pull a covered patch or clear the slots.
- Patches knitted shut until a certain basket ships.

---

## 33. Bubble Pop

> **Built.** Bubble Pop is in the collection (`src/games/bubbles/`, route `#/bubbles`). See
> the Bubble Pop section of the README for how it works.

**Idea.** Shoot coloured bubbles up at a hanging board and match three or more. Numbered
levels with goals and a limited number of bubbles, plus an endless board.

**Not built yet**

- Tall boards that scroll down as they are cleared.
- Bubbles that change colour after every shot.
- A guide that stops short, as a harder setting.

---

## 34. Chick Flick

> **Built.** Chick Flick is in the collection (`src/games/slings/`, route `#/slings`). See the
> Chick Flick section of the README for how it works.

**Idea.** Fling chicks from a slingshot at forts of straw, wood and stone, and knock out the
foxes hiding in them.

**Not built yet**

- More chicks, such as one that drops an egg or one that turns back.
- Round and three-cornered blocks.
- Bonus eggs to hit on the way.

---

## 35. Unscrewed

> **Built.** Unscrewed is in the collection (`src/games/screws/`, route `#/screws`). See the
> Unscrewed section of the README for how it works.

**Idea.** Plates are screwed to a board with a few spare holes. Move the screws from hole to
hole so the plates swing, uncover more holes and drop off.

**Not built yet**

- Screws of several colours that sort into toolboxes, as a second mode.
- Locked holes that open once a plate has dropped.
- Round and odd-shaped plates.

---

## 36. Take Apart

> **Built.** Take Apart is in the collection (`src/games/apart/`, route `#/apart`). See the
> Take Apart section of the README for how it works.

**Idea.** Unscrew a 3D model piece by piece and sort the screws into boxes by colour, with only
five spare holes for screws no box wants yet.

**Not built yet**

- More models.
- A shuffle that swaps the colours of the screws still in place.
- Parts that swing on their last screw before they fall.

---

## 37. Deep Dig

> **Built.** Deep Dig is in the collection (`src/games/dig/`, route `#/dig`). See the
> Deep Dig section of the README for how it works.

**Idea.** Drill down for ore, bring it up before the fuel runs out, and buy a better digger
to go deeper. One long game saved as it goes, rather than levels.

**Not built yet**

- Radio messages on the way down, and a guardian at the bottom.
- Moving a mine to another device.
