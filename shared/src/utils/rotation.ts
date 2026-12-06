export type RotationSlot<T = string | number | null> = T;
export type RotationLineup<T = string | number | null> = [T, T, T, T, T, T];

export function normalizeRotationLineup<T>(slots: Array<T | null | undefined>): RotationLineup<T | null> {
  return [0, 1, 2, 3, 4, 5].map((i) => (slots[i] ?? null)) as RotationLineup<T | null>;
}

/**
 * Volleyball clockwise rotation after a side-out: P2->P1, P1->P6, P6->P5, P5->P4, P4->P3, P3->P2.
 * Array is indexed by rotation position minus 1: [P1,P2,P3,P4,P5,P6].
 */
export function rotateClockwise<T>(lineup: Array<T | null | undefined>): RotationLineup<T | null> {
  const [p1, p2, p3, p4, p5, p6] = normalizeRotationLineup(lineup);
  return [p2, p3, p4, p5, p6, p1];
}

/** Inverse of clockwise rotation, used for undo/reversal. */
export function rotateCounterClockwise<T>(lineup: Array<T | null | undefined>): RotationLineup<T | null> {
  const [p1, p2, p3, p4, p5, p6] = normalizeRotationLineup(lineup);
  return [p6, p1, p2, p3, p4, p5];
}

export function rotateLineup<T>(lineup: Array<T | null | undefined>, direction: 'clockwise' | 'counter-clockwise' = 'clockwise'): RotationLineup<T | null> {
  return direction === 'counter-clockwise' ? rotateCounterClockwise(lineup) : rotateClockwise(lineup);
}
