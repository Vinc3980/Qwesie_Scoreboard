import { describe, expect, it } from 'vitest';
import { COURT_LAYOUT_BY_POS } from '@qwesie/shared';
import {
  STARTING_SIX_COLORS,
  STARTING_SIX_ENTER_ORDER,
  contrastOnDark,
  contrastOnWhite,
  fitSurnameSize,
  formatJersey,
  readableAccentOnDark,
  readablePlateAccent,
  slotPoint,
  startingSixLineup,
  surnameOf,
} from './startingSixModel.js';

describe('starting six data model', () => {
  it('uses the Stage 13 court mapping for the starting six', () => {
    expect(COURT_LAYOUT_BY_POS[4]).toMatchObject({ row: 'front', col: 'left' });
    expect(COURT_LAYOUT_BY_POS[3]).toMatchObject({ row: 'front', col: 'middle' });
    expect(COURT_LAYOUT_BY_POS[2]).toMatchObject({ row: 'front', col: 'right' });
    expect(COURT_LAYOUT_BY_POS[5]).toMatchObject({ row: 'back', col: 'left' });
    expect(COURT_LAYOUT_BY_POS[6]).toMatchObject({ row: 'back', col: 'middle' });
    expect(COURT_LAYOUT_BY_POS[1]).toMatchObject({ row: 'back', col: 'right' });
  });

  it('places per-set players by rotationPos instead of array order', () => {
    const team = {
      setLineups: [{
        setNumber: 2,
        slots: [
          { id: 'p4', name: 'P Four', rotationPos: 4 },
          { id: 'p1', name: 'P One', rotationPos: 1 },
          { id: 'p6', name: 'P Six', rotationPos: 6 },
          { id: 'p2', name: 'P Two', rotationPos: 2 },
          { id: 'p5', name: 'P Five', rotationPos: 5 },
          { id: 'p3', name: 'P Three', rotationPos: 3 },
        ],
      }],
      lineup: [{ id: 'wrong', name: 'Wrong lineup' }],
    };
    const lineup = startingSixLineup(team, 2);
    expect(lineup.map((slot) => slot.player?.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  });

  it('falls back to the current on-court lineup when a set is missing', () => {
    const team = {
      setLineups: [{ setNumber: 1, slots: [{ id: 'one', name: 'Set one', rotationPos: 1 }] }],
      lineup: Array.from({ length: 6 }, (_, i) => ({ id: `cur${i + 1}`, name: `Current ${i + 1}` })),
    };
    const lineup = startingSixLineup(team, 4);
    expect(lineup.map((slot) => slot.player?.id)).toEqual(['cur1', 'cur2', 'cur3', 'cur4', 'cur5', 'cur6']);
  });

  it('renders the front row before the back row on entrance', () => {
    expect(STARTING_SIX_ENTER_ORDER).toEqual([4, 3, 2, 5, 6, 1]);
    expect(slotPoint(4).top).toBeLessThan(slotPoint(5).top);
    expect(slotPoint(2).left).toBeGreaterThan(slotPoint(3).left);
  });
});

describe('name plate formatting', () => {
  it('uses the surname and pads jerseys to two digits', () => {
    expect(surnameOf('K. Mensah')).toBe('Mensah');
    expect(surnameOf('Kwesi Adjei-Mensah')).toBe('Adjei-Mensah');
    expect(surnameOf('  ')).toBe('');
    expect(formatJersey(1)).toBe('01');
    expect(formatJersey(7)).toBe('07');
    expect(formatJersey(12)).toBe('12');
    expect(formatJersey(null)).toBe('—');
  });

  it('auto-fits long surnames before ellipsis', () => {
    expect(fitSurnameSize('MENSAH')).toBe(30);
    expect(fitSurnameSize('ADJEI-MENSAH')).toBeLessThan(30);
    expect(fitSurnameSize('ADJEI-MENSAH')).toBeGreaterThanOrEqual(15);
    expect(fitSurnameSize('A'.repeat(40))).toBeGreaterThanOrEqual(15);
  });
});

describe('broadcast contrast', () => {
  it('keeps plate text readable on the white plate', () => {
    expect(contrastOnWhite(STARTING_SIX_COLORS.plateText)).toBeGreaterThanOrEqual(7);
    expect(contrastOnWhite(STARTING_SIX_COLORS.plateMuted)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps header and coach text readable on the dark background', () => {
    expect(contrastOnDark(STARTING_SIX_COLORS.text)).toBeGreaterThanOrEqual(7);
    expect(contrastOnDark(STARTING_SIX_COLORS.muted)).toBeGreaterThanOrEqual(4.5);
    expect(contrastOnDark(STARTING_SIX_COLORS.themeAccent)).toBeGreaterThanOrEqual(4.5);
  });

  it('darkens light team accents so jersey numbers stay readable on white', () => {
    const sky = readablePlateAccent('#38bdf8');
    expect(sky).not.toBe('#38bdf8');
    expect(contrastOnWhite(sky)).toBeGreaterThanOrEqual(4.5);

    const navy = readablePlateAccent('#1d4ed8');
    expect(contrastOnWhite(navy)).toBeGreaterThanOrEqual(4.5);

    // A colour that already passes is preserved.
    expect(readablePlateAccent('#0b0f17')).toBe('#0b0f17');
  });

  it('lightens dark team accents so labels stay readable on the dark panel', () => {
    const navy = readableAccentOnDark('#1d4ed8');
    expect(navy).not.toBe('#1d4ed8');
    expect(contrastOnDark(navy)).toBeGreaterThanOrEqual(4.5);

    // A bright accent that already passes is preserved.
    expect(readableAccentOnDark('#38bdf8')).toBe('#38bdf8');
    expect(readableAccentOnDark(STARTING_SIX_COLORS.themeAccent)).toBe(STARTING_SIX_COLORS.themeAccent);
  });
});
