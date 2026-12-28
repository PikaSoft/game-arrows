export type Pt = [number, number];

/** Plates are the outline of their core (a line, triangle or box) grown by this much. */
export const PLATE_R = 0.42;
/** Radius of a screw's shaft: what plates bump into. */
export const SCREW_R = 0.2;
/** How far a plate's hole may be from a board hole and still take a screw. */
export const LINE_UP = 0.09;

export type Difficulty = 'Tutorial' | 'Easy' | 'Medium' | 'Hard' | 'Super Hard';

export interface PlateSpec {
  /** Plates bump only into plates on their own layer. Higher layers are drawn on top. */
  layer: number;
  colour: number;
  /** Convex cores in board units; two points make a bar. An L is two bars. */
  parts: Pt[][];
  holes: Pt[];
}

/** Board units are the spacing of the hole grid; y points down. */
export interface ScrewsLayout {
  cols: number;
  rows: number;
  holes: Pt[];
  /** Board holes that start with a screw in them. */
  screws: number[];
  plates: PlateSpec[];
}

/** Take the screw out of one board hole and put it in another. */
export interface Move {
  from: number;
  to: number;
}

export interface ScrewsLevel extends ScrewsLayout {
  number: number;
  difficulty: Difficulty;
  /** Fewest moves that clear the board when every move starts from rest. */
  par: number;
  solution: Move[];
  /** Share of quick, careless playouts that clear the board within twice par. */
  luck: number;
  tip?: string;
}
