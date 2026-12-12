import { describe, expect, it } from 'vitest';
import {
  customizationFromPayload,
  customizationToPayload,
  defaultTemplateCustomization,
  normalizeTemplateCustomization,
  templateCustomizationSupport,
} from '@qwesie/shared';
import { mergeTemplatePresetPayload } from './templatePresets.js';

describe('designer to renderer payload contract', () => {
  it('flattens the structured model to the keys the real graphic reads', () => {
    const payload = customizationToPayload({
      background: { mode: 'image', imageUrl: 'https://example.test/bg.jpg', showImage: true } as any,
      colors: { accent: '#22c55e', text: '#ffffff' } as any,
      typography: { headingFontFamily: 'Georgia, serif', headingSize: 80, headingWeight: 700 } as any,
      layout: { columns: 6, cardRadius: 20, showLibero: false } as any,
      text: { title: 'Our Six' } as any,
    });
    expect(payload.bgMode).toBe('image');
    expect(payload.bgImage).toBe('https://example.test/bg.jpg');
    expect(payload.showBgImage).toBe(true);
    expect(payload.accentColor).toBe('#22c55e');
    expect(payload.headingFontFamily).toBe('Georgia, serif');
    expect(payload.headingSize).toBe(80);
    expect(payload.headingWeight).toBe(700);
    expect(payload.cardColumns).toBe(6);
    expect(payload.cardRadius).toBe(20);
    expect(payload.showLibero).toBe(false);
    expect(payload.title).toBe('Our Six');
  });

  it('round-trips a saved payload without losing set/layout choices', () => {
    const original = defaultTemplateCustomization('STARTING_SIX_BOTH');
    original.background.mode = 'image';
    original.background.imageUrl = 'https://example.test/bg.jpg';
    original.background.showImage = false;
    original.typography.fontFamily = 'Inter, system-ui, sans-serif';
    original.layout.showStaff = false;

    const payload = customizationToPayload(original);
    const restored = customizationFromPayload(payload, 'STARTING_SIX_BOTH');
    expect(restored.background.mode).toBe('image');
    expect(restored.background.showImage).toBe(false);
    expect(restored.typography.fontFamily).toBe('Inter, system-ui, sans-serif');
    expect(restored.layout.showStaff).toBe(false);
  });

  it('keeps a transparent background transparent', () => {
    const original = defaultTemplateCustomization('STARTING_SIX');
    original.background.mode = 'transparent';
    const payload = customizationToPayload(original);
    expect(payload.backgroundColor).toBe('transparent');
    expect(payload.bgColor).toBeUndefined();
  });

  it('leaves empty overrides out so team identity colours win', () => {
    const payload = customizationToPayload(defaultTemplateCustomization('STARTING_SIX'));
    expect(payload).not.toHaveProperty('accentColor');
    expect(payload).not.toHaveProperty('textColor');
    expect(payload).not.toHaveProperty('teamAColor');
    expect(payload).not.toHaveProperty('teamBColor');
    expect(payload.showBgImage).toBeUndefined();
  });

  it('sanitises unsafe values instead of passing them to the output', () => {
    const payload = customizationToPayload(normalizeTemplateCustomization({
      background: { mode: 'image', imageUrl: 'javascript:alert(1)' },
      colors: { accent: 'url(javascript:alert(1))' },
      text: { title: '<script>alert(1)</script>' },
    }, 'STARTING_SIX'));
    expect(payload.bgImage).toBeUndefined();
    expect(payload.accentColor).toBeUndefined();
    // Free text is rendered as React text content (escaped), never as HTML.
    expect(typeof payload.title).toBe('string');
  });

  it('shows colour/layout controls only where the renderer consumes them', () => {
    expect(templateCustomizationSupport('STARTING_SIX')).toMatchObject({ colors: true, layout: true, startingSix: true, background: true, typography: true });
    expect(templateCustomizationSupport('STARTING_SIX_BOTH')).toMatchObject({ colors: true, layout: true, startingSix: true });
    expect(templateCustomizationSupport('MATCH_STATISTICS')).toMatchObject({ colors: false, layout: false, startingSix: false, background: true, typography: true });
  });

  it('does not embed a browser-local preset in cues (server presets are authoritative)', () => {
    const cue = { template: 'STARTING_SIX', payload: { setNumber: 2 } };
    expect(mergeTemplatePresetPayload(cue)).toBe(cue);
  });
});
