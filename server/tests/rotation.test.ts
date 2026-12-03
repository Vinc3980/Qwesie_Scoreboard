import { describe, expect, it } from 'vitest';
import { rotateClockwise, rotateCounterClockwise } from '@qwesie/shared';

describe('rotation helpers', () => {
  it('rotates clockwise: P2->P1, P1->P6, P6->P5, P5->P4, P4->P3, P3->P2', () => {
    expect(rotateClockwise(['P1','P2','P3','P4','P5','P6'])).toEqual(['P2','P3','P4','P5','P6','P1']);
  });
  it('rotates counter-clockwise as inverse', () => {
    const start = ['A','B','C','D','E','F'];
    expect(rotateCounterClockwise(rotateClockwise(start))).toEqual(start);
  });
  it('completes a full 6-rotation cycle', () => {
    let cur: any[] = ['1','2','3','4','5','6'];
    for (let i = 0; i < 6; i += 1) cur = rotateClockwise(cur) as any;
    expect(cur).toEqual(['1','2','3','4','5','6']);
  });
});
