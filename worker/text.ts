/**
 * Character classes built from code point numbers, so that no invisible character, and no
 * em dash, ever has to sit in a source file.
 */

type Range = readonly [number, number];

const hex = (n: number): string => `\\u{${n.toString(16)}}`;
const charClass = (ranges: readonly Range[]): string => `[${ranges.map(([a, b]) => `${hex(a)}-${hex(b)}`).join("")}]`;

/** DEL and the C1 controls */
const C1: Range = [0x7f, 0x9f];
/** zero-width and bidirectional formatting characters, line and paragraph separators, the byte-order mark */
const FORMAT: readonly Range[] = [
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0xfeff, 0xfeff],
];

/** Every control and invisible formatting character, tabs and line breaks included. */
export const INVISIBLE = new RegExp(charClass([[0x00, 0x1f], C1, ...FORMAT]), "gu");

/** The same, but leaving tab and line feed alone: for text whose line breaks matter. */
export const INVISIBLE_KEEP_LINES = new RegExp(charClass([[0x00, 0x08], [0x0b, 0x1f], C1, ...FORMAT]), "gu");

/** An em dash, with any space around it. */
export const EM_DASH = new RegExp(`\\s*${hex(0x2014)}\\s*`, "gu");
