import { describe, expect, it } from 'vitest';
import { CUE_BOARD, resolveCue, cueDisabledReason, missingCueTemplates } from './cueBoard.js';
import { TEMPLATE_COMPONENTS } from './templates.js';

describe('cue board', () => {
  it('keeps keys 1-7 on first seven match cues', () => {
    const keyed = CUE_BOARD.filter(c => c.key);
    expect(keyed.map(c => c.key)).toEqual(['1','2','3','4','5','6','7']);
    expect(keyed[0].id).toBe('play');
  });

  it('resolves league cues with ID-only payloads and context defaults', () => {
    const ctx = { competitionId: 'c1', divisionId: 'd1', leaderCategory: 'aces' };
    const lb = CUE_BOARD.find(c => c.id === 'leaderboard')!;
    expect(resolveCue(lb, ctx)).toMatchObject({ template: 'LEADERBOARD', payload: { competitionId: 'c1', divisionId: 'd1', limit: 12 } });
    const leaders = CUE_BOARD.find(c => c.id === 'player-leaders')!;
    expect(resolveCue(leaders, ctx).payload?.category).toBe('aces');
  });

  it('disables league cues with reason when competition is missing', () => {
    const ctx = { competitionId: null };
    for (const id of ['leaderboard','top-scorers','player-leaders','top10','combined','fixtures','results']) {
      const def = CUE_BOARD.find(c => c.id === id)!;
      expect(cueDisabledReason(def, ctx)).toMatch(/No competition/);
    }
    expect(cueDisabledReason(CUE_BOARD.find(c => c.id === 'play')!, ctx)).toBeNull();
  });

  it('has a cue for every renderable graphic template (library/board parity)', () => {
    const templateIds = Object.keys(TEMPLATE_COMPONENTS).filter((id) => !['PLAY','TIMEOUT','BREAK'].includes(id));
    const missing = missingCueTemplates(templateIds);
    expect(missing).toEqual([]);
  });
});
