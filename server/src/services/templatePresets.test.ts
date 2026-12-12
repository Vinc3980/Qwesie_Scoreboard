import { describe, expect, it } from 'vitest';
import { customizationToPayload } from '@qwesie/shared';
import { sanitizeTemplatePresetState } from './templatePresets.service.js';

function preset(overrides: Record<string, any> = {}) {
  return {
    id: 'p1',
    template: 'STARTING_SIX',
    label: 'Home',
    payload: {},
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('template preset persistence shape', () => {
  it('normalises an empty document', () => {
    const state = sanitizeTemplatePresetState(null);
    expect(state.version).toBe(2);
    expect(state.presets).toEqual([]);
    expect(state.active).toEqual({});
  });

  it('makes the saved preset active for its template', () => {
    const state = sanitizeTemplatePresetState({ presets: [preset()] });
    expect(state.active.STARTING_SIX).toBe('p1');
  });

  it('keeps an explicit different active preset', () => {
    const state = sanitizeTemplatePresetState({
      presets: [
        preset({ id: 'p1', updatedAt: '2026-01-01T00:00:00.000Z' }),
        preset({ id: 'p2', updatedAt: '2026-02-01T00:00:00.000Z' }),
      ],
      active: { STARTING_SIX: 'p1' },
    });
    expect(state.active.STARTING_SIX).toBe('p1');
  });

  it('drops an active id that does not exist', () => {
    const state = sanitizeTemplatePresetState({ presets: [preset()], active: { STARTING_SIX: 'missing' } });
    expect(state.active.STARTING_SIX).toBeNull();
  });

  it('deduplicates ids without losing a preset', () => {
    const state = sanitizeTemplatePresetState({ presets: [preset(), preset({ label: 'Second' })] });
    expect(state.presets).toHaveLength(2);
    expect(new Set(state.presets.map((p) => p.id)).size).toBe(2);
  });

  it('migrates a legacy flat payload into the structured model and back', () => {
    const state = sanitizeTemplatePresetState({
      presets: [preset({
        payload: {
          bgImage: 'https://example.test/bg.jpg',
          overlayOpacity: 0.7,
          accentColor: '#22c55e',
          bgImageFit: 'contain',
        },
      })],
    });
    const saved = state.presets[0];
    expect(saved.customization.background.mode).toBe('image');
    expect(saved.customization.background.imageUrl).toBe('https://example.test/bg.jpg');
    expect(saved.customization.background.overlayOpacity).toBe(0.7);
    expect(saved.customization.colors.accent).toBe('#22c55e');
    expect(saved.payload.bgMode).toBe('image');
    expect(saved.payload.accentColor).toBe('#22c55e');
  });

  it('preserves transparent backgrounds and a hidden background image', () => {
    const transparent = sanitizeTemplatePresetState({
      presets: [preset({ payload: { bgMode: 'transparent' } })],
    }).presets[0];
    expect(transparent.payload.backgroundColor).toBe('transparent');
    expect(transparent.payload.bgMode).toBe('transparent');

    const hidden = sanitizeTemplatePresetState({
      presets: [preset({ payload: { bgMode: 'image', bgImage: 'https://example.test/bg.jpg', showBgImage: false } })],
    }).presets[0];
    expect(hidden.payload.showBgImage).toBe(false);
  });

  it('omits empty colour overrides so team colours still inherit', () => {
    const payload = customizationToPayload({
      colors: { accent: '', text: '', heading: '' } as any,
    });
    expect(payload).not.toHaveProperty('accentColor');
    expect(payload).not.toHaveProperty('textColor');
    expect(payload).not.toHaveProperty('headingColor');
  });

  it('never emits unsafe URLs or colour values from a saved preset', () => {
    const state = sanitizeTemplatePresetState({
      presets: [preset({
        payload: {
          bgMode: 'image',
          bgImage: 'javascript:alert(1)',
          accentColor: 'url(javascript:alert(1))',
        },
      })],
    });
    const saved = state.presets[0];
    expect(saved.payload.bgImage).toBeUndefined();
    expect(saved.payload.accentColor).toBeUndefined();
  });
});
