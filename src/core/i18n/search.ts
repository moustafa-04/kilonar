/** Arabic and Latin text reduced to what people type: no diacritics, one form for each letter that has several. */
export const plain = (text: string): string =>
  text
    .toLowerCase()
    // Letters apart from what sits on them: "é" is "e" and an accent, "أ" is "ا" and a hamza.
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u064b-\u0655\u0640]/g, '')
    .replace(/ٱ/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The items whose text holds every word of the query, those that begin with it first; all of them without a query. */
export function searchByText<T>(items: readonly T[], textOf: (item: T) => string, query: string): T[] {
  const wanted = plain(query);
  if (wanted === '') return [...items];
  const words = wanted.split(' ');
  const found = items.flatMap((item) => {
    const text = plain(textOf(item));
    return words.every((w) => text.includes(w)) ? [{ item, starts: text.startsWith(wanted) }] : [];
  });
  return [...found.filter((f) => f.starts), ...found.filter((f) => !f.starts)].map((f) => f.item);
}
