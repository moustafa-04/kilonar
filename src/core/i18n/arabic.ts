/** A count after a preposition: "بعد يومين", where on its own it is "يومان". */
export const oblique = (count: string): string => count.replace(/ان$/, 'ين');
