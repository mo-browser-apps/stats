/**
 * SVG column geometry for the time-series graphs: one column per sample, in
 * the graphs' shared `0..capacity × 0..100` viewBox space.
 */

/** Column width within its 1-unit slot; the rest is the gap between columns. */
const COLUMN_WIDTH = 0.7;
const COLUMN_INSET = (1 - COLUMN_WIDTH) / 2;

/**
 * Path data with one rectangle per non-null, non-zero sample. Slot `index`
 * starts at `offset + index`; `amplitude` maps a sample to its viewBox-unit
 * height, which extends from `baseline` toward `direction` (-1 up, +1 down).
 * A null sample leaves its slot empty.
 */
export function columnPath<T>(
  history: (T | null)[],
  offset: number,
  amplitude: (sample: T) => number,
  baseline: number,
  direction: 1 | -1,
): string {
  const columns: string[] = [];
  history.forEach((sample, index) => {
    if (sample === null) return;
    const height = round2(amplitude(sample));
    if (!(height > 0)) return;
    const x = round2(offset + index + COLUMN_INSET);
    columns.push(`M ${x},${baseline} h ${COLUMN_WIDTH} v ${direction * height} h -${COLUMN_WIDTH} Z`);
  });
  return columns.join(" ");
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
