import {
  customizationFromPayload,
  customizationToPayload,
  type TemplatePreset,
  type TemplatePresetState,
} from '@qwesie/shared';

const STORAGE_KEY = 'qwesie.templateDesigner.presets';

function safeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) || `preset-${Date.now()}`;
}

function fromLegacyMap(raw: any): TemplatePresetState {
  const presets: TemplatePreset[] = [];
  const active: Record<string, string | null> = {};
  if (!raw || typeof raw !== 'object') return { version: 2, presets, active };
  for (const [key, value] of Object.entries(raw)) {
    const template = String((value as any)?.template || key || '').toUpperCase();
    if (!template) continue;
    const payload = (value as any)?.payload && typeof (value as any).payload === 'object' ? (value as any).payload : {};
    const customization = customizationFromPayload(payload, template);
    const preset: TemplatePreset = {
      id: safeId(`${template}-${(value as any)?.updatedAt || Date.now()}`),
      template,
      label: String((value as any)?.label || template).slice(0, 80),
      customization,
      payload: { ...payload, ...customizationToPayload(customization) },
      updatedAt: (value as any)?.updatedAt || new Date().toISOString(),
    };
    presets.push(preset);
    active[template] = preset.id;
  }
  return { version: 2, presets, active };
}

/** Local mirror for the designer. The server copy is authoritative for output. */
export function loadLocalTemplatePresetState(): TemplatePresetState {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (raw?.version === 2 && Array.isArray(raw.presets)) {
      return {
        version: 2,
        presets: raw.presets,
        active: raw.active && typeof raw.active === 'object' ? raw.active : {},
        updatedAt: raw.updatedAt,
      };
    }
    // Migrate the pre-structured one-preset-per-template map.
    const migrated = fromLegacyMap(raw);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated)); } catch {}
    return migrated;
  } catch {
    return { version: 2, presets: [], active: {} };
  }
}

export function saveLocalTemplatePresetState(state: TemplatePresetState): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

export function localPresetsForTemplate(state: TemplatePresetState, template: string): TemplatePreset[] {
  return state.presets.filter((p) => p.template === String(template || '').toUpperCase());
}

/**
 * Kept for callers that build rundown/sequence cues. Cue presets are now
 * merged by the server when the cue is previewed or taken, so embedding a
 * browser-local copy here would make stale local data win over the saved
 * preset. The function deliberately leaves the cue untouched.
 */
export function mergeTemplatePresetPayload<T extends { template?: string | null; payload?: Record<string, any> }>(cue: T): T {
  return cue;
}
