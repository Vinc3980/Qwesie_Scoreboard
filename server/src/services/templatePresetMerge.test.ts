import { beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ store: new Map<string, any>() }));

vi.mock('../config/database.js', () => ({
  prisma: {
    systemSetting: {
      findUnique: async ({ where }: any) => (hoisted.store.has(where.key)
        ? { key: where.key, value: hoisted.store.get(where.key) }
        : null),
      upsert: async ({ where, update, create }: any) => {
        const value = update?.value ?? create?.value;
        hoisted.store.set(where.key, value);
        return { key: where.key, value };
      },
    },
  },
}));

const { mergeActiveTemplatePreset, setTemplatePresetState } = await import('./templatePresets.service.js');

function stateWithPreset(overrides: Record<string, any> = {}) {
  return {
    version: 2,
    presets: [{
      id: 'look-1',
      template: 'STARTING_SIX',
      label: 'Championship',
      customization: {
        background: { mode: 'image', imageUrl: 'https://example.test/bg.jpg', showImage: true, overlayOpacity: 0.6 },
        colors: { accent: '#22c55e', heading: '#fef08a' },
      },
      updatedAt: new Date().toISOString(),
      ...overrides,
    }],
    active: { STARTING_SIX: 'look-1' },
  };
}

beforeEach(() => {
  hoisted.store.clear();
});

describe('server template preset merge', () => {
  it('applies the active preset to a cue payload', async () => {
    await setTemplatePresetState(stateWithPreset());
    const merged = await mergeActiveTemplatePreset('STARTING_SIX', { team: 'A', setNumber: 2 });
    expect(merged.team).toBe('A');
    expect(merged.setNumber).toBe(2);
    expect(merged.accentColor).toBe('#22c55e');
    expect(merged.headingColor).toBe('#fef08a');
    expect(merged.bgMode).toBe('image');
    expect(merged.bgImage).toBe('https://example.test/bg.jpg');
  });

  it('never clobbers explicit cue values or resolved match data', async () => {
    await setTemplatePresetState(stateWithPreset());
    const resolved = { setNumber: 2, mode: 'home', match: { id: 'm1' }, home: { name: 'Home' }, away: { name: 'Away' } };
    const merged = await mergeActiveTemplatePreset('STARTING_SIX', {
      team: 'B',
      setNumber: 4,
      accentColor: '#111111',
      resolved,
    });
    expect(merged.team).toBe('B');
    expect(merged.setNumber).toBe(4);
    expect(merged.accentColor).toBe('#111111');
    expect(merged.resolved).toBe(resolved);
  });

  it('is a no-op when no preset is active for the template', async () => {
    await setTemplatePresetState({ ...stateWithPreset(), active: { STARTING_SIX: null } });
    const cue = { team: 'A', setNumber: 1 };
    expect(await mergeActiveTemplatePreset('STARTING_SIX', cue)).toEqual(cue);
  });

  it('does not leak a Starting Six preset into another template', async () => {
    await setTemplatePresetState(stateWithPreset());
    const cue = { title: 'Statistics' };
    expect(await mergeActiveTemplatePreset('MATCH_STATISTICS', cue)).toEqual(cue);
  });

  it('keeps transparent presets transparent', async () => {
    const state = stateWithPreset();
    state.presets[0].customization.background = { mode: 'transparent', imageUrl: '', showImage: true, overlayOpacity: 0.2 };
    await setTemplatePresetState(state);
    const merged = await mergeActiveTemplatePreset('STARTING_SIX', { team: 'A' });
    expect(merged.backgroundColor).toBe('transparent');
    expect(merged.bgColor).toBeUndefined();
  });
});
