export type Difficulty = 'Tutorial' | 'Easy' | 'Medium' | 'Hard' | 'Super Hard';

/** The tank is TANK_W wide; x runs right, y runs down from its roof at 0. */
export const TANK_W = 8;
export const MID = TANK_W / 2;
/** Half the width of the neck. Small balls flow through; a big ball does not fit. */
export const NECK_HALF = 1.05;

export const SMALL_R = 0.23;
export const BIG_R = 1.1;
export const BOMB_R = 0.46;
/** Small balls inside a big one. */
export const BURST = 12;
/** Half the thickness of a pin. */
export const PIN_R = 0.09;
export const WALL_R = 0.12;
export const SPIKE_H = 0.95;

export type Kind = 'ball' | 'big' | 'bomb';

/** Something loose in the tank. Colour 0 is grey (bombs are always 0). */
export interface Item {
  kind: Kind;
  x: number;
  y: number;
  colour: number;
}

export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A pin: the ring is at (x1, y1), outside the tank, and the tip at (x2, y2). */
export type Pin = Seg;

/** A spike standing on a wall (pin -1) or on a pin, pointing from its base to its tip. */
export interface Spike extends Seg {
  pin: number;
}

/** What the physics needs to know. */
export interface PinsLayout {
  walls: Seg[];
  pins: Pin[];
  spikes: Spike[];
  items: Item[];
  /** Height of the bottom of the neck, and of the rim of the cup below it. */
  neckY: number;
  cupY: number;
}

export interface PinsLevel extends PinsLayout {
  number: number;
  /** Balls in the tank, counting the ones inside big balls. */
  total: number;
  /** Most balls the solver saved. */
  best: number;
  /** Balls needed in the cup to pass. */
  goal: number;
  /** Pins in the order the solver pulled them. */
  solution: number[];
  /** Share of random pull orders that pass, from 0 to 1. */
  luck: number;
  difficulty: Difficulty;
  tip?: string;
}
