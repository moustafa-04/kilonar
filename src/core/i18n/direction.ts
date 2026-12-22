import { isRtl } from './language';

const LRM = '\u200e';
const RLM = '\u200f';
const ARABIC_LETTER = /[\u0620-\u064a\u066e-\u06d3]/;
const LATIN_LETTER = /[A-Za-z\u00c0-\u024f]/;
const FIRST_STRONG = /[A-Za-z\u00c0-\u024f\u200e\u200f\u0620-\u064a\u066e-\u06d3]/;
const LEFT_TO_RIGHT = /[A-Za-z\u00c0-\u024f\u200e]/;

/**
 * Android takes a line's direction from its first letter, so an Arabic sentence
 * that opens with an exercise's English name or a signed number would be laid
 * out from the left, its parts swapped; an English one that opens with a
 * workout's Arabic title, from the right. A mark in front keeps the line in
 * the app's direction; anything else comes back as it was.
 */
export function inAppDirection(text: string, rtl: boolean = isRtl): string {
  const first = FIRST_STRONG.exec(text)?.[0];
  if (first === undefined) return text;
  const opensLeftToRight = LEFT_TO_RIGHT.test(first);
  if (rtl) return opensLeftToRight && ARABIC_LETTER.test(text) ? RLM + text : text;
  return !opensLeftToRight && LATIN_LETTER.test(text) ? LRM + text : text;
}
