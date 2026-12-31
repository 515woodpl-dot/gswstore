/**
 * Arrange reading-order pages into landscape spreads for a folded booklet.
 * Each tuple is one printed side, left panel then right panel. Consecutive
 * tuples are the front and back of a sheet, ordered from the outer sheet in.
 * Missing pages are blank panels so every sheet contains four booklet pages.
 */
export function imposeBookletPages<T>(pages: T[]): Array<[T | null, T | null]> {
  if (pages.length === 0) return [];

  const padded: Array<T | null> = [...pages];
  while (padded.length % 4 !== 0) padded.push(null);

  const sides: Array<[T | null, T | null]> = [];
  for (let sheet = 0; sheet < padded.length / 4; sheet += 1) {
    const first = sheet * 2;
    const last = padded.length - 1 - first;
    sides.push([padded[last], padded[first]]);
    sides.push([padded[first + 1], padded[last - 1]]);
  }
  return sides;
}
